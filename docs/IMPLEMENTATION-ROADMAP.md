# Screen Dive — Implementation Roadmap

This roadmap prioritizes capabilities by product impact, architectural dependencies, and security/reliability readiness—not by feature parity with OpenSky alone.

---

## 1. Priority Classification (P0–P3)

### P0 — Foundational (Release, Trust & Cross-Platform Parity)
1. **Ed25519 Release Signing & Update Key Provisioning** (`src/screendive/update_keys.json`, `scripts/`, `docs/RELEASING.md`) — Enable verified updates (`no_key` → active).
2. **Signed Installers & CI Publishing** (`scripts/build_dmg.sh`, `clients/windows/packaging/build-msi.ps1`, `clients/linux/packaging/build-appimage.sh`) — Publish signed macOS DMG, Windows MSI, and Linux AppImage.
3. **Protocol Capability Registry & `ax.states`** (`protocol/screendive-protocol.v1.json`, `clients/protocol/`) — Formalize capability negotiation (`overlay.numbers`, `ax.states`, `ui.native`, `diagnostics.probe`).
4. **In-Session Diagnostics Probe (`check my computer`)** (`clients/core/`, `app/Sources/ScreenDiveCore/DiagnosticReport.swift`, `src/screendive/cli.py`) — Unified readiness checks across macOS, Windows, and Linux.

### P1 — Core Product (Usability, Local-First & Workflow Reliability)
5. **Windows & Linux Native Tray + Command Bar UI** (`clients/windows/`, `clients/linux/`, `clients/core/`) — Replace CLI-only preview UX with a lightweight native tray/bar, disclosure UI, and confirmation prompt.
6. **Workflow State Assertions (`expect` / `wait for`) & Learning** (`src/screendive/tasks/routines.py`, `src/screendive/tasks/learning.py`, `AX.swift`, `uia.rs`, `atspi.rs`).
7. **Resource-Aware Local AI Manager & One-Click Setup** (`src/screendive/local_models.py`, `src/screendive/audio/local_speech.py`) — RAM/disk preflight, resumable `.part` SHA-256 downloads, optional `llama-server` / `local-stt` bundling on Win/Linux.
8. **User-Facing Numbered Control Overlays (`show numbers` / `click N`)** (`src/screendive/numbers.py`, `instant.py`, `DrawLayer.swift`).
9. **Provider Quick-Wins: TrustedRouter, Azure OpenAI, Gateway Probe & Cost Estimator** (`src/screendive/providers/`).

### P2 — Advanced (Localization, Compositors & Sandboxed Browser)
10. **Closed 74-Language Registry & Localized Instant Commands** (`src/screendive/i18n/`, `instant.py`, `app/`).
11. **Linux Tiling Compositor Adapters (Hyprland, Sway, niri)** (`clients/linux/src/sway_niri.rs`, `packaging/`).
12. **Sandboxed Browser Automation Lane (`open browser <url>`)** (ephemeral Chromium + CDP + `SafetyGate`).
13. **Cross-Platform Design Token Spec & Desktop Accuracy Benchmarks** (`docs/design/`, `scripts/bench_desktop.py`).

### P3 — Optional (Nice-to-Have)
14. **Screen Recording Command (`record 1-15`)** (`clients/*/`, `protocol/`).
15. **MiniCPM Live Full-Duplex Captioning Adapter** (`src/screendive/live/minicpm.py`).
16. **Interactive Onboarding Coach Overlay** (floating practice card on Windows/Linux).

---

## 2. Dependency Graph

```mermaid
flowchart TD
    P0_CAP["P0: Protocol Capabilities & ax.states"] --> P1_WF["P1: Workflow Assertions & Learning"]
    P0_CAP --> P1_UI["P1: Win/Linux Native Tray & Bar"]
    P0_CAP --> P1_NUM["P1: Numbered Control Overlays"]
    P0_KEY["P0: Ed25519 Update Keys"] --> P0_REL["P0: Signed Installers (DMG/MSI/AppImage)"]
    P0_DIAG["P0: Diagnostics Probe"] --> P1_UI
    P1_UI --> P1_LOCAL["P1: Resource-Aware Local AI Manager"]
    P1_UI --> P2_I18N["P2: Multi-Language UI & Voice"]
    P1_LOCAL --> P3_MINI["P3: MiniCPM Live Adapter"]
    P0_CAP --> P2_LINUX["P2: Sway/niri/Hyprland Adapters"]
    P1_UI --> P2_BROWSER["P2: Sandboxed Browser Lane"]
```

---

## 3. Development Phases

### Phase 1: Foundation & Trust (P0)
* Provision Zohin-X Ed25519 offline signing key and populate `src/screendive/update_keys.json`.
* Complete CI signing/notarization pipelines for DMG, MSI, and AppImage.
* Extend `protocol/screendive-protocol.v1.json` with `ax.states` and capability flags; verify schema parity across Python, Swift, and Rust.
* Implement non-destructive `diagnostics.probe` across all 3 clients.

### Phase 2: Native Cross-Platform UX & Local-First AI (P1)
* Build native Rust tray + floating command bar + confirmation modal for Windows (`clients/windows/`) and Linux (`clients/linux/`).
* Add `expect` state assertions and `WorkflowLesson` learning to `src/screendive/tasks/`.
* Implement `local_models.py` with RAM/disk preflight and resumable SHA-256 downloads; bundle `local-stt` in Windows/Linux installers.
* Ship `show numbers` / `click N` (macOS first, then Win/Linux), TrustedRouter, Azure OpenAI, gateway probe, and cost estimator.

### Phase 3: Ecosystem & Specialized Environments (P2)
* Add closed 74-language i18n registry and localized instant commands.
* Add Sway/niri IPC adapters and Hyprland window rules in `clients/linux/`.
* Add opt-in sandboxed browser lane and desktop accuracy benchmarks.

### Phase 4: Optional Polish (P3)
* Screen recording (`record 1-15`), MiniCPM Live captioning, and floating onboarding coach.

---

## 4. Testing Strategy

| Layer | Mechanism | Offline Guarantee |
| --- | --- | --- |
| **Protocol Contract** | `pytest` schema tests + Swift `ProtocolTests` + Rust `clients/protocol/tests/spec.rs` | 100% offline JSON Schema validation. |
| **Python Brain** | `make ci` (`pytest` + `coverage` floor) using `fake:demo`, `decide/fake.py`, fixture WAVs | No network, no real OS input. |
| **Safety Gate Parity** | `clients/brain/gate/tests/parity.rs` + `clients/brain/lines/tests/parity.rs` | Deterministic parity between Python and Rust. |
| **macOS Client** | `app/scripts/test.sh` (XCTest + `FixtureApp` UI harness) | Isolated `FixtureApp`, no real user apps touched. |
| **Windows & Linux Clients** | `cargo test --locked --manifest-path clients/Cargo.toml`, `xvfb_e2e.rs`, `e2e_windows.rs`, `check-msi.ps1` | Simulated windows/Xvfb; no live user desktop required. |

---

## 5. Platform-Specific Limitations

* **macOS (14+ Apple Silicon):** Fullest capability (`ScreenCaptureKit`, `AXUIElement`, `DrawOverlay`, `local-stt`). Intel Macs are unsupported.
* **Windows (x64):** `Windows.Graphics.Capture` draws a yellow border; elevated (Administrator) windows block low-level hook `Esc Esc` stop signals (`clients/windows/src/lib.rs`); UIA state coverage varies by legacy Win32 vs modern XAML/WebView2 apps.
* **Linux (X11 & Wayland):** Password-manager blackout is supported on X11 but not universally enforceable on Wayland; GNOME Wayland requires user approval of the XDG ScreenCast/RemoteDesktop portal dialog; niri/Sway lack independent pointer-movement verification, so keyboard/drive injection must remain disabled there.

---

## 6. Acceptance Criteria

* **Phase 1 (P0):** `screendive update check` verifies a signed manifest without `no_key`; `make ci` passes across Python, Swift, and Rust; `check my computer` returns structured pass/fail rows without leaking window titles or pixels.
* **Phase 2 (P1):** Windows/Linux users can complete onboarding, consent disclosure, and action confirmation via native UI without touching a terminal; `expect` workflow assertions catch state mismatches and fall back cleanly to the planner; local model downloads fail safely on insufficient RAM/disk and verify SHA-256 before activation.
* **Phase 3 (P2):** Localized instant commands execute in <50 ms with zero model calls; Sway/niri adapters refuse unsupported actions (`type`/`drive`) rather than failing open.
