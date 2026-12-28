"""Synthetic Persona Evaluation Report for SchemeSetu (no real personal data)."""

import os
import sys
import yaml

BACKEND_DIR = os.path.dirname(__file__)
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from engine.dag import build_document_order
from engine.rules_engine import evaluate_scheme

SYNTHETIC_PERSONAS = [
    {
        "name": "Persona 1: Widow in Maharashtra (low-income)",
        "profile": {
            "state": "Maharashtra",
            "age_group": "41_59",
            "gender": "female",
            "is_widow": "yes",
            "annual_income_band": "below_1l",
            "occupation": "homemaker_or_retired",
            "has_disability": "no",
        },
        "target_scheme": "widow-pension-nsap",
        "expected_status": "may_be_eligible",
    },
    {
        "name": "Persona 2: Landholding Farmer (UP)",
        "profile": {
            "state": "Uttar Pradesh",
            "age_group": "26_40",
            "occupation": "farmer",
            "owns_land": "yes",
            "annual_income_band": "1l_to_2_5l",
            "gender": "male",
            "has_disability": "no",
        },
        "target_scheme": "pm-kisan",
        "expected_status": "may_be_eligible",
    },
    {
        "name": "Persona 3: SC/OBC Student (18-25, low-income)",
        "profile": {
            "state": "Delhi",
            "age_group": "18_25",
            "occupation": "student",
            "annual_income_band": "1l_to_2_5l",
            "category": "sc_st",
            "gender": "female",
            "is_widow": "no",
            "has_disability": "no",
        },
        "target_scheme": "post-matric-scholarship",
        "expected_status": "may_be_eligible",
    },
    {
        "name": "Persona 4: Senior Citizen (60+, below 1L)",
        "profile": {
            "state": "Karnataka",
            "age_group": "60_plus",
            "occupation": "homemaker_or_retired",
            "annual_income_band": "below_1l",
            "gender": "male",
            "has_disability": "no",
        },
        "target_scheme": "old-age-pension-nsap",
        "expected_status": "may_be_eligible",
    },
    {
        "name": "Persona 5: Person with Disability (40%+)",
        "profile": {
            "state": "Maharashtra",
            "age_group": "26_40",
            "occupation": "worker",
            "annual_income_band": "below_1l",
            "gender": "male",
            "has_disability": "yes",
        },
        "target_scheme": "disability-pension-igndps",
        "expected_status": "may_be_eligible",
    },
    {
        "name": "Persona 6: Uncertain/Incomplete Case (income skipped)",
        "profile": {
            "state": "Maharashtra",
            "age_group": "41_59",
            "gender": "female",
            "is_widow": "yes",
        },
        "target_scheme": "widow-pension-nsap",
        "expected_status": "needs_more_info",
    },
]


def run_evaluation():
    with open(os.path.join(BACKEND_DIR, "rules", "schemes.yaml"), "r", encoding="utf-8") as f:
        schemes_list = yaml.safe_load(f)["schemes"]
    schemes = {s["id"]: s for s in schemes_list}

    passed = 0
    checklist_ok = 0

    print("=== SchemeSetu Synthetic Persona Evaluation Report ===\n")
    for p in SYNTHETIC_PERSONAS:
        scheme = schemes[p["target_scheme"]]
        res = evaluate_scheme(scheme, p["profile"])
        dag = build_document_order(scheme["required_documents"])
        dag_ids = {d["id"] for d in dag}
        docs_complete = all(req in dag_ids for req in scheme["required_documents"])

        ok = res["guidance_status"] == p["expected_status"]
        if ok:
            passed += 1
        if docs_complete:
            checklist_ok += 1

        print(f"[{'PASS' if ok else 'FAIL'}] {p['name']}")
        print(f"       Target: {p['target_scheme']} | Expected: {p['expected_status']} | Got: {res['guidance_status']}")
        print(f"       Checklist complete: {docs_complete} ({len(dag)} ordered steps)\n")

    total = len(SYNTHETIC_PERSONAS)
    print(f"Summary: Eligibility Accuracy = {passed}/{total} ({round(passed/total*100)}%)")
    print(f"Summary: Checklist Completeness = {checklist_ok}/{total} ({round(checklist_ok/total*100)}%)")


if __name__ == "__main__":
    run_evaluation()
