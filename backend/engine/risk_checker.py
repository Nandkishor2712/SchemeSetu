"""Pre-submission Rejection-Risk Checker for catching common paperwork mismatches."""

from typing import Any, Dict, List


def check_rejection_risks(
    scheme: Dict[str, Any],
    readiness_input: Dict[str, Any],
) -> Dict[str, Any]:
    """Evaluate pre-submission rejection risks without storing sensitive IDs.

    Expected readiness_input keys (all optional booleans/numbers):
      - name_matches_across_docs: bool (default True)
      - dob_matches_across_docs: bool (default True)
      - bank_dbt_seeded: bool (default True)
      - income_cert_months_old: int | None
      - missing_docs_count: int (default 0)
    """
    risks: List[Dict[str, str]] = []
    required_docs = scheme.get("required_documents") or []

    if readiness_input.get("name_matches_across_docs") is False:
        risks.append(
            {
                "severity": "high",
                "code": "NAME_MISMATCH",
                "title": "Name spelling mismatch across documents",
                "detail": "Even a minor spelling or middle-name difference between Aadhaar, Bank Passbook, and certificates often causes rejection.",
                "action": "Update Aadhaar or Bank KYC so the exact name spelling matches before submitting.",
            }
        )

    if readiness_input.get("dob_matches_across_docs") is False:
        risks.append(
            {
                "severity": "high",
                "code": "DOB_MISMATCH",
                "title": "Date of Birth / Age mismatch",
                "detail": "Age-gated schemes (pensions, scholarships) reject files if Aadhaar year-of-birth differs from school/birth proof.",
                "action": "Correct the date of birth on your primary ID or obtain an official age certificate.",
            }
        )

    if "bank_passbook" in required_docs and readiness_input.get("bank_dbt_seeded") is False:
        risks.append(
            {
                "severity": "high",
                "code": "DBT_NOT_SEEDED",
                "title": "Bank account may not be Aadhaar-seeded (DBT)",
                "detail": "Direct Benefit Transfer payments fail if your bank account is not mapped to NPCI/Aadhaar.",
                "action": "Visit your bank branch and submit an Aadhaar DBT seeding / NPCI mapping form.",
            }
        )

    income_months = readiness_input.get("income_cert_months_old")
    if "income_certificate" in required_docs and isinstance(income_months, (int, float)) and income_months > 12:
        risks.append(
            {
                "severity": "medium",
                "code": "INCOME_CERT_EXPIRED",
                "title": "Income Certificate may be expired",
                "detail": f"Your income certificate is {int(income_months)} months old. Most portals require a certificate issued within the last 6–12 months.",
                "action": "Renew your Income Certificate at the Tehsil / e-District / Aaple Sarkar portal before applying.",
            }
        )

    missing_count = readiness_input.get("missing_docs_count", 0)
    if isinstance(missing_count, int) and missing_count > 0:
        risks.append(
            {
                "severity": "medium",
                "code": "INCOMPLETE_DOCS",
                "title": f"{missing_count} required document(s) still unchecked",
                "detail": "Submitting an incomplete file leads to send-backs and wasted trips.",
                "action": "Follow the Document Order Map above to collect prerequisite certificates first.",
            }
        )

    overall_level = "clear"
    if any(r["severity"] == "high" for r in risks):
        overall_level = "high"
    elif any(r["severity"] == "medium" for r in risks):
        overall_level = "medium"

    return {
        "overall_level": overall_level,
        "risk_count": len(risks),
        "risks": risks,
    }
