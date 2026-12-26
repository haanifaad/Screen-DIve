import React from 'react';
import {
  Bot,
  Eye,
  Mic,
  MicOff,
  Minus,
  MousePointerClick,
  PictureInPicture2,
  RotateCcw,
  Square,
  Maximize2,
  Workflow,
  X,
} from 'lucide-react';
import type { AppSnapshotState, InteractionMode } from '../types/screendive';
import { Pill } from './ui';

export function Titlebar({
  state,
  onSetMode,
  onEmergencyStop,
  onResetStop,
  onToggleHud,
  onToggleSession,
}: {
  state: AppSnapshotState | null;
  onSetMode: (m: InteractionMode) => void;
  onEmergencyStop: () => void;
  onResetStop: () => void;
  onToggleHud: () => void;
  onToggleSession: () => void;
}) {
  const mode = state?.mode ?? 'observe';
  const stopped = state?.emergencyStopped ?? false;

  const modes: Array<{ id: InteractionMode; label: string; icon: React.ComponentType<{ className?: string }>; activeCls: string }> = [
    { id: 'observe', label: 'Observe', icon: Eye, activeCls: 'bg-[#2ce6f5]/18 text-[#5ef0ff] border-[#2ce6f5]/45' },
    { id: 'control', label: 'Control', icon: MousePointerClick, activeCls: 'bg-[#ff9f43]/20 text-[#ffbe7e] border-[#ff9f43]/45' },
    { id: 'automate', label: 'Automate', icon: Workflow, activeCls: 'bg-[#60f2b0]/18 text-[#80f7c2] border-[#60f2b0]/45' },
  ];

  return (
    <header className="sd-drag h-12 shrink-0 px-4 border-b border-[#2ce6f5]/12 bg-[#050c17]/90 flex items-center justify-between gap-3 select-none">
      {/* Left: session indicator */}
      <div className="sd-no-drag flex items-center gap-2.5 min-w-0">
        <button
          onClick={onToggleSession}
          title={state?.sessionActive ? 'Stop active session' : 'Start independent session'}
          className={`flex items-center gap-2 h-7 px-3 rounded-full text-[11px] font-medium border transition cursor-pointer ${
            state?.sessionActive
              ? 'bg-[#60f2b0]/14 border-[#60f2b0]/40 text-[#7df7c0]'
              : 'bg-[#0b192c] border-white/10 text-[#9db6d3] hover:border-[#2ce6f5]/40 hover:text-white'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              state?.sessionActive ? 'bg-[#60f2b0] sd-soft-pulse' : 'bg-[#2ce6f5]'
            }`}
          />
          {state?.sessionActive ? 'Session Live' : 'Ready'}
        </button>

        {state?.assistantRunning && (
          <Pill tone="cyan" dot>
            <Bot className="w-3 h-3" />
            AI Working
          </Pill>
        )}

        {state?.activeWindow?.sensitive && (
          <Pill tone="amber" dot>
            Sensitive Window Shielded
          </Pill>
        )}
      </div>

      {/* Center: Observe / Control / Automate mode switcher */}
      <div className="sd-no-drag flex items-center gap-1 p-1 rounded-full bg-[#091628] border border-white/8">
        {modes.map((m) => {
          const Icon = m.icon;
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              onClick={() => onSetMode(m.id)}
              className={`flex items-center gap-1.5 h-6.5 px-3 rounded-full text-[11px] font-semibold border transition cursor-pointer ${
                active ? m.activeCls : 'border-transparent text-[#7d97b5] hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {m.label}
            </button>
          );
        })}
      </div>

      {/* Right: Continuous Voice, HUD toggle, Emergency Stop, Window controls */}
      <div className="sd-no-drag flex items-center gap-2">
        <button
          onClick={() => void window.screenDive.voiceSetActive(!state?.voiceActive)}
          title={state?.voiceActive ? 'Mute continuous voice (Ctrl+Shift+M)' : 'Unmute continuous hands-free voice (Ctrl+Shift+M)'}
          className={`h-7 px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium border transition cursor-pointer ${
            state?.voiceActive
              ? state?.voiceSpeaking
                ? 'bg-[#60f2b0]/22 border-[#60f2b0]/60 text-[#88fad0] shadow-[0_0_14px_rgba(96,242,176,0.3)]'
                : 'bg-[#2ce6f5]/18 border-[#2ce6f5]/45 text-[#5ef0ff]'
              : 'bg-white/4 border-white/10 text-[#8ea7c4] hover:text-white'
          }`}
        >
          {state?.voiceActive ? <Mic className="w-3.5 h-3.5 sd-soft-pulse" /> : <MicOff className="w-3.5 h-3.5" />}
          {state?.voiceActive ? (state?.voiceSpeaking ? 'Hearing' : 'Voice Live') : 'Unmute'}
        </button>

        <button
          onClick={onToggleHud}
          title="Toggle floating always-on-top HUD pill"
          className={`h-7 px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] border transition cursor-pointer ${
            state?.hudVisible
              ? 'bg-[#2ce6f5]/15 border-[#2ce6f5]/40 text-[#5ef0ff]'
              : 'bg-white/4 border-white/10 text-[#8ea7c4] hover:text-white'
          }`}
        >
          <PictureInPicture2 className="w-3.5 h-3.5" />
          HUD
        </button>

        {stopped ? (
          <button
            onClick={onResetStop}
            className="h-7 px-3 rounded-lg bg-[#60f2b0] hover:bg-[#7cf5bf] text-[#04101d] text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Stop
          </button>
        ) : (
          <button
            onClick={onEmergencyStop}
            title="Immediate Emergency Stop (Ctrl+Alt+Shift+Esc)"
            className="h-7 px-3 rounded-lg bg-[#ff4d6d]/90 hover:bg-[#ff3357] text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition shadow-[0_0_16px_rgba(255,77,109,0.28)]"
          >
            <Square className="w-3 h-3 fill-current" />
            STOP
          </button>
        )}

        <div className="w-px h-4 bg-white/10 mx-1" />

        <button
          onClick={() => window.screenDive.winMinimize()}
          className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8ea7c4] hover:bg-white/8 hover:text-white transition cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => window.screenDive.winMaximize()}
          className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8ea7c4] hover:bg-white/8 hover:text-white transition cursor-pointer"
        >
          <Maximize2 className="w-3 h-3" />
        </button>
        <button
          onClick={() => window.screenDive.winClose()}
          className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8ea7c4] hover:bg-[#ff4d6d] hover:text-white transition cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
