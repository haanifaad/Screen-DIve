# Screen Dive — Integration Architecture

This document defines how selected OpenSky capabilities and architectural improvements integrate into Screen Dive's **Python Brain + Native Client** architecture without violating Electron-avoidance, SPARK 2.0 isolation, or safety invariants.

---

## 1. Architectural Boundaries & Ownership

| Layer | Repository Paths | Authoritative Responsibilities |
| --- | --- | --- |
| **Python Brain** | `src/screendive/` | Model providers, decision backends, session loop, instant command grammar, `SafetyGate`, workflow/routine orchestration, speech-to-text, local model manager, diagnostics aggregation, updater logic. |
| **Shared Protocol** | `protocol/screendive-protocol.v1.json`, `clients/protocol/` | Versioned JSON Schema Draft 2020-12 wire contract (`Envelope`, `SessionCreate.capabilities`, binary media frames). |
| **Native Clients** | `app/` (Swift 6), `clients/windows/` (Rust), `clients/linux/` (Rust), `clients/core/` (Rust) | OS screen capture, accessibility tree extraction (`AX`/`UIA`/`AT-SPI`), input injection, native overlays/UI, local keychain/credential storage, user-input interruption, client-side diagnostics probes. |
| **Safety Layer** | `src/screendive/safety/`, `clients/brain/gate/` | Disclosure consent, `SafetyGate` (hard deny, always-confirm, risk decider, element floor), password-manager blackouts, secure-field redaction, double-Esc kill switch, human takeover pause. |
| **Storage Layer** | `~/.screendive/`, `~/.config/screendive/config.toml`, OS Keychain / Credential Manager | User config, `routines.json`, `app-notes.json`, `client-consent.json`, `runs/*.jsonl` timing logs, downloaded local model weights (`~/.screendive/models/`). |
| **Packaging Layer** | `scripts/`, `packaging/`, `clients/*/packaging/` | Signed `.dmg`, WiX `.msi`, `.AppImage`, Homebrew cask, Ed25519-signed `screendive-update.json` manifests. |

---

## 2. High-Level Data Flow & SPARK 2.0 Isolation

```text
  [ User Entry Point: ScreenDive.app / ScreenDive.exe / screendive-linux / CLI ]
         │  (NO SPARK agent bridge; MCP server isolated from SPARK)
         ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │ Native Client (macOS Swift / Windows Rust / Linux Rust)             │
  │  • Advertises capabilities in `session.create`                      │
  │  • Streams JPEG frames + PCM16 audio + AX elements (with states)    │
  │  • Renders overlays (draw, numbered badges, confirmation, settings) │
  └──────────────────────────────┬──────────────────────────────────────┘
                                 │  ws://127.0.0.1:8765/v1/session
                                 ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │ Python Brain (`src/screendive/`)                                    │
  │  1. Instant Grammar (`instant.py`) + Localized Phrasebook           │
  │  2. Workflow Engine (`tasks/routines.py` + `expect` + learning)     │
  │  3. Planner (`providers/`) + Parallel Decider (`decide/`)           │
  │  4. `SafetyGate` (`safety/gate.py`) — validates EVERY action        │
  └──────────────────────────────┬──────────────────────────────────────┘
                                 │  HTTPS / Loopback Local Server
                                 ▼
  [ Cloud Providers (OpenAI, Gemini, Anthropic, OpenRouter, DeepSeek,   ]
  [ TrustedRouter, Vercel, Azure) OR Local Servers (llama-server/Ollama)]
```

### SPARK 2.0 Isolation Invariants
* Screen Dive launches **only** via its user-facing entry points (`ScreenDive.app`, `ScreenDive.exe`, `screendive-linux`, or explicit user `screendive` CLI).
* `src/screendive/mcp/__init__.py` remains a user-configured local tool (`127.0.0.1` + `SCREENDIVE_MCP_TOKEN`) and **must never** be registered, discovered, or invoked by SPARK 2.0 agents.
* Data directories (`~/.screendive`, `~/Library/Application Support/ScreenDive`), Keychain services, and Windows `UpgradeCode` remain strictly separate.

---

## 3. Feature-by-Feature Integration Design

### 3.1 Cross-Platform Capability Registry & Detection
* **Owner:** Shared Protocol + Native Clients + Python Brain.
* **Files to extend:** `protocol/screendive-protocol.v1.json` (`x-capabilities`), `clients/core/src/session.rs`, `app/Sources/ScreenDiveClient/ClientSession.swift`, `src/screendive/server/session.py`.
* **Design:** Extend `session.create.capabilities` beyond `["ax.query", "ax.elements", "live", "voice.out", "draw", "draw.visible", "routines"]` with `"overlay.numbers"`, `"ax.states"`, `"record"`, `"ui.native"`, and `"diagnostics.probe"`. The Brain degrades gracefully when a client omits a capability (e.g., Windows/Linux without `draw` or `overlay.numbers`).
* **Platforms:** macOS, Windows, Linux. **Deps:** None. **Testing:** Protocol schema validation in Python, Swift, and Rust.

### 3.2 User-Facing Numbered Control Overlays (`show numbers` / `click N`)
* **Owner:** Python Brain (`instant.py`, `elements.py`) + Native Client (`DrawLayer.swift` / Rust overlay).
* **Files to extend:** `src/screendive/instant.py`, `src/screendive/commands.py`, `app/Sources/ScreenDiveClient/UI/DrawLayer.swift`.
* **New module:** `src/screendive/numbers.py` (collision-free badge layout and number-to-element `#N` resolution).
* **Protocol changes:** None strictly required if rendered via existing `step K #N` draw commands when `draw` is supported, or optional `overlay.numbers` capability for dedicated badge styling.
* **Security & Performance:** Runs 100% locally with zero model calls; `click N` resolves to `press #N` and still passes through `SafetyGate` (so clicking a numbered "Pay" or "Delete" button still triggers confirmation).
* **Platforms:** macOS (full), Windows/Linux (once overlay layer is implemented). **Testing:** Unit tests for badge collision avoidance and `SafetyGate` enforcement.

### 3.3 Workflow Learning & State Assertions (`expect` / `wait for`)
* **Owner:** Python Brain (`tasks/routines.py`, `server/routines.py`) + Native Clients (`AX.swift`, `uia.rs`, `atspi.rs`).
* **Files to extend:** `src/screendive/tasks/routines.py`, `src/screendive/server/routines.py`, `src/screendive/elements.py`, `protocol/screendive-protocol.v1.json` (`AXElements` schema).
* **New module:** `src/screendive/tasks/learning.py` (observes normalized executed steps post-gate, scrubs raw coordinates and typed text into `{{control}}` / `{{text}}` placeholders, never storing secrets).
* **Protocol changes:** Add optional `states` array/map (e.g., `selected`, `checked`, `expanded`, `enabled`) to elements in `ax.elements` (`protocol/screendive-protocol.v1.json`).
* **Security & Performance:** Inherits `routines.py` redaction (`redact.py`) and `_search_field` restrictions; `expect` checks run locally against `ElementTable` before falling back to the AI planner.
* **Platforms:** macOS, Windows (UIA `TogglePattern`/`SelectionItemPattern`/`ExpandCollapsePattern`), Linux (AT-SPI `StateSet`). **Testing:** Routine serialization, secret-scrubbing, and state-mismatch fallback tests.

### 3.4 Local-First AI & Resource-Aware Model Manager
* **Owner:** Python Brain (`audio/local_speech.py`, new `src/screendive/local_models.py`) + Native Settings/Onboarding UI.
* **Files to extend:** `src/screendive/audio/local_speech.py`, `src/screendive/config.py`, `src/screendive/providers/openai_compatible.py`, `app/Sources/ScreenDiveApp/SpeechModel.swift`.
* **Design:** Generalize `local_speech.py`'s SHA-256-pinned download/verification pattern into `local_models.py` for:
  1. **Hardware/Storage Preflight:** Check physical RAM (`>= 8 GB` for 2B VLM) and free disk space before download.
  2. **Resumable `.part` Downloads:** Stream with byte-cap and SHA-256 verification before atomic rename.
  3. **Managed `llama-server` / `whisper-server` Lifecycle:** Optional loopback-only (`127.0.0.1`) process manager, or seamless handoff to already-running Ollama/LM Studio.
* **Dependencies:** Optional `llama-server` binary in packaging (no new Python deps required).
* **Security & Performance:** Loopback-only binding (`127.0.0.1`), strict SHA-256 pinning, zero telemetry.
* **Platforms:** macOS (Apple Silicon), Windows x64, Linux x86_64. **Testing:** Mocked HTTP range/hash verification tests and RAM/disk gate unit tests.

### 3.5 Providers: TrustedRouter, Azure OpenAI, Cost Estimator & Gateway Probe
* **Owner:** Python Brain (`providers/`).
* **Files to extend:** `src/screendive/providers/__init__.py`, `src/screendive/providers/openai_compatible.py`, `src/screendive/config.py`, `src/screendive/tested_models.json`.
* **Design:**
  * **TrustedRouter:** Thin OpenAI-compatible preset in `providers/__init__.py` (`https://api.trustedrouter.com/v1`, `TRUSTEDROUTER_API_KEY`).
  * **Azure OpenAI:** Extend `openai_compatible.py` to detect `*.openai.azure.com` and attach `api-version` + `api-key` header.
  * **Gateway Probe:** Add a small `probe_gateway(base_url, api_key)` helper that tests vision + tool/line output with a 1×1 synthetic frame before saving settings.
  * **Cost Estimator:** Compute estimated hourly/session cost from `tested_models.json` rates in `cli.py` and client Settings.
  * **MiniCPM Live (Optional P3):** Add `src/screendive/live/minicpm.py` only if full-duplex local captioning is demanded; keep it read-only (never parse captions as actions).
* **Security:** Enforce HTTPS for non-loopback/non-private-IP gateways (matching Screen Dive's existing URL rules).

### 3.6 Native Windows & Linux GUI + Diagnostics + Updates
* **Owner:** Native Clients (`clients/windows/`, `clients/linux/`, `clients/core/`) + Packaging Layer.
* **Design:**
  * **Windows/Linux Tray & Bar:** Add a lightweight native system tray + minimal floating command bar (Win32/WinUI3 or `tao`/`tray-icon` + lightweight webview/native window in Rust — **not** Electron) sharing `screendive-client-core`.
  * **In-Session Diagnostics (`check my computer`):** Add a `diagnostics.probe` request/response or local client command that checks capture, display bounds, focus, pointer, and mic without leaking screenshots or window titles.
  * **Signed Updates:** Populate `src/screendive/update_keys.json` with Zohin-X's Ed25519 release public key and wire `screendive update` into Windows/Linux clients.

### 3.7 Localization (i18n) & Linux Compositor Support
* **Owner:** Python Brain (`src/screendive/i18n/`, `instant.py`) + Native Clients (`app/`, `clients/linux/`).
* **Design:**
  * **Closed Language Registry:** Port OpenSky's closed 74-language code list (`src/screendive/i18n/languages.py`) and localized instant-command phrasebook (`scroll`, `open`, `stop`) so `stt_language` and prompt instructions remain injection-safe.
  * **Linux Compositors:** Keep `clients/linux/src/portal_dbus.rs` as primary Wayland path; add optional compositor-specific adapters (`clients/linux/src/sway_niri.rs` for `swaymsg`/`niri msg` scroll + screenshot, and documented Hyprland window rules).

### 3.8 Sandboxed Browser Lane (P2)
* **Owner:** Optional isolated helper (`clients/browser/` or Playwright/Chromium subprocess) + `SafetyGate`.
* **Design:** Rather than embedding Electron, provide an opt-in ephemeral Chromium profile (`--user-data-dir` temp, same-origin CSP, no downloads/popups) driven via CDP and gated by `SafetyGate` per click/submit. Only justified after core Windows/Linux native UX is complete.

### 3.9 Plugin Architecture Assessment
* **Recommendation:** **Do NOT build a general third-party plugin runtime.** Screen Dive already has clean internal registries (`VENDORS` in `providers/__init__.py`, `decide/`, `live/`, `audio/stt.py`) and an external **MCP server** (`src/screendive/mcp/__init__.py`). A dynamic plugin loader would weaken dependency pinning (`pyproject.toml`) and `SafetyGate` guarantees.
