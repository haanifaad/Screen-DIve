# Developing Screen Dive

Screen Dive keeps the build and test layout of its Freefall foundation. This
page lists the toolchains and the entry points that exist in this tree. The
Python brain and its tests run on Windows, macOS and Linux; the Swift app needs
macOS 14+; the Rust clients build per platform.

## Toolchains

| Part | Needs |
| --- | --- |
| Python brain | Python 3.11+ (the pinned lock files target 3.13); pinned dependencies from `pyproject.toml`; `pip install -e ".[dev]"` |
| macOS app | macOS 14+, Apple silicon, Xcode Command Line Tools (Swift 6, `swift build`, `iconutil`, `codesign`); Python 3.11+ or uv |
| Rust clients | Rust toolchain `1.98.1` (pinned in the `Makefile` and CI), the platform build tools of the client you target |
| Windows MSI | Windows x64, PowerShell 7, .NET, WiX Toolset `5.0.2`, a host Python 3.13 matching the pinned embeddable Python in `clients/windows/packaging/build-msi.ps1` |
| Linux AppImage | Linux x86_64, `libpipewire-0.3-dev` and `clang` (unless `--no-pipewire`), `curl`, `sha256sum`, `tar`, `file` |
| CI tools | `scripts/ci/requirements-tools.txt` (ruff, mypy, etc.), `gitleaks`, `cargo-deny`, `actionlint` via `make tools` |

`make` targets assume a POSIX shell (`make app`, `make test`, `make ci`), so on
Windows use the Python and PowerShell entry points directly.

## Common commands

```bash
# Python brain
pip install -e ".[dev]"
python -m pytest -p no:cacheprovider
screendive doctor
screendive run --provider fake:demo --decider local --text "show me a dry run"
screendive --help

# macOS app (from a fresh clone)
make app                      # stable local signing identity; scripts/install.sh
make app-adhoc                # ad-hoc signature
make dmg                      # dist/ScreenDive.dmg (brain bundled)
make dmg-check
(cd app && ./scripts/test.sh) # Swift tests

# Rust workspace
cargo test --locked --manifest-path clients/Cargo.toml
cargo build --locked --release --manifest-path clients/Cargo.toml -p screendive-windows --bin ScreenDive
cargo build --locked --release --manifest-path clients/Cargo.toml -p screendive-linux --features pipewire

# Windows MSI (from an elevated/clean Windows machine)
pwsh clients/windows/packaging/build-msi.ps1 -HostPython python
pwsh clients/windows/packaging/check-msi.ps1

# Linux AppImage
clients/linux/packaging/build-appimage.sh
```

`make ci` is the merge gate: `ci-lint` (ruff check, ruff format --check, cargo
fmt --check; mypy report only), `ci-schema`
(protocol JSON Schema), `ci-python` (pytest with coverage on Linux/Windows/macOS),
`ci-rust` (fmt, clippy `-D warnings`, tests), `ci-swift` (Swift lint/build/tests
on macOS), `ci-security` (gitleaks, `cargo-deny`, workflow pin check, machine
path/email leak scan, conflict-marker scan).

## Tests

- `tests/` - Python brain tests (232 files at this release). They run offline
  with fake model providers, fixture audio and a simulated fixture app; no
  network and no real input injection.
- `app/Tests/` - Swift tests for `ScreenDiveCore`, `ScreenDiveClient` and the
  end-to-end `FixtureApp` flows.
- `clients/*/tests` and workspace tests - protocol parity, Rust gate/line
  parity with Python, Windows/Linux client behaviour and e2e runs.
- `tests/test_protocol_spec.py`, Swift and Rust tests all validate
  `protocol/screendive-protocol.v1.json`.

## Brand assets

`python scripts/brand/generate_assets.py` regenerates the committed PNG logos,
hero art, social card, `assets/screendive.ico` and `app/Resources/AppIcon.icns`
with Pillow. On macOS, `swift app/scripts/make_icon.swift` is the native way to
rebuild the ICNS. The mark geometry lives in the 64x64 design box documented in
both scripts.

## Repository notes

- `assets/` holds current Screen Dive artwork; `upstream/freefall/` is an
  unmodified snapshot of upstream Freefall material kept for attribution. Do
  not edit, build or package anything under `upstream/`.
- No configuration, data directory, keychain, installer UpgradeCode or update
  feed is shared with Freefall or SPARK 2.0. Keep it that way in new code.
- `clients/MONOREPO.md`, `clients/windows/README.md` and `clients/README.md`
  describe the Rust workspace layout and platform caveats.
