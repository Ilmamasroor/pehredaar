"""FastAPI entrypoint for the Pehredaar Vision service."""

from fastapi import Depends, FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.auth import (
    ServiceAuthConfigError,
    ServiceAuthError,
    auth_config_error_response,
    auth_error_response,
    verify_service_token,
)
from app.classifier import classify_frame
from app.config import get_settings
from app.constants import ErrorCode
from app.providers import ClassifierConfigError, ProviderCallError, ProviderTimeoutError
from app.schemas import ClassifyRequest, ClassifyResponse, ErrorDetail, ErrorResponse, HealthResponse

app = FastAPI(title="Pehredaar vision service")


def _error_response(http_status: int, code: ErrorCode, message: str) -> JSONResponse:
    body = ErrorResponse(error=ErrorDetail(code=code.value, message=message))
    return JSONResponse(status_code=http_status, content=body.model_dump())


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_request: Request, exc: RequestValidationError) -> JSONResponse:
    messages = [err.get("msg", "Invalid request") for err in exc.errors()]
    return _error_response(
        status.HTTP_400_BAD_REQUEST,
        ErrorCode.VALIDATION_ERROR,
        "; ".join(messages) or "Invalid request payload",
    )


@app.exception_handler(ServiceAuthConfigError)
async def auth_config_exception_handler(_request: Request, exc: ServiceAuthConfigError) -> JSONResponse:
    return auth_config_error_response(exc)


@app.exception_handler(ServiceAuthError)
async def auth_exception_handler(_request: Request, exc: ServiceAuthError) -> JSONResponse:
    return auth_error_response(exc)


@app.exception_handler(ProviderTimeoutError)
async def provider_timeout_exception_handler(_request: Request, exc: ProviderTimeoutError) -> JSONResponse:
    return _error_response(status.HTTP_504_GATEWAY_TIMEOUT, ErrorCode.VISION_TIMEOUT, str(exc))


@app.exception_handler(ClassifierConfigError)
async def classifier_config_exception_handler(_request: Request, exc: ClassifierConfigError) -> JSONResponse:
    return _error_response(status.HTTP_500_INTERNAL_SERVER_ERROR, ErrorCode.INTERNAL, str(exc))


@app.exception_handler(ProviderCallError)
async def provider_call_exception_handler(_request: Request, exc: ProviderCallError) -> JSONResponse:
    return _error_response(status.HTTP_500_INTERNAL_SERVER_ERROR, ErrorCode.INTERNAL, str(exc))


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, _exc: Exception) -> JSONResponse:
    return _error_response(
        status.HTTP_500_INTERNAL_SERVER_ERROR,
        ErrorCode.INTERNAL,
        "Internal server error",
    )


@app.get("/v1/health", response_model=HealthResponse)
def health() -> HealthResponse:
    settings = get_settings()
    return HealthResponse(ok=True, model=settings.model_name)


@app.post(
    "/v1/classify",
    response_model=ClassifyResponse,
    response_model_exclude_none=True,
    dependencies=[Depends(verify_service_token)],
)
async def classify(payload: ClassifyRequest) -> ClassifyResponse:
    return await classify_frame(payload)
