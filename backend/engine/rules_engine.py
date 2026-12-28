"""Deterministic tri-state rules engine and adaptive question flow."""

import os
from typing import Any, Dict, List, Optional
import yaml

RULES_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "rules")


def load_questions() -> List[Dict[str, Any]]:
    """Load guided questionnaire definitions from YAML."""
    path = os.path.join(RULES_DIR, "questions.yaml")
    with open(path, "r", encoding="utf-8") as f:
        data = yaml.safe_load(f) or {}
    return sorted(data.get("questions", []), key=lambda q: q.get("order", 999))


def _eval_single_rule(rule: Dict[str, Any], profile: Dict[str, Any]) -> str:
    """Evaluate a single rule against profile data.

    Returns 'met', 'not_met', or 'unknown'.
    'Unknown is not No': missing or skipped fields never silently reject.
    """
    field = rule.get("field")
    operator = rule.get("operator", "eq")
    expected = rule.get("value")

    actual = profile.get(field)
    if actual is None or actual == "" or actual in ("skip", "unsure"):
        return "unknown"

    if operator == "eq":
        return "met" if actual == expected else "not_met"
    if operator == "neq":
        return "met" if actual != expected else "not_met"
    if operator == "in":
        return "met" if actual in (expected or []) else "not_met"
    if operator == "not_in":
        return "met" if actual not in (expected or []) else "not_met"
    return "unknown"


def evaluate_scheme(scheme: Dict[str, Any], profile: Dict[str, Any]) -> Dict[str, Any]:
    """Evaluate all eligibility rules for a scheme and return guidance + explanations."""
    rules = scheme.get("eligibility_rules") or []
    rule_results = []
    met_count = 0
    not_met_count = 0
    unknown_fields: List[str] = []

    for rule in rules:
        status = _eval_single_rule(rule, profile)
        if status == "met":
            met_count += 1
        elif status == "not_met":
            not_met_count += 1
        else:
            field = rule.get("field")
            if field and field not in unknown_fields:
                unknown_fields.append(field)

        rule_results.append(
            {
                "field": rule.get("field"),
                "label": rule.get("label", rule.get("field")),
                "status": status,  # met | not_met | unknown
            }
        )

    if profile.get("is_indian") == "no":
        guidance_status = "unlikely_match"
        guidance_label = "Indian citizenship/residency is generally required"
    elif not_met_count > 0:
        guidance_status = "unlikely_match"
        guidance_label = "May not fit based on current answers"
    elif len(unknown_fields) > 0:
        guidance_status = "needs_more_info"
        guidance_label = "Needs more info to confirm"
    else:
        guidance_status = "may_be_eligible"
        guidance_label = "You may be eligible"

    total = len(rules) or 1
    match_score = round((met_count / total) * 100)

    return {
        "scheme_id": scheme["id"],
        "guidance_status": guidance_status,  # may_be_eligible | needs_more_info | unlikely_match
        "guidance_label": guidance_label,
        "disclaimer": "Guidance only — please verify against official scheme rules before applying.",
        "match_score": match_score,
        "met_count": met_count,
        "total_rules": len(rules),
        "unknown_fields": unknown_fields,
        "explanations": rule_results,
    }


def _eval_show_if(cond: Any, profile: Dict[str, Any]) -> bool:
    """Evaluate a show_if condition tree against profile data.

    Supports:
      - {"all": [cond1, cond2, ...]} (logical AND)
      - {"any": [cond1, cond2, ...]} (logical OR)
      - {"field": "<name>", "equals"|"neq"|"in"|"not_in": <val>}
    """
    if not cond:
        return True
    if "all" in cond:
        return all(_eval_show_if(c, profile) for c in (cond.get("all") or []))
    if "any" in cond:
        return any(_eval_show_if(c, profile) for c in (cond.get("any") or []))

    field = cond.get("field")
    if not field:
        return True
    actual = profile.get(field)

    if "equals" in cond:
        return actual == cond["equals"]
    if "neq" in cond:
        return actual != cond["neq"]
    if "in" in cond:
        return actual in (cond.get("in") or [])
    if "not_in" in cond:
        return actual not in (cond.get("not_in") or [])
    return True


def get_applicable_questions(profile: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Return questions filtered by multi-condition show_if rules."""
    questions = load_questions()
    applicable = []
    for q in questions:
        if not _eval_show_if(q.get("show_if"), profile):
            continue
        applicable.append(q)
    return applicable


def prune_inapplicable_answers(
    profile: Dict[str, Any],
    skipped_fields: Optional[List[str]] = None,
) -> tuple[Dict[str, Any], List[str]]:
    """Remove answers and skipped markers for questions that are no longer applicable."""
    cleaned = dict(profile or {})
    cleaned_skipped = list(skipped_fields or [])

    # Iterate to fixed point in case removing one answer affects downstream show_if
    for _ in range(5):
        applicable_fields = {q["field"] for q in get_applicable_questions(cleaned)}
        removed = [k for k in list(cleaned.keys()) if k not in applicable_fields]
        for k in removed:
            cleaned.pop(k, None)
        cleaned_skipped = [f for f in cleaned_skipped if f in applicable_fields]
        if not removed:
            break

    return cleaned, cleaned_skipped


def get_next_question(profile: Dict[str, Any], skipped_fields: Optional[List[str]] = None) -> Optional[Dict[str, Any]]:
    """Pick the next unanswered, non-skipped question for adaptive Q&A."""
    skipped = set(skipped_fields or [])
    for q in get_applicable_questions(profile):
        field = q["field"]
        val = profile.get(field)
        if (val is None or val == "") and field not in skipped:
            return q
    return None
