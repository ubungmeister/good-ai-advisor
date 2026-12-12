import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.identity import get_current_user
from app.db.dependencies import get_db
from app.models.user import User
from app.schemas.conversation import (
    ConversationDetailResponse,
    ConversationMessageResponse,
    ConversationSummaryResponse,
)
from app.services.conversation_service import ConversationService


router = APIRouter(
    prefix="/api/conversations",
    tags=["conversations"],
)

conversation_service = ConversationService()


@router.get(
    "",
    response_model=list[ConversationSummaryResponse],
)
def get_conversations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return conversation_service.get_user_conversations(
        db=db,
        user_id=current_user.id,
    )


@router.get(
    "/{conversation_id}",
    response_model=ConversationDetailResponse,
)
def get_conversation(
    conversation_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conversation = conversation_service.get_conversation_for_user(
        db=db,
        conversation_id=conversation_id,
        user_id=current_user.id,
    )
    if conversation is None:
        raise HTTPException(status_code=404, detail="Conversation not found.")

    try:
        messages = conversation_service.get_messages(
            db=db,
            conversation_id=conversation_id,
            user_id=current_user.id,
        )
    except ValueError:
        raise HTTPException(status_code=404, detail="Conversation not found.") from None

    last_activity_at = max(
        (message.created_at for message in messages),
        default=conversation.created_at,
    )
    policy = conversation.policy

    return ConversationDetailResponse(
        conversation_id=conversation.id,
        policy_id=conversation.policy_id,
        policy_number=policy.policy_number if policy is not None else None,
        created_at=conversation.created_at,
        last_activity_at=last_activity_at,
        messages=[
            ConversationMessageResponse.model_validate(message)
            for message in messages
        ],
    )
