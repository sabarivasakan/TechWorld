"""
test_voice.py — unit & API tests for Gemini speech-to-text routing and endpoints.
"""

import base64
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from app.services import ai_client


def test_voice_candidate_models_filter_and_cooldown(monkeypatch):
    monkeypatch.setenv(
        "GEMINI_VOICE_MODELS",
        "gemini-3.5-transcribe,gemini-3.1-flash-tts-preview,gemini-4-live,gemini-transcribe-1,gemini-3.5-flash-lite",
    )
    monkeypatch.delenv("GEMINI_TRANSCRIBE_MODEL", raising=False)
    models = ai_client.get_voice_candidate_models()
    assert models == [
        "gemini-3.5-transcribe",
        "gemini-transcribe-1",
        "gemini-3.5-flash-lite",
    ]


def test_transcribe_audio_fails_over_on_quota_or_unavailable(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key-for-unit")
    monkeypatch.setenv(
        "GEMINI_VOICE_MODELS",
        "gemini-3.5-transcribe,gemini-transcribe-1,gemini-3.5-flash-lite",
    )
    called: list[str] = []

    class FakeModels:
        def generate_content(self, *, model, contents, config):
            called.append(model)
            if model == "gemini-3.5-transcribe":
                err = RuntimeError("429 RESOURCE_EXHAUSTED")
                err.code = 429  # type: ignore[attr-defined]
                raise err

            class Part:
                text = "Show me gaming laptops under 90000 rupees."
                thought = False

            class Content:
                parts = [Part()]

            class Cand:
                content = Content()

            class Resp:
                candidates = [Cand()]

            return Resp()

    class FakeClient:
        models = FakeModels()

    monkeypatch.setattr(ai_client, "_new_client", lambda key, timeout_ms=20000: FakeClient())
    ai_client._QUOTA_TRACKER._cooldown_until.clear()

    res = ai_client.transcribe_audio_with_gemini(
        b"fake-audio-bytes",
        "audio/webm;codecs=opus",
        speaker_role="customer",
    )
    assert res.ok is True
    assert res.model_used == "gemini-transcribe-1"
    assert res.text == "Show me gaming laptops under 90000 rupees."
    assert called == ["gemini-3.5-transcribe", "gemini-transcribe-1"]


def test_customer_and_admin_transcribe_endpoints(monkeypatch, tmp_path):
    monkeypatch.setenv("ADMIN_USERNAME", "admin")
    monkeypatch.setenv("ADMIN_PASSWORD", "secret-pass")

    monkeypatch.setattr(
        ai_client,
        "transcribe_audio_with_gemini",
        lambda raw, mime, speaker_role="customer": ai_client.AiResult(
            ok=True,
            text="ASUS Zenbook 14 OLED" if speaker_role == "customer" else "Check stock for p01",
            mode="gemini",
            model_used="gemini-3.5-transcribe",
        ),
    )

    sample_b64 = base64.b64encode(b"webm-audio-sample").decode("ascii")
    with TestClient(app) as client:
        # Customer endpoint works without admin credentials
        r_user = client.post(
            "/api/user/transcribe-audio",
            json={"mime_type": "audio/webm", "data_base64": sample_b64},
        )
        assert r_user.status_code == 200, r_user.text
        assert r_user.json()["text"] == "ASUS Zenbook 14 OLED"
        assert r_user.json()["model"] == "gemini-3.5-transcribe"

        # Invalid base64 rejected cleanly
        r_bad = client.post(
            "/api/user/transcribe-audio",
            json={"mime_type": "audio/webm", "data_base64": "!!!not-base64!!!"},
        )
        assert r_bad.status_code == 400

        # Admin endpoint denies unauthenticated users
        r_admin_unauth = client.post(
            "/api/admin/transcribe-audio",
            json={"mime_type": "audio/webm", "data_base64": sample_b64},
        )
        assert r_admin_unauth.status_code == 401


def test_transcribe_normalizes_video_webm_and_fails_over_on_empty_response(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key-for-unit")
    monkeypatch.setenv(
        "GEMINI_VOICE_MODELS",
        "gemini-3.5-transcribe,gemini-transcribe-1,gemini-3.5-flash-lite",
    )
    ai_client._QUOTA_TRACKER._cooldown_until.clear()
    seen_models: list[str] = []

    class FakeModels:
        def generate_content(self, *, model, contents, config):
            seen_models.append(model)

            class Part:
                thought = False
                text = "" if model == "gemini-3.5-transcribe" else "Check Acer Nitro V 15 stock."

            class Content:
                parts = [Part()]

            class Cand:
                content = Content()

            class Resp:
                candidates = [Cand()]

            return Resp()

    class FakeClient:
        models = FakeModels()

    monkeypatch.setattr(ai_client, "_new_client", lambda key, timeout_ms=20000: FakeClient())

    res = ai_client.transcribe_audio_with_gemini(
        b"x" * 5000,
        "video/webm;codecs=opus",
        speaker_role="admin",
    )
    assert res.ok is True
    assert res.model_used == "gemini-transcribe-1"
    assert res.text == "Check Acer Nitro V 15 stock."
    assert seen_models == ["gemini-3.5-transcribe", "gemini-transcribe-1"]

