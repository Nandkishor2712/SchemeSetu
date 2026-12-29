"""Pydantic request and response schemas for SchemeSetu API."""

from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    email: Optional[str] = None
    phone: Optional[str] = None
    password: str = Field(..., min_length=6, max_length=128)
    account_type: str = "applicant"  # applicant | guardian | csc_operator
    preferred_language: str = "en"


class LoginRequest(BaseModel):
    identifier: str  # email or phone
    password: str


class OTPRequest(BaseModel):
    identifier: str
    purpose: str = "login"  # login | register | reset


class OTPVerifyRequest(BaseModel):
    identifier: str
    code: str


class ChangeUnverifiedContactRequest(BaseModel):
    current_identifier: str
    password: str
    new_contact: str = Field(..., min_length=3, max_length=255)


class RoleUpdateRequest(BaseModel):
    role: str = Field(..., min_length=1, max_length=32)


class UserStatusUpdateRequest(BaseModel):
    is_active: bool


class ResetPasswordRequest(BaseModel):
    identifier: str
    code: str
    new_password: str = Field(..., min_length=6, max_length=128)


class ProfileUpdateRequest(BaseModel):
    name: Optional[str] = None
    preferred_language: Optional[str] = None
    notifications_enabled: Optional[bool] = None
    profile_data: Optional[Dict[str, Any]] = None


class EvaluateRequest(BaseModel):
    profile: Dict[str, Any] = Field(default_factory=dict)
    skipped_fields: List[str] = Field(default_factory=list)
    lang: str = "en"


class RiskCheckRequest(BaseModel):
    scheme_id: str
    name_matches_across_docs: bool = True
    dob_matches_across_docs: bool = True
    bank_dbt_seeded: bool = True
    income_cert_months_old: Optional[int] = None
    checked_documents: List[str] = Field(default_factory=list)


class SavedSchemeCreate(BaseModel):
    scheme_id: str
    status: str = "Interested"
    checked_documents: List[str] = Field(default_factory=list)
    notes: str = ""


class SavedSchemeUpdate(BaseModel):
    status: Optional[str] = None
    checked_documents: Optional[List[str]] = None
    notes: Optional[str] = None


class FeedbackCreate(BaseModel):
    scheme_id: Optional[str] = None
    issue_type: str
    description: str = Field(..., min_length=5, max_length=2000)
    reporter_email: Optional[str] = None


class FeedbackUpdate(BaseModel):
    status: str
    admin_note: Optional[str] = None


class SchemeUpsert(BaseModel):
    id: Optional[str] = None
    name: str = Field(..., min_length=1)
    aliases: List[str] = Field(default_factory=list)
    government_level: str = "Central"
    department: str = ""
    summary: str = Field(..., min_length=1)
    benefit_summary: str = Field(..., min_length=1)
    benefit_type: str = Field(..., min_length=1)
    category: str = Field(..., min_length=1)
    audiences: List[str] = Field(default_factory=list)
    states: List[str] = Field(default_factory=lambda: ["All India"])
    eligibility_rules: List[Dict[str, Any]] = Field(default_factory=list)
    eligibility_text: str = ""
    exclusions: List[str] = Field(default_factory=list)
    required_documents: List[str] = Field(default_factory=list)
    application_steps: List[str] = Field(default_factory=list)
    official_apply_url: str = Field(..., min_length=1)
    official_source_url: str = Field(..., min_length=1)
    deadline: Optional[str] = None
    deadline_verified: bool = False
    source_updated_date: Optional[str] = None
    last_checked_date: str = "2026-12-28"
    review_status: str = "in_review"
    reviewer_name: Optional[str] = None
    verification_notes: Optional[str] = None
    version: str = "1.0"
    translations: Dict[str, Any] = Field(default_factory=dict)
    machine_translated_flags: Dict[str, bool] = Field(default_factory=dict)
    is_popular: bool = False


class CSCApplicantCreate(BaseModel):
    applicant_name: str = Field(..., min_length=1, max_length=120)
    phone_last4: Optional[str] = None
    consent_recorded: bool = True
    consent_note: str = "Explicit applicant permission recorded"
    profile_data: Dict[str, Any] = Field(default_factory=dict)
    selected_scheme_id: Optional[str] = None
    checked_documents: List[str] = Field(default_factory=list)
    status: str = "Preparing documents"


class CSCApplicantUpdate(BaseModel):
    applicant_name: Optional[str] = None
    profile_data: Optional[Dict[str, Any]] = None
    selected_scheme_id: Optional[str] = None
    checked_documents: Optional[List[str]] = None
    status: Optional[str] = None


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=600)
    scheme_id: Optional[str] = None
    lang: str = "en"
    include_profile: bool = False
    profile: Optional[Dict[str, Any]] = None
    history: List[Dict[str, str]] = Field(default_factory=list, max_length=10)
