# Screen Dive Architecture

**Screen Dive** is an independent, local-first visual desktop interaction platform built for Windows 11. It does **not** depend on SPARK to run and exposes **zero** TCP/HTTP/WebSocket listeners.

## Layered Components

1. **Native Windows Engine (`engine/screendive-native.exe`)**
   - Compiled from `engine/ScreenDiveNative.cs` using Windows' built-in .NET Framework `csc.exe` (no Python or external SDK runtime required).
   - Communicates exclusively over **private stdin/stdout JSON-lines** owned by the Electron main process.
   - Provides:
     - Per-Monitor V2 DPI awareness (`SetProcessDpiAwarenessContext(-4)`).
     - Multi-monitor enumeration (`EnumDisplayMonitors`, `GetDpiForMonitor`).
     - High-speed GDI `BitBlt` screen capture with cursor compositing.
     - Offline OCR via WinRT **`Windows.Media.Ocr.OcrEngine`** returning line & word bounding boxes.
     - Offline Windows Speech Recognition (`System.Speech.Recognition`) with command + dictation grammars and offline TTS (`System.Speech.Synthesis`) with barge-in.
     - Windows UI Automation (`System.Windows.Automation`) fast cached actionable-control scanning (`uia_actionable`), background `InvokePattern`/`TogglePattern`/`SelectionItemPattern` clicking without moving the physical pointer (`uia_invoke`), name/field lookup (`uia_click_by_name`, `uia_find_field`), element hit-testing, tree walking, and `IsPassword` redaction.
     - Visual element region, modal/dialog detection (`detect_dialogs`), and screen-change diff detection with cyan-to-danger heatmap generation.
     - DWM window enumeration, focus/resize/move/close, and smart workspace layouts (`side_by_side`, `focus_sidebar`, `grid`, `stack_vertical`, `cascade`).
     - `SendInput` Unicode typing, hotkeys, drag-and-drop, scrolling, smooth eased mouse motion, and optional pointer-restoring `restoreCursor` clicks (`ai_cursor_restore`).
     - Native hardware-polled Emergency Stop hotkeys (`Ctrl+Alt+Shift+Esc` and double-`Esc`) plus automatic user-takeover detection.
     - Start Menu shortcut discovery and app launching.

2. **Electron Main Process & Security Layer (`electron/`)**
   - `engineClient.ts`: Private stdio worker lifecycle and RPC timeouts.
   - `instantCommands.ts`: <15ms deterministic local command grammar (`show numbers`, `click <N>`, `scroll`, `zoom`, `next/prev tab`, `open <app/folder>`, `label`/`box`/`circle`/`arrow`/`draw grid`/`pin note`, `snap left|right`, `click button ...`, `open menu ...`, `save what we just did`, `run routine ...`, `arrange`, `privacy shutter`) requiring zero LLM calls.
   - `liveStreamService.ts`: Continuous Skydive-style multimodal WebSocket streaming for **Gemini Live** and **OpenAI Realtime** (1fps change-gated video frames, custom instructions injection, overlay/grid/routine tools, and live execution).
   - `securityManager.ts`: Mode gates (`observe` / `control` / `automate`), monitor & app allow/block rules, sensitive-window & password-field shielding, local-processing-only & hybrid local-offload policies, consent-gated clipboard inspection, Emergency Stop kill switch, and local audit logs.
   - `aiService.ts`: Model-independent orchestrator supporting local **Ollama** (including hybrid offload/fallback), OpenAI, Anthropic, Google Gemini, OpenRouter, DeepSeek, and custom OpenAI-compatible endpoints, with semantic UI actions, persistent custom instructions, spatial-pinned annotations, action previews, and Skydive-style live redirection.
   - `workflowEngine.ts`: Reusable visual workflow runner (including semantic cross-app steps captured from recent session routines) with variables, conditionals, OCR/window waits, retries, dry-run mode, and scheduled execution.
   - `sessionStore.ts`: Local JSON/PNG/WebM persistence (strictly disabled in Private Session Mode).
   - `pluginManager.ts`: Local plugin manifest loader and state manager.

3. **Three Desktop Surfaces (`src/`)**
   - **Control Center (`index.html`)**: Deep navy & glowing cyan rounded interface with 10 primary sections (`Home`, `Live View`, `AI Assistant`, `Control`, `Workflows`, `Recorder`, `Inspector`, `Sessions`, `Extensions`, `Settings`).
   - **Transparent Click-Through Overlay (`overlay.html`)**: Always-on-top desktop canvas rendering glowing customizable-color bounding boxes, circles, arrows, 3×3 grids, freehand paths, AI cursor + breadcrumb `trail`, floating `narrator` explanation cards, live continuous voice equalizer pill (`voice`), pinned spatial-anchored callouts (tracking window moves/visibility & UIA bounds), step callouts, click ripples, and session edge glow directly over Windows applications.
   - **Floating HUD Pill (`hud.html`)**: Compact always-on-top bar (`Ctrl+Shift+D` global toggle, `Ctrl+Shift+M` / `Ctrl+M` hands-free continuous Voice ↔ Text switch, customizable background/text colors) for live task redirection, overlay toggle, pause/resume, and immediate `STOP`.
   - **Root Continuous Voice Controller (`src/services/continuousVoice.ts`)**: Persistent WebAudio `16 kHz` PCM/WAV capture with adaptive noise floor, `450 ms` pre-roll buffer, silence endpointing (no Send/Finish button), and `backgroundThrottling: false` so voice stays live while Control Center is hidden.

## SPARK 2.0 Security Boundary

| Action | Status |
|---|---|
| User launches Screen Dive | Allowed |
| SPARK agent invokes Screen Dive | Prohibited (no API/port exposed) |
| Agent accesses active session | Prohibited (private stdio + local store) |
