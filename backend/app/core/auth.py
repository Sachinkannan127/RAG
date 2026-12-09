from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import uuid4
from clerk_backend_api import authenticate_request
from clerk_backend_api.security.types import AuthenticateRequestOptions
from fastapi import APIRouter, Depends, HTTPException, Request, status
import jwt
from pydantic import BaseModel, Field
from pymongo import ASCENDING
from pymongo.collection import Collection
from app.core.config import settings
from app.core.database import create_mongo_client

JWT_ALGORITHM = "HS256"

router = APIRouter(prefix="/auth", tags=["Auth (Clerk & JWT)"])

_active_refresh_jtis: dict[str, dict[str, Any]] = {}
_revoked_refresh_jtis: set[str] = set()
_token_collection: Collection | None = None


def _get_token_collection() -> Collection | None:
    global _token_collection
    if not settings.MONGODB_URI:
        return None
    try:
        if _token_collection is None:
            client = create_mongo_client()
            col = client[settings.MONGODB_DB]["refresh_tokens"]
            col.create_index([("jti", ASCENDING)], unique=True)
            _token_collection = col
        return _token_collection
    except Exception:
        return None


def _store_refresh_jti(jti: str, user_id: str, expires_at: datetime) -> None:
    record = {
        "jti": jti,
        "user_id": user_id,
        "revoked": False,
        "expires_at": expires_at.isoformat(),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    _active_refresh_jtis[jti] = record
    col = _get_token_collection()
    if col is not None:
        try:
            col.update_one({"jti": jti}, {"$set": record}, upsert=True)
        except Exception:
            pass


def _is_refresh_jti_active(jti: str) -> bool:
    if not jti or jti in _revoked_refresh_jtis:
        return False
    col = _get_token_collection()
    if col is not None:
        try:
            doc = col.find_one({"jti": jti})
            if doc is not None:
                return not bool(doc.get("revoked", False))
        except Exception:
            pass
    rec = _active_refresh_jtis.get(jti)
    return bool(rec and not rec.get("revoked", False))


def _revoke_refresh_jti(jti: str) -> None:
    if not jti:
        return
    _revoked_refresh_jtis.add(jti)
    if jti in _active_refresh_jtis:
        _active_refresh_jtis[jti]["revoked"] = True
    col = _get_token_collection()
    if col is not None:
        try:
            col.update_one(
                {"jti": jti},
                {"$set": {"revoked": True, "revoked_at": datetime.now(timezone.utc).isoformat()}},
            )
        except Exception:
            pass


def create_access_token(
    *,
    user_id: str,
    email: str | None = None,
    name: str | None = None,
    session_id: str | None = None,
    expires_delta: timedelta | None = None,
) -> str:
    """Create a short-lived signed HS256 access token bound to user_id."""
    now = datetime.now(timezone.utc)
    exp = now + (expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES))
    payload = {
        "sub": user_id,
        "token_type": "access",
        "jti": str(uuid4()),
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    if email:
        payload["email"] = email
    if name:
        payload["name"] = name
    if session_id:
        payload["sid"] = session_id
    return jwt.encode(payload, settings.AUTH_JWT_SECRET, algorithm=JWT_ALGORITHM)


def create_refresh_token(
    *,
    user_id: str,
    email: str | None = None,
    name: str | None = None,
    session_id: str | None = None,
    expires_delta: timedelta | None = None,
) -> str:
    """Create and persist a rotatable long-lived HS256 refresh token."""
    now = datetime.now(timezone.utc)
    exp = now + (expires_delta or timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS))
    jti = str(uuid4())
    payload = {
        "sub": user_id,
        "token_type": "refresh",
        "jti": jti,
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    if email:
        payload["email"] = email
    if name:
        payload["name"] = name
    if session_id:
        payload["sid"] = session_id

    token = jwt.encode(payload, settings.AUTH_JWT_SECRET, algorithm=JWT_ALGORITHM)
    _store_refresh_jti(jti, user_id, exp)
    return token


def issue_token_pair(
    *,
    user_id: str,
    email: str | None = None,
    name: str | None = None,
    session_id: str | None = None,
) -> dict[str, Any]:
    """Mint both an access_token and refresh_token for an authenticated user."""
    access_ttl = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    refresh_ttl = timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    access_token = create_access_token(
        user_id=user_id,
        email=email,
        name=name,
        session_id=session_id,
        expires_delta=access_ttl,
    )
    refresh_token = create_refresh_token(
        user_id=user_id,
        email=email,
        name=name,
        session_id=session_id,
        expires_delta=refresh_ttl,
    )
    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "expires_in": int(access_ttl.total_seconds()),
        "refresh_expires_in": int(refresh_ttl.total_seconds()),
        "user": {
            "user_id": user_id,
            "email": email,
            "name": name,
            "session_id": session_id,
        },
    }


def decode_app_token(token: str, expected_type: str = "access") -> dict[str, Any]:
    """Decode and validate an app-issued HS256 JWT of expected token_type."""
    try:
        payload = jwt.decode(token, settings.AUTH_JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token has expired.") from exc
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=f"Invalid token: {exc}") from exc

    if payload.get("token_type") != expected_type:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid token_type '{payload.get('token_type')}'; expected '{expected_type}'.",
        )
    if not payload.get("sub"):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token missing subject.")
    return payload


def _verify_clerk_request(request: Request) -> dict[str, Any] | None:
    if not settings.CLERK_SECRET_KEY:
        return None
    options = AuthenticateRequestOptions(
        secret_key=settings.CLERK_SECRET_KEY,
        authorized_parties=settings.CLERK_AUTHORIZED_PARTIES or None,
    )
    state = authenticate_request(request, options)
    if not state.is_signed_in or not state.payload:
        return None
    payload = dict(state.payload)
    return {
        "user_id": payload.get("sub"),
        "session_id": payload.get("sid"),
        "email": payload.get("email"),
        "name": payload.get("name"),
        "auth_source": "clerk",
        "claims": payload,
    }


def _extract_bearer_token(request: Request) -> str | None:
    auth_header = request.headers.get("Authorization") or ""
    if auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
        return token or None
    return None


def get_optional_clerk_user(request: Request) -> dict[str, Any] | None:
    """Return verified user claims from an app access_token OR Clerk session token, else None."""
    bearer = _extract_bearer_token(request)
    if bearer:
        try:
            payload = decode_app_token(bearer, expected_type="access")
            return {
                "user_id": payload.get("sub"),
                "session_id": payload.get("sid"),
                "email": payload.get("email"),
                "name": payload.get("name"),
                "auth_source": "access_token",
                "claims": payload,
            }
        except HTTPException:
            pass

    has_cookie = "__session" in (request.cookies or {})
    if not bearer and not has_cookie:
        return None
    try:
        return _verify_clerk_request(request)
    except Exception:
        return None


def resolve_request_user_id(request: Request, requested_user_id: str | None = None) -> str:
    """Resolve the authoritative user_id for data/memory/chat scoping.

    Verified JWT identity (access_token or Clerk session) always overrides client-supplied IDs
    to prevent cross-user access; unauthenticated sessions use their dynamic X-User-Id.
    """
    user = get_optional_clerk_user(request)
    if user and user.get("user_id"):
        return str(user["user_id"])
    header_id = (request.headers.get("X-User-Id") or "").strip()
    candidate = (requested_user_id or header_id or "default").strip()
    return candidate or "default"


def require_clerk_user(request: Request) -> dict[str, Any]:
    """Validate Clerk session credentials specifically (used by /auth/token exchange)."""
    if not settings.CLERK_SECRET_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Clerk secret key is not configured on the backend.",
        )
    options = AuthenticateRequestOptions(
        secret_key=settings.CLERK_SECRET_KEY,
        authorized_parties=settings.CLERK_AUTHORIZED_PARTIES or None,
    )
    state = authenticate_request(request, options)
    if not state.is_signed_in or not state.payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Authentication failed: {state.reason}",
        )
    payload = dict(state.payload)
    return {
        "user_id": payload.get("sub"),
        "session_id": payload.get("sid"),
        "email": payload.get("email"),
        "name": payload.get("name"),
        "auth_source": "clerk",
        "claims": payload,
    }


def require_current_user(request: Request) -> dict[str, Any]:
    """Validate either an app-issued Bearer access_token OR a Clerk session JWT."""
    bearer = _extract_bearer_token(request)
    if bearer:
        try:
            payload = decode_app_token(bearer, expected_type="access")
            return {
                "user_id": payload.get("sub"),
                "session_id": payload.get("sid"),
                "email": payload.get("email"),
                "name": payload.get("name"),
                "auth_source": "access_token",
                "claims": payload,
            }
        except HTTPException as access_exc:
            # Allow Clerk RS256 session JWT fallback if configured
            if not settings.CLERK_SECRET_KEY:
                raise access_exc
    return require_clerk_user(request)


class RefreshTokenRequest(BaseModel):
    refresh_token: str = Field(..., min_length=1)


@router.get("/status")
async def clerk_auth_status():
    """Report Clerk auth + JWT access/refresh token configuration without exposing secrets."""
    return {
        "enabled": bool(settings.CLERK_PUBLISHABLE_KEY and settings.CLERK_SECRET_KEY),
        "publishable_key_configured": bool(settings.CLERK_PUBLISHABLE_KEY),
        "secret_key_configured": bool(settings.CLERK_SECRET_KEY),
        "authorized_parties": settings.CLERK_AUTHORIZED_PARTIES,
        "access_token_expire_minutes": settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        "refresh_token_expire_days": settings.REFRESH_TOKEN_EXPIRE_DAYS,
    }


@router.post("/token")
async def exchange_clerk_for_tokens(user: dict[str, Any] = Depends(require_clerk_user)):
    """Exchange a valid Clerk session token for an app access_token + refresh_token pair."""
    return issue_token_pair(
        user_id=user["user_id"],
        email=user.get("email"),
        name=user.get("name"),
        session_id=user.get("session_id"),
    )


@router.post("/refresh")
async def refresh_access_token(payload: RefreshTokenRequest):
    """Validate and rotate a refresh_token, returning a new access_token + refresh_token pair."""
    claims = decode_app_token(payload.refresh_token, expected_type="refresh")
    jti = str(claims.get("jti") or "")
    if not _is_refresh_jti_active(jti):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token has been revoked or already rotated.",
        )
    _revoke_refresh_jti(jti)
    return issue_token_pair(
        user_id=claims["sub"],
        email=claims.get("email"),
        name=claims.get("name"),
        session_id=claims.get("sid"),
    )


@router.post("/revoke")
@router.post("/logout")
async def revoke_refresh_token(payload: RefreshTokenRequest):
    """Revoke a refresh token so it can no longer mint new access tokens."""
    claims = decode_app_token(payload.refresh_token, expected_type="refresh")
    _revoke_refresh_jti(str(claims.get("jti") or ""))
    return {"status": "revoked", "user_id": claims["sub"]}


@router.get("/me")
async def get_authenticated_user(user: dict[str, Any] = Depends(require_current_user)):
    """Verify the incoming access_token (or Clerk JWT) and return authenticated user claims."""
    return user
