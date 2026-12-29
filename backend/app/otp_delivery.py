"""Live SMTP email and optional SMS OTP delivery providers."""

import base64
import json
import logging
import os
import smtplib
import ssl
import urllib.error
import urllib.parse
import urllib.request
from email.message import EmailMessage
from typing import Tuple

from fastapi import HTTPException, status

logger = logging.getLogger("schemesetu.otp_delivery")


def is_production() -> bool:
    return os.environ.get("SCHEMESETU_ENV", "development").strip().lower() == "production"


def email_provider_configured() -> Tuple[bool, str]:
    """Check whether an HTTPS email API (Brevo/Resend) or SMTP is configured."""
    if os.environ.get("BREVO_API_KEY", "").strip():
        sender = (os.environ.get("SMTP_FROM") or os.environ.get("EMAIL_FROM") or os.environ.get("SMTP_USERNAME") or "").strip()
        if not sender:
            return False, "SMTP_FROM (or EMAIL_FROM) is required with BREVO_API_KEY."
        return True, ""
    if os.environ.get("RESEND_API_KEY", "").strip():
        return True, ""
    return smtp_is_configured()


def smtp_is_configured() -> Tuple[bool, str]:
    """Check whether required SMTP environment variables are present."""
    host = os.environ.get("SMTP_HOST", "").strip()
    sender = (os.environ.get("SMTP_FROM") or os.environ.get("SMTP_USERNAME") or "").strip()
    if not host:
        return False, "SMTP_HOST (or BREVO_API_KEY) is not configured."
    if not sender:
        return False, "SMTP_FROM or SMTP_USERNAME is not configured."
    return True, ""


def sms_is_configured() -> Tuple[bool, str]:
    """Check whether a real SMS provider is configured."""
    provider = os.environ.get("SMS_PROVIDER", "").strip().lower()
    if provider != "twilio":
        return False, "No SMS provider configured (set SMS_PROVIDER=twilio)."
    sid = os.environ.get("TWILIO_ACCOUNT_SID", "").strip()
    token = os.environ.get("TWILIO_AUTH_TOKEN", "").strip()
    from_num = os.environ.get("TWILIO_FROM_NUMBER", "").strip()
    if not (sid and token and from_num):
        return False, "Twilio SMS credentials (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER) are incomplete."
    return True, ""


def _send_via_brevo(recipient: str, code: str, purpose: str, expires_minutes: int) -> None:
    api_key = os.environ.get("BREVO_API_KEY", "").strip()
    sender = (os.environ.get("SMTP_FROM") or os.environ.get("EMAIL_FROM") or os.environ.get("SMTP_USERNAME") or "").strip()
    payload = {
        "sender": {"name": "SchemeSetu", "email": sender},
        "to": [{"email": recipient}],
        "subject": "SchemeSetu Verification Code",
        "textContent": (
            f"Your SchemeSetu verification code for {purpose} is: {code}\n\n"
            f"This code expires in {expires_minutes} minutes. Do not share it with anyone."
        ),
    }
    req = urllib.request.Request(
        "https://api.brevo.com/v3/smtp/email",
        data=json.dumps(payload).encode("utf-8"),
        headers={"api-key": api_key, "Content-Type": "application/json", "Accept": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            if resp.status >= 400:
                raise ValueError(f"Brevo HTTP {resp.status}")
    except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, ValueError) as exc:
        logger.error("Brevo HTTPS OTP delivery failed (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not send verification email right now. Please check your email address or try again later.",
        )


def _send_via_resend(recipient: str, code: str, purpose: str, expires_minutes: int) -> None:
    api_key = os.environ.get("RESEND_API_KEY", "").strip()
    sender = (os.environ.get("SMTP_FROM") or os.environ.get("EMAIL_FROM") or "onboarding@resend.dev").strip()
    payload = {
        "from": sender,
        "to": [recipient],
        "subject": "SchemeSetu Verification Code",
        "text": (
            f"Your SchemeSetu verification code for {purpose} is: {code}\n\n"
            f"This code expires in {expires_minutes} minutes. Do not share it with anyone."
        ),
    }
    req = urllib.request.Request(
        "https://api.resend.com/emails",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            if resp.status >= 400:
                raise ValueError(f"Resend HTTP {resp.status}")
    except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, ValueError) as exc:
        logger.error("Resend HTTPS OTP delivery failed (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not send verification email right now. Please check your email address or try again later.",
        )


def send_email_otp(recipient: str, code: str, purpose: str, expires_minutes: int) -> None:
    """Send a one-time code via HTTPS Email API (Brevo/Resend) or SMTP. Never logs credentials or OTP."""
    ok, reason = email_provider_configured()
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Email verification service is unavailable ({reason})",
        )

    if os.environ.get("BREVO_API_KEY", "").strip():
        _send_via_brevo(recipient, code, purpose, expires_minutes)
        return
    if os.environ.get("RESEND_API_KEY", "").strip():
        _send_via_resend(recipient, code, purpose, expires_minutes)
        return

    host = os.environ.get("SMTP_HOST", "").strip()
    port = int(os.environ.get("SMTP_PORT", "587"))
    username = os.environ.get("SMTP_USERNAME", "").strip()
    password = os.environ.get("SMTP_PASSWORD", "")
    sender = (os.environ.get("SMTP_FROM") or username).strip()
    use_tls = os.environ.get("SMTP_USE_TLS", "true").strip().lower() == "true"
    use_ssl = os.environ.get("SMTP_USE_SSL", "false").strip().lower() == "true"

    msg = EmailMessage()
    msg["Subject"] = "SchemeSetu Verification Code"
    msg["From"] = sender
    msg["To"] = recipient
    msg.set_content(
        f"Your SchemeSetu verification code for {purpose} is: {code}\n\n"
        f"This code expires in {expires_minutes} minutes. Do not share it with anyone.\n"
        "If you did not request this, you can safely ignore this email."
    )

    try:
        context = ssl.create_default_context()
        if use_ssl:
            with smtplib.SMTP_SSL(host, port, timeout=12, context=context) as server:
                if username and password:
                    server.login(username, password)
                server.send_message(msg)
        else:
            with smtplib.SMTP(host, port, timeout=12) as server:
                if use_tls:
                    server.starttls(context=context)
                if username and password:
                    server.login(username, password)
                server.send_message(msg)
    except Exception as exc:
        logger.error("SMTP OTP delivery failed (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not send verification email right now. Please check your email address or try again later.",
        )


def send_sms_otp(phone: str, code: str, purpose: str, expires_minutes: int) -> None:
    """Send a one-time code via configured SMS provider (Twilio)."""
    ok, reason = sms_is_configured()
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"SMS verification is not configured ({reason}). Please configure Twilio SMS in environment variables or sign in with an existing account.",
        )

    sid = os.environ.get("TWILIO_ACCOUNT_SID", "").strip()
    token = os.environ.get("TWILIO_AUTH_TOKEN", "").strip()
    from_num = os.environ.get("TWILIO_FROM_NUMBER", "").strip()
    to_num = f"+91{phone}" if len(phone) == 10 and phone.isdigit() else phone

    url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
    body = urllib.parse.urlencode(
        {
            "To": to_num,
            "From": from_num,
            "Body": f"Your SchemeSetu {purpose} code is {code}. Valid for {expires_minutes} minutes.",
        }
    ).encode("utf-8")
    auth_b64 = base64.b64encode(f"{sid}:{token}".encode("utf-8")).decode("ascii")
    req = urllib.request.Request(
        url,
        data=body,
        headers={
            "Authorization": f"Basic {auth_b64}",
            "Content-Type": "application/x-www-form-urlencoded",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            if resp.status >= 400:
                raise ValueError(f"Twilio HTTP {resp.status}")
    except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, ValueError) as exc:
        logger.error("SMS OTP delivery failed (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not send verification SMS right now. Please try email verification or try again later.",
        )
