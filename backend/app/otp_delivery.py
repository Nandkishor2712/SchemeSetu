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


def smtp_is_configured() -> Tuple[bool, str]:
    """Check whether required SMTP environment variables are present."""
    host = os.environ.get("SMTP_HOST", "").strip()
    sender = (os.environ.get("SMTP_FROM") or os.environ.get("SMTP_USERNAME") or "").strip()
    if not host:
        return False, "SMTP_HOST is not configured."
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


def send_email_otp(recipient: str, code: str, purpose: str, expires_minutes: int) -> None:
    """Send a one-time code via SMTP. Never logs credentials or the OTP."""
    ok, reason = smtp_is_configured()
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Email verification service is unavailable ({reason})",
        )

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
