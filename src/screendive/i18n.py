"""Closed 74-language registry & localized voice/instant command phrasebook.

Never interpolates raw user settings into model prompts or Whisper parameters.
"""

from __future__ import annotations

import re
import unicodedata

WHISPER_CODES: frozenset[str] = frozenset(
    """af am ar as az ba be bg bn bo br bs ca cs cy da de el en es et eu fa fi fr gl
    gu ha haw he hi hr ht hu hy id is it ja jw ka kk km kn ko la lb ln lo lt lv
    mg mi mk ml mn mr ms mt my ne nl nn no oc pa pl ps pt ro ru sa sd si sk sl
    sn so sq sr su sv sw ta te tg th tk tl tr tt uk ur uz vi yi yo zh fo""".split()
)

EXTRA_CODES: frozenset[str] = frozenset(
    """ab ace ak ast awa az-Arab bal ban bem bho bm brx ckb co cv
    doi dyo dv dz ee eo ff fil fon fy ga gd gom gsw hil hmn ig ilo jv kab kam kg
    ki kok kr ks ku ky lg lu lua luo mai mni mos nd nds new nso ny om or os pcm
    raj rn rw sat sc scn se sg ss st syr ti tn ts ug ve wal wo xh yue za zgh zu
    zh-Hans zh-Hant pt-BR pt-PT sr-Latn pa-Arab nb""".split()
)

SUPPORTED_CODES: frozenset[str] = (WHISPER_CODES | EXTRA_CODES) - frozenset({"tl", "jw", "no"})

_ALIASES = {"fil": "tl", "jv": "jw", "nb": "no"}

_TRAILING_PUNCT = re.compile(r"[。.!！?？؟۔।።]+$")
_STOP_RE = re.compile(r"^(?:stop(?: listening)?|停止(?:聆[听聽])?|(?:듣기 )?중지)$", re.U)

# Exact localized instant shortcuts (never fuzzy-matched)
LOCALIZED_SHORTCUTS: dict[str, tuple[str, ...]] = {
    "scroll down": (
        "desplázate hacia abajo", "bajar", "faites défiler vers le bas", "nach unten scrollen",
        "rolar para baixo", "مرر للأسفل", "sogeza chini", "नीचे स्क्रॉल करें", "নিচে স্ক্রল করুন",
        "向下滚动", "向下捲動", "下にスクロール", "아래로 스크롤",
    ),
    "scroll up": (
        "desplázate hacia arriba", "subir", "faites défiler vers le haut", "nach oben scrollen",
        "rolar para cima", "مرر للأعلى", "sogeza juu", "ऊपर स्क्रॉल करें", "উপরে স্ক্রল করুন",
        "向上滚动", "向上捲動", "上にスクロール", "위로 스크롤",
    ),
}

_PHRASE_TO_CANONICAL: dict[str, str] = {
    phrase: canonical
    for canonical, phrases in LOCALIZED_SHORTCUTS.items()
    for phrase in phrases
}


def language_code(value: str | None) -> str:
    return value if value in SUPPORTED_CODES else "auto"


def whisper_language(value: str | None) -> str | None:
    code = language_code(value)
    if code == "auto":
        return "auto"
    base = code.split("-", 1)[0]
    token = _ALIASES.get(base, base)
    return token if token in WHISPER_CODES else None


def normalize_spoken(text: str) -> str:
    cleaned = _TRAILING_PUNCT.sub("", " ".join(unicodedata.normalize("NFC", text).split()))
    return cleaned.strip().lower().replace("\u2019", "'")


def is_spoken_stop(text: str) -> bool:
    return bool(_STOP_RE.fullmatch(normalize_spoken(text)))


def translate_instant_phrase(text: str) -> str:
    """Map an exact localized phrase (e.g. '向下滚动') to its canonical English instant command."""
    norm = normalize_spoken(text)
    return _PHRASE_TO_CANONICAL.get(norm, text)
