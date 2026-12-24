"""Non-destructive, privacy-safe computer readiness diagnostics (`check my computer`).

Probes capture, display geometry, focus/accessibility, pointer bounds, and
voice/STT readiness without recording screenshots, window titles, or secrets.
"""

from __future__ import annotations

import re
import sys
from dataclasses import asdict, dataclass
from typing import Any, Callable


def diagnostics_command(text: str) -> str | None:
    cleaned = " ".join(text.strip().rstrip(".!?").split()).lower()
    if cleaned == "check my computer":
        return "check"
    if re.match(r"^check my computer\b", cleaned):
        return "invalid"
    return None


@dataclass(frozen=True)
class CheckRow:
    name: str
    ok: bool
    detail: str
    skipped: bool = False

    def to_dict(self) -> dict[str, Any]:
        d: dict[str, Any] = {"name": self.name, "ok": self.ok, "detail": self.detail}
        if self.skipped:
            d["skipped"] = True
        return d


def _probe(fn: Callable[[], Any] | None) -> Any:
    if fn is None:
        return None
    try:
        return fn()
    except Exception:
        return None


def run_computer_check(
    *,
    platform: str = sys.platform,
    restricted: bool = False,
    permissions: dict[str, str] | None = None,
    capture_probe: Callable[[], bool] | None = None,
    display_probe: Callable[[], dict[str, Any] | None] | None = None,
    focus_probe: Callable[[], bool] | None = None,
    pointer_probe: Callable[[], dict[str, float] | None] | None = None,
    voice_mode: str = "local",
    speech_probe: Callable[[], bool] | None = None,
) -> list[CheckRow]:
    """Run readiness probes and return structured, redacted CheckRow results."""
    perms = permissions or {"screen": "ready", "input": "ready", "mic": "ready"}
    ready_states = {"ready", "test"}
    rows: list[CheckRow] = []

    if restricted:
        rows.append(CheckRow("Screen capture", False, "Private mode is active. Full-screen test skipped.", skipped=True))
    elif perms.get("screen") in ready_states and bool(_probe(capture_probe)):
        rows.append(CheckRow("Screen capture", True, "The test picture was discarded."))
    else:
        msg = (
            "Screen Dive could not capture the screen. Check screen access in OS Settings."
            if platform.startswith("win")
            else "Turn on Screen Recording access and reopen Screen Dive."
        )
        rows.append(CheckRow("Screen capture", False, msg))

    mon = _probe(display_probe)
    if isinstance(mon, dict):
        x, y, w, h, scale = mon.get("x"), mon.get("y"), mon.get("width"), mon.get("height"), mon.get("scale", 1.0)
        valid_mon = all(isinstance(v, (int, float)) for v in (x, y, w, h, scale)) and w > 0 and h > 0 and scale > 0
    else:
        valid_mon = False
        x = y = w = h = scale = 0
    rows.append(
        CheckRow(
            "Display",
            valid_mon,
            f"{int(w)} x {int(h)} ({round(float(scale) * 100)}%)" if valid_mon else "No active display geometry found.",
        )
    )

    if perms.get("input") in ready_states and focus_probe is None:
        rows.append(CheckRow("Keyboard focus", False, "This desktop cannot report keyboard focus.", skipped=True))
    elif perms.get("input") in ready_states and bool(_probe(focus_probe)):
        rows.append(CheckRow("Keyboard focus", True, "The active window was identified."))
    else:
        rows.append(CheckRow("Keyboard focus", False, "Check Accessibility / input access and focus a window."))

    pt = _probe(pointer_probe)
    pt_ok = (
        valid_mon
        and isinstance(pt, dict)
        and isinstance(pt.get("x"), (int, float))
        and isinstance(pt.get("y"), (int, float))
        and x <= pt["x"] < x + w
        and y <= pt["y"] < y + h
    )
    rows.append(
        CheckRow(
            "Pointer",
            pt_ok,
            "Position checked without clicking." if pt_ok else "Move the pointer onto the selected display.",
        )
    )

    if voice_mode == "off":
        rows.append(CheckRow("Voice", True, "Voice is off."))
    elif perms.get("mic") not in ready_states:
        rows.append(CheckRow("Voice", False, "Check microphone access."))
    elif voice_mode == "remote":
        rows.append(CheckRow("Voice", True, "Online voice was not tested."))
    elif bool(_probe(speech_probe)):
        rows.append(CheckRow("Voice", True, "Local speech recognition is ready."))
    else:
        rows.append(CheckRow("Voice", False, "Local speech model is not installed or failed to respond."))

    return rows


def format_check_report(rows: list[CheckRow]) -> str:
    lines = []
    for r in rows:
        tag = "SKIP" if r.skipped else ("OK" if r.ok else "FAIL")
        lines.append(f"[{tag}] {r.name}: {r.detail}")
    return "\n".join(lines)


def rows_to_dicts(rows: list[CheckRow]) -> list[dict[str, Any]]:
    return [r.to_dict() for r in rows]
