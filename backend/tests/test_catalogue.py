"""Catalogue completeness, idempotency, state-scoping, and coverage tests."""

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
from app.database import SessionLocal
from app.main import app
from app.models import Scheme
from app.seed import seed_database


class CatalogueTests(unittest.TestCase):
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

    def test_seed_idempotency_no_duplicates(self):
        db = SessionLocal()
        try:
            count_before = db.query(Scheme).count()
            seed_database(db)
            count_after = db.query(Scheme).count()
            self.assertEqual(count_before, count_after)
            self.assertGreaterEqual(count_after, 60)
        finally:
            db.close()

    def test_state_scoping_and_alias_search(self):
        # Karnataka filter includes Karnataka schemes + All India, excludes Maharashtra/West Bengal
        res = self.client.get("/api/schemes?state=Karnataka")
        self.assertEqual(res.status_code, 200)
        ids = [s["id"] for s in res.json()["schemes"]]
        self.assertIn("karnataka-gruha-lakshmi", ids)
        self.assertIn("pm-kisan", ids)
        self.assertNotIn("maharashtra-ladki-bahin", ids)
        self.assertNotIn("wb-lakshmir-bhandar", ids)

        # Alias search ("Kanyashree" / "SSPY")
        wb_res = self.client.get("/api/schemes?q=Kanyashree")
        self.assertTrue(any(s["id"] == "wb-kanyashree" for s in wb_res.json()["schemes"]))

    def test_unverified_records_not_public_but_in_admin_and_coverage(self):
        public_ids = {s["id"] for s in self.client.get("/api/schemes").json()["schemes"]}
        self.assertNotIn("nmms-scholarship", public_ids)
        self.assertNotIn("post-matric-sc", public_ids)

        adm = self.client.post("/api/auth/login", json={"identifier": "dhanajishrimangale1295@gmail.com", "password": "Admin@123"})
        headers = {"Authorization": f"Bearer {adm.json()['access_token']}"}
        admin_ids = {s["id"] for s in self.client.get("/api/admin/schemes", headers=headers).json()["schemes"]}
        self.assertIn("nmms-scholarship", admin_ids)
        self.assertIn("post-matric-sc", admin_ids)
        self.assertIn("post-matric-obc", admin_ids)

        cov = self.client.get("/api/coverage").json()
        self.assertEqual(len(cov["jurisdictions"]), 36)  # 28 States + 8 UTs
        self.assertGreater(cov["needs_review_records"], 0)

    def test_admin_cannot_demote_own_admin_role(self):
        adm = self.client.post("/api/auth/login", json={"identifier": "dhanajishrimangale1295@gmail.com", "password": "Admin@123"})
        self.assertEqual(adm.status_code, 200)
        token = adm.json()["access_token"]
        admin_id = adm.json()["user"]["id"]
        res = self.client.patch(
            f"/api/admin/users/{admin_id}/role",
            headers={"Authorization": f"Bearer {token}"},
            json={"role": "applicant"},
        )
        self.assertEqual(res.status_code, 400)


if __name__ == "__main__":
    unittest.main()
