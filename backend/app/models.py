"""SQLAlchemy ORM models for SchemeSetu."""

from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    JSON,
)
from sqlalchemy.orm import relationship
from .database import Base


def utcnow():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, nullable=True, index=True)
    phone = Column(String(32), unique=True, nullable=True, index=True)
    name = Column(String(120), nullable=False, default="Citizen User")
    password_hash = Column(String(255), nullable=False)
    role = Column(String(32), nullable=False, default="applicant")  # applicant | guardian | csc_operator | reviewer | admin
    is_active = Column(Boolean, nullable=False, default=False)
    email_verified = Column(Boolean, nullable=False, default=False)
    phone_verified = Column(Boolean, nullable=False, default=False)
    preferred_language = Column(String(10), nullable=False, default="en")
    profile_data = Column(JSON, nullable=False, default=dict)
    notifications_enabled = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, default=utcnow)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow)

    saved_schemes = relationship("SavedScheme", back_populates="user", cascade="all, delete-orphan")
    login_activities = relationship("LoginActivity", back_populates="user", cascade="all, delete-orphan")


class LoginActivity(Base):
    """Persisted login activity history for each user account."""
    __tablename__ = "login_activities"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    method = Column(String(32), nullable=False)  # password | otp | registration_otp
    contact_masked = Column(String(120), nullable=False, default="")
    ip_address = Column(String(64), nullable=False, default="")
    user_agent = Column(String(255), nullable=False, default="")
    created_at = Column(DateTime, default=utcnow)

    user = relationship("User", back_populates="login_activities")


class Scheme(Base):
    __tablename__ = "schemes"

    id = Column(String(64), primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    aliases = Column(JSON, nullable=False, default=list)
    government_level = Column(String(16), nullable=False, default="Central")  # Central | State | UT
    department = Column(String(255), nullable=False, default="")
    summary = Column(Text, nullable=False)
    benefit_summary = Column(Text, nullable=False)
    benefit_type = Column(String(64), nullable=False)  # Cash Transfer | Scholarship | Healthcare | Subsidy | Pension | Loan/Support
    category = Column(String(64), nullable=False)  # Social Welfare | Education | Agriculture | Healthcare | Entrepreneurship | Disability Support
    audiences = Column(JSON, nullable=False, default=list)  # e.g. ["senior_citizen", "widow", "farmer", "student", "worker", "entrepreneur", "disability", "family"]
    states = Column(JSON, nullable=False, default=list)  # ["All India"] or ["Maharashtra", "Delhi", ...]
    eligibility_rules = Column(JSON, nullable=False, default=list)  # list of rule dicts
    eligibility_text = Column(Text, nullable=False, default="")
    exclusions = Column(JSON, nullable=False, default=list)
    required_documents = Column(JSON, nullable=False, default=list)  # list of doc IDs
    application_steps = Column(JSON, nullable=False, default=list)
    official_apply_url = Column(String(512), nullable=False)
    official_source_url = Column(String(512), nullable=False)
    deadline = Column(String(120), nullable=True)
    deadline_verified = Column(Boolean, nullable=False, default=False)
    source_updated_date = Column(String(32), nullable=True)
    last_checked_date = Column(String(32), nullable=False)
    review_status = Column(String(32), nullable=False, default="published")  # draft | in_review | published | archived
    reviewer_name = Column(String(120), nullable=True)
    verification_notes = Column(Text, nullable=True)
    version = Column(String(32), nullable=False, default="1.0")
    translations = Column(JSON, nullable=False, default=dict)  # {"hi": {...}, "mr": {...}}
    machine_translated_flags = Column(JSON, nullable=False, default=dict)  # {"hi": True, "mr": True}
    is_popular = Column(Boolean, nullable=False, default=False)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow)


class SavedScheme(Base):
    __tablename__ = "saved_schemes"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    scheme_id = Column(String(64), ForeignKey("schemes.id"), nullable=False, index=True)
    status = Column(String(32), nullable=False, default="Interested")  # Interested | Preparing documents | Applied
    checked_documents = Column(JSON, nullable=False, default=list)
    notes = Column(Text, nullable=False, default="")
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow)

    user = relationship("User", back_populates="saved_schemes")


class FeedbackReport(Base):
    __tablename__ = "feedback_reports"

    id = Column(Integer, primary_key=True, index=True)
    scheme_id = Column(String(64), ForeignKey("schemes.id"), nullable=True)
    issue_type = Column(String(64), nullable=False)  # incorrect | unclear | outdated | broken_link
    description = Column(Text, nullable=False)
    reporter_email = Column(String(255), nullable=True)
    status = Column(String(32), nullable=False, default="open")  # open | resolved | dismissed
    admin_note = Column(Text, nullable=True)
    created_at = Column(DateTime, default=utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    actor_id = Column(Integer, nullable=True)
    actor_name = Column(String(120), nullable=False)
    actor_role = Column(String(32), nullable=False)
    action = Column(String(64), nullable=False)
    target_type = Column(String(64), nullable=False)
    target_id = Column(String(64), nullable=False)
    details = Column(Text, nullable=False, default="")
    created_at = Column(DateTime, default=utcnow)


class OTPVerification(Base):
    """Hashed, time-limited, single-use OTP records (never stored in plaintext)."""
    __tablename__ = "otp_verifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    contact = Column(String(255), nullable=False, index=True)
    channel = Column(String(16), nullable=False)  # email | phone
    purpose = Column(String(32), nullable=False)  # register | login | reset | change_contact
    code_hash = Column(String(255), nullable=False)
    expires_at = Column(DateTime, nullable=False)
    attempts = Column(Integer, nullable=False, default=0)
    used = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, default=utcnow)


class CSCApplicant(Base):
    """Assisted mode applicant record for CSC operators/helpers with explicit consent."""
    __tablename__ = "csc_applicants"

    id = Column(Integer, primary_key=True, index=True)
    operator_user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    applicant_name = Column(String(120), nullable=False)
    phone_last4 = Column(String(8), nullable=True)
    consent_recorded = Column(Boolean, nullable=False, default=True)
    consent_note = Column(String(255), nullable=False, default="Explicit applicant permission recorded")
    profile_data = Column(JSON, nullable=False, default=dict)
    selected_scheme_id = Column(String(64), nullable=True)
    checked_documents = Column(JSON, nullable=False, default=list)
    status = Column(String(32), nullable=False, default="Preparing documents")
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow)
