from functools import lru_cache
from uuid import UUID

import jwt

from app.core.config import settings


class InvalidSupabaseToken(Exception):
    """A Supabase access token failed signature or claim validation."""


class SupabaseVerifierUnavailable(Exception):
    """The configured Supabase signing keys could not be reached."""


class _SupabaseJwksClient(jwt.PyJWKClient):
    """Translate invalid remote JWKS responses into verifier outages."""

    def fetch_data(self):
        try:
            return super().fetch_data()
        except SupabaseVerifierUnavailable:
            raise
        except (jwt.PyJWTError, TypeError, ValueError):
            raise SupabaseVerifierUnavailable from None

    def get_signing_keys(self, refresh: bool = False) -> list[jwt.PyJWK]:
        try:
            return super().get_signing_keys(refresh)
        except SupabaseVerifierUnavailable:
            raise
        except (jwt.PyJWTError, TypeError, ValueError):
            raise SupabaseVerifierUnavailable from None


@lru_cache(maxsize=4)
def _jwks_client_for_url(jwks_url: str) -> _SupabaseJwksClient:
    return _SupabaseJwksClient(
        jwks_url,
        cache_jwk_set=True,
        lifespan=300,
        timeout=5,
        cooldown_duration=30,
    )


def get_signing_key(token: str) -> jwt.PyJWK:
    """Return a project JWKS signing key without logging the bearer token."""
    supabase_url = settings.supabase_url.strip().rstrip("/")
    if not supabase_url:
        raise SupabaseVerifierUnavailable

    jwks_url = f"{supabase_url}/auth/v1/.well-known/jwks.json"

    try:
        return _jwks_client_for_url(jwks_url).get_signing_key_from_jwt(token)
    except SupabaseVerifierUnavailable:
        raise
    except jwt.PyJWKClientConnectionError:
        raise SupabaseVerifierUnavailable from None
    except jwt.PyJWTError:
        raise InvalidSupabaseToken from None


def verify_supabase_access_token(token: str) -> UUID:
    """Verify a Supabase ES256 access token and return its UUID subject.

    The project's public JWKS is cached briefly and refreshed by PyJWT so key
    rotation can be followed without storing a signing secret. Only the
    verified subject is returned; email and user metadata are not identity
    lookup keys.
    """
    supabase_url = settings.supabase_url.strip().rstrip("/")
    audience = settings.supabase_jwt_audience.strip()
    if not supabase_url or not audience:
        raise SupabaseVerifierUnavailable

    try:
        signing_key = get_signing_key(token)
        claims = jwt.decode(
            token,
            signing_key.key,
            algorithms=["ES256"],
            audience=audience,
            issuer=f"{supabase_url}/auth/v1",
            options={"require": ["exp", "iss", "aud", "sub"]},
        )
        return UUID(claims["sub"])
    except SupabaseVerifierUnavailable:
        raise
    except InvalidSupabaseToken:
        raise
    except jwt.PyJWKClientConnectionError:
        raise SupabaseVerifierUnavailable from None
    except (jwt.PyJWTError, KeyError, TypeError, ValueError, AttributeError):
        raise InvalidSupabaseToken from None
