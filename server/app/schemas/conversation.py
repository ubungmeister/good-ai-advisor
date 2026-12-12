import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.models.message import ConversationRole


class ConversationSummaryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    conversation_id: uuid.UUID
    policy_id: uuid.UUID | None
    policy_number: str | None
    created_at: datetime
    last_activity_at: datetime


class ConversationMessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    role: ConversationRole
    content: str
    created_at: datetime


class ConversationDetailResponse(ConversationSummaryResponse):
    messages: list[ConversationMessageResponse]
