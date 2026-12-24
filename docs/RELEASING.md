# Releasing Screen Dive

Screen Dive has **not published any release or prebuilt installer yet**. This
page describes the release machinery that exists in this tree so a Zohin-X
maintainer can use it when publishing is authorized. Everything runs locally or
in GitHub Actions and builds only; nothing in this repository uploads, tags or
publishes on its own.

## Version

The version lives in `pyproject.toml` (`0.3.0` at this release).
`tests/test_version.py` ties it to the macOS bundle (`app/Resources/ScreenDive-Info.plist`),
the protocol client version, the Windows MSI version and the updater. A release
tag must be `v<version>` (checked by the `version` job in
`.github/workflows/release.yml`).

## Release workflow (draft only)

Pushing a `v*` tag runs `.github/workflows/release.yml`:

1. Checks that the tag equals the tree's version.
2. Builds the artifacts whose build scripts are present:
   - `ScreenDive-macOS.dmg` - `scripts/build_dmg.sh`, verified by `scripts/check_dmg.sh`
     and `scripts/dmg_brain.py`; ad-hoc signed and not notarized unless the
     `release` environment has the five signing/notary secrets.
   - `ScreenDive-linux-x86_64.AppImage` - `clients/linux/packaging/build-appimage.sh`.
   - `ScreenDive-windows-x64.msi` - `clients/windows/packaging/build-msi.ps1`
     (bundles the pinned python.org embeddable Python).
3. Collects allowed files only (`scripts/ci/release_files.py`): the three
   installers, `screendive.rb`, `screendive-sbom.spdx.json` and `SHA256SUMS`.
   Every file must be listed in `SHA256SUMS` and present.
4. Creates a **draft** GitHub release with the artifacts, SHA256SUMS, SBOM and
   build provenance attestations. A maintainer must review and publish it.

Optional signing/notary secrets (all five or none) in the `release` environment:
`MACOS_CERT_P12`, `MACOS_CERT_PASSWORD`, `NOTARY_KEY`, `NOTARY_KEY_ID`,
`NOTARY_ISSUER`; `MACOS_SIGN_ID` optionally selects the identity. Without them
the DMG is ad-hoc signed and not notarized.

## Homebrew cask

`packaging/homebrew/screendive.rb` is a template with a zero `sha256`
placeholder, so an unfilled cask fails closed. When a release is published,
`scripts/ci/fill_cask.py packaging/homebrew/screendive.rb <version> <sha256> <out>`
fills the version and DMG checksum; copy the result to the tap.

## Updates

The macOS updater (`src/screendive/update.py`) targets `Zohin-X/screen-dive`:

- feed repository: `Zohin-X/screen-dive`
- user agent: `ScreenDive-update-check`
- manifest: `screendive-update.json` with detached signature `screendive-update.json.sig`
- trust store: `src/screendive/update_keys.json`

`update_keys.json` currently has `"keys": []`. With no key configured, update
checks report `no_key` and no manifest is trusted. To enable verified updates,
generate a Zohin-X signing key out of band, publish the manifest and signature
on a Zohin-X release, and add only the Ed25519 **public** key to
`update_keys.json`. The updater also requires a strictly newer version and a
matching artifact size and SHA-256 from the signed manifest before keeping a
download.

The updater never asks the upstream Freefall repository, and an upstream-signed
manifest is not trusted.

## Install script

`docs/install.sh` (published with the documentation site) downloads
`ScreenDive-macOS.dmg` / `ScreenDive-linux-x86_64.AppImage` from the latest
release of `Zohin-X/screen-dive`, verifies it against `SHA256SUMS` from the same
release and installs it. Until Zohin-X publishes a release, the script has no
release to fetch; build from source as described in `README.md`.

## Upstream history

Release notes for the Freefall releases Screen Dive derives from are kept
unmodified in `upstream/freefall/docs/release-notes/` and at
https://github.com/walidboulanouar/freefall/releases. They are upstream history,
not Screen Dive release notes.
