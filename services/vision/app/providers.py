"""Provider-agnostic Vision Language Model adapters (Gemini Flash & Groq)."""

from typing import Protocol

import httpx

from app.config import Settings, resolve_provider


class ClassifierConfigError(Exception):
    """Raised when model provider configuration is missing or invalid."""


class ProviderTimeoutError(Exception):
    """Raised when the upstream model request times out."""


class ProviderCallError(Exception):
    """Raised when the upstream model request fails unexpectedly."""


class InvalidModelOutputError(Exception):
    """Raised when an HTTP 200 model response contains invalid or missing output."""


class VisionProvider(Protocol):
    """Protocol for VLM providers used by the Vision classifier."""

    async def generate(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        image_base64: str,
    ) -> str:
        """Send image + prompts to the model and return raw text response."""
        ...


class GeminiVisionProvider:
    """Google Gemini Flash adapter using the Gemini REST generateContent API."""

    BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models"

    def __init__(
        self,
        *,
        api_key: str,
        model_name: str,
        timeout_seconds: float,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        self.api_key = api_key
        cleaned = model_name.strip()
        self.model_name = cleaned[7:] if cleaned.lower().startswith("models/") else cleaned
        self.timeout_seconds = timeout_seconds
        self._client = client

    async def generate(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        image_base64: str,
    ) -> str:
        url = f"{self.BASE_URL}/{self.model_name}:generateContent"
        headers = {
            "x-goog-api-key": self.api_key,
            "Content-Type": "application/json",
        }
        payload = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [
                {
                    "role": "user",
                    "parts": [
                        {"text": user_prompt},
                        {
                            "inlineData": {
                                "mimeType": "image/jpeg",
                                "data": image_base64,
                            }
                        },
                    ],
                }
            ],
            "generationConfig": {
                "temperature": 0.0,
                "responseMimeType": "application/json",
            },
        }

        data = await _post_json(
            url=url,
            headers=headers,
            payload=payload,
            timeout_seconds=self.timeout_seconds,
            provider_name="gemini",
            client=self._client,
        )
        try:
            parts = data["candidates"][0]["content"]["parts"]
            text = "".join(part.get("text", "") for part in parts if isinstance(part, dict))
        except (KeyError, IndexError, TypeError) as exc:
            raise InvalidModelOutputError("Gemini response missing candidate text") from exc
        if not text.strip():
            raise InvalidModelOutputError("Gemini response returned empty text")
        return text


class GroqVisionProvider:
    """Groq-hosted vision model adapter using OpenAI-compatible chat completions."""

    ENDPOINT_URL = "https://api.groq.com/openai/v1/chat/completions"

    def __init__(
        self,
        *,
        api_key: str,
        model_name: str,
        timeout_seconds: float,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        self.api_key = api_key
        self.model_name = model_name.strip()
        self.timeout_seconds = timeout_seconds
        self._client = client

    async def generate(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        image_base64: str,
    ) -> str:
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": self.model_name,
            "temperature": 0.0,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": user_prompt},
                        {
                            "type": "image_url",
                            "image_url": {"url": f"data:image/jpeg;base64,{image_base64}"},
                        },
                    ],
                },
            ],
        }

        data = await _post_json(
            url=self.ENDPOINT_URL,
            headers=headers,
            payload=payload,
            timeout_seconds=self.timeout_seconds,
            provider_name="groq",
            client=self._client,
        )
        try:
            content = data["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError) as exc:
            raise InvalidModelOutputError("Groq response missing message content") from exc
        if not isinstance(content, str) or not content.strip():
            raise InvalidModelOutputError("Groq response returned empty text")
        return content


async def _post_json(
    *,
    url: str,
    headers: dict[str, str],
    payload: dict,
    timeout_seconds: float,
    provider_name: str,
    client: httpx.AsyncClient | None = None,
) -> dict:
    try:
        if client is not None:
            response = await client.post(url, headers=headers, json=payload, timeout=timeout_seconds)
        else:
            async with httpx.AsyncClient(timeout=timeout_seconds) as temp_client:
                response = await temp_client.post(url, headers=headers, json=payload)
    except httpx.TimeoutException as exc:
        raise ProviderTimeoutError(f"{provider_name} request timed out") from exc
    except httpx.HTTPError as exc:
        raise ProviderCallError(f"{provider_name} HTTP transport error") from exc

    if response.status_code >= 400:
        raise ProviderCallError(f"{provider_name} API returned HTTP {response.status_code}")

    try:
        data = response.json()
    except ValueError as exc:
        raise InvalidModelOutputError(f"{provider_name} API returned non-JSON body") from exc
    if not isinstance(data, dict):
        raise InvalidModelOutputError(f"{provider_name} API returned unexpected JSON structure")
    return data


def build_provider(
    settings: Settings,
    *,
    client: httpx.AsyncClient | None = None,
) -> VisionProvider:
    """Instantiate the explicitly configured VLM provider without inference or fallback."""
    if not settings.model_api_key:
        raise ClassifierConfigError("MODEL_API_KEY is not configured")
    if not settings.model_name:
        raise ClassifierConfigError("MODEL_NAME is not configured")
    if settings.timeout_seconds <= 0:
        raise ClassifierConfigError("VISION_TIMEOUT_SECONDS must be positive")

    try:
        provider = resolve_provider(settings.model_provider)
    except ValueError as exc:
        raise ClassifierConfigError(str(exc)) from exc

    if provider == "gemini":
        return GeminiVisionProvider(
            api_key=settings.model_api_key,
            model_name=settings.model_name,
            timeout_seconds=settings.timeout_seconds,
            client=client,
        )
    if provider == "groq":
        return GroqVisionProvider(
            api_key=settings.model_api_key,
            model_name=settings.model_name,
            timeout_seconds=settings.timeout_seconds,
            client=client,
        )

    raise ClassifierConfigError(f"Unsupported MODEL_PROVIDER '{provider}'")
