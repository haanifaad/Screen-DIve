"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const os_1 = __importDefault(require("os"));
const dns_1 = __importDefault(require("dns"));
const net_1 = __importDefault(require("net"));
try {
    dns_1.default.setDefaultResultOrder('ipv4first');
    if (typeof net_1.default.setDefaultAutoSelectFamily === 'function') {
        net_1.default.setDefaultAutoSelectFamily(false);
    }
}
catch {
    // ignore
}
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
const instantCommands_1 = require("./instantCommands");
const liveStreamService_1 = require("./liveStreamService");
const APP_ROOT = path_1.default.resolve(__dirname, '..', '..');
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
let instantEngine;
let liveStream;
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
let recentRoutineSteps = [];
let activeNumbers = [];
let speechListening = false;
let voiceActive = false;
let voiceSpeaking = false;
let voiceLevel = 0;
let voiceOsMuted = false;
let voiceEngineMode = 'idle';
let voiceStatus = 'Muted';
let voiceLastHeard = '';
let voiceQueue = [];
let voiceTranscribing = false;
let setVoiceActive = async () => ({ active: false, engine: 'idle' });
let runVoiceTextTask = async () => { };
let privacyShutter = false;
let liveStatus = { connected: false, framesSent: 0 };
function getSpeedProfile() {
    const s = settings?.permissions?.actionSpeed || 'normal';
    if (s === 'slow')
        return { moveMs: 380, dragMs: 620, keyDelayMs: 28, stepGapMs: 220 };
    if (s === 'fast')
        return { moveMs: 65, dragMs: 150, keyDelayMs: 4, stepGapMs: 35 };
    if (s === 'instant')
        return { moveMs: 0, dragMs: 0, keyDelayMs: 0, stepGapMs: 10 };
    return { moveMs: 160, dragMs: 360, keyDelayMs: 10, stepGapMs: 90 };
}
function recordRoutineStep(type, label, params) {
    if (mode === 'observe' || settings?.permissions?.privateSessionMode)
        return;
    recentRoutineSteps.push({
        id: `rs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type,
        label,
        params: { ...params },
        onError: 'abort',
        retries: 1,
    });
    if (recentRoutineSteps.length > 35) {
        recentRoutineSteps.splice(0, recentRoutineSteps.length - 35);
    }
}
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
        numbersActive: activeNumbers.length > 0,
        speechListening: speechListening || voiceActive,
        voiceActive,
        voiceSpeaking,
        voiceLevel,
        voiceOsMuted,
        voiceEngine: voiceEngineMode,
        voiceStatus,
        voiceLastHeard,
        privacyShutter,
        liveStream: liveStatus,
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
    const accent = settings?.accentColor || '#2ce6f5';
    const borderColor = security.isEmergencyStopped()
        ? '#ff4d6d'
        : mode === 'control'
            ? '#ff9f43'
            : mode === 'automate'
                ? '#60f2b0'
                : accent;
    return {
        visible: overlayVisible,
        monitorIndex: activeMonitorIndex,
        dpiScale: mon.dpiScale || 1,
        monitorBounds: mon.bounds,
        activeBorder: currentSession !== null || overlayAnnotations.length > 0 || assistantRunning,
        borderColor,
        bgColor: settings?.overlayBgColor || '#060f1d',
        textColor: settings?.overlayTextColor || '#eaf4ff',
        statusLabel: security.isEmergencyStopped()
            ? 'EMERGENCY STOP'
            : mode === 'control'
                ? 'Control Mode'
                : mode === 'automate'
                    ? 'Automate Mode'
                    : 'Observe Mode',
        mode,
        annotations: overlayAnnotations,
        voice: voiceActive
            ? {
                active: true,
                speaking: voiceSpeaking,
                level: voiceLevel,
                engine: voiceEngineMode,
                status: voiceStatus,
                heard: voiceLastHeard || undefined,
            }
            : undefined,
    };
}
function broadcastOverlay() {
    if (!overlayWin || overlayWin.isDestroyed())
        return;
    overlayWin.webContents.send('evt:overlay', getOverlayState());
}
function pushOverlayAnnotations(annotations, replace = false, opts) {
    const now = Date.now();
    const fgTarget = activeWindow && !activeWindow.title.toLowerCase().startsWith('screen dive') ? activeWindow : null;
    const normalized = annotations.map((a) => {
        const shouldPin = Boolean(a.pinned || opts?.pinToWindow);
        const defaultTtl = shouldPin ? 180000 : 15000;
        const base = {
            ...a,
            id: a.id || crypto_1.default.randomUUID(),
            pinned: shouldPin || Boolean(a.anchor),
            expiresAt: a.expiresAt ?? now + defaultTtl,
        };
        if (shouldPin && !base.anchor && fgTarget) {
            base.anchor = {
                hwnd: fgTarget.hwnd,
                processName: fgTarget.processName,
                windowTitle: fgTarget.title,
                baselineBounds: { ...fgTarget.bounds },
                uiaName: opts?.uiaName || a.label,
                lastTrackedAt: now,
            };
        }
        return base;
    });
    overlayAnnotations = replace ? normalized : [...overlayAnnotations, ...normalized].slice(-50);
    if (!overlayVisible && settings.permissions.showOverlayDuringSession && normalized.length > 0) {
        setOverlayVisible(true);
    }
    else {
        broadcastOverlay();
    }
}
async function reconcileOverlayAnchors() {
    const now = Date.now();
    const beforeLen = overlayAnnotations.length;
    overlayAnnotations = overlayAnnotations.filter((a) => !a.expiresAt || a.expiresAt > now);
    let changed = overlayAnnotations.length !== beforeLen;
    const anchored = overlayAnnotations.filter((a) => Boolean(a.anchor));
    if (anchored.length > 0 && engine.getStatus().running) {
        try {
            const wins = await engine.call('list_windows');
            for (const a of anchored) {
                const anc = a.anchor;
                const w = wins.find((x) => anc.hwnd && x.hwnd === anc.hwnd) ||
                    wins.find((x) => anc.processName &&
                        x.processName.toLowerCase() === anc.processName.toLowerCase() &&
                        (!anc.windowTitle || x.title.toLowerCase().includes(anc.windowTitle.slice(0, 18).toLowerCase())));
                const shouldHide = !w || w.state === 'minimized' || (!w.isForeground && w.zOrder > 2);
                if (shouldHide !== Boolean(a.hidden)) {
                    a.hidden = shouldHide;
                    changed = true;
                }
                if (!shouldHide && w && anc.baselineBounds) {
                    const dx = w.bounds.x - anc.baselineBounds.x;
                    const dy = w.bounds.y - anc.baselineBounds.y;
                    if (dx !== 0 || dy !== 0) {
                        a.x += dx;
                        a.y += dy;
                        if (a.toX !== undefined)
                            a.toX += dx;
                        if (a.toY !== undefined)
                            a.toY += dy;
                        if (a.points)
                            a.points = a.points.map((pt) => ({ x: pt.x + dx, y: pt.y + dy }));
                        anc.baselineBounds = { ...w.bounds };
                        changed = true;
                    }
                    // Track scrolling/moving UIA control when foreground window matches
                    if (w.isForeground && anc.uiaName && now - (anc.lastTrackedAt || 0) >= 1500) {
                        anc.lastTrackedAt = now;
                        try {
                            const hit = await engine.call('uia_click_by_name', {
                                query: anc.uiaName,
                                invokeOnly: false,
                            });
                            if (hit.found && hit.bounds) {
                                const targetX = a.kind === 'circle' ? hit.bounds.x + Math.round(hit.bounds.width / 2) : hit.bounds.x;
                                const targetY = a.kind === 'circle' ? hit.bounds.y + Math.round(hit.bounds.height / 2) : hit.bounds.y;
                                if (Math.abs(targetX - a.x) > 3 || Math.abs(targetY - a.y) > 3) {
                                    a.x = targetX;
                                    a.y = targetY;
                                    if (a.kind === 'box') {
                                        a.width = hit.bounds.width;
                                        a.height = hit.bounds.height;
                                    }
                                    changed = true;
                                }
                            }
                        }
                        catch {
                            // ignore transient UIA query error
                        }
                    }
                }
            }
        }
        catch {
            // ignore
        }
    }
    if (changed)
        broadcastOverlay();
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
            backgroundThrottling: false,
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
    overlayWin.webContents.on('did-finish-load', () => {
        broadcastOverlay();
    });
    loadPage(overlayWin, 'overlay.html');
}
function createHudWindow() {
    const mon = monitors[activeMonitorIndex] || monitors[0];
    const lb = mon ? mon.logicalBounds : { x: 0, y: 0, width: 1536, height: 864 };
    const hudW = 540;
    const hudH = 56;
    hudWin = new electron_1.BrowserWindow({
        x: lb.x + Math.round((lb.width - hudW) / 2),
        y: Math.max(lb.y + 18, lb.y + lb.height - 118),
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
    hudWin.webContents.on('did-finish-load', () => {
        hudWin?.webContents.send('evt:state', getSnapshotState());
    });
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
        const hudAccel = settings.permissions.hudHotkey || 'CommandOrControl+Shift+D';
        if (hudAccel && hudAccel !== accel) {
            try {
                const hudOk = electron_1.globalShortcut.register(hudAccel, () => {
                    if (!hudWin || hudWin.isDestroyed())
                        return;
                    if (hudWin.isVisible() && hudWin.isFocused()) {
                        setHudVisible(false);
                    }
                    else {
                        hudVisible = true;
                        hudWin.show();
                        hudWin.setAlwaysOnTop(true, 'floating');
                        hudWin.focus();
                        broadcastState();
                    }
                });
                if (hudOk)
                    addLog('info', 'ui', `Global quick-prompt HUD hotkey registered: ${hudAccel}`);
            }
            catch {
                // non-fatal if another app claimed the shortcut
            }
        }
        const voiceAccel = settings.permissions.voiceHotkey || 'CommandOrControl+Shift+M';
        if (voiceAccel && voiceAccel !== accel && voiceAccel !== hudAccel) {
            try {
                const vOk = electron_1.globalShortcut.register(voiceAccel, () => {
                    void setVoiceActive(!voiceActive);
                });
                if (vOk)
                    addLog('info', 'voice', `Global voice mute/unmute hotkey registered: ${voiceAccel}`);
            }
            catch {
                // non-fatal
            }
        }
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
function cancelActiveTaskKeepListening(source = 'voice_stop') {
    workflowEngine.abort();
    assistantRunning = false;
    assistantPaused = false;
    pendingRedirectNote = '';
    voiceQueue = [];
    void engine.call('speak_stop').catch(() => { });
    void engine.call('set_automation_active', { active: false }).catch(() => { });
    clearOverlayAnnotations();
    addLog('info', 'voice', `Task stopped (${source}) — microphone stays ON & listening`);
    recordEvent('task_stopped', `Task cancelled (${source}); mic stayed active`, 'security');
    if (voiceActive) {
        voiceStatus = voiceEngineMode === 'offline-sapi' ? 'Listening offline...' : 'Listening continuously...';
        showNarrator('Stopped · Still Listening', 'Cancelled the current task. Keep talking whenever you are ready.');
    }
    broadcastState();
}
function triggerEmergencyStop(source = 'user') {
    security.triggerEmergencyStop(source);
    workflowEngine.abort();
    assistantRunning = false;
    assistantPaused = false;
    pendingRedirectNote = '';
    voiceQueue = [];
    void engine.call('speak_stop').catch(() => { });
    clearOverlayAnnotations();
    addLog('warn', 'security', `EMERGENCY STOP triggered via ${source}${voiceActive ? ' (microphone stays listening)' : ''}`);
    recordEvent('emergency_stop', `Emergency Stop triggered (${source})`, 'security');
    if (voiceActive) {
        voiceStatus = 'Stopped (say "reset" to continue acting)';
    }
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
async function saveRecentAsRoutine(customName) {
    const list = store.listWorkflows();
    const now = new Date().toISOString();
    const baseSteps = recentRoutineSteps.length > 0
        ? recentRoutineSteps.map((s) => ({ ...s, id: `rs_${Math.random().toString(36).slice(2, 8)}` }))
        : [
            { id: `rs_${Date.now()}_1`, type: 'screenshot', label: 'Capture starting desktop', params: { label: 'Routine Start' }, onError: 'skip', retries: 0 },
            { id: `rs_${Date.now()}_2`, type: 'notify', label: 'Notify completion', params: { message: 'Routine completed' }, onError: 'skip', retries: 0 },
        ];
    const wf = {
        id: `wf_routine_${Date.now()}`,
        name: customName?.trim() || `Routine (${new Date().toLocaleTimeString()})`,
        description: `Recorded Screen Dive multi-app routine with ${baseSteps.length} steps`,
        category: 'Recorded Routine',
        variables: {},
        steps: baseSteps,
        createdAt: now,
        updatedAt: now,
    };
    list.unshift(wf);
    store.saveWorkflows(list);
    workflowEngine.syncSchedules(list, (id) => {
        void runWorkflowById(id, false);
    });
    recordEvent('workflow_saved', `Saved routine "${wf.name}" (${wf.steps.length} steps)`, 'user');
    return wf;
}
async function runInstant(text) {
    return instantEngine.tryHandle(text, {
        engine,
        security,
        getMode: () => mode,
        getMonitorIndex: () => activeMonitorIndex,
        getActiveWindow: () => refreshActiveWindow(),
        pushAnnotations: (ans, replace, opts) => pushOverlayAnnotations(ans, replace, opts),
        clearAnnotations: () => clearOverlayAnnotations(),
        setNumbers: (controls) => {
            activeNumbers = controls;
            broadcastState();
        },
        getNumbers: () => activeNumbers,
        clearNumbers: () => {
            activeNumbers = [];
            broadcastState();
        },
        captureScreenshot: async (label) => {
            const cap = await safeCapture({ monitorIndex: activeMonitorIndex, format: 'png' });
            if (!cap.redacted) {
                store.saveScreenshotFile(label, cap.dataUrl, cap.width, cap.height, activeMonitorIndex, settings.permissions.privateSessionMode);
            }
        },
        setPrivacyShutter: (on) => {
            privacyShutter = on;
            broadcastState();
        },
        isPrivacyShutter: () => privacyShutter,
        triggerStop: (src) => src === 'instant_command' && voiceActive ? cancelActiveTaskKeepListening(src) : triggerEmergencyStop(src),
        recordEvent: (action, detail) => {
            recordEvent(action, detail, 'control');
        },
        getScreenBounds: () => (monitors[activeMonitorIndex] || monitors[0])?.bounds || { x: 0, y: 0, width: 1920, height: 1080 },
        executeSemantic: async (type, params, label) => {
            const r = await executeProposedAction({ id: crypto_1.default.randomUUID(), type, label, params, status: 'pending' });
            return { ok: r.ok, detail: label, error: r.error };
        },
        saveRoutine: async (name) => {
            const wf = await saveRecentAsRoutine(name);
            return { name: wf.name, stepsCount: wf.steps.length };
        },
        runRoutineByName: async (name) => {
            const q = name.toLowerCase();
            const wf = store.listWorkflows().find((w) => w.name.toLowerCase().includes(q));
            if (!wf)
                return { found: false };
            const res = await runWorkflowById(wf.id, false);
            return { found: true, name: wf.name, status: res.status };
        },
    });
}
async function safeCapture(opts) {
    const monIdx = opts.monitorIndex ?? activeMonitorIndex;
    const fg = await refreshActiveWindow();
    if (privacyShutter) {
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
            redactReason: 'Privacy Shutter is active.',
        };
    }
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
function resolvePairCoords(params, kx, ky, knx, kny) {
    const mon = monitors[activeMonitorIndex] || monitors[0];
    const bounds = mon?.bounds || { x: 0, y: 0, width: 1920, height: 1080 };
    if (params[knx] !== undefined && params[kny] !== undefined) {
        const nx = Math.max(0, Math.min(1000, Number(params[knx])));
        const ny = Math.max(0, Math.min(1000, Number(params[kny])));
        return {
            x: bounds.x + Math.round((nx / 1000) * bounds.width),
            y: bounds.y + Math.round((ny / 1000) * bounds.height),
        };
    }
    return {
        x: Number(params[kx] ?? bounds.x + Math.round(bounds.width / 2)),
        y: Number(params[ky] ?? bounds.y + Math.round(bounds.height / 2)),
    };
}
function resolveActionCoords(params) {
    return resolvePairCoords(params, 'x', 'y', 'xNorm', 'yNorm');
}
let lastAiCursorPos = null;
function showVirtualCursor(x, y, label) {
    const annotations = [];
    if (lastAiCursorPos) {
        annotations.push({
            id: `trail_${Date.now()}_${Math.random()}`,
            kind: 'trail',
            x: lastAiCursorPos.x,
            y: lastAiCursorPos.y,
            color: '#2ce6f5',
            expiresAt: Date.now() + 1800,
        });
    }
    lastAiCursorPos = { x, y };
    annotations.push({
        id: 'virtual_ai_cursor',
        kind: 'cursor',
        x,
        y,
        label: label || 'AI Cursor',
        color: '#2ce6f5',
        expiresAt: Date.now() + 8000,
    });
    pushOverlayAnnotations(annotations, false);
}
function showKeyBadge(text) {
    pushOverlayAnnotations([{ id: 'virtual_keybadge', kind: 'keybadge', x: 0, y: 0, label: text, color: '#2ce6f5', expiresAt: Date.now() + 2600 }], false);
}
function showNarrator(label, text, stepNumber) {
    pushOverlayAnnotations([
        {
            id: 'virtual_narrator',
            kind: 'narrator',
            x: 0,
            y: 0,
            label,
            text,
            stepNumber,
            color: '#2ce6f5',
            expiresAt: Date.now() + 12000,
        },
    ], false);
    if (settings.permissions.narrateActions && text) {
        void engine.call('speak_text', { text: text.slice(0, 180) }).catch(() => { });
    }
}
async function performClickAt(x, y, label, opts) {
    const vMode = settings.permissions.virtualInputMode || 'ai_cursor_restore';
    const speed = getSpeedProfile();
    const button = opts?.button || 'left';
    const dbl = Boolean(opts?.doubleClick);
    showVirtualCursor(x, y, label);
    pushOverlayAnnotations([
        { id: crypto_1.default.randomUUID(), kind: 'ripple', x, y, color: '#ff9f43', label, expiresAt: Date.now() + 1400 },
    ]);
    if (vMode === 'background_messages') {
        await engine.call('virtual_click', { x, y, button, doubleClick: dbl });
    }
    else {
        await engine.call('mouse_click', {
            x,
            y,
            button,
            doubleClick: dbl,
            smooth: speed.moveMs > 0 && settings.permissions.smoothCursor,
            durationMs: speed.moveMs,
            restoreCursor: vMode === 'ai_cursor_restore',
        });
    }
}
async function semanticClickElement(query, opts) {
    const res = await engine.call('uia_click_by_name', {
        query,
        invokeOnly: !opts?.highlightOnly && !opts?.doubleClick && !opts?.rightClick && settings.permissions.virtualInputMode === 'background_messages',
        expand: Boolean(opts?.expand),
    });
    if (res.found && res.bounds) {
        const cx = res.bounds.x + Math.round(res.bounds.width / 2);
        const cy = res.bounds.y + Math.round(res.bounds.height / 2);
        pushOverlayAnnotations([
            {
                id: crypto_1.default.randomUUID(),
                kind: 'box',
                x: res.bounds.x,
                y: res.bounds.y,
                width: res.bounds.width,
                height: res.bounds.height,
                label: res.name || query,
                color: '#2ce6f5',
                expiresAt: Date.now() + 5000,
            },
        ]);
        if (opts?.highlightOnly) {
            showVirtualCursor(cx, cy, res.name || query);
            return { ok: true, name: res.name, method: 'uia_highlight', bounds: res.bounds };
        }
        if (!res.invoked) {
            await performClickAt(cx, cy, res.name || query, {
                button: opts?.rightClick ? 'right' : 'left',
                doubleClick: opts?.doubleClick,
            });
        }
        else {
            showVirtualCursor(cx, cy, res.name || query);
            pushOverlayAnnotations([{ id: crypto_1.default.randomUUID(), kind: 'ripple', x: cx, y: cy, color: '#60f2b0', label: res.name, expiresAt: Date.now() + 1400 }]);
        }
        return { ok: true, name: res.name, method: res.invoked ? 'uia_invoke' : 'uia_click', bounds: res.bounds };
    }
    // Fallback to offline Windows OCR label search!
    const ocr = await engine.call('ocr_screen', { monitorIndex: activeMonitorIndex });
    const qLow = query.trim().toLowerCase();
    const lineHit = ocr.lines?.find((l) => l.text.toLowerCase() === qLow) ||
        ocr.lines?.find((l) => l.text.toLowerCase().includes(qLow));
    const wordHit = !lineHit
        ? ocr.lines?.flatMap((l) => l.words).find((w) => w.text.toLowerCase().includes(qLow))
        : undefined;
    const hit = lineHit || wordHit;
    if (!hit) {
        return { ok: false, error: `Could not find button/menu "${query}" via UI Automation or OCR.` };
    }
    const cx = hit.bounds.x + Math.round(hit.bounds.width / 2);
    const cy = hit.bounds.y + Math.round(hit.bounds.height / 2);
    pushOverlayAnnotations([
        {
            id: crypto_1.default.randomUUID(),
            kind: 'box',
            x: hit.bounds.x,
            y: hit.bounds.y,
            width: hit.bounds.width,
            height: hit.bounds.height,
            label: hit.text,
            color: '#60f2b0',
            expiresAt: Date.now() + 5000,
        },
    ]);
    if (opts?.highlightOnly) {
        showVirtualCursor(cx, cy, hit.text);
        return { ok: true, name: hit.text, method: 'ocr_highlight', bounds: hit.bounds };
    }
    await performClickAt(cx, cy, hit.text, {
        button: opts?.rightClick ? 'right' : 'left',
        doubleClick: opts?.doubleClick,
    });
    return { ok: true, name: hit.text, method: 'ocr_click', bounds: hit.bounds };
}
async function semanticOpenMenu(items) {
    if (!items || items.length === 0)
        return { ok: false, detail: 'No menu items provided' };
    const trail = [];
    for (let i = 0; i < items.length; i++) {
        const item = items[i].trim();
        if (!item)
            continue;
        const isLast = i === items.length - 1;
        showNarrator('Menu Navigation', `Opening ${item}...`, i + 1);
        const r = await semanticClickElement(item, { expand: !isLast });
        if (!r.ok)
            return { ok: false, detail: `Menu step "${item}" failed: ${r.error}` };
        trail.push(r.name || item);
        if (!isLast)
            await new Promise((res) => setTimeout(res, 280));
    }
    return { ok: true, detail: `Navigated menu: ${trail.join(' → ')}` };
}
async function semanticTypeInto(field, text, opts) {
    if (field && field.trim().length > 0) {
        const f = await engine.call('uia_find_field', { query: field });
        if (f.found && f.bounds) {
            const cx = f.bounds.x + Math.round(f.bounds.width / 2);
            const cy = f.bounds.y + Math.round(f.bounds.height / 2);
            pushOverlayAnnotations([
                { id: crypto_1.default.randomUUID(), kind: 'box', x: f.bounds.x, y: f.bounds.y, width: f.bounds.width, height: f.bounds.height, label: f.name || field, color: '#2ce6f5', expiresAt: Date.now() + 4000 },
            ]);
            await performClickAt(cx, cy, `Focus ${f.name || field}`);
            await new Promise((r) => setTimeout(r, 120));
        }
        else {
            const ocrClk = await semanticClickElement(field);
            if (!ocrClk.ok)
                return { ok: false, detail: `Could not locate input field "${field}".` };
            await new Promise((r) => setTimeout(r, 120));
        }
    }
    if (opts?.clearFirst) {
        await engine.call('key_hotkey', { keys: ['ctrl', 'a'] });
        await new Promise((r) => setTimeout(r, 70));
    }
    const speed = getSpeedProfile();
    const fgNow = await refreshActiveWindow();
    const masked = fgNow?.isPasswordFocused ? '••••••' : text.slice(0, 32);
    showKeyBadge(`⌨ ${masked}${opts?.pressEnter ? ' ↵' : ''}`);
    if (settings.permissions.virtualInputMode === 'background_messages') {
        await engine.call('virtual_type', { text });
    }
    else {
        await engine.call('key_type', { text, delayMs: speed.keyDelayMs });
    }
    if (opts?.pressEnter) {
        await new Promise((r) => setTimeout(r, speed.stepGapMs));
        await engine.call('key_press', { key: 'enter' });
    }
    return { ok: true, detail: `Typed into "${field || 'focused field'}"${opts?.pressEnter ? ' + Enter' : ''}` };
}
async function semanticOpenOrFocusApp(appName) {
    const q = appName.trim().toLowerCase();
    const aliases = {
        browser: ['brave', 'chrome', 'msedge', 'firefox'],
        brave: ['brave'],
        chrome: ['chrome', 'google chrome'],
        edge: ['msedge', 'microsoft edge'],
        vscode: ['code', 'visual studio code'],
        code: ['code', 'visual studio code'],
        explorer: ['explorer', 'file explorer'],
        files: ['explorer', 'file explorer'],
        terminal: ['windowsterminal', 'wt', 'powershell', 'cmd'],
        notepad: ['notepad'],
        settings: ['systemsettings', 'settings'],
        calculator: ['calculator', 'calc'],
    };
    const terms = aliases[q] || [q];
    const wins = await engine.call('list_windows');
    const existing = wins.find((w) => {
        const p = w.processName.toLowerCase();
        const t = w.title.toLowerCase();
        if (t.startsWith('screen dive'))
            return false;
        return terms.some((term) => p.includes(term) || t.includes(term));
    });
    if (existing) {
        await engine.call('window_action', { hwnd: existing.hwnd, action: 'focus' });
        await new Promise((r) => setTimeout(r, 260));
        pushOverlayAnnotations([
            {
                id: crypto_1.default.randomUUID(),
                kind: 'box',
                x: existing.bounds.x,
                y: existing.bounds.y,
                width: existing.bounds.width,
                height: existing.bounds.height,
                label: `Switched to ${existing.processName}`,
                color: '#60f2b0',
                expiresAt: Date.now() + 2200,
            },
        ]);
        return { ok: true, detail: `Switched to ${existing.processName} (${existing.title})` };
    }
    const exeMap = {
        notepad: 'notepad.exe',
        calculator: 'calc.exe',
        calc: 'calc.exe',
        explorer: 'explorer.exe',
        files: 'explorer.exe',
        terminal: 'wt.exe',
        powershell: 'powershell.exe',
        cmd: 'cmd.exe',
        settings: 'ms-settings:',
        edge: 'msedge.exe',
        chrome: 'chrome.exe',
        brave: 'brave.exe',
        downloads: path_1.default.join(os_1.default.homedir(), 'Downloads'),
    };
    let target = exeMap[q];
    if (!target || target.endsWith('.exe')) {
        const apps = await engine.call('list_apps');
        const hit = apps.find((a) => terms.some((t) => a.name.toLowerCase() === t)) ||
            apps.find((a) => terms.some((t) => a.name.toLowerCase().includes(t)));
        if (hit)
            target = hit.path;
    }
    if (!target)
        return { ok: false, detail: `Application "${appName}" is not open or found in Start Menu.` };
    await engine.call('launch_app', { path: target });
    // Poll up to 4.5s until window appears
    const started = Date.now();
    while (Date.now() - started < 4500) {
        await new Promise((r) => setTimeout(r, 350));
        const nowWins = await engine.call('list_windows');
        const spawned = nowWins.find((w) => {
            const p = w.processName.toLowerCase();
            const t = w.title.toLowerCase();
            return !t.startsWith('screen dive') && terms.some((term) => p.includes(term) || t.includes(term));
        });
        if (spawned) {
            await engine.call('window_action', { hwnd: spawned.hwnd, action: 'focus' });
            return { ok: true, detail: `Launched and focused ${spawned.processName}` };
        }
    }
    return { ok: true, detail: `Launched ${appName}` };
}
async function semanticSnapWindow(position, hwnd) {
    let targetHwnd = hwnd;
    if (!targetHwnd) {
        const wins = await engine.call('list_windows');
        const firstExternal = wins.find((w) => !w.title.toLowerCase().startsWith('screen dive'));
        if (!firstExternal)
            throw new Error('No external window to snap');
        targetHwnd = firstExternal.hwnd;
    }
    if (position === 'maximize' || position === 'minimize') {
        await engine.call('window_action', { hwnd: targetHwnd, action: position });
        return { ok: true };
    }
    const mon = monitors[activeMonitorIndex] || monitors[0];
    const wa = mon?.workingArea || { x: 0, y: 0, width: 1920, height: 1020 };
    let rect = { x: wa.x, y: wa.y, width: wa.width, height: wa.height };
    if (position === 'left')
        rect = { x: wa.x, y: wa.y, width: Math.floor(wa.width / 2), height: wa.height };
    else if (position === 'right')
        rect = { x: wa.x + Math.floor(wa.width / 2), y: wa.y, width: Math.floor(wa.width / 2), height: wa.height };
    else if (position === 'center') {
        const w = Math.round(wa.width * 0.72);
        const h = Math.round(wa.height * 0.8);
        rect = { x: wa.x + Math.round((wa.width - w) / 2), y: wa.y + Math.round((wa.height - h) / 2), width: w, height: h };
    }
    await engine.call('window_action', { hwnd: targetHwnd, action: 'move_resize', ...rect });
    await engine.call('window_action', { hwnd: targetHwnd, action: 'focus' });
    return { ok: true };
}
async function semanticCycleApps(direction = 'next') {
    const wins = (await engine.call('list_windows')).filter((w) => !w.title.toLowerCase().startsWith('screen dive') && w.state !== 'minimized');
    if (wins.length === 0)
        return { ok: false };
    const fgIdx = wins.findIndex((w) => w.isForeground);
    const idx = fgIdx < 0
        ? 0
        : direction === 'prev'
            ? (fgIdx - 1 + wins.length) % wins.length
            : (fgIdx + 1) % wins.length;
    const target = wins[idx];
    await engine.call('window_action', { hwnd: target.hwnd, action: 'focus' });
    pushOverlayAnnotations([
        { id: crypto_1.default.randomUUID(), kind: 'box', x: target.bounds.x, y: target.bounds.y, width: target.bounds.width, height: target.bounds.height, label: target.processName, color: '#2ce6f5', expiresAt: Date.now() + 2000 },
    ]);
    return { ok: true, windowTitle: `${target.processName} — ${target.title}` };
}
async function executeProposedAction(action) {
    if (action.type === 'done')
        return { ok: true };
    if (action.type === 'annotate') {
        const pt = resolveActionCoords(action.params);
        const pinned = Boolean(action.params.pinned);
        pushOverlayAnnotations([
            {
                id: crypto_1.default.randomUUID(),
                kind: action.params.kind || 'box',
                x: pt.x,
                y: pt.y,
                width: Number(action.params.width ?? 160),
                height: Number(action.params.height ?? 56),
                radius: action.params.radius !== undefined ? Number(action.params.radius) : undefined,
                rows: action.params.rows !== undefined ? Number(action.params.rows) : undefined,
                cols: action.params.cols !== undefined ? Number(action.params.cols) : undefined,
                toX: action.params.toX !== undefined ? Number(action.params.toX) : undefined,
                toY: action.params.toY !== undefined ? Number(action.params.toY) : undefined,
                points: Array.isArray(action.params.points) ? action.params.points : undefined,
                label: action.label,
                text: action.params.text ? String(action.params.text) : undefined,
                pinned,
                color: settings.accentColor || '#2ce6f5',
                expiresAt: Date.now() + (pinned ? 180000 : 14000),
            },
        ], false, { pinToWindow: pinned });
        return { ok: true };
    }
    if (action.type === 'ocr') {
        await engine.call('ocr_screen', { monitorIndex: activeMonitorIndex });
        return { ok: true };
    }
    if (action.type === 'wait') {
        await new Promise((r) => setTimeout(r, Math.max(100, Math.min(10000, Number(action.params.ms ?? 800)))));
        return { ok: true };
    }
    const fg = await refreshActiveWindow();
    const chk = security.canControlInput(mode, fg, `ai:${action.type}`);
    if (!chk.allowed)
        return { ok: false, error: chk.reason };
    const bgVirtual = settings.permissions.virtualInputMode === 'background_messages';
    try {
        switch (action.type) {
            case 'click':
            case 'double_click':
            case 'right_click': {
                const pt = resolveActionCoords(action.params);
                await performClickAt(pt.x, pt.y, action.label, {
                    button: action.type === 'right_click' ? 'right' : 'left',
                    doubleClick: action.type === 'double_click',
                });
                break;
            }
            case 'click_element': {
                const name = String(action.params.name ?? action.params.query ?? action.label ?? '');
                const r = await semanticClickElement(name, {
                    doubleClick: Boolean(action.params.doubleClick),
                    rightClick: Boolean(action.params.rightClick),
                    expand: Boolean(action.params.expand),
                });
                if (!r.ok)
                    throw new Error(r.error || `Element "${name}" not found`);
                break;
            }
            case 'open_menu': {
                const rawPath = action.params.path;
                const items = Array.isArray(rawPath)
                    ? rawPath.map(String)
                    : String(rawPath ?? '').split(/>|->|→/).map((s) => s.trim()).filter(Boolean);
                const r = await semanticOpenMenu(items);
                if (!r.ok)
                    throw new Error(r.detail);
                break;
            }
            case 'move': {
                const pt = resolveActionCoords(action.params);
                const speed = getSpeedProfile();
                showVirtualCursor(pt.x, pt.y, action.label);
                if (settings.permissions.virtualInputMode === 'cursor_overlay') {
                    await engine.call('mouse_move', {
                        x: pt.x,
                        y: pt.y,
                        smooth: speed.moveMs > 0 && settings.permissions.smoothCursor,
                        durationMs: speed.moveMs,
                    });
                }
                break;
            }
            case 'drag': {
                const fromPt = resolvePairCoords(action.params, 'fromX', 'fromY', 'fromXNorm', 'fromYNorm');
                const toPt = resolvePairCoords(action.params, 'toX', 'toY', 'toXNorm', 'toYNorm');
                const speed = getSpeedProfile();
                showVirtualCursor(fromPt.x, fromPt.y, 'Drag');
                pushOverlayAnnotations([
                    { id: crypto_1.default.randomUUID(), kind: 'arrow', x: fromPt.x, y: fromPt.y, toX: toPt.x, toY: toPt.y, color: '#ff9f43', expiresAt: Date.now() + 2200 },
                ]);
                await engine.call('mouse_drag', { fromX: fromPt.x, fromY: fromPt.y, toX: toPt.x, toY: toPt.y, durationMs: speed.dragMs });
                showVirtualCursor(toPt.x, toPt.y, action.label);
                break;
            }
            case 'scroll': {
                const pt = resolveActionCoords(action.params);
                showVirtualCursor(pt.x, pt.y, 'Scroll');
                const deltaY = Number(action.params.deltaY ?? -4);
                if (bgVirtual) {
                    await engine.call('virtual_scroll', { x: pt.x, y: pt.y, deltaY });
                }
                else {
                    await engine.call('mouse_scroll', { x: pt.x, y: pt.y, deltaX: Number(action.params.deltaX ?? 0), deltaY });
                }
                break;
            }
            case 'type': {
                const typedText = String(action.params.text ?? '');
                const speed = getSpeedProfile();
                const masked = fg?.isPasswordFocused ? '••••••' : typedText.slice(0, 32);
                showKeyBadge(`⌨ Type: ${masked}`);
                if (bgVirtual) {
                    await engine.call('virtual_type', { text: typedText });
                }
                else {
                    await engine.call('key_type', { text: typedText, delayMs: speed.keyDelayMs });
                }
                undoStack.push({
                    label: `Undo type "${masked.slice(0, 16)}"`,
                    run: async () => {
                        await engine.call('key_hotkey', { keys: ['ctrl', 'z'] });
                    },
                });
                break;
            }
            case 'type_into': {
                const field = String(action.params.field ?? '');
                const txt = String(action.params.text ?? '');
                const r = await semanticTypeInto(field, txt, {
                    clearFirst: Boolean(action.params.clearFirst),
                    pressEnter: Boolean(action.params.pressEnter),
                });
                if (!r.ok)
                    throw new Error(r.detail);
                break;
            }
            case 'press_enter':
                showKeyBadge('⌨ ENTER ↵');
                await engine.call('key_press', { key: 'enter' });
                break;
            case 'hotkey': {
                const raw = action.params.keys;
                const keys = Array.isArray(raw) ? raw.map(String) : String(raw ?? '').split('+').map((s) => s.trim()).filter(Boolean);
                showKeyBadge(`⌨ ${keys.join(' + ').toUpperCase()}`);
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
                await new Promise((r) => setTimeout(r, 240));
                break;
            }
            case 'open_or_focus_app': {
                const appN = String(action.params.app ?? action.params.name ?? action.label ?? '');
                const r = await semanticOpenOrFocusApp(appN);
                if (!r.ok)
                    throw new Error(r.detail);
                break;
            }
            case 'snap_window':
                await semanticSnapWindow(String(action.params.position ?? 'left'));
                break;
            case 'cycle_apps':
                await semanticCycleApps(action.params.direction === 'prev' ? 'prev' : 'next');
                break;
            case 'open_url': {
                const rawUrl = String(action.params.url ?? '').trim();
                const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
                const curFg = await refreshActiveWindow();
                const browserProcs = new Set(['brave', 'chrome', 'msedge', 'firefox', 'opera', 'vivaldi', 'arc', 'zen']);
                const fgProc = (curFg?.processName || '').toLowerCase().replace(/\.exe$/, '');
                if (browserProcs.has(fgProc)) {
                    showKeyBadge(`⌨ Navigating to ${url}`);
                    await engine.call('key_hotkey', { keys: ['ctrl', 't'] });
                    await new Promise((r) => setTimeout(r, 220));
                    await engine.call('key_hotkey', { keys: ['ctrl', 'l'] });
                    await new Promise((r) => setTimeout(r, 120));
                    await engine.call('key_type', { text: url, delayMs: 8 });
                    await new Promise((r) => setTimeout(r, 100));
                    await engine.call('key_hotkey', { keys: ['enter'] });
                }
                else {
                    await electron_1.shell.openExternal(url);
                }
                await new Promise((r) => setTimeout(r, 900));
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
            coords: action.params.x !== undefined || action.params.xNorm !== undefined ? resolveActionCoords(action.params) : undefined,
            undoable: action.type === 'type',
        });
        if (action.type !== 'move') {
            const wfParams = action.params.xNorm !== undefined && action.params.yNorm !== undefined
                ? { ...action.params, ...resolveActionCoords(action.params) }
                : action.params;
            recordRoutineStep(action.type, action.label, wfParams);
        }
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
    electron_1.ipcMain.handle('input:mouseMove', (_e, p) => {
        const sp = getSpeedProfile();
        return guardedInput('mouse_move', 'mouse_move', { x: p.x, y: p.y, smooth: sp.moveMs > 0 && (p.smooth ?? settings.permissions.smoothCursor), durationMs: sp.moveMs }, { x: p.x, y: p.y });
    });
    electron_1.ipcMain.handle('input:mouseClick', (_e, p) => {
        const sp = getSpeedProfile();
        pushOverlayAnnotations([{ id: crypto_1.default.randomUUID(), kind: 'ripple', x: p.x, y: p.y, color: settings.accentColor || '#2ce6f5', expiresAt: Date.now() + 900 }]);
        return guardedInput(p.doubleClick ? 'mouse_double_click' : 'mouse_click', 'mouse_click', {
            x: p.x,
            y: p.y,
            button: p.button || 'left',
            doubleClick: Boolean(p.doubleClick),
            smooth: sp.moveMs > 0 && (p.smooth ?? settings.permissions.smoothCursor),
            durationMs: sp.moveMs,
        }, { x: p.x, y: p.y });
    });
    electron_1.ipcMain.handle('input:mouseDrag', (_e, p) => {
        const sp = getSpeedProfile();
        return guardedInput('mouse_drag', 'mouse_drag', { ...p, durationMs: p.durationMs ?? sp.dragMs }, { x: p.toX, y: p.toY });
    });
    electron_1.ipcMain.handle('input:mouseScroll', (_e, p) => guardedInput('mouse_scroll', 'mouse_scroll', p, { x: p.x, y: p.y }));
    electron_1.ipcMain.handle('input:keyType', async (_e, p) => {
        const sp = getSpeedProfile();
        const res = await guardedInput('key_type', 'key_type', { text: p.text, delayMs: p.delayMs ?? sp.keyDelayMs });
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
    // UIA & Semantic Control Handlers
    electron_1.ipcMain.handle('engine:uiaElementAt', (_e, p) => engine.call('uia_element_at', p || {}));
    electron_1.ipcMain.handle('engine:uiaTree', (_e, p) => engine.call('uia_tree', p || {}));
    electron_1.ipcMain.handle('engine:uiaFind', (_e, p) => engine.call('uia_find', p || {}));
    electron_1.ipcMain.handle('engine:detectDialogs', () => engine.call('detect_dialogs'));
    electron_1.ipcMain.handle('semantic:clickElement', async (_e, { query, ...opts }) => {
        if (!opts?.highlightOnly) {
            const fg = await refreshActiveWindow();
            const chk = security.canControlInput(mode, fg, `click_element:${query}`);
            if (!chk.allowed)
                return { ok: false, error: chk.reason };
        }
        return semanticClickElement(query, opts);
    });
    electron_1.ipcMain.handle('semantic:openMenu', async (_e, items) => {
        const fg = await refreshActiveWindow();
        const chk = security.canControlInput(mode, fg, `open_menu:${items.join('>')}`);
        if (!chk.allowed)
            return { ok: false, detail: chk.reason || 'Blocked' };
        return semanticOpenMenu(items);
    });
    electron_1.ipcMain.handle('semantic:typeInto', async (_e, { field, text, ...opts }) => {
        const fg = await refreshActiveWindow();
        const chk = security.canControlInput(mode, fg, `type_into:${field}`);
        if (!chk.allowed)
            return { ok: false, detail: chk.reason || 'Blocked' };
        return semanticTypeInto(field, text, opts);
    });
    electron_1.ipcMain.handle('semantic:openOrFocusApp', (_e, appName) => semanticOpenOrFocusApp(appName));
    electron_1.ipcMain.handle('semantic:snapWindow', (_e, { position, hwnd }) => semanticSnapWindow(position, hwnd));
    electron_1.ipcMain.handle('semantic:cycleApps', (_e, direction) => semanticCycleApps(direction));
    // Instant Local Commands & Numbered Controls
    electron_1.ipcMain.handle('instant:run', (_e, text) => runInstant(text));
    electron_1.ipcMain.handle('numbers:show', async () => {
        const r = await runInstant('show numbers');
        return { count: activeNumbers.length, controls: activeNumbers, reply: r.reply, error: r.error };
    });
    electron_1.ipcMain.handle('numbers:hide', async () => {
        await runInstant('hide numbers');
    });
    electron_1.ipcMain.handle('numbers:click', async (_e, num) => {
        const r = await runInstant(`click ${num}`);
        return { ok: Boolean(r.handled), detail: r.reply || r.error || 'No match' };
    });
    electron_1.ipcMain.handle('privacy:shutter', (_e, on) => {
        privacyShutter = Boolean(on);
        security.audit('info', 'privacy', `Privacy shutter ${privacyShutter ? 'enabled' : 'disabled'}`);
        broadcastState();
        return privacyShutter;
    });
    // Offline Windows Speech Recognition & Synthesis
    electron_1.ipcMain.handle('speech:start', async () => {
        const res = await engine.call('speech_start');
        speechListening = Boolean(res.listening);
        broadcastState();
        return res;
    });
    electron_1.ipcMain.handle('speech:stop', async () => {
        const res = await engine.call('speech_stop');
        speechListening = false;
        broadcastState();
        return res;
    });
    electron_1.ipcMain.handle('speech:speak', async (_e, text) => {
        await engine.call('speak_text', { text });
    });
    // Real-time Continuous Live Stream (Gemini Live / OpenAI Realtime)
    electron_1.ipcMain.handle('live:start', async () => {
        liveStatus = await liveStream.start(settings.ai, {
            engine,
            security,
            getMode: () => mode,
            getMonitorIndex: () => activeMonitorIndex,
            getCustomInstructions: () => settings.customInstructions,
            isPrivacyShutter: () => privacyShutter,
            safeCapture: (opts) => safeCapture(opts),
            getActiveWindow: () => refreshActiveWindow(),
            pushAnnotations: (ans, replace, opts) => pushOverlayAnnotations(ans, replace, opts),
            clearAnnotations: () => clearOverlayAnnotations(),
            runInstant: (cmd) => runInstant(cmd),
            clickElement: (query) => semanticClickElement(query),
            typeInto: (field, text, pressEnter) => semanticTypeInto(field, text, { pressEnter }),
            saveRoutine: async (name) => {
                const wf = await saveRecentAsRoutine(name);
                return { name: wf.name, stepsCount: wf.steps.length };
            },
            onEvent: (ev) => {
                if (mainWin && !mainWin.isDestroyed())
                    mainWin.webContents.send('evt:live', ev);
                if (hudWin && !hudWin.isDestroyed())
                    hudWin.webContents.send('evt:live', ev);
                if (ev.kind === 'reply' && ev.text) {
                    showNarrator('Screen Dive Live', ev.text);
                }
            },
            onStatusChange: (st) => {
                liveStatus = st;
                broadcastState();
            },
        });
        if (settings.permissions.showOverlayDuringSession)
            setOverlayVisible(true);
        if (settings.permissions.showHudPill)
            setHudVisible(true);
        broadcastState();
        return liveStatus;
    });
    electron_1.ipcMain.handle('live:stop', () => {
        liveStream.stop();
        liveStatus = { connected: false, framesSent: 0 };
        broadcastState();
    });
    electron_1.ipcMain.handle('live:sendText', (_e, text) => {
        liveStream.sendText(text);
    });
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
    electron_1.ipcMain.handle('overlay:pushAnnotations', (_e, { annotations, replace, opts }) => pushOverlayAnnotations(annotations, Boolean(replace), opts));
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
    electron_1.ipcMain.handle('ai:listProviderModels', (_e, { provider, baseUrl, apiKey }) => aiService.listProviderModels(provider, baseUrl, apiKey));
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
    // Continuous Real-Time Hands-Free Voice Helpers
    const emitVoiceEvent = (ev) => {
        if (mainWin && !mainWin.isDestroyed())
            mainWin.webContents.send('evt:voice', ev);
        if (hudWin && !hudWin.isDestroyed())
            hudWin.webContents.send('evt:voice', ev);
    };
    const emitAssistantMsg = (msg) => {
        assistantHistory.push(msg);
        if (mainWin && !mainWin.isDestroyed())
            mainWin.webContents.send('evt:assistant', msg);
    };
    const resolveVoiceEngine = () => {
        if (liveStream.getStatus().connected)
            return 'live-ws';
        const pref = settings.permissions.voiceMode || 'auto';
        if (pref === 'offline' || settings.permissions.localProcessingOnly)
            return 'offline-sapi';
        const hasGemini = Boolean(settings.providers.gemini?.apiKey);
        const hasOpenAi = Boolean(settings.providers.openai?.apiKey);
        if (hasGemini || hasOpenAi)
            return 'cloud-audio';
        return 'offline-sapi';
    };
    const getVoiceAudioCfg = () => {
        if (settings.ai.provider === 'gemini' && settings.ai.apiKey)
            return settings.ai;
        if (settings.providers.gemini?.apiKey) {
            return { ...settings.providers.gemini, provider: 'gemini' };
        }
        if (settings.ai.provider === 'openai' && settings.ai.apiKey)
            return settings.ai;
        if (settings.providers.openai?.apiKey) {
            return { ...settings.providers.openai, provider: 'openai' };
        }
        return null;
    };
    const setVoiceActiveInternal = async (active) => {
        voiceActive = active;
        if (!active) {
            voiceSpeaking = false;
            voiceLevel = 0;
            voiceOsMuted = false;
            voiceEngineMode = 'idle';
            voiceStatus = 'Muted';
            voiceQueue = [];
            addLog('info', 'voice', 'Continuous microphone muted by user');
            if (mainWin && !mainWin.isDestroyed()) {
                mainWin.webContents.send('evt:voiceControl', {
                    active: false,
                    engine: 'cloud-audio',
                    silenceMs: settings.permissions.voiceSilenceMs || 750,
                });
            }
            if (speechListening) {
                await engine.call('speech_stop').catch(() => { });
                speechListening = false;
            }
            emitVoiceEvent({ type: 'status', text: 'Muted', engine: 'idle' });
            broadcastState();
            return { active: false, engine: 'idle' };
        }
        const chosen = resolveVoiceEngine();
        voiceEngineMode = chosen;
        voiceStatus = chosen === 'live-ws' ? 'Live audio streaming...' : chosen === 'cloud-audio' ? 'Listening continuously...' : 'Listening offline...';
        if (chosen === 'offline-sapi') {
            if (mainWin && !mainWin.isDestroyed()) {
                mainWin.webContents.send('evt:voiceControl', {
                    active: false,
                    engine: 'offline-sapi',
                    silenceMs: settings.permissions.voiceSilenceMs || 750,
                });
            }
            const res = await engine.call('speech_start');
            speechListening = Boolean(res.listening);
        }
        else {
            if (speechListening) {
                await engine.call('speech_stop').catch(() => { });
                speechListening = false;
            }
            if (mainWin && !mainWin.isDestroyed()) {
                mainWin.webContents.send('evt:voiceControl', {
                    active: true,
                    engine: chosen,
                    silenceMs: settings.permissions.voiceSilenceMs || 750,
                });
            }
        }
        if (settings.permissions.showOverlayDuringSession && !overlayVisible)
            setOverlayVisible(true);
        if (settings.permissions.showHudPill && !hudVisible)
            setHudVisible(true);
        // Check Windows CoreAudio mute state immediately so users aren't left talking into a muted OS mic
        try {
            const ms = await engine.call('mic_status');
            voiceOsMuted = Boolean(ms.ok && ms.muted);
            if (voiceOsMuted) {
                voiceStatus = 'Windows microphone is muted!';
                emitVoiceEvent({
                    type: 'error',
                    text: `Your Windows microphone is muted (volume ${ms.volumePercent ?? 0}%). Click "Unmute Windows Mic" or press your laptop mic mute key.`,
                    engine: chosen,
                });
            }
            else {
                emitVoiceEvent({ type: 'status', text: voiceStatus, engine: chosen });
            }
        }
        catch {
            emitVoiceEvent({ type: 'status', text: voiceStatus, engine: chosen });
        }
        broadcastState();
        return { active: true, engine: chosen };
    };
    setVoiceActive = setVoiceActiveInternal;
    const runAiTaskLoop = async (prompt, opts) => {
        const isVoiceSingleShot = Boolean(opts?.audioDataUrl && !prompt.trim());
        if (!isVoiceSingleShot) {
            // Check fast <15ms deterministic local command grammar first!
            const instant = await runInstant(prompt);
            if (instant.matched) {
                const userMsg = {
                    id: crypto_1.default.randomUUID(),
                    role: 'user',
                    text: opts?.fromVoice ? `🎙 ${prompt}` : prompt,
                    timestamp: new Date().toISOString(),
                    mode,
                };
                const fastReply = {
                    id: crypto_1.default.randomUUID(),
                    role: 'assistant',
                    text: instant.error ? instant.error : `${instant.reply}`,
                    timestamp: new Date().toISOString(),
                    mode,
                    provider: opts?.fromVoice ? 'voice-instant' : 'local-instant',
                    model: `${instant.durationMs ?? 1}ms`,
                };
                if (opts?.fromVoice) {
                    emitAssistantMsg(userMsg);
                    emitAssistantMsg(fastReply);
                }
                else {
                    assistantHistory.push(userMsg, fastReply);
                }
                if (settings.permissions.narrateActions || settings.voiceAutoSpeak) {
                    void engine.call('speak_text', { text: fastReply.text.slice(0, 140) }).catch(() => { });
                }
                return fastReply;
            }
        }
        const cloudChk = security.canCallCloudAi(settings.ai.provider);
        if (!cloudChk.allowed && !settings.permissions.hybridLocalOffload && !opts?.audioDataUrl) {
            throw new Error(cloudChk.reason || 'Cloud AI blocked by Local Processing Only mode.');
        }
        if (!cloudChk.allowed && !opts?.audioDataUrl) {
            const ol = await aiService.listOllamaModels(settings.providers.ollama.baseUrl);
            if (!ol.available || ol.models.length === 0) {
                throw new Error(cloudChk.reason || 'Local processing mode is enabled and no local Ollama model is running.');
            }
        }
        if (!isVoiceSingleShot) {
            const userMsg = {
                id: crypto_1.default.randomUUID(),
                role: 'user',
                text: opts?.fromVoice ? `🎙 ${prompt}` : prompt,
                timestamp: new Date().toISOString(),
                mode,
            };
            if (opts?.fromVoice)
                emitAssistantMsg(userMsg);
            else
                assistantHistory.push(userMsg);
        }
        assistantRunning = true;
        assistantPaused = false;
        if (voiceActive) {
            voiceStatus = 'Working...';
            emitVoiceEvent({ type: 'status', text: voiceStatus, engine: voiceEngineMode });
        }
        broadcastState();
        const maxTurns = mode === 'observe' ? 1 : 8;
        let effectivePrompt = prompt;
        let stepFeedback = '';
        let lastReply = null;
        let didAutoMinimize = false;
        try {
            for (let turn = 1; turn <= maxTurns; turn++) {
                if (!assistantRunning || security.isEmergencyStopped())
                    break;
                while (assistantPaused && assistantRunning && !security.isEmergencyStopped()) {
                    await new Promise((r) => setTimeout(r, 200));
                }
                if (!assistantRunning || security.isEmergencyStopped())
                    break;
                const fg = await refreshActiveWindow();
                const wins = await engine.call('list_windows');
                const sens = security.isWindowSensitive(fg);
                let ocr = null;
                let shotDataUrl;
                let controls = [];
                if (!sens.sensitive && security.isMonitorAllowed(activeMonitorIndex).allowed) {
                    const fastVoiceTurn = turn === 1 && Boolean(opts?.audioDataUrl);
                    const capWidth = fastVoiceTurn ? 1024 : 1280;
                    const capQuality = fastVoiceTurn ? 64 : 72;
                    const ocrPromise = fastVoiceTurn
                        ? Promise.race([
                            engine.call('ocr_screen', { monitorIndex: activeMonitorIndex }).catch(() => null),
                            new Promise((r) => setTimeout(() => r(null), 700)),
                        ])
                        : engine.call('ocr_screen', { monitorIndex: activeMonitorIndex }).catch(() => null);
                    const uiaPromise = engine
                        .call('uia_actionable', { maxItems: fastVoiceTurn ? 18 : 30 })
                        .then((u) => u.controls || [])
                        .catch(() => []);
                    const shotPromise = opts?.includeScreenshot !== false && (settings.ai.supportsVision || fastVoiceTurn)
                        ? safeCapture({ monitorIndex: activeMonitorIndex, maxWidth: capWidth, format: 'jpeg', quality: capQuality })
                            .then((cap) => (cap.redacted ? undefined : cap.dataUrl))
                            .catch(() => undefined)
                        : Promise.resolve(undefined);
                    const [oRes, uRes, sRes] = await Promise.all([ocrPromise, uiaPromise, shotPromise]);
                    ocr = oRes;
                    controls = uRes;
                    shotDataUrl = sRes;
                }
                else {
                    security.audit('block', 'privacy', `Sensitive window redacted before AI request: ${sens.reason}`);
                }
                const mon = monitors[activeMonitorIndex] || monitors[0];
                const redirect = pendingRedirectNote;
                pendingRedirectNote = '';
                const useAudioThisTurn = turn === 1 && Boolean(opts?.audioDataUrl);
                const activeCfg = useAudioThisTurn ? (getVoiceAudioCfg() || settings.ai) : settings.ai;
                const aiContext = {
                    mode,
                    activeWindow: fg,
                    windows: wins,
                    ocr,
                    actionableControls: controls,
                    screenshotDataUrl: shotDataUrl,
                    audioDataUrl: useAudioThisTurn ? opts?.audioDataUrl : undefined,
                    voiceInput: useAudioThisTurn,
                    redirectNote: redirect || undefined,
                    customInstructions: settings.customInstructions || undefined,
                    monitorBounds: mon?.bounds || { x: 0, y: 0, width: 1920, height: 1080 },
                    turnNumber: turn,
                    maxTurns,
                    stepFeedback: stepFeedback || undefined,
                };
                const isSimpleLocalTask = (txt) => {
                    const low = txt.toLowerCase();
                    if (txt.length > 140)
                        return false;
                    if (/\b(figma|illustrator|photoshop|video|webcam|game|chess|2048|tic|explain|why|compare|design|draw|style|review|youtube|google docs)\b/i.test(low)) {
                        return false;
                    }
                    return /\b(window|tile|arrange|switch|focus|scroll|open|close|minimize|maximize|snap|read text|what text|ocr|menu|button|type into)\b/i.test(low);
                };
                let result;
                let usedLocalOffload = false;
                const tryOllamaOffload = async (reasonTag) => {
                    const ol = await aiService.listOllamaModels(settings.providers.ollama.baseUrl);
                    if (!ol.available || ol.models.length === 0)
                        return null;
                    const localModel = (settings.permissions.localFallbackModel && ol.models.includes(settings.permissions.localFallbackModel)
                        ? settings.permissions.localFallbackModel
                        : ol.models.includes(settings.providers.ollama.model)
                            ? settings.providers.ollama.model
                            : ol.models[0]) || 'qwen3:4b';
                    const localCfg = {
                        ...settings.providers.ollama,
                        provider: 'ollama',
                        model: localModel,
                        supportsVision: false,
                    };
                    addLog('info', 'ai', `Offloading turn ${turn} locally to Ollama:${localModel} (${reasonTag})`);
                    return aiService.ask(localCfg, effectivePrompt, assistantHistory, {
                        ...aiContext,
                        screenshotDataUrl: undefined,
                        audioDataUrl: undefined,
                        voiceInput: false,
                    });
                };
                if (!useAudioThisTurn &&
                    settings.ai.provider !== 'ollama' &&
                    (settings.permissions.localProcessingOnly ||
                        (settings.permissions.hybridLocalOffload && turn === 1 && !redirect && isSimpleLocalTask(effectivePrompt)))) {
                    const off = await tryOllamaOffload(settings.permissions.localProcessingOnly ? 'local-processing-only offload' : 'simple UI navigation offload');
                    if (off) {
                        result = off;
                        usedLocalOffload = true;
                    }
                    else if (settings.permissions.localProcessingOnly) {
                        throw new Error('Local processing mode blocked cloud call and Ollama could not be reached.');
                    }
                }
                if (!result) {
                    if (!security.canCallCloudAi(activeCfg.provider).allowed) {
                        throw new Error('Local processing mode is enabled. Cloud request blocked.');
                    }
                    try {
                        result = await aiService.ask(activeCfg, effectivePrompt || 'Listen to the attached audio clip and act on the user command.', assistantHistory, aiContext);
                    }
                    catch (cloudErr) {
                        if (!useAudioThisTurn && settings.permissions.hybridLocalOffload && settings.ai.provider !== 'ollama') {
                            const fallbackLocal = await tryOllamaOffload('cloud fallback');
                            if (fallbackLocal) {
                                result = fallbackLocal;
                                usedLocalOffload = true;
                            }
                            else {
                                throw cloudErr;
                            }
                        }
                        else {
                            throw cloudErr;
                        }
                    }
                }
                // Handle silence/fan-noise ignored clip on voice single-shot
                if (useAudioThisTurn && (result.ignored || (!result.heard && !result.message.text.trim()))) {
                    emitVoiceEvent({ type: 'ignored', engine: voiceEngineMode });
                    return {
                        id: crypto_1.default.randomUUID(),
                        role: 'assistant',
                        text: '',
                        timestamp: new Date().toISOString(),
                        mode,
                        isFinal: true,
                    };
                }
                // Record what Gemini actually heard from the user's live microphone!
                if (useAudioThisTurn && result.heard) {
                    voiceLastHeard = result.heard;
                    effectivePrompt = result.heard;
                    emitVoiceEvent({ type: 'heard', text: result.heard, engine: voiceEngineMode });
                    emitAssistantMsg({
                        id: crypto_1.default.randomUUID(),
                        role: 'user',
                        text: `🎙 ${result.heard}`,
                        timestamp: new Date().toISOString(),
                        mode,
                    });
                    // Quick voice control phrases caught immediately on turn 1 (never auto-mute unless asked!)
                    const hLow = result.heard.toLowerCase().trim().replace(/[.!]+$/, '');
                    if (hLow === 'mute' || hLow === 'mute mic' || hLow === 'mute microphone' || hLow === 'go to sleep') {
                        void setVoiceActiveInternal(false);
                        break;
                    }
                    if (hLow === 'stop' || hLow === 'cancel' || hLow === 'abort') {
                        cancelActiveTaskKeepListening('voice_stop');
                        break;
                    }
                    if (hLow === 'emergency stop') {
                        triggerEmergencyStop('voice_emergency_stop');
                        break;
                    }
                }
                // Only persist fallback model permanently if primary model was deprecated (404)
                if (!usedLocalOffload && result.fallbackModelUsed && result.permanentFallback && activeCfg.provider === 'gemini' && settings.ai.provider === 'gemini') {
                    settings.ai.model = result.fallbackModelUsed;
                    settings.providers.gemini.model = result.fallbackModelUsed;
                    store.saveSettings(settings);
                    addLog('info', 'ai', `Gemini auto-switched to active model: ${result.fallbackModelUsed}`);
                    broadcastState();
                }
                const reply = result.message;
                if (usedLocalOffload)
                    reply.provider = 'ollama-offload';
                if (shotDataUrl && !usedLocalOffload)
                    reply.screenshotPreview = shotDataUrl;
                if (reply.annotations && reply.annotations.length > 0) {
                    pushOverlayAnnotations(reply.annotations, true, {
                        pinToWindow: mode === 'observe' || reply.annotations.some((a) => a.pinned),
                    });
                }
                showNarrator(mode === 'observe' ? 'Screen Dive · Explaining' : 'Screen Dive · Operating', reply.text, turn);
                if ((opts?.fromVoice || settings.permissions.narrateActions || settings.voiceAutoSpeak) && reply.text) {
                    void engine.call('speak_text', { text: reply.text.slice(0, 180) }).catch(() => { });
                }
                let pausedForApproval = false;
                const turnNotes = [];
                const hasExecutableActions = mode !== 'observe' &&
                    Array.isArray(reply.actions) &&
                    reply.actions.some((a) => a.type !== 'done' && a.type !== 'annotate' && a.type !== 'ocr' && a.type !== 'wait');
                if (reply.actions && reply.actions.length > 0 && mode !== 'observe') {
                    if (hasExecutableActions && mainWin && !mainWin.isDestroyed() && mainWin.isVisible()) {
                        didAutoMinimize = true;
                        mainWin.hide();
                        if (!overlayVisible && settings.permissions.showOverlayDuringSession)
                            setOverlayVisible(true);
                        if (settings.permissions.showHudPill && !hudVisible)
                            setHudVisible(true);
                        await new Promise((r) => setTimeout(r, 200));
                    }
                    if (hasExecutableActions) {
                        await engine.call('set_automation_active', { active: true }).catch(() => { });
                    }
                    try {
                        for (const a of reply.actions) {
                            if (!assistantRunning || security.isEmergencyStopped())
                                break;
                            while (assistantPaused && assistantRunning) {
                                await new Promise((r) => setTimeout(r, 200));
                            }
                            if (a.type === 'done') {
                                a.status = 'executed';
                                continue;
                            }
                            const risk = security.isActionRisky(a.type, a.label, a.params);
                            if (risk.risky) {
                                pausedForApproval = true;
                                a.status = 'pending';
                                showNarrator('Confirmation Required', `Paused before "${a.label}": ${risk.reason}`, turn);
                                turnNotes.push(`Awaiting user approval for "${a.label}": ${risk.reason}`);
                                break;
                            }
                            const r = await executeProposedAction(a);
                            a.status = r.ok ? 'executed' : 'failed';
                            a.error = r.error;
                            turnNotes.push(`${a.type}(${a.label}) -> ${r.ok ? 'ok' : r.error}`);
                            if (!r.ok)
                                break;
                        }
                    }
                    finally {
                        await engine.call('set_automation_active', { active: false }).catch(() => { });
                    }
                }
                stepFeedback = turnNotes.join('\n');
                assistantHistory.push(reply);
                lastReply = reply;
                recordEvent('ai_response', `Turn ${turn} via ${activeCfg.provider}:${reply.model}`, 'assistant');
                const shouldStop = result.done || pausedForApproval || turn >= maxTurns || !assistantRunning || security.isEmergencyStopped();
                if (shouldStop && !pendingRedirectNote) {
                    reply.isFinal = true;
                    if (opts?.fromVoice && mainWin && !mainWin.isDestroyed()) {
                        mainWin.webContents.send('evt:assistant', reply);
                    }
                    break;
                }
                reply.isFinal = false;
                if (mainWin && !mainWin.isDestroyed())
                    mainWin.webContents.send('evt:assistant', reply);
                await new Promise((r) => setTimeout(r, 650));
            }
            if (!lastReply) {
                return {
                    id: crypto_1.default.randomUUID(),
                    role: 'assistant',
                    text: 'Stopped.',
                    timestamp: new Date().toISOString(),
                    mode,
                    isFinal: true,
                };
            }
            return lastReply;
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            addLog('error', 'ai', msg);
            if (opts?.fromVoice)
                emitVoiceEvent({ type: 'error', text: msg, engine: voiceEngineMode });
            throw err;
        }
        finally {
            assistantRunning = false;
            assistantPaused = false;
            void engine.call('set_automation_active', { active: false }).catch(() => { });
            if (voiceActive) {
                voiceStatus = voiceEngineMode === 'offline-sapi' ? 'Listening offline...' : 'Listening continuously...';
                emitVoiceEvent({ type: 'status', text: voiceStatus, engine: voiceEngineMode });
            }
            // Keep Control Center out of the way during continuous live voice sessions unless user paused for approval
            if (didAutoMinimize && !voiceActive && mainWin && !mainWin.isDestroyed()) {
                mainWin.show();
                mainWin.focus();
            }
            broadcastState();
            // Drain queued continuous voice utterances seamlessly with zero button clicks!
            if (voiceActive && !security.isEmergencyStopped() && voiceQueue.length > 0) {
                const next = voiceQueue.shift();
                if (next.wav) {
                    void handleVoiceUtterance(next.wav, next.durationMs);
                }
                else if (next.text) {
                    void runAiTaskLoop(next.text, { includeScreenshot: true, fromVoice: true }).catch(() => { });
                }
            }
        }
    };
    const handleVoiceUtterance = async (wavBuffer, durationMs) => {
        if (!voiceActive)
            return;
        if (durationMs < 250 || wavBuffer.length < 4000)
            return;
        addLog('info', 'voice', `Captured continuous voice utterance (${durationMs} ms, ${Math.round(wavBuffer.length / 1024)} KB)`);
        // Instant barge-in: stop TTS immediately when user starts talking
        void engine.call('speak_stop').catch(() => { });
        const audioDataUrl = `data:audio/wav;base64,${wavBuffer.toString('base64')}`;
        // If Emergency Stop is active, keep listening so user can say "reset" or "unlock" hands-free!
        if (security.isEmergencyStopped()) {
            try {
                const audioCfg = getVoiceAudioCfg();
                let heard = '';
                if (audioCfg?.provider === 'gemini')
                    heard = await aiService.transcribeAudioWithGemini(audioCfg, audioDataUrl);
                else if (audioCfg?.provider === 'openai')
                    heard = await aiService.transcribeAudioWithOpenAi(audioCfg, wavBuffer);
                if (heard) {
                    voiceLastHeard = heard;
                    emitVoiceEvent({ type: 'heard', text: heard, engine: voiceEngineMode });
                    const low = heard.toLowerCase().trim().replace(/[.!]+$/, '');
                    if (low === 'mute' || low === 'mute mic' || low === 'mute microphone') {
                        await setVoiceActiveInternal(false);
                    }
                    else if (/\b(reset|resume|unlock|continue|start again)\b/i.test(low)) {
                        await resetEmergencyStop();
                        voiceStatus = 'Listening continuously...';
                        showNarrator('Emergency Stop Cleared', 'Ready and still listening.');
                        broadcastState();
                    }
                }
            }
            catch {
                // ignore transient transcription error while stopped
            }
            return;
        }
        // If AI is currently busy working, transcribe fast and inject live redirection/stop/pause!
        if (assistantRunning) {
            if (voiceTranscribing) {
                voiceQueue.push({ wav: wavBuffer, durationMs });
                return;
            }
            voiceTranscribing = true;
            voiceStatus = 'Hearing live instruction...';
            emitVoiceEvent({ type: 'status', text: voiceStatus, engine: voiceEngineMode });
            broadcastState();
            try {
                const audioCfg = getVoiceAudioCfg();
                let heard = '';
                if (audioCfg?.provider === 'gemini') {
                    heard = await aiService.transcribeAudioWithGemini(audioCfg, audioDataUrl);
                }
                else if (audioCfg?.provider === 'openai') {
                    heard = await aiService.transcribeAudioWithOpenAi(audioCfg, wavBuffer);
                }
                if (heard) {
                    voiceLastHeard = heard;
                    emitVoiceEvent({ type: 'heard', text: heard, engine: voiceEngineMode });
                    const low = heard.toLowerCase().trim().replace(/[.!]+$/, '');
                    if (low === 'mute' || low === 'mute mic' || low === 'mute microphone' || low === 'go to sleep') {
                        await setVoiceActiveInternal(false);
                        return;
                    }
                    if (low === 'stop' || low === 'cancel' || low === 'abort') {
                        cancelActiveTaskKeepListening('voice_stop');
                        return;
                    }
                    if (low === 'emergency stop') {
                        triggerEmergencyStop('voice_emergency_stop');
                        return;
                    }
                    if (low === 'pause' || low === 'wait' || low === 'hold on') {
                        assistantPaused = true;
                        voiceStatus = 'Paused (say "resume" or keep talking)';
                        broadcastState();
                        return;
                    }
                    pendingRedirectNote = pendingRedirectNote ? `${pendingRedirectNote}; ${heard}` : heard;
                    assistantPaused = false;
                    emitAssistantMsg({
                        id: crypto_1.default.randomUUID(),
                        role: 'redirect',
                        text: `🎙 ${heard}`,
                        timestamp: new Date().toISOString(),
                        mode,
                    });
                    showNarrator('Live Voice Redirect', heard);
                }
            }
            catch (err) {
                addLog('warn', 'voice', `Live redirect audio error: ${err instanceof Error ? err.message : String(err)}`);
            }
            finally {
                voiceTranscribing = false;
                if (voiceActive) {
                    voiceStatus = assistantRunning ? 'Working...' : 'Listening continuously...';
                    broadcastState();
                }
            }
            return;
        }
        // Idle: execute immediately from single-shot native Audio + Vision (or OpenAI Whisper -> task loop)!
        const audioCfg = getVoiceAudioCfg();
        try {
            if (audioCfg?.provider === 'openai') {
                voiceStatus = 'Transcribing...';
                emitVoiceEvent({ type: 'status', text: voiceStatus, engine: voiceEngineMode });
                const transcript = await aiService.transcribeAudioWithOpenAi(audioCfg, wavBuffer);
                if (!transcript) {
                    emitVoiceEvent({ type: 'ignored', engine: voiceEngineMode });
                    voiceStatus = 'Listening continuously...';
                    broadcastState();
                    return;
                }
                voiceLastHeard = transcript;
                emitVoiceEvent({ type: 'heard', text: transcript, engine: voiceEngineMode });
                await runAiTaskLoop(transcript, { includeScreenshot: true, fromVoice: true });
            }
            else {
                voiceStatus = 'Understanding voice + screen...';
                emitVoiceEvent({ type: 'status', text: voiceStatus, engine: voiceEngineMode });
                broadcastState();
                await runAiTaskLoop('', { includeScreenshot: true, audioDataUrl, fromVoice: true });
            }
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            emitVoiceEvent({ type: 'error', text: msg, engine: voiceEngineMode });
            voiceStatus = 'Listening continuously...';
            broadcastState();
        }
    };
    runVoiceTextTask = async (text) => {
        voiceLastHeard = text;
        emitVoiceEvent({ type: 'heard', text, engine: voiceEngineMode });
        const low = text.toLowerCase().trim().replace(/[.!]+$/, '');
        if (low === 'mute' || low === 'mute mic' || low === 'mute microphone' || low === 'go to sleep') {
            await setVoiceActiveInternal(false);
            return;
        }
        if (security.isEmergencyStopped()) {
            if (/\b(reset|resume|unlock|continue|start again)\b/i.test(low)) {
                await resetEmergencyStop();
                voiceStatus = 'Listening offline...';
                showNarrator('Emergency Stop Cleared', 'Ready and still listening.');
                broadcastState();
            }
            return;
        }
        if (assistantRunning) {
            if (low === 'stop' || low === 'cancel' || low === 'abort') {
                cancelActiveTaskKeepListening('voice_stop');
                return;
            }
            pendingRedirectNote = pendingRedirectNote ? `${pendingRedirectNote}; ${text}` : text;
            assistantPaused = false;
            emitAssistantMsg({
                id: crypto_1.default.randomUUID(),
                role: 'redirect',
                text: `🎙 ${text}`,
                timestamp: new Date().toISOString(),
                mode,
            });
            return;
        }
        try {
            await runAiTaskLoop(text, { includeScreenshot: true, fromVoice: true });
        }
        catch (err) {
            emitVoiceEvent({ type: 'error', text: err instanceof Error ? err.message : String(err), engine: voiceEngineMode });
        }
    };
    electron_1.ipcMain.handle('voice:setActive', (_e, active) => setVoiceActiveInternal(Boolean(active)));
    electron_1.ipcMain.handle('voice:unmuteWindowsMic', async () => {
        const r = await engine.call('mic_unmute');
        if (r.ok && !r.muted) {
            voiceOsMuted = false;
            voiceStatus = voiceActive ? (voiceEngineMode === 'offline-sapi' ? 'Listening offline...' : 'Listening continuously...') : 'Muted';
            emitVoiceEvent({ type: 'status', text: voiceStatus, engine: voiceEngineMode });
            broadcastState();
        }
        return r;
    });
    electron_1.ipcMain.handle('voice:utterance', (_e, { buffer, durationMs }) => {
        const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
        void handleVoiceUtterance(buf, Number(durationMs || 0));
    });
    electron_1.ipcMain.on('voice:pcmChunk', (_e, buf) => {
        if (liveStream.getStatus().connected) {
            const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
            liveStream.sendAudioPcm(b);
        }
    });
    electron_1.ipcMain.on('voice:level', (_e, info) => {
        const prevSpeaking = voiceSpeaking;
        const prevMuted = voiceOsMuted;
        if (typeof info?.osMuted === 'boolean') {
            voiceOsMuted = info.osMuted;
            if (voiceOsMuted && !prevMuted) {
                voiceStatus = 'Windows microphone is muted!';
                emitVoiceEvent({
                    type: 'error',
                    text: 'Your Windows microphone is muted. Click "Unmute Windows Mic" or press your laptop mic mute key.',
                    engine: voiceEngineMode,
                });
                broadcastState();
            }
            else if (!voiceOsMuted && prevMuted && voiceActive) {
                voiceStatus = 'Listening continuously...';
                emitVoiceEvent({ type: 'status', text: voiceStatus, engine: voiceEngineMode });
                broadcastState();
            }
        }
        voiceSpeaking = Boolean(info?.speaking);
        voiceLevel = Math.max(0, Math.min(1, Number(info?.level || 0)));
        if (voiceSpeaking && !prevSpeaking) {
            // Barge-in right as speech starts!
            void engine.call('speak_stop').catch(() => { });
            voiceStatus = 'Hearing you...';
            broadcastOverlay();
        }
        else if (!voiceSpeaking && prevSpeaking && voiceActive && !assistantRunning) {
            voiceStatus = 'Listening continuously...';
            broadcastOverlay();
        }
        emitVoiceEvent({ type: 'level', speaking: voiceSpeaking, level: voiceLevel, engine: voiceEngineMode });
        if (voiceSpeaking || prevSpeaking !== voiceSpeaking) {
            broadcastOverlay();
        }
    });
    electron_1.ipcMain.handle('ai:send', async (_e, { prompt, opts }) => {
        return runAiTaskLoop(prompt, opts);
    });
    electron_1.ipcMain.handle('ai:executeAction', (_e, action) => executeProposedAction(action));
    // Workflows
    electron_1.ipcMain.handle('workflow:list', () => store.listWorkflows());
    electron_1.ipcMain.handle('workflow:saveFromRecent', (_e, name) => saveRecentAsRoutine(name));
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
        executeSemantic: async (stepType, params, label) => {
            const res = await executeProposedAction({
                id: crypto_1.default.randomUUID(),
                type: stepType,
                label,
                params,
                status: 'pending',
            });
            if (!res.ok)
                throw new Error(res.error || `Step ${stepType} failed`);
        },
    }, dryRun);
    wf.lastRunAt = new Date().toISOString();
    wf.lastRunStatus = result.status;
    store.saveWorkflows(list);
    return result;
}
electron_1.app.whenReady().then(async () => {
    // Auto-grant microphone capture strictly for Screen Dive's local desktop UI
    try {
        electron_1.session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => {
            const url = wc?.getURL?.() || '';
            const isLocal = url.startsWith('file://') || url.startsWith('http://localhost:5179');
            if (isLocal && (permission === 'media' || permission === 'audioCapture')) {
                callback(true);
                return;
            }
            callback(false);
        });
        electron_1.session.defaultSession.setPermissionCheckHandler((wc, permission) => {
            const url = wc?.getURL?.() || '';
            const isLocal = url.startsWith('file://') || url.startsWith('http://localhost:5179');
            return isLocal && (permission === 'media' || permission === 'audioCapture');
        });
    }
    catch {
        // ignore
    }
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
    instantEngine = new instantCommands_1.InstantCommandEngine();
    liveStream = new liveStreamService_1.LiveStreamService();
    engine = new engineClient_1.EngineClient(APP_ROOT);
    engine.on('emergency_stop', (src) => {
        liveStream.stop();
        if (src === 'double_esc' && assistantRunning && voiceActive) {
            cancelActiveTaskKeepListening('double_esc');
        }
        else {
            triggerEmergencyStop(src);
        }
    });
    engine.on('user_takeover', () => {
        if (assistantRunning && !assistantPaused) {
            assistantPaused = true;
            addLog('info', 'security', 'User physical input detected — AI paused automatically');
            broadcastState();
        }
        if (workflowEngine.isRunning()) {
            workflowEngine.abort();
            addLog('info', 'security', 'User physical input detected — workflow yielded control');
        }
    });
    engine.on('speech', async (sp) => {
        if (sp.type === 'recognized' && sp.text) {
            // Barge-in: stop TTS when user speaks
            void engine.call('speak_stop').catch(() => { });
            const instant = await runInstant(sp.text);
            const payload = { ...sp, handledInstant: instant.matched };
            if (mainWin && !mainWin.isDestroyed())
                mainWin.webContents.send('evt:speech', payload);
            if (hudWin && !hudWin.isDestroyed())
                hudWin.webContents.send('evt:speech', payload);
            if (instant.matched && mainWin && !mainWin.isDestroyed()) {
                mainWin.webContents.send('evt:assistant', {
                    id: crypto_1.default.randomUUID(),
                    role: 'assistant',
                    text: `${instant.error || instant.reply} (Voice · ${instant.durationMs ?? 1}ms)`,
                    timestamp: new Date().toISOString(),
                    mode,
                    provider: 'voice-instant',
                    model: `${instant.durationMs ?? 1}ms`,
                });
            }
            else if (!instant.matched && voiceActive && voiceEngineMode === 'offline-sapi') {
                // Offline continuous voice executes directly in main process even if Control Center is hidden!
                void runVoiceTextTask(sp.text);
            }
            return;
        }
        if (mainWin && !mainWin.isDestroyed())
            mainWin.webContents.send('evt:speech', sp);
        if (hudWin && !hudWin.isDestroyed())
            hudWin.webContents.send('evt:speech', sp);
    });
    engine.on('stderr', (txt) => addLog('warn', 'engine', txt.trim()));
    try {
        await engine.start();
        await engine.call('set_self_pid', { pid: process.pid });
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
    // Prune expired overlay annotations and reconcile pinned spatial anchors
    annotationPruneTimer = setInterval(() => {
        void reconcileOverlayAnchors();
    }, 450);
    security.audit('info', 'spark', 'SPARK 2.0 agent bridge initialized in LOCKED/PROHIBITED state (user-only independent mode)');
    if (process.env.SCREENDIVE_SMOKE_TEST === '1') {
        mainWin?.webContents.on('console-message', (_ev, level, message) => {
            if (level >= 2)
                console.error('RENDERER_LOG', level, message);
        });
        mainWin?.webContents.on('did-finish-load', () => {
            setTimeout(async () => {
                try {
                    if (process.env.SCREENDIVE_SMOKE_SHOT && mainWin) {
                        const img = await mainWin.webContents.capturePage();
                        fs_1.default.mkdirSync(path_1.default.dirname(process.env.SCREENDIVE_SMOKE_SHOT), { recursive: true });
                        fs_1.default.writeFileSync(process.env.SCREENDIVE_SMOKE_SHOT, img.toPNG());
                    }
                    console.log('SCREENDIVE_SMOKE_OK', JSON.stringify({
                        monitors: monitors.length,
                        engine: engine.getStatus(),
                        activeWindow: activeWindow?.processName || null,
                        plugins: pluginManager.listPlugins().length,
                        workflows: store.listWorkflows().length,
                    }));
                }
                catch (e) {
                    console.error('SMOKE_ERR', e);
                }
                isQuitting = true;
                electron_1.app.quit();
            }, 2800);
        });
    }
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
