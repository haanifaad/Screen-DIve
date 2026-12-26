import fs from 'fs';
import path from 'path';
import { PluginManifest } from '../src/types/screendive';

interface StoredManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  category: string;
  permissions?: string[];
  actions?: Array<{ id: string; label: string; description: string }>;
  builtin?: boolean;
}

export class PluginManager {
  private pluginsRoot: string;
  private stateFile: string;
  private enabledMap = new Map<string, boolean>();

  constructor(appRoot: string, userDataDir: string) {
    this.pluginsRoot = path.join(appRoot, 'plugins');
    this.stateFile = path.join(userDataDir, 'ScreenDiveData', 'plugins-state.json');
    fs.mkdirSync(this.pluginsRoot, { recursive: true });
    this.loadState();
  }

  public getPluginsRoot(): string {
    return this.pluginsRoot;
  }

  private loadState(): void {
    try {
      if (fs.existsSync(this.stateFile)) {
        const raw = JSON.parse(fs.readFileSync(this.stateFile, 'utf8')) as Record<string, boolean>;
        Object.entries(raw).forEach(([k, v]) => this.enabledMap.set(k, Boolean(v)));
      }
    } catch {
      // ignore
    }
  }

  private saveState(): void {
    const obj: Record<string, boolean> = {};
    this.enabledMap.forEach((v, k) => {
      obj[k] = v;
    });
    fs.mkdirSync(path.dirname(this.stateFile), { recursive: true });
    fs.writeFileSync(this.stateFile, JSON.stringify(obj, null, 2), 'utf8');
  }

  public listPlugins(): PluginManifest[] {
    const out: PluginManifest[] = [];
    if (!fs.existsSync(this.pluginsRoot)) return out;
    const dirs = fs.readdirSync(this.pluginsRoot, { withFileTypes: true }).filter((d) => d.isDirectory());
    for (const d of dirs) {
      const folder = path.join(this.pluginsRoot, d.name);
      const manifestPath = path.join(folder, 'manifest.json');
      if (!fs.existsSync(manifestPath)) continue;
      try {
        const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as StoredManifest;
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
      } catch {
        // skip invalid manifest
      }
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  public togglePlugin(id: string, enabled: boolean): PluginManifest | null {
    this.enabledMap.set(id, enabled);
    this.saveState();
    return this.listPlugins().find((p) => p.id === id) ?? null;
  }
}
