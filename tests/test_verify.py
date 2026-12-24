"""Unit tests for deterministic post-action verification, cycle detection, and shell verb tokenization."""

from __future__ import annotations

import asyncio
import io
import json

from PIL import Image

from screendive.brain.verify import CycleDetector, frame_digest, state_fingerprint, table_digest, verify_action_effect
from screendive.commands import Command
from screendive.elements import parse_table
from screendive.safety.shell_deny import extract_shell_verbs
from screendive.types import Frame


def _png_bytes(color: tuple[int, int, int]) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (64, 64), color).save(buf, format="JPEG")
    return buf.getvalue()


def _table(title: str = "Submit", enabled: bool = True, value: str = ""):
    return parse_table(
        {
            "table": "t1",
            "frame_seq": 1,
            "frame": [100, 100],
            "elements": [
                {
                    "n": 1,
                    "role": "button",
                    "title": title,
                    "value": value,
                    "enabled": enabled,
                    "x": 10,
                    "y": 10,
                    "w": 30,
                    "h": 20,
                }
            ],
        }
    )


def test_verify_action_effect_detects_ui_focus_screen_and_noop():
    f1 = Frame(jpeg=_png_bytes((20, 20, 20)), width=64, height=64, t=1.0)
    f2 = Frame(jpeg=_png_bytes((220, 220, 220)), width=64, height=64, t=2.0)
    t1 = _table("Submit")
    t2 = _table("Submitted")
    click = Command("click", {"x": 20, "y": 20}, "click 20 20")
    say = Command("say", {"text": "hi"}, 'say "hi"')

    assert verify_action_effect(f1, f1, t1, t1, say).reason == "non_mutating"
    assert not verify_action_effect(f1, f1, t1, t1, click).changed
    assert verify_action_effect(f1, f1, t1, t2, click).reason == "ui_tree"
    assert verify_action_effect(f1, f2, t1, t1, click).reason == "screen"
    assert verify_action_effect(f1, f1, t1, t1, click, focus_before={"role": "button"}, focus_after={"role": "field"}).reason == "focus"


def test_frame_and_table_digest_handle_stub_and_none():
    assert frame_digest(None) == "none"
    stub = Frame(jpeg=b"not-a-jpeg-123", width=10, height=10, t=0.0)
    assert frame_digest(stub) != "none"
    assert table_digest(None) != ""
    assert state_fingerprint(stub, _table())[0] == frame_digest(stub)


def test_cycle_detector_warns_then_stops_oscillating_loop():
    cd = CycleDetector()
    sig_a = ("screenA", "uiA")
    sig_b = ("screenB", "uiB")

    assert cd.record(sig_a, ["click 10 10"], moved=False).kind == "none"
    assert cd.record(sig_b, ["click 20 20"], moved=False).kind == "none"
    w = cd.record(sig_a, ["click 10 10"], moved=False)
    assert w.kind == "warn"
    s = cd.record(sig_b, ["click 20 20"], moved=False)
    assert s.kind == "stuck" and "oscillating" in s.message


def test_cycle_detector_resets_when_screen_moves():
    cd = CycleDetector()
    sig_a = ("screenA", "uiA")
    sig_b = ("screenB", "uiB")

    cd.record(sig_a, ["click 10 10"], moved=False)
    cd.record(sig_b, ["click 20 20"], moved=False)
    # Screen moved on turn 3 -> resets history
    assert cd.record(sig_a, ["click 10 10"], moved=True).kind == "none"
    assert cd.record(sig_b, ["click 20 20"], moved=False).kind == "none"


def test_extract_shell_verbs_respects_quotes_and_separators():
    assert extract_shell_verbs('echo hello | grep world; "C:\\Windows\\System32\\cmd.exe" /c del x') == [
        "echo",
        "grep",
        "c:\\windows\\system32\\cmd.exe",
    ]
    assert extract_shell_verbs("FOO=bar python3 script.py && rm -rf /tmp/x") == ["python3", "rm"]


def test_brain_stops_oscillating_two_turn_cycle():
    from tests.test_brain import _live

    brain, provider, _, _ = _live(
        ["click 10 10\n", "click 20 20\n", "click 10 10\n", "click 20 20\n", 'done "unreachable"\n'],
        max_turns=6,
    )
    result = asyncio.run(brain.run("open settings"))
    assert result.status == "stuck"
    assert result.turns == 4
    assert "oscillating" in (result.error or "")
    assert len(provider.calls) == 4


def test_parse_table_ranks_interactive_and_open_layer_elements_above_static_overflow():
    els = [
        {"n": i, "role": "text", "title": f"Static {i}", "x": 10, "y": 10, "w": 50, "h": 20}
        for i in range(1, 160)
    ]
    els.append({"n": 200, "role": "button", "title": "Submit", "x": 10, "y": 10, "w": 80, "h": 30})
    els.append(
        {"n": 201, "role": "menuitem", "title": "Confirm", "layer": "menu", "x": 10, "y": 10, "w": 80, "h": 30}
    )
    table = parse_table({"table": "ranked", "frame_seq": 1, "frame": [800, 600], "elements": els})
    assert len(table) == 150
    assert table.truncated is True
    assert 200 in table.elements
    assert 201 in table.elements


def test_background_no_change_feedback_mentions_background_mode():
    from tests.test_brain import _live

    brain, provider, _, _ = _live(
        ["click 100 100\n", 'done "ok"\n'],
        background=True,
        early_done_threshold=None,
        verify_done=False,
    )
    result = asyncio.run(brain.run("click button"))
    assert len(provider.calls) == 2
    assert "Background mode" in provider.calls[1]["messages"][1].content
    assert "press #N / type #N" in provider.calls[1]["messages"][1].content
