"""
ai_client.py — configurable Gemini model router, quota-aware fallback, and transcription client.

All requests read credentials from environment variables (`GEMINI_API_KEY` or
`GOOGLE_API_KEY`) and never hardcode keys or log private payloads.

Model pools are backend-configurable via environment variables:
    GEMINI_ROUTINE_MODELS     (default: "gemini-3.5-flash-lite,gemini-3.1-flash-lite")
    GEMINI_COMPLEX_MODELS     (default: "gemini-3.6-flash,gemini-4-hydrogen,gemini-3.8-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite")
    GEMINI_MODEL              (optional override prepended to the routine pool if approved)
    GEMINI_TRANSCRIBE_MODEL   (default: "gemini-3.5-transcribe")
"""

from __future__ import annotations

import base64
import binascii
import os
import threading
import time
from collections import deque
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Callable, Iterator

import httpx

DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
DEFAULT_ROUTINE_MODELS = ("gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3-flash-preview")
DEFAULT_COMPLEX_MODELS = (
    "gemini-3.8-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3-flash-preview",
    "gemini-3.6-flash",
    "gemini-4-hydrogen",
)
DEFAULT_TRANSCRIBE_MODEL = "gemini-3.5-transcribe"
DEFAULT_VOICE_MODELS = (
    "gemini-3.5-transcribe",
    "gemini-transcribe-1",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3-flash-preview",
)

REQUEST_TIMEOUT_MS = 28_000
STREAM_TIMEOUT_MS = 45_000
MAX_HISTORY_TURNS = 8

# Account-specific snapshot limits used ONLY as local pacing estimates.
# Other clients may consume project quota simultaneously, so live API errors
# always trigger an immediate single-pass fallback + temporary cooldown.
MODEL_SPECS: dict[str, dict[str, Any]] = {
    "gemini-3.5-flash-lite": {
        "tier": "routine",
        "rpm": 15,
        "tpm": 250_000,
        "rpd": 500,
        "supports_tools": True,
    },
    "gemini-3.1-flash-lite": {
        "tier": "routine",
        "rpm": 15,
        "tpm": 250_000,
        "rpd": 500,
        "supports_tools": True,
    },
    "gemini-3.8-flash": {
        "tier": "complex",
        "rpm": 5,
        "tpm": 250_000,
        "rpd": 20,
        "supports_tools": True,
    },
    "gemini-3.6-flash": {
        "tier": "complex",
        "rpm": 5,
        "tpm": 250_000,
        "rpd": 20,
        "supports_tools": True,
    },
    "gemini-4-hydrogen": {
        "tier": "complex",
        "rpm": 5,
        "tpm": 250_000,
        "rpd": 20,
        "supports_tools": True,
    },
    "gemini-3-flash-preview": {
        "tier": "complex",
        "rpm": 5,
        "tpm": 250_000,
        "rpd": 20,
        "supports_tools": True,
    },
    "gemini-3.5-transcribe": {
        "tier": "transcribe",
        "rpm": 3,
        "tpm": 10_000,
        "rpd": 25,
        "supports_tools": False,
    },
    "gemini-transcribe-1": {
        "tier": "transcribe",
        "rpm": 3,
        "tpm": 10_000,
        "rpd": 25,
        "supports_tools": False,
    },
}

EXCLUDED_VOICE_SUBSTRINGS = (
    "image",
    "imagen",
    "nano-banana",
    "-tts",
    "-live",
    "native-audio",
    "embedding",
    "robotics",
    "gemma",
    "deep-research",
    "antigravity",
    "computer-use",
)

# Models/families excluded from the general text-chat and tool-calling pool:
# - non-text capabilities (image generation, TTS, transcription, live audio, embeddings, robotics)
# - Gemma / decision / research / internal preview models
# - verified deprecated or retired endpoints (e.g. gemini-2.5-flash-lite 404)
EXCLUDED_TEXT_SUBSTRINGS = (
    "image",
    "imagen",
    "nano-banana",
    "-tts",
    "transcribe",
    "-live",
    "native-audio",
    "embedding",
    "robotics",
    "gemma",
    "deep-research",
    "antigravity",
    "computer-use",
)
EXCLUDED_TEXT_MODELS = {
    "gemini-2.5-flash-lite",
}

RETRYABLE_ERROR_CATEGORIES = {
    "quota_exhausted",
    "timeout",
    "model_unavailable",
    "service_unavailable",
}


@dataclass
class AiResult:
    ok: bool
    text: str
    mode: str  # "gemini" | "unconfigured" | "quota_exhausted" | "timeout" | "auth_error" | "invalid_request" | "unavailable" | "partial_tool_error"
    reason: str = ""
    model_used: str = ""


class _LocalQuotaTracker:
    """Thread-safe best-effort quota pressure and error-cooldown tracker."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._rpm_events: dict[str, deque[tuple[float, int]]] = {}
        self._rpd_day: str = ""
        self._rpd_counts: dict[str, int] = {}
        self._cooldown_until: dict[str, float] = {}

    def _roll_day_locked(self) -> None:
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        if today != self._rpd_day:
            self._rpd_day = today
            self._rpd_counts.clear()

    def _prune_rpm_locked(self, model_id: str, now_mono: float) -> deque[tuple[float, int]]:
        q = self._rpm_events.setdefault(model_id, deque())
        cutoff = now_mono - 60.0
        while q and q[0][0] < cutoff:
            q.popleft()
        return q

    def record_attempt(self, model_id: str, approx_tokens: int = 800) -> None:
        now_mono = time.monotonic()
        with self._lock:
            self._roll_day_locked()
            q = self._prune_rpm_locked(model_id, now_mono)
            q.append((now_mono, max(1, approx_tokens)))
            self._rpd_counts[model_id] = self._rpd_counts.get(model_id, 0) + 1

    def mark_cooldown(self, model_id: str, category: str) -> None:
        duration = {
            "quota_exhausted": 60.0,
            "service_unavailable": 45.0,
            "timeout": 45.0,
            "model_unavailable": 600.0,
        }.get(category, 30.0)
        until = time.monotonic() + duration
        with self._lock:
            prev = self._cooldown_until.get(model_id, 0.0)
            self._cooldown_until[model_id] = max(prev, until)

    def pressure_score(self, model_id: str) -> tuple[int, float]:
        """
        Return (bucket, ratio) for candidate ordering:
          0 = healthy & under threshold
          1 = approaching local quota pressure (>= 80% RPM or TPM or RPD)
          2 = in active cooldown after recent error
          3 = locally reached 100% of conservative estimate
        """

        spec = MODEL_SPECS.get(model_id, {"rpm": 10, "tpm": 200_000, "rpd": 100})
        now_mono = time.monotonic()
        with self._lock:
            self._roll_day_locked()
            q = self._prune_rpm_locked(model_id, now_mono)
            rpm_used = len(q)
            tpm_used = sum(tok for _, tok in q)
            rpd_used = self._rpd_counts.get(model_id, 0)
            cooldown = self._cooldown_until.get(model_id, 0.0)

        rpm_ratio = rpm_used / max(1, spec["rpm"])
        tpm_ratio = tpm_used / max(1, spec["tpm"])
        rpd_ratio = rpd_used / max(1, spec["rpd"])
        max_ratio = max(rpm_ratio, tpm_ratio, rpd_ratio)

        if max_ratio >= 1.0:
            return (3, max_ratio)
        if cooldown > now_mono:
            return (2, max_ratio)
        if max_ratio >= 0.80:
            return (1, max_ratio)
        return (0, max_ratio)

    def snapshot(self) -> dict[str, Any]:
        now_mono = time.monotonic()
        with self._lock:
            self._roll_day_locked()
            out: dict[str, Any] = {}
            for model_id, spec in MODEL_SPECS.items():
                q = self._prune_rpm_locked(model_id, now_mono)
                cooldown_rem = max(0, round(self._cooldown_until.get(model_id, 0.0) - now_mono))
                out[model_id] = {
                    "tier": spec["tier"],
                    "local_rpm_est": len(q),
                    "rpm_limit_ref": spec["rpm"],
                    "local_rpd_est": self._rpd_counts.get(model_id, 0),
                    "rpd_limit_ref": spec["rpd"],
                    "cooldown_sec": cooldown_rem,
                }
            return out


_QUOTA_TRACKER = _LocalQuotaTracker()


def get_api_key() -> str | None:
    """Read Gemini API key from environment variables without hardcoding."""

    key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or ""
    cleaned = key.strip()
    if not cleaned or cleaned in ("your-gemini-api-key", "replace-me", "changeme"):
        return None
    return cleaned


def is_ai_configured() -> bool:
    """Return True only when an external AI key is present in the environment."""

    return get_api_key() is not None


def _normalize_model_id(raw: str) -> str:
    cleaned = raw.strip()
    if cleaned.startswith("models/"):
        cleaned = cleaned[len("models/"):]
    return cleaned


def is_approved_text_model(model_id: str, require_tools: bool = False) -> bool:
    """Verify a model ID is an approved, text-capable model for storefront/admin chat."""

    normalized = _normalize_model_id(model_id).lower()
    if not normalized or normalized in EXCLUDED_TEXT_MODELS:
        return False
    if any(bad in normalized for bad in EXCLUDED_TEXT_SUBSTRINGS):
        return False
    spec = MODEL_SPECS.get(normalized)
    if spec is not None:
        if spec.get("tier") == "transcribe":
            return False
        if require_tools and not spec.get("supports_tools", False):
            return False
    return True


def is_approved_voice_model(model_id: str) -> bool:
    """Verify a model ID is an approved Gemini voice/transcription model."""

    normalized = _normalize_model_id(model_id).lower()
    if not normalized or normalized in EXCLUDED_TEXT_MODELS:
        return False
    return not any(bad in normalized for bad in EXCLUDED_VOICE_SUBSTRINGS)


def get_voice_candidate_models() -> list[str]:
    """Return approved Gemini speech-to-text models ordered by local quota health."""

    raw = os.getenv("GEMINI_VOICE_MODELS", "")
    items = [_normalize_model_id(item).lower() for item in raw.split(",") if item.strip()]
    if not items:
        items = list(DEFAULT_VOICE_MODELS)

    primary_raw = os.getenv("GEMINI_TRANSCRIBE_MODEL", "").strip()
    if primary_raw:
        primary = _normalize_model_id(primary_raw).lower()
        items = [primary, *[m for m in items if m != primary]]

    seen: set[str] = set()
    approved: list[str] = []
    for item in items:
        if item in seen or not is_approved_voice_model(item):
            continue
        seen.add(item)
        approved.append(item)

    if not approved:
        approved = [m for m in DEFAULT_VOICE_MODELS if is_approved_voice_model(m)]

    scored = sorted(
        enumerate(approved),
        key=lambda pair: (_QUOTA_TRACKER.pressure_score(pair[1])[0], pair[0]),
    )
    ordered = [model_id for _, model_id in scored]
    healthy = [m for m in ordered if _QUOTA_TRACKER.pressure_score(m)[0] < 3]
    return healthy or ordered


def _parse_model_list(raw: str | None, defaults: tuple[str, ...], require_tools: bool = False) -> list[str]:
    items = [_normalize_model_id(item) for item in (raw or "").split(",") if item.strip()]
    if not items:
        items = list(defaults)

    seen: set[str] = set()
    approved: list[str] = []
    for item in items:
        lowered = item.lower()
        if lowered in seen:
            continue
        if is_approved_text_model(lowered, require_tools=require_tools):
            seen.add(lowered)
            approved.append(lowered)

    if not approved:
        for item in defaults:
            if is_approved_text_model(item, require_tools=require_tools):
                approved.append(item)
    return approved


def get_model_name() -> str:
    """Return the configured primary routine model (if approved)."""

    raw = os.getenv("GEMINI_MODEL", DEFAULT_GEMINI_MODEL)
    normalized = _normalize_model_id(raw).lower()
    if is_approved_text_model(normalized):
        return normalized
    return DEFAULT_GEMINI_MODEL


def get_candidate_models(task_tier: str = "routine", require_tools: bool = False) -> list[str]:
    """
    Build the ordered candidate list for `routine` or `complex` requests,
    demoting locally pressured or cooled-down models behind healthy alternates.
    """

    if task_tier == "complex":
        configured = _parse_model_list(
            os.getenv("GEMINI_COMPLEX_MODELS"),
            DEFAULT_COMPLEX_MODELS,
            require_tools=require_tools,
        )
    else:
        configured = _parse_model_list(
            os.getenv("GEMINI_ROUTINE_MODELS"),
            DEFAULT_ROUTINE_MODELS,
            require_tools=require_tools,
        )
        primary = get_model_name()
        if primary in configured:
            configured = [primary, *[m for m in configured if m != primary]]
        elif is_approved_text_model(primary, require_tools=require_tools):
            configured = [primary, *configured]

    # Sort stably by local pressure bucket (preserving configured priority on ties).
    scored = sorted(
        enumerate(configured),
        key=lambda pair: (_QUOTA_TRACKER.pressure_score(pair[1])[0], pair[0]),
    )
    ordered = [model_id for _, model_id in scored]

    # If at least one candidate is NOT exhausted locally (bucket < 3), skip bucket-3 ones.
    healthy = [m for m in ordered if _QUOTA_TRACKER.pressure_score(m)[0] < 3]
    return healthy or ordered


def _classify_exception(exc: Exception) -> str:
    """Map SDK/HTTP/socket exceptions into sanitized router error categories."""

    if isinstance(exc, (TimeoutError, httpx.TimeoutException)):
        return "timeout"

    code = getattr(exc, "code", None)
    status_name = str(getattr(exc, "status", "") or "").upper()
    msg_lower = str(getattr(exc, "message", "") or "").lower()

    if code in (401, 403) or status_name in ("UNAUTHENTICATED", "PERMISSION_DENIED"):
        return "auth_error"
    if "api key" in msg_lower and "invalid" in msg_lower:
        return "auth_error"
    if code == 400 or status_name == "INVALID_ARGUMENT":
        return "invalid_request"
    if code == 429 or status_name == "RESOURCE_EXHAUSTED" or "quota" in msg_lower:
        return "quota_exhausted"
    if code == 404 or status_name in ("NOT_FOUND", "UNIMPLEMENTED"):
        return "model_unavailable"
    if code in (408, 504) or status_name == "DEADLINE_EXCEEDED" or "deadline" in msg_lower:
        return "timeout"
    if code in (500, 502, 503, 529) or status_name in ("UNAVAILABLE", "INTERNAL"):
        return "service_unavailable"
    if isinstance(exc, httpx.HTTPError):
        return "service_unavailable"
    return "unavailable"


def _log_router_event(model_id: str, event: str, tier: str) -> None:
    """Log only model name, tier, and sanitized error/success category (never keys or user data)."""

    print(f"[ai_router] tier={tier} model={model_id} event={event}")


def _new_client(api_key: str, timeout_ms: int = REQUEST_TIMEOUT_MS):
    from google import genai
    from google.genai import types

    return genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(
            api_version="v1beta",
            timeout=timeout_ms,
            # Disable SDK-internal tenacity retries so our router switches models in 1 hop.
            retry_options=types.HttpRetryOptions(attempts=1),
        ),
    )


def _history_to_contents(history: list[dict[str, str]] | None, user_prompt: str) -> list[Any]:
    from google.genai import types

    contents: list[Any] = []
    for item in (history or [])[-MAX_HISTORY_TURNS:]:
        role = "model" if item.get("role") == "assistant" else "user"
        text = str(item.get("content") or "").strip()
        if text:
            contents.append(types.Content(role=role, parts=[types.Part.from_text(text=text)]))
    contents.append(types.Content(role="user", parts=[types.Part.from_text(text=user_prompt)]))
    return contents


def _extract_visible_text(response: Any, *, strip: bool = True) -> str:
    """Extract non-thought text parts cleanly without triggering SDK non-text warnings."""

    candidates = getattr(response, "candidates", None) or []
    if not candidates:
        raw = getattr(response, "text", None) or ""
        return raw.strip() if strip else raw
    content = getattr(candidates[0], "content", None)
    parts = getattr(content, "parts", None) or []
    chunks = [
        part.text
        for part in parts
        if getattr(part, "text", None) and not getattr(part, "thought", False)
    ]
    joined = "\n".join(chunks)
    return joined.strip() if strip else joined


def _finish_reason_name(candidate: Any) -> str:
    """Return normalized uppercase finish_reason label for a response candidate."""

    reason = getattr(candidate, "finish_reason", None)
    if reason is None:
        return ""
    name = getattr(reason, "name", None)
    return str(name or reason).upper()


def _trim_continuation_overlap(already_text: str, extra_text: str) -> str:
    """Remove duplicated overlap if a continuation repeats trailing characters of partial text."""

    if not already_text or not extra_text:
        return extra_text
    cleaned = extra_text
    max_probe = min(48, len(already_text), len(cleaned))
    for k in range(max_probe, 2, -1):
        if already_text.endswith(cleaned[:k]):
            cleaned = cleaned[k:]
            break
    if (
        cleaned
        and not already_text[-1].isspace()
        and not cleaned[0].isspace()
        and already_text[-1] in ".!?:;"
        and cleaned[0].isalnum()
    ):
        cleaned = " " + cleaned
    return cleaned


def _continue_truncated_response(
    *,
    client: Any,
    types: Any,
    base_turn_contents: list[Any],
    partial_text: str,
    model_candidates: list[str],
    system_instruction: str,
    temperature: float,
    task_tier: str,
) -> tuple[bool, str, str]:
    """
    Recover from mid-stream interruption or MAX_TOKENS truncation without re-running tools.

    `base_turn_contents` already includes any tool invocations and returned SQLite/API
    facts from the interrupted turn, so continuation stays grounded and mutation-safe.
    """

    if not model_candidates or not partial_text.strip():
        return False, "", ""

    continuation_contents = [
        *base_turn_contents,
        types.Content(role="model", parts=[types.Part.from_text(text=partial_text)]),
        types.Content(
            role="user",
            parts=[
                types.Part.from_text(
                    text=(
                        "Your previous reply stopped mid-sentence right at the end of that message. "
                        "Continue directly from that exact point until the response is complete. "
                        "Output ONLY the remaining continuation text (do not repeat text already sent) "
                        "and use only the store data already retrieved above."
                    )
                )
            ],
        ),
    ]

    for cont_model in model_candidates:
        _QUOTA_TRACKER.record_attempt(cont_model, approx_tokens=450)
        try:
            resp = client.models.generate_content(
                model=cont_model,
                contents=continuation_contents,
                config=types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    temperature=temperature,
                ),
            )
            extra = _extract_visible_text(resp, strip=False)
            if not extra or not extra.strip():
                _log_router_event(cont_model, "continuation_empty", task_tier)
                continue
            extra = _trim_continuation_overlap(partial_text, extra.rstrip())
            _log_router_event(cont_model, "continuation_ok", task_tier)
            return True, extra, cont_model
        except Exception as exc:
            cat = _classify_exception(exc)
            _log_router_event(cont_model, f"continuation_{cat}", task_tier)
            if cat in ("auth_error", "invalid_request"):
                return False, "", cont_model
            if cat in RETRYABLE_ERROR_CATEGORIES:
                _QUOTA_TRACKER.mark_cooldown(cont_model, cat)
                continue
            return False, "", cont_model

    return False, "", ""


def run_gemini_text(
    system_instruction: str,
    user_prompt: str,
    history: list[dict[str, str]] | None = None,
    temperature: float = 0.35,
    task_tier: str = "routine",
) -> AiResult:
    """Call an approved Gemini text model with single-pass bounded failover."""

    api_key = get_api_key()
    if not api_key:
        return AiResult(ok=False, text="", mode="unconfigured", reason="GEMINI_API_KEY not set")

    candidates = get_candidate_models(task_tier=task_tier, require_tools=False)
    try:
        from google.genai import types

        client = _new_client(api_key)
        contents = _history_to_contents(history, user_prompt)
    except Exception as exc:
        _log_router_event(candidates[0] if candidates else DEFAULT_GEMINI_MODEL, type(exc).__name__, task_tier)
        return AiResult(ok=False, text="", mode="unavailable", reason=type(exc).__name__)

    last_category = "unavailable"
    attempted: set[str] = set()

    for model_id in candidates:
        if model_id in attempted:
            continue
        attempted.add(model_id)
        _QUOTA_TRACKER.record_attempt(model_id, approx_tokens=max(400, len(user_prompt) // 3))

        try:
            response = client.models.generate_content(
                model=model_id,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    temperature=temperature,
                ),
            )
            text = _extract_visible_text(response)
            if text:
                return AiResult(ok=True, text=text, mode="gemini", model_used=model_id)
            last_category = "empty_response"
            _log_router_event(model_id, "empty_response", task_tier)
        except Exception as exc:
            category = _classify_exception(exc)
            last_category = category
            _log_router_event(model_id, category, task_tier)
            if category in ("auth_error", "invalid_request"):
                return AiResult(ok=False, text="", mode=category, reason=category, model_used=model_id)
            if category in RETRYABLE_ERROR_CATEGORIES:
                _QUOTA_TRACKER.mark_cooldown(model_id, category)
                continue
            return AiResult(ok=False, text="", mode=category, reason=category, model_used=model_id)

    return AiResult(ok=False, text="", mode=last_category, reason=last_category)


def _execute_tool_call(
    *,
    call: Any,
    tools: dict[str, Callable[..., Any]],
    side_effects: set[str],
    state: dict[str, Any],
    read_cache: dict[tuple[str, str], Any],
    model_id: str,
    task_tier: str,
) -> Any:
    """Execute one validated tool call with per-request read caching and duplicate-mutation guard."""

    fn = tools.get(call.name)
    if fn is None:
        return {"error": f"Tool '{call.name}' is not available."}

    args = dict(call.args) if call.args else {}
    if call.name in side_effects:
        if state["mutating_action_executed"]:
            return {
                "status": "duplicate_blocked",
                "message": "A change proposal has already been staged for confirmation in this request.",
            }
        try:
            output = fn(**args)
            if isinstance(output, dict) and output.get("status") == "pending_confirmation":
                state["mutating_action_executed"] = True
            return output
        except Exception as tool_err:
            _log_router_event(model_id, f"tool_error:{type(tool_err).__name__}", task_tier)
            return {"error": f"Could not execute {call.name}."}

    cache_key = (call.name, repr(sorted(args.items())))
    if cache_key in read_cache:
        return read_cache[cache_key]

    try:
        output = fn(**args)
        read_cache[cache_key] = output
        return output
    except Exception as tool_err:
        _log_router_event(model_id, f"tool_error:{type(tool_err).__name__}", task_tier)
        return {"error": f"Could not execute {call.name}."}


def run_gemini_with_tools(
    system_instruction: str,
    user_prompt: str,
    tools: dict[str, Callable[..., Any]],
    history: list[dict[str, str]] | None = None,
    temperature: float = 0.2,
    max_tool_steps: int = 5,
    task_tier: str = "routine",
    side_effect_tools: set[str] | None = None,
) -> AiResult:
    """
    Call Gemini with Python function declarations and single-pass model fallback.

    Guards against duplicate side-effect actions: once any tool in
    `side_effect_tools` (by default any `propose_*` tool) has executed successfully
    within this request, subsequent errors will not replay the prompt onto a
    second model.
    """

    api_key = get_api_key()
    if not api_key:
        return AiResult(ok=False, text="", mode="unconfigured", reason="GEMINI_API_KEY not set")

    candidates = get_candidate_models(task_tier=task_tier, require_tools=True)
    side_effects = side_effect_tools if side_effect_tools is not None else {
        name for name in tools if name.startswith("propose_")
    }

    try:
        from google.genai import types

        client = _new_client(api_key)
        base_contents = _history_to_contents(history, user_prompt)
        tool_callables = list(tools.values())
        afc_disabled = types.AutomaticFunctionCallingConfig(disable=True)
    except Exception as exc:
        _log_router_event(candidates[0] if candidates else DEFAULT_GEMINI_MODEL, type(exc).__name__, task_tier)
        return AiResult(ok=False, text="", mode="unavailable", reason=type(exc).__name__)

    exec_state: dict[str, Any] = {"mutating_action_executed": False}
    read_cache: dict[tuple[str, str], Any] = {}
    attempted: set[str] = set()
    last_category = "unavailable"

    for model_id in candidates:
        if model_id in attempted or exec_state["mutating_action_executed"]:
            break
        attempted.add(model_id)
        _QUOTA_TRACKER.record_attempt(model_id, approx_tokens=max(700, len(user_prompt) // 2))
        contents = list(base_contents)

        try:
            for _ in range(max_tool_steps):
                response = client.models.generate_content(
                    model=model_id,
                    contents=contents,
                    config=types.GenerateContentConfig(
                        system_instruction=system_instruction,
                        temperature=temperature,
                        tools=tool_callables,
                        automatic_function_calling=afc_disabled,
                    ),
                )

                calls = getattr(response, "function_calls", None) or []
                if not calls:
                    text = _extract_visible_text(response)
                    if text:
                        return AiResult(ok=True, text=text, mode="gemini", model_used=model_id)
                    last_category = "empty_response"
                    _log_router_event(model_id, "empty_response", task_tier)
                    break

                response_candidates = getattr(response, "candidates", None) or []
                if response_candidates and getattr(response_candidates[0], "content", None):
                    contents.append(response_candidates[0].content)

                result_parts = []
                for call in calls:
                    output = _execute_tool_call(
                        call=call,
                        tools=tools,
                        side_effects=side_effects,
                        state=exec_state,
                        read_cache=read_cache,
                        model_id=model_id,
                        task_tier=task_tier,
                    )
                    result_parts.append(
                        types.Part.from_function_response(
                            name=call.name,
                            response={"result": output},
                        )
                    )

                contents.append(types.Content(role="user", parts=result_parts))
        except Exception as exc:
            category = _classify_exception(exc)
            last_category = category
            _log_router_event(model_id, category, task_tier)

            if exec_state["mutating_action_executed"]:
                return AiResult(
                    ok=False,
                    text="",
                    mode="partial_tool_error",
                    reason=category,
                    model_used=model_id,
                )

            if category in ("auth_error", "invalid_request"):
                return AiResult(ok=False, text="", mode=category, reason=category, model_used=model_id)
            if category in RETRYABLE_ERROR_CATEGORIES:
                _QUOTA_TRACKER.mark_cooldown(model_id, category)
                continue
            return AiResult(ok=False, text="", mode=category, reason=category, model_used=model_id)

    return AiResult(ok=False, text="", mode=last_category, reason=last_category)


def stream_gemini_with_tools(
    system_instruction: str,
    user_prompt: str,
    tools: dict[str, Callable[..., Any]],
    history: list[dict[str, str]] | None = None,
    temperature: float = 0.2,
    max_tool_steps: int = 5,
    task_tier: str = "routine",
    side_effect_tools: set[str] | None = None,
) -> Iterator[dict[str, Any]]:
    """
    Stream Gemini text tokens live while handling Python tool-calling turns.

    Yields event dicts:
      - {"type": "tool_start", "tool": name}
      - {"type": "delta", "text": chunk}
      - {"type": "done", "result": AiResult(...)}
    """

    api_key = get_api_key()
    if not api_key:
        yield {"type": "done", "result": AiResult(ok=False, text="", mode="unconfigured", reason="GEMINI_API_KEY not set")}
        return

    candidates = get_candidate_models(task_tier=task_tier, require_tools=True)
    side_effects = side_effect_tools if side_effect_tools is not None else {
        name for name in tools if name.startswith("propose_")
    }

    try:
        from google.genai import types

        client = _new_client(api_key, timeout_ms=STREAM_TIMEOUT_MS)
        base_contents = _history_to_contents(history, user_prompt)
        tool_callables = list(tools.values())
        afc_disabled = types.AutomaticFunctionCallingConfig(disable=True)
    except Exception as exc:
        _log_router_event(candidates[0] if candidates else DEFAULT_GEMINI_MODEL, type(exc).__name__, task_tier)
        yield {"type": "done", "result": AiResult(ok=False, text="", mode="unavailable", reason=type(exc).__name__)}
        return

    exec_state: dict[str, Any] = {"mutating_action_executed": False}
    read_cache: dict[tuple[str, str], Any] = {}
    attempted: set[str] = set()
    last_category = "unavailable"
    streamed_chunks: list[str] = []

    for model_id in candidates:
        if model_id in attempted or exec_state["mutating_action_executed"] or streamed_chunks:
            break
        attempted.add(model_id)
        _QUOTA_TRACKER.record_attempt(model_id, approx_tokens=max(700, len(user_prompt) // 2))
        contents = list(base_contents)

        try:
            finished_with_text = False
            for _ in range(max_tool_steps):
                turn_parts: list[Any] = []
                turn_calls: list[Any] = []
                last_finish_reason = ""

                for chunk in client.models.generate_content_stream(
                    model=model_id,
                    contents=contents,
                    config=types.GenerateContentConfig(
                        system_instruction=system_instruction,
                        temperature=temperature,
                        tools=tool_callables,
                        automatic_function_calling=afc_disabled,
                    ),
                ):
                    cands = getattr(chunk, "candidates", None) or []
                    if not cands:
                        continue
                    fr = _finish_reason_name(cands[0])
                    if fr:
                        last_finish_reason = fr
                    cand_content = getattr(cands[0], "content", None)
                    parts = getattr(cand_content, "parts", None) or []
                    for part in parts:
                        part_text = getattr(part, "text", None)
                        part_fc = getattr(part, "function_call", None)
                        is_thought = bool(getattr(part, "thought", False))
                        if part_text and not is_thought:
                            streamed_chunks.append(part_text)
                            yield {"type": "delta", "text": part_text}
                        if part_fc is not None:
                            turn_calls.append(part_fc)
                        if part_text or part_fc is not None or getattr(part, "thought_signature", None):
                            turn_parts.append(part)

                if not turn_calls:
                    partial_text = "".join(streamed_chunks)
                    full_text = partial_text.strip()
                    used_model = model_id
                    if full_text and "MAX_TOKENS" in last_finish_reason and not exec_state["mutating_action_executed"]:
                        cont_pool = [model_id, *[m for m in candidates if m != model_id]]
                        cont_ok, extra, cont_model = _continue_truncated_response(
                            client=client,
                            types=types,
                            base_turn_contents=contents,
                            partial_text=partial_text,
                            model_candidates=cont_pool,
                            system_instruction=system_instruction,
                            temperature=temperature,
                            task_tier=task_tier,
                        )
                        if cont_ok and extra:
                            streamed_chunks.append(extra)
                            yield {"type": "delta", "text": extra}
                            full_text = "".join(streamed_chunks).strip()
                            used_model = cont_model or model_id

                    if full_text:
                        yield {
                            "type": "done",
                            "result": AiResult(ok=True, text=full_text, mode="gemini", model_used=used_model),
                        }
                        finished_with_text = True
                        return
                    last_category = "empty_response"
                    _log_router_event(model_id, "empty_response", task_tier)
                    break

                if turn_parts:
                    contents.append(types.Content(role="model", parts=turn_parts))

                result_parts = []
                for call in turn_calls:
                    yield {"type": "tool_start", "tool": call.name}
                    output = _execute_tool_call(
                        call=call,
                        tools=tools,
                        side_effects=side_effects,
                        state=exec_state,
                        read_cache=read_cache,
                        model_id=model_id,
                        task_tier=task_tier,
                    )
                    result_parts.append(
                        types.Part.from_function_response(
                            name=call.name,
                            response={"result": output},
                        )
                    )

                contents.append(types.Content(role="user", parts=result_parts))

            # If max_tool_steps were exhausted cleanly via tool calls without a text turn,
            # synthesize one final tool-free response from the fetched tool outputs.
            if not finished_with_text and not streamed_chunks and len(contents) > len(base_contents):
                summary_resp = client.models.generate_content(
                    model=model_id,
                    contents=contents,
                    config=types.GenerateContentConfig(
                        system_instruction=system_instruction,
                        temperature=temperature,
                    ),
                )
                summary_text = _extract_visible_text(summary_resp)
                if summary_text:
                    streamed_chunks.append(summary_text)
                    yield {"type": "delta", "text": summary_text}
                    yield {
                        "type": "done",
                        "result": AiResult(ok=True, text=summary_text, mode="gemini", model_used=model_id),
                    }
                    return
        except Exception as exc:
            category = _classify_exception(exc)
            last_category = category
            _log_router_event(model_id, category, task_tier)
            if category in RETRYABLE_ERROR_CATEGORIES:
                _QUOTA_TRACKER.mark_cooldown(model_id, category)

            if streamed_chunks:
                partial_text = "".join(streamed_chunks)
                if not exec_state["mutating_action_executed"] and category in RETRYABLE_ERROR_CATEGORIES:
                    remaining_models = [m for m in candidates if m != model_id]
                    cont_ok, extra, cont_model = _continue_truncated_response(
                        client=client,
                        types=types,
                        base_turn_contents=contents,
                        partial_text=partial_text,
                        model_candidates=remaining_models,
                        system_instruction=system_instruction,
                        temperature=temperature,
                        task_tier=task_tier,
                    )
                    if cont_ok and extra:
                        streamed_chunks.append(extra)
                        yield {"type": "delta", "text": extra}
                        yield {
                            "type": "done",
                            "result": AiResult(
                                ok=True,
                                text="".join(streamed_chunks).strip(),
                                mode="gemini",
                                model_used=cont_model or model_id,
                            ),
                        }
                        return

                yield {
                    "type": "done",
                    "result": AiResult(
                        ok=False,
                        text=partial_text.strip(),
                        mode="partial_tool_error" if exec_state["mutating_action_executed"] else "interrupted_stream",
                        reason=category,
                        model_used=model_id,
                    ),
                }
                return

            if exec_state["mutating_action_executed"]:
                yield {
                    "type": "done",
                    "result": AiResult(
                        ok=False,
                        text="",
                        mode="partial_tool_error",
                        reason=category,
                        model_used=model_id,
                    ),
                }
                return

            if category in ("auth_error", "invalid_request"):
                yield {
                    "type": "done",
                    "result": AiResult(ok=False, text="", mode=category, reason=category, model_used=model_id),
                }
                return
            if category in RETRYABLE_ERROR_CATEGORIES:
                continue
            yield {
                "type": "done",
                "result": AiResult(ok=False, text="", mode=category, reason=category, model_used=model_id),
            }
            return

    yield {"type": "done", "result": AiResult(ok=False, text="", mode=last_category, reason=last_category)}


_SILENCE_MARKERS = {"", "none", "no_speech", "no speech", "[silence]", "[inaudible]", "[no speech]"}


def _clean_transcript_text(raw_text: str) -> str:
    """Strip common non-speech markers and tidy whitespace from transcription output."""

    cleaned = raw_text.strip()
    if cleaned.lower() in _SILENCE_MARKERS:
        return ""
    return cleaned


def transcribe_audio_with_gemini(
    audio_bytes: bytes,
    mime_type: str = "audio/webm",
    *,
    speaker_role: str = "customer",
) -> AiResult:
    """
    Transcribe short spoken voice input using Gemini voice/multimodal models on v1beta.

    Tries approved candidates in priority order (`gemini-3.5-transcribe`,
    `gemini-transcribe-1`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`), failing
    over at most once per model on transient 429/503/404/timeout responses.
    """

    api_key = get_api_key()
    if not api_key:
        return AiResult(ok=False, text="", mode="unconfigured", reason="GEMINI_API_KEY not set")

    if not audio_bytes:
        return AiResult(ok=False, text="", mode="invalid_request", reason="No recorded audio data provided.")
    if len(audio_bytes) > 3 * 1024 * 1024:
        return AiResult(ok=False, text="", mode="invalid_request", reason="Voice clip is too large (max 3 MB).")

    clean_mime = (mime_type or "audio/webm").split(";", 1)[0].strip().lower()
    if clean_mime in ("video/webm", "video/mp4", "video/ogg"):
        clean_mime = clean_mime.replace("video/", "audio/", 1)
    if not clean_mime.startswith("audio/"):
        return AiResult(ok=False, text="", mode="invalid_request", reason="Only audio MIME types are accepted.")

    candidates = get_voice_candidate_models()
    if all(_QUOTA_TRACKER.pressure_score(m)[0] >= 3 for m in candidates):
        return AiResult(
            ok=False,
            text="",
            mode="quota_exhausted",
            reason="Voice transcription quota limit reached for now. Wait a few seconds or type your message.",
            model_used=candidates[0],
        )

    prompt = (
        (
            "Transcribe the spoken TechWorld store administrator command or business question cleanly into plain text. "
            "Preserve store operations and hardware terms accurately (for example: TechWorld, Riko, restock, "
            "best-selling, visitors, customer attention, revenue, inventory, stock, catalogue, orders, INR, TW- orders, "
            "MacBook, Zenbook, ThinkPad, Nitro, XPS, RTX, SSD, OLED). "
            "Return only the exact spoken words with basic punctuation and no commentary. "
            "If the audio contains only silence, static, or no intelligible human speech, return an empty response "
            "(never guess times like 00:00)."
        )
        if speaker_role == "admin"
        else (
            "Transcribe the spoken TechWorld customer query cleanly into plain text. "
            "Preserve hardware names and specs accurately (for example RTX, OLED, SSD, RAM, MacBook, Zenbook, ThinkPad, INR). "
            "Return only the exact spoken words with basic punctuation and no commentary. "
            "If the audio contains only silence, static, or no intelligible human speech, return an empty response "
            "(never guess times like 00:00)."
        )
    )

    try:
        from google.genai import types

        client = _new_client(api_key, timeout_ms=20_000)
        parts = [
            types.Part.from_text(text=prompt),
            types.Part.from_bytes(data=audio_bytes, mime_type=clean_mime),
        ]
    except Exception as exc:
        _log_router_event(candidates[0], type(exc).__name__, f"transcribe-{speaker_role}")
        return AiResult(ok=False, text="", mode="unavailable", reason=type(exc).__name__)

    last_category = "unavailable"
    saw_empty_response = False
    for model_id in candidates:
        is_dedicated_transcribe = "transcribe" in model_id
        # If the dedicated transcription model already returned silence on a tiny clip,
        # skip multimodal chat fallbacks so pure silence does not hallucinate random text.
        if saw_empty_response and not is_dedicated_transcribe and len(audio_bytes) < 4096:
            break

        _QUOTA_TRACKER.record_attempt(model_id, approx_tokens=1200)
        try:
            response = client.models.generate_content(
                model=model_id,
                contents=parts,
                config=types.GenerateContentConfig(temperature=0.0),
            )
            text = _clean_transcript_text(_extract_visible_text(response))
            if not text:
                saw_empty_response = True
                last_category = "empty_response"
                _log_router_event(model_id, "empty_response", f"transcribe-{speaker_role}")
                if len(audio_bytes) < 1024:
                    break
                continue
            _log_router_event(model_id, "ok", f"transcribe-{speaker_role}")
            return AiResult(ok=True, text=text, mode="gemini", model_used=model_id)
        except Exception as exc:
            category = _classify_exception(exc)
            last_category = category
            _log_router_event(model_id, category, f"transcribe-{speaker_role}")
            if category in ("auth_error", "invalid_request"):
                return AiResult(ok=False, text="", mode=category, reason=category, model_used=model_id)
            if category in RETRYABLE_ERROR_CATEGORIES:
                _QUOTA_TRACKER.mark_cooldown(model_id, category)
                continue
            return AiResult(ok=False, text="", mode=category, reason=category, model_used=model_id)

    reason = (
        "No clear speech was detected in the recording."
        if last_category == "empty_response" or saw_empty_response
        else last_category
    )
    return AiResult(
        ok=False,
        text="",
        mode="empty_response" if reason != last_category else last_category,
        reason=reason,
        model_used=candidates[-1] if candidates else DEFAULT_TRANSCRIBE_MODEL,
    )


def decode_and_transcribe_base64(
    data_base64: str,
    mime_type: str,
    *,
    speaker_role: str = "customer",
) -> tuple[int, dict[str, str] | str]:
    """
    Decode base64-encoded audio and convert speech into words via Gemini voice models.

    Returns `(200, payload_dict)` on success or `(http_status_code, detail_message)` on error.
    """

    raw_b64 = (data_base64 or "").strip()
    if "," in raw_b64 and raw_b64.lower().startswith("data:"):
        raw_b64 = raw_b64.split(",", 1)[1]
    try:
        audio_bytes = base64.b64decode(raw_b64, validate=True)
    except (binascii.Error, ValueError):
        return 400, "Invalid base64 audio recording."

    result = transcribe_audio_with_gemini(
        audio_bytes,
        mime_type,
        speaker_role=speaker_role,
    )
    if result.ok:
        return 200, {"text": result.text, "model": result.model_used, "mode": result.mode}

    if result.mode == "quota_exhausted":
        return 429, result.reason
    if result.mode in ("invalid_request", "empty_response"):
        return 400, result.reason
    return 503, "Voice transcription is temporarily unavailable. Please try again or type your message."


def get_router_diagnostics() -> dict[str, Any]:
    """Return a sanitized summary of configured model pools and local quota estimates."""

    return {
        "configured": is_ai_configured(),
        "routine_models": get_candidate_models("routine"),
        "complex_models": get_candidate_models("complex", require_tools=True),
        "voice_models": get_voice_candidate_models(),
        "transcribe_model": _normalize_model_id(
            os.getenv("GEMINI_TRANSCRIBE_MODEL", DEFAULT_TRANSCRIBE_MODEL)
        ).lower(),
        "local_estimates": _QUOTA_TRACKER.snapshot(),
    }
