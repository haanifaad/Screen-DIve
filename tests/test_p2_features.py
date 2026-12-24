"""Offline tests for Priority 2 features: costs, gateway probe, export,
sandboxed browser policy, and TrustedRouter provider registration."""

from __future__ import annotations

import httpx

from screendive import browser, costs, diagnostics, export
from screendive.providers import VENDORS, get_provider
from screendive.providers.probe import probe_gateway, validate_gateway_url


def test_cost_estimator_local_and_hosted():
    local = costs.estimate_cost("ollama:qwen3-vl:2b")
    assert local.local is True
    assert local.one_hour_usd == 0.0

    hosted = costs.estimate_cost("openai:gpt-6-luna", commands_per_hour=30)
    assert hosted.local is False
    assert hosted.one_hour_usd > 0.0
    assert hosted.eight_hours_usd == hosted.one_hour_usd * 8


def test_gateway_url_validation_and_probe():
    assert validate_gateway_url("http://127.0.0.1:8080/v1/") == "http://127.0.0.1:8080/v1"
    assert validate_gateway_url("https://gateway.example.com/v1") == "https://gateway.example.com/v1"

    try:
        validate_gateway_url("http://gateway.example.com/v1")
        assert False, "expected HTTP on public host to be rejected"
    except ValueError:
        pass

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/models"):
            return httpx.Response(200, json={"data": [{"id": "qwen-vl-test"}]})
        if request.url.path.endswith("/chat/completions"):
            return httpx.Response(200, json={"choices": [{"message": {"content": "OK"}}]})
        return httpx.Response(404)

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        res = probe_gateway("https://gateway.example.com/v1", api_key="test-key", client=client)
    assert res.ok is True
    assert res.vision_ok is True
    assert res.tested_model == "qwen-vl-test"


def test_export_bundle_redacts_keys():
    rows = [diagnostics.CheckRow("Screen capture", True, "The test picture was discarded.")]
    bundle = export.build_export_bundle(
        provider="openai:gpt-6-luna",
        mode="dry-run",
        capture_mode="screen",
        checks=rows,
        last_error="Failed with sk-1234567890abcdef1234567890abcdef",
    )
    assert "sk-1234567890" not in bundle["last_error"]
    md = export.export_markdown(bundle)
    assert "# Screen Dive Diagnostic Export" in md
    assert "Screen capture" in md


def test_sandboxed_browser_policy():
    assert browser.validate_browser_url("https://example.org/form") == "https://example.org/form"
    assert browser.validate_browser_url("http://example.org/form") is None
    assert browser.validate_browser_url("https://user:pass@example.org/") is None

    policy = browser.BrowserSessionPolicy.for_url("https://example.org/login")
    assert policy.allows_request("https://example.org/submit") is True
    assert policy.allows_request("https://evil.test/steal") is False
    assert policy.allows_request("https://example.org/frame", resource_type="subFrame") is False


def test_trustedrouter_registered():
    assert "trustedrouter" in VENDORS
    p = get_provider("trustedrouter:anthropic/claude-haiku-5.5")
    assert p.vendor == "trustedrouter"


def test_sign_update_roundtrip():
    import base64
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
    from scripts.sign_update import generate_keypair, sign_manifest

    priv_pem, pub_b64 = generate_keypair()
    manifest = b'{"schema":1,"version":"0.3.1"}'
    sig = sign_manifest(manifest, priv_pem)
    pub = Ed25519PublicKey.from_public_bytes(base64.b64decode(pub_b64))
    pub.verify(sig, manifest)
