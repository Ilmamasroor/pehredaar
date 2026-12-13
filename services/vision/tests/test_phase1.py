"""Phase 1 tests: constants alignment, config, schemas, prompts, and auth helper."""

import base64
from pathlib import Path
import sys

import pytest
from pydantic import ValidationError

VISION_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = VISION_DIR.parent.parent
if str(VISION_DIR) not in sys.path:
    sys.path.insert(0, str(VISION_DIR))
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from app.auth import AUTH_ERROR_MESSAGE, ServiceAuthConfigError, ServiceAuthError, verify_service_token
from app.config import DEFAULT_TIMEOUT_SECONDS, get_settings, resolve_provider
from app.constants import ErrorCode, Mode, STAGES, allowed_stages_for_mode
from app.schemas import ClassifyRequest, ClassifyResponse
from shared.constants import constants as shared_constants

SAMPLE_IMAGE_B64 = base64.b64encode(b"\xff\xd8\xff\xe0test-jpeg").decode("ascii")


def test_constants_match_shared_source_of_truth() -> None:
    assert [m.value for m in Mode] == [m.value for m in shared_constants.Mode]
    shared_errors = {e.value for e in shared_constants.ErrorCode}
    vision_errors = {e.value for e in ErrorCode}
    assert shared_errors.issubset(vision_errors)
    assert vision_errors - shared_errors == {"UNAUTHORIZED"}
    assert STAGES == shared_constants.STAGES


def test_allowed_stages_include_common_stages() -> None:
    assert allowed_stages_for_mode("MILK") == {
        "CALM",
        "STEAMING",
        "RISING",
        "NEAR_RIM",
        "SMOKE",
        "NO_PAN",
        "UNKNOWN",
    }
    assert allowed_stages_for_mode("ONION") == {
        "RAW",
        "TRANSLUCENT",
        "GOLDEN",
        "BROWN",
        "BURNT",
        "SMOKE",
        "NO_PAN",
        "UNKNOWN",
    }
    assert allowed_stages_for_mode("MASALA") == {
        "RAW",
        "COOKING",
        "OIL_SEPARATING",
        "SMOKE",
        "NO_PAN",
        "UNKNOWN",
    }


def test_classify_request_accepts_supported_modes_and_0_to_3_history() -> None:
    for history in ([], ["CALM"], ["CALM", "STEAMING"], ["CALM", "STEAMING", "RISING"]):
        req = ClassifyRequest(mode="MILK", imageBase64=SAMPLE_IMAGE_B64, history=history)
        assert req.history == history

    req_onion = ClassifyRequest(mode="ONION", imageBase64=SAMPLE_IMAGE_B64, history=["RAW", "GOLDEN"])
    assert req_onion.mode == "ONION"

    req_masala = ClassifyRequest(mode="MASALA", imageBase64=SAMPLE_IMAGE_B64, history=["COOKING"])
    assert req_masala.mode == "MASALA"


@pytest.mark.parametrize("bad_mode", ["PRESSURE_COOKER", "SIMMER", "INVALID"])
def test_classify_request_rejects_unsupported_modes(bad_mode: str) -> None:
    with pytest.raises(ValidationError):
        ClassifyRequest(mode=bad_mode, imageBase64=SAMPLE_IMAGE_B64, history=[])


def test_classify_request_rejects_more_than_3_history_items() -> None:
    with pytest.raises(ValidationError):
        ClassifyRequest(
            mode="MILK",
            imageBase64=SAMPLE_IMAGE_B64,
            history=["CALM", "STEAMING", "RISING", "NEAR_RIM"],
        )


def test_classify_request_rejects_cross_mode_history_stage() -> None:
    with pytest.raises(ValidationError):
        ClassifyRequest(mode="MILK", imageBase64=SAMPLE_IMAGE_B64, history=["GOLDEN"])


def test_classify_request_rejects_data_prefix_and_invalid_base64() -> None:
    with pytest.raises(ValidationError):
        ClassifyRequest(
            mode="MILK",
            imageBase64=f"data:image/jpeg;base64,{SAMPLE_IMAGE_B64}",
            history=[],
        )

    with pytest.raises(ValidationError):
        ClassifyRequest(mode="MILK", imageBase64="not-valid-base64!!!", history=[])

    png_b64 = base64.b64encode(b"\x89PNG\r\n\x1a\nfake-png").decode("ascii")
    with pytest.raises(ValidationError, match="valid JPEG bytes"):
        ClassifyRequest(mode="MILK", imageBase64=png_b64, history=[])


def test_classify_response_truncates_notes_to_10_words() -> None:
    resp = ClassifyResponse(
        stage="RISING",
        confidence=0.82,
        notes="one two three four five six seven eight nine ten eleven twelve",
    )
    assert resp.notes == "one two three four five six seven eight nine ten"


def test_prompts_exist_and_contain_required_stages() -> None:
    prompts_dir = VISION_DIR / "app" / "prompts"
    system_prompt = (prompts_dir / "system.txt").read_text(encoding="utf-8")
    assert "NO_PAN" in system_prompt
    assert "SMOKE" in system_prompt
    assert "UNKNOWN" in system_prompt

    milk_prompt = (prompts_dir / "milk.txt").read_text(encoding="utf-8")
    for stage in STAGES["MILK"]:
        assert stage in milk_prompt

    onion_prompt = (prompts_dir / "onion.txt").read_text(encoding="utf-8")
    for stage in STAGES["ONION"]:
        assert stage in onion_prompt

    masala_prompt = (prompts_dir / "masala.txt").read_text(encoding="utf-8")
    for stage in STAGES["MASALA"]:
        assert stage in masala_prompt


def test_verify_service_token_fails_closed_and_validates_bearer(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SERVICE_TOKEN", raising=False)
    with pytest.raises(ServiceAuthConfigError):
        verify_service_token("Bearer anything")

    monkeypatch.setenv("SERVICE_TOKEN", "secret-token")
    with pytest.raises(ServiceAuthError) as exc_info:
        verify_service_token(None)
    assert exc_info.value.message == AUTH_ERROR_MESSAGE
    with pytest.raises(ServiceAuthError):
        verify_service_token("Basic secret-token")
    with pytest.raises(ServiceAuthError):
        verify_service_token("Bearer wrong-token")

    verify_service_token("Bearer secret-token")


def test_resolve_provider_and_default_timeout(monkeypatch: pytest.MonkeyPatch) -> None:
    assert resolve_provider("gemini") == "gemini"
    assert resolve_provider(" GROQ ") == "groq"
    with pytest.raises(ValueError, match="MODEL_PROVIDER"):
        resolve_provider(None)
    with pytest.raises(ValueError, match="MODEL_PROVIDER"):
        resolve_provider("")
    with pytest.raises(ValueError, match="Unsupported MODEL_PROVIDER"):
        resolve_provider("openai")

    monkeypatch.delenv("VISION_TIMEOUT_SECONDS", raising=False)
    assert DEFAULT_TIMEOUT_SECONDS == pytest.approx(6.5)
    assert get_settings().timeout_seconds == pytest.approx(6.5)


def test_get_settings_provider_specific_fallbacks_and_precedence(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for key in (
        "MODEL_API_KEY",
        "MODEL_NAME",
        "MODEL_PROVIDER",
        "GEMINI_API_KEY",
        "GEMINI_MODEL",
        "GROQ_API_KEY",
        "GROQ_MODEL",
    ):
        monkeypatch.delenv(key, raising=False)

    # Gemini fallback when MODEL_API_KEY / MODEL_NAME are unset
    monkeypatch.setenv("MODEL_PROVIDER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "gem-fallback-key")
    monkeypatch.setenv("GEMINI_MODEL", "gemini-fallback-model")
    monkeypatch.setenv("GROQ_API_KEY", "groq-fallback-key")
    monkeypatch.setenv("GROQ_MODEL", "groq-fallback-model")
    gem_settings = get_settings()
    assert gem_settings.model_api_key == "gem-fallback-key"
    assert gem_settings.model_name == "gemini-fallback-model"

    # Groq fallback when MODEL_PROVIDER=groq
    monkeypatch.setenv("MODEL_PROVIDER", "groq")
    groq_settings = get_settings()
    assert groq_settings.model_api_key == "groq-fallback-key"
    assert groq_settings.model_name == "groq-fallback-model"

    # Explicit MODEL_API_KEY / MODEL_NAME take precedence over fallbacks
    monkeypatch.setenv("MODEL_API_KEY", "explicit-key")
    monkeypatch.setenv("MODEL_NAME", "explicit-model")
    explicit_settings = get_settings()
    assert explicit_settings.model_api_key == "explicit-key"
    assert explicit_settings.model_name == "explicit-model"
