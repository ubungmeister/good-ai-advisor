import importlib
import json
import time
import uuid
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import FastAPI
from fastapi.testclient import TestClient
from packaging.requirements import Requirement

from app.api import users
from app.core import identity
from app.core.config import settings
from app.db.dependencies import get_db

SUPABASE_URL = "https://auth-test.supabase.co"
SUPABASE_ISSUER = f"{SUPABASE_URL}/auth/v1"
SUPABASE_AUDIENCE = "authenticated"


def load_supabase_auth():
    return importlib.import_module("app.core.supabase_auth")


@pytest.fixture
def signing_keypair():
    private_key = ec.generate_private_key(ec.SECP256R1())
    return private_key, private_key.public_key()


def make_token(
    private_key,
    *,
    subject=None,
    claims=None,
    algorithm="ES256",
    kid="test-key",
):
    now = int(time.time())
    payload = {
        "sub": str(subject or uuid.uuid4()),
        "iss": SUPABASE_ISSUER,
        "aud": SUPABASE_AUDIENCE,
        "iat": now,
        "exp": now + 300,
    }
    payload.update(claims or {})
    key = "test-shared-secret-for-hs256-1234" if algorithm == "HS256" else private_key
    return jwt.encode(payload, key, algorithm=algorithm, headers={"kid": kid})


@pytest.fixture(autouse=True)
def clear_jwks_client_cache():
    supabase_auth = load_supabase_auth()
    supabase_auth._jwks_client_for_url.cache_clear()
    yield
    supabase_auth._jwks_client_for_url.cache_clear()


@pytest.fixture
def identity_api():
    app = FastAPI()
    app.include_router(users.router)
    db = object()
    app.dependency_overrides[get_db] = lambda: db
    return SimpleNamespace(client=TestClient(app), db=db)


def test_get_current_user_returns_matching_active_user(
    monkeypatch,
    identity_api,
):
    subject = uuid.uuid4()
    user = SimpleNamespace(
        id=subject,
        email="traveler@example.com",
        status="ACTIVE",
        person=SimpleNamespace(
            first_name="Test",
            last_name="Traveler",
            date_of_birth=None,
            phone=None,
        ),
    )
    lookup = Mock(return_value=user)
    monkeypatch.setattr(settings, "environment", "production")
    monkeypatch.setattr(settings, "dev_user_id", str(uuid.uuid4()))
    monkeypatch.setattr(identity, "get_user_by_id", lookup)
    monkeypatch.setattr(
        identity,
        "verify_supabase_access_token",
        lambda token: subject,
        raising=False,
    )

    response = identity_api.client.get(
        "/api/users/me",
        headers={"Authorization": "Bearer test-supabase-access-token"},
    )

    assert response.status_code == 200
    assert response.json()["id"] == str(subject)
    lookup.assert_called_once_with(db=identity_api.db, user_id=subject)


def test_get_current_user_accepts_es256_through_jwks_and_maps_subject(
    monkeypatch,
    signing_keypair,
    identity_api,
):
    private_key, public_key = signing_keypair
    subject = uuid.uuid4()
    user = SimpleNamespace(
        id=subject,
        email="traveler@example.com",
        status="ACTIVE",
        person=SimpleNamespace(
            first_name="Test",
            last_name="Traveler",
            date_of_birth=None,
            phone=None,
        ),
    )
    jwk = jwt.algorithms.ECAlgorithm.to_jwk(public_key, as_dict=True)
    jwk.update({"kid": "test-key", "alg": "ES256", "use": "sig"})
    monkeypatch.setattr(settings, "environment", "production")
    monkeypatch.setattr(settings, "supabase_url", SUPABASE_URL)
    monkeypatch.setattr(settings, "supabase_jwt_audience", SUPABASE_AUDIENCE)
    lookup = Mock(return_value=user)
    monkeypatch.setattr(identity, "get_user_by_id", lookup)

    def fetch_data(client):
        assert client.uri == (
            f"{SUPABASE_URL}/auth/v1/.well-known/jwks.json"
        )
        return {"keys": [jwk]}

    monkeypatch.setattr(
        jwt.PyJWKClient,
        "fetch_data",
        fetch_data,
    )
    token = make_token(private_key, subject=subject)

    response = identity_api.client.get(
        "/api/users/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    assert response.json()["id"] == str(subject)
    lookup.assert_called_once_with(db=identity_api.db, user_id=subject)


def test_verify_supabase_access_token_returns_verified_subject(
    monkeypatch,
    signing_keypair,
):
    supabase_auth = load_supabase_auth()
    private_key, public_key = signing_keypair
    subject = uuid.uuid4()
    token = make_token(private_key, subject=subject)
    monkeypatch.setattr(settings, "supabase_url", SUPABASE_URL, raising=False)
    monkeypatch.setattr(
        settings,
        "supabase_jwt_audience",
        SUPABASE_AUDIENCE,
        raising=False,
    )
    monkeypatch.setattr(
        supabase_auth,
        "get_signing_key",
        lambda candidate: SimpleNamespace(key=public_key),
    )

    assert supabase_auth.verify_supabase_access_token(token) == subject


def test_verify_supabase_access_token_rejects_invalid_signature(
    monkeypatch,
    signing_keypair,
):
    supabase_auth = load_supabase_auth()
    _, public_key = signing_keypair
    other_private_key = ec.generate_private_key(ec.SECP256R1())
    token = make_token(other_private_key)
    monkeypatch.setattr(settings, "supabase_url", SUPABASE_URL, raising=False)
    monkeypatch.setattr(
        settings,
        "supabase_jwt_audience",
        SUPABASE_AUDIENCE,
        raising=False,
    )
    monkeypatch.setattr(
        supabase_auth,
        "get_signing_key",
        lambda candidate: SimpleNamespace(key=public_key),
    )

    with pytest.raises(supabase_auth.InvalidSupabaseToken):
        supabase_auth.verify_supabase_access_token(token)


@pytest.mark.parametrize(
    "claims",
    [
        {"iss": "https://attacker.example/auth/v1"},
        {"aud": "not-authenticated"},
        {"exp": 1},
        {"nbf": int(time.time()) + 300},
        {"sub": "not-a-uuid"},
    ],
    ids=["wrong-issuer", "wrong-audience", "expired", "not-yet-valid", "bad-subject"],
)
def test_verify_supabase_access_token_rejects_invalid_claims(
    monkeypatch,
    signing_keypair,
    claims,
):
    supabase_auth = load_supabase_auth()
    private_key, public_key = signing_keypair
    token = make_token(private_key, claims=claims)
    monkeypatch.setattr(settings, "supabase_url", SUPABASE_URL, raising=False)
    monkeypatch.setattr(
        settings,
        "supabase_jwt_audience",
        SUPABASE_AUDIENCE,
        raising=False,
    )
    monkeypatch.setattr(
        supabase_auth,
        "get_signing_key",
        lambda candidate: SimpleNamespace(key=public_key),
    )

    with pytest.raises(supabase_auth.InvalidSupabaseToken):
        supabase_auth.verify_supabase_access_token(token)


def test_verify_supabase_access_token_rejects_non_es256_algorithm(
    monkeypatch,
    signing_keypair,
):
    supabase_auth = load_supabase_auth()
    private_key, public_key = signing_keypair
    token = make_token(private_key, algorithm="HS256")
    monkeypatch.setattr(settings, "supabase_url", SUPABASE_URL, raising=False)
    monkeypatch.setattr(
        settings,
        "supabase_jwt_audience",
        SUPABASE_AUDIENCE,
        raising=False,
    )
    monkeypatch.setattr(
        supabase_auth,
        "get_signing_key",
        lambda candidate: SimpleNamespace(key=public_key),
    )

    with pytest.raises(supabase_auth.InvalidSupabaseToken):
        supabase_auth.verify_supabase_access_token(token)


@pytest.mark.parametrize(
    "user",
    [
        None,
        SimpleNamespace(id=uuid.uuid4(), status="DISABLED"),
    ],
    ids=["missing-user", "inactive-user"],
)
def test_get_current_user_rejects_missing_or_inactive_app_user(
    monkeypatch,
    identity_api,
    user,
):
    subject = uuid.uuid4()
    monkeypatch.setattr(settings, "environment", "production")
    monkeypatch.setattr(identity, "get_user_by_id", Mock(return_value=user))
    monkeypatch.setattr(
        identity,
        "verify_supabase_access_token",
        lambda token: subject,
        raising=False,
    )

    response = identity_api.client.get(
        "/api/users/me",
        headers={"Authorization": "Bearer test-supabase-access-token"},
    )

    assert response.status_code == 401


def test_get_current_user_rejects_missing_or_invalid_token_without_dev_fallback(
    monkeypatch,
    identity_api,
):
    supabase_auth = load_supabase_auth()
    lookup = Mock()
    monkeypatch.setattr(settings, "environment", "production")
    monkeypatch.setattr(settings, "dev_user_id", str(uuid.uuid4()))
    monkeypatch.setattr(settings, "supabase_url", SUPABASE_URL)
    monkeypatch.setattr(identity, "get_user_by_id", lookup)
    monkeypatch.setattr(
        supabase_auth,
        "get_signing_key",
        Mock(side_effect=supabase_auth.InvalidSupabaseToken),
    )

    missing = identity_api.client.get("/api/users/me")
    empty_bearer = identity_api.client.get(
        "/api/users/me",
        headers={"Authorization": "Bearer "},
    )
    wrong_scheme = identity_api.client.get(
        "/api/users/me",
        headers={"Authorization": "Basic not-a-jwt"},
    )
    invalid = identity_api.client.get(
        "/api/users/me",
        headers={"Authorization": "Bearer not-a-jwt"},
    )

    assert missing.status_code == 401
    assert empty_bearer.status_code == 401
    assert wrong_scheme.status_code == 401
    assert invalid.status_code == 401
    assert invalid.json() == {"detail": "Invalid or expired token."}
    assert "test-supabase-access-token" not in invalid.text
    lookup.assert_not_called()


def test_get_current_user_returns_503_when_jwks_is_unavailable(
    monkeypatch,
    identity_api,
):
    supabase_auth = load_supabase_auth()
    lookup = Mock()
    monkeypatch.setattr(settings, "environment", "production")
    monkeypatch.setattr(settings, "supabase_url", SUPABASE_URL, raising=False)
    monkeypatch.setattr(identity, "get_user_by_id", lookup)
    monkeypatch.setattr(
        supabase_auth,
        "get_signing_key",
        Mock(side_effect=jwt.PyJWKClientConnectionError("unavailable")),
    )

    response = identity_api.client.get(
        "/api/users/me",
        headers={"Authorization": "Bearer syntactically-valid.token.value"},
    )

    assert response.status_code == 503
    assert response.json() == {
        "detail": "Authentication is temporarily unavailable."
    }
    lookup.assert_not_called()


@pytest.mark.parametrize(
    "jwks_response",
    [
        [],
        {"keys": []},
    ],
    ids=["not-a-jwks-object", "empty-key-set"],
)
def test_get_current_user_returns_503_for_unusable_jwks_response(
    monkeypatch,
    signing_keypair,
    identity_api,
    jwks_response,
):
    private_key, _ = signing_keypair
    lookup = Mock()
    monkeypatch.setattr(settings, "environment", "production")
    monkeypatch.setattr(settings, "supabase_url", SUPABASE_URL)
    monkeypatch.setattr(identity, "get_user_by_id", lookup)
    monkeypatch.setattr(
        jwt.PyJWKClient,
        "fetch_data",
        lambda client: jwks_response,
    )
    token = make_token(private_key)

    response = identity_api.client.get(
        "/api/users/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 503
    lookup.assert_not_called()


def test_get_current_user_returns_503_for_malformed_jwks_json(
    monkeypatch,
    signing_keypair,
    identity_api,
):
    private_key, _ = signing_keypair
    lookup = Mock()
    monkeypatch.setattr(settings, "environment", "production")
    monkeypatch.setattr(settings, "supabase_url", SUPABASE_URL)
    monkeypatch.setattr(identity, "get_user_by_id", lookup)
    monkeypatch.setattr(
        jwt.PyJWKClient,
        "fetch_data",
        Mock(side_effect=json.JSONDecodeError("invalid JSON", "{", 0)),
    )
    token = make_token(private_key)

    response = identity_api.client.get(
        "/api/users/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 503
    lookup.assert_not_called()


def test_get_current_user_rejects_unknown_signing_key(
    monkeypatch,
    signing_keypair,
    identity_api,
):
    private_key, public_key = signing_keypair
    known_jwk = jwt.algorithms.ECAlgorithm.to_jwk(public_key, as_dict=True)
    known_jwk.update({"kid": "known-key", "alg": "ES256", "use": "sig"})
    monkeypatch.setattr(settings, "environment", "production")
    monkeypatch.setattr(settings, "supabase_url", SUPABASE_URL)
    monkeypatch.setattr(
        jwt.PyJWKClient,
        "fetch_data",
        lambda client: {"keys": [known_jwk]},
    )
    token = make_token(private_key, kid="unknown-key")

    response = identity_api.client.get(
        "/api/users/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 401


def test_repeated_unknown_kid_does_not_repeat_jwks_refresh(
    monkeypatch,
    signing_keypair,
):
    supabase_auth = load_supabase_auth()
    private_key, public_key = signing_keypair
    known_jwk = jwt.algorithms.ECAlgorithm.to_jwk(public_key, as_dict=True)
    known_jwk.update({"kid": "known-key", "alg": "ES256", "use": "sig"})
    monkeypatch.setattr(settings, "supabase_url", SUPABASE_URL)
    monkeypatch.setattr(settings, "supabase_jwt_audience", SUPABASE_AUDIENCE)
    jwks_fetches = 0

    def fetch_data(client):
        nonlocal jwks_fetches
        jwks_fetches += 1
        client._last_successful_fetch = time.monotonic()
        return {"keys": [known_jwk]}

    monkeypatch.setattr(jwt.PyJWKClient, "fetch_data", fetch_data)
    token = make_token(private_key, kid="unknown-key")

    for _ in range(2):
        with pytest.raises(supabase_auth.InvalidSupabaseToken):
            supabase_auth.verify_supabase_access_token(token)

    assert jwks_fetches == 1


def test_pyjwt_requirement_excludes_versions_without_unknown_kid_cooldown():
    server_dir = Path(__file__).resolve().parents[2]

    def requirement_lines(path):
        for line in path.read_text(encoding="utf-8").splitlines():
            stripped = line.strip()
            if not stripped or stripped.startswith("#"):
                continue
            if stripped.startswith("-r "):
                yield from requirement_lines(server_dir / stripped[3:].strip())
            else:
                yield stripped

    pyjwt_requirement = next(
        Requirement(line)
        for line in requirement_lines(server_dir / "requirements.txt")
        if Requirement(line).name.lower() == "pyjwt"
    )

    assert not pyjwt_requirement.specifier.contains("2.13.0")
    assert pyjwt_requirement.specifier.contains("2.14.0")


def test_get_current_user_returns_503_when_supabase_url_is_missing(
    monkeypatch,
    identity_api,
    signing_keypair,
):
    supabase_auth = load_supabase_auth()
    private_key, _ = signing_keypair
    token = make_token(private_key)
    lookup = Mock()
    get_signing_key = Mock()
    monkeypatch.setattr(settings, "environment", "production")
    monkeypatch.setattr(settings, "supabase_url", "", raising=False)
    monkeypatch.setattr(identity, "get_user_by_id", lookup)
    monkeypatch.setattr(supabase_auth, "get_signing_key", get_signing_key)

    response = identity_api.client.get(
        "/api/users/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 503
    get_signing_key.assert_not_called()
    lookup.assert_not_called()
