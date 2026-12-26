"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PluginManager = void 0;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
class PluginManager {
    pluginsRoot;
    stateFile;
    enabledMap = new Map();
    constructor(appRoot, userDataDir) {
        this.pluginsRoot = path_1.default.join(appRoot, 'plugins');
        this.stateFile = path_1.default.join(userDataDir, 'ScreenDiveData', 'plugins-state.json');
        fs_1.default.mkdirSync(this.pluginsRoot, { recursive: true });
        this.loadState();
    }
    getPluginsRoot() {
        return this.pluginsRoot;
    }
    loadState() {
        try {
            if (fs_1.default.existsSync(this.stateFile)) {
                const raw = JSON.parse(fs_1.default.readFileSync(this.stateFile, 'utf8'));
                Object.entries(raw).forEach(([k, v]) => this.enabledMap.set(k, Boolean(v)));
            }
        }
        catch {
            // ignore
        }
    }
    saveState() {
        const obj = {};
        this.enabledMap.forEach((v, k) => {
            obj[k] = v;
        });
        fs_1.default.mkdirSync(path_1.default.dirname(this.stateFile), { recursive: true });
        fs_1.default.writeFileSync(this.stateFile, JSON.stringify(obj, null, 2), 'utf8');
    }
    listPlugins() {
        const out = [];
        if (!fs_1.default.existsSync(this.pluginsRoot))
            return out;
        const dirs = fs_1.default.readdirSync(this.pluginsRoot, { withFileTypes: true }).filter((d) => d.isDirectory());
        for (const d of dirs) {
            const folder = path_1.default.join(this.pluginsRoot, d.name);
            const manifestPath = path_1.default.join(folder, 'manifest.json');
            if (!fs_1.default.existsSync(manifestPath))
                continue;
            try {
                const m = JSON.parse(fs_1.default.readFileSync(manifestPath, 'utf8'));
                const enabled = this.enabledMap.has(m.id) ? Boolean(this.enabledMap.get(m.id)) : true;
                out.push({
                    id: m.id,
                    name: m.name,
                    version: m.version || '1.0.0',
                    description: m.description || '',
                    author: m.author || 'Screen Dive',
                    category: m.category || 'Utility',
                    permissions: Array.isArray(m.permissions) ? m.permissions : [],
                    actions: Array.isArray(m.actions) ? m.actions : [],
                    enabled,
                    folder,
                    builtin: Boolean(m.builtin),
                });
            }
            catch {
                // skip invalid manifest
            }
        }
        return out.sort((a, b) => a.name.localeCompare(b.name));
    }
    togglePlugin(id, enabled) {
        this.enabledMap.set(id, enabled);
        this.saveState();
        return this.listPlugins().find((p) => p.id === id) ?? null;
    }
}
exports.PluginManager = PluginManager;
