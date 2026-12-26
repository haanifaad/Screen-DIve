import React, { useEffect, useState } from 'react';
import {
  Clipboard,
  Cpu,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import type { AiProviderId, AppSettings, AppSnapshotState } from '../types/screendive';
import { Btn, GlassCard, Pill, SectionHeader, Toggle } from '../components/ui';

const PROVIDERS: Array<{ id: AiProviderId; label: string; local?: boolean }> = [
  { id: 'ollama', label: 'Ollama (Local)', local: true },
  { id: 'openai', label: 'OpenAI' },
  { id: 'anthropic', label: 'Anthropic' },
  { id: 'gemini', label: 'Google Gemini' },
  { id: 'openrouter', label: 'OpenRouter' },
  { id: 'deepseek', label: 'DeepSeek' },
  { id: 'custom', label: 'Custom OpenAI-Compatible', local: true },
];

export function SettingsView({ state }: { state: AppSnapshotState | null }) {
  const [settings, setSettings] = useState<AppSettings | null>(state?.settings ?? null);
  const [ollamaInfo, setOllamaInfo] = useState<{ available: boolean; models: string[]; error?: string } | null>(null);
  const [providerModels, setProviderModels] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelFetchError, setModelFetchError] = useState('');
  const [clipboardText, setClipboardText] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    window.screenDive.getSettings().then(setSettings).catch(() => {});
    window.screenDive.listOllamaModels().then(setOllamaInfo).catch(() => {});
  }, []);

  if (!settings) return null;

  const fetchLiveModels = async () => {
    setLoadingModels(true);
    setModelFetchError('');
    try {
      const res = await window.screenDive.listProviderModels(settings.ai.provider, settings.ai.baseUrl, settings.ai.apiKey);
      if (res.ok) {
        setProviderModels(res.models);
      } else {
        setModelFetchError(res.error || 'Could not fetch models');
      }
    } finally {
      setLoadingModels(false);
    }
  };

  const save = async (next: AppSettings) => {
    const saved = await window.screenDive.updateSettings(next);
    setSettings(saved);
    setSavedNotice('Settings saved locally.');
    setTimeout(() => setSavedNotice(''), 2000);
  };

  const setProvider = (id: AiProviderId) => {
    const pCfg = settings.providers[id];
    setSettings({
      ...settings,
      ai: { provider: id, ...pCfg },
    });
  };

  const updateCurrentAi = (patch: Partial<AppSettings['ai']>) => {
    const nextAi = { ...settings.ai, ...patch };
    const { provider, ...rest } = nextAi;
    setSettings({
      ...settings,
      ai: nextAi,
      providers: {
        ...settings.providers,
        [provider]: rest,
      },
    });
  };

  const updatePerm = <K extends keyof AppSettings['permissions']>(key: K, val: AppSettings['permissions'][K]) => {
    setSettings({
      ...settings,
      permissions: { ...settings.permissions, [key]: val },
    });
  };

  const inspectClipboard = async () => {
    const res = await window.screenDive.readClipboardWithConsent(true);
    setClipboardText(res.allowed ? res.text || '(clipboard empty)' : res.reason || 'Denied');
  };

  return (
    <div className="sd-fade-in space-y-5 pb-8">
      <SectionHeader
        title="Settings"
        subtitle="Model-independent AI providers, privacy & security boundaries, permissions, and hotkeys"
        actions={
          <>
            {savedNotice && <Pill tone="mint">{savedNotice}</Pill>}
            <Btn size="sm" variant="secondary" onClick={async () => setSettings(await window.screenDive.resetSettings())}>
              <RotateCcw className="w-3.5 h-3.5" /> Reset Defaults
            </Btn>
            <Btn size="sm" variant="primary" onClick={() => save(settings)}>
              <Save className="w-3.5 h-3.5" /> Save Settings
            </Btn>
          </>
        }
      />

      {/* AI Provider Config */}
      <GlassCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold text-white flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#2ce6f5]" /> AI &amp; Vision Provider
          </div>
          <div className="flex items-center gap-2">
            {ollamaInfo?.available ? (
              <Pill tone="mint" dot>Ollama Online ({ollamaInfo.models.length} models)</Pill>
            ) : (
              <Pill tone="slate">Ollama Offline</Pill>
            )}
            <Btn size="sm" variant="ghost" onClick={async () => setOllamaInfo(await window.screenDive.listOllamaModels(settings.providers.ollama.baseUrl))}>
              <RefreshCw className="w-3.5 h-3.5" />
            </Btn>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PROVIDERS.map((p) => (
            <button
              key={p.id}
              onClick={() => setProvider(p.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                settings.ai.provider === p.id
                  ? 'bg-[#2ce6f5]/18 border-[#2ce6f5]/45 text-white'
                  : 'bg-[#071324] border-white/8 text-[#8ea7c4] hover:text-white'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <label className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[#8ea7c4]">Model ID</span>
              <button
                type="button"
                onClick={fetchLiveModels}
                disabled={loadingModels}
                className="text-[10.5px] text-[#2ce6f5] hover:underline cursor-pointer flex items-center gap-1"
              >
                <RefreshCw className={`w-3 h-3 ${loadingModels ? 'animate-spin' : ''}`} />
                {loadingModels ? 'Fetching...' : 'Fetch Live Models'}
              </button>
            </div>
            <input
              value={settings.ai.model}
              onChange={(e) => updateCurrentAi({ model: e.target.value })}
              className="w-full h-9 px-3 rounded-xl bg-[#050e1c] border border-white/12 text-white font-mono"
            />
            {modelFetchError && <div className="text-[10.5px] text-[#ff7d95]">{modelFetchError}</div>}
            {(() => {
              const chips = providerModels.length > 0 ? providerModels : settings.ai.provider === 'ollama' ? ollamaInfo?.models || [] : [];
              return chips.length > 0 ? (
                <div className="flex flex-wrap gap-1 pt-1 max-h-20 overflow-y-auto">
                  {chips.slice(0, 18).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => updateCurrentAi({ model: m })}
                      className={`px-2 py-0.5 rounded text-[10px] font-mono cursor-pointer ${
                        settings.ai.model === m ? 'bg-[#2ce6f5] text-[#04101d] font-bold' : 'bg-[#2ce6f5]/12 text-[#5eefff]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              ) : null;
            })()}
          </label>

          <label className="space-y-1">
            <span className="text-[#8ea7c4]">Base URL</span>
            <input
              value={settings.ai.baseUrl}
              onChange={(e) => updateCurrentAi({ baseUrl: e.target.value })}
              className="w-full h-9 px-3 rounded-xl bg-[#050e1c] border border-white/12 text-white font-mono"
            />
          </label>

          {settings.ai.provider !== 'ollama' && (
            <label className="space-y-1 md:col-span-2">
              <span className="text-[#8ea7c4]">API Key (stored locally in app data only)</span>
              <input
                type="password"
                value={settings.ai.apiKey}
                onChange={(e) => updateCurrentAi({ apiKey: e.target.value })}
                placeholder="Paste provider API key..."
                className="w-full h-9 px-3 rounded-xl bg-[#050e1c] border border-white/12 text-white font-mono"
              />
            </label>
          )}
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-white/8 text-xs">
          <div>
            <div className="font-medium text-white">Send Screenshots (Vision Model)</div>
            <div className="text-[11px] text-[#7f98b5]">Disable for text-only models like qwen3:4b (OCR + UI context still sent).</div>
          </div>
          <Toggle checked={settings.ai.supportsVision} onChange={(v) => updateCurrentAi({ supportsVision: v })} />
        </div>
      </GlassCard>

      {/* Behavior, Speed, Custom Instructions & Overlay Styling */}
      <GlassCard className="p-5 space-y-4">
        <div className="text-sm font-semibold text-white">Behavior, Action Speed &amp; Overlay Styling</div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs border-b border-white/6 pb-3">
          <div>
            <div className="font-medium text-white">Action &amp; Cursor Speed</div>
            <div className="text-[11px] text-[#7f98b5]">Slow down for guided following or speed up for rapid multi-step execution.</div>
          </div>
          <div className="flex items-center gap-1.5">
            {([
              ['slow', 'Slow (Tutor)'],
              ['normal', 'Normal'],
              ['fast', 'Fast'],
              ['instant', 'Instant'],
            ] as const).map(([val, lbl]) => (
              <button
                key={val}
                type="button"
                onClick={() => updatePerm('actionSpeed', val)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                  (settings.permissions.actionSpeed || 'normal') === val
                    ? 'bg-[#2ce6f5]/20 border-[#2ce6f5]/50 text-white'
                    : 'bg-[#071324] border-white/8 text-[#8ea7c4] hover:text-white'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2 text-xs border-b border-white/6 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-medium text-white">Custom Instructions</div>
              <div className="text-[11px] text-[#7f98b5]">Persistent preferences applied across AI Assistant &amp; Live Streams.</div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                'Always prefer Google Docs instead of Microsoft Word.',
                'In Observe mode, draw pinned circles and arrows to teach without clicking.',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() =>
                    setSettings({
                      ...settings,
                      customInstructions: settings.customInstructions ? `${settings.customInstructions.trim()}\n${preset}` : preset,
                    })
                  }
                  className="px-2 py-0.5 rounded-full bg-[#2ce6f5]/10 hover:bg-[#2ce6f5]/20 border border-[#2ce6f5]/25 text-[10px] text-[#8beeff] cursor-pointer"
                >
                  + {preset.slice(0, 34)}...
                </button>
              ))}
            </div>
          </div>
          <textarea
            rows={2}
            value={settings.customInstructions || ''}
            onChange={(e) => setSettings({ ...settings, customInstructions: e.target.value })}
            placeholder="e.g., Always use Google Docs instead of Microsoft Word. Explain each step concisely..."
            className="w-full p-2.5 rounded-xl bg-[#050e1c] border border-white/12 text-xs text-white placeholder-[#5c7899] focus:outline-none focus:border-[#2ce6f5]"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs items-end">
          <label className="space-y-1">
            <span className="text-[#8ea7c4]">Overlay Accent Color</span>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={settings.accentColor || '#2ce6f5'}
                onChange={(e) => setSettings({ ...settings, accentColor: e.target.value })}
                className="w-9 h-9 rounded-lg bg-[#050e1c] border border-white/12 cursor-pointer"
              />
              <input
                value={settings.accentColor || '#2ce6f5'}
                onChange={(e) => setSettings({ ...settings, accentColor: e.target.value })}
                className="flex-1 h-9 px-2.5 rounded-xl bg-[#050e1c] border border-white/12 text-white font-mono"
              />
            </div>
          </label>

          <label className="space-y-1">
            <span className="text-[#8ea7c4]">Prompt Bar / Overlay Background</span>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={settings.overlayBgColor || '#060f1d'}
                onChange={(e) => setSettings({ ...settings, overlayBgColor: e.target.value })}
                className="w-9 h-9 rounded-lg bg-[#050e1c] border border-white/12 cursor-pointer"
              />
              <input
                value={settings.overlayBgColor || '#060f1d'}
                onChange={(e) => setSettings({ ...settings, overlayBgColor: e.target.value })}
                className="flex-1 h-9 px-2.5 rounded-xl bg-[#050e1c] border border-white/12 text-white font-mono"
              />
            </div>
          </label>

          <label className="space-y-1">
            <span className="text-[#8ea7c4]">Overlay Text Color</span>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={settings.overlayTextColor || '#eaf4ff'}
                onChange={(e) => setSettings({ ...settings, overlayTextColor: e.target.value })}
                className="w-9 h-9 rounded-lg bg-[#050e1c] border border-white/12 cursor-pointer"
              />
              <input
                value={settings.overlayTextColor || '#eaf4ff'}
                onChange={(e) => setSettings({ ...settings, overlayTextColor: e.target.value })}
                className="flex-1 h-9 px-2.5 rounded-xl bg-[#050e1c] border border-white/12 text-white font-mono"
              />
            </div>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div
            className="px-3.5 py-1.5 rounded-full text-xs font-medium border flex items-center gap-2"
            style={{
              background: settings.overlayBgColor || '#060f1d',
              color: settings.overlayTextColor || '#eaf4ff',
              borderColor: settings.accentColor || '#2ce6f5',
            }}
          >
            <span className="w-2 h-2 rounded-full" style={{ background: settings.accentColor || '#2ce6f5' }} />
            Floating Prompt Bar Preview · Press Ctrl+M to toggle Voice/Text
          </div>
          <label className="flex items-center gap-2 text-xs">
            <span className="text-[#8ea7c4]">Floating HUD Hotkey</span>
            <input
              value={settings.permissions.hudHotkey || 'CommandOrControl+Shift+D'}
              onChange={(e) => updatePerm('hudHotkey', e.target.value)}
              className="w-48 h-8 px-2.5 rounded-xl bg-[#050e1c] border border-white/12 text-white font-mono text-[11px]"
            />
          </label>
        </div>

        <div className="pt-3 border-t border-white/6 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-[#8ea7c4]">Continuous Voice Engine</span>
            <select
              value={settings.permissions.voiceMode || 'auto'}
              onChange={(e) => updatePerm('voiceMode', e.target.value as 'auto' | 'cloud_audio' | 'offline')}
              className="w-full h-9 px-2.5 rounded-xl bg-[#050e1c] border border-white/12 text-white"
            >
              <option value="auto">Auto (Real-Time Native Audio + Offline Fallback)</option>
              <option value="cloud_audio">Real-Time Cloud Audio (Gemini / OpenAI)</option>
              <option value="offline">Offline Windows Speech Only</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[#8ea7c4]">Pause-to-Act Silence ({settings.permissions.voiceSilenceMs ?? 600} ms)</span>
            <input
              type="range"
              min={400}
              max={1800}
              step={50}
              value={settings.permissions.voiceSilenceMs ?? 600}
              onChange={(e) => updatePerm('voiceSilenceMs', Number(e.target.value))}
              className="w-full h-9 accent-[#2ce6f5]"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[#8ea7c4]">Global Voice Unmute/Mute Hotkey</span>
            <input
              value={settings.permissions.voiceHotkey || 'CommandOrControl+Shift+M'}
              onChange={(e) => updatePerm('voiceHotkey', e.target.value)}
              className="w-full h-9 px-2.5 rounded-xl bg-[#050e1c] border border-white/12 text-white font-mono text-[11px]"
            />
          </label>
        </div>
      </GlassCard>

      {/* Privacy & Security */}
      <GlassCard className="p-5 space-y-4">
        <div className="text-sm font-semibold text-white flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#60f2b0]" /> Privacy, Security &amp; Permissions
        </div>

        <div className="py-3 flex flex-wrap items-center justify-between gap-4 border-b border-white/6 text-xs">
          <div>
            <div className="font-medium text-white">Virtual Mouse &amp; Keyboard Engine</div>
            <div className="text-[11px] text-[#7f98b5]">
              AI Own Cursor glides independently and restores your mouse right after clicks; Background Messages keep your pointer untouched.
            </div>
          </div>
          <select
            value={settings.permissions.virtualInputMode || 'ai_cursor_restore'}
            onChange={(e) => updatePerm('virtualInputMode', e.target.value as 'ai_cursor_restore' | 'cursor_overlay' | 'background_messages')}
            className="h-8 px-3 rounded-xl bg-[#050e1c] border border-[#2ce6f5]/30 text-xs text-white"
          >
            <option value="ai_cursor_restore">AI Own Cursor (Borrow &amp; Restore Mine)</option>
            <option value="cursor_overlay">SendInput + Move Visible Pointer</option>
            <option value="background_messages">Background Virtual Messages (Zero Pointer Move)</option>
          </select>
        </div>

        <div className="py-3 flex flex-wrap items-center justify-between gap-4 border-b border-white/6 text-xs">
          <div>
            <div className="font-medium text-white">Narrate Actions Aloud (Offline Windows Voice)</div>
            <div className="text-[11px] text-[#7f98b5]">
              Speaks what Screen Dive sees and is doing while showing the live explanation card on the desktop overlay.
            </div>
          </div>
          <Toggle checked={Boolean(settings.permissions.narrateActions)} onChange={(v) => updatePerm('narrateActions', v)} />
        </div>

        <div className="py-3 flex flex-wrap items-center justify-between gap-4 border-b border-white/6 text-xs">
          <div>
            <div className="font-medium text-white">Ask before acting (Control / Automate)</div>
            <div className="text-[11px] text-[#7f98b5]">
              &ldquo;Only when risky&rdquo; runs multi-step navigation &amp; clicks smoothly while pausing for delete, buy, send, or credentials.
            </div>
          </div>
          <select
            value={settings.permissions.confirmMode || (settings.permissions.requireActionConfirmation ? 'all' : 'matters')}
            onChange={(e) => {
              const v = e.target.value as 'matters' | 'all' | 'never';
              setSettings({
                ...settings,
                permissions: { ...settings.permissions, confirmMode: v, requireActionConfirmation: v === 'all' },
              });
            }}
            className="h-8 px-3 rounded-xl bg-[#050e1c] border border-[#2ce6f5]/30 text-xs text-white"
          >
            <option value="matters">Only when risky (Recommended)</option>
            <option value="all">Every click &amp; keystroke</option>
            <option value="never">Never (Full autonomy)</option>
          </select>
        </div>

        <div className="divide-y divide-white/6 text-xs">
          {[
            ['sensitiveWindowProtection', 'Sensitive-window protection', 'Auto-shields capture/OCR/AI when password managers, banking, or private tabs are active.'],
            ['passwordFieldProtection', 'Password-field protection', 'Detects Windows UIA IsPassword focus and redacts values automatically.'],
            ['privateSessionMode', 'Private-session mode', 'Ephemeral session: zero screenshots or session logs persisted to disk.'],
            ['localProcessingOnly', 'Local-processing-only mode', 'Hard-blocks all cloud AI requests; allows local Ollama / custom localhost only.'],
            ['hybridLocalOffload', 'Hybrid local-model offload & cloud fallback', 'Offloads basic UI navigation, window sorting, and simple OCR checks to local Ollama when online to save cloud usage limits.'],
            ['clipboardConsentRequired', 'Clipboard inspection requires explicit consent', 'Never reads your clipboard automatically in the background.'],
            ['showOverlayDuringSession', 'Show desktop overlay during active sessions', 'Glowing screen border and teaching callouts over apps.'],
            ['showHudPill', 'Show floating always-on-top HUD pill', 'Live redirection bar and instant STOP button over any app.'],
            ['smoothCursor', 'Smooth animated cursor movement', 'Uses eased cursor motion so you can watch every action clearly.'],
          ].map(([key, title, desc]) => (
            <div key={key} className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="font-medium text-white">{title}</div>
                <div className="text-[11px] text-[#7f98b5]">{desc}</div>
              </div>
              <Toggle
                checked={Boolean(settings.permissions[key as keyof AppSettings['permissions']])}
                onChange={(v) => updatePerm(key as keyof AppSettings['permissions'], v as any)}
              />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 text-xs">
          <label className="space-y-1">
            <span className="text-[#8ea7c4]">Blocked Apps (comma-separated process names)</span>
            <input
              value={settings.permissions.blockedApps.join(', ')}
              onChange={(e) =>
                updatePerm(
                  'blockedApps',
                  e.target.value.split(',').map((s) => s.trim()).filter(Boolean)
                )
              }
              className="w-full h-9 px-3 rounded-xl bg-[#050e1c] border border-white/12 text-white font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[#8ea7c4]">Emergency Stop Hotkey</span>
            <input
              value={settings.permissions.emergencyHotkey}
              onChange={(e) => updatePerm('emergencyHotkey', e.target.value)}
              className="w-full h-9 px-3 rounded-xl bg-[#050e1c] border border-white/12 text-white font-mono"
            />
          </label>
          <label className="space-y-1 md:col-span-2">
            <span className="text-[#8ea7c4]">Local Offload / Fallback Model ID (Ollama)</span>
            <input
              value={settings.permissions.localFallbackModel || 'qwen3:4b'}
              onChange={(e) => updatePerm('localFallbackModel', e.target.value)}
              placeholder="qwen3:4b"
              className="w-full h-9 px-3 rounded-xl bg-[#050e1c] border border-white/12 text-white font-mono"
            />
          </label>
        </div>

        <div className="pt-3 border-t border-white/8 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs">
            <div className="font-medium text-white flex items-center gap-1.5">
              <Clipboard className="w-3.5 h-3.5 text-[#2ce6f5]" /> Consent-Gated Clipboard Inspection
            </div>
            <div className="text-[11px] text-[#7f98b5]">Click below to explicitly authorize reading your current clipboard once.</div>
          </div>
          <Btn size="sm" variant="secondary" onClick={inspectClipboard}>Inspect Clipboard (Consent)</Btn>
        </div>
        {clipboardText && (
          <pre className="p-2.5 rounded-xl bg-[#050e1c] border border-white/8 text-[11px] font-mono text-[#c6e2ff] max-h-24 overflow-auto">
            {clipboardText}
          </pre>
        )}
      </GlassCard>
    </div>
  );
}
