"""Regression tests for SchemeSetu's conditional questionnaire and matching logic."""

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
from app.main import app


class QuestionnaireRegressionTests(unittest.TestCase):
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

    def test_under18_female_student_never_sees_widow_question(self):
        """Reported case: under_18 + female + student must NOT show is_widow."""
        res = self.client.post(
            "/api/evaluate",
            json={
                "profile": {
                    "is_indian": "yes",
                    "state": "Maharashtra",
                    "age_group": "under_18",
                    "occupation": "student",
                    "annual_income_band": "below_1l",
                    "gender": "female",
                }
            },
        )
        self.assertEqual(res.status_code, 200)
        q_fields = [q["field"] for q in res.json()["applicable_questions"]]
        self.assertNotIn("is_widow", q_fields)
        self.assertNotIn("owns_land", q_fields)

    def test_adult_female_widow_condition_and_pruning(self):
        """Adult female 41_59 with below_1l sees is_widow; changing age/income prunes it."""
        res_show = self.client.post(
            "/api/evaluate",
            json={
                "profile": {
                    "is_indian": "yes",
                    "state": "Maharashtra",
                    "age_group": "41_59",
                    "annual_income_band": "below_1l",
                    "gender": "female",
                    "is_widow": "yes",
                }
            },
        )
        self.assertIn("is_widow", [q["field"] for q in res_show.json()["applicable_questions"]])
        self.assertEqual(res_show.json()["pruned_profile"].get("is_widow"), "yes")

        # Change income to above_5l -> is_widow no longer applicable and pruned
        res_pruned = self.client.post(
            "/api/evaluate",
            json={
                "profile": {
                    "is_indian": "yes",
                    "state": "Maharashtra",
                    "age_group": "41_59",
                    "annual_income_band": "above_5l",
                    "gender": "female",
                    "is_widow": "yes",
                }
            },
        )
        self.assertNotIn("is_widow", [q["field"] for q in res_pruned.json()["applicable_questions"]])
        self.assertNotIn("is_widow", res_pruned.json()["pruned_profile"])

    def test_changing_occupation_prunes_owns_land_and_updates_matches(self):
        """Changing from farmer (owns_land=yes) to student must prune owns_land and not match pm-kisan."""
        res = self.client.post(
            "/api/evaluate",
            json={
                "profile": {
                    "is_indian": "yes",
                    "state": "Uttar Pradesh",
                    "age_group": "18_25",
                    "occupation": "student",
                    "owns_land": "yes",
                    "annual_income_band": "1l_to_2_5l",
                    "category": "sc_st",
                    "gender": "male",
                    "has_disability": "no",
                }
            },
        )
        self.assertNotIn("owns_land", [q["field"] for q in res.json()["applicable_questions"]])
        self.assertNotIn("owns_land", res.json()["pruned_profile"])
        matches = {m["id"]: m for m in res.json()["matches"]}
        self.assertEqual(matches["pm-kisan"]["evaluation"]["guidance_status"], "unlikely_match")
        self.assertEqual(matches["post-matric-scholarship"]["evaluation"]["guidance_status"], "may_be_eligible")

    def test_unsure_state_does_not_reject_state_schemes(self):
        """Unsure/skipped state must result in needs_more_info, not unlikely_match."""
        res = self.client.post(
            "/api/evaluate",
            json={
                "profile": {
                    "is_indian": "yes",
                    "state": "unsure",
                    "age_group": "26_40",
                    "annual_income_band": "below_1l",
                    "gender": "female",
                }
            },
        )
        matches = {m["id"]: m for m in res.json()["matches"]}
        self.assertEqual(matches["maharashtra-ladki-bahin"]["evaluation"]["guidance_status"], "needs_more_info")

    def test_changing_state_updates_state_schemes(self):
        """Switching state from Maharashtra to Karnataka flips state-specific matches."""
        res_ka = self.client.post(
            "/api/evaluate",
            json={
                "profile": {
                    "is_indian": "yes",
                    "state": "Karnataka",
                    "age_group": "26_40",
                    "annual_income_band": "below_1l",
                    "gender": "female",
                }
            },
        )
        matches = {m["id"]: m for m in res_ka.json()["matches"]}
        self.assertEqual(matches["karnataka-gruha-lakshmi"]["evaluation"]["guidance_status"], "may_be_eligible")
        self.assertEqual(matches["maharashtra-ladki-bahin"]["evaluation"]["guidance_status"], "unlikely_match")


if __name__ == "__main__":
    unittest.main()
