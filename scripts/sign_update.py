"""Generate Ed25519 release signing keys and sign `screendive-update.json`."""

from __future__ import annotations

import argparse
import base64
import json
import sys
from pathlib import Path

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey


def generate_keypair() -> tuple[str, str]:
    """Return (private_pem_utf8, raw_public_b64) for `update_keys.json`."""
    priv = Ed25519PrivateKey.generate()
    priv_pem = priv.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode("utf-8")
    pub_raw = priv.public_key().public_bytes(
        encoding=serialization.Encoding.Raw,
        format=serialization.PublicFormat.Raw,
    )
    return priv_pem, base64.b64encode(pub_raw).decode("ascii")


def sign_manifest(manifest_bytes: bytes, private_pem: str) -> bytes:
    """Return raw 64-byte Ed25519 signature over `manifest_bytes`."""
    priv = serialization.load_pem_private_key(private_pem.encode("utf-8"), password=None)
    if not isinstance(priv, Ed25519PrivateKey):
        raise ValueError("Expected an Ed25519 private key")
    return priv.sign(manifest_bytes)


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Ed25519 release signing helper for screendive-update.json")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("keygen", help="print a new Ed25519 private key PEM and public key JSON entry")
    s = sub.add_parser("sign", help="sign screendive-update.json -> screendive-update.json.sig")
    s.add_argument("manifest", type=Path)
    s.add_argument("--key", type=Path, required=True, help="Ed25519 private key PEM file")
    s.add_argument("--out", type=Path, help="signature output path (default: <manifest>.sig)")
    args = p.parse_args(argv)

    if args.cmd == "keygen":
        priv_pem, pub_b64 = generate_keypair()
        print(priv_pem)
        print("Add to src/screendive/update_keys.json:")
        print(json.dumps({"keys": [pub_b64]}, indent=2))
        return 0

    sig = sign_manifest(args.manifest.read_bytes(), args.key.read_text(encoding="utf-8"))
    out = args.out or args.manifest.with_name(args.manifest.name + ".sig")
    out.write_bytes(sig)
    print(f"Wrote {out} ({len(sig)} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
