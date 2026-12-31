"""FastAPI application entrypoint for SchemeSetu."""

import logging
import os
import re
from contextlib import asynccontextmanager
from datetime import date, datetime
from typing import Any, Dict, List, Optional

from fastapi import Depends, FastAPI, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from engine.dag import build_document_order
from engine.risk_checker import check_rejection_risks
from engine.rules_engine import (
    evaluate_scheme,
    get_applicable_questions,
    get_next_question,
    prune_inapplicable_answers,
)

from .auth import (
    ALL_ROLES,
    OTP_COOLDOWN_SECONDS,
    PUBLIC_REGISTRATION_ROLES,
    create_access_token,
    create_and_send_otp,
    get_current_user,
    get_optional_user,
    hash_password,
    normalize_contact,
    require_admin,
    require_admin_or_reviewer,
    validate_email_format,
    validate_phone_format,
    verify_otp_record,
    verify_password,
)
from .otp_delivery import email_provider_configured, is_production, sms_is_configured, smtp_is_configured
from .database import Base, SessionLocal, engine, ensure_scheme_columns, get_db
from .models import AuditLog, CSCApplicant, FeedbackReport, LoginActivity, SavedScheme, Scheme, User
from .schemas import (
    CSCApplicantCreate,
    CSCApplicantUpdate,
    ChangeUnverifiedContactRequest,
    ChatRequest,
    EvaluateRequest,
    FeedbackCreate,
    FeedbackUpdate,
    LoginRequest,
    OTPRequest,
    OTPVerifyRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    ResetPasswordRequest,
    RiskCheckRequest,
    RoleUpdateRequest,
    SavedSchemeCreate,
    SavedSchemeUpdate,
    SchemeUpsert,
    UserStatusUpdateRequest,
)
from .chatbot import check_rate_limit, generate_chat_response
from .security import StampedeSafeCache, is_safe_public_url
from .seed import seed_database


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    ensure_scheme_columns(engine)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()
    ok, reason = smtp_is_configured()
    if not ok:
        msg = f"SMTP email OTP delivery is not configured: {reason}"
        if is_production():
            logging.getLogger("schemesetu.startup").error(msg)
        else:
            logging.getLogger("schemesetu.startup").warning(msg)
    yield


app = FastAPI(
    title="SchemeSetu API",
    description="Plain-Language Scheme Discovery & Application Readiness Assistant",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

_coverage_cache = StampedeSafeCache(ttl_seconds=30.0)


@app.middleware("http")
async def security_headers_and_size_guard(request: Request, call_next):
    content_length = request.headers.get("content-length")
    if content_length and content_length.isdigit() and int(content_length) > 2 * 1024 * 1024:
        return JSONResponse(status_code=413, content={"detail": "Request payload too large."})
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "geolocation=(), microphone=(), camera=()")
    return response


@app.exception_handler(Exception)
def unhandled_exception_handler(request: Request, exc: Exception):
    logging.getLogger("schemesetu.errors").error("Unhandled error on %s", request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected error occurred. Please try again later."},
    )


def _utc_iso(dt: Optional[datetime]) -> str:
    if not dt:
        return ""
    s = dt.isoformat()
    if dt.tzinfo is None and not s.endswith("Z"):
        s += "Z"
    return s


def _serialize_user(user: User) -> Dict[str, Any]:
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "phone": user.phone,
        "role": user.role,
        "is_active": user.is_active,
        "email_verified": user.email_verified,
        "phone_verified": user.phone_verified,
        "preferred_language": user.preferred_language,
        "notifications_enabled": user.notifications_enabled,
        "profile_data": user.profile_data or {},
    }


def _is_overdue(last_checked: str) -> bool:
    try:
        checked_dt = datetime.strptime(last_checked, "%Y-%m-%d").date()
        return (date.today() - checked_dt).days > 90
    except Exception:
        return True


def _serialize_scheme(scheme: Scheme, lang: str = "en", include_dag: bool = False) -> Dict[str, Any]:
    tr = (scheme.translations or {}).get(lang, {}) if lang != "en" else {}
    data = {
        "id": scheme.id,
        "name": tr.get("name") or scheme.name,
        "name_en": scheme.name,
        "aliases": scheme.aliases or [],
        "government_level": scheme.government_level or "Central",
        "department": scheme.department or "",
        "summary": tr.get("summary") or scheme.summary,
        "benefit_summary": tr.get("benefit_summary") or scheme.benefit_summary,
        "benefit_type": scheme.benefit_type,
        "category": scheme.category,
        "audiences": scheme.audiences or [],
        "states": scheme.states or ["All India"],
        "eligibility_rules": scheme.eligibility_rules or [],
        "eligibility_text": scheme.eligibility_text,
        "exclusions": scheme.exclusions or [],
        "required_documents": scheme.required_documents or [],
        "application_steps": scheme.application_steps or [],
        "official_apply_url": scheme.official_apply_url,
        "official_source_url": scheme.official_source_url,
        "deadline": scheme.deadline if scheme.deadline_verified else None,
        "deadline_unverified_note": scheme.deadline if not scheme.deadline_verified and scheme.deadline else None,
        "deadline_verified": scheme.deadline_verified,
        "source_updated_date": scheme.source_updated_date,
        "last_checked_date": scheme.last_checked_date,
        "is_overdue_review": _is_overdue(scheme.last_checked_date),
        "review_status": scheme.review_status,
        "reviewer_name": scheme.reviewer_name,
        "verification_notes": scheme.verification_notes,
        "version": scheme.version,
        "translations": scheme.translations or {},
        "machine_translated_flags": scheme.machine_translated_flags or {},
        "is_popular": scheme.is_popular,
    }
    if include_dag:
        data["document_order"] = build_document_order(scheme.required_documents or [], lang=lang)
    return data


def _log_audit(db: Session, actor: User, action: str, target_type: str, target_id: str, details: str = "") -> None:
    db.add(
        AuditLog(
            actor_id=actor.id,
            actor_name=actor.name,
            actor_role=actor.role,
            action=action,
            target_type=target_type,
            target_id=target_id,
            details=details,
        )
    )


def _mask_contact(contact: str) -> str:
    val = (contact or "").strip()
    if "@" in val:
        local, dom = val.split("@", 1)
        return f"{local[:2]}***@{dom}"
    if len(val) >= 4:
        return f"******{val[-4:]}"
    return "***"


def _record_login_activity(db: Session, user: User, method: str, contact: str, request: Request) -> None:
    ip = request.client.host if request.client else "unknown"
    ua = (request.headers.get("user-agent") or "")[:200]
    db.add(
        LoginActivity(
            user_id=user.id,
            method=method,
            contact_masked=_mask_contact(contact),
            ip_address=ip,
            user_agent=ua,
        )
    )


@app.get("/api/health")
def health_check():
    return {"status": "ok", "service": "SchemeSetu API"}


@app.post("/api/chat")
def chat_with_assistant(payload: ChatRequest, request: Request, db: Session = Depends(get_db)):
    client_ip = request.client.host if request.client else "unknown"
    if not check_rate_limit(client_ip):
        raise HTTPException(status_code=429, detail="Too many chat requests. Please wait a minute and try again.")
    return generate_chat_response(
        db=db,
        message=payload.message.strip(),
        scheme_id=payload.scheme_id,
        lang=payload.lang if payload.lang in ("en", "hi", "mr") else "en",
        include_profile=payload.include_profile,
        profile=payload.profile,
        history=payload.history,
    )


# ---------------------------------------------------------------------------
# Auth endpoints
# ---------------------------------------------------------------------------

@app.post("/api/auth/register")
def register(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    client_ip = request.client.host if request.client else "unknown"
    if not check_rate_limit(f"register:{client_ip}"):
        raise HTTPException(status_code=429, detail="Too many registration attempts. Please wait a minute and try again.")
    if payload.account_type not in PUBLIC_REGISTRATION_ROLES:
        raise HTTPException(
            status_code=403,
            detail="Reviewer and Admin roles cannot be self-assigned. Please register as an applicant, guardian, or CSC operator.",
        )
    if not payload.email and not payload.phone:
        raise HTTPException(status_code=400, detail="Please provide an email address or phone number.")
    norm_email = validate_email_format(payload.email) if payload.email else None
    norm_phone = validate_phone_format(payload.phone) if payload.phone else None

    existing_email = db.query(User).filter(User.email == norm_email).first() if norm_email else None
    existing_phone = db.query(User).filter(User.phone == norm_phone).first() if norm_phone else None

    if existing_email and existing_email.is_active:
        raise HTTPException(status_code=409, detail="An account with this email already exists. Please sign in.")
    if existing_phone and existing_phone.is_active:
        raise HTTPException(status_code=409, detail="An account with this phone number already exists. Please sign in.")

    # If an unactivated account exists for this contact, reuse it so the user can complete OTP verification
    user = existing_email or existing_phone
    created_new = user is None
    if created_new:
        user = User(
            name=payload.name.strip(),
            email=norm_email,
            phone=norm_phone,
            password_hash=hash_password(payload.password),
            role=payload.account_type,
            is_active=False,
            email_verified=False,
            phone_verified=False,
            preferred_language=payload.preferred_language,
            profile_data={},
        )
        db.add(user)
    else:
        user.name = payload.name.strip()
        user.password_hash = hash_password(payload.password)
        user.role = payload.account_type
        if norm_email:
            user.email = norm_email
        if norm_phone:
            user.phone = norm_phone
    db.commit()
    db.refresh(user)

    # Prefer email OTP when email is provided (works for all users via SMTP/HTTPS); otherwise use phone SMS OTP
    otp_target = norm_email or norm_phone
    try:
        expires_in = create_and_send_otp(
            db, otp_target, "register", user_id=user.id, bypass_cooldown=created_new
        )
    except Exception:
        if created_new:
            db.delete(user)
            db.commit()
        raise

    return {
        "message": f"Account created. Please verify the one-time password (OTP) sent to {otp_target}.",
        "requires_verification": True,
        "contacts": [otp_target],
        "expires_in_seconds": expires_in,
        "cooldown_seconds": OTP_COOLDOWN_SECONDS,
    }


@app.post("/api/auth/verify-registration")
def verify_registration(payload: OTPVerifyRequest, request: Request, db: Session = Depends(get_db)):
    norm_contact, channel = normalize_contact(payload.identifier)
    if not verify_otp_record(db, norm_contact, "register", payload.code):
        raise HTTPException(status_code=401, detail="Invalid or expired verification code.")
    user = db.query(User).filter(
        or_(User.email == norm_contact, User.phone == norm_contact)
    ).first()
    if not user:
        raise HTTPException(status_code=401, detail="Invalid or expired verification code.")

    if channel == "email" and user.email == norm_contact:
        user.email_verified = True
    elif channel == "phone" and user.phone == norm_contact:
        user.phone_verified = True
    user.is_active = True
    _record_login_activity(db, user, "registration_otp", norm_contact, request)
    db.commit()
    db.refresh(user)

    token = create_access_token(user)
    return {"access_token": token, "user": _serialize_user(user)}


@app.post("/api/auth/change-unverified-contact")
def change_unverified_contact(payload: ChangeUnverifiedContactRequest, db: Session = Depends(get_db)):
    curr_norm, _ = normalize_contact(payload.current_identifier)
    user = db.query(User).filter(or_(User.email == curr_norm, User.phone == curr_norm)).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid credentials.")

    new_norm, new_channel = normalize_contact(payload.new_contact)
    if new_channel == "email":
        if user.email_verified and user.email == curr_norm:
            raise HTTPException(status_code=400, detail="Verified email cannot be changed via this endpoint.")
        if db.query(User).filter(User.email == new_norm, User.id != user.id).first():
            raise HTTPException(status_code=409, detail="This email is already in use.")
        user.email = new_norm
        user.email_verified = False
    else:
        if user.phone_verified and user.phone == curr_norm:
            raise HTTPException(status_code=400, detail="Verified phone cannot be changed via this endpoint.")
        if db.query(User).filter(User.phone == new_norm, User.id != user.id).first():
            raise HTTPException(status_code=409, detail="This phone number is already in use.")
        user.phone = new_norm
        user.phone_verified = False

    db.commit()
    expires_in = create_and_send_otp(db, new_norm, "register", user_id=user.id, bypass_cooldown=True)
    return {
        "message": "Contact updated and new verification code sent.",
        "expires_in_seconds": expires_in,
        "cooldown_seconds": OTP_COOLDOWN_SECONDS,
    }


@app.post("/api/auth/login")
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    client_ip = request.client.host if request.client else "unknown"
    if not check_rate_limit(f"login:{client_ip}"):
        raise HTTPException(status_code=429, detail="Too many sign-in attempts. Please wait a minute and try again.")
    raw_ident = payload.identifier.strip()
    norm_ident, channel = normalize_contact(raw_ident)
    user = db.query(User).filter(
        or_(User.email == norm_ident, User.phone == norm_ident)
    ).first()
    matched_by_name = False
    if not user and raw_ident:
        user = db.query(User).filter(
            User.role == "admin",
            func.lower(User.name) == raw_ident.lower(),
        ).first()
        matched_by_name = user is not None

    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid credentials or password.")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account not activated. Please verify your OTP first.")
    if not matched_by_name:
        if channel == "email" and not user.email_verified:
            raise HTTPException(status_code=403, detail="Please verify your email address before signing in with it.")
        if channel == "phone" and not user.phone_verified:
            raise HTTPException(status_code=403, detail="Please verify your phone number before signing in with it.")
    _record_login_activity(db, user, "password", raw_ident, request)
    db.commit()
    token = create_access_token(user)
    return {"access_token": token, "user": _serialize_user(user)}


@app.post("/api/auth/request-otp")
def request_otp(payload: OTPRequest, db: Session = Depends(get_db)):
    norm_ident, _ = normalize_contact(payload.identifier)
    user = db.query(User).filter(
        or_(User.email == norm_ident, User.phone == norm_ident)
    ).first()
    purpose = payload.purpose if payload.purpose in ("login", "register", "reset") else "login"
    if not user:
        # Non-revealing response
        return {
            "message": "If an account matches that contact, a verification code has been sent.",
            "expires_in_seconds": 600,
            "cooldown_seconds": OTP_COOLDOWN_SECONDS,
        }
    expires_in = create_and_send_otp(db, norm_ident, purpose, user_id=user.id)
    return {
        "message": "If an account matches that contact, a verification code has been sent.",
        "expires_in_seconds": expires_in,
        "cooldown_seconds": OTP_COOLDOWN_SECONDS,
    }


@app.post("/api/auth/verify-otp")
def verify_otp_login(payload: OTPVerifyRequest, request: Request, db: Session = Depends(get_db)):
    norm_ident, channel = normalize_contact(payload.identifier)
    if not verify_otp_record(db, norm_ident, "login", payload.code):
        raise HTTPException(status_code=401, detail="Invalid or expired verification code.")
    user = db.query(User).filter(
        or_(User.email == norm_ident, User.phone == norm_ident)
    ).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="Invalid or expired verification code.")
    if channel == "email" and not user.email_verified:
        raise HTTPException(status_code=403, detail="Email is not verified for this account.")
    if channel == "phone" and not user.phone_verified:
        raise HTTPException(status_code=403, detail="Phone is not verified for this account.")
    _record_login_activity(db, user, "otp", norm_ident, request)
    db.commit()
    token = create_access_token(user)
    return {"access_token": token, "user": _serialize_user(user)}


@app.post("/api/auth/reset-password")
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    norm_ident, _ = normalize_contact(payload.identifier)
    if not verify_otp_record(db, norm_ident, "reset", payload.code):
        raise HTTPException(status_code=401, detail="Invalid or expired reset code.")
    user = db.query(User).filter(
        or_(User.email == norm_ident, User.phone == norm_ident)
    ).first()
    if not user:
        raise HTTPException(status_code=401, detail="Invalid or expired reset code.")
    user.password_hash = hash_password(payload.new_password)
    db.commit()
    return {"message": "Password updated successfully. You can now sign in."}


@app.get("/api/auth/me")
def get_me(user: User = Depends(get_current_user)):
    return {"user": _serialize_user(user)}


# ---------------------------------------------------------------------------
# Public / Visitor Scheme Discovery & Matching
# ---------------------------------------------------------------------------

@app.get("/api/schemes")
def list_schemes(
    q: Optional[str] = Query(None),
    state: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    audience: Optional[str] = Query(None),
    benefit_type: Optional[str] = Query(None),
    popular: Optional[bool] = Query(None),
    lang: str = Query("en"),
    db: Session = Depends(get_db),
):
    schemes = db.query(Scheme).filter(Scheme.review_status == "published").all()
    results = []
    q_lower = q.strip().lower() if q else None

    for s in schemes:
        if popular is True and not s.is_popular:
            continue
        if category and category != "All" and s.category.lower() != category.lower():
            continue
        if benefit_type and benefit_type != "All" and s.benefit_type.lower() != benefit_type.lower():
            continue
        if audience and audience != "All" and audience.lower() not in [a.lower() for a in (s.audiences or [])]:
            continue
        if state and state != "All":
            s_states = [st.lower() for st in (s.states or [])]
            if "all india" not in s_states and state.lower() not in s_states:
                continue
        if q_lower:
            haystack = " ".join([
                s.id,
                s.name,
                " ".join(s.aliases or []),
                s.department or "",
                s.summary,
                s.category,
                s.benefit_summary,
                s.eligibility_text,
                " ".join(s.audiences or []),
                " ".join(s.states or []),
            ]).lower()
            if q_lower not in haystack:
                continue
        results.append(_serialize_scheme(s, lang=lang, include_dag=False))

    return {"schemes": results, "total": len(results)}


@app.get("/api/schemes/{scheme_id}")
def get_scheme_detail(scheme_id: str, lang: str = Query("en"), db: Session = Depends(get_db)):
    scheme = db.query(Scheme).filter(Scheme.id == scheme_id).first()
    if not scheme:
        raise HTTPException(status_code=404, detail="Scheme not found")
    return {"scheme": _serialize_scheme(scheme, lang=lang, include_dag=True)}


ALL_STATES_AND_UTS = [
    ("Andhra Pradesh", "State"), ("Arunachal Pradesh", "State"), ("Assam", "State"),
    ("Bihar", "State"), ("Chhattisgarh", "State"), ("Goa", "State"),
    ("Gujarat", "State"), ("Haryana", "State"), ("Himachal Pradesh", "State"),
    ("Jharkhand", "State"), ("Karnataka", "State"), ("Kerala", "State"),
    ("Madhya Pradesh", "State"), ("Maharashtra", "State"), ("Manipur", "State"),
    ("Meghalaya", "State"), ("Mizoram", "State"), ("Nagaland", "State"),
    ("Odisha", "State"), ("Punjab", "State"), ("Rajasthan", "State"),
    ("Sikkim", "State"), ("Tamil Nadu", "State"), ("Telangana", "State"),
    ("Tripura", "State"), ("Uttar Pradesh", "State"), ("Uttarakhand", "State"),
    ("West Bengal", "State"),
    ("Andaman and Nicobar Islands", "UT"), ("Chandigarh", "UT"),
    ("Dadra and Nagar Haveli and Daman and Diu", "UT"), ("Delhi", "UT"),
    ("Jammu and Kashmir", "UT"), ("Ladakh", "UT"),
    ("Lakshadweep", "UT"), ("Puducherry", "UT"),
]


@app.get("/api/coverage")
def get_catalogue_coverage(db: Session = Depends(get_db)):
    """Report honest source coverage across Central, all 28 States, and all 8 UTs."""
    all_schemes = db.query(Scheme).all()
    central = [s for s in all_schemes if "All India" in (s.states or [])]
    jurisdictions = []
    for name, j_type in ALL_STATES_AND_UTS:
        matched = [s for s in all_schemes if name in (s.states or [])]
        jurisdictions.append({
            "name": name,
            "type": j_type,
            "total": len(matched),
            "published": sum(1 for s in matched if s.review_status == "published"),
            "needs_review": sum(1 for s in matched if s.review_status in ("draft", "in_review")),
            "status": "covered" if matched else "pending_official_import",
        })
    return {
        "total_records": len(all_schemes),
        "published_records": sum(1 for s in all_schemes if s.review_status == "published"),
        "needs_review_records": sum(1 for s in all_schemes if s.review_status in ("draft", "in_review")),
        "central_records": len(central),
        "jurisdictions": jurisdictions,
    }


@app.get("/api/questions")
def list_questions(
    is_indian: Optional[str] = None,
    state: Optional[str] = None,
    age_group: Optional[str] = None,
    occupation: Optional[str] = None,
    annual_income_band: Optional[str] = None,
    gender: Optional[str] = None,
):
    profile: Dict[str, Any] = {}
    if is_indian:
        profile["is_indian"] = is_indian
    if state:
        profile["state"] = state
    if age_group:
        profile["age_group"] = age_group
    if occupation:
        profile["occupation"] = occupation
    if annual_income_band:
        profile["annual_income_band"] = annual_income_band
    if gender:
        profile["gender"] = gender
    return {"questions": get_applicable_questions(profile)}


@app.post("/api/evaluate")
def evaluate_profile(payload: EvaluateRequest, db: Session = Depends(get_db)):
    clean_profile, clean_skipped = prune_inapplicable_answers(payload.profile, payload.skipped_fields)
    schemes = db.query(Scheme).filter(Scheme.review_status == "published").all()
    evaluated = []
    for s in schemes:
        scheme_dict = _serialize_scheme(s, lang=payload.lang, include_dag=True)
        eval_res = evaluate_scheme(scheme_dict, clean_profile)
        # Filter out clearly state-mismatched state-only schemes only when user state is explicitly known
        user_state = clean_profile.get("state")
        s_states = [st.lower() for st in (s.states or [])]
        if (
            user_state
            and user_state not in ("skip", "unsure", "Other", "")
            and "all india" not in s_states
            and user_state.lower() not in s_states
        ):
            eval_res["guidance_status"] = "unlikely_match"
            eval_res["guidance_label"] = "Available in other state(s) only"

        evaluated.append({**scheme_dict, "evaluation": eval_res})

    order_rank = {"may_be_eligible": 0, "needs_more_info": 1, "unlikely_match": 2}
    evaluated.sort(key=lambda item: (order_rank.get(item["evaluation"]["guidance_status"], 3), -item["evaluation"]["match_score"]))

    applicable_qs = get_applicable_questions(clean_profile)
    next_q = get_next_question(clean_profile, clean_skipped)

    return {
        "matches": evaluated,
        "applicable_questions": applicable_qs,
        "next_question": next_q,
        "pruned_profile": clean_profile,
        "pruned_skipped": clean_skipped,
        "disclaimer": "Results are guidance only. Always confirm eligibility on the official scheme portal.",
    }


@app.post("/api/risk-check")
def run_risk_check(payload: RiskCheckRequest, db: Session = Depends(get_db)):
    scheme = db.query(Scheme).filter(Scheme.id == payload.scheme_id).first()
    if not scheme:
        raise HTTPException(status_code=404, detail="Scheme not found")
    required = scheme.required_documents or []
    missing_count = len([d for d in required if d not in (payload.checked_documents or [])])
    res = check_rejection_risks(
        {"required_documents": required},
        {
            "name_matches_across_docs": payload.name_matches_across_docs,
            "dob_matches_across_docs": payload.dob_matches_across_docs,
            "bank_dbt_seeded": payload.bank_dbt_seeded,
            "income_cert_months_old": payload.income_cert_months_old,
            "missing_docs_count": missing_count,
        },
    )
    return res


@app.post("/api/feedback")
def submit_feedback(
    payload: FeedbackCreate,
    actor: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    contact = payload.reporter_email or (actor.email if actor and actor.email else (actor.phone if actor else None))
    report = FeedbackReport(
        scheme_id=payload.scheme_id,
        issue_type=payload.issue_type,
        description=payload.description.strip(),
        reporter_email=contact,
        status="open",
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return {"message": "Thank you. Your report has been sent to our review team.", "id": report.id}


# ---------------------------------------------------------------------------
# Registered User Profile & My Schemes
# ---------------------------------------------------------------------------

@app.get("/api/profile")
def get_profile(user: User = Depends(get_current_user)):
    return {"user": _serialize_user(user)}


@app.get("/api/profile/login-activity")
def get_login_activity(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(LoginActivity)
        .filter(LoginActivity.user_id == user.id)
        .order_by(LoginActivity.created_at.desc())
        .limit(20)
        .all()
    )
    return {
        "activities": [
            {
                "id": r.id,
                "method": r.method,
                "contact_masked": r.contact_masked,
                "ip_address": r.ip_address,
                "user_agent": r.user_agent,
                "created_at": _utc_iso(r.created_at),
            }
            for r in rows
        ]
    }


@app.put("/api/profile")
def update_profile(payload: ProfileUpdateRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if payload.name is not None:
        user.name = payload.name.strip()
    if payload.preferred_language is not None:
        user.preferred_language = payload.preferred_language
    if payload.notifications_enabled is not None:
        user.notifications_enabled = payload.notifications_enabled
    if payload.profile_data is not None:
        user.profile_data = payload.profile_data
    db.commit()
    db.refresh(user)
    return {"user": _serialize_user(user)}


@app.delete("/api/profile/data")
def delete_profile_data(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Clear stored profile answers and saved schemes for privacy control."""
    user.profile_data = {}
    db.query(SavedScheme).filter(SavedScheme.user_id == user.id).delete()
    db.commit()
    return {"message": "Your saved profile answers and scheme bookmarks have been deleted."}


@app.get("/api/my-schemes")
def list_my_schemes(lang: str = "en", user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    saved = db.query(SavedScheme).filter(SavedScheme.user_id == user.id).all()
    items = []
    for item in saved:
        scheme = db.query(Scheme).filter(Scheme.id == item.scheme_id).first()
        if not scheme:
            continue
        items.append(
            {
                "id": item.id,
                "scheme_id": item.scheme_id,
                "status": item.status,
                "checked_documents": item.checked_documents or [],
                "notes": item.notes or "",
                "scheme": _serialize_scheme(scheme, lang=lang, include_dag=True),
            }
        )
    return {"saved_schemes": items}


@app.post("/api/my-schemes")
def save_scheme(payload: SavedSchemeCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    scheme = db.query(Scheme).filter(Scheme.id == payload.scheme_id).first()
    if not scheme:
        raise HTTPException(status_code=404, detail="Scheme not found")
    existing = db.query(SavedScheme).filter(
        SavedScheme.user_id == user.id,
        SavedScheme.scheme_id == payload.scheme_id,
    ).first()
    if existing:
        existing.status = payload.status
        existing.checked_documents = payload.checked_documents
        existing.notes = payload.notes
        db.commit()
        db.refresh(existing)
        return {"id": existing.id, "message": "Bookmark updated."}

    entry = SavedScheme(
        user_id=user.id,
        scheme_id=payload.scheme_id,
        status=payload.status,
        checked_documents=payload.checked_documents,
        notes=payload.notes,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return {"id": entry.id, "message": "Scheme saved to My Schemes."}


@app.patch("/api/my-schemes/{scheme_id}")
def update_saved_scheme(
    scheme_id: str,
    payload: SavedSchemeUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    entry = db.query(SavedScheme).filter(
        SavedScheme.user_id == user.id,
        SavedScheme.scheme_id == scheme_id,
    ).first()
    if not entry:
        raise HTTPException(status_code=404, detail="Saved scheme not found")
    if payload.status is not None:
        entry.status = payload.status
    if payload.checked_documents is not None:
        entry.checked_documents = payload.checked_documents
    if payload.notes is not None:
        entry.notes = payload.notes
    db.commit()
    return {"message": "Updated."}


@app.delete("/api/my-schemes/{scheme_id}")
def remove_saved_scheme(scheme_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    deleted = db.query(SavedScheme).filter(
        SavedScheme.user_id == user.id,
        SavedScheme.scheme_id == scheme_id,
    ).delete()
    db.commit()
    if not deleted:
        raise HTTPException(status_code=404, detail="Saved scheme not found")
    return {"message": "Removed from My Schemes."}


# ---------------------------------------------------------------------------
# CSC Assisted Mode (Multi-applicant helper workspace)
# ---------------------------------------------------------------------------

@app.get("/api/csc/applicants")
def list_csc_applicants(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(CSCApplicant).filter(CSCApplicant.operator_user_id == user.id).order_by(CSCApplicant.updated_at.desc()).all()
    return {
        "applicants": [
            {
                "id": r.id,
                "applicant_name": r.applicant_name,
                "phone_last4": r.phone_last4,
                "profile_data": r.profile_data or {},
                "selected_scheme_id": r.selected_scheme_id,
                "checked_documents": r.checked_documents or [],
                "status": r.status,
            }
            for r in rows
        ]
    }


@app.post("/api/csc/applicants")
def create_csc_applicant(payload: CSCApplicantCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not payload.consent_recorded:
        raise HTTPException(status_code=400, detail="Explicit applicant permission must be recorded before creating an assisted record.")
    row = CSCApplicant(
        operator_user_id=user.id,
        applicant_name=payload.applicant_name.strip(),
        phone_last4=payload.phone_last4,
        consent_recorded=payload.consent_recorded,
        consent_note=payload.consent_note,
        profile_data=payload.profile_data,
        selected_scheme_id=payload.selected_scheme_id,
        checked_documents=payload.checked_documents,
        status=payload.status,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "applicant_name": row.applicant_name}


@app.patch("/api/csc/applicants/{applicant_id}")
def update_csc_applicant(
    applicant_id: int,
    payload: CSCApplicantUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.query(CSCApplicant).filter(
        CSCApplicant.id == applicant_id,
        CSCApplicant.operator_user_id == user.id,
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="Applicant not found")
    if payload.applicant_name is not None:
        row.applicant_name = payload.applicant_name
    if payload.profile_data is not None:
        row.profile_data = payload.profile_data
    if payload.selected_scheme_id is not None:
        row.selected_scheme_id = payload.selected_scheme_id
    if payload.checked_documents is not None:
        row.checked_documents = payload.checked_documents
    if payload.status is not None:
        row.status = payload.status
    db.commit()
    return {"message": "Applicant updated."}


# ---------------------------------------------------------------------------
# Role-Based Admin Area
# ---------------------------------------------------------------------------

@app.get("/api/admin/dashboard")
def admin_dashboard(actor: User = Depends(require_admin_or_reviewer), db: Session = Depends(get_db)):
    all_schemes = db.query(Scheme).all()
    in_review = [s for s in all_schemes if s.review_status in ("draft", "in_review")]
    open_feedback = db.query(FeedbackReport).filter(FeedbackReport.status == "open").count()
    mt_flagged = [
        s.id for s in all_schemes
        if any((s.machine_translated_flags or {}).values())
    ]
    recent_logs = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(10).all()
    total_users = db.query(User).count()
    active_users = db.query(User).filter(User.is_active == True).count()  # noqa: E712
    saved_bookmarks = db.query(SavedScheme).count()
    csc_count = db.query(CSCApplicant).count()
    email_ok, _ = email_provider_configured()
    sms_ok, _ = sms_is_configured()

    return {
        "counts": {
            "total_schemes": len(all_schemes),
            "published": sum(1 for s in all_schemes if s.review_status == "published"),
            "needs_review": len(in_review),
            "open_feedback": open_feedback,
            "machine_translated_pending": len(mt_flagged),
            "total_users": total_users,
            "active_users": active_users,
            "unverified_users": total_users - active_users,
            "saved_bookmarks": saved_bookmarks,
            "csc_applicants": csc_count,
        },
        "integrations": {
            "gemini_configured": bool(os.environ.get("GEMINI_API_KEY", "").strip()),
            "email_otp_configured": email_ok,
            "sms_otp_configured": sms_ok,
        },
        "needs_review_schemes": [_serialize_scheme(s) for s in in_review],
        "recent_audit_logs": [
            {
                "id": l.id,
                "actor_name": l.actor_name,
                "actor_role": l.actor_role,
                "action": l.action,
                "target_type": l.target_type,
                "target_id": l.target_id,
                "details": l.details,
                "created_at": _utc_iso(l.created_at),
            }
            for l in recent_logs
        ],
    }


@app.get("/api/admin/schemes")
def admin_list_schemes(actor: User = Depends(require_admin_or_reviewer), db: Session = Depends(get_db)):
    schemes = db.query(Scheme).order_by(Scheme.updated_at.desc()).all()
    return {"schemes": [_serialize_scheme(s) for s in schemes]}


@app.post("/api/admin/schemes")
def admin_create_scheme(
    payload: SchemeUpsert,
    actor: User = Depends(require_admin_or_reviewer),
    db: Session = Depends(get_db),
):
    slug = payload.id or re.sub(r"[^a-z0-9]+", "-", payload.name.lower()).strip("-")
    if db.query(Scheme).filter(Scheme.id == slug).first():
        raise HTTPException(status_code=409, detail="A scheme with this ID already exists.")
    for url_field in (payload.official_apply_url, payload.official_source_url):
        if url_field and not is_safe_public_url(url_field):
            raise HTTPException(status_code=400, detail="Official URLs must use public http(s) addresses.")
    _coverage_cache.invalidate()

    # Reviewers cannot directly publish; force in_review unless admin
    status_to_set = payload.review_status
    if actor.role != "admin" and status_to_set == "published":
        status_to_set = "in_review"

    scheme = Scheme(
        id=slug,
        name=payload.name,
        summary=payload.summary,
        benefit_summary=payload.benefit_summary,
        benefit_type=payload.benefit_type,
        category=payload.category,
        audiences=payload.audiences,
        states=payload.states,
        eligibility_rules=payload.eligibility_rules,
        eligibility_text=payload.eligibility_text,
        required_documents=payload.required_documents,
        application_steps=payload.application_steps,
        official_apply_url=payload.official_apply_url,
        official_source_url=payload.official_source_url,
        deadline=payload.deadline,
        deadline_verified=payload.deadline_verified,
        last_checked_date=payload.last_checked_date,
        review_status=status_to_set,
        reviewer_name=payload.reviewer_name or actor.name,
        verification_notes=payload.verification_notes,
        version=payload.version,
        translations=payload.translations,
        machine_translated_flags=payload.machine_translated_flags,
        is_popular=payload.is_popular,
    )
    db.add(scheme)
    _log_audit(db, actor, "CREATE_SCHEME", "scheme", slug, f"Status: {status_to_set}")
    db.commit()
    db.refresh(scheme)
    return {"scheme": _serialize_scheme(scheme)}


@app.put("/api/admin/schemes/{scheme_id}")
def admin_update_scheme(
    scheme_id: str,
    payload: SchemeUpsert,
    actor: User = Depends(require_admin_or_reviewer),
    db: Session = Depends(get_db),
):
    scheme = db.query(Scheme).filter(Scheme.id == scheme_id).first()
    if not scheme:
        raise HTTPException(status_code=404, detail="Scheme not found")

    status_to_set = payload.review_status
    if actor.role != "admin" and status_to_set == "published":
        status_to_set = "in_review"

    scheme.name = payload.name
    scheme.summary = payload.summary
    scheme.benefit_summary = payload.benefit_summary
    scheme.benefit_type = payload.benefit_type
    scheme.category = payload.category
    scheme.audiences = payload.audiences
    scheme.states = payload.states
    scheme.eligibility_rules = payload.eligibility_rules
    scheme.eligibility_text = payload.eligibility_text
    scheme.required_documents = payload.required_documents
    scheme.application_steps = payload.application_steps
    scheme.official_apply_url = payload.official_apply_url
    scheme.official_source_url = payload.official_source_url
    scheme.deadline = payload.deadline
    scheme.deadline_verified = payload.deadline_verified
    scheme.last_checked_date = payload.last_checked_date
    scheme.review_status = status_to_set
    scheme.reviewer_name = payload.reviewer_name or actor.name
    scheme.verification_notes = payload.verification_notes
    scheme.version = payload.version
    scheme.translations = payload.translations
    scheme.machine_translated_flags = payload.machine_translated_flags
    scheme.is_popular = payload.is_popular

    _log_audit(db, actor, "UPDATE_SCHEME", "scheme", scheme_id, f"Status: {status_to_set}, Version: {payload.version}")
    db.commit()
    db.refresh(scheme)
    return {"scheme": _serialize_scheme(scheme)}


@app.post("/api/admin/schemes/{scheme_id}/publish")
def admin_publish_scheme(
    scheme_id: str,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    scheme = db.query(Scheme).filter(Scheme.id == scheme_id).first()
    if not scheme:
        raise HTTPException(status_code=404, detail="Scheme not found")
    scheme.review_status = "published"
    scheme.reviewer_name = actor.name
    _log_audit(db, actor, "PUBLISH_SCHEME", "scheme", scheme_id, "Approved and published.")
    db.commit()
    return {"message": "Scheme published.", "review_status": "published"}


@app.post("/api/admin/schemes/{scheme_id}/archive")
def admin_archive_scheme(
    scheme_id: str,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    scheme = db.query(Scheme).filter(Scheme.id == scheme_id).first()
    if not scheme:
        raise HTTPException(status_code=404, detail="Scheme not found")
    scheme.review_status = "archived"
    _log_audit(db, actor, "ARCHIVE_SCHEME", "scheme", scheme_id, "Archived from public discovery.")
    db.commit()
    return {"message": "Scheme archived.", "review_status": "archived"}


@app.get("/api/admin/feedback")
def admin_list_feedback(actor: User = Depends(require_admin_or_reviewer), db: Session = Depends(get_db)):
    reports = db.query(FeedbackReport).order_by(FeedbackReport.created_at.desc()).all()
    contacts = {r.reporter_email for r in reports if r.reporter_email}
    users_by_contact = {}
    if contacts:
        matched_users = db.query(User).filter(
            or_(User.email.in_(contacts), User.phone.in_(contacts))
        ).all()
        for u in matched_users:
            if u.email:
                users_by_contact[u.email] = u
            if u.phone:
                users_by_contact[u.phone] = u
    serialized = []
    for r in reports:
        u = users_by_contact.get(r.reporter_email) if r.reporter_email else None
        serialized.append(
            {
                "id": r.id,
                "scheme_id": r.scheme_id,
                "issue_type": r.issue_type,
                "description": r.description,
                "reporter_email": r.reporter_email,
                "reporter_name": u.name if u else None,
                "reporter_phone": u.phone if u else None,
                "reporter_role": u.role if u else "guest",
                "status": r.status,
                "admin_note": r.admin_note,
                "created_at": _utc_iso(r.created_at),
            }
        )
    return {"reports": serialized}


@app.patch("/api/admin/feedback/{report_id}")
def admin_update_feedback(
    report_id: int,
    payload: FeedbackUpdate,
    actor: User = Depends(require_admin_or_reviewer),
    db: Session = Depends(get_db),
):
    report = db.query(FeedbackReport).filter(FeedbackReport.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    report.status = payload.status
    if payload.admin_note is not None:
        report.admin_note = payload.admin_note
    _log_audit(db, actor, "UPDATE_FEEDBACK", "feedback", str(report_id), f"Status -> {payload.status}")
    db.commit()
    return {"message": "Feedback updated."}


@app.get("/api/admin/audit-logs")
def admin_audit_logs(actor: User = Depends(require_admin_or_reviewer), db: Session = Depends(get_db)):
    logs = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(50).all()
    return {
        "logs": [
            {
                "id": l.id,
                "actor_name": l.actor_name,
                "actor_role": l.actor_role,
                "action": l.action,
                "target_type": l.target_type,
                "target_id": l.target_id,
                "details": l.details,
                "created_at": _utc_iso(l.created_at),
            }
            for l in logs
        ]
    }


@app.get("/api/admin/users")
def admin_list_users(actor: User = Depends(require_admin), db: Session = Depends(get_db)):
    users = db.query(User).order_by(User.id.asc()).all()
    return {"users": [_serialize_user(u) for u in users]}


@app.patch("/api/admin/users/{user_id}/role")
def admin_update_user_role(
    user_id: int,
    payload: RoleUpdateRequest,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if payload.role not in ALL_ROLES:
        raise HTTPException(status_code=400, detail="Invalid role.")
    if user_id == actor.id and payload.role != "admin":
        raise HTTPException(status_code=400, detail="You cannot remove your own admin access.")
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    old_role = target.role
    target.role = payload.role
    _log_audit(db, actor, "CHANGE_USER_ROLE", "user", str(user_id), f"{old_role} -> {payload.role}")
    db.commit()
    return {"message": "Role updated.", "user": _serialize_user(target)}


@app.patch("/api/admin/users/{user_id}/status")
def admin_update_user_status(
    user_id: int,
    payload: UserStatusUpdateRequest,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if user_id == actor.id and not payload.is_active:
        raise HTTPException(status_code=400, detail="You cannot suspend your own admin account.")
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    target.is_active = payload.is_active
    if payload.is_active and target.email and not target.email_verified and not target.phone_verified:
        target.email_verified = True
    _log_audit(
        db,
        actor,
        "UPDATE_USER_STATUS",
        "user",
        str(user_id),
        f"is_active -> {payload.is_active}",
    )
    db.commit()
    return {"message": "Account status updated.", "user": _serialize_user(target)}


@app.delete("/api/admin/users/{user_id}")
def admin_delete_user(
    user_id: int,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if user_id == actor.id:
        raise HTTPException(status_code=400, detail="You cannot delete your own admin account.")
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    ident = target.email or target.phone or target.name
    db.query(CSCApplicant).filter(CSCApplicant.operator_user_id == user_id).delete()
    db.delete(target)
    _log_audit(db, actor, "DELETE_USER", "user", str(user_id), f"Deleted account ({ident})")
    db.commit()
    return {"message": "User account deleted."}


# ---------------------------------------------------------------------------
# Serve built React frontend when deployed as a single service (e.g. Render)
# ---------------------------------------------------------------------------

_FRONTEND_DIST = os.path.abspath(
    os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "frontend", "dist")
)
_ASSETS_DIR = os.path.join(_FRONTEND_DIST, "assets")
if os.path.isdir(_ASSETS_DIR):
    app.mount("/assets", StaticFiles(directory=_ASSETS_DIR), name="assets")
_TEAM_DIR = os.path.join(_FRONTEND_DIST, "team")
if os.path.isdir(_TEAM_DIR):
    app.mount("/team", StaticFiles(directory=_TEAM_DIR), name="team")


@app.get("/{full_path:path}")
def serve_spa(full_path: str):
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="Not found")
    index_file = os.path.join(_FRONTEND_DIST, "index.html")
    if os.path.isfile(index_file):
        return FileResponse(index_file)
    return {"message": "SchemeSetu API is running. Build frontend/dist or run Vite dev server."}
