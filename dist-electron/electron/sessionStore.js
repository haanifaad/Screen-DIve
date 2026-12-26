"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SessionStore = void 0;
exports.createDefaultSettings = createDefaultSettings;
exports.createSeedWorkflows = createSeedWorkflows;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const crypto_1 = __importDefault(require("crypto"));
const securityManager_1 = require("./securityManager");
function createDefaultSettings() {
    return {
        ai: {
            provider: 'ollama',
            model: 'qwen3:4b',
            baseUrl: 'http://localhost:11434',
            apiKey: '',
            supportsVision: false,
            temperature: 0.25,
        },
        providers: {
            ollama: { model: 'qwen3:4b', baseUrl: 'http://localhost:11434', apiKey: '', supportsVision: false, temperature: 0.25 },
            openai: { model: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1', apiKey: '', supportsVision: true, temperature: 0.25 },
            anthropic: { model: 'claude-3-7-sonnet-latest', baseUrl: 'https://api.anthropic.com/v1', apiKey: '', supportsVision: true, temperature: 0.25 },
            gemini: { model: 'gemini-3.5-flash-lite', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', apiKey: '', supportsVision: true, temperature: 0.2 },
            openrouter: { model: 'openai/gpt-4o-mini', baseUrl: 'https://openrouter.ai/api/v1', apiKey: '', supportsVision: true, temperature: 0.25 },
            deepseek: { model: 'deepseek-chat', baseUrl: 'https://api.deepseek.com/v1', apiKey: '', supportsVision: false, temperature: 0.25 },
            custom: { model: 'local-model', baseUrl: 'http://localhost:1234/v1', apiKey: '', supportsVision: false, temperature: 0.25 },
        },
        permissions: { ...securityManager_1.DEFAULT_PERMISSIONS },
        customInstructions: '',
        accentColor: '#2ce6f5',
        overlayBgColor: '#060f1d',
        overlayTextColor: '#eaf4ff',
        voiceAutoSpeak: false,
        defaultMonitorIndex: 0,
    };
}
function createSeedWorkflows() {
    const now = new Date().toISOString();
    return [
        {
            id: 'tpl-morning-workspace',
            name: 'Morning Workspace Arrange',
            description: 'Arranges open desktop windows into a clean Focus + Sidebar layout and highlights the active desktop.',
            category: 'Productivity',
            variables: { layout: 'focus_sidebar' },
            steps: [
                { id: 's1', type: 'arrange_windows', label: 'Arrange windows (Focus + Sidebar)', params: { layout: '{{layout}}' }, onError: 'abort', retries: 0 },
                { id: 's2', type: 'wait', label: 'Pause briefly', params: { ms: 400 }, onError: 'skip', retries: 0 },
                { id: 's3', type: 'screenshot', label: 'Capture workspace overview', params: { label: 'Workspace Ready' }, onError: 'skip', retries: 0 },
                { id: 's4', type: 'notify', label: 'Show completion overlay', params: { message: 'Workspace organized' }, onError: 'skip', retries: 0 },
            ],
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'tpl-ocr-scan',
            name: 'Quick Screen Text Audit',
            description: 'Captures a snapshot, runs offline Windows OCR, and logs visible text for inspection.',
            category: 'Intelligence',
            variables: {},
            steps: [
                { id: 's1', type: 'screenshot', label: 'Capture active monitor', params: { label: 'OCR Audit Frame' }, onError: 'abort', retries: 0 },
                { id: 's2', type: 'ocr_extract', label: 'Run offline OCR scan', params: { saveToVar: 'lastOcr' }, onError: 'abort', retries: 1 },
                { id: 's3', type: 'notify', label: 'Announce OCR completion', params: { message: 'Offline OCR scan complete' }, onError: 'skip', retries: 0 },
            ],
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'tpl-wait-error-dialog',
            name: 'Error Watch & Highlight',
            description: 'Checks if common error text appears on screen and flags a teaching callout when visible.',
            category: 'Developer',
            variables: { keyword: 'Error' },
            steps: [
                { id: 's1', type: 'if_text_visible', label: 'Check if "{{keyword}}" is visible', params: { text: '{{keyword}}' }, onError: 'skip', retries: 0 },
                { id: 's2', type: 'annotate', label: 'Show alert badge on screen', params: { x: 180, y: 120, label: 'Error detected on screen' }, onError: 'skip', retries: 0 },
                { id: 's3', type: 'screenshot', label: 'Capture evidence screenshot', params: { label: 'Error Snapshot' }, onError: 'skip', retries: 0 },
            ],
            createdAt: now,
            updatedAt: now,
        },
    ];
}
class SessionStore {
    dataDir;
    sessionsDir;
    screenshotsDir;
    recordingsDir;
    settingsPath;
    workflowsPath;
    constructor(userDataDir) {
        this.dataDir = path_1.default.join(userDataDir, 'ScreenDiveData');
        this.sessionsDir = path_1.default.join(this.dataDir, 'sessions');
        this.screenshotsDir = path_1.default.join(this.dataDir, 'screenshots');
        this.recordingsDir = path_1.default.join(this.dataDir, 'recordings');
        this.settingsPath = path_1.default.join(this.dataDir, 'settings.json');
        this.workflowsPath = path_1.default.join(this.dataDir, 'workflows.json');
        for (const d of [this.dataDir, this.sessionsDir, this.screenshotsDir, this.recordingsDir]) {
            fs_1.default.mkdirSync(d, { recursive: true });
        }
    }
    loadSettings() {
        const defaults = createDefaultSettings();
        try {
            if (fs_1.default.existsSync(this.settingsPath)) {
                const raw = JSON.parse(fs_1.default.readFileSync(this.settingsPath, 'utf8'));
                const mergedProviders = { ...defaults.providers };
                if (raw.providers) {
                    Object.keys(defaults.providers).forEach((k) => {
                        if (raw.providers && raw.providers[k]) {
                            mergedProviders[k] = { ...defaults.providers[k], ...raw.providers[k] };
                        }
                    });
                }
                // Migrate deprecated Gemini 2.5 model IDs automatically
                const deprecatedGemini = new Set(['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash']);
                if (mergedProviders.gemini && deprecatedGemini.has(mergedProviders.gemini.model)) {
                    mergedProviders.gemini.model = 'gemini-3.5-flash-lite';
                }
                const loadedAi = { ...defaults.ai, ...(raw.ai || {}) };
                if (loadedAi.provider === 'gemini' && deprecatedGemini.has(loadedAi.model)) {
                    loadedAi.model = 'gemini-3.5-flash-lite';
                }
                const perms = {
                    ...defaults.permissions,
                    ...(raw.permissions || {}),
                    sparkBridgeEnabled: false,
                };
                if (!raw.permissions?.confirmMode) {
                    perms.confirmMode = 'matters';
                    perms.requireActionConfirmation = false;
                }
                return {
                    ...defaults,
                    ...raw,
                    ai: loadedAi,
                    providers: mergedProviders,
                    permissions: perms,
                };
            }
        }
        catch {
            // ignore corrupted settings and revert safely
        }
        return defaults;
    }
    saveSettings(settings) {
        const sanitized = {
            ...settings,
            permissions: { ...settings.permissions, sparkBridgeEnabled: false },
        };
        fs_1.default.writeFileSync(this.settingsPath, JSON.stringify(sanitized, null, 2), 'utf8');
    }
    listWorkflows() {
        try {
            if (fs_1.default.existsSync(this.workflowsPath)) {
                const arr = JSON.parse(fs_1.default.readFileSync(this.workflowsPath, 'utf8'));
                if (Array.isArray(arr) && arr.length > 0)
                    return arr;
            }
        }
        catch {
            // fall back to seeds
        }
        const seeds = createSeedWorkflows();
        this.saveWorkflows(seeds);
        return seeds;
    }
    saveWorkflows(list) {
        fs_1.default.writeFileSync(this.workflowsPath, JSON.stringify(list, null, 2), 'utf8');
    }
    saveSession(session) {
        if (session.privateSession)
            return; // Zero disk persistence in Private Session Mode
        const file = path_1.default.join(this.sessionsDir, `${session.id}.json`);
        const slim = {
            ...session,
            screenshots: session.screenshots.map((s) => ({ ...s, dataUrl: undefined })),
        };
        fs_1.default.writeFileSync(file, JSON.stringify(slim, null, 2), 'utf8');
    }
    listSessions() {
        const out = [];
        try {
            const files = fs_1.default.readdirSync(this.sessionsDir).filter((f) => f.endsWith('.json'));
            for (const f of files) {
                try {
                    const parsed = JSON.parse(fs_1.default.readFileSync(path_1.default.join(this.sessionsDir, f), 'utf8'));
                    out.push(parsed);
                }
                catch {
                    // skip unreadable file
                }
            }
        }
        catch {
            // ignore
        }
        return out.sort((a, b) => (b.startedAt || '').localeCompare(a.startedAt || ''));
    }
    getSession(id) {
        const file = path_1.default.join(this.sessionsDir, `${path_1.default.basename(id)}.json`);
        if (!fs_1.default.existsSync(file))
            return null;
        try {
            const s = JSON.parse(fs_1.default.readFileSync(file, 'utf8'));
            // Rehydrate small screenshot dataUrls if present on disk
            s.screenshots = s.screenshots.map((shot) => {
                if (shot.path && fs_1.default.existsSync(shot.path)) {
                    try {
                        const buf = fs_1.default.readFileSync(shot.path);
                        const ext = path_1.default.extname(shot.path).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg';
                        return { ...shot, dataUrl: `data:${ext};base64,${buf.toString('base64')}` };
                    }
                    catch {
                        return shot;
                    }
                }
                return shot;
            });
            return s;
        }
        catch {
            return null;
        }
    }
    deleteSession(id) {
        const file = path_1.default.join(this.sessionsDir, `${path_1.default.basename(id)}.json`);
        if (fs_1.default.existsSync(file)) {
            fs_1.default.unlinkSync(file);
            return true;
        }
        return false;
    }
    saveScreenshotFile(label, dataUrl, width, height, monitorIndex, privateMode) {
        const id = crypto_1.default.randomUUID();
        const safeLabel = label.replace(/[^a-z0-9-_]+/gi, '_').slice(0, 32) || 'capture';
        const isPng = dataUrl.startsWith('data:image/png');
        const ext = isPng ? 'png' : 'jpg';
        const filename = `${Date.now()}_${safeLabel}.${ext}`;
        const fullPath = path_1.default.join(this.screenshotsDir, filename);
        if (!privateMode) {
            const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
            fs_1.default.writeFileSync(fullPath, Buffer.from(base64, 'base64'));
        }
        return {
            id,
            filename,
            path: privateMode ? '' : fullPath,
            dataUrl,
            timestamp: new Date().toISOString(),
            label,
            monitorIndex,
            width,
            height,
        };
    }
    saveRecordingFile(buffer, mimeType) {
        const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
        const filename = `screendive_${Date.now()}.${ext}`;
        const fullPath = path_1.default.join(this.recordingsDir, filename);
        fs_1.default.writeFileSync(fullPath, buffer);
        return { path: fullPath, filename, byteSize: buffer.length };
    }
}
exports.SessionStore = SessionStore;
