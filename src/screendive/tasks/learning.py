"""Workflow learning: record normalized actions into reusable routines.

Never stores raw screen coordinates, window contents, or typed secrets.
Typed values and target control names are parameterized into `{{text}}` /
`{{control}}` placeholders so the resulting routine is safe to inspect and save.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from .routines import MAX_STEPS, Routine, Step
from ..commands import Command
from ..redact import redact

_LEARN_CMD = re.compile(r"^(learn|review|cancel)\s+workflows?\b", re.I)
_LEARN_NAME = re.compile(r"^learn\s+workflow\s+([a-z][a-z0-9 -]*)$", re.I)


def learning_command(text: str) -> dict[str, str] | None:
    """Parse `learn workflow <name>`, `review workflow`, or `cancel workflow`."""
    line = " ".join(text.strip().split())
    if not _LEARN_CMD.match(line):
        return None
    if re.fullmatch(r"cancel\s+workflow", line, re.I):
        return {"action": "cancel"}
    if re.fullmatch(r"review\s+workflow", line, re.I):
        return {"action": "review"}
    m = _LEARN_NAME.fullmatch(line)
    if not m:
        return {"action": "invalid"}
    name = re.sub(r" +", "-", m.group(1).strip().lower())
    if not name or len(name) > 48:
        return {"action": "invalid"}
    return {"action": "learn", "name": name}


@dataclass
class WorkflowLesson:
    """Records normalized post-gate steps into a parameterized template."""

    name: str
    lines: list[str] = field(default_factory=list)
    _text_count: int = 0
    _control_count: int = 0
    failed: bool = False

    def _next_field(self, kind: str) -> str:
        if kind == "text":
            self._text_count += 1
            n = self._text_count
        else:
            self._control_count += 1
            n = self._control_count
        return f"{{{{{kind}{'' if n == 1 else n}}}}}"

    def record_command(self, cmd: Command, *, element_role: str = "", element_label: str = "") -> bool:
        """Record a normalized command after execution. Returns False if unrecordable."""
        if self.failed or len(self.lines) >= MAX_STEPS:
            self.failed = True
            self.lines.clear()
            return False

        verb = cmd.verb
        if verb in ("el_press", "el_focus"):
            self.lines.append(f"{'press' if verb == 'el_press' else 'focus'} {self._next_field('control')}")
            return True
        if verb == "el_type":
            self.lines.append(f"type {self._next_field('text')}")
            return True
        if verb == "type":
            self.lines.append(f"type {self._next_field('text')}")
            return True
        if verb == "open" and cmd.args:
            target = str(cmd.args[0])
            if redact(target) != target:
                self.failed = True
                self.lines.clear()
                return False
            self.lines.append(f'open "{target}"')
            return True
        if verb == "scroll" and len(cmd.args) >= 4:
            dy = int(cmd.args[3])
            if dy != 0 and abs(dy) <= 3000:
                direction = "up" if dy < 0 else "down"
                self.lines.append(f"scroll {direction} {abs(dy)}")
                return True
        if verb == "wait":
            self.lines.append("wait")
            return True
        if verb == "press" and cmd.args:
            self.lines.append(f"press {cmd.args[0]}")
            return True

        # Unparameterizable raw coordinate clicks/drags cannot be replayed safely.
        self.failed = True
        self.lines.clear()
        return False

    def draft(self) -> dict[str, Any] | None:
        """Return a redacted draft dict for user review, or None if empty/failed."""
        if self.failed or not any(line != "wait" for line in self.lines):
            return None
        return {
            "name": self.name,
            "lines": list(self.lines),
        }


def routine_from_steps(request: str, target: str, steps: list[Step]) -> Routine:
    """Construct a validated Routine from recorded/compiled steps."""
    return Routine(request=request, target=target, steps=tuple(steps))
