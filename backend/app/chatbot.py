"""Gemini-powered grounded help chatbot with rate limiting and safe fallback."""

import json
import logging
import os
import time
import urllib.error
import urllib.request
from collections import defaultdict
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from engine.dag import build_document_order
from engine.rules_engine import evaluate_scheme
from .models import Scheme

logger = logging.getLogger("schemesetu.chatbot")

GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")
RATE_LIMIT_WINDOW_SEC = 60
RATE_LIMIT_MAX_REQUESTS = 20
_RATE_BUCKETS: Dict[str, List[float]] = defaultdict(list)

LANG_NAMES = {
    "en": "English",
    "hi": "Hindi (हिन्दी)",
    "mr": "Marathi (मराठी)",
}


def check_rate_limit(client_key: str) -> bool:
    """Return True if within rate limit, False if exceeded."""
    now = time.time()
    recent = [t for t in _RATE_BUCKETS[client_key] if now - t < RATE_LIMIT_WINDOW_SEC]
    _RATE_BUCKETS[client_key] = recent
    if len(recent) >= RATE_LIMIT_MAX_REQUESTS:
        return False
    recent.append(now)
    return True


def _retrieve_relevant_schemes(
    db: Session,
    message: str,
    scheme_id: Optional[str],
    lang: str,
) -> List[Dict[str, Any]]:
    """Retrieve only published schemes relevant to the user's question."""
    published = db.query(Scheme).filter(Scheme.review_status == "published").all()
    selected: List[Scheme] = []

    if scheme_id:
        for s in published:
            if s.id == scheme_id:
                selected.append(s)
                break

    if not selected:
        words = [w for w in message.lower().split() if len(w) >= 3]
        scored = []
        for s in published:
            hay = f"{s.id} {s.name} {s.summary} {s.category} {s.benefit_summary} {' '.join(s.audiences or [])}".lower()
            score = sum(1 for w in words if w in hay)
            if score > 0:
                scored.append((score, s))
        scored.sort(key=lambda x: -x[0])
        selected = [s for _, s in scored[:3]]

    if not selected:
        selected = published[:3]

    context_list = []
    for s in selected:
        tr = (s.translations or {}).get(lang, {}) if lang != "en" else {}
        doc_order = build_document_order(s.required_documents or [], lang=lang)
        context_list.append(
            {
                "id": s.id,
                "name": tr.get("name") or s.name,
                "summary": tr.get("summary") or s.summary,
                "benefit_summary": tr.get("benefit_summary") or s.benefit_summary,
                "category": s.category,
                "states": s.states or ["All India"],
                "eligibility_text": s.eligibility_text,
                "eligibility_rules": s.eligibility_rules or [],
                "document_order": [
                    {"step": d["step"], "name": d["name"], "where_to_get": d["where_to_get"]}
                    for d in doc_order
                ],
                "application_steps": s.application_steps or [],
                "official_apply_url": s.official_apply_url,
                "official_source_url": s.official_source_url,
                "deadline": s.deadline if s.deadline_verified else "Unverified — check official portal",
                "last_checked_date": s.last_checked_date,
            }
        )
    return context_list


def _build_grounded_fallback(
    message: str,
    schemes: List[Dict[str, Any]],
    evaluations: Dict[str, Any],
    lang: str,
) -> str:
    """Deterministic grounded fallback when GEMINI_API_KEY is not configured or API is unavailable."""
    if not schemes:
        if lang == "hi":
            return "मुझे इस प्रश्न से जुड़ी कोई प्रकाशित योजना नहीं मिली। कृपया 'योजनाएं खोजें' पेज देखें या आधिकारिक myscheme.gov.in पोर्टल पर जांचें।"
        if lang == "mr":
            return "या प्रश्नाशी संबंधित कोणतीही प्रकाशित योजना सापडली नाही. कृपया 'योजना शोधा' पृष्ठ पहा किंवा अधिकृत myscheme.gov.in पोर्टल तपासा."
        return "I couldn't find a matching published scheme for that query. Try browsing Find Schemes or checking myscheme.gov.in."

    s = schemes[0]
    msg_lower = message.lower()
    ev = evaluations.get(s["id"])

    if "document" in msg_lower or "दस्तावेज़" in msg_lower or "कागदपत्र" in msg_lower:
        steps = "\n".join(
            f"{d['step']}. {d['name']} ({d['where_to_get']})" for d in s["document_order"]
        )
        return (
            f"For {s['name']}, collect documents in this order:\n{steps}\n\n"
            f"Guidance only — please confirm on the official source (last checked {s['last_checked_date']}): {s['official_source_url']}"
        )

    if ("why" in msg_lower or "match" in msg_lower or "क्यों" in msg_lower or "का" in msg_lower) and ev:
        lines = "\n".join(
            f"- [{ex['status'].upper()}] {ex['label']}" for ex in ev.get("explanations", [])
        )
        return (
            f"Guidance for {s['name']}: {ev['guidance_label']}.\n"
            f"Rule breakdown:\n{lines}\n\n"
            f"This is guidance only, not an official approval. Verify at: {s['official_source_url']}"
        )

    if "next" in msg_lower or "step" in msg_lower or "आगे" in msg_lower or "पुढे" in msg_lower:
        steps = "\n".join(f"{i+1}. {st}" for i, st in enumerate(s["application_steps"]))
        return (
            f"Next steps for {s['name']}:\n{steps}\n\n"
            f"Official application portal: {s['official_apply_url']} (Last checked: {s['last_checked_date']})"
        )

    return (
        f"{s['name']}: {s['summary']}\n"
        f"Benefit: {s['benefit_summary']}\n"
        f"Eligibility guidance: {s['eligibility_text']}\n"
        f"Official source (last checked {s['last_checked_date']}): {s['official_source_url']}\n\n"
        "Note: This is guidance only — always confirm rules on the official portal."
    )


def generate_chat_response(
    db: Session,
    message: str,
    scheme_id: Optional[str] = None,
    lang: str = "en",
    include_profile: bool = False,
    profile: Optional[Dict[str, Any]] = None,
    history: Optional[List[Dict[str, str]]] = None,
) -> Dict[str, Any]:
    """Generate a grounded AI response using Gemini (with safe fallback if unavailable)."""
    schemes = _retrieve_relevant_schemes(db, message, scheme_id, lang)

    # Rules engine remains the authoritative source of eligibility guidance
    evaluations: Dict[str, Any] = {}
    if include_profile and profile:
        # Strip any accidental direct identifiers before evaluating/sending
        safe_profile = {
            k: v
            for k, v in profile.items()
            if k in {"state", "age_group", "occupation", "annual_income_band", "gender", "is_widow", "has_disability", "owns_land", "category"}
        }
        for s in schemes:
            evaluations[s["id"]] = evaluate_scheme(s, safe_profile)

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    referenced = [
        {
            "id": s["id"],
            "name": s["name"],
            "official_source_url": s["official_source_url"],
            "official_apply_url": s["official_apply_url"],
            "last_checked_date": s["last_checked_date"],
        }
        for s in schemes
    ]

    if not api_key:
        reply = _build_grounded_fallback(message, schemes, evaluations, lang)
        return {
            "reply": reply,
            "referenced_schemes": referenced,
            "mode": "grounded_fallback",
        }

    system_instruction = (
        f"You are SchemeSetu's helpful assistant. Respond in {LANG_NAMES.get(lang, 'English')}.\n"
        "STRICT RULES:\n"
        "1. Ground every scheme fact (benefits, eligibility, documents, steps, deadlines, links) ONLY in the APPROVED_SCHEMES JSON below.\n"
        "2. NEVER invent schemes, deadlines, amounts, or URLs. If something is missing or marked Unverified, say so honestly and direct the user to the official source link.\n"
        "3. Present eligibility as guidance only (e.g., 'You may be eligible'), NEVER guarantee qualification or approval. If RULES_ENGINE_EVALUATION is provided, explain its exact decision without changing it.\n"
        "4. NEVER ask for Aadhaar numbers, passwords, OTPs, bank account numbers, or document uploads.\n"
        "5. Keep explanations simple and short. If asking a follow-up question, remind the user they can say 'I'm not sure' or skip.\n\n"
        f"APPROVED_SCHEMES:\n{json.dumps(schemes, ensure_ascii=False)}\n"
    )
    if evaluations:
        system_instruction += f"\nRULES_ENGINE_EVALUATION (authoritative):\n{json.dumps(evaluations, ensure_ascii=False)}\n"

    contents = []
    for turn in (history or [])[-6:]:
        role = "user" if turn.get("role") == "user" else "model"
        text = str(turn.get("text", ""))[:600]
        if text:
            contents.append({"role": role, "parts": [{"text": text}]})
    contents.append({"role": "user", "parts": [{"text": message}]})

    payload = {
        "system_instruction": {"parts": [{"text": system_instruction}]},
        "contents": contents,
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 450},
    }

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent?key={api_key}"
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        candidates = data.get("candidates") or []
        parts = (candidates[0].get("content") or {}).get("parts") or [] if candidates else []
        reply_text = "".join(p.get("text", "") for p in parts).strip()
        if not reply_text:
            raise ValueError("Empty response from Gemini")
        return {
            "reply": reply_text,
            "referenced_schemes": referenced,
            "mode": "gemini",
        }
    except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, ValueError) as exc:
        logger.warning("Gemini API unavailable or timed out (%s); using grounded fallback.", type(exc).__name__)
        reply = _build_grounded_fallback(message, schemes, evaluations, lang)
        return {
            "reply": reply,
            "referenced_schemes": referenced,
            "mode": "grounded_fallback",
        }
