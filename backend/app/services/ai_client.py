"""
ai_client.py — shared Gemini integration for TechWorld chatbots.

Reads GEMINI_API_KEY (or GOOGLE_API_KEY) from environment variables only.
Never hardcodes credentials and always handles timeouts or service failures
gracefully so callers can fall back cleanly without leaking internals.
"""

import os
from dataclasses import dataclass
from typing import Any, Callable

from google import genai
from google.genai import types

DEFAULT_GEMINI_MODEL = "gemini-2.5-flash"
REQUEST_TIMEOUT_MS = 20_000


@dataclass
class AiResult:
    """Outcome of an AI generation attempt."""

    ok: bool
    text: str | None
    mode: str  # "gemini" | "unconfigured" | "timeout" | "unavailable"
    reason: str | None = None


def get_api_key() -> str | None:
    """Read Gemini API key from environment variables without hardcoding."""

    key = (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or "").strip()
    return key or None


def is_ai_configured() -> bool:
    """Return True only when an external AI key is present in the environment."""

    return get_api_key() is not None


def get_model_name() -> str:
    """Return the configured Gemini model name."""

    return (os.getenv("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL).strip() or DEFAULT_GEMINI_MODEL


def _build_contents(history: list[dict[str, str]], user_message: str) -> list[types.Content]:
    """Convert bounded chat history into google-genai Content objects."""

    contents: list[types.Content] = []
    for item in history:
        role = "model" if item.get("role") == "assistant" else "user"
        text = (item.get("content") or "").strip()
        if not text:
            continue
        contents.append(types.Content(role=role, parts=[types.Part.from_text(text=text)]))

    contents.append(types.Content(role="user", parts=[types.Part.from_text(text=user_message)]))
    return contents


def _classify_ai_error(exc: Exception) -> tuple[str, str]:
    """Map an exception to a safe mode string and sanitized log note."""

    name = type(exc).__name__.lower()
    message = str(exc).lower()
    if "timeout" in name or "timed out" in message or "deadline" in message:
        return "timeout", "AI service timed out."
    return "unavailable", "AI service is currently unavailable."


def run_gemini_text(
    *,
    system_instruction: str,
    user_prompt: str,
    history: list[dict[str, str]] | None = None,
    temperature: float = 0.3,
    max_output_tokens: int = 700,
) -> AiResult:
    """Call Gemini for plain text generation with bounded history and timeout."""

    api_key = get_api_key()
    if not api_key:
        return AiResult(ok=False, text=None, mode="unconfigured", reason="GEMINI_API_KEY not set.")

    try:
        client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(timeout=REQUEST_TIMEOUT_MS),
        )
        contents = _build_contents(history or [], user_prompt)
        response = client.models.generate_content(
            model=get_model_name(),
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                temperature=temperature,
                max_output_tokens=max_output_tokens,
            ),
        )
        text = (response.text or "").strip()
        if not text:
            return AiResult(ok=False, text=None, mode="unavailable", reason="Empty AI response.")
        return AiResult(ok=True, text=text, mode="gemini")
    except Exception as exc:  # noqa: BLE001 - intentionally isolated external boundary
        mode, reason = _classify_ai_error(exc)
        print(f"[ai_client] Gemini text request failed ({type(exc).__name__})")
        return AiResult(ok=False, text=None, mode=mode, reason=reason)


def run_gemini_with_tools(
    *,
    system_instruction: str,
    user_prompt: str,
    tools: dict[str, Callable[..., dict[str, Any]]],
    history: list[dict[str, str]] | None = None,
    temperature: float = 0.2,
    max_rounds: int = 4,
    max_output_tokens: int = 850,
) -> AiResult:
    """
    Run Gemini with an explicit Python-owned tool loop.

    Only callables listed in `tools` can be invoked. Each tool returns a plain
    dictionary. Never allows arbitrary SQL or unvalidated actions.
    """

    api_key = get_api_key()
    if not api_key:
        return AiResult(ok=False, text=None, mode="unconfigured", reason="GEMINI_API_KEY not set.")

    try:
        client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(timeout=REQUEST_TIMEOUT_MS),
        )
        contents = _build_contents(history or [], user_prompt)
        tool_callables = list(tools.values())

        for _ in range(max_rounds):
            response = client.models.generate_content(
                model=get_model_name(),
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    temperature=temperature,
                    max_output_tokens=max_output_tokens,
                    tools=tool_callables,
                    automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
                ),
            )

            function_calls = response.function_calls or []
            if not function_calls:
                text = (response.text or "").strip()
                if not text:
                    return AiResult(ok=False, text=None, mode="unavailable", reason="Empty AI response.")
                return AiResult(ok=True, text=text, mode="gemini")

            if response.candidates and response.candidates[0].content:
                contents.append(response.candidates[0].content)

            response_parts: list[types.Part] = []
            for call in function_calls:
                fn = tools.get(call.name or "")
                if fn is None:
                    result_payload: dict[str, Any] = {"error": f"Unknown tool: {call.name}"}
                else:
                    args = dict(call.args or {})
                    try:
                        result_payload = fn(**args)
                    except TypeError as arg_err:
                        result_payload = {"error": f"Invalid arguments: {arg_err}"}
                    except Exception as tool_err:  # noqa: BLE001
                        print(f"[ai_client] Tool {call.name} failed ({type(tool_err).__name__})")
                        result_payload = {"error": "Tool execution failed."}

                response_parts.append(
                    types.Part.from_function_response(
                        name=call.name or "tool",
                        response=result_payload,
                        id=call.id,
                    )
                )

            contents.append(types.Content(role="user", parts=response_parts))

        return AiResult(ok=False, text=None, mode="unavailable", reason="Too many tool turns.")
    except Exception as exc:  # noqa: BLE001
        mode, reason = _classify_ai_error(exc)
        print(f"[ai_client] Gemini tool request failed ({type(exc).__name__})")
        return AiResult(ok=False, text=None, mode=mode, reason=reason)
