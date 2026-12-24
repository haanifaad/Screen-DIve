"""Redacted session and diagnostics export (JSON or Markdown).

Never exports API keys, raw typed text, or screen images.
"""

from __future__ import annotations

import json
import platform
import sys
from datetime import datetime, timezone
from typing import Any

from . import __version__, diagnostics
from .redact import redact


def build_export_bundle(
    *,
    provider: str,
    mode: str,
    capture_mode: str,
    checks: list[diagnostics.CheckRow] | None = None,
    last_status: str = "idle",
    last_error: str | None = None,
) -> dict[str, Any]:
    """Build a redacted diagnostic & session export dictionary."""
    rows = checks if checks is not None else []
    bundle: dict[str, Any] = {
        "schema": 1,
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "screendive_version": __version__,
        "python": f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}",
        "platform": platform.platform(),
        "provider": provider,
        "mode": mode,
        "capture_mode": capture_mode,
        "last_status": last_status,
        "checks": diagnostics.rows_to_dicts(rows),
    }
    if last_error:
        bundle["last_error"] = redact(" ".join(last_error.split()))[:300]
    return bundle


def export_markdown(bundle: dict[str, Any]) -> str:
    lines = [
        "# Screen Dive Diagnostic Export",
        f"- **Version:** `{bundle.get('screendive_version')}`",
        f"- **Platform:** `{bundle.get('platform')}`",
        f"- **Provider:** `{bundle.get('provider')}`",
        f"- **Mode:** `{bundle.get('mode')}` (`{bundle.get('capture_mode')}`)",
        f"- **Last status:** `{bundle.get('last_status')}`",
    ]
    if bundle.get("last_error"):
        lines.append(f"- **Last error:** {bundle['last_error']}")
    checks = bundle.get("checks") or []
    if checks:
        lines.append("\n## Readiness Checks")
        for row in checks:
            tag = "SKIP" if row.get("skipped") else ("OK" if row.get("ok") else "FAIL")
            lines.append(f"- **[{tag}] {row.get('name')}:** {row.get('detail')}")
    return "\n".join(lines) + "\n"


def export_json(bundle: dict[str, Any]) -> str:
    return json.dumps(bundle, indent=2, sort_keys=True)
