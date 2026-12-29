"""Database seeding from versioned YAML rules and demo accounts."""

import os
import yaml
from sqlalchemy.orm import Session

from .auth import hash_password
from .models import AuditLog, FeedbackReport, Scheme, User

RULES_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "rules")


def seed_database(db: Session) -> None:
    """Populate missing schemes from versioned YAML rules and seed demo accounts if empty."""
    schemes_path = os.path.join(RULES_DIR, "schemes.yaml")
    with open(schemes_path, "r", encoding="utf-8") as f:
        data = yaml.safe_load(f) or {}

    existing_ids = {row[0] for row in db.query(Scheme.id).all()}
    added_any = False
    for item in data.get("schemes", []):
        if item["id"] in existing_ids:
            continue
        states_list = item.get("states", ["All India"])
        default_gov_level = "Central" if "All India" in states_list else "State"
        scheme = Scheme(
            id=item["id"],
            name=item["name"],
            aliases=item.get("aliases", []),
            government_level=item.get("government_level", default_gov_level),
            department=item.get("department", ""),
            summary=item["summary"],
            benefit_summary=item["benefit_summary"],
            benefit_type=item["benefit_type"],
            category=item["category"],
            audiences=item.get("audiences", []),
            states=states_list,
            eligibility_rules=item.get("eligibility_rules", []),
            eligibility_text=item.get("eligibility_text", ""),
            exclusions=item.get("exclusions", []),
            required_documents=item.get("required_documents", []),
            application_steps=item.get("application_steps", []),
            official_apply_url=item["official_apply_url"],
            official_source_url=item["official_source_url"],
            deadline=item.get("deadline"),
            deadline_verified=item.get("deadline_verified", False),
            source_updated_date=item.get("source_updated_date"),
            last_checked_date=item.get("last_checked_date", "2026-12-15"),
            review_status=item.get("review_status", "published"),
            reviewer_name=item.get("reviewer_name", "SchemeSetu Editorial Team"),
            verification_notes=item.get("verification_notes", ""),
            version=item.get("version", "1.0"),
            translations=item.get("translations", {}),
            machine_translated_flags={"hi": False, "mr": False},
            is_popular=item.get("is_popular", False),
        )
        db.add(scheme)
        added_any = True
    if added_any:
        db.commit()

    if db.query(User).count() == 0:
        demo_users = [
            User(
                email="citizen@schemesetu.in",
                phone="9876543210",
                name="Asha Devi (Demo Citizen)",
                password_hash=hash_password("citizen123"),
                role="applicant",
                is_active=True,
                email_verified=True,
                phone_verified=True,
                preferred_language="en",
                profile_data={"state": "Maharashtra", "age_group": "41_59", "gender": "female"},
            ),
            User(
                email="reviewer@schemesetu.in",
                name="Priya Sharma (Reviewer)",
                password_hash=hash_password("reviewer123"),
                role="reviewer",
                is_active=True,
                email_verified=True,
                preferred_language="en",
            ),
        ]
        db.add_all(demo_users)
        db.commit()

    primary_admins = [
        ("dhanajishrimangale1295@gmail.com", "Dhanaji Shrimangale", "Admin@123"),
        ("nandufirange@gmail.com", "Nandkishor Firange", "Admin@123"),
        ("sbshinde1601@gmail.com", "Suraj Shinde", "Admin@123"),
    ]
    admin_changed = False
    for admin_email, admin_name, admin_pw in primary_admins:
        existing_admin = db.query(User).filter(User.email == admin_email).first()
        if not existing_admin:
            db.add(
                User(
                    email=admin_email,
                    name=admin_name,
                    password_hash=hash_password(admin_pw),
                    role="admin",
                    is_active=True,
                    email_verified=True,
                    preferred_language="en",
                )
            )
            admin_changed = True
        else:
            existing_admin.name = admin_name
            existing_admin.role = "admin"
            existing_admin.is_active = True
            existing_admin.email_verified = True
            existing_admin.password_hash = hash_password(admin_pw)
            admin_changed = True
    if admin_changed:
        db.commit()

    if db.query(FeedbackReport).count() == 0:
        db.add(
            FeedbackReport(
                scheme_id="post-matric-scholarship",
                issue_type="outdated",
                description="Please verify whether the 2026-27 NSP portal deadline has been extended.",
                status="open",
            )
        )
        db.commit()

    if db.query(AuditLog).count() == 0:
        db.add(
            AuditLog(
                actor_id=3,
                actor_name="Dhanaji Shrimangale",
                actor_role="admin",
                action="SEED_INITIAL_SCHEMES",
                target_type="system",
                target_id="schemes.yaml",
                details="Loaded 8 initial versioned central and state schemes.",
            )
        )
        db.commit()
