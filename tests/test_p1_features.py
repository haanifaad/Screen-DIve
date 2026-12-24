"""Offline tests for Priority 1 features: numbers, workflow assertions/learning,
screen recording, diagnostics, and resource-aware local model management."""

from __future__ import annotations

import asyncio
import hashlib
import io
from pathlib import Path
from unittest.mock import AsyncMock

import httpx
import pytest
from PIL import Image

from screendive import diagnostics, local_models, numbers, record
from screendive.commands import Command
from screendive.config import Config
from screendive.elements import parse_table
from screendive.server.session import Session
from screendive.tasks.learning import WorkflowLesson, learning_command
from screendive.tasks.routines import RoutineError, Step


def _sample_table():
    return parse_table(
        {
            "table": "t1",
            "frame_seq": 1,
            "frame": [1280, 800],
            "elements": [
                {"n": 1, "role": "AXButton", "title": "Save", "x": 100, "y": 100, "w": 80, "h": 30},
                {
                    "n": 2,
                    "role": "AXCheckBox",
                    "title": "Auto-save",
                    "x": 100,
                    "y": 160,
                    "w": 120,
                    "h": 24,
                    "states": ["checked"],
                },
                {
                    "n": 3,
                    "role": "AXSecureTextField",
                    "title": "Password",
                    "x": 100,
                    "y": 220,
                    "w": 200,
                    "h": 28,
                    "states": ["selected"],
                },
            ],
        }
    )


def test_elements_preserve_states_and_strip_from_secure_fields():
    table = _sample_table()
    assert table.get(2)["states"] == ["checked"]
    assert "states" not in table.get(3)


def test_number_commands_and_session():
    assert numbers.parse_number_command("show numbers") == "show"
    assert numbers.parse_number_command("hide the numbers") == "hide"
    assert numbers.parse_number_command("click 2") == 2
    assert numbers.parse_number_command("click number twelve") == 12
    assert numbers.parse_number_command("click three dots", active=False) is None
    assert numbers.parse_number_command("click 99", active=True) == 0

    sess = numbers.NumberSession()
    badges, lines = sess.show(_sample_table())
    assert len(badges) == 2  # secure field is not in ACTIONABLE buttons? wait: AXSecureTextField is in ACTIONABLE
    assert sess.active
    assert sess.resolve(1) == "press #1"
    assert sess.hide() == ["clear"]
    assert not sess.active


def test_routine_expect_and_wait_steps():
    table = _sample_table()
    step_ok = Step.read({"action": "expect", "role": "AXCheckBox", "label": "Auto-save", "state": "checked"}, "check")
    assert step_ok.check_state(table) is True

    step_fail = Step.read({"action": "expect", "role": "AXCheckBox", "label": "Auto-save", "state": "unchecked"}, "check")
    assert step_fail.check_state(table) is False

    wait_step = Step.read({"action": "wait"}, "wait")
    assert wait_step.payload() == {"action": "wait"}

    with pytest.raises(RoutineError):
        Step.read({"action": "expect", "role": "AXCheckBox", "label": "Auto-save", "state": "bogus"}, "check")


def test_workflow_learning_scrubs_secrets_and_coordinates():
    assert learning_command("learn workflow Daily Check") == {"action": "learn", "name": "daily-check"}
    assert learning_command("review workflow") == {"action": "review"}
    assert learning_command("cancel workflow") == {"action": "cancel"}

    lesson = WorkflowLesson("daily-check")
    assert lesson.record_command(Command("el_press", {"table": "t1", "n": 1}, "press #1"))
    assert lesson.record_command(Command("el_type", {"table": "t1", "n": 2, "text": "supersecret"}, 'type #2 "supersecret"'))
    assert lesson.record_command(Command("wait", {"ms": 500}, "wait 500"))
    draft = lesson.draft()
    assert draft == {"name": "daily-check", "lines": ["press {{control}}", "type {{text}}", "wait"]}
    assert "supersecret" not in str(draft)


def test_screen_recording_webp_fallback(tmp_path: Path):
    assert record.parse_record_command("record") == record.DEFAULT_SECONDS
    assert record.parse_record_command("record 3") == 3
    assert record.parse_record_command("record 99") == 0

    buf = io.BytesIO()
    Image.new("RGB", (64, 64), color=(10, 20, 30)).save(buf, format="JPEG")
    jpg = buf.getvalue()

    res = record.save_frames([jpg, jpg], fps=4, out_dir=tmp_path)
    assert res.path.exists()
    assert res.frames == 2


def test_diagnostics_check():
    assert diagnostics.diagnostics_command("check my computer") == "check"
    rows = diagnostics.run_computer_check(
        capture_probe=lambda: True,
        display_probe=lambda: {"x": 0, "y": 0, "width": 1920, "height": 1080, "scale": 1.0},
        focus_probe=lambda: True,
        pointer_probe=lambda: {"x": 100, "y": 100},
        voice_mode="local",
        speech_probe=lambda: True,
    )
    assert all(r.ok for r in rows)
    assert "Screen capture" in diagnostics.format_check_report(rows)


def test_local_model_preflight_and_verified_install(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    fail_ram = local_models.preflight_check("qwen3-vl:2b", tmp_path, ram_bytes=4 * 1024**3, disk_bytes=20 * 10**9)
    assert not fail_ram.ok

    fail_disk = local_models.preflight_check("qwen3-vl:2b", tmp_path, ram_bytes=16 * 1024**3, disk_bytes=1 * 10**9)
    assert not fail_disk.ok

    ok_pre = local_models.preflight_check("qwen3-vl:2b", tmp_path, ram_bytes=16 * 1024**3, disk_bytes=20 * 10**9)
    assert ok_pre.ok

    payload = b"hello-gguf-bytes"
    digest = hashlib.sha256(payload).hexdigest()
    tiny_model = local_models.LocalVisionModel(
        spec="tiny:test",
        folder="tiny-test",
        min_ram_gb=1,
        min_disk_gb=0.001,
        files=(local_models.LocalVisionFile("model.gguf", "https://example.test/model.gguf", len(payload), digest),),
    )
    monkeypatch.setitem(local_models.VISION_MODELS, "tiny:test", tiny_model)

    transport = httpx.MockTransport(lambda request: httpx.Response(200, content=payload))
    with httpx.Client(transport=transport) as client:
        out = local_models.install_vision_model(
            "tiny:test", tmp_path, client=client, ram_bytes=8 * 1024**3, disk_bytes=10 * 10**9
        )
    assert (out / "model.gguf").read_bytes() == payload
    assert local_models.is_installed("tiny:test", tmp_path)


def test_session_local_p1_commands():
    async def run():
        session = Session(Config())
        session.emit = AsyncMock()
        try:
            await session.start("check my computer", user=True)
            await session.job
            say_calls = [c for c in session.emit.await_args_list if c.args and c.args[0] == "say"]
            assert any("Screen capture" in c.kwargs.get("text", "") for c in say_calls)

            await session.start("learn workflow daily", user=True)
            await session.job
            assert session.lesson is not None
            assert session.lesson.name == "daily"

            await session.start("cancel workflow", user=True)
            await session.job
            assert session.lesson is None

            session.elements.put(_sample_table())
            await session.start("show numbers", user=True)
            await session.job
            assert session.numbers.active
            assert session.numbers.resolve(1) == "press #1"

            await session.start("hide numbers", user=True)
            await session.job
            assert not session.numbers.active
        finally:
            await session.close()

    asyncio.run(run())
