"""Server-controlled local demo identity, pending production authentication."""

import uuid

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.dependencies import get_db
from app.models.user import User
from app.repositories.user_repository import get_user_by_id
from app.core.supabase_auth import (
    InvalidSupabaseToken,
    SupabaseVerifierUnavailable,
    verify_supabase_access_token,
)


bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if settings.environment == "development":
        if "user_id" in request.query_params:
            raise HTTPException(
                status_code=400,
                detail="Client-selected identity is not supported.",
            )

        try:
            user_id = uuid.UUID(settings.dev_user_id)
        except (ValueError, TypeError, AttributeError):
            raise HTTPException(
                status_code=503,
                detail="Demo identity is not configured.",
            ) from None

        user = get_user_by_id(db=db, user_id=user_id)
        if user is None or user.status != "ACTIVE":
            raise HTTPException(
                status_code=401,
                detail="An active user is required.",
            )
        return user

    if credentials is None:
        raise HTTPException(
            status_code=401,
            detail="Authentication is required.",
        )

    try:
        user_id = verify_supabase_access_token(credentials.credentials)
    except InvalidSupabaseToken:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired token.",
        ) from None
    except SupabaseVerifierUnavailable:
        raise HTTPException(
            status_code=503,
            detail="Authentication is temporarily unavailable.",
        ) from None

    user = get_user_by_id(db=db, user_id=user_id)
    if user is None or user.status != "ACTIVE":
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired token.",
        )
    return user
