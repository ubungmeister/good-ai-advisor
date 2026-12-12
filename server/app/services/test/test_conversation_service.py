from datetime import datetime
from unittest.mock import Mock
from uuid import UUID, uuid4

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.db.database import Base
from app.models.conversation import Conversation
from app.models.message import ConversationRole, Message
from app.models.policy import Policy
from app.repositories.conversation_repository import ConversationRepository
from app.services.conversation_service import ConversationService


@pytest.fixture
def sqlite_db():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(
        engine,
        tables=[
            Policy.__table__,
            Conversation.__table__,
            Message.__table__,
        ],
    )
    with Session(engine) as db:
        yield db
    engine.dispose()


def test_recent_messages_require_conversation_ownership():
    service = ConversationService()
    service.conversation_repository = Mock()
    service.message_repository = Mock()

    service.conversation_repository.get_by_id_for_user.return_value = None

    with pytest.raises(
        ValueError,
        match="does not belong to the user",
    ):
        service.get_recent_messages(
            db=Mock(),
            conversation_id=uuid4(),
            user_id=uuid4(),
            limit=10,
        )

    service.message_repository.get_recent_by_conversation.assert_not_called()


def test_conversation_lookup_uses_the_authenticated_owner():
    service = ConversationService()
    service.conversation_repository = Mock()
    conversation_id = uuid4()
    user_id = uuid4()
    conversation = Mock()
    db = Mock()
    service.conversation_repository.get_by_id_for_user.return_value = conversation
    get_conversation = getattr(service, "get_conversation_for_user", None)

    assert callable(get_conversation)
    assert get_conversation(
        db=db,
        conversation_id=conversation_id,
        user_id=user_id,
    ) is conversation
    service.conversation_repository.get_by_id_for_user.assert_called_once_with(
        db=db,
        conversation_id=conversation_id,
        user_id=user_id,
    )


def test_history_orders_by_latest_activity_then_uuid_and_uses_creation_fallback(
    sqlite_db,
):
    user_id = uuid4()
    other_user_id = uuid4()
    created = datetime(2026, 12, 1, 9, 0)
    activity_1 = datetime(2026, 12, 1, 10, 0)
    activity_2 = datetime(2026, 12, 1, 11, 0)
    activity_3 = datetime(2026, 12, 1, 12, 0)
    conversation_a = UUID(int=10)
    conversation_b = UUID(int=30)
    conversation_c = UUID(int=20)
    conversation_d = UUID(int=40)

    sqlite_db.add_all(
        [
            Conversation(
                id=conversation_a,
                user_id=user_id,
                created_at=created,
            ),
            Conversation(
                id=conversation_b,
                user_id=user_id,
                created_at=activity_2,
            ),
            Conversation(
                id=conversation_c,
                user_id=user_id,
                created_at=created,
            ),
            Conversation(
                id=conversation_d,
                user_id=user_id,
                created_at=created,
            ),
            Conversation(
                id=UUID(int=50),
                user_id=other_user_id,
                created_at=activity_3,
            ),
        ]
    )
    sqlite_db.flush()
    sqlite_db.add_all(
        [
            Message(
                id=UUID(int=101),
                conversation_id=conversation_a,
                role=ConversationRole.USER,
                content="First",
                created_at=activity_1,
            ),
            Message(
                id=UUID(int=102),
                conversation_id=conversation_a,
                role=ConversationRole.ASSISTANT,
                content="Latest",
                created_at=activity_2,
            ),
            Message(
                id=UUID(int=103),
                conversation_id=conversation_c,
                role=ConversationRole.USER,
                content="Latest at tie",
                created_at=activity_2,
            ),
            Message(
                id=UUID(int=104),
                conversation_id=conversation_d,
                role=ConversationRole.USER,
                content="Most recent",
                created_at=activity_3,
            ),
        ]
    )
    sqlite_db.commit()

    service = ConversationService()
    service.conversation_repository = ConversationRepository()
    summaries = service.get_user_conversations(db=sqlite_db, user_id=user_id)

    assert [summary.conversation_id for summary in summaries] == [
        conversation_d,
        conversation_b,
        conversation_c,
        conversation_a,
    ]
    assert [summary.last_activity_at for summary in summaries] == [
        activity_3,
        activity_2,
        activity_2,
        activity_2,
    ]


def test_messages_are_ordered_by_created_at_then_message_uuid(sqlite_db):
    user_id = uuid4()
    conversation_id = uuid4()
    same_time = datetime(2026, 12, 1, 10, 0)
    later_time = datetime(2026, 12, 1, 10, 1)
    first_id = UUID(int=10)
    second_id = UUID(int=20)
    third_id = UUID(int=30)
    sqlite_db.add(
        Conversation(
            id=conversation_id,
            user_id=user_id,
            created_at=same_time,
        )
    )
    sqlite_db.flush()
    sqlite_db.add_all(
        [
            Message(
                id=third_id,
                conversation_id=conversation_id,
                role=ConversationRole.USER,
                content="Later",
                created_at=later_time,
            ),
            Message(
                id=second_id,
                conversation_id=conversation_id,
                role=ConversationRole.ASSISTANT,
                content="Second at same time",
                created_at=same_time,
            ),
            Message(
                id=first_id,
                conversation_id=conversation_id,
                role=ConversationRole.USER,
                content="First at same time",
                created_at=same_time,
            ),
        ]
    )
    sqlite_db.commit()

    service = ConversationService()
    service.conversation_repository = ConversationRepository()

    messages = service.get_messages(
        db=sqlite_db,
        conversation_id=conversation_id,
        user_id=user_id,
    )

    assert [message.id for message in messages] == [first_id, second_id, third_id]
