"""Deterministic post-action verification and state-hash cycle detection.

Provides zero-VLM checks to detect silent no-ops (e.g. background window
messages ignored by Electron/WinUI3 apps) and oscillating action loops
(`A -> B -> A -> B` with unchanged UI state).
"""

from __future__ import annotations

import hashlib
import io
from dataclasses import dataclass
from typing import Sequence

from PIL import Image, UnidentifiedImageError

from ..commands import MUTATING, Command
from ..elements import ElementTable
from ..types import Frame

_DIGEST_SIZE = (32, 20)


@dataclass(frozen=True)
class ActionCheck:
    """Result of comparing pre- and post-action UI/screen state."""

    changed: bool
    reason: str  # "ui_tree" | "focus" | "screen" | "none" | "non_mutating"


@dataclass(frozen=True)
class CycleStatus:
    """Result of checking recent turn actions against state fingerprints."""

    kind: str  # "none" | "warn" | "stuck"
    message: str = ""


def frame_digest(frame: Frame | None) -> str:
    """Fast perceptual digest of a frame; falls back to raw byte hash for stub frames."""
    if frame is None or not frame.jpeg:
        return "none"
    try:
        with Image.open(io.BytesIO(frame.jpeg)) as img:
            thumb = img.convert("L").resize(_DIGEST_SIZE, Image.Resampling.BILINEAR)
            return hashlib.blake2b(thumb.tobytes(), digest_size=12).hexdigest()
    except (UnidentifiedImageError, OSError, ValueError):
        return hashlib.blake2b(frame.jpeg, digest_size=12).hexdigest()


def table_digest(table: ElementTable | None, focus: dict | None = None) -> str:
    """Deterministic digest of the accessibility element table and focused control."""
    h = hashlib.blake2b(digest_size=12)
    if table is not None:
        for n in sorted(table.elements):
            el = table.elements[n]
            sig = (
                f"{n}:{el.get('role','')}:{el.get('title','')}:{el.get('label','')}:"
                f"{el.get('value','')}:{el.get('enabled', True)}:"
                f"{el.get('x',0)},{el.get('y',0)},{el.get('w',0)},{el.get('h',0)};"
            )
            h.update(sig.encode("utf-8", errors="replace"))
    if focus is not None:
        fsig = f"F:{focus.get('role','')}:{focus.get('title','')}:{focus.get('value','')}"
        h.update(fsig.encode("utf-8", errors="replace"))
    return h.hexdigest()


def state_fingerprint(
    frame: Frame | None,
    table: ElementTable | None = None,
    focus: dict | None = None,
) -> tuple[str, str]:
    """Return `(screen_digest, ui_digest)` for the current observation."""
    return frame_digest(frame), table_digest(table, focus)


def verify_action_effect(
    before_frame: Frame | None,
    after_frame: Frame | None,
    before_table: ElementTable | None,
    after_table: ElementTable | None,
    cmd: Command,
    *,
    focus_before: dict | None = None,
    focus_after: dict | None = None,
) -> ActionCheck:
    """Deterministically check whether a mutating command had any observable effect."""
    if cmd.verb not in MUTATING:
        return ActionCheck(True, "non_mutating")
    if focus_before != focus_after and (focus_before is not None or focus_after is not None):
        return ActionCheck(True, "focus")
    if before_table is not None and after_table is not None:
        if table_digest(before_table) != table_digest(after_table):
            return ActionCheck(True, "ui_tree")
    if before_frame is not None and after_frame is not None:
        if frame_digest(before_frame) != frame_digest(after_frame):
            return ActionCheck(True, "screen")
    return ActionCheck(False, "none")


class CycleDetector:
    """Detects oscillating 2-step action cycles (`A -> B -> A -> B`) on unchanged state."""

    def __init__(self, max_history: int = 8) -> None:
        self._history: list[tuple[tuple[str, str], tuple[str, ...]]] = []
        self._max_history = max_history

    def reset(self) -> None:
        self._history.clear()

    def record(
        self,
        state_sig: tuple[str, str],
        actions: Sequence[str],
        *,
        moved: bool,
    ) -> CycleStatus:
        """Record a turn's state + actions and report if an oscillating cycle formed."""
        act_key = tuple(actions)
        if not act_key:
            return CycleStatus("none")
        if moved:
            # Screen progressed; clear stale cycle history before recording this turn.
            self._history.clear()
        self._history.append((state_sig, act_key))
        if len(self._history) > self._max_history:
            self._history = self._history[-self._max_history :]

        if len(self._history) >= 4:
            (s0, a0), (s1, a1), (s2, a2), (s3, a3) = self._history[-4:]
            if a0 != a1 and a0 == a2 and a1 == a3 and s0 == s2 and s1 == s3:
                summary = f"{'; '.join(a0)} <-> {'; '.join(a1)}"
                return CycleStatus(
                    "stuck",
                    f"oscillating 2-turn action cycle with no state progress: {summary}"[:300],
                )
        if len(self._history) >= 3:
            (s0, a0), (_, a1), (s2, a2) = self._history[-3:]
            if a0 != a1 and a0 == a2 and s0 == s2:
                return CycleStatus(
                    "warn",
                    "You are alternating between the same actions without changing the screen: "
                    + "; ".join(a0)
                    + ". Try a different approach or stop and ask the user.",
                )
        return CycleStatus("none")
