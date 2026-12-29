"""Acceptance tests for Registration, Role Restrictions, and Phone-Only Secure OTP Lifecycle."""

import os
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

_TEMP_DB = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_TEMP_DB.close()
os.environ["SCHEMESETU_DB_PATH"] = _TEMP_DB.name

BACKEND_DIR = os.path.dirname(os.path.dirname(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from fastapi.testclient import TestClient
from app.auth import set_otp_delivery_hook
from app.database import SessionLocal
from app.main import app
from app.models import AuditLog, OTPVerification


class AuthAndOTPAcceptanceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client_cm = TestClient(app)
        cls.client = cls.client_cm.__enter__()

    @classmethod
    def tearDownClass(cls):
        set_otp_delivery_hook(None)
        cls.client_cm.__exit__(None, None, None)
        try:
            os.unlink(_TEMP_DB.name)
        except OSError:
            pass

    def test_public_registration_cannot_assign_admin_or_reviewer(self):
        for restricted in ("admin", "reviewer"):
            res = self.client.post(
                "/api/auth/register",
                json={
                    "name": "Sneaky User",
                    "phone": "9876543299",
                    "password": "password123",
                    "account_type": restricted,
                },
            )
            self.assertEqual(res.status_code, 403)

    def test_unverified_account_blocked_and_otp_phone_only_never_plaintext(self):
        captured = {}
        set_otp_delivery_hook(lambda contact, channel, purpose, code: captured.update({(contact, channel, purpose): code}))

        reg = self.client.post(
            "/api/auth/register",
            json={
                "name": "Kiran Guardian",
                "email": "kiran@example.com",
                "phone": "9988776655",
                "password": "password123",
                "account_type": "guardian",
            },
        )
        self.assertEqual(reg.status_code, 200)
        body = reg.json()
        self.assertTrue(body["requires_verification"])
        self.assertEqual(body["contacts"], ["kiran@example.com"])
        self.assertNotIn("access_token", body)

        # OTP sent to email (preferred when both email & phone are provided)
        email_code = captured[("kiran@example.com", "email", "register")]
        self.assertNotIn(email_code, str(body))

        # Check DB never stores plaintext OTP
        db = SessionLocal()
        try:
            rows = db.query(OTPVerification).filter(OTPVerification.contact == "kiran@example.com").all()
            self.assertTrue(len(rows) >= 1)
            self.assertNotEqual(rows[0].code_hash, email_code)
            self.assertNotIn(email_code, rows[0].code_hash)
        finally:
            db.close()

        # Login before verification must fail with 403
        pre_login = self.client.post("/api/auth/login", json={"identifier": "kiran@example.com", "password": "password123"})
        self.assertEqual(pre_login.status_code, 403)

        # Verify email -> activates account and allows email login
        ver = self.client.post("/api/auth/verify-registration", json={"identifier": "kiran@example.com", "code": email_code})
        self.assertEqual(ver.status_code, 200)
        self.assertIn("access_token", ver.json())

        # Login activity is recorded in DB and visible in profile
        act = self.client.get(
            "/api/profile/login-activity",
            headers={"Authorization": f"Bearer {ver.json()['access_token']}"},
        )
        self.assertEqual(act.status_code, 200)
        self.assertGreaterEqual(len(act.json()["activities"]), 1)

        # Reuse of already-used OTP must fail
        reuse = self.client.post("/api/auth/verify-registration", json={"identifier": "kiran@example.com", "code": email_code})
        self.assertEqual(reuse.status_code, 401)

    def test_resend_cooldown_invalidation_expiry_and_admin_role_audit(self):
        captured = {}
        set_otp_delivery_hook(lambda contact, channel, purpose, code: captured.update({(contact, purpose): code}))

        self.client.post(
            "/api/auth/register",
            json={"name": "CSC Helper", "phone": "9876511111", "password": "password123", "account_type": "csc_operator"},
        )
        first_code = captured[("9876511111", "register")]

        # Unknown contact returns non-revealing 200
        unknown_otp = self.client.post("/api/auth/request-otp", json={"identifier": "unknown_user@example.com", "purpose": "login"})
        self.assertEqual(unknown_otp.status_code, 200)

        # Immediate resend hits 429 cooldown
        too_soon = self.client.post("/api/auth/request-otp", json={"identifier": "9876511111", "purpose": "register"})
        self.assertEqual(too_soon.status_code, 429)

        # Backdate created_at to simulate cooldown elapsed, resend, and check first_code is invalidated
        db = SessionLocal()
        try:
            row = db.query(OTPVerification).filter(OTPVerification.contact == "9876511111").first()
            row.created_at = datetime.now(timezone.utc) - timedelta(minutes=2)
            db.commit()
        finally:
            db.close()

        resend = self.client.post("/api/auth/request-otp", json={"identifier": "9876511111", "purpose": "register"})
        self.assertEqual(resend.status_code, 200)
        second_code = captured[("9876511111", "register")]
        self.assertNotEqual(first_code, second_code)

        # Old code must fail
        old_attempt = self.client.post("/api/auth/verify-registration", json={"identifier": "9876511111", "code": first_code})
        self.assertEqual(old_attempt.status_code, 401)

        # Expire second_code and verify it is rejected
        db = SessionLocal()
        try:
            row2 = (
                db.query(OTPVerification)
                .filter(OTPVerification.contact == "9876511111", OTPVerification.used == False)  # noqa: E712
                .first()
            )
            row2.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
            db.commit()
        finally:
            db.close()

        exp_attempt = self.client.post("/api/auth/verify-registration", json={"identifier": "9876511111", "code": second_code})
        self.assertEqual(exp_attempt.status_code, 401)

        # Admin assigns reviewer role and audit log records it
        adm = self.client.post("/api/auth/login", json={"identifier": "dhanajishrimangale1295@gmail.com", "password": "Admin@123"})
        adm_headers = {"Authorization": f"Bearer {adm.json()['access_token']}"}
        users = self.client.get("/api/admin/users", headers=adm_headers).json()["users"]
        csc_user = next(u for u in users if u["phone"] == "9876511111")

        upd = self.client.patch(
            f"/api/admin/users/{csc_user['id']}/role",
            headers=adm_headers,
            json={"role": "reviewer"},
        )
        self.assertEqual(upd.status_code, 200)
        self.assertEqual(upd.json()["user"]["role"], "reviewer")

        db = SessionLocal()
        try:
            log = db.query(AuditLog).filter(AuditLog.action == "CHANGE_USER_ROLE", AuditLog.target_id == str(csc_user["id"])).first()
            self.assertIsNotNone(log)
        finally:
            db.close()

        # Admin can suspend, re-activate, and delete non-self accounts
        susp = self.client.patch(
            f"/api/admin/users/{csc_user['id']}/status",
            headers=adm_headers,
            json={"is_active": False},
        )
        self.assertEqual(susp.status_code, 200)
        self.assertFalse(susp.json()["user"]["is_active"])

        act = self.client.patch(
            f"/api/admin/users/{csc_user['id']}/status",
            headers=adm_headers,
            json={"is_active": True},
        )
        self.assertEqual(act.status_code, 200)
        self.assertTrue(act.json()["user"]["is_active"])

        dele = self.client.delete(f"/api/admin/users/{csc_user['id']}", headers=adm_headers)
        self.assertEqual(dele.status_code, 200)

    def test_invalid_phone_and_sms_provider_missing_and_twilio_mock_and_max_attempts(self):
        set_otp_delivery_hook(None)

        # Missing both email and phone rejected before account creation
        no_contact = self.client.post("/api/auth/register", json={"name": "No Contact", "password": "password123"})
        self.assertEqual(no_contact.status_code, 400)

        bad_phone = self.client.post("/api/auth/register", json={"name": "Bad Phone", "phone": "123", "password": "password123"})
        self.assertEqual(bad_phone.status_code, 400)

        # Missing SMS provider returns 503 and rolls back unactivated user
        with patch.dict(os.environ, {"SMS_PROVIDER": ""}):
            no_sms = self.client.post(
                "/api/auth/register",
                json={"name": "Phone User", "phone": "9876501234", "password": "password123"},
            )
            self.assertEqual(no_sms.status_code, 503)

        # Mocked Twilio SMS delivery + 5-attempt lockout
        sent_bodies = []

        def fake_urlopen(req, timeout=12):
            sent_bodies.append(req.data.decode("utf-8"))
            resp = MagicMock()
            resp.status = 201
            resp.__enter__.return_value = resp
            return resp

        with patch.dict(
            os.environ,
            {
                "SMS_PROVIDER": "twilio",
                "TWILIO_ACCOUNT_SID": "ACtest",
                "TWILIO_AUTH_TOKEN": "tokentest",
                "TWILIO_FROM_NUMBER": "+15005550006",
            },
        ), patch("urllib.request.urlopen", side_effect=fake_urlopen):
            ok_reg = self.client.post(
                "/api/auth/register",
                json={"name": "Live SMS User", "phone": "9876501234", "password": "password123"},
            )
            self.assertEqual(ok_reg.status_code, 200)
            self.assertEqual(len(sent_bodies), 1)

            import re
            import urllib.parse
            parsed = urllib.parse.parse_qs(sent_bodies[0])
            m = re.search(r"\b(\d{6})\b", parsed["Body"][0])
            self.assertIsNotNone(m)
            real_code = m.group(1)

            for _ in range(5):
                wrong = self.client.post(
                    "/api/auth/verify-registration",
                    json={"identifier": "9876501234", "code": "000000"},
                )
                self.assertEqual(wrong.status_code, 401)

            locked = self.client.post(
                "/api/auth/verify-registration",
                json={"identifier": "9876501234", "code": real_code},
            )
            self.assertEqual(locked.status_code, 401)

    def test_brevo_https_email_otp_delivery(self):
        set_otp_delivery_hook(None)
        sent_payloads = []

        def fake_urlopen(req, timeout=12):
            sent_payloads.append(req.data.decode("utf-8"))
            resp = MagicMock()
            resp.status = 201
            resp.__enter__.return_value = resp
            return resp

        with patch.dict(
            os.environ,
            {
                "BREVO_API_KEY": "xkeysib-test",
                "SMTP_FROM": "sender@example.com",
            },
        ), patch("urllib.request.urlopen", side_effect=fake_urlopen):
            reg = self.client.post(
                "/api/auth/register",
                json={"name": "Brevo User", "email": "brevo_user@example.com", "password": "password123"},
            )
            self.assertEqual(reg.status_code, 200)
            self.assertEqual(len(sent_payloads), 1)
            import json, re
            body_json = json.loads(sent_payloads[0])
            m = re.search(r"\b(\d{6})\b", body_json["textContent"])
            self.assertIsNotNone(m)
            ver = self.client.post(
                "/api/auth/verify-registration",
                json={"identifier": "brevo_user@example.com", "code": m.group(1)},
            )
            self.assertEqual(ver.status_code, 200)
            self.assertIn("access_token", ver.json())


if __name__ == "__main__":
    unittest.main()
