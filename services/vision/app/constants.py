"""Vision-local constants mirrored from shared/constants/constants.py."""

from enum import Enum


class Mode(str, Enum):
    MILK = "MILK"
    PRESSURE_COOKER = "PRESSURE_COOKER"
    ONION = "ONION"
    MASALA = "MASALA"
    SIMMER = "SIMMER"


class ErrorCode(str, Enum):
    VALIDATION_ERROR = "VALIDATION_ERROR"
    UNAUTHORIZED = "UNAUTHORIZED"
    NOT_FOUND = "NOT_FOUND"
    VISION_TIMEOUT = "VISION_TIMEOUT"
    DEVICE_OFFLINE = "DEVICE_OFFLINE"
    INTERNAL = "INTERNAL"


VISION_MODES = frozenset({Mode.MILK.value, Mode.ONION.value, Mode.MASALA.value})

STAGES: dict[str, list[str]] = {
    "MILK": ["CALM", "STEAMING", "RISING", "NEAR_RIM"],
    "ONION": ["RAW", "TRANSLUCENT", "GOLDEN", "BROWN", "BURNT"],
    "MASALA": ["RAW", "COOKING", "OIL_SEPARATING"],
    "ANY": ["SMOKE", "NO_PAN", "UNKNOWN"],
}


def allowed_stages_for_mode(mode: str) -> frozenset[str]:
    """Return all permitted stage names for a supported Vision mode."""
    if mode not in VISION_MODES:
        raise ValueError(f"Unsupported vision mode: {mode}")
    return frozenset(STAGES[mode] + STAGES["ANY"])
