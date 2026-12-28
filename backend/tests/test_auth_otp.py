"""Acceptance tests for Registration, Role Restrictions, and Secure OTP Lifecycle."""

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
                    "email": f"{restricted}@example.com",
                    "password": "password123",
                    "account_type": restricted,
                },
            )
            self.assertEqual(res.status_code, 403)

    def test_unverified_account_blocked_and_otp_never_plaintext(self):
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
        self.assertNotIn("access_token", body)

        email_code = captured[("kiran@example.com", "email", "register")]
        phone_code = captured[("9988776655", "phone", "register")]
        self.assertNotIn(email_code, str(body))
        self.assertNotIn(phone_code, str(body))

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

        # Verify email only -> email works, unverified phone still blocked for login
        ver = self.client.post("/api/auth/verify-registration", json={"identifier": "kiran@example.com", "code": email_code})
        self.assertEqual(ver.status_code, 200)
        self.assertIn("access_token", ver.json())

        phone_login = self.client.post("/api/auth/login", json={"identifier": "9988776655", "password": "password123"})
        self.assertEqual(phone_login.status_code, 403)

        # Reuse of already-used OTP must fail
        reuse = self.client.post("/api/auth/verify-registration", json={"identifier": "kiran@example.com", "code": email_code})
        self.assertEqual(reuse.status_code, 401)

    def test_resend_cooldown_invalidation_expiry_and_admin_role_audit(self):
        captured = {}
        set_otp_delivery_hook(lambda contact, channel, purpose, code: captured.update({(contact, purpose): code}))

        self.client.post(
            "/api/auth/register",
            json={"name": "CSC Helper", "email": "csc@example.com", "password": "password123", "account_type": "csc_operator"},
        )
        first_code = captured[("csc@example.com", "register")]

        # Immediate resend hits 429 cooldown
        too_soon = self.client.post("/api/auth/request-otp", json={"identifier": "csc@example.com", "purpose": "register"})
        self.assertEqual(too_soon.status_code, 429)

        # Backdate created_at to simulate cooldown elapsed, resend, and check first_code is invalidated
        db = SessionLocal()
        try:
            row = db.query(OTPVerification).filter(OTPVerification.contact == "csc@example.com").first()
            row.created_at = datetime.now(timezone.utc) - timedelta(minutes=2)
            db.commit()
        finally:
            db.close()

        resend = self.client.post("/api/auth/request-otp", json={"identifier": "csc@example.com", "purpose": "register"})
        self.assertEqual(resend.status_code, 200)
        second_code = captured[("csc@example.com", "register")]
        self.assertNotEqual(first_code, second_code)

        # Old code must fail
        old_attempt = self.client.post("/api/auth/verify-registration", json={"identifier": "csc@example.com", "code": first_code})
        self.assertEqual(old_attempt.status_code, 401)

        # Expire second_code and verify it is rejected
        db = SessionLocal()
        try:
            row2 = (
                db.query(OTPVerification)
                .filter(OTPVerification.contact == "csc@example.com", OTPVerification.used == False)  # noqa: E712
                .first()
            )
            row2.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
            db.commit()
        finally:
            db.close()

        exp_attempt = self.client.post("/api/auth/verify-registration", json={"identifier": "csc@example.com", "code": second_code})
        self.assertEqual(exp_attempt.status_code, 401)

        # Admin assigns reviewer role and audit log records it
        adm = self.client.post("/api/auth/login", json={"identifier": "admin@schemesetu.in", "password": "admin123"})
        adm_headers = {"Authorization": f"Bearer {adm.json()['access_token']}"}
        users = self.client.get("/api/admin/users", headers=adm_headers).json()["users"]
        csc_user = next(u for u in users if u["email"] == "csc@example.com")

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

    def test_invalid_contact_and_provider_failure_and_smtp_mock_and_max_attempts(self):
        set_otp_delivery_hook(None)

        # Invalid email & phone rejected before account creation
        bad_email = self.client.post(
            "/api/auth/register",
            json={"name": "Bad Email", "email": "not-an-email", "password": "password123"},
        )
        self.assertEqual(bad_email.status_code, 400)

        bad_phone = self.client.post(
            "/api/auth/register",
            json={"name": "Bad Phone", "phone": "123", "password": "password123"},
        )
        self.assertEqual(bad_phone.status_code, 400)

        # Missing SMS provider returns 503 and does not claim sent
        with patch.dict(os.environ, {"SMS_PROVIDER": ""}):
            no_sms = self.client.post(
                "/api/auth/register",
                json={"name": "Phone User", "phone": "9876501234", "password": "password123"},
            )
            self.assertEqual(no_sms.status_code, 503)

        # Missing SMTP provider returns 503 and rolls back account
        with patch.dict(os.environ, {"SMTP_HOST": "", "SMTP_FROM": ""}):
            no_smtp = self.client.post(
                "/api/auth/register",
                json={"name": "Email User", "email": "smtp_test@example.com", "password": "password123"},
            )
            self.assertEqual(no_smtp.status_code, 503)

        # Live SMTP mock delivery + max-attempts lockout
        sent_messages = []
        mock_smtp_instance = MagicMock()
        mock_smtp_instance.__enter__.return_value = mock_smtp_instance
        mock_smtp_instance.send_message.side_effect = lambda msg: sent_messages.append(msg.get_content())

        with patch.dict(
            os.environ,
            {
                "SMTP_HOST": "smtp.example.com",
                "SMTP_PORT": "587",
                "SMTP_FROM": "no-reply@schemesetu.in",
                "SMTP_USE_TLS": "true",
                "SMTP_USE_SSL": "false",
            },
        ), patch("smtplib.SMTP", return_value=mock_smtp_instance):
            ok_reg = self.client.post(
                "/api/auth/register",
                json={"name": "Live SMTP User", "email": "smtp_test@example.com", "password": "password123"},
            )
            self.assertEqual(ok_reg.status_code, 200)
            self.assertEqual(len(sent_messages), 1)

            # Extract 6-digit code from the delivered email body
            import re
            m = re.search(r"\b(\d{6})\b", sent_messages[0])
            self.assertIsNotNone(m)
            real_code = m.group(1)

            # 5 wrong attempts should invalidate the OTP
            for _ in range(5):
                wrong = self.client.post(
                    "/api/auth/verify-registration",
                    json={"identifier": "smtp_test@example.com", "code": "000000"},
                )
                self.assertEqual(wrong.status_code, 401)

            # Even the real code must now be rejected after max attempts
            locked = self.client.post(
                "/api/auth/verify-registration",
                json={"identifier": "smtp_test@example.com", "code": real_code},
            )
            self.assertEqual(locked.status_code, 401)


if __name__ == "__main__":
    unittest.main()
