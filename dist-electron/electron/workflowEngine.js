"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.WorkflowEngine = void 0;
const crypto_1 = __importDefault(require("crypto"));
function interpolate(val, vars) {
    const s = String(val ?? '');
    return s.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, k) => (k in vars ? vars[k] : ''));
}
function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
}
class WorkflowEngine {
    aborted = false;
    running = false;
    timers = new Map();
    abort() {
        this.aborted = true;
    }
    isRunning() {
        return this.running;
    }
    syncSchedules(workflows, onTrigger) {
        // Clear existing timers
        for (const [, t] of this.timers)
            clearInterval(t);
        this.timers.clear();
        for (const wf of workflows) {
            if (wf.scheduleEnabled && wf.scheduleIntervalSec && wf.scheduleIntervalSec >= 10) {
                const t = setInterval(() => {
                    if (!this.running)
                        onTrigger(wf.id);
                }, wf.scheduleIntervalSec * 1000);
                this.timers.set(wf.id, t);
            }
        }
    }
    stopSchedules() {
        for (const [, t] of this.timers)
            clearInterval(t);
        this.timers.clear();
    }
    async run(wf, host, dryRun = false) {
        this.aborted = false;
        this.running = true;
        const logs = [];
        const vars = { ...(wf.variables || {}) };
        const pushLog = (step, status, detail) => {
            const entry = {
                workflowId: wf.id,
                stepId: step.id,
                stepLabel: step.label,
                status,
                detail,
                timestamp: new Date().toISOString(),
            };
            logs.push(entry);
            host.emitLog(entry);
        };
        let skipNext = false;
        try {
            for (let i = 0; i < wf.steps.length; i++) {
                const step = wf.steps[i];
                if (this.aborted || host.security.isEmergencyStopped()) {
                    pushLog(step, 'aborted', 'Workflow aborted by user or Emergency Stop.');
                    return { status: 'aborted', logs };
                }
                if (step.disabled) {
                    pushLog(step, 'skipped', 'Step disabled.');
                    continue;
                }
                if (skipNext) {
                    skipNext = false;
                    pushLog(step, 'skipped', 'Condition evaluated false; skipped step.');
                    continue;
                }
                if (dryRun) {
                    pushLog(step, 'dry_run', `[Dry Run] Would execute ${step.type}: ${JSON.stringify(step.params)}`);
                    await sleep(140);
                    continue;
                }
                const attempts = step.onError === 'retry' ? Math.max(1, step.retries + 1) : 1;
                let success = false;
                let lastErr = '';
                for (let a = 0; a < attempts; a++) {
                    if (this.aborted || host.security.isEmergencyStopped())
                        break;
                    try {
                        pushLog(step, 'running', a > 0 ? `Retry attempt ${a + 1}/${attempts}...` : `Executing ${step.type}`);
                        const condResult = await this.execStep(step, vars, host);
                        if (condResult === false) {
                            skipNext = true;
                            pushLog(step, 'ok', 'Condition false — next step will be skipped.');
                        }
                        else {
                            pushLog(step, 'ok', 'Completed.');
                        }
                        host.recordEvent(step.type, step.label, 'workflow');
                        success = true;
                        break;
                    }
                    catch (err) {
                        lastErr = err instanceof Error ? err.message : String(err);
                        await sleep(250);
                    }
                }
                if (!success) {
                    if (this.aborted || host.security.isEmergencyStopped()) {
                        pushLog(step, 'aborted', 'Stopped during execution.');
                        return { status: 'aborted', logs };
                    }
                    if (step.onError === 'skip') {
                        pushLog(step, 'skipped', `Error skipped: ${lastErr}`);
                        continue;
                    }
                    pushLog(step, 'error', lastErr);
                    return { status: 'failed', logs };
                }
            }
            return { status: dryRun ? 'dry_run' : 'success', logs };
        }
        finally {
            this.running = false;
        }
    }
    async execStep(step, vars, host) {
        const p = step.params || {};
        const mode = host.getMode();
        const monIdx = host.getMonitorIndex();
        const requireControl = async () => {
            const win = await host.engine.call('get_active_window');
            const chk = host.security.canControlInput(mode, win, `workflow:${step.type}`);
            if (!chk.allowed)
                throw new Error(chk.reason || 'Input blocked by security policy');
        };
        switch (step.type) {
            case 'wait': {
                const ms = Math.max(50, Math.min(30000, Number(interpolate(p.ms ?? 500, vars)) || 500));
                await sleep(ms);
                return;
            }
            case 'click':
            case 'double_click':
            case 'right_click': {
                await requireControl();
                const x = Number(interpolate(p.x ?? 0, vars));
                const y = Number(interpolate(p.y ?? 0, vars));
                const button = step.type === 'right_click' ? 'right' : 'left';
                const dbl = step.type === 'double_click';
                host.pushAnnotations([{ id: crypto_1.default.randomUUID(), kind: 'ripple', x, y, color: '#60f2b0', expiresAt: Date.now() + 1200 }]);
                await host.engine.call('mouse_click', { x, y, button, doubleClick: dbl, smooth: true });
                return;
            }
            case 'move': {
                await requireControl();
                await host.engine.call('mouse_move', {
                    x: Number(interpolate(p.x ?? 0, vars)),
                    y: Number(interpolate(p.y ?? 0, vars)),
                    smooth: true,
                });
                return;
            }
            case 'drag': {
                await requireControl();
                await host.engine.call('mouse_drag', {
                    fromX: Number(interpolate(p.fromX ?? 0, vars)),
                    fromY: Number(interpolate(p.fromY ?? 0, vars)),
                    toX: Number(interpolate(p.toX ?? 0, vars)),
                    toY: Number(interpolate(p.toY ?? 0, vars)),
                });
                return;
            }
            case 'scroll': {
                await requireControl();
                await host.engine.call('mouse_scroll', {
                    x: Number(interpolate(p.x ?? 600, vars)),
                    y: Number(interpolate(p.y ?? 400, vars)),
                    deltaX: Number(p.deltaX ?? 0),
                    deltaY: Number(p.deltaY ?? -3),
                });
                return;
            }
            case 'type': {
                await requireControl();
                await host.engine.call('key_type', { text: interpolate(p.text ?? '', vars) });
                return;
            }
            case 'hotkey': {
                await requireControl();
                const raw = interpolate(p.keys ?? '', vars);
                const keys = Array.isArray(p.keys) ? p.keys.map(String) : raw.split('+').map((k) => k.trim()).filter(Boolean);
                await host.engine.call('key_hotkey', { keys });
                return;
            }
            case 'focus_window': {
                const match = interpolate(p.title ?? '', vars).toLowerCase();
                const wins = await host.engine.call('list_windows');
                const hit = wins.find((w) => w.title.toLowerCase().includes(match) || w.processName.toLowerCase().includes(match));
                if (!hit)
                    throw new Error(`Window matching "${match}" not found`);
                await host.engine.call('window_action', { hwnd: hit.hwnd, action: 'focus' });
                return;
            }
            case 'arrange_windows': {
                await host.engine.call('arrange_windows', {
                    layout: interpolate(p.layout ?? 'focus_sidebar', vars),
                    monitorIndex: monIdx,
                });
                return;
            }
            case 'launch_app': {
                await host.engine.call('launch_app', { path: interpolate(p.path ?? '', vars) });
                return;
            }
            case 'screenshot': {
                await host.captureAndSave(interpolate(p.label ?? 'Workflow Capture', vars));
                return;
            }
            case 'ocr_extract': {
                const ocr = await host.engine.call('ocr_screen', { monitorIndex: monIdx });
                const varName = String(p.saveToVar || 'lastOcr');
                vars[varName] = ocr.fullText || '';
                return;
            }
            case 'wait_for_text': {
                const needle = interpolate(p.text ?? '', vars).toLowerCase();
                const timeoutMs = Math.max(1000, Number(p.timeoutMs ?? 8000));
                const started = Date.now();
                while (Date.now() - started < timeoutMs) {
                    if (this.aborted || host.security.isEmergencyStopped())
                        throw new Error('Aborted');
                    const ocr = await host.engine.call('ocr_screen', { monitorIndex: monIdx });
                    if ((ocr.fullText || '').toLowerCase().includes(needle))
                        return;
                    await sleep(600);
                }
                throw new Error(`Timed out waiting for text "${needle}"`);
            }
            case 'wait_for_window': {
                const needle = interpolate(p.title ?? '', vars).toLowerCase();
                const timeoutMs = Math.max(1000, Number(p.timeoutMs ?? 8000));
                const started = Date.now();
                while (Date.now() - started < timeoutMs) {
                    if (this.aborted || host.security.isEmergencyStopped())
                        throw new Error('Aborted');
                    const wins = await host.engine.call('list_windows');
                    if (wins.some((w) => w.title.toLowerCase().includes(needle) || w.processName.toLowerCase().includes(needle))) {
                        return;
                    }
                    await sleep(450);
                }
                throw new Error(`Timed out waiting for window "${needle}"`);
            }
            case 'if_text_visible': {
                const needle = interpolate(p.text ?? '', vars).toLowerCase();
                const ocr = await host.engine.call('ocr_screen', { monitorIndex: monIdx });
                return (ocr.fullText || '').toLowerCase().includes(needle);
            }
            case 'if_window_active': {
                const needle = interpolate(p.title ?? '', vars).toLowerCase();
                const win = await host.engine.call('get_active_window');
                if (!win)
                    return false;
                return (win.title || '').toLowerCase().includes(needle) || (win.processName || '').toLowerCase().includes(needle);
            }
            case 'annotate': {
                host.pushAnnotations([
                    {
                        id: crypto_1.default.randomUUID(),
                        kind: p.kind || 'label',
                        x: Number(p.x ?? 180),
                        y: Number(p.y ?? 120),
                        width: p.width !== undefined ? Number(p.width) : undefined,
                        height: p.height !== undefined ? Number(p.height) : undefined,
                        rows: p.rows !== undefined ? Number(p.rows) : undefined,
                        cols: p.cols !== undefined ? Number(p.cols) : undefined,
                        label: interpolate(p.label ?? 'Screen Dive', vars),
                        text: p.text !== undefined ? interpolate(p.text, vars) : undefined,
                        pinned: Boolean(p.pinned),
                        color: String(p.color || '#2ce6f5'),
                        expiresAt: Date.now() + (Boolean(p.pinned) ? 180000 : 10000),
                    },
                ]);
                return;
            }
            case 'click_element':
            case 'open_menu':
            case 'type_into':
            case 'press_enter':
            case 'open_or_focus_app':
            case 'snap_window':
            case 'cycle_apps':
            case 'open_url': {
                if (!host.executeSemantic)
                    throw new Error(`Semantic runner unavailable for ${step.type}`);
                const resolvedParams = { ...p };
                for (const [k, v] of Object.entries(resolvedParams)) {
                    if (typeof v === 'string')
                        resolvedParams[k] = interpolate(v, vars);
                }
                await host.executeSemantic(step.type, resolvedParams, interpolate(step.label, vars));
                return;
            }
            case 'set_variable': {
                const k = String(p.key || '').trim();
                if (k)
                    vars[k] = interpolate(p.value ?? '', vars);
                return;
            }
            case 'notify': {
                host.pushAnnotations([
                    {
                        id: crypto_1.default.randomUUID(),
                        kind: 'label',
                        x: 120,
                        y: 80,
                        label: interpolate(p.message ?? 'Done', vars),
                        color: '#60f2b0',
                        expiresAt: Date.now() + 5000,
                    },
                ]);
                return;
            }
            case 'loop_repeat': {
                const ms = Number(p.delayMs ?? 200);
                await sleep(ms);
                return;
            }
            default:
                throw new Error(`Unsupported step type: ${step.type}`);
        }
    }
}
exports.WorkflowEngine = WorkflowEngine;
