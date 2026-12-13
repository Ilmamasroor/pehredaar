"""Phase 2 tests: provider adapters, JSON fallback, and FastAPI endpoints."""

import base64
import json
from pathlib import Path
import sys

from fastapi.testclient import TestClient
import httpx
import pytest

VISION_DIR = Path(__file__).resolve().parent.parent
if str(VISION_DIR) not in sys.path:
    sys.path.insert(0, str(VISION_DIR))

from app.classifier import classify_frame, parse_model_output
from app.config import Settings
from app.main import app
from app.providers import (
    ClassifierConfigError,
    GeminiVisionProvider,
    GroqVisionProvider,
    ProviderCallError,
    ProviderTimeoutError,
    build_provider,
)
from app.schemas import ClassifyRequest

SAMPLE_IMAGE_B64 = base64.b64encode(b"\xff\xd8\xff\xe0test-jpeg").decode("ascii")
client = TestClient(app)


def test_parse_model_output_valid_and_notes_limit() -> None:
    raw = json.dumps(
        {
            "stage": "NEAR_RIM",
            "confidence": 0.84,
            "notes": "foam rising very close to the top edge of pot now",
        }
    )
    res = parse_model_output(raw, "MILK")
    assert res.stage == "NEAR_RIM"
    assert res.confidence == pytest.approx(0.84)
    assert len(res.notes.split()) == 10


def test_parse_model_output_allows_fenced_json() -> None:
    raw = '```json\n{"stage": "GOLDEN", "confidence": 0.72, "notes": "even golden colour"}\n```'
    res = parse_model_output(raw, "ONION")
    assert res.stage == "GOLDEN"
    assert res.confidence == pytest.approx(0.72)


@pytest.mark.parametrize(
    "raw",
    [
        "not json at all",
        "[]",
        json.dumps({"stage": "GOLDEN", "confidence": 0.8, "notes": "onion stage in milk mode"}),
        json.dumps({"stage": "UNKNOWN_EXTRA", "confidence": 0.5, "notes": "bad"}),
        json.dumps({"stage": "RISING", "confidence": 1.5, "notes": "bad conf"}),
        json.dumps({"stage": "RISING", "confidence": True, "notes": "bool conf"}),
        json.dumps({"stage": "RISING", "confidence": 1e309, "notes": "overflow conf"}),
    ],
)
def test_parse_model_output_fallbacks_to_unknown_zero(raw: str) -> None:
    res = parse_model_output(raw, "MILK")
    assert res.stage == "UNKNOWN"
    assert res.confidence == 0.0


def test_parse_model_output_overflow_confidence_falls_back_to_unknown() -> None:
    huge_int = int("9" * 400)
    raw = json.dumps({"stage": "RISING", "confidence": huge_int, "notes": "overflow conf"})

    # Guard the regression: the value must overflow float() rather than merely be inf.
    with pytest.raises(OverflowError):
        float(huge_int)

    res = parse_model_output(raw, "MILK")

    assert res.stage == "UNKNOWN"
    assert res.confidence == 0.0


@pytest.mark.anyio
async def test_gemini_provider_with_mock_transport() -> None:
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["api_key_header"] = request.headers.get("x-goog-api-key")
        captured["body"] = json.loads(request.content)
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {
                                    "text": json.dumps(
                                        {
                                            "stage": "RISING",
                                            "confidence": 0.79,
                                            "notes": "foam climbing pot",
                                        }
                                    )
                                }
                            ]
                        }
                    }
                ]
            },
        )

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as async_client:
        provider = GeminiVisionProvider(
            api_key="gem-key",
            model_name="models/gemini-test-model",
            timeout_seconds=6.5,
            client=async_client,
        )
        req = ClassifyRequest(mode="MILK", imageBase64=SAMPLE_IMAGE_B64, history=["CALM", "STEAMING"])
        result = await classify_frame(req, provider=provider)

    assert result.stage == "RISING"
    assert result.confidence == pytest.approx(0.79)
    assert captured["api_key_header"] == "gem-key"
    assert captured["url"].endswith("/v1beta/models/gemini-test-model:generateContent")
    assert "/models/models/" not in captured["url"]
    assert captured["body"]["contents"][0]["parts"][1]["inlineData"]["data"] == SAMPLE_IMAGE_B64


@pytest.mark.anyio
async def test_groq_provider_with_mock_transport() -> None:
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["auth"] = request.headers.get("authorization")
        captured["body"] = json.loads(request.content)
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "stage": "OIL_SEPARATING",
                                    "confidence": 0.81,
                                    "notes": "oil ring at edges",
                                }
                            )
                        }
                    }
                ]
            },
        )

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as async_client:
        provider = GroqVisionProvider(
            api_key="groq-key",
            model_name="vision-test-model",
            timeout_seconds=6.5,
            client=async_client,
        )
        req = ClassifyRequest(mode="MASALA", imageBase64=SAMPLE_IMAGE_B64, history=["RAW", "COOKING"])
        result = await classify_frame(req, provider=provider)

    assert result.stage == "OIL_SEPARATING"
    assert result.confidence == pytest.approx(0.81)
    assert captured["auth"] == "Bearer groq-key"
    assert captured["body"]["model"] == "vision-test-model"


@pytest.mark.anyio
async def test_provider_timeout_and_http_error_mapping() -> None:
    def timeout_handler(_request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("timed out")

    async with httpx.AsyncClient(transport=httpx.MockTransport(timeout_handler)) as async_client:
        provider = GeminiVisionProvider(
            api_key="k", model_name="gemini-test", timeout_seconds=1.0, client=async_client
        )
        with pytest.raises(ProviderTimeoutError):
            await provider.generate(system_prompt="s", user_prompt="u", image_base64=SAMPLE_IMAGE_B64)

    def error_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"error": "rate limit"})

    async with httpx.AsyncClient(transport=httpx.MockTransport(error_handler)) as async_client:
        provider = GroqVisionProvider(
            api_key="k", model_name="vision-test", timeout_seconds=1.0, client=async_client
        )
        with pytest.raises(ProviderCallError):
            await provider.generate(system_prompt="s", user_prompt="u", image_base64=SAMPLE_IMAGE_B64)


def test_build_provider_explicit_and_no_inference() -> None:
    gem = build_provider(
        Settings(
            model_api_key="key",
            model_name="gemini-2.5-flash",
            service_token="tok",
            model_provider="gemini",
            timeout_seconds=6.5,
        )
    )
    assert isinstance(gem, GeminiVisionProvider)

    groq = build_provider(
        Settings(
            model_api_key="key",
            model_name="groq-vision-model",
            service_token="tok",
            model_provider="groq",
            timeout_seconds=6.5,
        )
    )
    assert isinstance(groq, GroqVisionProvider)

    # Never infer provider from MODEL_NAME when MODEL_PROVIDER is missing
    with pytest.raises(ClassifierConfigError, match="MODEL_PROVIDER"):
        build_provider(
            Settings(
                model_api_key="key",
                model_name="gemini-2.5-flash",
                service_token="tok",
                model_provider=None,
                timeout_seconds=6.5,
            )
        )

    # Reject invalid MODEL_PROVIDER
    with pytest.raises(ClassifierConfigError, match="Unsupported MODEL_PROVIDER"):
        build_provider(
            Settings(
                model_api_key="key",
                model_name="gemini-2.5-flash",
                service_token="tok",
                model_provider="openai",
                timeout_seconds=6.5,
            )
        )

    # Require MODEL_API_KEY
    with pytest.raises(ClassifierConfigError, match="MODEL_API_KEY"):
        build_provider(
            Settings(
                model_api_key="",
                model_name="gemini-2.5-flash",
                service_token="tok",
                model_provider="gemini",
                timeout_seconds=6.5,
            )
        )


def test_health_endpoint_stays_open_and_reports_only_ok_and_model(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("MODEL_API_KEY", "secret-api-key")
    monkeypatch.setenv("SERVICE_TOKEN", "secret-service-token")
    monkeypatch.setenv("MODEL_PROVIDER", "gemini")

    monkeypatch.delenv("MODEL_NAME", raising=False)
    monkeypatch.delenv("GEMINI_MODEL", raising=False)
    monkeypatch.delenv("GROQ_MODEL", raising=False)
    resp = client.get("/v1/health")
    assert resp.status_code == 200
    assert resp.json() == {"ok": True, "model": None}

    monkeypatch.setenv("MODEL_NAME", "gemini-test-model")
    resp = client.get("/v1/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data == {"ok": True, "model": "gemini-test-model"}
    assert set(data.keys()) == {"ok", "model"}
    assert "secret-api-key" not in resp.text
    assert "secret-service-token" not in resp.text


def test_classify_route_auth_and_validation(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SERVICE_TOKEN", raising=False)
    resp = client.post(
        "/v1/classify",
        json={"mode": "MILK", "imageBase64": SAMPLE_IMAGE_B64, "history": []},
    )
    assert resp.status_code == 500
    assert resp.json()["error"]["code"] == "INTERNAL"

    monkeypatch.setenv("SERVICE_TOKEN", "expected-token")

    expected_auth_error = {
        "error": {"code": "UNAUTHORIZED", "message": "Missing or invalid service token"}
    }
    resp_no_auth = client.post(
        "/v1/classify",
        json={"mode": "MILK", "imageBase64": SAMPLE_IMAGE_B64, "history": []},
    )
    assert resp_no_auth.status_code == 401
    assert resp_no_auth.json() == expected_auth_error

    resp_bad_auth = client.post(
        "/v1/classify",
        headers={"Authorization": "Bearer wrong"},
        json={"mode": "MILK", "imageBase64": SAMPLE_IMAGE_B64, "history": []},
    )
    assert resp_bad_auth.status_code == 401
    assert resp_bad_auth.json() == expected_auth_error
    assert "expected-token" not in resp_bad_auth.text

    # Unsupported mode returns 400 VALIDATION_ERROR in contract wrapper
    resp_bad_mode = client.post(
        "/v1/classify",
        headers={"Authorization": "Bearer expected-token"},
        json={"mode": "PRESSURE_COOKER", "imageBase64": SAMPLE_IMAGE_B64, "history": []},
    )
    assert resp_bad_mode.status_code == 400
    assert resp_bad_mode.json()["error"]["code"] == "VALIDATION_ERROR"

    # Non-JPEG base64 returns 400 VALIDATION_ERROR without echoing payload
    png_b64 = base64.b64encode(b"\x89PNG\r\n\x1a\nfake-png").decode("ascii")
    resp_non_jpeg = client.post(
        "/v1/classify",
        headers={"Authorization": "Bearer expected-token"},
        json={"mode": "MILK", "imageBase64": png_b64, "history": []},
    )
    assert resp_non_jpeg.status_code == 400
    assert resp_non_jpeg.json()["error"]["code"] == "VALIDATION_ERROR"
    assert png_b64 not in resp_non_jpeg.text


def test_classify_route_success_timeout_and_invalid_model_output(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("SERVICE_TOKEN", "expected-token")
    monkeypatch.setenv("MODEL_API_KEY", "secret-model-key")
    monkeypatch.setenv("MODEL_NAME", "gemini-test")
    monkeypatch.setenv("MODEL_PROVIDER", "gemini")

    class StubOkProvider:
        async def generate(self, *, system_prompt: str, user_prompt: str, image_base64: str) -> str:
            return json.dumps({"stage": "RISING", "confidence": 0.78, "notes": "foam climbing"})

    monkeypatch.setattr("app.classifier.build_provider", lambda _settings: StubOkProvider())
    resp = client.post(
        "/v1/classify",
        headers={"Authorization": "Bearer expected-token"},
        json={"mode": "MILK", "imageBase64": SAMPLE_IMAGE_B64, "history": ["CALM", "STEAMING"]},
    )
    assert resp.status_code == 200
    assert resp.json() == {"stage": "RISING", "confidence": 0.78, "notes": "foam climbing"}
    assert set(resp.json().keys()) == {"stage", "confidence", "notes"}

    class StubBadJsonProvider:
        async def generate(self, *, system_prompt: str, user_prompt: str, image_base64: str) -> str:
            return "definitely not valid json"

    monkeypatch.setattr("app.classifier.build_provider", lambda _settings: StubBadJsonProvider())
    resp_bad_json = client.post(
        "/v1/classify",
        headers={"Authorization": "Bearer expected-token"},
        json={"mode": "MILK", "imageBase64": SAMPLE_IMAGE_B64, "history": []},
    )
    assert resp_bad_json.status_code == 200
    assert resp_bad_json.json() == {"stage": "UNKNOWN", "confidence": 0}

    class StubWrongStageProvider:
        async def generate(self, *, system_prompt: str, user_prompt: str, image_base64: str) -> str:
            return json.dumps({"stage": "GOLDEN", "confidence": 0.9, "notes": "wrong mode stage"})

    monkeypatch.setattr("app.classifier.build_provider", lambda _settings: StubWrongStageProvider())
    resp_wrong_stage = client.post(
        "/v1/classify",
        headers={"Authorization": "Bearer expected-token"},
        json={"mode": "MILK", "imageBase64": SAMPLE_IMAGE_B64, "history": []},
    )
    assert resp_wrong_stage.status_code == 200
    assert resp_wrong_stage.json() == {"stage": "UNKNOWN", "confidence": 0}

    class StubTimeoutProvider:
        async def generate(self, *, system_prompt: str, user_prompt: str, image_base64: str) -> str:
            raise ProviderTimeoutError("gemini request timed out")

    monkeypatch.setattr("app.classifier.build_provider", lambda _settings: StubTimeoutProvider())
    resp_timeout = client.post(
        "/v1/classify",
        headers={"Authorization": "Bearer expected-token"},
        json={"mode": "MILK", "imageBase64": SAMPLE_IMAGE_B64, "history": []},
    )
    assert resp_timeout.status_code == 504
    assert resp_timeout.json()["error"]["code"] == "VISION_TIMEOUT"
    assert "secret-model-key" not in resp_timeout.text


def test_classify_route_no_automatic_provider_fallback(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("SERVICE_TOKEN", "expected-token")
    monkeypatch.setenv("MODEL_API_KEY", "secret-model-key")
    monkeypatch.setenv("MODEL_NAME", "gemini-test")
    monkeypatch.setenv("MODEL_PROVIDER", "gemini")

    called_urls: list[str] = []

    class RecordingTransport(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
            called_urls.append(str(request.url))
            return httpx.Response(503, json={"error": "upstream down"})

    orig_build = build_provider

    def build_with_transport(settings: Settings) -> object:
        async_client = httpx.AsyncClient(transport=RecordingTransport())
        return orig_build(settings, client=async_client)

    monkeypatch.setattr("app.classifier.build_provider", build_with_transport)
    resp = client.post(
        "/v1/classify",
        headers={"Authorization": "Bearer expected-token"},
        json={"mode": "MILK", "imageBase64": SAMPLE_IMAGE_B64, "history": []},
    )
    assert resp.status_code == 500
    assert resp.json()["error"]["code"] == "INTERNAL"
    assert len(called_urls) == 1
    assert "generativelanguage.googleapis.com" in called_urls[0]
    assert "api.groq.com" not in called_urls[0]
    assert "secret-model-key" not in resp.text
