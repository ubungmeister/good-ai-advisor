import uuid

from pydantic import BaseModel, ConfigDict


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: str

    # The /chat route enforces one target. Both fields remain optional in the
    # schema so the development-only server policy fallback can handle neither.
    conversation_id: uuid.UUID | None = None

    # Policy selected by the user in the UI for a first turn.
    policy_id: uuid.UUID | None = None


class ChatResponse(BaseModel):
    answer: str
    conversation_id: uuid.UUID
