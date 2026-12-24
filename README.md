<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/screendive-logo-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="assets/screendive-logo-light.png">
    <img src="assets/screendive-logo-light.png" alt="Screen Dive by Zohin-X" width="360">
  </picture>
</h1>

<p align="center"><b>Dive Into Your Desktop.</b></p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-0ea5b7" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/macOS-14%2B%20(Apple%20silicon)-0b1220?logo=apple" alt="macOS 14 or later, Apple silicon">
  <img src="https://img.shields.io/badge/Windows-x64%20preview-0b1220?logo=windows" alt="Windows x64 preview">
  <img src="https://img.shields.io/badge/Linux-x86__64%20preview-0b1220?logo=linux" alt="Linux x86_64 preview">
</p>

**Screen Dive** is an independently branded, open-source (MIT) voice and screen computer-use agent published by **Zohin-X** and developed by **Haani Faad**. It is built on the open-source [Freefall](https://github.com/walidboulanouar/freefall) foundation by the Freefall contributors.

You talk or type what you want. Screen Dive streams the screen and your voice to the model you choose, plans one command per line, checks every line through a safety gate, and acts in your apps on macOS, Windows or Linux. It works with OpenAI, Anthropic, Google Gemini, OpenRouter, DeepSeek, a ChatGPT plan, or a local model through Ollama, LM Studio or vLLM.

<p align="center">
  <img src="assets/screendive-hero.png" alt="Screen Dive: Dive Into Your Desktop. A dark desktop surface with a glowing aqua dive mark and the Screen Dive wordmark." width="820">
</p>

## Release status

- **Current version:** `0.3.0`, the Screen Dive branding and identity release derived from Freefall `v0.3.0` (17 Dec 2026).
- **Prebuilt installers are not yet published by Zohin-X.** The GitHub organization and Pages site links in this repository are the intended home for Screen Dive (`https://github.com/Zohin-X/screen-dive`); no DMG, MSI, AppImage, Homebrew cask or signed update manifest has been published there yet. Build from source using the steps below. Do not download upstream Freefall binaries expecting Screen Dive.
- **Platforms (from the upstream foundation):**
  - **macOS:** macOS 14 or later on Apple silicon (Intel Macs are not supported); native menu-bar app (Swift) plus the Python brain.
  - **Windows x64 (preview):** Rust client `ScreenDive.exe` with a bundled Python brain via MSI.
  - **Linux x86_64 (preview):** Rust client `screendive-linux` with a bundled Python brain in an AppImage.
- **Updates:** the updater points at `Zohin-X/screen-dive`, reads a signed `screendive-update.json` manifest and ships with an empty `update_keys.json` (no update signing key is configured yet), so update checks report `no_key` and the app never trusts an upstream-signed manifest.

## Independent identity

| Item | Screen Dive value |
| --- | --- |
| Product | Screen Dive |
| Organization / publisher | Zohin-X |
| Developer | Haani Faad |
| Tagline | Dive Into Your Desktop |
| Application identifier | `com.zohinx.screendive` (fixture app: `com.zohinx.screendive.fixture`) |
| Executable / process (macOS, Windows) | `ScreenDive` / `ScreenDive.exe` |
| macOS bundle | `ScreenDive.app` (display name "Screen Dive") |
| Python package / CLI | `src/screendive`, command `screendive` |
| macOS data and logs | `~/Library/Application Support/ScreenDive`, `~/Library/Logs/ScreenDive` |
| CLI data / config | `~/.screendive`, `~/.config/screendive/config.toml`, `./screendive.toml` |
| Environment constants | `SCREENDIVE_*` |
| Windows install | `ScreenDive` folder, Start menu "Screen Dive", publisher Zohin-X, its own MSI UpgradeCode |
| Linux package | `screendive.desktop`, AppImage `ScreenDive-linux-x86_64.AppImage` |
| Repository / site | `https://github.com/Zohin-X/screen-dive`, `https://zohin-x.github.io/screen-dive/` |

Screen Dive is a separate product from its Freefall foundation and from SPARK 2.0 (or any other application). It uses its own identifier, executable names, keychain service and local-signing identity (`Screen Dive Local Signing` in `screendive-signing.keychain-db`), data/config/log directories, Windows UpgradeCode and update feed. It does not import, open, replace or share configuration, databases, credentials, agents or runtime processes with another application. No SPARK code or installation exists in or is modified by this repository.

## Install from source

**Security:** Screen Dive has no published release or prebuilt installer yet. When Zohin-X publishes one, use only official downloads from https://github.com/Zohin-X/screen-dive/releases (verified against SHA256SUMS), the installer at https://zohin-x.github.io/screen-dive/install.sh, and links under https://github.com/Zohin-X/screen-dive/releases/latest/download/. Report look-alike builds at https://github.com/Zohin-X/screen-dive/issues. Every official file is listed in SHA256SUMS from the same release.

```sh
curl -fsSL https://zohin-x.github.io/screen-dive/install.sh | sh   # once Zohin-X publishes a release
```

Until then, build from the source below.

### macOS (app and brain)

Requirements: macOS 14+, Apple silicon, Command Line Tools (`xcode-select --install`, Swift 6), and Python 3.11+ or [uv](https://docs.astral.sh/uv/).

```bash
git clone https://github.com/Zohin-X/screen-dive && cd screen-dive
make app                      # Python brain in .venv + app/build/ScreenDive.app
open app/build/ScreenDive.app
```

`make app` signs with a stable local identity (`app/scripts/local-identity.sh`) so macOS keeps Screen Recording, Accessibility, Input Monitoring and Microphone grants across rebuilds. `make app-adhoc` skips the local identity (permissions must be re-granted after each rebuild). `make forget-signing` removes the local identity and its keychain. Build a disk image with `make dmg` (`scripts/build_dmg.sh`) and verify it with `make dmg-check`.

The app starts its own brain from `.venv` when nothing answers at `ws://127.0.0.1:8765/v1/session`. Keys pasted in onboarding or Settings are stored in your login Keychain and passed only to the brain process the app starts. The brain log is `~/Library/Logs/ScreenDive/brain.log`. To use your own brain, start it first with `screendive serve` and the app connects to it.

Onboarding asks for the permissions below, lets you pick a model and key (or the offline Demo model), shows the disclosure of what leaves your computer, and runs a dry run that clicks nothing.

| Permission | Why |
| --- | --- |
| Screen Recording | frames for the model |
| Accessibility | pressing buttons, focusing fields, inserting text, posting input, noticing takeover |
| Microphone | push to talk, open only while the talk shortcut is held |
| Input Monitoring | only if macOS refuses the listen-only input tap without it |

### Windows x64 (preview)

Requirements: Windows x64, Rust toolchain `1.98.1` (as pinned in the Makefile/CI), PowerShell 7 and .NET for WiX Toolset `5.0.2`, and a host Python 3.13 of the same minor as the pinned embeddable Python (`3.13.17`).

```powershell
pwsh clients/windows/packaging/build-msi.ps1 -HostPython python
```

The script builds `ScreenDive.exe` (Rust package `screendive-windows`, bin target `ScreenDive`), stages the pinned python.org embeddable Python and the brain from `scripts/brain-lock-windows.txt`, and publishes `clients/windows/packaging/out/ScreenDive-0.3.0-x64.msi`. It does not sign, upload or publish anything. For the client alone:

```powershell
cargo build --locked --release --manifest-path clients/Cargo.toml -p screendive-windows --bin ScreenDive
```

The installed layout is `bin\ScreenDive.exe`, `bin\screendive-brain.cmd`, `screendive.cmd`, `screendive-brain.cmd` and `brain\python\`. Dry run is the default; `--private APP` binds capture to one app. `clients/windows/packaging/check-msi.ps1` installs, checks and removes the MSI on a clean machine.

### Linux x86_64 (preview)

Requirements: Linux x86_64 with the Rust toolchain and the native libraries documented in `clients/linux/packaging/build-appimage.sh` (GTK/AT-SPI and the packaging tools it checks for).

```bash
clients/linux/packaging/build-appimage.sh      # writes .scratch/appimage/ScreenDive-linux-x86_64.AppImage
cargo build --locked --release --manifest-path clients/Cargo.toml -p screendive-linux
```

The AppImage entry point (`clients/linux/packaging/AppRun`) starts the brain on loopback if needed, then the client. `screendive-linux` shares the Rust runner with the Windows client; dry run is the default and `--private APP` binds capture to one app. The desktop entry is `clients/linux/packaging/screendive.desktop` and the icon is `clients/linux/packaging/screendive.svg`.

### Brain and command line only

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install -e ".[dev]"             # add ",voice" for the live microphone; ".[local-stt]" for on-device STT
screendive doctor                   # permissions, keys (names only), selected model, what to fix
screendive run --provider fake:demo --decider local --text "show me a dry run"
```

For the command line only, grant permissions to the terminal you run it from (the Mac app needs them on ScreenDive itself). `--dry-run` prints the commands and events without injecting anything; `--live` acts and asks for confirmation first. Press **Esc twice** within one second to stop everything.

```bash
export OPENROUTER_API_KEY=...
screendive run --dry-run --text "search for Jev in the browser" \
  --provider openrouter:anthropic/claude-haiku-5.5 --decider openai:gpt-6-luna
screendive run --voice-file hello.wav --provider gemini:gemini-3.1-flash-lite
screendive replay runs/             # timing table of the last run
```

## What it does

- **Native macOS app:** menu-bar app, push to talk (hold Control+Space by default; Control+Shift+Space on multi-layout Macs), on-screen companion, and four modes: Dry-run, Background (default; acts inside the target app while your pointer stays put), Drive (real mouse and keyboard, opt-in), and Guide (explains, points and draws, never acts).
- **Any model:** one `vendor:model` string selects the planner. No vendor SDKs; adapters are thin HTTP clients.
- **Fast decisions:** bounded yes/no and pick-one questions go to a decision model (OpenAI Decisions, structured output from any provider, TypeSafe/Jev, Nemotron, or offline heuristics) while the planner keeps streaming.
- **Streaming commands:** the planner writes one command per line (`click`, `type`, `press`, `drag`, `scroll`, `say`, `done`, ...) and each line is safety-checked and dispatched as it completes.
- **Continuous screen and voice:** change-gated screen capture, partial voice transcripts, push-to-talk audio, optional on-device speech models and local Whisper server support.
- **Instant commands without a model:** common requests such as "scroll down", "next tab", "zoom in", "click", "type hello" and "open Safari" match a small grammar and pass through the same safety gate and modes.
- **Live voice (preview):** an always-on realtime model (Gemini Live by default, or OpenAI Realtime) hears you, sees the screen and acts through tools while you talk.
- **MCP server:** `screendive mcp` exposes `screendive_observe`, `screendive_run_task`, `screendive_task_status`, `screendive_tasks`, `screendive_act`, `screendive_decide`, `screendive_point`, `screendive_stop` and `screendive_set_mode` to other agents over stdio or token-protected loopback HTTP.
- **Local timing logs:** six clocks per action in local JSONL under `runs/`; `screendive replay` prints them.

## How it works

```mermaid
flowchart LR
    S[Screen stream<br/>change-gated, timestamped] --> P
    V[Voice<br/>partial transcripts] --> D
    D{Decision model<br/>for me? done? risky?} --> P
    P[Planner model<br/>one command per line] -->|each line as written| G
    D --> G
    G[Safety gate<br/>rules, risk, confirmation] --> E[Executor<br/>mouse and keyboard]
    E --> M[Your machine]
    M -->|fresh frames| S
    U[You: Esc twice,<br/>mouse or keyboard] -.->|stop or pause| E
```

- `src/screendive/` - Python brain: CLI, WebSocket server, session loop, safety gate, providers, decision backends, audio/STT, MCP, updater, config and data-directory management.
- `app/` - Swift package: `ScreenDiveCore` (protocol, planning, safety), `ScreenDiveClient` (capture, executor, input, overlay), `ScreenDiveApp` (menu-bar UI), the headless `screendive-client`, and `FixtureApp` for end-to-end tests.
- `clients/` - Rust workspace: `screendive-protocol`, `screendive-client-core`, `screendive-windows`, `screendive-linux`, and the Rust brain crates (`screendive-gate`, `screendive-lines`, `screendive-pycompat`).
- `protocol/screendive-protocol.v1.json` - the client-brain wire contract (JSON Schema draft 2020-12), validated by Python, Swift and Rust tests.
- `packaging/`, `clients/*/packaging/`, `scripts/` - Homebrew cask template, WiX MSI, Linux AppImage, DMG build and CI helpers.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the component map, session flow and extension points.

## Configuration

Lookup order (later wins): defaults, `~/.config/screendive/config.toml`, `./screendive.toml`, environment (`SCREENDIVE_*`), CLI flags. Any config field can be set with `SCREENDIVE_<FIELD>` (for example `SCREENDIVE_MAX_TURNS`, `SCREENDIVE_DATA_DIR`, `SCREENDIVE_PROVIDER`, `SCREENDIVE_DECIDER`). Keys are read from environment variables at call time (`.env.example` lists the names) and are never written to disk by the brain; the Mac app stores keys in the login Keychain.

```toml
# ~/.config/screendive/config.toml
provider = "openrouter:anthropic/claude-haiku-5.5"
decider = "openai:gpt-6-luna"
stt_language = "en"            # optional ISO 639-1 code for speech-to-text and planning

[base_urls]
ollama = "http://127.0.0.1:11434/v1"
```

Data lives in `~/.screendive` (override with `SCREENDIVE_DATA_DIR` or `data_dir`): `app-notes.json`, `client-consent.json`, task store and model catalog. The Mac app uses `~/Library/Application Support/ScreenDive` (`readiness.json`, `brain.json`, `history.json`) and logs in `~/Library/Logs/ScreenDive`. See [docs/CONFIGURATION.md](docs/CONFIGURATION.md) for the full field and environment reference.

### Models and providers

| Provider string | Uses |
| --- | --- |
| `openai:<model>` | OpenAI Responses API, streamed |
| `openai-realtime:<model>` | OpenAI Realtime over WebSocket |
| `anthropic:<model>` | Anthropic Messages API, streamed |
| `gemini:<model>` | Google Gemini, streamed |
| `gemini-live:<model>` | Gemini Live API (audio and frames in) |
| `gemini-computer-use:<model>` | Gemini Computer Use, actions converted to commands |
| `openrouter:<model id>` | any model on OpenRouter |
| `deepseek:<model>` | DeepSeek Chat Completions |
| `ollama:<model>`, `lmstudio:<model>`, `vllm:<model>`, `openai-compatible:<model>` | local or self-hosted servers |
| `chatgpt:` or `chatgpt:<model>` | your ChatGPT plan through the signed-in Codex CLI, without an API key |

Decision backends (`--decider`): `openai:<model>` (OpenAI Decisions API), `structured:<provider string>`, `jev` / `jev:openrouter:...` (TypeSafe), `nemotron` (self-hosted, text only), or `local` (offline heuristics, the fallback when no key is set).

Speech-to-text (`--stt`): `openai:gpt-4o-mini-transcribe` by default, `deepseek:asr`, `gemini:<model>`, local Whisper through `--stt whisper-local` (loopback only), or on-device models (`parakeet:v3`, `canary:180m-flash`, `whisper:small`, `whisper:turbo`) downloaded through `screendive speech-model install <model>`. `SCREENDIVE_WHISPER_LOCAL_BASE_URL` overrides the local Whisper address.

`BENCHMARKS.md` records the upstream benchmark results and `scripts/bench_speed.py` / `make bench-speed` reproduces the offline speed benchmark. They describe the Freefall-derived engine; they are not independent Screen Dive measurements.

## Safety and privacy

- **Disclosure first:** the app shows one screen naming every hosted service that receives screen frames, voice and accessibility text, and sends nothing before you accept. The menu bar shows what is sent and to whom. Private mode limits capture to one app.
- **Background by default:** the app acts inside the target app without moving your pointer. Dry-run posts nothing. Drive needs an explicit opt-in.
- **Confirmations:** sending messages or email, deleting, purchases, payments, entering credentials, quitting an app and closing a window or tab ask first, enforced on your machine. Quitting and closing always ask.
- **Kill switch and takeover:** Esc twice within one second stops everything and releases held keys; real mouse or keyboard input pauses the agent in Drive and Dry-run modes.
- **Passwords stay out:** secure field values are never read or sent; password-manager desktop windows are blacked out on macOS, Windows and Linux X11 by default (browser extension popups and Linux Wayland are not covered).
- **Typed text is not logged:** logs and history keep only length and kind, such as `[typed 12 chars: password]`.
- **No telemetry:** timing logs stay local; the only network traffic goes to the providers you configure.
- **MCP stays local:** HTTP binds to `127.0.0.1` and requires a bearer token (`SCREENDIVE_MCP_TOKEN`). Anyone with the token can use the same brain and see screen images.

Full details are in [SECURITY.md](SECURITY.md). Report vulnerabilities privately as described there.

## Use from other agents (MCP)

```bash
screendive mcp                                   # stdio
SCREENDIVE_MCP_TOKEN=$(openssl rand -hex 32) screendive mcp --http 127.0.0.1:8766
```

Claude Code: `claude mcp add screendive -- screendive mcp`. Codex (`~/.codex/config.toml`): `[mcp_servers.screendive]` with `command = "screendive"` and `args = ["mcp"]`. Cursor (`.cursor/mcp.json`): `{ "mcpServers": { "screendive": { "command": "screendive", "args": ["mcp"] } } }`.

## Development and tests

```bash
make test                 # Python tests, then Swift tests
make test-python          # pytest through .venv
make test-swift           # app/scripts/test.sh
make test-all             # brain, macOS, Windows and Linux clients, protocol (clients/MONOREPO.md)
make ci                   # merge gate: lint, schema, tests with coverage, Rust, Swift, security
make demo                 # scripted dry run, no key needed
```

Tests run offline with fake models, fixture audio and a simulated `FixtureApp`; no network and no real input. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, the merge gate and review rules, [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for toolchains and platform build notes, and [docs/RELEASING.md](docs/RELEASING.md) for the release workflow and signing/update-key setup.

```bash
pytest                                    # Python brain tests (needs the pinned dev extras)
cargo test --locked --manifest-path clients/Cargo.toml
(cd app && ./scripts/test.sh)             # macOS only
```

## Repository layout and assets

- `assets/` - Screen Dive brand marks, wordmarks, hero graphic and Windows app/installer icon (`screendive.ico`).
- `docs/` - static documentation site and guides; `docs/assets/` holds site copies of the brand marks. `upstream/freefall/` preserves the unmodified upstream README, LICENSE, docs site, release notes, screenshots and icon for attribution.
- `upstream/freefall/` - provenance snapshot; not built, shipped or overwritten by Screen Dive packaging.
- `NOTICE`, `THIRD_PARTY.md`, `LICENSE` - attribution, third-party components and the preserved MIT notice.

## Attribution and license

Screen Dive is MIT licensed; see [LICENSE](LICENSE), [NOTICE](NOTICE) and [THIRD_PARTY.md](THIRD_PARTY.md).

It is an independently branded derivative of **Freefall** (https://github.com/walidboulanouar/freefall), Copyright (c) 2026 Freefall contributors, also MIT licensed. The upstream architecture and code remain the work of the Freefall contributors. Screen Dive's branding, identity, packaging, assets and documentation changes are by Zohin-X / Haani Faad. Screen Dive is not affiliated with or endorsed by the Freefall project, OpenAI, Skydive, Opensky or SPARK. The optional pointer lane talks to Dexter-1 by Steelman Labs (Apache 2.0); it is not bundled.
