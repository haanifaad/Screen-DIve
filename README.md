# Screen Dive

**See. Control. Interact.**

An independent, local-first visual desktop interaction platform for Windows 11 with its own architecture, native Windows engine, permissions, live desktop overlay, floating redirection HUD, offline OCR, AI assistant, recorder, visual workflow builder, developer inspector, and plugin system.

> Screen Dive runs independently and does **not** depend on SPARK. SPARK agents cannot invoke Screen Dive or access its active sessions.

## Key Capabilities

- **10 Primary Sections**: Home, Live View, AI Assistant, Control, Workflows, Recorder, Inspector, Sessions, Extensions, Settings.
- **3 Interface Modes**: `Observe` (read-only + teaching annotations), `Control` (authorized mouse/keyboard/window actions), and `Automate` (supervised visual workflows).
- **Skydive-Inspired Real-Time Interaction**: Interactive live desktop preview with click-to-highlight/click and change/dialog radar (`Watch` feed), **hands-free continuous real-time voice** (unmute once via Titlebar **`Unmute`**, Floating HUD mic, or **`Ctrl+Shift+M`** — zero Send/Finish buttons, live WebAudio VAD + pre-roll + `16 kHz` native audio streaming via Gemini / OpenAI with `System.Speech` offline fallback, mid-task live voice redirects, barge-in, and overlay equalizer pill), continuous **Gemini Live / OpenAI Realtime** multimodal streaming, instant local commands (<15 ms without LLM calls for scrolling, tabs, zooming, app opening, labels, 3×3 grids, arrows, pinned notes, saving/running routines), **semantic UIA/OCR actions** (`click_element`, `open_menu`, `type_into`, `open_or_focus_app`, `snap_window`, `cycle_apps`), **AI Cursor + Restore** virtual cursor + trail with configurable action speed (`Slow` / `Normal` / `Fast` / `Instant`) & **numbered UI control badges** (`show numbers` / `click <N>`), optional spoken action narration (`System.Speech`), seamless global Floating HUD (`Ctrl+Shift+D`) & mid-session Voice/Text switching (`Ctrl+M`), human-takeover auto-pause + double-`Esc` stop, transparent click-through overlay (`box`, `circle`, `ellipse`, `arrow`, `grid`, `path`, `card`, `step`, `narrator` card, `trail`) with **persistent spatial anchor pinning** and customizable background/text/accent styling, **persistent Custom Instructions**, **Save What We Just Did as a Routine** multi-app workflow capture, and instant Emergency Stop (`Ctrl+Alt+Shift+Esc`).
- **Offline Native Engine (`engine/screendive-native.exe`)**: Per-Monitor V2 DPI, `BitBlt` capture, offline WinRT `Windows.Media.Ocr`, Windows UI Automation (`uia_actionable`, `uia_invoke`, `uia_click_by_name`, `uia_find_field`, `IsPassword` redaction), `SendInput` virtual input with `restoreCursor` & configurable easing speed, DWM window organizer, dialog detector (`detect_dialogs`), visual diff heatmaps, and Start Menu app discovery.
- **Model-Independent & Hybrid Local-Offload AI**: Auto-detects local **Ollama** models (`qwen3:4b`, etc.), supports **Hybrid Local-Model Offload** (routes simple navigation/window/OCR steps locally & falls back to Ollama offline/on quota limits), plus OpenAI, Anthropic, Gemini, OpenRouter, DeepSeek, and custom OpenAI-compatible endpoints.
- **Privacy & Security**: User-controlled activation, active-session indicator, Emergency Stop button + global hotkey, app/monitor rules, sensitive-window & password-field protection, Private Session Mode, Local-Processing-Only Mode, consent-gated clipboard inspection, and local audit logs.

## Development & Running

```powershell
# Rebuild native Windows engine (uses built-in csc.exe)
npm.cmd run build:engine

# Build renderer + Electron main process
npm.cmd run build:renderer
npm.cmd run build:electron

# Launch Screen Dive
npm.cmd start
```

Or double-click `ScreenDive.vbs` to launch without a console window.

## Project Structure

- `assets/` — Official Screen Dive logo (`logo.png`, `logo.ico`, `tray.png`)
- `engine/` — `ScreenDiveNative.cs`, `build-engine.ps1`, compiled `screendive-native.exe`
- `electron/` — Main process, private stdio engine client, security manager, AI orchestrator, workflow engine, session store, plugin manager, preload bridge
- `src/` — React + TypeScript Control Center, transparent overlay (`overlay.tsx`), floating HUD (`hud.tsx`), and all 10 views
- `plugins/` — Bundled local extensions & Extension SDK manifests
- `docs/` — Architecture & Extension SDK guides
