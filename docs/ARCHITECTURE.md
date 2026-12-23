# Screen Dive architecture

Screen Dive keeps the Freefall foundation's architecture: a Python "brain" that
talks to models and enforces safety, and native clients on each platform that
capture the screen, observe accessibility state and inject input. Screen Dive's
own changes are identity, branding, packaging, storage names and documentation;
the component map below describes the code as it exists in this tree.

## Components

| Path | Language | Role |
| --- | --- | --- |
| `src/screendive/` | Python 3.11+ | Brain package: CLI (`screendive`), loopback WebSocket server, session loop, planner/decider dispatch, safety gate, providers, audio and speech-to-text, MCP server, updater, config and data-directory management. |
| `app/` | Swift 6 (macOS 14+) | Swift package with `ScreenDiveCore` (protocol types, planning, safety), `ScreenDiveClient` (ScreenCaptureKit capture, accessibility, input, overlay, audio), `ScreenDiveApp` (menu-bar app `ScreenDive.app`), headless `screendive-client`, and `FixtureApp` for end-to-end tests. |
| `clients/protocol/` | Rust | Wire types shared by the Rust clients, checked against the JSON Schema. |
| `clients/core/` | Rust | Shared client runner: session loop, safety/line handling, brain connection. |
| `clients/windows/` | Rust | Windows client (`ScreenDive.exe`) with Windows capture, UI Automation, input injection and packaging. |
| `clients/linux/` | Rust | Linux client (`screendive-linux`) with X11/Wayland capture, AT-SPI, input and AppImage packaging. |
| `clients/brain/{gate,lines,pycompat}/` | Rust | Rust ports of the safety gate, command-line parser and Python compatibility helpers used by the clients; parity-tested against the Python brain. |
| `protocol/screendive-protocol.v1.json` | JSON Schema 2020-12 | The client-brain wire contract, validated by Python, Swift and Rust tests. |
| `packaging/`, `clients/*/packaging/`, `scripts/` | shell / PowerShell / Python | Homebrew cask template, WiX MSI, AppImage, DMG, install scripts, brand asset generator and CI helpers. |

## Session flow

1. A client connects to the brain over the loopback WebSocket
   (`ws://127.0.0.1:8765/v1/session`) or the brain runs standalone from the CLI.
2. The client streams screen frames. Frames are change-gated on a small
   thumbnail, timestamped, downscaled (`max_edge`) and compressed as JPEG, and
   can be restricted to one app in Private/Background mode.
3. Voice arrives as push-to-talk audio or partial transcripts; speech-to-text
   runs through the configured provider, a local Whisper server or on-device
   models.
4. The planner writes one command per line (`click`, `type`, `press`, `drag`,
   `scroll`, `say`, `done`, ...). A decision model answers bounded yes/no and
   pick-one questions (is this for me, is the task done, is this risky, is the
   plan stale) while the planner keeps streaming.
5. Every line passes the safety gate on the machine: allow/deny rules, the
   mutating-action risk check, and confirmation for irreversible actions
   (send, delete, purchase, payment, credentials, quit, close). Only then is it
   dispatched to the client, which executes it in the selected mode.
6. Fresh frames flow back after each action. Esc twice within one second stops
   everything; real mouse or keyboard input pauses the agent.

## Modes

| Mode | Behaviour |
| --- | --- |
| `dry-run` | Nothing is injected; the planner's lines are printed and checked. |
| `background` | Acts inside the target app without moving the physical pointer. |
| `drive` | Real mouse and keyboard movement; opt-in and disabled by default for non-app clients. |
| `guide` | Explains, points and draws on an overlay; never acts. |

## Extension points

- **Model providers:** one `vendor:model` string selects the planner. Adapters
  are thin HTTP/WebSocket clients in `src/screendive/providers/` (OpenAI,
  Anthropic, Gemini, Gemini Live, OpenRouter, DeepSeek, OpenAI-compatible and
  local servers).
- **Decision backends:** OpenAI Decisions, structured output from any provider,
  TypeSafe/Jev, Nemotron, and offline local heuristics.
- **Speech-to-text:** hosted providers, a loopback-only local Whisper server, or
  optional on-device models installed through `screendive speech-model install`.
- **Pointer lane (optional):** `point "..."` lines hand one mouse step to
  Dexter-1 by Steelman Labs (Apache-2.0, not bundled); configure with
  `SCREENDIVE_POINTER` / `SCREENDIVE_DEXTER_URL`.
- **MCP:** `screendive mcp` exposes tools over stdio or token-protected loopback
  HTTP so other agents can drive the same brain.
- **Updater:** `src/screendive/update.py` checks `Zohin-X/screen-dive` releases
  for a signed manifest and verifies Ed25519 signatures against keys listed in
  `src/screendive/update_keys.json` (empty in this release, so verified updates
  are disabled).

## Safety and privacy invariants

- No capture or network send before the user accepts the disclosure naming the
  providers.
- Password and secure-field values are never read or sent; password-manager
  desktop windows are blacked out on macOS, Windows and Linux X11.
- Typed text is never written to logs or history, only its length and kind.
- Timing logs stay in local JSONL files; no telemetry.
- No configuration, data, keychain, installer UpgradeCode or runtime is shared
  with Freefall, SPARK 2.0 or any other application.

## Attribution

The architecture above is inherited from Freefall
(https://github.com/walidboulanouar/freefall), Copyright (c) 2026 Freefall
contributors, MIT. See `NOTICE`, `LICENSE` and `upstream/freefall/`.
