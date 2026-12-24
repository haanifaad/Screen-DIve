"""Opt-in sandboxed browser lane policy and URL validation.

Enforces HTTPS-only, no embedded credentials, strict same-origin navigation,
and ephemeral profile isolation. Every mutating browser action still routes
through `SafetyGate`.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from urllib.parse import urlsplit

_BAD_CHARS = re.compile(r"[\s\\\x00-\x1f\x7f]")


def validate_browser_url(raw: str) -> str | None:
    """Accept only clean `https://host[:port]/...` URLs without credentials."""
    if not isinstance(raw, str) or len(raw) > 4096 or _BAD_CHARS.search(raw):
        return None
    if not raw.lower().startswith("https://"):
        return None
    try:
        parts = urlsplit(raw)
    except ValueError:
        return None
    if parts.scheme != "https" or not parts.hostname or parts.username or parts.password:
        return None
    return parts.geturl()


def same_origin(raw: str, allowed_origin: str) -> bool:
    clean = validate_browser_url(raw)
    if not clean:
        return False
    p1, p2 = urlsplit(clean), urlsplit(allowed_origin)
    return (p1.scheme, p1.hostname, p1.port) == (p2.scheme, p2.hostname, p2.port)


@dataclass(frozen=True)
class BrowserSessionPolicy:
    origin: str
    allow_downloads: bool = False
    allow_popups: bool = False
    allow_subframes: bool = False
    csp: str = "frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; connect-src 'self'"

    @classmethod
    def for_url(cls, raw: str) -> BrowserSessionPolicy:
        clean = validate_browser_url(raw)
        if not clean:
            raise ValueError("Sandboxed browser requires a valid https:// URL without credentials.")
        parts = urlsplit(clean)
        origin = f"https://{parts.netloc}"
        return cls(origin=origin)

    def allows_request(self, url: str, *, resource_type: str = "document") -> bool:
        if resource_type == "subFrame" and not self.allow_subframes:
            return False
        return same_origin(url, self.origin)


def browser_command(text: str) -> str | None:
    """Parse `open browser <https://...>` and return the validated URL, or None."""
    cleaned = " ".join(text.strip().split())
    m = re.fullmatch(r"open\s+browser\s+(\S+)", cleaned, re.I)
    if not m:
        return None
    return validate_browser_url(m.group(1))

