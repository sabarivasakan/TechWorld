"""
test_riko_business.py — tests for Riko's grounded business analytics tool,
stream interruption recovery, and customer/admin authorization separation.
"""

import shutil
import sqlite3

from fastapi.testclient import TestClient

from app import database
from app.main import app
from app.routers import admin as admin_router
from app.services import ai_client, riko_assistant


def test_get_business_performance_reads_real_sqlite_metrics(tmp_path):
    """Ensure business metrics come strictly from actual SQLite orders, inventory, and comments."""

    test_db = tmp_path / "techworld_copy.db"
    shutil.copy2(database.BUNDLED_DB_PATH, test_db)
    conn = sqlite3.connect(str(test_db))
    conn.row_factory = sqlite3.Row
    try:
        tools = riko_assistant._build_riko_tools(conn, "adm-test", {"pending_action": None})
        perf = tools["get_business_performance"](focus="overview", limit=6)

        assert perf["summary"]["active_orders"] >= 1
        assert perf["summary"]["total_units_sold"] >= 1
        assert perf["summary"]["total_revenue_inr"] > 0

        top_names = [p["name"] for p in perf["top_selling_products"]]
        assert any("ASUS Zenbook 14 OLED" in name for name in top_names)
        assert any("Acer Nitro V 15" in name for name in top_names)
        assert all("ROG Zephyrus" not in name and "MacBook Pro" not in name for name in top_names)

        restock_ids = {p["product_id"] for p in perf["restock_priorities"]}
        # Seeded low-stock sellers (e.g. p07 MacBook Air M3 / p12 Acer Nitro V 15) must surface here
        assert restock_ids & {"p07", "p12"}
        assert "not stored in TechWorld" in perf["telemetry_note"]
    finally:
        conn.close()


def test_stream_gemini_with_tools_continues_cleanly_after_mid_stream_error(monkeypatch):
    """
    When an SSE stream raises a transient 503 after yielding a fragment,
    stream_gemini_with_tools must continue seamlessly on a healthy model without
    losing the partial output or returning a cut-off sentence.
    """

    monkeypatch.setenv("GEMINI_API_KEY", "unit-test-key")
    monkeypatch.setenv("GEMINI_ROUTINE_MODELS", "gemini-3.5-flash-lite,gemini-3.1-flash-lite")
    ai_client._QUOTA_TRACKER._cooldown_until.clear()

    tool_calls_made = 0

    def get_store_summary():
        nonlocal tool_calls_made
        tool_calls_made += 1
        return {"total_orders": 5, "total_revenue_inr": 500000}

    class FakeChunk:
        def __init__(self, text=None, fc=None, finish_reason=None):
            class Part:
                def __init__(self):
                    self.text = text
                    self.function_call = fc
                    self.thought = False
                    self.thought_signature = None

            class Content:
                parts = [Part()]

            class Cand:
                content = Content()

            Cand.finish_reason = finish_reason
            self.candidates = [Cand()]

    class FakeFunctionCall:
        name = "get_store_summary"
        args = {}

    class FakeModels:
        def __init__(self):
            self.turn = 0

        def generate_content_stream(self, *, model, contents, config):
            self.turn += 1
            if self.turn == 1:
                yield FakeChunk(fc=FakeFunctionCall())
                return
            yield FakeChunk(text="Top seller is ASUS Zenbook 14 OLED drivi")
            err = RuntimeError("503 UNAVAILABLE mid-stream")
            err.code = 503  # type: ignore[attr-defined]
            raise err

        def generate_content(self, *, model, contents, config):
            class Part:
                text = "drivi" + "ng ₹3,74,970 across 3 units sold."
                thought = False

            class Content:
                parts = [Part()]

            class Cand:
                content = Content()
                finish_reason = "STOP"

            class Resp:
                candidates = [Cand()]

            return Resp()

    class FakeClient:
        models = FakeModels()

    monkeypatch.setattr(ai_client, "_new_client", lambda key, timeout_ms=45000: FakeClient())

    events = list(
        ai_client.stream_gemini_with_tools(
            system_instruction="Be concise.",
            user_prompt="What sells best?",
            tools={"get_store_summary": get_store_summary},
            task_tier="routine",
        )
    )

    deltas = [ev["text"] for ev in events if ev["type"] == "delta"]
    done_ev = next(ev for ev in events if ev["type"] == "done")
    combined = "".join(deltas)

    assert tool_calls_made == 1
    assert done_ev["result"].ok is True
    assert done_ev["result"].model_used == "gemini-3.1-flash-lite"
    assert "Top seller is ASUS Zenbook 14 OLED driving ₹3,74,970 across 3 units sold." == combined


def test_stream_gemini_with_tools_continues_on_max_tokens_and_guards_propose(monkeypatch):
    """
    If a stream terminates cleanly with finish_reason=MAX_TOKENS, it completes via
    continuation without re-running already-staged `propose_*` tools.
    """

    monkeypatch.setenv("GEMINI_API_KEY", "unit-test-key")
    monkeypatch.setenv("GEMINI_ROUTINE_MODELS", "gemini-3.5-flash-lite,gemini-3.1-flash-lite")
    ai_client._QUOTA_TRACKER._cooldown_until.clear()

    propose_calls = 0

    def propose_stock_check():
        nonlocal propose_calls
        propose_calls += 1
        return {"status": "pending_confirmation", "summary": "Confirm update"}

    class FakeChunk:
        def __init__(self, text=None, finish_reason=None):
            class Part:
                def __init__(self):
                    self.text = text
                    self.function_call = None
                    self.thought = False
                    self.thought_signature = None

            class Content:
                parts = [Part()]

            class Cand:
                content = Content()

            Cand.finish_reason = finish_reason
            self.candidates = [Cand()]

    class FakeModels:
        def generate_content_stream(self, *, model, contents, config):
            yield FakeChunk(text="Priority restock: Acer Nitro V 15 has 2", finish_reason="MAX_TOKENS")

        def generate_content(self, *, model, contents, config):
            class Part:
                text = " units left in stock."
                thought = False

            class Content:
                parts = [Part()]

            class Cand:
                content = Content()
                finish_reason = "STOP"

            class Resp:
                candidates = [Cand()]

            return Resp()

    class FakeClient:
        models = FakeModels()

    monkeypatch.setattr(ai_client, "_new_client", lambda key, timeout_ms=45000: FakeClient())

    events = list(
        ai_client.stream_gemini_with_tools(
            system_instruction="Be concise.",
            user_prompt="What to restock?",
            tools={"propose_stock_check": propose_stock_check},
            task_tier="routine",
        )
    )
    done_ev = next(ev for ev in events if ev["type"] == "done")
    assert done_ev["result"].ok is True
    assert done_ev["result"].text == "Priority restock: Acer Nitro V 15 has 2 units left in stock."
    assert propose_calls == 0


def test_admin_stream_requires_admin_auth_and_rejects_unauthenticated():
    with TestClient(app) as client:
        unauth = client.post("/api/admin/assistant/stream", json={"message": "What sells most?", "history": []})
        assert unauth.status_code == 401


def test_admin_stream_endpoint_closes_sqlite_cleanly_across_threads(monkeypatch, tmp_path):
    """Ensure /api/admin/assistant/stream executes without SQLite same-thread close errors."""

    tmp_db = tmp_path / "stream_test.db"
    shutil.copy2(database.BUNDLED_DB_PATH, tmp_db)
    monkeypatch.setattr(database, "DB_PATH", tmp_db)
    monkeypatch.setattr(admin_router, "DB_PATH", tmp_db)
    monkeypatch.setattr(admin_router, "ADMIN_USERNAME", "unit-admin")
    monkeypatch.setattr(admin_router, "ADMIN_PASSWORD", "unit-secret")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)

    with TestClient(app) as client:
        login = client.post("/api/admin/login", json={"username": "unit-admin", "password": "unit-secret"})
        assert login.status_code == 200
        token = login.json()["token"]

        with client.stream(
            "POST",
            "/api/admin/assistant/stream",
            headers={"Authorization": f"Bearer {token}"},
            json={"message": "What products sell most and need restock?", "history": []},
        ) as resp:
            assert resp.status_code == 200
            raw = resp.read().decode("utf-8")

    assert "event: done" in raw
    assert "Top Selling Products" in raw

