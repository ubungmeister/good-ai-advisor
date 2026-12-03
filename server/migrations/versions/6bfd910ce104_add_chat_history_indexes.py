"""add chat history indexes

Revision ID: 6bfd910ce104
Revises: 7cc703df2f5b
Create Date: 2026-12-03 11:09:13.432285

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '6bfd910ce104'
down_revision: Union[str, Sequence[str], None] = '7cc703df2f5b'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_index(
        "ix_conversations_user_created",
        "conversations",
        ["user_id", "created_at"],
        unique=False,
    )
    op.create_index(
        "ix_messages_conversation_created_id",
        "messages",
        ["conversation_id", "created_at", "id"],
        unique=False,
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(
        "ix_messages_conversation_created_id",
        table_name="messages",
    )
    op.drop_index(
        "ix_conversations_user_created",
        table_name="conversations",
    )
