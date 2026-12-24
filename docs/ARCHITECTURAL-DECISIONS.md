# Screen Dive — Architectural Decisions

This record captures the key architectural decisions made while evaluating OpenSky capabilities for integration into Screen Dive (part of SPARK 2.0 by Zohin-X).

---

## ADR-001: Preserve Split Python Brain + Native Clients (Reject Electron)

* **Context:** OpenSky achieves cross-platform GUI parity (macOS, Windows, Linux) using a single Electron/Node.js codebase (`app/main.js`). Screen Dive uses a split Python Brain (`src/screendive/`) + Native Clients (Swift 6 on macOS `app/`, Rust on Windows `clients/windows/` and Linux `clients/linux/`).
* **Alternatives:**
  1. Rewrite Screen Dive in Electron/Node.js.
  2. Keep the split Python Brain + Native Clients architecture and build lightweight native UIs in Rust for Windows/Linux.
* **Chosen Approach:** **Option 2 — Preserve Split Python Brain + Native Clients.**
* **Technical Reasoning:** Screen Dive already has a production-grade Swift 6 macOS client (`ScreenDive.app`), Rust `screendive-gate` / `screendive-lines` parity crates, and an exact-pinned Python Brain with 6-clock telemetry and MCP support. Rewriting in Electron would discard native `ScreenCaptureKit`/UIA/AT-SPI performance, increase memory footprint, and invalidate existing safety/protocol test suites.
* **Trade-offs:** Higher engineering effort to build native tray/bar UIs in Rust for Windows and Linux compared to sharing HTML/CSS/JS.
* **Consequences:** `clients/windows/` and `clients/linux/` will add thin native UI layers (tray, command bar, confirmation modal) while sharing 100% of business logic in `clients/core/` and `src/screendive/`.

---

## ADR-002: Strict SPARK 2.0 Runtime & MCP Isolation

* **Context:** Screen Dive is developed by Zohin-X alongside SPARK 2.0. Screen Dive includes an MCP server (`src/screendive/mcp/__init__.py`) for external developer tools.
* **Alternatives:**
  1. Expose Screen Dive's MCP server or Brain WebSocket to SPARK 2.0 agents as a computer-use backend.
  2. Keep Screen Dive strictly user-operated and isolated from SPARK 2.0.
* **Chosen Approach:** **Option 2 — Strict Isolation.**
* **Technical Reasoning:** Screen Dive is designed as an interactive human-in-the-loop desktop companion with user-facing consent disclosures, double-Esc kill switch, and local Keychain storage. Allowing autonomous SPARK agents to invoke Screen Dive would bypass user-initiated session boundaries and conflate two distinct security models.
* **Trade-offs:** SPARK 2.0 cannot reuse Screen Dive's UI automation directly.
* **Consequences:** Screen Dive retains its own bundle ID (`com.zohinx.screendive`), data directories (`~/.screendive`), Windows `UpgradeCode`, and user-only launch entry points.

---

## ADR-003: Capability Negotiation via `protocol/screendive-protocol.v1.json`

* **Context:** Capabilities differ across platforms (e.g., macOS supports full `draw` overlays; Windows/Linux currently do not; Wayland compositors vary in input support).
* **Alternatives:**
  1. Assume uniform capabilities across all OSes and fail at runtime.
  2. Fork the protocol per OS.
  3. Extend `SessionCreate.capabilities` in `protocol/screendive-protocol.v1.json` for explicit feature negotiation.
* **Chosen Approach:** **Option 3 — Explicit Capability Negotiation in `v1`.**
* **Technical Reasoning:** `v1` already uses `capabilities` (`ax.query`, `ax.elements`, `live`, `voice.out`, `draw`, `draw.visible`, `routines`). Adding `overlay.numbers`, `ax.states`, `ui.native`, and `diagnostics.probe` preserves backward compatibility while letting the Python Brain adapt prompts and command dispatch per client.
* **Trade-offs:** Requires maintaining schema parity tests in Python, Swift, and Rust for every new capability flag.
* **Consequences:** Progressive cross-platform rollout is safe; Windows and Linux clients can ship features incrementally without breaking macOS or the Brain.

---

## ADR-004: Integrate Workflow Learning & `expect` Assertions into `tasks/routines.py`

* **Context:** OpenSky provides `learn workflow <name>` (`app/workflow-learning.js`) and `expect` state assertions (`app/workflows.js`). Screen Dive already has `src/screendive/tasks/routines.py` and `src/screendive/server/routines.py`.
* **Alternatives:**
  1. Add a separate workflow engine parallel to `routines.py`.
  2. Extend `routines.py` with `expect` state checks and a post-gate `WorkflowLesson` recorder.
* **Chosen Approach:** **Option 2 — Extend `tasks/routines.py`.**
* **Technical Reasoning:** `routines.py` already enforces strict redaction (`redact.py`), `_search_field` safety checks, and seamless fallback to the AI planner (`return None` in `server/routines.py`) while holding the acting lock. Extending it avoids duplicate replay engines and preserves all safety invariants.
* **Trade-offs:** Requires adding optional `states` metadata to `ax.elements` across Swift, UIA, and AT-SPI.
* **Consequences:** Learned workflows never store raw coordinates or typed secrets, and automatically inherit `SafetyGate` checks on replay.

---

## ADR-005: Resource-Aware Local AI Manager (Generalizing `local_speech.py`)

* **Context:** OpenSky offers a one-click 1.9 GB local vision + voice setup (`app/on-device.js`) with RAM/disk checks and resumable downloads. Screen Dive has SHA-256-verified ONNX STT downloads (`src/screendive/audio/local_speech.py`) and supports Ollama/LM Studio/vLLM (`openai_compatible.py`), but lacks one-click local VLM provisioning.
* **Alternatives:**
  1. Bundle GGUF weights inside installers.
  2. Require users to manually install Ollama/LM Studio.
  3. Build `src/screendive/local_models.py` using `local_speech.py`'s SHA-256 + resumable download pattern with RAM/disk preflight and optional loopback `llama-server` management.
* **Chosen Approach:** **Option 3 — Resource-Aware Local Model Manager.**
* **Technical Reasoning:** Keeps base installers small while giving non-technical users a safe, verified, offline-capable path on 8 GB+ machines.
* **Trade-offs:** Adds process lifecycle management for `llama-server` on loopback (`127.0.0.1`).
* **Consequences:** All local model weights are hash-verified before use and never leave the machine.

---

## ADR-006: Ephemeral Chromium Lane vs. OS-Native Browser Control (P2)

* **Context:** OpenSky embeds an isolated Electron `BrowserWindow` (`app/browser/index.js`) for same-origin web form automation.
* **Alternatives:**
  1. Embed a full browser engine inside Screen Dive clients.
  2. Defer to OS-native browser control (`instant.py` + `AX`/`UIA`/`AT-SPI`) for P0/P1, and optionally launch an isolated ephemeral Chromium subprocess via CDP in P2.
* **Chosen Approach:** **Option 2 — OS-Native First, Ephemeral Subprocess in P2.**
* **Technical Reasoning:** Embedding Chromium in Swift/Rust clients would negate the size and security advantages of Screen Dive's native architecture. An optional ephemeral Chromium subprocess (`--user-data-dir` temp) in P2 gives the same isolation without bloating the core app.
* **Trade-offs:** Form-fill by DOM name in an isolated window is unavailable until P2.
* **Consequences:** Core clients stay lightweight and maintainable for a small team.

---

## ADR-007: Reject Third-Party Dynamic Plugin Runtime

* **Context:** Evaluated whether Screen Dive needs a dynamic plugin architecture.
* **Alternatives:**
  1. Build a runtime plugin loader for external Python/native extensions.
  2. Rely on internal registries (`VENDORS`, `decide/`, `live/`) + the existing `screendive mcp` server.
* **Chosen Approach:** **Option 2 — No Dynamic Plugin Runtime.**
* **Technical Reasoning:** `pyproject.toml` and `clients/Cargo.toml` intentionally pin exact dependency versions because Screen Dive injects OS input. Dynamic third-party plugins would undermine supply-chain pinning and `SafetyGate` guarantees without a clear user need.
* **Trade-offs:** New providers or backends require a source PR rather than a drop-in plugin file.
* **Consequences:** Simpler security auditing, deterministic builds, and lower maintenance overhead.
