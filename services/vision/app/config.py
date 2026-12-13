"""Runtime configuration loaded from environment variables."""

from dataclasses import dataclass
import os
from pathlib import Path

from dotenv import load_dotenv

SERVICE_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = SERVICE_DIR.parent.parent
load_dotenv(SERVICE_DIR / ".env", override=False)
load_dotenv(REPO_ROOT / ".env", override=False)

DEFAULT_TIMEOUT_SECONDS = 6.5
MAX_NOTES_WORDS = 10
SUPPORTED_PROVIDERS = frozenset({"gemini", "groq"})

_PROVIDER_KEY_FALLBACKS = {
    "gemini": "GEMINI_API_KEY",
    "groq": "GROQ_API_KEY",
}
_PROVIDER_MODEL_FALLBACKS = {
    "gemini": "GEMINI_MODEL",
    "groq": "GROQ_MODEL",
}


@dataclass(frozen=True)
class Settings:
    model_api_key: str
    model_name: str | None
    service_token: str
    model_provider: str | None
    timeout_seconds: float


def resolve_provider(explicit_provider: str | None) -> str:
    """Validate explicit MODEL_PROVIDER ('gemini' or 'groq') without model-name inference."""
    if not explicit_provider or not explicit_provider.strip():
        raise ValueError("MODEL_PROVIDER must be set explicitly to 'gemini' or 'groq'")

    normalized = explicit_provider.strip().lower()
    if normalized in SUPPORTED_PROVIDERS:
        return normalized
    raise ValueError(
        f"Unsupported MODEL_PROVIDER '{explicit_provider}'. Expected 'gemini' or 'groq'."
    )


def get_settings() -> Settings:
    """Read current configuration from environment variables."""
    model_provider_raw = os.getenv("MODEL_PROVIDER", "").strip() or None
    provider_key = model_provider_raw.lower() if model_provider_raw else None

    model_api_key = os.getenv("MODEL_API_KEY", "").strip()
    if not model_api_key and provider_key in _PROVIDER_KEY_FALLBACKS:
        model_api_key = os.getenv(_PROVIDER_KEY_FALLBACKS[provider_key], "").strip()

    model_name_raw = os.getenv("MODEL_NAME", "").strip()
    if not model_name_raw and provider_key in _PROVIDER_MODEL_FALLBACKS:
        model_name_raw = os.getenv(_PROVIDER_MODEL_FALLBACKS[provider_key], "").strip()

    timeout_raw = os.getenv("VISION_TIMEOUT_SECONDS", "").strip()
    timeout_seconds = float(timeout_raw) if timeout_raw else DEFAULT_TIMEOUT_SECONDS

    return Settings(
        model_api_key=model_api_key,
        model_name=model_name_raw or None,
        service_token=os.getenv("SERVICE_TOKEN", "").strip(),
        model_provider=model_provider_raw,
        timeout_seconds=timeout_seconds,
    )
