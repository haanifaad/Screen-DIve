"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const crypto_1 = __importDefault(require("crypto"));
const engineClient_1 = require("./engineClient");
const securityManager_1 = require("./securityManager");
const sessionStore_1 = require("./sessionStore");
const aiService_1 = require("./aiService");
const workflowEngine_1 = require("./workflowEngine");
const pluginManager_1 = require("./pluginManager");
const APP_ROOT = path_1.default.resolve(__dirname, '..');
const IS_DEV = process.env.SCREENDIVE_DEV === '1';
let mainWin = null;
let overlayWin = null;
let hudWin = null;
let tray = null;
let isQuitting = false;
let engine;
let security;
let store;
let aiService;
let workflowEngine;
let pluginManager;
let settings;
let mode = 'observe';
let activeMonitorIndex = 0;
let monitors = [];
let activeWindow = null;
let currentSession = null;
let interactionEvents = [];
let logs = [];
let assistantHistory = [];
let assistantRunning = false;
let assistantPaused = false;
let pendingRedirectNote = '';
let undoStack = [];
let overlayVisible = false;
let hudVisible = false;
let overlayAnnotations = [];
let activeWindowTimer = null;
let annotationPruneTimer = null;
// Enforce single independent instance (no duplicate background daemons)
const gotLock = electron_1.app.requestSingleInstanceLock();
if (!gotLock) {
    electron_1.app.quit();
}
function addLog(level, scope, message) {
    const entry = {
        id: crypto_1.default.randomUUID(),
        timestamp: new Date().toISOString(),
        level,
        scope,
        message,
    };
    logs.push(entry);
    if (logs.length > 500)
        logs.splice(0, logs.length - 500);
    if (mainWin && !mainWin.isDestroyed()) {
        mainWin.webContents.send('evt:log', entry);
    }
}
function recordEvent(action, detail, source, opts) {
    const ev = {
        id: crypto_1.default.randomUUID(),
        timestamp: new Date().toISOString(),
        source,
        action,
        detail,
        coords: opts?.coords,
        windowTitle: activeWindow?.title,
        mode,
        undoable: opts?.undoable,
    };
    interactionEvents.push(ev);
    if (interactionEvents.length > 600)
        interactionEvents.splice(0, interactionEvents.length - 600);
    if (currentSession) {
        currentSession.events.push(ev);
        store.saveSession(currentSession);
    }
    if (mainWin && !mainWin.isDestroyed()) {
        mainWin.webContents.send('evt:interaction', ev);
    }
    return ev;
}
function getSnapshotState() {
    return {
        mode,
        sessionActive: currentSession !== null,
        sessionId: currentSession?.id ?? null,
        sessionTitle: currentSession?.title ?? '',
        emergencyStopped: security.isEmergencyStopped(),
        assistantRunning,
        assistantPaused,
        overlayVisible,
        hudVisible,
        activeMonitorIndex,
        engine: engine.getStatus(),
        settings,
        activeWindow,
        monitors,
    };
}
function broadcastState() {
    const snap = getSnapshotState();
    if (mainWin && !mainWin.isDestroyed())
        mainWin.webContents.send('evt:state', snap);
    if (hudWin && !hudWin.isDestroyed())
        hudWin.webContents.send('evt:state', snap);
    broadcastOverlay();
    updateTrayMenu();
}
function getOverlayState() {
    const mon = monitors[activeMonitorIndex] || monitors[0] || {
        index: 0,
        deviceName: 'DISPLAY1',
        primary: true,
        bounds: { x: 0, y: 0, width: 1920, height: 1080 },
        workingArea: { x: 0, y: 0, width: 1920, height: 1020 },
        logicalBounds: { x: 0, y: 0, width: 1920, height: 1080 },
        dpiX: 96,
        dpiY: 96,
        dpiScale: 1,
    };
    const borderColor = security.isEmergencyStopped()
        ? '#ff4d6d'
        : mode === 'control'
            ? '#ff9f43'
            : mode === 'automate'
                ? '#60f2b0'
                : '#2ce6f5';
    return {
        visible: overlayVisible,
        monitorIndex: activeMonitorIndex,
        dpiScale: mon.dpiScale || 1,
        monitorBounds: mon.bounds,
        activeBorder: currentSession !== null || overlayAnnotations.length > 0 || assistantRunning,
        borderColor,
        statusLabel: security.isEmergencyStopped()
            ? 'EMERGENCY STOP'
            : mode === 'control'
                ? 'Control Mode'
                : mode === 'automate'
                    ? 'Automate Mode'
                    : 'Observe Mode',
        mode,
        annotations: overlayAnnotations,
    };
}
function broadcastOverlay() {
    if (!overlayWin || overlayWin.isDestroyed())
        return;
    overlayWin.webContents.send('evt:overlay', getOverlayState());
}
function pushOverlayAnnotations(annotations, replace = false) {
    const now = Date.now();
    const normalized = annotations.map((a) => ({
        ...a,
        id: a.id || crypto_1.default.randomUUID(),
        expiresAt: a.expiresAt ?? now + 15000,
    }));
    overlayAnnotations = replace ? normalized : [...overlayAnnotations, ...normalized].slice(-50);
    if (!overlayVisible && settings.permissions.showOverlayDuringSession && normalized.length > 0) {
        setOverlayVisible(true);
    }
    else {
        broadcastOverlay();
    }
}
function clearOverlayAnnotations() {
    overlayAnnotations = [];
    broadcastOverlay();
}
function positionOverlayOnMonitor(index) {
    if (!overlayWin || overlayWin.isDestroyed())
        return;
    const mon = monitors[index] || monitors[0];
    if (!mon)
        return;
    const lb = mon.logicalBounds;
    overlayWin.setBounds({ x: lb.x, y: lb.y, width: lb.width, height: lb.height });
}
function setOverlayVisible(visible) {
    overlayVisible = visible;
    if (overlayWin && !overlayWin.isDestroyed()) {
        positionOverlayOnMonitor(activeMonitorIndex);
        if (visible) {
            overlayWin.showInactive();
            overlayWin.setAlwaysOnTop(true, 'screen-saver');
            overlayWin.setIgnoreMouseEvents(true, { forward: true });
        }
        else {
            overlayWin.hide();
        }
    }
    broadcastOverlay();
    return overlayVisible;
}
function setHudVisible(visible) {
    hudVisible = visible;
    if (hudWin && !hudWin.isDestroyed()) {
        if (visible) {
            hudWin.showInactive();
            hudWin.setAlwaysOnTop(true, 'floating');
        }
        else {
            hudWin.hide();
        }
    }
    broadcastState();
    return hudVisible;
}
function loadPage(win, page) {
    if (IS_DEV) {
        win.loadURL(`http://localhost:5179/${page}`);
    }
    else {
        win.loadFile(path_1.default.join(APP_ROOT, 'dist', page));
    }
}
function getAppIcon() {
    const icoPath = path_1.default.join(APP_ROOT, 'assets', 'logo.ico');
    const pngPath = path_1.default.join(APP_ROOT, 'assets', 'logo.png');
    if (fs_1.default.existsSync(icoPath))
        return electron_1.nativeImage.createFromPath(icoPath);
    return electron_1.nativeImage.createFromPath(pngPath);
}
function createMainWindow() {
    mainWin = new electron_1.BrowserWindow({
        width: 1320,
        height: 840,
        minWidth: 1020,
        minHeight: 680,
        frame: false,
        backgroundColor: '#071120',
        icon: getAppIcon(),
        roundedCorners: true,
        show: false,
        webPreferences: {
            preload: path_1.default.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false,
        },
    });
    mainWin.once('ready-to-show', () => {
        mainWin?.show();
    });
    mainWin.on('close', (e) => {
        if (!isQuitting && currentSession !== null) {
            e.preventDefault();
            mainWin?.hide();
        }
    });
    loadPage(mainWin, 'index.html');
}
function createOverlayWindow() {
    const mon = monitors[activeMonitorIndex] || monitors[0];
    const lb = mon ? mon.logicalBounds : { x: 0, y: 0, width: 1536, height: 864 };
    overlayWin = new electron_1.BrowserWindow({
        x: lb.x,
        y: lb.y,
        width: lb.width,
        height: lb.height,
        transparent: true,
        frame: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        focusable: false,
        resizable: false,
        movable: false,
        hasShadow: false,
        show: false,
        webPreferences: {
            preload: path_1.default.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
        },
    });
    overlayWin.setIgnoreMouseEvents(true, { forward: true });
    overlayWin.setAlwaysOnTop(true, 'screen-saver');
    loadPage(overlayWin, 'overlay.html');
}
function createHudWindow() {
    const mon = monitors[activeMonitorIndex] || monitors[0];
    const lb = mon ? mon.logicalBounds : { x: 0, y: 0, width: 1536, height: 864 };
    const hudW = 460;
    const hudH = 56;
    hudWin = new electron_1.BrowserWindow({
        x: lb.x + Math.round((lb.width - hudW) / 2),
        y: lb.y + 18,
        width: hudW,
        height: hudH,
        transparent: true,
        frame: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        resizable: false,
        hasShadow: false,
        show: false,
        webPreferences: {
            preload: path_1.default.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
        },
    });
    hudWin.setAlwaysOnTop(true, 'floating');
    loadPage(hudWin, 'hud.html');
}
function createTray() {
    const trayPath = path_1.default.join(APP_ROOT, 'assets', 'tray.png');
    const icon = fs_1.default.existsSync(trayPath) ? electron_1.nativeImage.createFromPath(trayPath) : getAppIcon();
    tray = new electron_1.Tray(icon);
    tray.setToolTip('Screen Dive — Independent Visual Desktop Platform');
    tray.on('double-click', () => {
        if (mainWin) {
            mainWin.show();
            mainWin.focus();
        }
    });
    updateTrayMenu();
}
function updateTrayMenu() {
    if (!tray)
        return;
    const menu = electron_1.Menu.buildFromTemplate([
        { label: `Screen Dive (${mode.toUpperCase()})`, enabled: false },
        { type: 'separator' },
        {
            label: 'Open Control Center',
            click: () => {
                mainWin?.show();
                mainWin?.focus();
            },
        },
        {
            label: overlayVisible ? 'Hide Desktop Overlay' : 'Show Desktop Overlay',
            click: () => setOverlayVisible(!overlayVisible),
        },
        {
            label: hudVisible ? 'Hide Floating HUD' : 'Show Floating HUD',
            click: () => setHudVisible(!hudVisible),
        },
        { type: 'separator' },
        { label: 'Mode: Observe (Read-Only)', type: 'radio', checked: mode === 'observe', click: () => setMode('observe') },
        { label: 'Mode: Control (Authorized)', type: 'radio', checked: mode === 'control', click: () => setMode('control') },
        { label: 'Mode: Automate (Workflows)', type: 'radio', checked: mode === 'automate', click: () => setMode('automate') },
        { type: 'separator' },
        { label: 'EMERGENCY STOP', click: () => triggerEmergencyStop('tray') },
        { type: 'separator' },
        {
            label: 'Quit Screen Dive',
            click: () => {
                isQuitting = true;
                electron_1.app.quit();
            },
        },
    ]);
    tray.setContextMenu(menu);
}
function registerEmergencyHotkey() {
    try {
        electron_1.globalShortcut.unregisterAll();
        const accel = settings.permissions.emergencyHotkey || 'CommandOrControl+Alt+Shift+Escape';
        const ok = electron_1.globalShortcut.register(accel, () => {
            triggerEmergencyStop(`hotkey:${accel}`);
        });
        if (ok)
            addLog('info', 'security', `Global emergency stop hotkey registered: ${accel}`);
        else
            addLog('warn', 'security', `Could not register hotkey ${accel}; native Win32 poll remains active.`);
    }
    catch (err) {
        addLog('warn', 'security', `Hotkey error: ${err instanceof Error ? err.message : String(err)}`);
    }
}
function setMode(next) {
    mode = next;
    security.audit('info', 'permission', `Mode changed to ${next.toUpperCase()}`);
    recordEvent('mode_change', `Switched to ${next} mode`, 'user');
    broadcastState();
    return mode;
}
function triggerEmergencyStop(source = 'user') {
    security.triggerEmergencyStop(source);
    workflowEngine.abort();
    assistantRunning = false;
    assistantPaused = false;
    pendingRedirectNote = '';
    clearOverlayAnnotations();
    addLog('warn', 'security', `EMERGENCY STOP triggered via ${source}`);
    recordEvent('emergency_stop', `Emergency Stop triggered (${source})`, 'security');
    if (mainWin && !mainWin.isDestroyed())
        mainWin.webContents.send('evt:emergencyStop', source);
    if (hudWin && !hudWin.isDestroyed())
        hudWin.webContents.send('evt:emergencyStop', source);
    broadcastState();
}
async function resetEmergencyStop() {
    security.resetEmergencyStop();
    try {
        await engine.call('reset_emergency');
    }
    catch {
        // ignore
    }
    addLog('info', 'security', 'Emergency stop cleared');
    broadcastState();
}
async function refreshMonitors() {
    try {
        monitors = await engine.call('get_monitors');
        if (activeMonitorIndex >= monitors.length)
            activeMonitorIndex = 0;
    }
    catch (err) {
        addLog('error', 'engine', `Failed to list monitors: ${err instanceof Error ? err.message : String(err)}`);
    }
    return monitors;
}
async function refreshActiveWindow() {
    try {
        const win = await engine.call('get_active_window');
        if (win) {
            const sens = security.isWindowSensitive(win);
            win.sensitive = sens.sensitive;
        }
        activeWindow = win;
        return win;
    }
    catch {
        return activeWindow;
    }
}
async function safeCapture(opts) {
    const monIdx = opts.monitorIndex ?? activeMonitorIndex;
    const fg = await refreshActiveWindow();
    const check = security.canCapture(monIdx, fg);
    if (!check.allowed) {
        const mon = monitors[monIdx] || monitors[0];
        return {
            dataUrl: '',
            format: opts.format || 'jpeg',
            width: mon?.bounds.width || 1920,
            height: mon?.bounds.height || 1080,
            originalWidth: mon?.bounds.width || 1920,
            originalHeight: mon?.bounds.height || 1080,
            captureBounds: mon?.bounds || { x: 0, y: 0, width: 1920, height: 1080 },
            monitorIndex: monIdx,
            dpiScale: mon?.dpiScale || 1,
            byteSize: 0,
            timestamp: new Date().toISOString(),
            redacted: true,
            redactReason: check.reason,
        };
    }
    return engine.call('capture_screen', {
        monitorIndex: monIdx,
        maxWidth: opts.maxWidth ?? 0,
        format: opts.format ?? 'jpeg',
        quality: opts.quality ?? 78,
        region: opts.region,
        includeCursor: opts.includeCursor ?? true,
    });
}
async function executeProposedAction(action) {
    if (action.type === 'done')
        return { ok: true };
    if (action.type === 'annotate') {
        pushOverlayAnnotations([
            {
                id: crypto_1.default.randomUUID(),
                kind: 'box',
                x: Number(action.params.x ?? 180),
                y: Number(action.params.y ?? 140),
                width: Number(action.params.width ?? 160),
                height: Number(action.params.height ?? 56),
                label: action.label,
                color: '#2ce6f5',
                expiresAt: Date.now() + 12000,
            },
        ]);
        return { ok: true };
    }
    if (action.type === 'ocr') {
        await engine.call('ocr_screen', { monitorIndex: activeMonitorIndex });
        return { ok: true };
    }
    if (action.type === 'wait') {
        await new Promise((r) => setTimeout(r, Math.max(100, Math.min(10000, Number(action.params.ms ?? 600)))));
        return { ok: true };
    }
    const fg = await refreshActiveWindow();
    const chk = security.canControlInput(mode, fg, `ai:${action.type}`);
    if (!chk.allowed)
        return { ok: false, error: chk.reason };
    try {
        switch (action.type) {
            case 'click':
            case 'double_click':
            case 'right_click': {
                const x = Number(action.params.x ?? 0);
                const y = Number(action.params.y ?? 0);
                pushOverlayAnnotations([
                    { id: crypto_1.default.randomUUID(), kind: 'ripple', x, y, color: '#ff9f43', label: action.label, expiresAt: Date.now() + 1400 },
                ]);
                await engine.call('mouse_click', {
                    x,
                    y,
                    button: action.type === 'right_click' ? 'right' : 'left',
                    doubleClick: action.type === 'double_click',
                    smooth: settings.permissions.smoothCursor,
                });
                break;
            }
            case 'move':
                await engine.call('mouse_move', {
                    x: Number(action.params.x ?? 0),
                    y: Number(action.params.y ?? 0),
                    smooth: settings.permissions.smoothCursor,
                });
                break;
            case 'scroll':
                await engine.call('mouse_scroll', {
                    x: Number(action.params.x ?? 700),
                    y: Number(action.params.y ?? 500),
                    deltaX: Number(action.params.deltaX ?? 0),
                    deltaY: Number(action.params.deltaY ?? -3),
                });
                break;
            case 'type':
                await engine.call('key_type', { text: String(action.params.text ?? '') });
                undoStack.push({
                    label: `Undo type "${String(action.params.text ?? '').slice(0, 16)}"`,
                    run: async () => {
                        await engine.call('key_hotkey', { keys: ['ctrl', 'z'] });
                    },
                });
                break;
            case 'hotkey': {
                const raw = action.params.keys;
                const keys = Array.isArray(raw) ? raw.map(String) : String(raw ?? '').split('+').map((s) => s.trim()).filter(Boolean);
                await engine.call('key_hotkey', { keys });
                break;
            }
            case 'focus_window': {
                const match = String(action.params.title ?? '').toLowerCase();
                const wins = await engine.call('list_windows');
                const hit = wins.find((w) => w.title.toLowerCase().includes(match) || w.processName.toLowerCase().includes(match));
                if (!hit)
                    throw new Error(`Window matching "${match}" not found`);
                await engine.call('window_action', { hwnd: hit.hwnd, action: 'focus' });
                break;
            }
            case 'arrange_windows':
                await engine.call('arrange_windows', { layout: String(action.params.layout ?? 'side_by_side'), monitorIndex: activeMonitorIndex });
                break;
            case 'launch_app':
                await engine.call('launch_app', { path: String(action.params.path ?? '') });
                break;
        }
        recordEvent(`ai_${action.type}`, action.label, 'assistant', {
            coords: action.params.x !== undefined ? { x: Number(action.params.x), y: Number(action.params.y) } : undefined,
            undoable: action.type === 'type',
        });
        return { ok: true };
    }
    catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
}
function registerIpc() {
    // Lifecycle & state
    electron_1.ipcMain.handle('app:getState', () => getSnapshotState());
    electron_1.ipcMain.handle('app:setMode', (_e, m) => setMode(m));
    electron_1.ipcMain.handle('app:setActiveMonitor', async (_e, idx) => {
        await refreshMonitors();
        activeMonitorIndex = Math.max(0, Math.min(monitors.length - 1, idx));
        positionOverlayOnMonitor(activeMonitorIndex);
        broadcastState();
        return activeMonitorIndex;
    });
    electron_1.ipcMain.handle('app:startSession', (_e, title) => {
        const id = `sess_${Date.now()}`;
        currentSession = {
            id,
            title: title?.trim() || `Session ${new Date().toLocaleTimeString()}`,
            startedAt: new Date().toISOString(),
            mode,
            privateSession: settings.permissions.privateSessionMode,
            events: [],
            bookmarks: [],
            screenshots: [],
            tags: [mode],
        };
        security.audit('info', 'session', `Session started: ${currentSession.title}${currentSession.privateSession ? ' (PRIVATE)' : ''}`);
        recordEvent('session_start', currentSession.title, 'user');
        if (settings.permissions.showOverlayDuringSession)
            setOverlayVisible(true);
        if (settings.permissions.showHudPill)
            setHudVisible(true);
        broadcastState();
        return currentSession;
    });
    electron_1.ipcMain.handle('app:stopSession', () => {
        if (!currentSession)
            return null;
        currentSession.endedAt = new Date().toISOString();
        recordEvent('session_end', currentSession.title, 'user');
        const finished = currentSession;
        store.saveSession(finished);
        currentSession = null;
        clearOverlayAnnotations();
        setOverlayVisible(false);
        setHudVisible(false);
        security.audit('info', 'session', `Session ended: ${finished.title}`);
        broadcastState();
        return finished;
    });
    electron_1.ipcMain.handle('app:emergencyStop', (_e, source) => triggerEmergencyStop(source || 'ui_button'));
    electron_1.ipcMain.handle('app:resetEmergencyStop', () => resetEmergencyStop());
    // Window chrome
    electron_1.ipcMain.on('win:minimize', () => mainWin?.minimize());
    electron_1.ipcMain.on('win:maximize', () => {
        if (!mainWin)
            return;
        if (mainWin.isMaximized())
            mainWin.unmaximize();
        else
            mainWin.maximize();
    });
    electron_1.ipcMain.on('win:close', () => {
        isQuitting = true;
        electron_1.app.quit();
    });
    electron_1.ipcMain.handle('app:openExternal', (_e, url) => electron_1.shell.openExternal(url));
    electron_1.ipcMain.on('app:showInFolder', (_e, filePath) => {
        if (filePath && fs_1.default.existsSync(filePath))
            electron_1.shell.showItemInFolder(filePath);
    });
    // Capture & intelligence
    electron_1.ipcMain.handle('engine:getMonitors', () => refreshMonitors());
    electron_1.ipcMain.handle('engine:captureScreen', (_e, opts) => safeCapture(opts || {}));
    electron_1.ipcMain.handle('engine:detectChange', async (_e, opts) => {
        const monIdx = opts?.monitorIndex ?? activeMonitorIndex;
        const chk = security.canCapture(monIdx, await refreshActiveWindow());
        if (!chk.allowed)
            return { changePercent: 0, changedRegions: [], baselineSet: false };
        return engine.call('detect_change', { monitorIndex: monIdx, threshold: opts?.threshold ?? 18, reset: Boolean(opts?.reset) });
    });
    electron_1.ipcMain.handle('engine:compareImages', (_e, { imageA, imageB, threshold }) => engine.call('compare_images', { imageA, imageB, threshold: threshold ?? 16 }));
    electron_1.ipcMain.handle('engine:ocrScreen', async (_e, opts) => {
        const monIdx = opts?.monitorIndex ?? activeMonitorIndex;
        if (!opts?.image) {
            const chk = security.canCapture(monIdx, await refreshActiveWindow());
            if (!chk.allowed) {
                return { available: true, fullText: '', lines: [], redacted: true, error: chk.reason };
            }
        }
        return engine.call('ocr_screen', opts || { monitorIndex: monIdx });
    });
    electron_1.ipcMain.handle('engine:detectVisualElements', (_e, monitorIndex) => engine.call('detect_visual_elements', { monitorIndex: monitorIndex ?? activeMonitorIndex }));
    // Windows & apps
    electron_1.ipcMain.handle('engine:getActiveWindow', () => refreshActiveWindow());
    electron_1.ipcMain.handle('engine:listWindows', async () => {
        const wins = await engine.call('list_windows');
        return wins.map((w) => ({ ...w, sensitive: security.isWindowSensitive(w).sensitive }));
    });
    electron_1.ipcMain.handle('engine:windowAction', async (_e, { hwnd, action, rect }) => {
        if (mode === 'observe' && action !== 'focus') {
            throw new Error('Observe mode blocks window modification. Switch to Control or Automate.');
        }
        const res = await engine.call('window_action', { hwnd, action, ...(rect || {}) });
        recordEvent('window_action', `${action} window (${hwnd})`, 'control');
        return res;
    });
    electron_1.ipcMain.handle('engine:arrangeWindows', async (_e, { layout, monitorIndex, hwnds }) => {
        const res = await engine.call('arrange_windows', {
            layout,
            monitorIndex: monitorIndex ?? activeMonitorIndex,
            hwnds,
        });
        recordEvent('arrange_windows', `Arranged ${res.arranged} windows (${layout})`, 'control');
        return res;
    });
    electron_1.ipcMain.handle('engine:listApps', () => engine.call('list_apps'));
    electron_1.ipcMain.handle('engine:launchApp', async (_e, appPath) => {
        const res = await engine.call('launch_app', { path: appPath });
        recordEvent('launch_app', path_1.default.basename(appPath), 'user');
        return res;
    });
    // Input control
    electron_1.ipcMain.handle('engine:getCursor', () => engine.call('get_cursor'));
    electron_1.ipcMain.handle('engine:getPixelInfo', (_e, p) => engine.call('get_pixel_info', p || {}));
    const guardedInput = async (action, engineCmd, params, coords) => {
        const fg = await refreshActiveWindow();
        const chk = security.canControlInput(mode, fg, action);
        if (!chk.allowed)
            throw new Error(chk.reason || 'Action blocked');
        const res = await engine.call(engineCmd, params);
        recordEvent(action, JSON.stringify(params), 'control', { coords });
        return res;
    };
    electron_1.ipcMain.handle('input:mouseMove', (_e, p) => guardedInput('mouse_move', 'mouse_move', { x: p.x, y: p.y, smooth: p.smooth ?? settings.permissions.smoothCursor }, { x: p.x, y: p.y }));
    electron_1.ipcMain.handle('input:mouseClick', (_e, p) => {
        pushOverlayAnnotations([{ id: crypto_1.default.randomUUID(), kind: 'ripple', x: p.x, y: p.y, color: '#2ce6f5', expiresAt: Date.now() + 900 }]);
        return guardedInput(p.doubleClick ? 'mouse_double_click' : 'mouse_click', 'mouse_click', { x: p.x, y: p.y, button: p.button || 'left', doubleClick: Boolean(p.doubleClick), smooth: p.smooth ?? settings.permissions.smoothCursor }, { x: p.x, y: p.y });
    });
    electron_1.ipcMain.handle('input:mouseDrag', (_e, p) => guardedInput('mouse_drag', 'mouse_drag', p, { x: p.toX, y: p.toY }));
    electron_1.ipcMain.handle('input:mouseScroll', (_e, p) => guardedInput('mouse_scroll', 'mouse_scroll', p, { x: p.x, y: p.y }));
    electron_1.ipcMain.handle('input:keyType', async (_e, p) => {
        const res = await guardedInput('key_type', 'key_type', { text: p.text, delayMs: p.delayMs ?? 4 });
        undoStack.push({
            label: 'Undo text entry',
            run: async () => {
                await engine.call('key_hotkey', { keys: ['ctrl', 'z'] });
            },
        });
        return res;
    });
    electron_1.ipcMain.handle('input:keyHotkey', (_e, p) => guardedInput('key_hotkey', 'key_hotkey', { keys: p.keys }));
    electron_1.ipcMain.handle('input:keyPress', (_e, p) => guardedInput('key_press', 'key_press', { key: p.key }));
    electron_1.ipcMain.handle('input:undoLastAction', async () => {
        const item = undoStack.pop();
        if (!item)
            return { undone: false, detail: 'Nothing to undo yet.' };
        await item.run();
        recordEvent('undo', item.label, 'user');
        return { undone: true, detail: item.label };
    });
    // UIA
    electron_1.ipcMain.handle('engine:uiaElementAt', (_e, p) => engine.call('uia_element_at', p || {}));
    electron_1.ipcMain.handle('engine:uiaTree', (_e, p) => engine.call('uia_tree', p || {}));
    electron_1.ipcMain.handle('engine:uiaFind', (_e, p) => engine.call('uia_find', p || {}));
    // Clipboard with explicit consent
    electron_1.ipcMain.handle('clipboard:read', (_e, consentConfirmed) => {
        if (settings.permissions.clipboardConsentRequired && !consentConfirmed) {
            security.audit('block', 'privacy', 'Clipboard read denied — awaiting explicit user consent');
            return { allowed: false, reason: 'User consent required to inspect clipboard.' };
        }
        security.audit('allow', 'privacy', 'Clipboard inspected with explicit user consent');
        return { allowed: true, text: electron_1.clipboard.readText() };
    });
    electron_1.ipcMain.handle('clipboard:write', (_e, text) => {
        electron_1.clipboard.writeText(text);
        return true;
    });
    // Overlay & HUD
    electron_1.ipcMain.handle('overlay:setVisible', (_e, v) => setOverlayVisible(v));
    electron_1.ipcMain.handle('overlay:pushAnnotations', (_e, { annotations, replace }) => pushOverlayAnnotations(annotations, Boolean(replace)));
    electron_1.ipcMain.handle('overlay:clearAnnotations', () => clearOverlayAnnotations());
    electron_1.ipcMain.handle('hud:setVisible', (_e, v) => setHudVisible(v));
    electron_1.ipcMain.handle('hud:redirect', (_e, text) => {
        pendingRedirectNote = text;
        addLog('info', 'assistant', `Live redirection queued from HUD: ${text}`);
        recordEvent('redirect', text, 'user');
        if (mainWin && !mainWin.isDestroyed())
            mainWin.webContents.send('evt:redirect', text);
    });
    // AI Assistant
    electron_1.ipcMain.handle('ai:listOllamaModels', (_e, baseUrl) => aiService.listOllamaModels(baseUrl || settings.providers.ollama.baseUrl));
    electron_1.ipcMain.handle('ai:history', () => assistantHistory);
    electron_1.ipcMain.handle('ai:clear', () => {
        assistantHistory = [];
        pendingRedirectNote = '';
    });
    electron_1.ipcMain.handle('ai:pause', (_e, p) => {
        assistantPaused = p;
        broadcastState();
        return assistantPaused;
    });
    electron_1.ipcMain.handle('ai:stop', () => {
        assistantRunning = false;
        assistantPaused = false;
        pendingRedirectNote = '';
        broadcastState();
    });
    electron_1.ipcMain.handle('ai:redirect', (_e, instruction) => {
        pendingRedirectNote = instruction;
        const msg = {
            id: crypto_1.default.randomUUID(),
            role: 'redirect',
            text: instruction,
            timestamp: new Date().toISOString(),
            mode,
        };
        assistantHistory.push(msg);
        if (mainWin && !mainWin.isDestroyed())
            mainWin.webContents.send('evt:assistant', msg);
        return { redirected: true };
    });
    electron_1.ipcMain.handle('ai:send', async (_e, { prompt, opts }) => {
        const cloudChk = security.canCallCloudAi(settings.ai.provider);
        if (!cloudChk.allowed) {
            throw new Error(cloudChk.reason || 'Cloud AI blocked by Local Processing Only mode.');
        }
        const userMsg = {
            id: crypto_1.default.randomUUID(),
            role: 'user',
            text: prompt,
            timestamp: new Date().toISOString(),
            mode,
        };
        assistantHistory.push(userMsg);
        assistantRunning = true;
        broadcastState();
        try {
            const fg = await refreshActiveWindow();
            const wins = await engine.call('list_windows');
            const sens = security.isWindowSensitive(fg);
            let ocr = null;
            let shotDataUrl;
            if (!sens.sensitive && security.isMonitorAllowed(activeMonitorIndex).allowed) {
                try {
                    ocr = await engine.call('ocr_screen', { monitorIndex: activeMonitorIndex });
                }
                catch {
                    ocr = null;
                }
                if (opts?.includeScreenshot !== false && settings.ai.supportsVision) {
                    const cap = await safeCapture({ monitorIndex: activeMonitorIndex, maxWidth: 1024, format: 'jpeg', quality: 68 });
                    if (!cap.redacted)
                        shotDataUrl = cap.dataUrl;
                }
            }
            else {
                security.audit('block', 'privacy', `Sensitive window redacted before AI request: ${sens.reason}`);
            }
            const mon = monitors[activeMonitorIndex] || monitors[0];
            const redirect = pendingRedirectNote;
            pendingRedirectNote = '';
            const reply = await aiService.ask(settings.ai, prompt, assistantHistory, {
                mode,
                activeWindow: fg,
                windows: wins,
                ocr,
                screenshotDataUrl: shotDataUrl,
                redirectNote: redirect || undefined,
                monitorBounds: mon?.bounds || { x: 0, y: 0, width: 1920, height: 1080 },
            });
            if (shotDataUrl)
                reply.screenshotPreview = shotDataUrl;
            assistantHistory.push(reply);
            recordEvent('ai_response', `Answered via ${settings.ai.provider}:${settings.ai.model}`, 'assistant');
            // Show teaching/visual overlay annotations automatically
            if (reply.annotations && reply.annotations.length > 0) {
                pushOverlayAnnotations(reply.annotations, true);
            }
            // If in Control/Automate mode and confirmation is OFF, execute immediately; otherwise wait for user click!
            if (reply.actions && reply.actions.length > 0 && mode !== 'observe' && !settings.permissions.requireActionConfirmation) {
                for (const a of reply.actions) {
                    if (!assistantRunning || security.isEmergencyStopped())
                        break;
                    while (assistantPaused && assistantRunning) {
                        await new Promise((r) => setTimeout(r, 200));
                    }
                    const r = await executeProposedAction(a);
                    a.status = r.ok ? 'executed' : 'failed';
                    a.error = r.error;
                }
            }
            return reply;
        }
        finally {
            assistantRunning = false;
            broadcastState();
        }
    });
    electron_1.ipcMain.handle('ai:executeAction', (_e, action) => executeProposedAction(action));
    // Workflows
    electron_1.ipcMain.handle('workflow:list', () => store.listWorkflows());
    electron_1.ipcMain.handle('workflow:save', (_e, wf) => {
        const list = store.listWorkflows();
        const now = new Date().toISOString();
        const updated = { ...wf, updatedAt: now, createdAt: wf.createdAt || now };
        const idx = list.findIndex((x) => x.id === wf.id);
        if (idx >= 0)
            list[idx] = updated;
        else
            list.unshift(updated);
        store.saveWorkflows(list);
        workflowEngine.syncSchedules(list, (id) => {
            void runWorkflowById(id, false);
        });
        return updated;
    });
    electron_1.ipcMain.handle('workflow:delete', (_e, id) => {
        const next = store.listWorkflows().filter((x) => x.id !== id);
        store.saveWorkflows(next);
        workflowEngine.syncSchedules(next, (wid) => {
            void runWorkflowById(wid, false);
        });
        return true;
    });
    electron_1.ipcMain.handle('workflow:run', (_e, { id, dryRun }) => runWorkflowById(id, Boolean(dryRun)));
    electron_1.ipcMain.handle('workflow:abort', () => workflowEngine.abort());
    // Recorder & Screenshots
    electron_1.ipcMain.handle('recorder:saveScreenshot', (_e, { label, dataUrl, width, height, monitorIndex }) => {
        const shot = store.saveScreenshotFile(label, dataUrl, width, height, monitorIndex, settings.permissions.privateSessionMode);
        if (currentSession) {
            currentSession.screenshots.push(shot);
            store.saveSession(currentSession);
        }
        recordEvent('screenshot', label, 'user');
        return shot;
    });
    electron_1.ipcMain.handle('recorder:saveRecordingBlob', (_e, { buffer, mimeType }) => {
        const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
        const saved = store.saveRecordingFile(buf, mimeType || 'video/webm');
        if (currentSession) {
            currentSession.recordingFile = saved.path;
            store.saveSession(currentSession);
        }
        recordEvent('recording_saved', `${saved.filename} (${Math.round(saved.byteSize / 1024)} KB)`, 'user');
        return saved;
    });
    electron_1.ipcMain.handle('recorder:addBookmark', (_e, { label, note, offsetSec }) => {
        const bm = {
            id: crypto_1.default.randomUUID(),
            timestamp: new Date().toISOString(),
            label,
            note,
            offsetSec,
        };
        if (currentSession) {
            currentSession.bookmarks.push(bm);
            store.saveSession(currentSession);
        }
        recordEvent('bookmark', label, 'user');
        return bm;
    });
    electron_1.ipcMain.handle('recorder:generateSummary', async (_e, sessionId) => {
        const target = sessionId ? store.getSession(sessionId) : currentSession;
        const events = target ? target.events : interactionEvents;
        const title = target ? target.title : 'Current Session';
        const facts = [
            `Session: ${title}`,
            `Total events: ${events.length}`,
            `Bookmarks: ${target?.bookmarks.length ?? 0}`,
            `Screenshots: ${target?.screenshots.length ?? 0}`,
            'Recent actions:',
            ...events.slice(-25).map((ev) => `- [${ev.source}] ${ev.action}: ${ev.detail}`),
        ].join('\n');
        try {
            const cloudChk = security.canCallCloudAi(settings.ai.provider);
            if (cloudChk.allowed) {
                const aiText = await aiService.summarizeSession(settings.ai, facts);
                if (aiText) {
                    if (target) {
                        target.summary = aiText;
                        store.saveSession(target);
                    }
                    return aiText;
                }
            }
        }
        catch {
            // fall through to structured summary
        }
        const fallback = `Recorded ${events.length} events in "${title}" (${target?.screenshots.length ?? 0} screenshots, ${target?.bookmarks.length ?? 0} bookmarks). Key actions: ${events
            .slice(0, 5)
            .map((e) => e.action)
            .join(', ') || 'none'}.`;
        if (target) {
            target.summary = fallback;
            store.saveSession(target);
        }
        return fallback;
    });
    // Sessions, events, audit, logs, console
    electron_1.ipcMain.handle('session:list', () => store.listSessions());
    electron_1.ipcMain.handle('session:get', (_e, id) => store.getSession(id));
    electron_1.ipcMain.handle('session:delete', (_e, id) => store.deleteSession(id));
    electron_1.ipcMain.handle('session:export', async (_e, id) => {
        const s = store.getSession(id);
        if (!s || !mainWin)
            return { canceled: true };
        const res = await electron_1.dialog.showSaveDialog(mainWin, {
            title: 'Export Screen Dive Session',
            defaultPath: `${s.id}.screendive.json`,
            filters: [{ name: 'Screen Dive Session', extensions: ['json'] }],
        });
        if (res.canceled || !res.filePath)
            return { canceled: true };
        fs_1.default.writeFileSync(res.filePath, JSON.stringify({ ...s, screenshots: s.screenshots.map((x) => ({ ...x, dataUrl: undefined })) }, null, 2), 'utf8');
        return { path: res.filePath };
    });
    electron_1.ipcMain.handle('session:import', async () => {
        if (!mainWin)
            return { canceled: true };
        const res = await electron_1.dialog.showOpenDialog(mainWin, {
            title: 'Import Screen Dive Session',
            filters: [{ name: 'Screen Dive Session', extensions: ['json'] }],
            properties: ['openFile'],
        });
        if (res.canceled || res.filePaths.length === 0)
            return { canceled: true };
        try {
            const parsed = JSON.parse(fs_1.default.readFileSync(res.filePaths[0], 'utf8'));
            parsed.id = `imp_${Date.now()}`;
            parsed.privateSession = false;
            store.saveSession(parsed);
            return { session: parsed };
        }
        catch (err) {
            return { error: err instanceof Error ? err.message : 'Invalid session file' };
        }
    });
    electron_1.ipcMain.handle('events:list', () => interactionEvents.slice(-250).reverse());
    electron_1.ipcMain.handle('events:clear', () => {
        interactionEvents = [];
    });
    electron_1.ipcMain.handle('audit:list', () => security.getAuditLogs());
    electron_1.ipcMain.handle('logs:list', () => logs.slice(-250).reverse());
    electron_1.ipcMain.handle('logs:clear', () => {
        logs = [];
    });
    electron_1.ipcMain.handle('console:run', async (_e, rawCmd) => {
        const cmd = (rawCmd || '').trim();
        const [head, ...rest] = cmd.split(/\s+/);
        const arg = rest.join(' ');
        try {
            switch ((head || '').toLowerCase()) {
                case 'help':
                    return {
                        ok: true,
                        output: 'Commands: ping | monitors | windows | active | cursor | ocr | overlay clear | mode observe|control|automate | stop | reset | status | spark',
                    };
                case 'ping':
                    return { ok: true, output: JSON.stringify(await engine.call('ping'), null, 2) };
                case 'monitors':
                    return { ok: true, output: JSON.stringify(await refreshMonitors(), null, 2) };
                case 'windows':
                    return { ok: true, output: JSON.stringify(await engine.call('list_windows'), null, 2) };
                case 'active':
                    return { ok: true, output: JSON.stringify(await refreshActiveWindow(), null, 2) };
                case 'cursor':
                    return { ok: true, output: JSON.stringify(await engine.call('get_cursor'), null, 2) };
                case 'ocr': {
                    const ocr = await engine.call('ocr_screen', { monitorIndex: activeMonitorIndex });
                    return { ok: true, output: ocr.fullText || '(no text detected)' };
                }
                case 'overlay':
                    if (arg === 'clear')
                        clearOverlayAnnotations();
                    return { ok: true, output: 'Overlay updated.' };
                case 'mode':
                    if (arg === 'observe' || arg === 'control' || arg === 'automate') {
                        setMode(arg);
                        return { ok: true, output: `Mode set to ${arg}` };
                    }
                    return { ok: false, output: 'Usage: mode observe|control|automate' };
                case 'stop':
                    triggerEmergencyStop('console');
                    return { ok: true, output: 'Emergency stop triggered.' };
                case 'reset':
                    await resetEmergencyStop();
                    return { ok: true, output: 'Emergency stop cleared.' };
                case 'spark':
                    return { ok: true, output: 'SPARK 2.0 integration bridge: DISABLED for agent access (user-controlled launch only).' };
                case 'status':
                    return { ok: true, output: JSON.stringify(getSnapshotState(), null, 2) };
                default:
                    return { ok: false, output: `Unknown command '${head}'. Type 'help'.` };
            }
        }
        catch (err) {
            return { ok: false, output: err instanceof Error ? err.message : String(err) };
        }
    });
    // Plugins
    electron_1.ipcMain.handle('plugin:list', () => pluginManager.listPlugins());
    electron_1.ipcMain.handle('plugin:toggle', (_e, { id, enabled }) => {
        security.audit('info', 'plugin', `Plugin '${id}' ${enabled ? 'enabled' : 'disabled'}`);
        return pluginManager.togglePlugin(id, Boolean(enabled));
    });
    electron_1.ipcMain.handle('plugin:runAction', async (_e, { pluginId, actionId }) => {
        const p = pluginManager.listPlugins().find((x) => x.id === pluginId);
        if (!p || !p.enabled)
            return { ok: false, output: 'Plugin disabled or not found.' };
        if (pluginId === 'window-organizer-presets') {
            const layout = actionId === 'tile_grid' ? 'grid' : actionId === 'cascade' ? 'cascade' : 'focus_sidebar';
            const r = await engine.call('arrange_windows', { layout, monitorIndex: activeMonitorIndex });
            return { ok: true, output: `Arranged ${r.arranged} windows into ${layout}.` };
        }
        if (pluginId === 'quick-ocr-extractor') {
            const ocr = await engine.call('ocr_screen', { monitorIndex: activeMonitorIndex });
            if (actionId === 'copy_ocr') {
                electron_1.clipboard.writeText(ocr.fullText || '');
                return { ok: true, output: `Copied ${ocr.lineCount ?? 0} OCR lines to clipboard.` };
            }
            return { ok: true, output: (ocr.fullText || '').slice(0, 600) || '(no text)' };
        }
        if (pluginId === 'teaching-callout-kit') {
            const mon = monitors[activeMonitorIndex] || monitors[0];
            const cx = (mon?.bounds.x || 0) + Math.round((mon?.bounds.width || 1920) / 2);
            const cy = (mon?.bounds.y || 0) + Math.round((mon?.bounds.height || 1080) / 2);
            if (actionId === 'clear_callouts') {
                clearOverlayAnnotations();
                return { ok: true, output: 'Cleared desktop callouts.' };
            }
            pushOverlayAnnotations([
                {
                    id: crypto_1.default.randomUUID(),
                    kind: 'box',
                    x: cx - 180,
                    y: cy - 70,
                    width: 360,
                    height: 140,
                    label: 'Screen Dive Teaching Focus',
                    stepNumber: 1,
                    color: '#2ce6f5',
                    expiresAt: Date.now() + 9000,
                },
            ]);
            return { ok: true, output: 'Placed teaching focus callout on desktop.' };
        }
        return { ok: true, output: `Executed plugin action ${pluginId}:${actionId}.` };
    });
    electron_1.ipcMain.handle('plugin:openFolder', () => {
        void electron_1.shell.openPath(pluginManager.getPluginsRoot());
    });
    // Settings
    electron_1.ipcMain.handle('settings:get', () => settings);
    electron_1.ipcMain.handle('settings:update', (_e, partial) => {
        settings = {
            ...settings,
            ...partial,
            ai: partial.ai ? { ...settings.ai, ...partial.ai } : settings.ai,
            providers: partial.providers ? { ...settings.providers, ...partial.providers } : settings.providers,
            permissions: partial.permissions
                ? { ...settings.permissions, ...partial.permissions, sparkBridgeEnabled: false }
                : settings.permissions,
        };
        security.updatePermissions(settings.permissions);
        store.saveSettings(settings);
        registerEmergencyHotkey();
        broadcastState();
        return settings;
    });
    electron_1.ipcMain.handle('settings:reset', () => {
        settings = (0, sessionStore_1.createDefaultSettings)();
        security.updatePermissions(settings.permissions);
        store.saveSettings(settings);
        registerEmergencyHotkey();
        broadcastState();
        return settings;
    });
}
async function runWorkflowById(id, dryRun) {
    const list = store.listWorkflows();
    const wf = list.find((w) => w.id === id);
    if (!wf)
        throw new Error('Workflow not found');
    const result = await workflowEngine.run(wf, {
        engine,
        security,
        getMonitorIndex: () => activeMonitorIndex,
        getMode: () => mode,
        captureAndSave: async (label) => {
            const cap = await safeCapture({ monitorIndex: activeMonitorIndex, format: 'jpeg', quality: 82 });
            if (!cap.redacted) {
                store.saveScreenshotFile(label, cap.dataUrl, cap.width, cap.height, activeMonitorIndex, settings.permissions.privateSessionMode);
            }
        },
        pushAnnotations: (ans) => pushOverlayAnnotations(ans, false),
        recordEvent: (action, detail, source) => {
            recordEvent(action, detail, source);
        },
        emitLog: (log) => {
            if (mainWin && !mainWin.isDestroyed())
                mainWin.webContents.send('evt:workflowLog', log);
        },
    }, dryRun);
    wf.lastRunAt = new Date().toISOString();
    wf.lastRunStatus = result.status;
    store.saveWorkflows(list);
    return result;
}
electron_1.app.whenReady().then(async () => {
    const userData = electron_1.app.getPath('userData');
    store = new sessionStore_1.SessionStore(userData);
    settings = store.loadSettings();
    security = new securityManager_1.SecurityManager(settings.permissions, (entry) => {
        if (entry.level === 'block' || entry.level === 'stop') {
            addLog('warn', entry.category, entry.message);
        }
    });
    aiService = new aiService_1.AiService();
    workflowEngine = new workflowEngine_1.WorkflowEngine();
    pluginManager = new pluginManager_1.PluginManager(APP_ROOT, userData);
    engine = new engineClient_1.EngineClient(APP_ROOT);
    engine.on('emergency_stop', (src) => triggerEmergencyStop(src));
    engine.on('stderr', (txt) => addLog('warn', 'engine', txt.trim()));
    try {
        await engine.start();
        addLog('info', 'engine', `Native Windows engine online (OCR: ${engine.getStatus().ocrLanguage || 'none'})`);
        await refreshMonitors();
        await refreshActiveWindow();
    }
    catch (err) {
        addLog('error', 'engine', `Native engine failed to start: ${err instanceof Error ? err.message : String(err)}`);
    }
    // Auto-detect local Ollama model if configured
    const ol = await aiService.listOllamaModels(settings.providers.ollama.baseUrl);
    if (ol.available && ol.models.length > 0 && settings.ai.provider === 'ollama' && !ol.models.includes(settings.ai.model)) {
        settings.ai.model = ol.models[0];
        settings.providers.ollama.model = ol.models[0];
        store.saveSettings(settings);
    }
    registerIpc();
    createMainWindow();
    createOverlayWindow();
    createHudWindow();
    createTray();
    registerEmergencyHotkey();
    // Start background workflow scheduler
    workflowEngine.syncSchedules(store.listWorkflows(), (id) => {
        void runWorkflowById(id, false);
    });
    // Periodic active-window tracker
    activeWindowTimer = setInterval(() => {
        void refreshActiveWindow();
    }, 1500);
    // Prune expired overlay annotations automatically
    annotationPruneTimer = setInterval(() => {
        const now = Date.now();
        const before = overlayAnnotations.length;
        overlayAnnotations = overlayAnnotations.filter((a) => !a.expiresAt || a.expiresAt > now);
        if (overlayAnnotations.length !== before)
            broadcastOverlay();
    }, 500);
    security.audit('info', 'spark', 'SPARK 2.0 agent bridge initialized in LOCKED/PROHIBITED state (user-only independent mode)');
});
electron_1.app.on('second-instance', () => {
    if (mainWin) {
        if (mainWin.isMinimized())
            mainWin.restore();
        mainWin.show();
        mainWin.focus();
    }
});
electron_1.app.on('before-quit', () => {
    isQuitting = true;
    if (activeWindowTimer)
        clearInterval(activeWindowTimer);
    if (annotationPruneTimer)
        clearInterval(annotationPruneTimer);
    workflowEngine?.stopSchedules();
    electron_1.globalShortcut.unregisterAll();
    void engine?.stop();
});
electron_1.app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        electron_1.app.quit();
    }
});
