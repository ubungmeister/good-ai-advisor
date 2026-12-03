import uuid
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.conversation import Conversation
from app.models.message import Message
from app.models.policy import Policy


class ConversationRepository:

    def create(
        self,
        *,
        db: Session,
        user_id: uuid.UUID,
        policy_id: uuid.UUID | None = None,
    ) -> Conversation:

        conversation = Conversation(
            user_id=user_id,
            policy_id=policy_id,
        )

        db.add(conversation)
        db.flush()

        return conversation

    def get_by_id_for_user(
        self,
        *,
        db: Session,
        conversation_id: uuid.UUID,
        user_id: uuid.UUID,
    ) -> Conversation | None:

        return db.scalar(
            select(Conversation).where(
                Conversation.id == conversation_id,
                Conversation.user_id == user_id,
            )
        )

    def get_by_user(
        self,
        *,
        db: Session,
        user_id: uuid.UUID,
    ) -> Sequence[tuple[Conversation, datetime, str | None]]:
        last_activity_at = func.coalesce(
            func.max(Message.created_at),
            Conversation.created_at,
        ).label("last_activity_at")
        rows = db.execute(
            select(
                Conversation,
                last_activity_at,
                Policy.policy_number,
            )
            .outerjoin(
                Message,
                Message.conversation_id == Conversation.id,
            )
            .outerjoin(
                Policy,
                Policy.id == Conversation.policy_id,
            )
            .where(
                Conversation.user_id == user_id,
            )
            .group_by(
                Conversation.id,
                Policy.policy_number,
            )
            .order_by(
                last_activity_at.desc(),
                Conversation.id.desc(),
            )
        ).all()
        return [
            (conversation, activity_at, policy_number)
            for conversation, activity_at, policy_number in rows
        ]
