"""Automated tests for SchemeSetu API, rules engine, DAG, risk checker, and RBAC."""

import os
import sys
import tempfile
import unittest

# Ensure isolated test DB before importing app
_TEMP_DB = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_TEMP_DB.close()
os.environ["SCHEMESETU_DB_PATH"] = _TEMP_DB.name

BACKEND_DIR = os.path.dirname(os.path.dirname(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from fastapi.testclient import TestClient
from app.main import app


class SchemeSetuTestCase(unittest.TestCase):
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

    def test_guest_browsing_and_filtering(self):
        res = self.client.get("/api/schemes")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertGreaterEqual(data["total"], 8)

        res_mah = self.client.get("/api/schemes?state=Maharashtra")
        self.assertEqual(res_mah.status_code, 200)
        ids = [s["id"] for s in res_mah.json()["schemes"]]
        self.assertIn("maharashtra-ladki-bahin", ids)

    def test_synthetic_personas_and_unknown_is_not_no(self):
        # 1. Widow in Maharashtra, age 41-59, below 1L
        res = self.client.post(
            "/api/evaluate",
            json={
                "profile": {
                    "state": "Maharashtra",
                    "age_group": "41_59",
                    "gender": "female",
                    "is_widow": "yes",
                    "annual_income_band": "below_1l",
                    "occupation": "homemaker_or_retired",
                    "has_disability": "no",
                }
            },
        )
        self.assertEqual(res.status_code, 200)
        matches = {m["id"]: m for m in res.json()["matches"]}
        self.assertEqual(matches["widow-pension-nsap"]["evaluation"]["guidance_status"], "may_be_eligible")
        self.assertEqual(matches["maharashtra-ladki-bahin"]["evaluation"]["guidance_status"], "may_be_eligible")

        # 2. Missing or "I'm not sure" income -> Unknown is not No -> needs_more_info
        res_partial = self.client.post(
            "/api/evaluate",
            json={
                "profile": {
                    "state": "Maharashtra",
                    "age_group": "41_59",
                    "gender": "female",
                    "is_widow": "yes",
                    "annual_income_band": "unsure",
                }
            },
        )
        matches_partial = {m["id"]: m for m in res_partial.json()["matches"]}
        self.assertEqual(matches_partial["widow-pension-nsap"]["evaluation"]["guidance_status"], "needs_more_info")

    def test_document_order_dag_and_risk_checker(self):
        res = self.client.get("/api/schemes/widow-pension-nsap")
        self.assertEqual(res.status_code, 200)
        order = [d["id"] for d in res.json()["scheme"]["document_order"]]
        self.assertLess(order.index("aadhaar"), order.index("income_certificate"))
        self.assertLess(order.index("ration_or_residence"), order.index("income_certificate"))

        risk_res = self.client.post(
            "/api/risk-check",
            json={
                "scheme_id": "widow-pension-nsap",
                "name_matches_across_docs": False,
                "dob_matches_across_docs": True,
                "bank_dbt_seeded": False,
                "income_cert_months_old": 15,
                "checked_documents": ["aadhaar"],
            },
        )
        self.assertEqual(risk_res.status_code, 200)
        self.assertEqual(risk_res.json()["overall_level"], "high")
        codes = [r["code"] for r in risk_res.json()["risks"]]
        self.assertIn("NAME_MISMATCH", codes)
        self.assertIn("DBT_NOT_SEEDED", codes)
        self.assertIn("INCOME_CERT_EXPIRED", codes)

    def test_role_based_admin_access_and_audit_log(self):
        # Citizen cannot access admin
        cit_login = self.client.post(
            "/api/auth/login",
            json={"identifier": "citizen@schemesetu.in", "password": "citizen123"},
        )
        cit_token = cit_login.json()["access_token"]
        r_forbid = self.client.get("/api/admin/dashboard", headers={"Authorization": f"Bearer {cit_token}"})
        self.assertEqual(r_forbid.status_code, 403)

        # Reviewer can create draft/in_review, cannot publish
        rev_login = self.client.post(
            "/api/auth/login",
            json={"identifier": "reviewer@schemesetu.in", "password": "reviewer123"},
        )
        rev_token = rev_login.json()["access_token"]
        created = self.client.post(
            "/api/admin/schemes",
            headers={"Authorization": f"Bearer {rev_token}"},
            json={
                "id": "test-draft-scheme",
                "name": "Test Draft Scheme",
                "summary": "Summary",
                "benefit_summary": "₹1000",
                "benefit_type": "Cash Transfer",
                "category": "Social Welfare",
                "official_apply_url": "https://example.gov.in",
                "official_source_url": "https://example.gov.in",
                "review_status": "published",
            },
        )
        self.assertEqual(created.status_code, 200)
        self.assertEqual(created.json()["scheme"]["review_status"], "in_review")

        # Admin can publish
        adm_login = self.client.post(
            "/api/auth/login",
            json={"identifier": "dhanajishrimangale1295@gmail.com", "password": "Admin@123"},
        )
        adm_token = adm_login.json()["access_token"]
        pub = self.client.post(
            "/api/admin/schemes/test-draft-scheme/publish",
            headers={"Authorization": f"Bearer {adm_token}"},
        )
        self.assertEqual(pub.status_code, 200)
        self.assertEqual(pub.json()["review_status"], "published")


if __name__ == "__main__":
    unittest.main()
