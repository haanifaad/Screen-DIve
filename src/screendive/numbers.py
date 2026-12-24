"""User-facing numbered control overlays (`show numbers`, `click N`, `hide numbers`).

Maps actionable elements from the client's `ElementTable` to 1-based badge
numbers (1..48) with a 20-second lifetime and collision-avoiding layout.
Resolved selections emit ordinary `press #N` commands so every click still
passes through `SafetyGate`.
"""

from __future__ import annotations

import re
import time
from dataclasses import dataclass, field

from .commands import element_name, element_role
from .elements import ACTIONABLE, SECURE_ROLES, ElementTable

MAX_BADGES = 48
BADGE_LIFETIME_S = 20.0
BADGE_HALF = 14

_ONES = (
    "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
    "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
    "seventeen", "eighteen", "nineteen",
)
_WORDS: list[str] = list(_ONES)
for _tens in ("twenty", "thirty", "forty"):
    _WORDS.append(_tens)
    _WORDS.extend(f"{_tens} {o}" for o in _ONES[1:10])

_NUMERALS = frozenset(_WORDS) | frozenset({"fifty", "sixty", "seventy", "eighty", "ninety", "hundred"})
_ADDED = frozenset(
    {"and", "or", "then", "plus", "once", "twice", "again", "now", "also", "but", "before", "after", "button", "buttons"}
)
_BUTTON_ROLES = frozenset({"AXButton", "AXMenuButton", "AXPopUpButton", "AXLink", "AXTab", "button", "link", "tab"})


def _selection(value: str) -> int:
    if re.fullmatch(r"[1-9]\d?", value):
        idx = int(value)
    else:
        try:
            idx = _WORDS.index(value)
        except ValueError:
            idx = 0
    return idx if 1 <= idx <= MAX_BADGES else 0


def _names_object(value: str) -> bool:
    """True when phrasing like 'three dots' names an on-screen object rather than a badge."""
    parts = value.split()
    nxt = next((w for w in parts if w not in _NUMERALS and not w.isdigit()), "")
    return bool(re.fullmatch(r"(?:\d+[a-z]+|[a-z]{2,})", nxt)) and nxt not in _ADDED


def parse_number_command(text: str, *, active: bool = False) -> str | int | None:
    """Parse `show numbers`, `hide numbers`, or `click [number] N`.

    Returns `"show"`, `"hide"`, `1..48`, `0` (explicitly invalid/out-of-range
    selection while active so the brain does not guess), or `None`.
    """
    cleaned = " ".join(text.strip().lower().rstrip(".!?").split())
    if cleaned in ("show numbers", "show the numbers"):
        return "show"
    if cleaned in ("hide numbers", "hide the numbers"):
        return "hide"
    m = re.fullmatch(r"click\s+(?:number\s+)?(.+)", cleaned)
    if not m:
        return 0 if active and cleaned == "click" else None
    val = m.group(1).replace("-", " ")
    idx = _selection(val)
    if idx:
        return idx
    if not active and not cleaned.startswith("click number ") and _names_object(val):
        return None
    if (
        active
        or re.match(r"^click\s+(?:number\b|[+\-#]?\d|(?:fifty|sixty|seventy|eighty|ninety)\b)", cleaned)
        or val.split(" ", 1)[0] in _WORDS
    ):
        return 0
    return None


@dataclass(frozen=True)
class Badge:
    number: int
    element_n: int
    x: int
    y: int
    label: str
    role: str


def layout_badges(table: ElementTable, *, buttons_only: bool = False) -> list[Badge]:
    """Assign 1..48 badge numbers to actionable elements, avoiding collisions."""
    items: list[tuple[int, dict]] = []
    for n, el in table.elements.items():
        raw_role = el.get("role", "")
        if raw_role in SECURE_ROLES:
            continue
        role = element_role(el)
        if buttons_only and role not in _BUTTON_ROLES:
            continue
        if not buttons_only and raw_role not in ACTIONABLE and role not in _BUTTON_ROLES:
            continue
        items.append((n, el))

    items.sort(key=lambda pair: (pair[1]["y"], pair[1]["x"]))
    items = items[:MAX_BADGES]

    rects = [(el["x"], el["y"], el["x"] + el["w"], el["y"] + el["h"]) for _, el in items]
    placed: list[tuple[int, int]] = []
    badges: list[Badge] = []

    def _crowded(px: int, py: int) -> bool:
        return any(abs(px - ox) < 33 and abs(py - oy) < 32 for ox, oy in placed)

    def _free(px: int, py: int) -> bool:
        if not (BADGE_HALF + 2 <= px <= table.width - BADGE_HALF - 2):
            return False
        if not (BADGE_HALF + 2 <= py <= table.height - BADGE_HALF - 2):
            return False
        if _crowded(px, py):
            return False
        return not any(
            px + BADGE_HALF > l and px - BADGE_HALF < r and py + BADGE_HALF > t and py - BADGE_HALF < b
            for l, t, r, b in rects
        )

    for idx, (n, el) in enumerate(items, 1):
        l, t, r, b = el["x"], el["y"], el["x"] + el["w"], el["y"] + el["h"]
        mid_y = (t + b) // 2
        candidates = [
            (l - BADGE_HALF - 4, mid_y),
            (r + BADGE_HALF + 4, mid_y),
            (l + BADGE_HALF + 2, t - BADGE_HALF - 4),
            (l + BADGE_HALF + 2, b + BADGE_HALF + 4),
            (l + BADGE_HALF + 2, t + BADGE_HALF + 2),
        ]
        px, py = next((c for c in candidates if _free(*c)), candidates[-1])
        placed.append((px, py))
        badges.append(Badge(idx, n, px, py, element_name(el), element_role(el)))
    return badges


@dataclass
class NumberSession:
    """Tracks active numbered badges on screen for a session."""

    lifetime_s: float = BADGE_LIFETIME_S
    _mapping: dict[int, int] = field(default_factory=dict)
    _shown_at: float = 0.0

    @property
    def active(self) -> bool:
        return bool(self._mapping) and (time.monotonic() - self._shown_at) < self.lifetime_s

    def show(self, table: ElementTable, *, buttons_only: bool = False) -> tuple[list[Badge], list[str]]:
        badges = layout_badges(table, buttons_only=buttons_only)
        self._mapping = {b.number: b.element_n for b in badges}
        self._shown_at = time.monotonic()
        draw_lines = [f'step {b.number} #{b.element_n}' for b in badges]
        return badges, draw_lines

    def hide(self) -> list[str]:
        self._mapping.clear()
        self._shown_at = 0.0
        return ["clear"]

    def resolve(self, number: int) -> str | None:
        if not self.active:
            self._mapping.clear()
            return None
        el_n = self._mapping.get(number)
        if el_n is None:
            return None
        return f"press #{el_n}"
