import React, { useEffect, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  FolderOpen,
  Lock,
  Play,
  Puzzle,
  ShieldAlert,
} from 'lucide-react';
import type { PluginManifest } from '../types/screendive';
import { Btn, GlassCard, Pill, SectionHeader, Toggle } from '../components/ui';

export function ExtensionsView() {
  const [plugins, setPlugins] = useState<PluginManifest[]>([]);
  const [output, setOutput] = useState('');

  const load = async () => {
    setPlugins(await window.screenDive.listPlugins());
  };

  useEffect(() => {
    void load();
  }, []);

  const toggle = async (id: string, enabled: boolean) => {
    await window.screenDive.togglePlugin(id, enabled);
    await load();
  };

  const runAction = async (pluginId: string, actionId: string) => {
    const res = await window.screenDive.runPluginAction(pluginId, actionId);
    setOutput(res.output);
  };

  return (
    <div className="sd-fade-in space-y-5 pb-6">
      <SectionHeader
        title="Extensions"
        subtitle="Local plugin architecture, Extension SDK, and the strictly locked SPARK 2.0 security boundary"
        actions={
          <Btn size="sm" variant="secondary" onClick={() => window.screenDive.openPluginsFolder()}>
            <FolderOpen className="w-3.5 h-3.5" /> Open Plugins Folder
          </Btn>
        }
      />

      {/* SPARK 2.0 Security Boundary Card */}
      <GlassCard className="p-5 border-[#ff9f43]/30">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Lock className="w-4 h-4 text-[#2ce6f5]" />
              SPARK 2.0 Integration Bridge — Hard Security Boundary
            </div>
            <p className="text-xs text-[#8ea7c4] max-w-2xl">
              Screen Dive runs as an independent desktop application with private stdio IPC (zero open HTTP/WebSocket ports).
              SPARK agents cannot invoke Screen Dive or inspect your live sessions.
            </p>
          </div>
          <Pill tone="slate" dot>
            Agent Access: DISABLED
          </Pill>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4 text-xs">
          <div className="p-3 rounded-xl bg-[#60f2b0]/8 border border-[#60f2b0]/28 flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-[#60f2b0] shrink-0" />
            <div>
              <div className="font-semibold text-white">User launches Screen Dive</div>
              <div className="text-[11px] text-[#8bfad0]">Allowed</div>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-[#ff4d6d]/8 border border-[#ff4d6d]/28 flex items-center gap-2.5">
            <Ban className="w-4 h-4 text-[#ff4d6d] shrink-0" />
            <div>
              <div className="font-semibold text-white">SPARK agent invokes Screen Dive</div>
              <div className="text-[11px] text-[#ff9bb0]">Prohibited</div>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-[#ff4d6d]/8 border border-[#ff4d6d]/28 flex items-center gap-2.5">
            <ShieldAlert className="w-4 h-4 text-[#ff4d6d] shrink-0" />
            <div>
              <div className="font-semibold text-white">Agent accesses active session</div>
              <div className="text-[11px] text-[#ff9bb0]">Prohibited</div>
            </div>
          </div>
        </div>
      </GlassCard>

      {output && (
        <div className="px-3.5 py-2.5 rounded-xl bg-[#0b192c] border border-[#2ce6f5]/28 text-xs font-mono text-[#9deef5]">
          {output}
        </div>
      )}

      {/* Plugins Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {plugins.map((p) => (
          <GlassCard key={p.id} className="p-4 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#2ce6f5]/12 border border-[#2ce6f5]/28 flex items-center justify-center text-[#2ce6f5]">
                  <Puzzle className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-white">{p.name}</div>
                  <div className="text-[10px] text-[#6c87a6]">v{p.version} · {p.category}</div>
                </div>
              </div>
              <Toggle checked={p.enabled} onChange={(v) => toggle(p.id, v)} />
            </div>

            <p className="text-xs text-[#8ea7c4] flex-1">{p.description}</p>

            <div className="flex flex-wrap gap-1">
              {p.permissions.map((perm) => (
                <Pill key={perm} tone="slate">{perm}</Pill>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 pt-2 border-t border-white/6">
              {p.actions.map((act) => (
                <Btn
                  key={act.id}
                  size="sm"
                  variant="secondary"
                  disabled={!p.enabled}
                  onClick={() => runAction(p.id, act.id)}
                >
                  <Play className="w-3 h-3 text-[#2ce6f5]" /> {act.label}
                </Btn>
              ))}
            </div>
          </GlassCard>
        ))}
      </div>

      {/* Extension SDK Guide */}
      <GlassCard className="p-4 space-y-2">
        <div className="text-xs font-semibold uppercase tracking-wider text-[#6cdff0]">Extension SDK Manifest Schema</div>
        <pre className="p-3 rounded-xl bg-[#050e1c] border border-white/8 text-[11px] font-mono text-[#b8dcf7] overflow-x-auto">
{`{
  "id": "my-custom-extension",
  "name": "My Screen Dive Tool",
  "version": "1.0.0",
  "description": "Custom desktop helper loaded locally from plugins/",
  "category": "Productivity",
  "permissions": ["screen:read", "overlay:draw"],
  "actions": [{ "id": "run", "label": "Run Tool", "description": "Triggers helper" }]
}`}
        </pre>
      </GlassCard>
    </div>
  );
}
