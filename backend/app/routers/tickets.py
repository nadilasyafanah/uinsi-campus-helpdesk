from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import TicketStatus
from app.schemas import (
    AgentResponse,
    TicketClaimRequest,
    TicketCreate,
    TicketDetailResponse,
    TicketResponse,
    TicketStatusUpdateRequest,
)
from app.services import ticket_service

router = APIRouter(prefix="/api", tags=["Tickets"])


@router.get("/agents", response_model=list[AgentResponse])
def list_agents(db: Session = Depends(get_db)) -> list[AgentResponse]:
    """Return all available helpdesk agents."""
    return ticket_service.list_agents(db)


@router.post(
    "/tickets",
    response_model=TicketDetailResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_ticket(
    payload: TicketCreate, db: Session = Depends(get_db)
) -> TicketDetailResponse:
    """Submit a new helpdesk complaint ticket."""
    return ticket_service.create_ticket(db, payload)


@router.get("/tickets", response_model=list[TicketResponse])
def list_tickets(
    ticket_status: TicketStatus | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
) -> list[TicketResponse]:
    """List all tickets, optionally filtered by status."""
    return ticket_service.list_tickets(db, ticket_status=ticket_status)


@router.get("/tickets/{ticket_code}", response_model=TicketDetailResponse)
def get_ticket_by_code(
    ticket_code: str, db: Session = Depends(get_db)
) -> TicketDetailResponse:
    """Retrieve a ticket and its audit log history by unique ticket_code."""
    return ticket_service.get_ticket_by_code(db, ticket_code)


@router.post("/tickets/{ticket_id}/claim", response_model=TicketDetailResponse)
def claim_ticket(
    ticket_id: int,
    payload: TicketClaimRequest,
    db: Session = Depends(get_db),
) -> TicketDetailResponse:
    """Claim an OPEN ticket for a helpdesk agent using optimistic locking."""
    return ticket_service.claim_ticket(db, ticket_id=ticket_id, agent_id=payload.agent_id)


@router.patch("/tickets/{ticket_id}/status", response_model=TicketDetailResponse)
def update_ticket_status(
    ticket_id: int,
    payload: TicketStatusUpdateRequest,
    db: Session = Depends(get_db),
) -> TicketDetailResponse:
    """Update ticket status along the allowed state machine transitions."""
    return ticket_service.update_ticket_status(db, ticket_id=ticket_id, payload=payload)
