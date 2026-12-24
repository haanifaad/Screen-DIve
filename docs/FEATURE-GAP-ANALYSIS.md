# Screen Dive vs. OpenSky — Feature Gap Analysis

> **Scope & Verification:** This analysis is based on direct inspection of the Screen Dive repository (`src/screendive/`, `app/`, `clients/`, `protocol/screendive-protocol.v1.json`, `packaging/`, `docs/`) and the OpenSky reference repository (`for referance/opensky-main/app/`, `bin/`, `design/`, `docs/`, `packaging/`, `scripts/`, `package.json`, `LICENSE`). Both projects are MIT-licensed (`LICENSE`, `for referance/opensky-main/LICENSE`). No production code was modified during this analysis.

---

## 1. Architectural Baseline Comparison

| Dimension | Screen Dive | OpenSky (`0.9.11`) |
| --- | --- | --- |
| **Runtime Architecture** | Split **Python 3.11+ Brain** (`src/screendive/`) + **Native Clients** (Swift 6 on macOS `app/`, Rust on Windows `clients/windows/` and Linux `clients/linux/`) communicating over loopback WebSocket (`ws://127.0.0.1:8765/v1/session`) governed by JSON Schema Draft 2020-12 (`protocol/screendive-protocol.v1.json`). | Monolithic **Electron** desktop app (`app/main.js`) with Node.js main process, HTML/CSS/JS renderer windows, and OS-specific helper binaries/scripts (`app/controls/windows-helper.cs`, `app/gnome-portal.py`, `vendor/whisper/`, `vendor/llama/`). |
| **Control & Safety** | Line-by-line streaming command grammar (`src/screendive/commands.py`), parallel fast decision model (`src/screendive/decide/`), local `SafetyGate` (`src/screendive/safety/gate.py`) with Rust parity crate (`clients/brain/gate/`). | Tool-call JSON responses from models, local action guard (`app/controls/guard.js`), per-action approval UI (`app/controls/review.js`). |
| **Execution Modes** | `dry-run`, `background` (default; AX/UIA/AT-SPI without moving pointer), `drive` (real mouse/keyboard), `guide` (overlay annotations/drawings only). | Bar + floating blue pointer + overlay labels; background control where supported; explicit confirmation gates. |
| **SPARK 2.0 Isolation** | Strict isolation: Screen Dive has its own bundle ID (`com.zohinx.screendive`), keychain/data dirs (`~/.screendive`), and must never be bridged to SPARK agents. | Standalone single-purpose app. |

---

## 2. Category-by-Category Comparison

### Category 1 — GUI and Distribution

| Capability | OpenSky | Screen Dive | Status |
| --- | --- | --- | --- |
| **macOS GUI, Onboarding, Settings, Overlays** | Electron bar (`app/bar.js`), setup (`app/setup.js`), settings (`app/settings.js`), overlay (`app/overlay.js`). | Native Swift 6 menu-bar app (`app/Sources/ScreenDiveApp/`): `OnboardingView.swift`, `SettingsView.swift`, `PopoverView.swift`, `ShareView.swift`, `DrawLayer.swift`, `DrawOverlay.swift`, `Companion.swift`. | **Screen Dive Better (macOS)** |
| **Windows & Linux Native GUI** | Full Electron bar, setup wizard, settings, and overlays on Windows and Linux. | Preview Rust CLI/headless runners (`clients/windows/`, `clients/linux/`) with disclosure prompt; no native settings/onboarding/overlay GUI yet (`x-todo` in `protocol/screendive-protocol.v1.json`). | **Missing on Win/Linux** |
| **Signed Installers & Releases** | Signed/notarized macOS `.dmg`/`.zip`, signed Windows Setup `.exe`/`.zip`, Linux `.AppImage`/`.tar.gz` (`package.json` `build` config). | Packaging scripts exist (`scripts/build_dmg.sh`, `clients/windows/packaging/build-msi.ps1`, `clients/linux/packaging/build-appimage.sh`, `packaging/homebrew/screendive.rb`), but no published/signed releases yet. | **Partial (Build scripts exist; signing/publishing pending)** |
| **Automatic Updates** | Background GitHub release checks, download, and install-on-quit (`app/updates.js`). | Ed25519-verified manifest updater implemented (`src/screendive/update.py`, `app/Sources/ScreenDiveCore/UpdateCheck.swift`, `UpdateInstall.swift`), but `src/screendive/update_keys.json` is empty (`no_key`) and Windows/Linux clients don't invoke it yet. | **Partial (Better security design in Screen Dive; key/client wiring missing)** |

### Category 2 — Desktop Interaction

| Capability | OpenSky | Screen Dive | Status |
| --- | --- | --- | --- |
| **Accessible Element Identification** | `app/controls/map.js` + platform helpers (`mac.js`, `windows.js`, `linux.js`). | `app/Sources/ScreenDiveClient/AX.swift` + `Elements.swift`, `clients/windows/src/uia.rs`, `clients/linux/src/atspi.rs`, `src/screendive/elements.py` (`#N` table). | **Existing (Screen Dive stronger on strict element-only commands)** |
| **Numbered Control Overlays (`show numbers` / `click 2`)** | User-facing numbered badges laid out over active window controls without AI (`app/controls/numbers.js`). | Internal `#N` element table for the model and `step K #N` drawing verb in `DrawLayer.swift`, but no user-facing `show numbers` / `click N` local command flow. | **Missing (User-facing flow)** |
| **Sandboxed Browser Automation (`open browser <url>`)** | Isolated Electron `BrowserWindow` with ephemeral partition, same-origin CSP/request filtering, form-fill by control name, per-action approval (`app/browser/index.js`, `app/browser/control.js`, `app/browser-commands.js`). | No isolated browser window. Interacts with user's existing browser via OS accessibility/input and `BROWSER_ONLY` instant shortcuts (`src/screendive/instant.py`). | **Missing** |
| **Per-Action Permission & Safety Gate** | `app/controls/guard.js` + `app/controls/review.js` (pay/delete/send/run/move/agree). | `src/screendive/safety/gate.py` (4-tier check: hard deny, always-confirm, decider risk score, element name floor + fast path) + `clients/brain/gate/`. | **Screen Dive Better** |

### Category 3 — Workflow Intelligence

| Capability | OpenSky | Screen Dive | Status |
| --- | --- | --- | --- |
| **Saved & Replayable Workflows** | `app/workflows.js`: named workflows, `{{field}}` parameters, JSON persistence, replay. | `src/screendive/tasks/routines.py` + `src/screendive/server/routines.py`: portable `Step` (`press`, `focus`, `type`, `plan`) resolved against `ElementTable`, up to 32 routines (`routines.set`). | **Partial / Existing** |
| **Workflow Learning (`learn workflow <name>`)** | `app/workflow-learning.js`: `WorkflowLesson` records normalized desktop actions (scrubbing typed text/coordinates into `{{text}}`/`{{control}}` placeholders) and drafts a `save workflow` command. | No interactive recording/learning mode; routines are derived from acknowledged tasks or `routines.set`. | **Missing** |
| **State Assertions (`expect selected/checked/...`) & `wait for`** | `app/workflows.js` supports `expect selected/unselected/checked/unchecked/expanded/collapsed/named` and `wait for` against native control states. | `Step` only checks element presence, `enabled`, and non-dialog status; no state-value assertions (`checked`, `selected`, `expanded`) or `wait for`. | **Missing** |
| **Failure Detection & Recovery** | Halts on assertion mismatch or missing target. | `server/routines.py` returns `None` on stale/missing element to hand off seamlessly to the AI planner while holding the acting lock. | **Screen Dive Better (AI fallback), Missing (explicit state assertions)** |

### Category 4 — Audio and Local AI

| Capability | OpenSky | Screen Dive | Status |
| --- | --- | --- | --- |
| **Local Speech-to-Text** | Bundles `whisper-server` + `ggml-base-q5_1.bin` in Mac/Windows installers (`package.json`, `app/whisper.js`). | `src/screendive/audio/local_speech.py` (`onnx-asr` + `onnxruntime` for `parakeet:v3`, `canary:180m-flash`, `whisper:small`, `whisper:turbo` with SHA-256 verification) + `whisper-local` HTTP server support (`audio/stt.py`). Requires `[local-stt]` extra; not bundled in Windows/Linux preview yet. | **Partial (Screen Dive has richer model catalog & hash verification; lacks default Win/Linux bundling)** |
| **Local Vision Models & One-Click Install** | `app/on-device.js`: `OnDevice` manages `llama-server` + `Qwen3-VL-2B-Instruct-Q4_K_M.gguf` (1.9 GB) with 8 GB RAM / 3 GB disk checks and resumable `.part` downloads. | Supports `ollama:`, `lmstudio:`, `vllm:`, `openai-compatible:` (`src/screendive/providers/openai_compatible.py`), but no built-in `llama-server` runner or one-click GGUF downloader/hardware check. | **Missing (One-click local vision + HW check)** |

### Category 5 — Session Management

| Capability | OpenSky | Screen Dive | Status |
| --- | --- | --- | --- |
| **Screen Recording (`record 1-15`)** | Saves silent WebM clips (1–15 s) to Movies/Videos (`app/main.js`). | Not implemented. | **Missing** |
| **Session Diagnostics** | `app/diagnostics.js` (`check my computer` / `use this window` probes). | `screendive doctor` CLI + `app/Sources/ScreenDiveCore/DiagnosticReport.swift` (redacted issue report with facts, last task stats, allowlisted brain log lines). | **Screen Dive Better (redacted report); Missing (in-session `check my computer` protocol probe)** |
| **Coach Interface** | `app/coach.js` + `coach.html`: guided 3-step practice cards during onboarding. | `app/Sources/ScreenDiveApp/OnboardingView.swift` runs a dry-run practice, but no dedicated cross-platform floating coach card. | **Partial** |
| **Latency & Timing Measurements** | Ad-hoc benchmark scripts (`scripts/check-scroll.js`, `docs/latency.md`). | Built-in `SessionClock` + 6 per-action clocks (`observation`, `transport`, `inference`, `dispatch`, `app_response`, `feedback`) logged to local JSONL and `screendive replay` (`src/screendive/clock.py`). | **Screen Dive Better** |

### Category 6 — Providers

| Capability | OpenSky | Screen Dive | Status |
| --- | --- | --- | --- |
| **Core Cloud & Local Providers** | ChatGPT (Codex), OpenAI, Google Gemini/Live, OpenRouter, Vercel AI Gateway, DeepSeek, Custom OpenAI-compatible. | All of the above PLUS Anthropic (`anthropic.py`), Gemini Computer Use (`gemini_computer_use.py`), OpenAI Realtime (`openai_realtime.py`), and multi-backend `decide/` (`openai_decisions`, `gemini_decisions`, `jev`, `nemotron`, `structured`, `local`). | **Screen Dive Better** |
| **TrustedRouter** | `app/trustedrouter.js` (`https://api.trustedrouter.com/v1`). | Not in `src/screendive/providers/__init__.py`. | **Missing (Trivial adapter)** |
| **MiniCPM Live** | `app/minicpm.js` (WebSocket full-duplex `llama.cpp-omni` captioning). | Not in `src/screendive/live/`. (`live/` has `gemini`, `openai`, `qwen`, `interactions`, `fake`). | **Missing** |
| **Azure OpenAI & Custom Gateway Testing** | Explicit `*.openai.azure.com` handling + 4-model probe during setup (`app/vercel.js`, `app/connections.js`). | `openai_compatible.py` supports custom `base_url`, but no Azure `api-version` / deployment-name UX or setup-time model capability probe. | **Partial** |
| **Provider Cost Estimation** | `app/controls/cost.js` + `docs/costs.md` (interactive hourly/session estimates). | `tested_models.json` / `model_picks.json` record `cost_usd_per_task` for benchmarks, but no user-facing cost estimator in UI/CLI. | **Partial** |

### Category 7 — Localization and Linux

| Capability | OpenSky | Screen Dive | Status |
| --- | --- | --- | --- |
| **Multi-Language UI & Voice Commands** | `app/i18n.js` (en, ko, zh-Hans, zh-Hant), `app/languages.js` + `phrases.json` (74-language whisper/prompt routing + localized scroll/open/stop). | `stt_language` config (`config.py`), English instant commands + Spanish browser shortcuts (`instant.py`). No UI localization or localized voice command phrasebook. | **Missing** |
| **Linux Wayland / GNOME Portal** | `app/gnome.js` + `app/gnome-portal.py` (ScreenCast + RemoteDesktop portal helper, XWayland overlay relaunch). | `clients/linux/src/portal_dbus.rs` + `pw.rs` (native Rust D-Bus ScreenCast, RemoteDesktop, GlobalShortcuts portals + PipeWire). | **Screen Dive Better (Native Rust D-Bus/PipeWire vs Python helper)** |
| **Hyprland / Sway / niri Support** | `packaging/omarchy/opensky.lua`, `app/wayland.js` (niri/Sway `niri msg` / `swaymsg` scroll & copy_region). | Not specifically targeted; relies on standard XDG Desktop Portal (`portal_dbus.rs`) and X11 (`x11.rs`). | **Missing (Compositor-specific fallbacks)** |

### Category 8 — Developer Infrastructure

| Capability | OpenSky | Screen Dive | Status |
| --- | --- | --- | --- |
| **Headless CLI** | `bin/opensky-cli.js` + `app/headless/` (`--json` NDJSON, terminal approver). | `screendive run` / `screendive doctor` / `screendive replay` (`src/screendive/cli.py`) + `screendive-client` (`app/Sources/screendive-client/`). | **Existing (Equivalent/Better)** |
| **Design System & Screen-State Catalog** | `design/tokens.json`, `COMPONENTS.md`, `FLOWS.md`, `SCREENS.md`, `prototype.html`, `design/screens/*.jpg`. | `app/Sources/ScreenDiveClient/UI/Theme.swift`, `DrawShots.swift`, `DemoStage.swift`, but no cross-platform token spec or screen-state catalog. | **Missing (Cross-platform design spec)** |
| **Desktop & Latency Benchmarks** | `scripts/desktop-bench.js`, `demo/`, `docs/desktop-benchmarks.md`, `docs/latency.md`. | `scripts/bench_speed.py`, `BENCHMARKS.md`, `src/screendive/bench_live.py`, `FixtureApp`. | **Existing (Different focus: Screen Dive measures 6-clock speed & model safety; OpenSky measures desktop click/stop accuracy)** |

---

## 3. Summary Lists

### Reusable Architectural Concepts (License: Both MIT)
Because OpenSky is Electron/Node.js and Screen Dive is Python/Swift/Rust, **no OpenSky JS/HTML code should be copied directly**. The following *concepts* translate cleanly:
1. **Closed-vocabulary workflow learning (`WorkflowLesson`):** Recording normalized actions while scrubbing raw typed text and coordinates into `{{text}}`/`{{control}}` placeholders.
2. **State assertions (`expect`) on native controls:** Checking `selected`, `checked`, `expanded` before executing the next workflow step.
3. **User-facing numbered control layout (`numbers.js`):** Collision-avoiding badge placement around accessible controls, mapped to local `click N` commands.
4. **Hardware/storage preflight for local models (`on-device.js`):** Checking RAM, free disk space, and resumable SHA-256-verified `.part` downloads before starting local inference.
5. **74-language closed code list + localized instant-command phrasebook (`languages.js`):** Keeping STT language routing and prompt instructions injection-safe.
6. **In-session `check my computer` diagnostics probe (`diagnostics.js`):** Non-destructive, privacy-safe probe of capture, display, focus, pointer, and voice readiness.

### Features That Should NOT Be Adopted
1. **Electron / Node.js Runtime or Dual Control Engines:** Would violate Screen Dive's native Swift/Rust + Python Brain architecture and bloat memory/attack surface.
2. **Python GNOME Portal Helper (`gnome-portal.py`):** Screen Dive already has a superior native Rust D-Bus + PipeWire implementation (`clients/linux/src/portal_dbus.rs`, `pw.rs`).
3. **OpenSky's Ad-Hoc Confirmation Guard (`guard.js`) Replacing `SafetyGate`:** Screen Dive's 4-tier `SafetyGate` + Rust parity crate (`clients/brain/gate/`) is more rigorous and must remain the single source of truth.
4. **Unverified Auto-Updates:** Screen Dive must keep its Ed25519 manifest signature requirement (`src/screendive/update.py`) rather than adopting unsigned/keyless release fetches.
5. **Any Bridge to SPARK Agents:** Screen Dive's MCP server (`src/screendive/mcp/__init__.py`) and runtime must remain strictly isolated from SPARK 2.0 agent execution.
