# Third-party components

Screen Dive keeps the dependency set of its Freefall foundation unchanged.
Only permissive licenses are accepted by the merge gate (`clients/deny.toml`,
`make ci-deps`). This file summarizes the components; the authoritative
license texts ship with each package.

## Python (brain)

Exact pins live in `pyproject.toml` and the hashed lock files
(`scripts/brain-lock.txt`, `scripts/brain-lock-windows.txt`). Runtime
dependencies include:

| Component | License |
| --- | --- |
| MCP Python SDK (`mcp`) | MIT |
| Pydantic, pydantic-core, pydantic-settings | MIT |
| Starlette, uvicorn, httpx, httpcore, h11, anyio, websockets | BSD-3-Clause |
| cryptography (and cffi) | Apache-2.0 OR BSD-3-Clause (cffi: MIT) |
| jsonschema, referencing, rpds-py | MIT |
| PyJWT | MIT |
| python-dotenv | BSD-3-Clause |
| python-multipart | Apache-2.0 |
| click | BSD-3-Clause |
| Pillow | MIT-CMU |
| mss | MIT |
| msgpack | Apache-2.0 |
| pywin32 (Windows only) | PSF-2.0 |
| PyObjC frameworks (macOS only) | MIT |
| python-socks | ISC |
| optional `local-stt` (`onnx-asr`, `onnxruntime`, `numpy`, `flatbuffers`, `protobuf`, `sympy`, `mpmath`, `coloredlogs`, `humanfriendly`, `packaging`) | MIT / Apache-2.0 / BSD-3-Clause / PSF-2.0 as declared by each package |
| optional `voice` (`sounddevice`) | MIT |

Development/test tools (`pytest`, `iniconfig`, `packaging`, `pluggy`,
`pygments`, `coverage`) are MIT/BSD-2-Clause/ISC and are not shipped in the
installer payloads except `packaging`.

## Rust (Windows and Linux clients)

Crates come from crates.io only and are checked by `cargo-deny`
(`clients/deny.toml`): MIT, Apache-2.0, Unicode-3.0, Unlicense and IJG are the
allowed licenses. Main workspaces crates are Screen Dive's own
(`clients/protocol`, `clients/core`, `clients/windows`, `clients/linux`,
`clients/brain/gate`, `clients/brain/lines`, `clients/brain/pycompat`).
`Cargo.lock` records every transitive crate and checksum.

## Swift (macOS app)

Apple system frameworks only (AppKit, SwiftUI, ScreenCaptureKit,
AVFoundation, Speech, ApplicationServices, Carbon, CoreAudio, AudioToolbox,
ServiceManagement, Security); no third-party Swift packages are declared in
`app/Package.swift`. Requires macOS 14 or later.

## Windows installer runtime

`clients/windows/packaging/build-msi.ps1` bundles the python.org embeddable
CPython distribution, pinned by version and SHA-256 and verified against
Python Software Foundation / Microsoft Authenticode signatures at build time.
Python is licensed under the PSF License Agreement. WiX Toolset is used at
build time only (MS-RL) and is not redistributed inside the MSI.

## Assets and documentation

Brand visual assets under `assets/`, `docs/assets/`, `docs/favicon.svg`,
`docs/og.png`, `clients/linux/packaging/screendive.svg` and
`app/Resources/AppIcon.icns` were created for Screen Dive by Zohin-X.
Upstream Freefall screenshots and release notes are preserved unmodified in
`upstream/freefall/` for attribution and are not used as current Screen Dive
branding.

## Upstream foundation

Freefall (https://github.com/walidboulanouar/freefall), MIT,
Copyright (c) 2026 Freefall contributors. See `LICENSE` and `NOTICE`.
