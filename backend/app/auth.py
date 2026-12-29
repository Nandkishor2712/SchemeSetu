"""Authentication, password hashing, secure DB-backed OTPs, and RBAC dependencies."""

import hashlib
import hmac
import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Callable, Optional

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .database import get_db
from .models import OTPVerification, User
from .otp_delivery import is_production, send_email_otp, send_sms_otp

EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PHONE_REGEX = re.compile(r"^(\+?[1-9]\d{7,14}|[6-9]\d{9})$")

SECRET_KEY = os.environ.get("SCHEMESETU_SECRET_KEY", "schemesetu-dev-secret-change-in-prod")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_HOURS = 168  # 7 days
OTP_EXPIRE_MINUTES = 10
OTP_COOLDOWN_SECONDS = int(os.environ.get("SCHEMESETU_OTP_COOLDOWN_SEC", "30"))
OTP_MAX_ATTEMPTS = 5

PUBLIC_REGISTRATION_ROLES = {"applicant", "guardian", "csc_operator"}
ALL_ROLES = {"applicant", "guardian", "csc_operator", "reviewer", "admin"}

bearer_scheme = HTTPBearer(auto_error=False)

# Delivery hook: in production, wire to an email/SMS provider.
# Never logs or exposes OTPs in API responses or database plaintext.
_otp_delivery_hook: Optional[Callable[[str, str, str, str], None]] = None


def set_otp_delivery_hook(hook: Optional[Callable[[str, str, str, str], None]]) -> None:
    """Register an out-of-band OTP delivery callback (used by email/SMS transport or tests)."""
    global _otp_delivery_hook
    _otp_delivery_hook = hook


def hash_password(password: str) -> str:
    """Hash a password or OTP using PBKDF2-HMAC-SHA256 with a random salt."""
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
    return f"{salt}${dk.hex()}"


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a password or OTP against a stored PBKDF2-HMAC-SHA256 hash."""
    try:
        salt, stored_hex = password_hash.split("$", 1)
    except ValueError:
        return False
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
    return hmac.compare_digest(dk.hex(), stored_hex)


def create_access_token(user: User) -> str:
    """Create a signed JWT token containing user id and role."""
    expire = datetime.now(timezone.utc) + timedelta(hours=ACCESS_TOKEN_EXPIRE_HOURS)
    payload = {
        "sub": str(user.id),
        "role": user.role,
        "name": user.name,
        "exp": expire,
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def normalize_contact(contact: str) -> tuple[str, str]:
    """Return (normalized_contact, channel) where channel is 'email' or 'phone'."""
    val = contact.strip()
    if "@" in val:
        return val.lower(), "email"
    return val, "phone"


def validate_email_format(email: str) -> str:
    val = email.strip().lower()
    if not EMAIL_REGEX.match(val):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    return val


def validate_phone_format(phone: str) -> str:
    val = re.sub(r"[\s\-()]+", "", phone.strip())
    if not PHONE_REGEX.match(val):
        raise HTTPException(status_code=400, detail="Please enter a valid 10-digit mobile number or international E.164 phone number.")
    return val


def create_and_send_otp(
    db: Session,
    contact: str,
    purpose: str,
    user_id: Optional[int] = None,
    bypass_cooldown: bool = False,
) -> int:
    """Generate a hashed 6-digit OTP, enforce resend cooldown, invalidate prior codes, and deliver out-of-band.

    Returns expiry duration in seconds. Never returns the plaintext OTP.
    """
    norm_contact, channel = normalize_contact(contact)
    now = datetime.now(timezone.utc)

    latest = (
        db.query(OTPVerification)
        .filter(
            OTPVerification.contact == norm_contact,
            OTPVerification.purpose == purpose,
        )
        .order_by(OTPVerification.created_at.desc())
        .first()
    )
    if latest and not bypass_cooldown and OTP_COOLDOWN_SECONDS > 0:
        created_at = latest.created_at
        if created_at.tzinfo is None:
            created_at = created_at.replace(tzinfo=timezone.utc)
        elapsed = (now - created_at).total_seconds()
        if elapsed < OTP_COOLDOWN_SECONDS:
            wait_sec = max(1, int(OTP_COOLDOWN_SECONDS - elapsed))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Please wait {wait_sec}s before requesting another verification code.",
            )

    # Invalidate any previous unused OTPs for this contact + purpose
    db.query(OTPVerification).filter(
        OTPVerification.contact == norm_contact,
        OTPVerification.purpose == purpose,
        OTPVerification.used == False,  # noqa: E712
    ).update({"used": True})

    raw_code = f"{secrets.randbelow(900000) + 100000}"
    record = OTPVerification(
        user_id=user_id,
        contact=norm_contact,
        channel=channel,
        purpose=purpose,
        code_hash=hash_password(raw_code),
        expires_at=now + timedelta(minutes=OTP_EXPIRE_MINUTES),
        attempts=0,
        used=False,
    )
    db.add(record)
    db.commit()

    try:
        if _otp_delivery_hook is not None and not is_production():
            _otp_delivery_hook(norm_contact, channel, purpose, raw_code)
        elif channel == "email":
            send_email_otp(norm_contact, raw_code, purpose, OTP_EXPIRE_MINUTES)
        else:
            send_sms_otp(norm_contact, raw_code, purpose, OTP_EXPIRE_MINUTES)
    except Exception:
        record.used = True
        db.commit()
        raise

    return OTP_EXPIRE_MINUTES * 60


def verify_otp_record(db: Session, contact: str, purpose: str, code: str) -> bool:
    """Verify a submitted OTP against the latest active hashed record.

    Enforces expiry, single-use, and maximum failed attempts.
    """
    norm_contact, _ = normalize_contact(contact)
    now = datetime.now(timezone.utc)

    record = (
        db.query(OTPVerification)
        .filter(
            OTPVerification.contact == norm_contact,
            OTPVerification.purpose == purpose,
            OTPVerification.used == False,  # noqa: E712
        )
        .order_by(OTPVerification.created_at.desc())
        .first()
    )
    if not record:
        return False

    expires_at = record.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)

    if now > expires_at or record.attempts >= OTP_MAX_ATTEMPTS:
        record.used = True
        db.commit()
        return False

    if verify_password(code.strip(), record.code_hash):
        record.used = True
        db.commit()
        return True

    record.attempts += 1
    if record.attempts >= OTP_MAX_ATTEMPTS:
        record.used = True
    db.commit()
    return False


def get_optional_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> Optional[User]:
    """Return the authenticated User if a valid Bearer token is provided, else None."""
    if not credentials:
        return None
    try:
        payload = jwt.decode(credentials.credentials, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = int(payload.get("sub"))
    except Exception:
        return None
    user = db.query(User).filter(User.id == user_id).first()
    if not user or not user.is_active:
        return None
    return user


def get_current_user(user: Optional[User] = Depends(get_optional_user)) -> User:
    """Require an authenticated, active user."""
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )
    return user


def require_admin_or_reviewer(user: User = Depends(get_current_user)) -> User:
    """Require admin or reviewer role for Admin area access."""
    if user.role not in ("admin", "reviewer"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin or reviewer access required",
        )
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    """Require full admin role (e.g., for publishing, archiving, or assigning roles)."""
    if user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only admins can perform this action",
        )
    return user
