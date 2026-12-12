"""Isolated Bearer token authentication dependency for Vision endpoints."""

import hmac

from fastapi import Header, status
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.constants import ErrorCode
from app.schemas import ErrorDetail, ErrorResponse

AUTH_ERROR_MESSAGE = "Missing or invalid service token"


class ServiceAuthConfigError(Exception):
    """Raised when SERVICE_TOKEN is missing from server configuration."""


class ServiceAuthError(Exception):
    """Raised when Bearer authentication header is missing or invalid."""

    def __init__(self, message: str = AUTH_ERROR_MESSAGE) -> None:
        super().__init__(message)
        self.message = message


def verify_service_token(authorization: str | None = Header(default=None)) -> None:
    """Validate Authorization: Bearer <SERVICE_TOKEN> without silent bypass."""
    settings = get_settings()
    if not settings.service_token:
        raise ServiceAuthConfigError("SERVICE_TOKEN is not configured")

    if not authorization:
        raise ServiceAuthError()

    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise ServiceAuthError()

    if not hmac.compare_digest(token.strip(), settings.service_token):
        raise ServiceAuthError()


def auth_config_error_response(exc: ServiceAuthConfigError) -> JSONResponse:
    """Return contract INTERNAL (500) when SERVICE_TOKEN is unconfigured."""
    body = ErrorResponse(
        error=ErrorDetail(code=ErrorCode.INTERNAL.value, message=str(exc))
    )
    return JSONResponse(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, content=body.model_dump())


def auth_error_response(exc: ServiceAuthError) -> JSONResponse:
    """Return HTTP 401 with contract-aligned UNAUTHORIZED error payload."""
    body = ErrorResponse(
        error=ErrorDetail(code=ErrorCode.UNAUTHORIZED.value, message=exc.message)
    )
    return JSONResponse(
        status_code=status.HTTP_401_UNAUTHORIZED,
        headers={"WWW-Authenticate": "Bearer"},
        content=body.model_dump(),
    )
