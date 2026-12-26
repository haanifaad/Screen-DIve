import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  Camera,
  CircleDot,
  Cpu,
  Eye,
  EyeOff,
  Hash,
  Mic,
  Monitor,
  MousePointerClick,
  ScanText,
  Send,
  ShieldCheck,
  Sparkles,
  Workflow,
} from 'lucide-react';
import type { AppSnapshotState, CaptureResult, NavSection } from '../types/screendive';
import { Btn, GlassCard, Pill } from '../components/ui';

export function HomeView({
  state,
  onNavigate,
  onQuickPrompt,
  onCapture,
}: {
  state: AppSnapshotState | null;
  onNavigate: (s: NavSection) => void;
  onQuickPrompt: (prompt: string) => void;
  onCapture: () => void;
}) {
  const [preview, setPreview] = useState<CaptureResult | null>(null);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);

  const refreshPreview = async () => {
    try {
      const cap = await window.screenDive.captureScreen({
        monitorIndex: state?.activeMonitorIndex ?? 0,
        maxWidth: 1120,
        format: 'jpeg',
        quality: 74,
      });
      setPreview(cap);
    } catch {
      // ignore initial preview race
    }
  };

  useEffect(() => {
    void refreshPreview();
    const timer = setInterval(() => {
      void refreshPreview();
    }, 2400);
    return () => clearInterval(timer);
  }, [state?.activeMonitorIndex]);

  const submitCommand = (e: React.FormEvent) => {
    e.preventDefault();
    const t = prompt.trim();
    if (!t) return;
    setBusy(true);
    onQuickPrompt(t);
    setPrompt('');
    setTimeout(() => setBusy(false), 300);
  };

  const activeMon = state?.monitors?.[state.activeMonitorIndex] || state?.monitors?.[0];

  const modeTone = state?.mode === 'control' ? 'amber' : state?.mode === 'automate' ? 'mint' : 'cyan';

  return (
    <div className="sd-fade-in space-y-5 pb-6">
      {/* Hero Control Center Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Live Desktop Preview Card */}
        <GlassCard className="xl:col-span-8 p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#2ce6f5]/14 border border-[#2ce6f5]/30 flex items-center justify-center text-[#2ce6f5]">
                <Monitor className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-white">Live Desktop Preview</div>
                <div className="text-[11px] text-[#7f98b5]">
                  {activeMon ? `Monitor ${activeMon.index + 1} · ${activeMon.bounds.width} × ${activeMon.bounds.height}` : 'Detecting display...'}
                  {activeMon && activeMon.dpiScale !== 1 ? ` · ${Math.round(activeMon.dpiScale * 100)}% DPI` : ''}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {state?.monitors && state.monitors.length > 1 && (
                <select
                  value={state.activeMonitorIndex}
                  onChange={(e) => window.screenDive.setActiveMonitor(Number(e.target.value))}
                  className="h-7 px-2 rounded-lg bg-[#0a192e] border border-[#2ce6f5]/25 text-[11px] text-white"
                >
                  {state.monitors.map((m) => (
                    <option key={m.index} value={m.index}>
                      Monitor {m.index + 1} ({m.bounds.width}×{m.bounds.height})
                    </option>
                  ))}
                </select>
              )}
              <Pill tone={modeTone} dot>
                {state?.mode ? state.mode.charAt(0).toUpperCase() + state.mode.slice(1) : 'Observe'}
              </Pill>
              <Btn size="sm" variant="secondary" onClick={() => onNavigate('live')}>
                Open Live View
              </Btn>
            </div>
          </div>

          <div
            onClick={() => onNavigate('live')}
            className="relative aspect-video w-full rounded-2xl overflow-hidden bg-[#040a14] border border-[#2ce6f5]/18 cursor-pointer group"
          >
            {preview?.redacted ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                <ShieldCheck className="w-10 h-10 text-[#ff9f43] mb-2" />
                <div className="text-sm font-semibold text-white">Preview Shielded</div>
                <div className="text-xs text-[#8ea7c4] mt-1">{preview.redactReason}</div>
              </div>
            ) : preview?.dataUrl ? (
              <img
                src={preview.dataUrl}
                alt="Live Desktop"
                className="w-full h-full object-contain transition duration-300 group-hover:scale-[1.01]"
              />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-[#6c87a6]">
                <Monitor className="w-10 h-10 mb-2 opacity-50" />
                <div className="text-xs">Connecting live desktop capture...</div>
              </div>
            )}

            <div className="absolute bottom-3 left-3 flex items-center gap-2">
              <div className="px-2.5 py-1 rounded-full bg-[#050c17]/85 backdrop-blur border border-[#2ce6f5]/30 text-[10px] font-medium text-[#d8f6ff] flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#60f2b0] sd-soft-pulse" />
                {state?.activeWindow?.processName || 'Desktop'}
              </div>
              {state?.engine?.ocrAvailable && (
                <div className="px-2.5 py-1 rounded-full bg-[#050c17]/85 backdrop-blur border border-white/10 text-[10px] text-[#9ec2df]">
                  OCR {state.engine.ocrLanguage}
                </div>
              )}
            </div>
          </div>
        </GlassCard>

        {/* Right Column: Mode & System Status */}
        <div className="xl:col-span-4 flex flex-col gap-4">
          <GlassCard className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#6cdff0]">System Health</span>
              <Pill tone={state?.engine?.running ? 'mint' : 'danger'} dot>
                {state?.engine?.running ? 'Engine Online' : 'Offline'}
              </Pill>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-[#071324] border border-white/6">
                <div className="text-[10px] text-[#6c87a6] flex items-center gap-1">
                  <ScanText className="w-3 h-3 text-[#2ce6f5]" /> Local OCR
                </div>
                <div className="font-semibold text-white mt-1">
                  {state?.engine?.ocrAvailable ? state.engine.ocrLanguage : 'Unavailable'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#071324] border border-white/6">
                <div className="text-[10px] text-[#6c87a6] flex items-center gap-1">
                  <Cpu className="w-3 h-3 text-[#2ce6f5]" /> AI Model
                </div>
                <div className="font-semibold text-white mt-1 truncate" title={state?.settings.ai.model}>
                  {state?.settings.ai.provider}:{state?.settings.ai.model}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#071324] border border-white/6">
                <div className="text-[10px] text-[#6c87a6] flex items-center gap-1">
                  <Activity className="w-3 h-3 text-[#60f2b0]" /> Displays
                </div>
                <div className="font-semibold text-white mt-1">
                  {state?.monitors?.length ?? 1} connected
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#071324] border border-white/6">
                <div className="text-[10px] text-[#6c87a6] flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-[#60f2b0]" /> SPARK Bridge
                </div>
                <div className="font-semibold text-[#9eb4cc] mt-1">Locked (User-Only)</div>
              </div>
            </div>
          </GlassCard>

          <GlassCard className="p-4 flex-1 flex flex-col justify-between gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[#6cdff0] mb-2">Three Interface Modes</div>
              <div className="space-y-2 text-xs">
                <div className="p-2.5 rounded-xl bg-[#071324] border border-[#2ce6f5]/18 flex items-start gap-2.5">
                  <Eye className="w-4 h-4 text-[#2ce6f5] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-white">Observe</div>
                    <div className="text-[11px] text-[#7f98b5]">Inspect, OCR, annotate & explain. Zero actions.</div>
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-[#071324] border border-[#ff9f43]/18 flex items-start gap-2.5">
                  <MousePointerClick className="w-4 h-4 text-[#ff9f43] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-white">Control</div>
                    <div className="text-[11px] text-[#7f98b5]">Authorized mouse, keyboard & window actions.</div>
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-[#071324] border border-[#60f2b0]/18 flex items-start gap-2.5">
                  <Workflow className="w-4 h-4 text-[#60f2b0] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-white">Automate</div>
                    <div className="text-[11px] text-[#7f98b5]">Visual workflows you build, test & supervise.</div>
                  </div>
                </div>
              </div>
            </div>
          </GlassCard>
        </div>
      </div>

      {/* Command Center Input Bar */}
      <GlassCard className="p-5 relative overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#2ce6f5]" />
              Command Center
            </h2>
            <p className="text-[11px] text-[#7f98b5]">
              Visual AI · Continuous perception · User-controlled actions · Independent session
            </p>
          </div>
          <div className="text-[10px] font-mono text-[#5c7a9c]">
            Emergency Stop: Ctrl+Alt+Shift+Esc
          </div>
        </div>

        <form onSubmit={submitCommand} className="flex items-center gap-2.5">
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="What would you like to do? e.g. 'Explain this window', 'Find the Settings button', 'Organize my open apps'..."
            className="flex-1 h-11 px-4 rounded-xl bg-[#050e1c] border border-[#2ce6f5]/26 text-sm text-white placeholder-[#5c7899] focus:outline-none focus:border-[#2ce6f5] focus:shadow-[0_0_20px_rgba(44,230,245,0.16)]"
          />
          <Btn type="submit" variant="primary" size="lg" disabled={busy || !prompt.trim()}>
            <Send className="w-4 h-4" />
            Ask AI
          </Btn>
        </form>

        <div className="flex flex-wrap items-center gap-2 mt-3.5">
          <Btn variant="secondary" size="sm" onClick={() => onNavigate('assistant')}>
            <Bot className="w-3.5 h-3.5 text-[#2ce6f5]" /> AI Assistant
          </Btn>
          <Btn variant="secondary" size="sm" onClick={onCapture}>
            <Camera className="w-3.5 h-3.5 text-[#2ce6f5]" /> Capture Screenshot
          </Btn>
          <Btn variant="secondary" size="sm" onClick={() => onNavigate('recorder')}>
            <CircleDot className="w-3.5 h-3.5 text-[#ff4d6d]" /> Record Session
          </Btn>
          <Btn variant="secondary" size="sm" onClick={() => onNavigate('workflows')}>
            <Workflow className="w-3.5 h-3.5 text-[#60f2b0]" /> Workflows
          </Btn>
          <Btn
            variant={state?.numbersActive ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => (state?.numbersActive ? window.screenDive.hideNumbers() : window.screenDive.showNumbers())}
          >
            <Hash className="w-3.5 h-3.5" /> {state?.numbersActive ? 'Hide #' : 'Show #'}
          </Btn>
          <Btn
            variant={state?.voiceActive ? 'mint' : 'secondary'}
            size="sm"
            onClick={() => void window.screenDive.voiceSetActive(!state?.voiceActive)}
          >
            <Mic className="w-3.5 h-3.5" /> {state?.voiceActive ? 'Voice Live' : 'Unmute Voice'}
          </Btn>
          <Btn
            variant={state?.privacyShutter ? 'amber' : 'ghost'}
            size="sm"
            onClick={() => window.screenDive.setPrivacyShutter(!state?.privacyShutter)}
            title="Blank frames without stopping your session"
          >
            <EyeOff className="w-3.5 h-3.5" /> {state?.privacyShutter ? 'Shutter ON' : 'Shutter'}
          </Btn>
          <div className="ml-auto flex flex-wrap gap-1.5">
            {['Explain visible screen', 'show numbers', 'label Screen Dive'].map((chip) => (
              <button
                key={chip}
                onClick={() => onQuickPrompt(chip)}
                className="px-2.5 py-1 rounded-full bg-white/5 hover:bg-[#2ce6f5]/15 border border-white/8 hover:border-[#2ce6f5]/35 text-[11px] text-[#9ec2df] hover:text-white transition cursor-pointer"
              >
                {chip}
              </button>
            ))}
          </div>
        </div>
      </GlassCard>
    </div>
  );
}
