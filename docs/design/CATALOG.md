# Screen Dive — Design System & Screen-State Catalog

This catalog defines the shared visual tokens and UI states implemented across **macOS (`app/Sources/ScreenDiveClient/UI/Theme.swift`, `ScreenDiveApp/`)**, **Windows (`clients/windows/src/ui.rs`)**, and **Linux (`clients/linux/src/ui.rs`)**.

---

## 1. Design Tokens
Authoritative machine-readable tokens live in [tokens.json](tokens.json).
- **Primary Brand Accent:** `#0EA5B7` (Aqua Dive)
- **Dark Surface:** `#0B1220` / Elevated `#111A2E`
- **Numbered Overlay Badges:** `28×28 px` (`numberBadgeSize`), minimum `33 px` separation, `20 s` auto-expiry.

---

## 2. Screen-State Catalog

| State | Trigger | UI Behavior | Safety Rule |
| --- | --- | --- | --- |
| `Onboarding` | First launch | Permissions check, provider/local-AI setup, 3-step `CoachFlow` practice | Zero frames/audio sent before disclosure acceptance |
| `Disclosure` | Pre-capture | Names every provider receiving frames/voice + Private mode toggle | Capture blocked until explicit "I understand" |
| `Idle` | Resting | Floating bar hidden or minimized to menu bar / system tray | Mic closed; no background capture |
| `Listening` | Push-to-talk / bar open | Waveform active; partial local STT shown | Hiding bar stops mic immediately |
| `Thinking` | Model planning | Spinner + active provider badge | Double-`Esc` cancels turn immediately |
| `Working` | Executing commands | Live status + blue pointer / `DrawLayer` marks | Human keyboard/mouse input pauses Drive/Dry-run |
| `WaitingForConfirmation` | Irreversible action | Modal preview (`send`, `delete`, `pay`, `credentials`, `quit`, `close`) | Never auto-approved; requires explicit user click/key |
| `Paused` | User input takeover | Status badge `Paused`; held keys released | Resumes only on explicit user action |
| `Settings` | User opens Settings | Provider, Local AI (`local-model`), Voice, Modes, `check my computer`, Export | Keys stored in OS Keychain / Credential Manager only |
