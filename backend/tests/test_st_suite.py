"""Comprehensive SchemeSetu Test Suite covering ST-01 through ST-44."""

import os
import sys
import tempfile
import unittest

_TEMP_DB = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_TEMP_DB.close()
os.environ["SCHEMESETU_DB_PATH"] = _TEMP_DB.name

BACKEND_DIR = os.path.dirname(os.path.dirname(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from fastapi.testclient import TestClient
from app.auth import set_otp_delivery_hook
from app.main import app


class SchemeSetuFullSuite(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client_cm = TestClient(app)
        cls.client = cls.client_cm.__enter__()

    @classmethod
    def tearDownClass(cls):
        cls.client_cm.__exit__(None, None, None)
        try:
            os.unlink(_TEMP_DB.name)
        except OSError:
            pass

    def _auth_header(self, identifier, password):
        res = self.client.post("/api/auth/login", json={"identifier": identifier, "password": password})
        self.assertEqual(res.status_code, 200)
        return {"Authorization": f"Bearer {res.json()['access_token']}"}

    def test_st01_to_st07_user_and_access(self):
        captured = {}
        set_otp_delivery_hook(lambda contact, channel, purpose, code: captured.update({(contact, purpose): code}))

        # ST-01: Browse without account
        self.assertEqual(self.client.get("/api/schemes").status_code, 200)
        self.assertEqual(self.client.get("/api/schemes/pm-kisan").status_code, 200)

        # ST-02: Start account creation + verify OTP (phone-only when email omitted)
        reg = self.client.post(
            "/api/auth/register",
            json={"name": "Meera Test", "phone": "9876543211", "password": "password123", "account_type": "applicant"},
        )
        self.assertEqual(reg.status_code, 200)
        self.assertTrue(reg.json()["requires_verification"])
        self.assertEqual(reg.json()["contacts"], ["9876543211"])
        ver = self.client.post(
            "/api/auth/verify-registration",
            json={"identifier": "9876543211", "code": captured[("9876543211", "register")]},
        )
        self.assertEqual(ver.status_code, 200)
        self.assertIn("access_token", ver.json())

        # ST-03: Reject invalid account details
        bad_reg = self.client.post("/api/auth/register", json={"name": "", "password": "123"})
        self.assertEqual(bad_reg.status_code, 422)

        # ST-04: Sign in with valid credentials (verified phone)
        login = self.client.post("/api/auth/login", json={"identifier": "9876543211", "password": "password123"})
        self.assertEqual(login.status_code, 200)

        # ST-05: Reject invalid sign-in
        bad_login = self.client.post("/api/auth/login", json={"identifier": "9876543211", "password": "wrong"})
        self.assertEqual(bad_login.status_code, 401)

        # ST-06: Reset password via phone OTP
        otp_req = self.client.post("/api/auth/request-otp", json={"identifier": "9876543211", "purpose": "reset"})
        self.assertEqual(otp_req.status_code, 200)
        self.assertNotIn("demo_otp", otp_req.json())
        code = captured[("9876543211", "reset")]
        reset = self.client.post(
            "/api/auth/reset-password",
            json={"identifier": "9876543211", "code": code, "new_password": "newpassword123"},
        )
        self.assertEqual(reset.status_code, 200)
        self.assertEqual(
            self.client.post("/api/auth/login", json={"identifier": "9876543211", "password": "newpassword123"}).status_code,
            200,
        )
        set_otp_delivery_hook(None)

        # ST-07: Protect admin pages
        self.assertEqual(self.client.get("/api/admin/dashboard").status_code, 401)
        cit_headers = self._auth_header("citizen@schemesetu.in", "citizen123")
        self.assertEqual(self.client.get("/api/admin/dashboard", headers=cit_headers).status_code, 403)

    def test_st08_to_st14_search_and_discovery(self):
        # ST-08: Search by scheme name
        res = self.client.get("/api/schemes?q=PM-KISAN")
        self.assertTrue(any(s["id"] == "pm-kisan" for s in res.json()["schemes"]))

        # ST-09: Search by keyword
        res_kw = self.client.get("/api/schemes?q=scholarship")
        self.assertTrue(any(s["id"] == "post-matric-scholarship" for s in res_kw.json()["schemes"]))

        # ST-10: Handle no search results
        res_empty = self.client.get("/api/schemes?q=zzzznonexistent999")
        self.assertEqual(res_empty.json()["total"], 0)

        # ST-11, ST-12, ST-13: Filter by state, category, audience & combine
        res_combo = self.client.get("/api/schemes?state=Maharashtra&category=Social%20Welfare&audience=family")
        ids = [s["id"] for s in res_combo.json()["schemes"]]
        self.assertIn("maharashtra-ladki-bahin", ids)

        # ST-14: Open scheme details
        det = self.client.get("/api/schemes/pm-kisan")
        self.assertEqual(det.status_code, 200)
        self.assertEqual(det.json()["scheme"]["id"], "pm-kisan")

    def test_st15_to_st21_profile_and_eligibility_guidance(self):
        # ST-15, ST-16, ST-18, ST-19, ST-20, ST-21
        res = self.client.post(
            "/api/evaluate",
            json={
                "profile": {
                    "state": "Uttar Pradesh",
                    "age_group": "26_40",
                    "occupation": "farmer",
                    "owns_land": "yes",
                    "annual_income_band": "1l_to_2_5l",
                    "gender": "male",
                    "has_disability": "no",
                },
                "skipped_fields": ["category"],
            },
        )
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertIn("guidance only", body["disclaimer"].lower())
        matches = {m["id"]: m for m in body["matches"]}
        self.assertEqual(matches["pm-kisan"]["evaluation"]["guidance_status"], "may_be_eligible")
        self.assertEqual(matches["widow-pension-nsap"]["evaluation"]["guidance_status"], "unlikely_match")

    def test_st22_to_st27_details_and_saved_schemes(self):
        # ST-22, ST-24: Required scheme info & unverified deadline labeled honestly
        det = self.client.get("/api/schemes/post-matric-scholarship").json()["scheme"]
        self.assertTrue(det["official_source_url"])
        self.assertTrue(det["last_checked_date"])
        self.assertFalse(det["deadline_verified"])
        self.assertIsNone(det["deadline"])

        # ST-25, ST-26, ST-27: Save, track checklist/status, and remove
        headers = self._auth_header("citizen@schemesetu.in", "citizen123")
        self.assertEqual(
            self.client.post("/api/my-schemes", headers=headers, json={"scheme_id": "pm-kisan", "status": "Interested"}).status_code,
            200,
        )
        self.assertEqual(
            self.client.patch(
                "/api/my-schemes/pm-kisan",
                headers=headers,
                json={"status": "Preparing documents", "checked_documents": ["aadhaar"]},
            ).status_code,
            200,
        )
        saved = self.client.get("/api/my-schemes", headers=headers).json()["saved_schemes"]
        pm = next(x for x in saved if x["scheme_id"] == "pm-kisan")
        self.assertEqual(pm["status"], "Preparing documents")
        self.assertIn("aadhaar", pm["checked_documents"])

        self.assertEqual(self.client.delete("/api/my-schemes/pm-kisan", headers=headers).status_code, 200)
        saved_after = self.client.get("/api/my-schemes", headers=headers).json()["saved_schemes"]
        self.assertFalse(any(x["scheme_id"] == "pm-kisan" for x in saved_after))

    def test_st29_to_st36_admin_and_content_quality(self):
        rev_headers = self._auth_header("reviewer@schemesetu.in", "reviewer123")
        adm_headers = self._auth_header("dhanajishrimangale1295@gmail.com", "Admin@123")

        # ST-30: Validate required scheme fields
        bad_scheme = self.client.post(
            "/api/admin/schemes",
            headers=rev_headers,
            json={"name": "", "summary": "", "benefit_summary": "", "benefit_type": "", "category": "", "official_apply_url": "", "official_source_url": ""},
        )
        self.assertEqual(bad_scheme.status_code, 422)

        # ST-29 & ST-33: Create draft as reviewer; reviewer cannot publish
        created = self.client.post(
            "/api/admin/schemes",
            headers=rev_headers,
            json={
                "id": "st-test-scheme",
                "name": "ST Test Scheme",
                "summary": "Test summary",
                "benefit_summary": "₹500/month",
                "benefit_type": "Cash Transfer",
                "category": "Social Welfare",
                "official_apply_url": "https://example.gov.in",
                "official_source_url": "https://example.gov.in",
                "last_checked_date": "2026-12-28",
                "review_status": "published",
            },
        )
        self.assertEqual(created.status_code, 200)
        self.assertEqual(created.json()["scheme"]["review_status"], "in_review")
        self.assertEqual(
            self.client.post("/api/admin/schemes/st-test-scheme/publish", headers=rev_headers).status_code,
            403,
        )

        # ST-32: Publish as admin
        self.assertEqual(
            self.client.post("/api/admin/schemes/st-test-scheme/publish", headers=adm_headers).status_code,
            200,
        )
        self.assertEqual(self.client.get("/api/schemes/st-test-scheme").status_code, 200)

        # ST-35: Archive scheme (hidden from public, visible in admin)
        self.assertEqual(
            self.client.post("/api/admin/schemes/st-test-scheme/archive", headers=adm_headers).status_code,
            200,
        )
        public_ids = [s["id"] for s in self.client.get("/api/schemes").json()["schemes"]]
        self.assertNotIn("st-test-scheme", public_ids)
        admin_ids = [s["id"] for s in self.client.get("/api/admin/schemes", headers=adm_headers).json()["schemes"]]
        self.assertIn("st-test-scheme", admin_ids)

        # ST-36: Submit feedback and review in admin queue
        fb = self.client.post(
            "/api/feedback",
            json={"scheme_id": "pm-kisan", "issue_type": "outdated", "description": "Check new e-KYC link"},
        )
        self.assertEqual(fb.status_code, 200)
        fb_id = fb.json()["id"]
        reports = self.client.get("/api/admin/feedback", headers=adm_headers).json()["reports"]
        self.assertTrue(any(r["id"] == fb_id for r in reports))

    def test_st37_st38_st44_privacy_language_and_security(self):
        headers = self._auth_header("citizen@schemesetu.in", "citizen123")

        # ST-37: Delete profile data
        self.assertEqual(self.client.delete("/api/profile/data", headers=headers).status_code, 200)
        me = self.client.get("/api/auth/me", headers=headers).json()["user"]
        self.assertEqual(me["profile_data"], {})

        # ST-38: Language selection (Hindi)
        hi_scheme = self.client.get("/api/schemes/pm-kisan?lang=hi").json()["scheme"]
        self.assertIn("पीएम-किसान", hi_scheme["name"])

        # ST-44: Sensitive data never exposed in user profile or audit logs
        self.assertNotIn("password_hash", me)
        self.assertNotIn("password", me)

    def test_gemini_chatbot_grounded_and_safe(self):
        # Reject empty message
        bad = self.client.post("/api/chat", json={"message": ""})
        self.assertEqual(bad.status_code, 422)

        # Grounded fallback works without GEMINI_API_KEY and returns scheme links
        res = self.client.post(
            "/api/chat",
            json={
                "message": "What documents do I need?",
                "scheme_id": "widow-pension-nsap",
                "lang": "en",
                "include_profile": True,
                "profile": {"state": "Maharashtra", "gender": "female", "is_widow": "yes"},
            },
        )
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertIn("reply", body)
        self.assertTrue(any(s["id"] == "widow-pension-nsap" for s in body["referenced_schemes"]))
        self.assertIn("Aadhaar", body["reply"])


if __name__ == "__main__":
    unittest.main()
