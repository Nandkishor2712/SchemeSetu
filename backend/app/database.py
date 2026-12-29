"""SQLite database configuration and SQLAlchemy session management."""

import os
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import declarative_base, sessionmaker

DB_PATH = os.environ.get("SCHEMESETU_DB_PATH", os.path.join(os.path.dirname(__file__), "schemesetu.db"))
SQLALCHEMY_DATABASE_URL = os.environ.get("DATABASE_URL") or f"sqlite:///{DB_PATH}"
if SQLALCHEMY_DATABASE_URL.startswith("postgres://"):
    SQLALCHEMY_DATABASE_URL = SQLALCHEMY_DATABASE_URL.replace("postgres://", "postgresql+psycopg://", 1)
elif SQLALCHEMY_DATABASE_URL.startswith("postgresql://"):
    SQLALCHEMY_DATABASE_URL = SQLALCHEMY_DATABASE_URL.replace("postgresql://", "postgresql+psycopg://", 1)

_connect_args = {"check_same_thread": False} if SQLALCHEMY_DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args=_connect_args,
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def ensure_scheme_columns(target_engine=engine):
    """Add new catalogue columns to existing schemes tables if missing."""
    inspector = inspect(target_engine)
    if "schemes" not in inspector.get_table_names():
        return
    existing = {col["name"] for col in inspector.get_columns("schemes")}
    migrations = {
        "aliases": "TEXT DEFAULT '[]'",
        "government_level": "VARCHAR(32) DEFAULT 'Central'",
        "department": "VARCHAR(255) DEFAULT ''",
        "exclusions": "TEXT DEFAULT '[]'",
        "source_updated_date": "VARCHAR(32)",
    }
    with target_engine.begin() as conn:
        for col_name, col_def in migrations.items():
            if col_name not in existing:
                conn.execute(text(f"ALTER TABLE schemes ADD COLUMN {col_name} {col_def}"))


def get_db():
    """Yield a database session and ensure closure."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
