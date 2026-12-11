from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models import TicketStatus


class AgentResponse(BaseModel):
    """Response schema for a helpdesk agent."""

    id: int
    name: str
    email: str
    department: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class TicketCreate(BaseModel):
    """Request schema for creating a new complaint ticket."""

    reporter_name: str = Field(..., min_length=1, max_length=100)
    reporter_contact: str = Field(..., min_length=1, max_length=150)
    category: str = Field(..., min_length=1, max_length=100)
    title: str = Field(..., min_length=1, max_length=200)
    description: str = Field(..., min_length=1)

    @field_validator(
        "reporter_name", "reporter_contact", "category", "title", "description"
    )
    @classmethod
    def must_not_be_blank(cls, value: str) -> str:
        """Ensure required text fields are not empty or whitespace-only."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field must not be empty or whitespace only.")
        return cleaned


class TicketClaimRequest(BaseModel):
    """Request schema for an agent claiming an OPEN ticket."""

    agent_id: int = Field(..., gt=0)


class TicketStatusUpdateRequest(BaseModel):
    """Request schema for transitioning a ticket's status."""

    agent_id: int = Field(..., gt=0)
    status: TicketStatus
    resolution_note: str | None = None


class TicketLogResponse(BaseModel):
    """Response schema for an individual ticket audit log entry."""

    id: int
    ticket_id: int
    actor: str
    action: str
    from_status: str | None
    to_status: str
    note: str | None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class TicketResponse(BaseModel):
    """Response schema for a ticket summary."""

    id: int
    ticket_code: str
    reporter_name: str
    reporter_contact: str
    category: str
    title: str
    description: str
    status: str
    assigned_agent_id: int | None
    assigned_agent: AgentResponse | None = None
    resolution_note: str | None
    version: int
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class TicketDetailResponse(TicketResponse):
    """Response schema for a ticket including its full audit log history."""

    logs: list[TicketLogResponse] = []
