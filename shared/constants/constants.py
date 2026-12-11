"""Pehredaar shared constants. Source of truth: docs/API_CONTRACT.md. Do not edit without Ilma's approval."""

from enum import Enum

class Mode(str, Enum):
    MILK = "MILK"
    PRESSURE_COOKER = "PRESSURE_COOKER"
    ONION = "ONION"
    MASALA = "MASALA"
    SIMMER = "SIMMER"

class SessionState(str, Enum):
    WATCHING = "WATCHING"
    ALERTED = "ALERTED"
    ACTING = "ACTING"
    FAILED = "FAILED"
    DONE = "DONE"
    STOPPED = "STOPPED"

class CommandAction(str, Enum):
    OFF = "OFF"
    LOW = "LOW"
    SET = "SET"

class EventType(str, Enum):
    STAGE = "STAGE"
    ALERT = "ALERT"
    COMMAND = "COMMAND"
    ACK = "ACK"
    WHISTLE = "WHISTLE"
    TELEMETRY_SPIKE = "TELEMETRY_SPIKE"
    FEEDBACK = "FEEDBACK"
    STATE = "STATE"

class Verdict(str, Enum):
    CONFIRM = "CONFIRM"
    NOT_YET = "NOT_YET"
    WRONG = "WRONG"

class EndReason(str, Enum):
    AUTO_OFF = "AUTO_OFF"
    COOK_CONFIRMED = "COOK_CONFIRMED"
    COOK_STOPPED = "COOK_STOPPED"
    DEVICE_FAILED = "DEVICE_FAILED"

class ErrorCode(str, Enum):
    VALIDATION_ERROR = "VALIDATION_ERROR"
    NOT_FOUND = "NOT_FOUND"
    VISION_TIMEOUT = "VISION_TIMEOUT"
    DEVICE_OFFLINE = "DEVICE_OFFLINE"
    INTERNAL = "INTERNAL"

class AlertLevel(str, Enum):
    RED = "RED"
    AMBER = "AMBER"

STAGES = {
    "MILK": ["CALM", "STEAMING", "RISING", "NEAR_RIM"],
    "ONION": ["RAW", "TRANSLUCENT", "GOLDEN", "BROWN", "BURNT"],
    "MASALA": ["RAW", "COOKING", "OIL_SEPARATING"],
    "ANY": ["SMOKE", "NO_PAN", "UNKNOWN"],
}

MQTT_PREFIX = "pehredaar"


def topic(stove_id: str, name: str) -> str:
    return f"{MQTT_PREFIX}/{stove_id}/{name}"


DEFAULT_ANGLES = {"off": 0, "low": 45, "start": 90}
