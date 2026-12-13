"""Classification pipeline, prompt loading, and strict output validation."""

from functools import lru_cache
import json
import math
from pathlib import Path

from app.config import Settings, get_settings
from app.constants import allowed_stages_for_mode
from app.providers import InvalidModelOutputError, VisionProvider, build_provider
from app.schemas import ClassifyRequest, ClassifyResponse

PROMPTS_DIR = Path(__file__).resolve().parent / "prompts"


@lru_cache(maxsize=8)
def load_prompt(name: str) -> str:
    """Load a prompt template from app/prompts/<name>.txt."""
    path = PROMPTS_DIR / f"{name}.txt"
    return path.read_text(encoding="utf-8").strip()


def build_user_prompt(mode: str, history: list[str]) -> str:
    """Assemble mode-specific guidance and oldest-first stage history."""
    mode_prompt = load_prompt(mode.lower())
    history_text = ", ".join(history) if history else "none"
    return (
        f"{mode_prompt}\n\n"
        f"Recent stage history (oldest first): [{history_text}]\n"
        "Respond with JSON only."
    )


def _strip_markdown_fence(raw_text: str) -> str:
    text = raw_text.strip()
    if text.startswith("```") and text.endswith("```"):
        lines = text.splitlines()
        if len(lines) >= 3:
            return "\n".join(lines[1:-1]).strip()
    return text


def unknown_fallback() -> ClassifyResponse:
    """Return the contract-compliant UNKNOWN response with confidence 0."""
    return ClassifyResponse(stage="UNKNOWN", confidence=0, notes=None)


def parse_model_output(raw_text: str, mode: str) -> ClassifyResponse:
    """Parse and validate raw model JSON; fallback to UNKNOWN with confidence 0."""
    cleaned = _strip_markdown_fence(raw_text)
    try:
        parsed = json.loads(cleaned)
    except ValueError:
        return unknown_fallback()

    if not isinstance(parsed, dict):
        return unknown_fallback()

    stage = parsed.get("stage")
    if not isinstance(stage, str) or stage not in allowed_stages_for_mode(mode):
        return unknown_fallback()

    confidence = parsed.get("confidence")
    if isinstance(confidence, bool) or not isinstance(confidence, (int, float)):
        return unknown_fallback()
    try:
        confidence_val = float(confidence)
    except (ValueError, OverflowError):
        return unknown_fallback()
    if not math.isfinite(confidence_val) or not (0.0 <= confidence_val <= 1.0):
        return unknown_fallback()

    notes = parsed.get("notes", "")
    if not isinstance(notes, str):
        notes = str(notes) if notes is not None else ""

    return ClassifyResponse(stage=stage, confidence=confidence_val, notes=notes)


async def classify_frame(
    request: ClassifyRequest,
    *,
    provider: VisionProvider | None = None,
    settings: Settings | None = None,
) -> ClassifyResponse:
    """Classify a single cooking frame using the configured VisionProvider."""
    active_provider = provider or build_provider(settings or get_settings())
    system_prompt = load_prompt("system")
    user_prompt = build_user_prompt(request.mode, request.history)
    try:
        raw_output = await active_provider.generate(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            image_base64=request.imageBase64,
        )
    except InvalidModelOutputError:
        return unknown_fallback()
    return parse_model_output(raw_output, request.mode)
