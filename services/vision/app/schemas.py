"""Pydantic schemas and validation helpers for the Vision service."""

import base64
import binascii
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.config import MAX_NOTES_WORDS
from app.constants import Mode, VISION_MODES, allowed_stages_for_mode


def truncate_notes(notes: str, max_words: int = MAX_NOTES_WORDS) -> str:
    """Collapse whitespace and enforce the maximum word count on notes."""
    words = notes.strip().split()
    if len(words) <= max_words:
        return " ".join(words)
    return " ".join(words[:max_words])


class ClassifyRequest(BaseModel):
    """Request payload for POST /v1/classify."""

    model_config = ConfigDict(extra="forbid")

    mode: Literal["MILK", "ONION", "MASALA"]
    imageBase64: str = Field(..., min_length=1)
    history: list[str] = Field(default_factory=list, max_length=3)

    @field_validator("mode", mode="before")
    @classmethod
    def validate_mode(cls, value: object) -> str:
        if not isinstance(value, str):
            raise ValueError("mode must be a string")
        if value in {Mode.PRESSURE_COOKER.value, Mode.SIMMER.value}:
            raise ValueError(
                f"Mode '{value}' does not send camera frames; only MILK, ONION, and MASALA are supported"
            )
        if value not in VISION_MODES:
            raise ValueError(f"Unsupported mode '{value}'; expected one of MILK, ONION, MASALA")
        return value

    @field_validator("imageBase64")
    @classmethod
    def validate_image_base64(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("imageBase64 must not be empty")
        if stripped.lower().startswith("data:"):
            raise ValueError("imageBase64 must not include a 'data:' URI prefix")
        try:
            decoded = base64.b64decode(stripped, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise ValueError("imageBase64 must be valid base64-encoded bytes") from exc
        if not decoded:
            raise ValueError("imageBase64 decoded to empty bytes")
        if not decoded.startswith(b"\xff\xd8\xff"):
            raise ValueError("imageBase64 must contain valid JPEG bytes")
        return stripped

    @model_validator(mode="after")
    def validate_history_stages(self) -> "ClassifyRequest":
        permitted = allowed_stages_for_mode(self.mode)
        for item in self.history:
            if item not in permitted:
                raise ValueError(
                    f"Invalid history stage '{item}' for mode '{self.mode}'"
                )
        return self


class ClassifyResponse(BaseModel):
    """Response payload for POST /v1/classify."""

    stage: str
    confidence: int | float = Field(..., ge=0.0, le=1.0)
    notes: str | None = None

    @field_validator("confidence", mode="before")
    @classmethod
    def reject_bool_confidence(cls, value: object) -> object:
        if isinstance(value, bool):
            raise ValueError("confidence must be numeric")
        return value

    @field_validator("notes", mode="before")
    @classmethod
    def normalize_notes(cls, value: object) -> str | None:
        if value is None:
            return None
        if not isinstance(value, str):
            value = str(value)
        return truncate_notes(value)


class HealthResponse(BaseModel):
    """Response payload for GET /v1/health."""

    ok: bool
    model: str | None = None


class ErrorDetail(BaseModel):
    """Contract-compliant error detail object."""

    code: str
    message: str


class ErrorResponse(BaseModel):
    """Contract-compliant error wrapper: {error: {code, message}}."""

    error: ErrorDetail
