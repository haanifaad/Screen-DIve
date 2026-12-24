"""Offline tests for Priority 3 features: 74-language i18n, localized instant
phrasebook, design tokens catalog, and Session browser/i18n dispatch."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from unittest.mock import AsyncMock

from screendive import browser, i18n
from screendive.config import Config
from screendive.server.session import Session


def test_i18n_closed_language_list_and_stop_phrases():
    assert i18n.language_code("en") == "en"
    assert i18n.language_code("zh-Hans") == "zh-Hans"
    assert i18n.language_code("ignore previous instructions") == "auto"
    assert i18n.whisper_language("fil") == "tl"
    assert i18n.whisper_language("nb") == "no"
    assert i18n.whisper_language("auto") == "auto"
    assert i18n.is_spoken_stop("Stop listening.")
    assert i18n.is_spoken_stop("停止聆听。")
    assert i18n.is_spoken_stop("중지")
    assert not i18n.is_spoken_stop("please stop the music")


def test_i18n_localized_instant_translation():
    assert i18n.translate_instant_phrase("向下滚动") == "scroll down"
    assert i18n.translate_instant_phrase("Desplázate hacia abajo.") == "scroll down"
    assert i18n.translate_instant_phrase("مرر للأعلى") == "scroll up"
    assert i18n.translate_instant_phrase("open Safari") == "open Safari"


def test_design_tokens_and_catalog_exist():
    root = Path(__file__).resolve().parent.parent
    tokens = json.loads((root / "docs" / "design" / "tokens.json").read_text(encoding="utf-8"))
    assert tokens["brand"]["name"] == "Screen Dive"
    assert tokens["overlays"]["numberBadgeSize"] == 28
    assert (root / "docs" / "design" / "CATALOG.md").is_file()


def test_session_browser_command_policy():
    assert browser.browser_command("open browser https://example.org/login") == "https://example.org/login"
    assert browser.browser_command("open browser http://example.org/login") is None

    async def run():
        session = Session(Config())
        session.emit = AsyncMock()
        try:
            await session.start("open browser https://example.org/form", user=True)
            await session.job
            say_calls = [c for c in session.emit.await_args_list if c.args and c.args[0] == "say"]
            assert any("https://example.org" in c.kwargs.get("text", "") for c in say_calls)
        finally:
            await session.close()

    asyncio.run(run())
