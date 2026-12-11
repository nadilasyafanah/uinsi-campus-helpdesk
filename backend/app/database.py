from pathlib import Path
from typing import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

BASE_DIR = Path(__file__).resolve().parent.parent
DATABASE_PATH = BASE_DIR / "helpdesk.db"
SQLALCHEMY_DATABASE_URL = f"sqlite:///{DATABASE_PATH.as_posix()}"

engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={"check_same_thread": False},
)


@event.listens_for(engine, "connect")
def set_sqlite_pragma(dbapi_connection, connection_record) -> None:
    """Configure SQLite pragmas for concurrency and foreign key integrity."""
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON;")
    cursor.execute("PRAGMA journal_mode=WAL;")
    cursor.execute("PRAGMA busy_timeout=5000;")
    cursor.close()


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    """Base class for SQLAlchemy ORM models."""


def get_db() -> Generator[Session, None, None]:
    """Yield a database session and ensure it is closed after use."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def seed_default_agents(db: Session) -> None:
    """Seed default helpdesk agents (at least 3, 5 total) if missing."""
    from app.models import Agent

    default_agents = [
        {
            "name": "Andi Pratama",
            "email": "andi.pratama@helpdesk.local",
            "department": "IT Support",
        },
        {
            "name": "Budi Santoso",
            "email": "budi.santoso@helpdesk.local",
            "department": "Network & Infrastructure",
        },
        {
            "name": "Citra Lestari",
            "email": "citra.lestari@helpdesk.local",
            "department": "Application Support",
        },
        {
            "name": "Dewi Anggraini",
            "email": "dewi.anggraini@helpdesk.local",
            "department": "Security & Access",
        },
        {
            "name": "Eko Wijaya",
            "email": "eko.wijaya@helpdesk.local",
            "department": "Hardware & Device",
        },
    ]

    existing_emails = {email for (email,) in db.query(Agent.email).all()}
    new_agents = [
        Agent(**agent_data)
        for agent_data in default_agents
        if agent_data["email"] not in existing_emails
    ]
    if not new_agents:
        return

    db.add_all(new_agents)
    db.commit()


def init_db() -> None:
    """Create database tables and seed initial data on startup."""
    import app.models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_default_agents(db)
    finally:
        db.close()
