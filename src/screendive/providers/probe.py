"""Custom OpenAI-compatible gateway validation and tiny-frame probe."""

from __future__ import annotations

import base64
import ipaddress
from dataclasses import dataclass
from urllib.parse import urlsplit

import httpx

# 1x1 white JPEG for verifying vision support without sending any real screen data.
_TINY_JPEG_B64 = (
    "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////"
    "////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA="
)


def validate_gateway_url(raw: str) -> str:
    """Allow HTTPS everywhere, and HTTP only for loopback, private IPs, or `.local`."""
    parts = urlsplit(raw.strip())
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ValueError("Gateway URL must start with http:// or https:// and include a host.")
    if parts.username or parts.password:
        raise ValueError("Gateway URL must not contain embedded credentials.")
    host = parts.hostname.lower()
    if parts.scheme == "http":
        is_local = host in ("localhost", "127.0.0.1", "::1") or host.endswith(".local")
        if not is_local:
            try:
                ip = ipaddress.ip_address(host)
                is_local = ip.is_private or ip.is_loopback
            except ValueError:
                is_local = False
        if not is_local:
            raise ValueError("HTTP is only allowed for loopback, private IP, or .local gateways; use HTTPS.")
    return raw.strip().rstrip("/")


@dataclass(frozen=True)
class GatewayProbeResult:
    ok: bool
    base_url: str
    models: tuple[str, ...]
    tested_model: str | None
    vision_ok: bool
    error: str | None = None


def probe_gateway(
    base_url: str,
    *,
    api_key: str | None = None,
    model: str | None = None,
    client: httpx.Client | None = None,
) -> GatewayProbeResult:
    """List models on an OpenAI-compatible gateway and test vision with a 1x1 JPEG."""
    try:
        clean_url = validate_gateway_url(base_url)
    except ValueError as exc:
        return GatewayProbeResult(False, base_url, (), None, False, str(exc))

    headers = {"content-type": "application/json"}
    if api_key:
        headers["authorization"] = f"Bearer {api_key}"

    own_client = client is None
    http = client or httpx.Client(timeout=10.0, follow_redirects=False)
    try:
        resp = http.get(f"{clean_url}/models", headers=headers)
        if not resp.is_success:
            return GatewayProbeResult(False, clean_url, (), None, False, f"/models returned HTTP {resp.status_code}")
        data = resp.json().get("data") or []
        models = tuple(str(m["id"]) for m in data if isinstance(m, dict) and isinstance(m.get("id"), str))[:50]
        target = model or (models[0] if models else None)
        if not target:
            return GatewayProbeResult(False, clean_url, models, None, False, "No models returned by gateway.")

        chat_payload = {
            "model": target,
            "max_tokens": 8,
            "messages": [
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": "Reply OK."},
                        {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{_TINY_JPEG_B64}"}},
                    ],
                }
            ],
        }
        chat = http.post(f"{clean_url}/chat/completions", headers=headers, json=chat_payload)
        if not chat.is_success:
            return GatewayProbeResult(
                False, clean_url, models, target, False, f"Vision probe returned HTTP {chat.status_code}"
            )
        return GatewayProbeResult(True, clean_url, models, target, True, None)
    except Exception as exc:
        return GatewayProbeResult(False, clean_url, (), model, False, str(exc))
    finally:
        if own_client:
            http.close()
