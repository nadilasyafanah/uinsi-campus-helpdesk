import secrets
import string
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import update
from sqlalchemy.orm import Session, joinedload

from app.models import Agent, Ticket, TicketLog, TicketStatus, utc_now
from app.schemas import TicketCreate, TicketStatusUpdateRequest

ALLOWED_STATUS_TRANSITIONS: dict[TicketStatus, TicketStatus] = {
    TicketStatus.IN_PROGRESS: TicketStatus.RESOLVED,
    TicketStatus.RESOLVED: TicketStatus.CLOSED,
}


def generate_ticket_code(db: Session) -> str:
    """Generate a unique ticket code in the format TKT-YYYYMMDD-XXXX."""
    date_part = datetime.now(timezone.utc).strftime("%Y%m%d")
    alphabet = string.ascii_uppercase + string.digits
    while True:
        suffix = "".join(secrets.choice(alphabet) for _ in range(4))
        candidate = f"TKT-{date_part}-{suffix}"
        exists = (
            db.query(Ticket.id).filter(Ticket.ticket_code == candidate).first()
        )
        if not exists:
            return candidate


def list_agents(db: Session) -> list[Agent]:
    """Return all registered helpdesk agents ordered by ID."""
    return db.query(Agent).order_by(Agent.id.asc()).all()


def create_ticket(db: Session, payload: TicketCreate) -> Ticket:
    """Create a new OPEN ticket and record its initial audit log atomically."""
    try:
        ticket_code = generate_ticket_code(db)
        ticket = Ticket(
            ticket_code=ticket_code,
            reporter_name=payload.reporter_name,
            reporter_contact=payload.reporter_contact,
            category=payload.category,
            title=payload.title,
            description=payload.description,
            status=TicketStatus.OPEN.value,
            version=1,
        )
        db.add(ticket)
        db.flush()

        initial_log = TicketLog(
            ticket_id=ticket.id,
            actor=payload.reporter_name,
            action="CREATED",
            from_status=None,
            to_status=TicketStatus.OPEN.value,
            note="Tiket pengaduan dibuat oleh pelapor.",
        )
        db.add(initial_log)
        db.commit()
        return get_ticket_by_id(db, ticket.id)
    except Exception:
        db.rollback()
        raise


def list_tickets(
    db: Session, ticket_status: TicketStatus | None = None
) -> list[Ticket]:
    """Return all tickets, optionally filtered by status, newest first."""
    query = db.query(Ticket).options(joinedload(Ticket.assigned_agent))
    if ticket_status is not None:
        query = query.filter(Ticket.status == ticket_status.value)
    return query.order_by(Ticket.created_at.desc(), Ticket.id.desc()).all()


def get_ticket_by_code(db: Session, ticket_code: str) -> Ticket:
    """Fetch a single ticket with its assigned agent and audit logs by code."""
    ticket = (
        db.query(Ticket)
        .options(joinedload(Ticket.assigned_agent), joinedload(Ticket.logs))
        .filter(Ticket.ticket_code == ticket_code)
        .first()
    )
    if ticket is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Ticket '{ticket_code}' not found.",
        )
    return ticket


def get_ticket_by_id(db: Session, ticket_id: int) -> Ticket:
    """Fetch a single ticket with its assigned agent and audit logs by ID."""
    ticket = (
        db.query(Ticket)
        .options(joinedload(Ticket.assigned_agent), joinedload(Ticket.logs))
        .filter(Ticket.id == ticket_id)
        .first()
    )
    if ticket is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Ticket with id {ticket_id} not found.",
        )
    return ticket


def _get_agent_or_404(db: Session, agent_id: int) -> Agent:
    """Fetch an agent by ID or raise HTTP 404."""
    agent = db.query(Agent).filter(Agent.id == agent_id).first()
    if agent is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Agent with id {agent_id} not found.",
        )
    return agent


def claim_ticket(db: Session, ticket_id: int, agent_id: int) -> Ticket:
    """
    Atomically claim an OPEN ticket using optimistic concurrency control.

    Raises HTTP 409 Conflict if the ticket is no longer OPEN or was claimed
    concurrently by another agent.
    """
    agent = _get_agent_or_404(db, agent_id)
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if ticket is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Ticket with id {ticket_id} not found.",
        )

    if ticket.status != TicketStatus.OPEN.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ticket has already been claimed or is no longer OPEN.",
        )

    current_version = ticket.version
    stmt = (
        update(Ticket)
        .where(
            Ticket.id == ticket_id,
            Ticket.status == TicketStatus.OPEN.value,
            Ticket.version == current_version,
        )
        .values(
            assigned_agent_id=agent_id,
            status=TicketStatus.IN_PROGRESS.value,
            version=Ticket.version + 1,
            updated_at=utc_now(),
        )
    )
    result = db.execute(stmt)
    if result.rowcount == 0:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ticket was already claimed by another agent.",
        )

    claim_log = TicketLog(
        ticket_id=ticket_id,
        actor=agent.name,
        action="CLAIMED",
        from_status=TicketStatus.OPEN.value,
        to_status=TicketStatus.IN_PROGRESS.value,
        note=f"Tiket diklaim oleh agen {agent.name}.",
    )
    db.add(claim_log)
    db.commit()
    return get_ticket_by_id(db, ticket_id)


def update_ticket_status(
    db: Session, ticket_id: int, payload: TicketStatusUpdateRequest
) -> Ticket:
    """
    Transition a ticket's status following the strict state machine and
    assigned-agent ownership rules.
    """
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if ticket is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Ticket with id {ticket_id} not found.",
        )

    agent = _get_agent_or_404(db, payload.agent_id)
    current_status = TicketStatus(ticket.status)
    target_status = payload.status

    expected_next = ALLOWED_STATUS_TRANSITIONS.get(current_status)
    if expected_next != target_status:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Invalid status transition from {current_status.value} "
                f"to {target_status.value}."
            ),
        )

    if ticket.assigned_agent_id != payload.agent_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the assigned agent is allowed to update this ticket.",
        )

    cleaned_note = (
        payload.resolution_note.strip() if payload.resolution_note else ""
    )
    if target_status == TicketStatus.RESOLVED and len(cleaned_note) < 5:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Resolution note must be at least 5 characters when resolving a ticket.",
        )

    current_version = ticket.version
    update_values: dict = {
        "status": target_status.value,
        "version": Ticket.version + 1,
        "updated_at": utc_now(),
    }
    if target_status == TicketStatus.RESOLVED:
        update_values["resolution_note"] = cleaned_note

    stmt = (
        update(Ticket)
        .where(
            Ticket.id == ticket_id,
            Ticket.status == current_status.value,
            Ticket.version == current_version,
        )
        .values(**update_values)
    )
    result = db.execute(stmt)
    if result.rowcount == 0:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ticket status was modified concurrently by another request.",
        )

    log_note = (
        cleaned_note
        if cleaned_note
        else f"Status diubah dari {current_status.value} ke {target_status.value}."
    )
    status_log = TicketLog(
        ticket_id=ticket_id,
        actor=agent.name,
        action="STATUS_CHANGED",
        from_status=current_status.value,
        to_status=target_status.value,
        note=log_note,
    )
    db.add(status_log)
    db.commit()
    return get_ticket_by_id(db, ticket_id)
