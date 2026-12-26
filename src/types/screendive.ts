export type NavSection =
  | 'home'
  | 'live'
  | 'assistant'
  | 'control'
  | 'workflows'
  | 'recorder'
  | 'inspector'
  | 'sessions'
  | 'extensions'
  | 'settings';

export type InteractionMode = 'observe' | 'control' | 'automate';

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MonitorInfo {
  index: number;
  deviceName: string;
  primary: boolean;
  bounds: Bounds;
  workingArea: Bounds;
  logicalBounds: Bounds;
  dpiX: number;
  dpiY: number;
  dpiScale: number;
}

export interface CaptureResult {
  dataUrl: string;
  format: 'jpeg' | 'png';
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  captureBounds: Bounds;
  monitorIndex: number;
  dpiScale: number;
  byteSize: number;
  timestamp: string;
  redacted?: boolean;
  redactReason?: string;
}

export interface WindowInfo {
  hwnd: string;
  title: string;
  processName: string;
  pid: number;
  exePath: string;
  className: string;
  bounds: Bounds;
  state: 'normal' | 'minimized' | 'maximized';
  isForeground: boolean;
  zOrder: number;
  isPasswordFocused?: boolean;
  sensitive?: boolean;
}

export interface OcrWord {
  text: string;
  bounds: Bounds;
}

export interface OcrLine {
  text: string;
  bounds: Bounds;
  words: OcrWord[];
}

export interface OcrResult {
  available: boolean;
  language?: string;
  fullText: string;
  lines: OcrLine[];
  lineCount?: number;
  durationMs?: number;
  timestamp?: string;
  error?: string;
  redacted?: boolean;
}

export interface UiaElement {
  name: string;
  automationId: string;
  controlType: string;
  className: string;
  frameworkId: string;
  isEnabled: boolean;
  isOffscreen: boolean;
  isPassword: boolean;
  hasKeyboardFocus: boolean;
  processId: number;
  bounds: Bounds;
  value?: string;
  patterns?: string[];
  children?: UiaElement[];
}

export interface VisualElement {
  x: number;
  y: number;
  width: number;
  height: number;
  kind: 'icon' | 'control' | 'region';
}

export interface DiffRegion {
  x: number;
  y: number;
  width: number;
  height: number;
  intensity?: number;
}

export interface ChangeResult {
  changePercent: number;
  changedRegions: DiffRegion[];
  baselineSet?: boolean;
  diffImage?: string | null;
  changedCells?: number;
  totalCells?: number;
  width?: number;
  height?: number;
  timestamp?: string;
}

export interface PixelInfo {
  x: number;
  y: number;
  hex: string;
  rgb: { r: number; g: number; b: number };
  patch: string[][];
}

export interface AppShortcut {
  name: string;
  path: string;
  category: string;
}

export interface EngineStatus {
  running: boolean;
  status: string;
  version?: string;
  ocrAvailable?: boolean;
  ocrLanguage?: string;
  monitorCount?: number;
  emergencyTripped?: boolean;
  uptimeSec?: number;
  osVersion?: string;
  virtualScreen?: Bounds;
}

export type OverlayAnnotationKind =
  | 'box'
  | 'circle'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'grid'
  | 'label'
  | 'card'
  | 'narrator'
  | 'step'
  | 'cursor'
  | 'trail'
  | 'keybadge'
  | 'ripple'
  | 'spotlight'
  | 'path';

export interface SpatialAnchor {
  hwnd?: string;
  processName?: string;
  windowTitle?: string;
  baselineBounds?: Bounds;
  uiaName?: string;
  lastTrackedAt?: number;
  pinAcrossApps?: boolean;
}

export interface OverlayAnnotation {
  id: string;
  kind: OverlayAnnotationKind;
  x: number; // physical screen coords
  y: number;
  width?: number;
  height?: number;
  radius?: number;
  rows?: number;
  cols?: number;
  toX?: number;
  toY?: number;
  points?: Array<{ x: number; y: number }>;
  label?: string;
  text?: string;
  stepNumber?: number;
  color?: string;
  pinned?: boolean;
  hidden?: boolean;
  anchor?: SpatialAnchor;
  expiresAt?: number;
}

export interface ActionableControl {
  number: number;
  targetId: string;
  role: string;
  name: string;
  canBackgroundInvoke: boolean;
  bounds: Bounds;
}

export interface InstantCommandResult {
  matched: boolean;
  handled?: boolean;
  kind?: string;
  reply?: string;
  durationMs?: number;
  error?: string;
}

export interface LiveSessionStatus {
  connected: boolean;
  provider?: string;
  model?: string;
  framesSent: number;
  lastReply?: string;
  error?: string;
}

export interface OverlayVoiceState {
  active: boolean;
  speaking: boolean;
  level: number;
  engine: string;
  status: string;
  heard?: string;
}

export interface OverlayState {
  visible: boolean;
  monitorIndex: number;
  dpiScale: number;
  monitorBounds: Bounds;
  activeBorder: boolean;
  borderColor: string;
  bgColor?: string;
  textColor?: string;
  statusLabel: string;
  mode: InteractionMode;
  annotations: OverlayAnnotation[];
  voice?: OverlayVoiceState;
}

export type AiProviderId = 'ollama' | 'openai' | 'anthropic' | 'gemini' | 'openrouter' | 'deepseek' | 'custom';

export interface AiProviderConfig {
  provider: AiProviderId;
  model: string;
  baseUrl: string;
  apiKey: string;
  supportsVision: boolean;
  temperature: number;
}

export interface AiProposedAction {
  id: string;
  type:
    | 'click'
    | 'double_click'
    | 'right_click'
    | 'click_element'
    | 'open_menu'
    | 'move'
    | 'drag'
    | 'scroll'
    | 'type'
    | 'type_into'
    | 'hotkey'
    | 'press_enter'
    | 'wait'
    | 'annotate'
    | 'focus_window'
    | 'open_or_focus_app'
    | 'snap_window'
    | 'cycle_apps'
    | 'arrange_windows'
    | 'launch_app'
    | 'open_url'
    | 'ocr'
    | 'done';
  label: string;
  params: Record<string, unknown>;
  status?: 'pending' | 'approved' | 'executed' | 'rejected' | 'failed';
  error?: string;
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant' | 'system' | 'redirect';
  text: string;
  timestamp: string;
  mode: InteractionMode;
  plan?: string[];
  actions?: AiProposedAction[];
  annotations?: OverlayAnnotation[];
  screenshotPreview?: string;
  provider?: string;
  model?: string;
  turnNumber?: number;
  isFinal?: boolean;
}

export interface WorkflowStep {
  id: string;
  type:
    | 'click'
    | 'double_click'
    | 'right_click'
    | 'click_element'
    | 'open_menu'
    | 'move'
    | 'drag'
    | 'scroll'
    | 'type'
    | 'type_into'
    | 'hotkey'
    | 'press_enter'
    | 'wait'
    | 'wait_for_text'
    | 'wait_for_window'
    | 'if_text_visible'
    | 'if_window_active'
    | 'loop_repeat'
    | 'focus_window'
    | 'open_or_focus_app'
    | 'snap_window'
    | 'cycle_apps'
    | 'arrange_windows'
    | 'launch_app'
    | 'open_url'
    | 'screenshot'
    | 'ocr_extract'
    | 'annotate'
    | 'set_variable'
    | 'notify';
  label: string;
  params: Record<string, unknown>;
  onError: 'abort' | 'skip' | 'retry';
  retries: number;
  disabled?: boolean;
}

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  category: string;
  variables: Record<string, string>;
  steps: WorkflowStep[];
  scheduleIntervalSec?: number;
  scheduleEnabled?: boolean;
  lastRunAt?: string;
  lastRunStatus?: 'success' | 'failed' | 'aborted' | 'dry_run';
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowRunLog {
  workflowId: string;
  stepId: string;
  stepLabel: string;
  status: 'running' | 'ok' | 'skipped' | 'error' | 'aborted' | 'dry_run';
  detail: string;
  timestamp: string;
}

export interface InteractionEvent {
  id: string;
  timestamp: string;
  source: 'user' | 'assistant' | 'workflow' | 'control' | 'system' | 'security';
  action: string;
  detail: string;
  coords?: { x: number; y: number };
  windowTitle?: string;
  mode: InteractionMode;
  undoable?: boolean;
  undoPayload?: Record<string, unknown>;
}

export interface SessionBookmark {
  id: string;
  timestamp: string;
  label: string;
  note?: string;
  offsetSec?: number;
}

export interface SavedScreenshot {
  id: string;
  filename: string;
  path: string;
  dataUrl?: string;
  timestamp: string;
  label: string;
  monitorIndex: number;
  width: number;
  height: number;
}

export interface SessionRecord {
  id: string;
  title: string;
  startedAt: string;
  endedAt?: string;
  mode: InteractionMode;
  privateSession: boolean;
  events: InteractionEvent[];
  bookmarks: SessionBookmark[];
  screenshots: SavedScreenshot[];
  recordingFile?: string;
  summary?: string;
  tags: string[];
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'allow' | 'block' | 'stop' | 'warn';
  category: 'permission' | 'control' | 'privacy' | 'ai' | 'plugin' | 'spark' | 'session';
  message: string;
  app?: string;
}

export type ActionSpeedMode = 'slow' | 'normal' | 'fast' | 'instant';

export interface PermissionSettings {
  allowedMonitors: number[];
  blockedApps: string[];
  allowedApps: string[]; // empty = all non-blocked allowed
  sensitiveWindowProtection: boolean;
  sensitiveKeywords: string[];
  passwordFieldProtection: boolean;
  privateSessionMode: boolean;
  localProcessingOnly: boolean;
  hybridLocalOffload?: boolean;
  localFallbackModel?: string;
  clipboardConsentRequired: boolean;
  requireActionConfirmation: boolean;
  confirmMode?: 'matters' | 'all' | 'never';
  virtualInputMode?: 'ai_cursor_restore' | 'cursor_overlay' | 'background_messages';
  actionSpeed?: ActionSpeedMode;
  narrateActions?: boolean;
  smoothCursor: boolean;
  showOverlayDuringSession: boolean;
  showHudPill: boolean;
  emergencyHotkey: string;
  hudHotkey?: string;
  voiceMode?: 'auto' | 'cloud_audio' | 'offline';
  voiceSilenceMs?: number;
  voiceHotkey?: string;
  captureFps: number;
  sparkBridgeEnabled: false; // Strictly locked to user-only, never agent-accessible
}

export interface AppSettings {
  ai: AiProviderConfig;
  providers: Record<AiProviderId, Omit<AiProviderConfig, 'provider'>>;
  permissions: PermissionSettings;
  customInstructions?: string;
  accentColor: string;
  overlayBgColor?: string;
  overlayTextColor?: string;
  voiceAutoSpeak: boolean;
  defaultMonitorIndex: number;
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  category: string;
  permissions: string[];
  actions: Array<{ id: string; label: string; description: string }>;
  enabled: boolean;
  folder: string;
  builtin?: boolean;
}

export interface LogEntry {
  id: string;
  timestamp: string;
  level: 'debug' | 'info' | 'warn' | 'error';
  scope: string;
  message: string;
}

export interface AppSnapshotState {
  mode: InteractionMode;
  sessionActive: boolean;
  sessionId: string | null;
  sessionTitle: string;
  emergencyStopped: boolean;
  assistantRunning: boolean;
  assistantPaused: boolean;
  overlayVisible: boolean;
  hudVisible: boolean;
  numbersActive: boolean;
  speechListening: boolean;
  voiceActive?: boolean;
  voiceSpeaking?: boolean;
  voiceLevel?: number;
  voiceOsMuted?: boolean;
  voiceEngine?: 'cloud-audio' | 'live-ws' | 'offline-sapi' | 'idle';
  voiceStatus?: string;
  voiceLastHeard?: string;
  privacyShutter: boolean;
  liveStream: LiveSessionStatus;
  activeMonitorIndex: number;
  engine: EngineStatus;
  settings: AppSettings;
  activeWindow: WindowInfo | null;
  monitors: MonitorInfo[];
}

export interface ScreenDiveApi {
  // Lifecycle & state
  getState: () => Promise<AppSnapshotState>;
  setMode: (mode: InteractionMode) => Promise<InteractionMode>;
  setActiveMonitor: (index: number) => Promise<number>;
  startSession: (title?: string) => Promise<SessionRecord>;
  stopSession: () => Promise<SessionRecord | null>;
  triggerEmergencyStop: (source?: string) => Promise<void>;
  resetEmergencyStop: () => Promise<void>;

  // Window chrome
  winMinimize: () => void;
  winMaximize: () => void;
  winClose: () => void;
  openExternal: (url: string) => Promise<void>;
  showItemInFolder: (filePath: string) => void;

  // Capture & intelligence
  getMonitors: () => Promise<MonitorInfo[]>;
  captureScreen: (opts?: {
    monitorIndex?: number;
    maxWidth?: number;
    format?: 'jpeg' | 'png';
    quality?: number;
    region?: Bounds;
    includeCursor?: boolean;
  }) => Promise<CaptureResult>;
  detectChange: (opts?: { monitorIndex?: number; threshold?: number; reset?: boolean }) => Promise<ChangeResult>;
  compareImages: (imageA: string, imageB: string, threshold?: number) => Promise<ChangeResult>;
  ocrScreen: (opts?: { monitorIndex?: number; region?: Bounds; image?: string; lang?: string }) => Promise<OcrResult>;
  detectVisualElements: (monitorIndex?: number) => Promise<VisualElement[]>;

  // Windows & apps
  getActiveWindow: () => Promise<WindowInfo | null>;
  listWindows: () => Promise<WindowInfo[]>;
  windowAction: (hwnd: string, action: string, rect?: Bounds) => Promise<{ ok: boolean }>;
  arrangeWindows: (layout: string, monitorIndex?: number, hwnds?: string[]) => Promise<{ arranged: number }>;
  listApps: () => Promise<AppShortcut[]>;
  launchApp: (path: string) => Promise<{ launched: string }>;

  // Input control
  getCursor: () => Promise<{ x: number; y: number; logicalX: number; logicalY: number; dpiScale: number }>;
  getPixelInfo: (x?: number, y?: number) => Promise<PixelInfo>;
  mouseMove: (x: number, y: number, smooth?: boolean) => Promise<unknown>;
  mouseClick: (x: number, y: number, button?: 'left' | 'right' | 'middle', doubleClick?: boolean, smooth?: boolean) => Promise<unknown>;
  mouseDrag: (fromX: number, fromY: number, toX: number, toY: number, button?: 'left' | 'right', durationMs?: number) => Promise<unknown>;
  mouseScroll: (x: number, y: number, deltaX: number, deltaY: number) => Promise<unknown>;
  keyType: (text: string, delayMs?: number) => Promise<unknown>;
  keyHotkey: (keys: string[]) => Promise<unknown>;
  keyPress: (key: string) => Promise<unknown>;
  undoLastAction: () => Promise<{ undone: boolean; detail: string }>;

  // UI Automation & Numbered Controls
  uiaElementAt: (x?: number, y?: number) => Promise<UiaElement | null>;
  uiaTree: (hwnd?: string, maxDepth?: number, maxNodes?: number) => Promise<{ root: UiaElement; nodeCount: number }>;
  uiaFind: (query: string, controlType?: string, hwnd?: string) => Promise<UiaElement[]>;
  showNumbers: () => Promise<{ count: number; controls: ActionableControl[] }>;
  hideNumbers: () => Promise<void>;
  clickNumber: (num: number) => Promise<{ ok: boolean; detail: string }>;
  clickElementByName: (query: string, opts?: { expand?: boolean; doubleClick?: boolean; rightClick?: boolean; highlightOnly?: boolean }) => Promise<{ ok: boolean; name?: string; method?: string; bounds?: Bounds; error?: string }>;
  openMenuPath: (items: string[]) => Promise<{ ok: boolean; detail: string }>;
  typeIntoField: (field: string, text: string, opts?: { clearFirst?: boolean; pressEnter?: boolean }) => Promise<{ ok: boolean; detail: string }>;
  openOrFocusApp: (appName: string) => Promise<{ ok: boolean; detail: string }>;
  snapWindow: (position: 'left' | 'right' | 'maximize' | 'minimize' | 'center', hwnd?: string) => Promise<{ ok: boolean }>;
  cycleApps: (direction?: 'next' | 'prev') => Promise<{ ok: boolean; windowTitle?: string }>;
  detectDialogs: () => Promise<Array<{ hwnd: string; title: string; className: string; bounds: Bounds }>>;

  // Instant Local Commands (<15ms, zero LLM)
  runInstantCommand: (text: string) => Promise<InstantCommandResult>;

  // Offline Windows Speech (STT/TTS), Continuous Hands-Free Real-Time Voice & Live Stream
  speechStart: () => Promise<{ listening: boolean; culture?: string }>;
  speechStop: () => Promise<{ listening: boolean }>;
  speakText: (text: string) => Promise<void>;
  voiceSetActive: (active: boolean) => Promise<{ active: boolean; engine: string }>;
  voiceSendUtterance: (wavBuffer: ArrayBuffer, durationMs: number) => Promise<void>;
  voiceSendPcmChunk: (pcmBuffer: ArrayBuffer) => void;
  voiceReportLevel: (info: { speaking: boolean; level: number; osMuted?: boolean }) => void;
  unmuteWindowsMic: () => Promise<{ ok: boolean; volumePercent?: number; muted?: boolean; error?: string }>;
  liveStart: () => Promise<LiveSessionStatus>;
  liveStop: () => Promise<void>;
  liveSendText: (text: string) => Promise<void>;
  setPrivacyShutter: (on: boolean) => Promise<boolean>;

  // Clipboard (explicit user consent only!)
  readClipboardWithConsent: (consentConfirmed: boolean) => Promise<{ allowed: boolean; text?: string; reason?: string }>;
  writeClipboard: (text: string) => Promise<boolean>;

  // Desktop Overlay & Floating HUD
  setOverlayVisible: (visible: boolean) => Promise<boolean>;
  pushOverlayAnnotations: (annotations: OverlayAnnotation[], replace?: boolean, opts?: { pinToWindow?: boolean }) => Promise<void>;
  clearOverlayAnnotations: () => Promise<void>;
  setHudVisible: (visible: boolean) => Promise<boolean>;
  hudRedirect: (text: string) => Promise<void>;

  // AI Assistant
  listOllamaModels: (baseUrl?: string) => Promise<{ available: boolean; models: string[]; error?: string }>;
  listProviderModels: (provider: AiProviderId, baseUrl?: string, apiKey?: string) => Promise<{ ok: boolean; models: string[]; error?: string }>;
  assistantSend: (prompt: string, opts?: { includeScreenshot?: boolean; speak?: boolean }) => Promise<AssistantMessage>;
  assistantRedirect: (instruction: string) => Promise<{ redirected: boolean }>;
  assistantExecuteAction: (action: AiProposedAction) => Promise<{ ok: boolean; error?: string }>;
  assistantPause: (paused: boolean) => Promise<boolean>;
  assistantStop: () => Promise<void>;
  assistantHistory: () => Promise<AssistantMessage[]>;
  assistantClear: () => Promise<void>;

  // Workflows
  listWorkflows: () => Promise<WorkflowDefinition[]>;
  saveWorkflow: (wf: WorkflowDefinition) => Promise<WorkflowDefinition>;
  saveRecentAsRoutine: (name?: string) => Promise<WorkflowDefinition>;
  deleteWorkflow: (id: string) => Promise<boolean>;
  runWorkflow: (id: string, dryRun?: boolean) => Promise<{ status: string; logs: WorkflowRunLog[] }>;
  abortWorkflow: () => Promise<void>;

  // Recorder & Screenshots
  saveScreenshot: (label: string, dataUrl: string, width: number, height: number, monitorIndex: number) => Promise<SavedScreenshot>;
  saveRecordingBlob: (arrayBuffer: ArrayBuffer, mimeType: string) => Promise<{ path: string; filename: string; byteSize: number }>;
  addBookmark: (label: string, note?: string, offsetSec?: number) => Promise<SessionBookmark>;
  generateSessionSummary: (sessionId?: string) => Promise<string>;

  // Sessions, Events, Audit, Logs
  listSessions: () => Promise<SessionRecord[]>;
  getSession: (id: string) => Promise<SessionRecord | null>;
  deleteSession: (id: string) => Promise<boolean>;
  exportSession: (id: string) => Promise<{ path?: string; canceled?: boolean }>;
  importSession: () => Promise<{ session?: SessionRecord; canceled?: boolean; error?: string }>;
  getEvents: () => Promise<InteractionEvent[]>;
  clearEvents: () => Promise<void>;
  getAuditLogs: () => Promise<AuditEntry[]>;
  getLogs: () => Promise<LogEntry[]>;
  clearLogs: () => Promise<void>;
  runConsoleCommand: (command: string) => Promise<{ output: string; ok: boolean }>;

  // Plugins & Extensions
  listPlugins: () => Promise<PluginManifest[]>;
  togglePlugin: (id: string, enabled: boolean) => Promise<PluginManifest | null>;
  runPluginAction: (pluginId: string, actionId: string) => Promise<{ ok: boolean; output: string }>;
  openPluginsFolder: () => Promise<void>;

  // Settings
  getSettings: () => Promise<AppSettings>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>;
  resetSettings: () => Promise<AppSettings>;

  // Event subscriptions (main -> renderer)
  onStateChange: (cb: (state: AppSnapshotState) => void) => () => void;
  onOverlayUpdate: (cb: (state: OverlayState) => void) => () => void;
  onEventAdded: (cb: (ev: InteractionEvent) => void) => () => void;
  onLogAdded: (cb: (log: LogEntry) => void) => () => void;
  onWorkflowLog: (cb: (log: WorkflowRunLog) => void) => () => void;
  onAssistantUpdate: (cb: (msg: AssistantMessage) => void) => () => void;
  onEmergencyStop: (cb: (source: string) => void) => () => void;
  onRedirectNotice: (cb: (text: string) => void) => () => void;
  onNavigate: (cb: (section: NavSection) => void) => () => void;
  onSpeechEvent: (cb: (ev: { type: 'hypothesized' | 'recognized'; text: string; confidence?: number; handledInstant?: boolean }) => void) => () => void;
  onVoiceControl: (cb: (cmd: { active: boolean; engine: 'cloud-audio' | 'live-ws' | 'offline-sapi'; silenceMs: number }) => void) => () => void;
  onVoiceEvent: (cb: (ev: { type: 'level' | 'heard' | 'status' | 'ignored' | 'error'; text?: string; level?: number; speaking?: boolean; engine?: string }) => void) => () => void;
  onLiveEvent: (cb: (ev: { kind: string; text?: string }) => void) => () => void;
}

declare global {
  interface Window {
    screenDive: ScreenDiveApi;
  }
}
