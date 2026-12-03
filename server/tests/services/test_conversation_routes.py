import sys
from datetime import datetime
from types import SimpleNamespace
from unittest.mock import Mock
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core import dependencies, identity
from app.core.config import settings
from app.db.dependencies import get_db
from app.main import _initialize_backend
from app.models.message import ConversationRole


@pytest.fixture
def api(monkeypatch):
    user = SimpleNamespace(id=uuid4(), status="ACTIVE")
    db = Mock()
    service = Mock()
    service.get_user_conversations.return_value = []
    service.get_conversation_for_user.return_value = None
    service.get_messages.return_value = []

    monkeypatch.setattr(settings, "environment", "production")
    monkeypatch.setattr(identity, "verify_supabase_access_token", lambda _: user.id)
    monkeypatch.setattr(identity, "get_user_by_id", Mock(return_value=user))
    monkeypatch.setattr(dependencies, "get_retrieval_service", lambda: None)

    app = FastAPI()
    app.dependency_overrides[get_db] = lambda: db
    _initialize_backend(app)

    conversation_api = sys.modules.get("app.api.conversations")
    if conversation_api is not None:
        monkeypatch.setattr(conversation_api, "conversation_service", service)

    return SimpleNamespace(
        client=TestClient(app),
        db=db,
        headers={"Authorization": "Bearer test-access-token"},
        service=service,
        user=user,
    )


def test_history_is_scoped_to_the_authenticated_user(api):
    conversation_id = uuid4()
    created_at = datetime(2026, 12, 1, 10, 0)
    last_activity_at = datetime(2026, 12, 2, 11, 30)
    api.service.get_user_conversations.return_value = [
        SimpleNamespace(
            conversation_id=conversation_id,
            policy_id=None,
            policy_number=None,
            created_at=created_at,
            last_activity_at=last_activity_at,
        )
    ]

    response = api.client.get(
        "/api/conversations",
        headers=api.headers,
    )

    assert response.status_code == 200
    assert response.json() == [
        {
            "conversation_id": str(conversation_id),
            "policy_id": None,
            "policy_number": None,
            "created_at": created_at.isoformat(),
            "last_activity_at": last_activity_at.isoformat(),
        }
    ]
    api.service.get_user_conversations.assert_called_once_with(
        db=api.db,
        user_id=api.user.id,
    )


def test_client_supplied_user_id_cannot_change_history_owner(api):
    attacker_id = uuid4()

    response = api.client.get(
        f"/api/conversations?user_id={attacker_id}",
        headers=api.headers,
    )

    assert response.status_code == 200
    api.service.get_user_conversations.assert_called_once_with(
        db=api.db,
        user_id=api.user.id,
    )


def test_detail_returns_policy_summary_and_chronological_messages(api):
    conversation_id = uuid4()
    policy_id = uuid4()
    conversation_created_at = datetime(2026, 12, 1, 10, 0)
    first_message_at = datetime(2026, 12, 1, 10, 1)
    last_message_at = datetime(2026, 12, 1, 10, 2)
    first_message_id = uuid4()
    last_message_id = uuid4()
    api.service.get_conversation_for_user.return_value = SimpleNamespace(
        id=conversation_id,
        policy_id=policy_id,
        policy=SimpleNamespace(policy_number="TRAVEL-2026-001"),
        created_at=conversation_created_at,
    )
    api.service.get_messages.return_value = [
        SimpleNamespace(
            id=first_message_id,
            role=ConversationRole.USER,
            content="First message",
            created_at=first_message_at,
        ),
        SimpleNamespace(
            id=last_message_id,
            role=ConversationRole.ASSISTANT,
            content="Second message",
            created_at=last_message_at,
        ),
    ]

    response = api.client.get(
        f"/api/conversations/{conversation_id}",
        headers=api.headers,
    )

    assert response.status_code == 200
    assert response.json() == {
        "conversation_id": str(conversation_id),
        "policy_id": str(policy_id),
        "policy_number": "TRAVEL-2026-001",
        "created_at": conversation_created_at.isoformat(),
        "last_activity_at": last_message_at.isoformat(),
        "messages": [
            {
                "id": str(first_message_id),
                "role": "USER",
                "content": "First message",
                "created_at": first_message_at.isoformat(),
            },
            {
                "id": str(last_message_id),
                "role": "ASSISTANT",
                "content": "Second message",
                "created_at": last_message_at.isoformat(),
            },
        ],
    }
    api.service.get_conversation_for_user.assert_called_once_with(
        db=api.db,
        conversation_id=conversation_id,
        user_id=api.user.id,
    )
    api.service.get_messages.assert_called_once_with(
        db=api.db,
        conversation_id=conversation_id,
        user_id=api.user.id,
    )


def test_missing_and_foreign_conversations_have_the_same_404(api):
    missing_id = uuid4()
    foreign_id = uuid4()
    missing_response = api.client.get(
        f"/api/conversations/{missing_id}",
        headers=api.headers,
    )
    foreign_response = api.client.get(
        f"/api/conversations/{foreign_id}",
        headers=api.headers,
    )

    assert missing_response.status_code == 404
    assert foreign_response.status_code == 404
    assert missing_response.json() == {"detail": "Conversation not found."}
    assert foreign_response.json() == missing_response.json()
    assert api.service.get_conversation_for_user.call_args_list[0].kwargs == {
        "db": api.db,
        "conversation_id": missing_id,
        "user_id": api.user.id,
    }
    assert api.service.get_conversation_for_user.call_args_list[1].kwargs == {
        "db": api.db,
        "conversation_id": foreign_id,
        "user_id": api.user.id,
    }
    api.service.get_messages.assert_not_called()
