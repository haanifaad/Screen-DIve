import { contextBridge, ipcRenderer } from 'electron';
import {
  AppSnapshotState,
  AssistantMessage,
  InteractionEvent,
  LogEntry,
  NavSection,
  OverlayState,
  ScreenDiveApi,
  WorkflowRunLog,
} from '../src/types/screendive';

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, data: T) => cb(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api: ScreenDiveApi = {
  getState: () => ipcRenderer.invoke('app:getState'),
  setMode: (mode) => ipcRenderer.invoke('app:setMode', mode),
  setActiveMonitor: (index) => ipcRenderer.invoke('app:setActiveMonitor', index),
  startSession: (title) => ipcRenderer.invoke('app:startSession', title),
  stopSession: () => ipcRenderer.invoke('app:stopSession'),
  triggerEmergencyStop: (source) => ipcRenderer.invoke('app:emergencyStop', source),
  resetEmergencyStop: () => ipcRenderer.invoke('app:resetEmergencyStop'),

  winMinimize: () => ipcRenderer.send('win:minimize'),
  winMaximize: () => ipcRenderer.send('win:maximize'),
  winClose: () => ipcRenderer.send('win:close'),
  openExternal: (url) => ipcRenderer.invoke('app:openExternal', url),
  showItemInFolder: (filePath) => ipcRenderer.send('app:showInFolder', filePath),

  getMonitors: () => ipcRenderer.invoke('engine:getMonitors'),
  captureScreen: (opts) => ipcRenderer.invoke('engine:captureScreen', opts || {}),
  detectChange: (opts) => ipcRenderer.invoke('engine:detectChange', opts || {}),
  compareImages: (imageA, imageB, threshold) => ipcRenderer.invoke('engine:compareImages', { imageA, imageB, threshold }),
  ocrScreen: (opts) => ipcRenderer.invoke('engine:ocrScreen', opts || {}),
  detectVisualElements: (monitorIndex) => ipcRenderer.invoke('engine:detectVisualElements', monitorIndex ?? 0),

  getActiveWindow: () => ipcRenderer.invoke('engine:getActiveWindow'),
  listWindows: () => ipcRenderer.invoke('engine:listWindows'),
  windowAction: (hwnd, action, rect) => ipcRenderer.invoke('engine:windowAction', { hwnd, action, rect }),
  arrangeWindows: (layout, monitorIndex, hwnds) => ipcRenderer.invoke('engine:arrangeWindows', { layout, monitorIndex, hwnds }),
  listApps: () => ipcRenderer.invoke('engine:listApps'),
  launchApp: (p) => ipcRenderer.invoke('engine:launchApp', p),

  getCursor: () => ipcRenderer.invoke('engine:getCursor'),
  getPixelInfo: (x, y) => ipcRenderer.invoke('engine:getPixelInfo', { x, y }),
  mouseMove: (x, y, smooth) => ipcRenderer.invoke('input:mouseMove', { x, y, smooth }),
  mouseClick: (x, y, button, doubleClick, smooth) => ipcRenderer.invoke('input:mouseClick', { x, y, button, doubleClick, smooth }),
  mouseDrag: (fromX, fromY, toX, toY, button, durationMs) => ipcRenderer.invoke('input:mouseDrag', { fromX, fromY, toX, toY, button, durationMs }),
  mouseScroll: (x, y, deltaX, deltaY) => ipcRenderer.invoke('input:mouseScroll', { x, y, deltaX, deltaY }),
  keyType: (text, delayMs) => ipcRenderer.invoke('input:keyType', { text, delayMs }),
  keyHotkey: (keys) => ipcRenderer.invoke('input:keyHotkey', { keys }),
  keyPress: (key) => ipcRenderer.invoke('input:keyPress', { key }),
  undoLastAction: () => ipcRenderer.invoke('input:undoLastAction'),

  uiaElementAt: (x, y) => ipcRenderer.invoke('engine:uiaElementAt', { x, y }),
  uiaTree: (hwnd, maxDepth, maxNodes) => ipcRenderer.invoke('engine:uiaTree', { hwnd, maxDepth, maxNodes }),
  uiaFind: (query, controlType, hwnd) => ipcRenderer.invoke('engine:uiaFind', { query, controlType, hwnd }),
  showNumbers: () => ipcRenderer.invoke('numbers:show'),
  hideNumbers: () => ipcRenderer.invoke('numbers:hide'),
  clickNumber: (num) => ipcRenderer.invoke('numbers:click', num),
  clickElementByName: (query, opts) => ipcRenderer.invoke('semantic:clickElement', { query, ...(opts || {}) }),
  openMenuPath: (items) => ipcRenderer.invoke('semantic:openMenu', items),
  typeIntoField: (field, text, opts) => ipcRenderer.invoke('semantic:typeInto', { field, text, ...(opts || {}) }),
  openOrFocusApp: (appName) => ipcRenderer.invoke('semantic:openOrFocusApp', appName),
  snapWindow: (position, hwnd) => ipcRenderer.invoke('semantic:snapWindow', { position, hwnd }),
  cycleApps: (direction) => ipcRenderer.invoke('semantic:cycleApps', direction),
  detectDialogs: () => ipcRenderer.invoke('engine:detectDialogs'),
  runInstantCommand: (text) => ipcRenderer.invoke('instant:run', text),
  speechStart: () => ipcRenderer.invoke('speech:start'),
  speechStop: () => ipcRenderer.invoke('speech:stop'),
  speakText: (text) => ipcRenderer.invoke('speech:speak', text),
  voiceSetActive: (active) => ipcRenderer.invoke('voice:setActive', active),
  voiceSendUtterance: (wavBuffer, durationMs) =>
    ipcRenderer.invoke('voice:utterance', { buffer: new Uint8Array(wavBuffer), durationMs }),
  voiceSendPcmChunk: (pcmBuffer) => ipcRenderer.send('voice:pcmChunk', new Uint8Array(pcmBuffer)),
  voiceReportLevel: (info) => ipcRenderer.send('voice:level', info),
  unmuteWindowsMic: () => ipcRenderer.invoke('voice:unmuteWindowsMic'),
  liveStart: () => ipcRenderer.invoke('live:start'),
  liveStop: () => ipcRenderer.invoke('live:stop'),
  liveSendText: (text) => ipcRenderer.invoke('live:sendText', text),
  setPrivacyShutter: (on) => ipcRenderer.invoke('privacy:shutter', on),

  readClipboardWithConsent: (consentConfirmed) => ipcRenderer.invoke('clipboard:read', consentConfirmed),
  writeClipboard: (text) => ipcRenderer.invoke('clipboard:write', text),

  setOverlayVisible: (visible) => ipcRenderer.invoke('overlay:setVisible', visible),
  pushOverlayAnnotations: (annotations, replace, opts) =>
    ipcRenderer.invoke('overlay:pushAnnotations', { annotations, replace, opts }),
  clearOverlayAnnotations: () => ipcRenderer.invoke('overlay:clearAnnotations'),
  setHudVisible: (visible) => ipcRenderer.invoke('hud:setVisible', visible),
  hudRedirect: (text) => ipcRenderer.invoke('hud:redirect', text),

  listOllamaModels: (baseUrl) => ipcRenderer.invoke('ai:listOllamaModels', baseUrl),
  listProviderModels: (provider, baseUrl, apiKey) => ipcRenderer.invoke('ai:listProviderModels', { provider, baseUrl, apiKey }),
  assistantSend: (prompt, opts) => ipcRenderer.invoke('ai:send', { prompt, opts }),
  assistantRedirect: (instruction) => ipcRenderer.invoke('ai:redirect', instruction),
  assistantExecuteAction: (action) => ipcRenderer.invoke('ai:executeAction', action),
  assistantPause: (paused) => ipcRenderer.invoke('ai:pause', paused),
  assistantStop: () => ipcRenderer.invoke('ai:stop'),
  assistantHistory: () => ipcRenderer.invoke('ai:history'),
  assistantClear: () => ipcRenderer.invoke('ai:clear'),

  listWorkflows: () => ipcRenderer.invoke('workflow:list'),
  saveWorkflow: (wf) => ipcRenderer.invoke('workflow:save', wf),
  saveRecentAsRoutine: (name) => ipcRenderer.invoke('workflow:saveFromRecent', name),
  deleteWorkflow: (id) => ipcRenderer.invoke('workflow:delete', id),
  runWorkflow: (id, dryRun) => ipcRenderer.invoke('workflow:run', { id, dryRun }),
  abortWorkflow: () => ipcRenderer.invoke('workflow:abort'),

  saveScreenshot: (label, dataUrl, width, height, monitorIndex) =>
    ipcRenderer.invoke('recorder:saveScreenshot', { label, dataUrl, width, height, monitorIndex }),
  saveRecordingBlob: (arrayBuffer, mimeType) =>
    ipcRenderer.invoke('recorder:saveRecordingBlob', { buffer: Buffer.from(arrayBuffer), mimeType }),
  addBookmark: (label, note, offsetSec) => ipcRenderer.invoke('recorder:addBookmark', { label, note, offsetSec }),
  generateSessionSummary: (sessionId) => ipcRenderer.invoke('recorder:generateSummary', sessionId),

  listSessions: () => ipcRenderer.invoke('session:list'),
  getSession: (id) => ipcRenderer.invoke('session:get', id),
  deleteSession: (id) => ipcRenderer.invoke('session:delete', id),
  exportSession: (id) => ipcRenderer.invoke('session:export', id),
  importSession: () => ipcRenderer.invoke('session:import'),
  getEvents: () => ipcRenderer.invoke('events:list'),
  clearEvents: () => ipcRenderer.invoke('events:clear'),
  getAuditLogs: () => ipcRenderer.invoke('audit:list'),
  getLogs: () => ipcRenderer.invoke('logs:list'),
  clearLogs: () => ipcRenderer.invoke('logs:clear'),
  runConsoleCommand: (command) => ipcRenderer.invoke('console:run', command),

  listPlugins: () => ipcRenderer.invoke('plugin:list'),
  togglePlugin: (id, enabled) => ipcRenderer.invoke('plugin:toggle', { id, enabled }),
  runPluginAction: (pluginId, actionId) => ipcRenderer.invoke('plugin:runAction', { pluginId, actionId }),
  openPluginsFolder: () => ipcRenderer.invoke('plugin:openFolder'),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (partial) => ipcRenderer.invoke('settings:update', partial),
  resetSettings: () => ipcRenderer.invoke('settings:reset'),

  onStateChange: (cb) => subscribe<AppSnapshotState>('evt:state', cb),
  onOverlayUpdate: (cb) => subscribe<OverlayState>('evt:overlay', cb),
  onEventAdded: (cb) => subscribe<InteractionEvent>('evt:interaction', cb),
  onLogAdded: (cb) => subscribe<LogEntry>('evt:log', cb),
  onWorkflowLog: (cb) => subscribe<WorkflowRunLog>('evt:workflowLog', cb),
  onAssistantUpdate: (cb) => subscribe<AssistantMessage>('evt:assistant', cb),
  onEmergencyStop: (cb) => subscribe<string>('evt:emergencyStop', cb),
  onRedirectNotice: (cb) => subscribe<string>('evt:redirect', cb),
  onNavigate: (cb) => subscribe<NavSection>('evt:navigate', cb),
  onSpeechEvent: (cb) => subscribe<{ type: 'hypothesized' | 'recognized'; text: string; confidence?: number; handledInstant?: boolean }>('evt:speech', cb),
  onVoiceControl: (cb) => subscribe<{ active: boolean; engine: 'cloud-audio' | 'live-ws' | 'offline-sapi'; silenceMs: number }>('evt:voiceControl', cb),
  onVoiceEvent: (cb) => subscribe<{ type: 'level' | 'heard' | 'status' | 'ignored' | 'error'; text?: string; level?: number; speaking?: boolean; engine?: string }>('evt:voice', cb),
  onLiveEvent: (cb) => subscribe<{ kind: string; text?: string }>('evt:live', cb),
};

contextBridge.exposeInMainWorld('screenDive', api);
