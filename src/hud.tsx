import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Hash, Mic, MicOff, Pause, Play, Radio, Send, Square } from 'lucide-react';
import { createRoot } from 'react-dom/client';
import './index.css';
import type { AppSnapshotState } from './types/screendive';
import logoUrl from '../assets/logo.png';

function hexToRgba(hex: string | undefined, alpha: number, fallback: string): string {
  if (!hex || !hex.startsWith('#')) return fallback;
  const raw = hex.slice(1);
  const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
  if (full.length !== 6) return fallback;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return fallback;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function HudApp() {
  const [state, setState] = useState<AppSnapshotState | null>(null);
  const [input, setInput] = useState('');
  const [feedback, setFeedback] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    window.screenDive.getState().then(setState).catch(() => {});
    const offState = window.screenDive.onStateChange(setState);
    const offSpeech = window.screenDive.onSpeechEvent((ev) => {
      if (ev.type === 'hypothesized') setFeedback(`Hearing: "${ev.text}"`);
      else if (ev.type === 'recognized') setFeedback(`Heard: "${ev.text}"`);
    });
    const offVoice = window.screenDive.onVoiceEvent((ev) => {
      if (ev.type === 'heard' && ev.text) setFeedback(`Heard: "${ev.text}"`);
      else if (ev.type === 'status' && ev.text) setFeedback(ev.text);
      else if (ev.type === 'error' && ev.text) setFeedback(`Voice: ${ev.text.slice(0, 60)}`);
    });
    const offLive = window.screenDive.onLiveEvent((ev) => {
      if (ev.text) setFeedback(ev.text.slice(0, 90));
    });
    const onFocus = () => inputRef.current?.focus();
    window.addEventListener('focus', onFocus);
    return () => {
      offState();
      offSpeech();
      offVoice();
      offLive();
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const submitCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = input.trim();
    if (!t) return;
    setInput('');

    // Fast instant commands work right from the floating HUD over any window!
    const inst = await window.screenDive.runInstantCommand(t);
    if (inst.matched) {
      setFeedback(inst.error || inst.reply || 'Done');
      return;
    }

    if (state?.liveStream?.connected) {
      await window.screenDive.liveSendText(t);
      setFeedback('Sent to live stream...');
      return;
    }

    await window.screenDive.hudRedirect(t);
    setFeedback(`Queued: ${t}`);
  };

  const toggleMic = async () => {
    if (state?.voiceActive) {
      await window.screenDive.voiceSetActive(false);
      setFeedback('Voice muted — switched to text');
      inputRef.current?.focus();
    } else {
      try {
        const res = await window.screenDive.voiceSetActive(true);
        setFeedback(res.engine === 'offline-sapi' ? 'Listening offline...' : 'Live voice ON — just talk!');
      } catch (err) {
        setFeedback(err instanceof Error ? err.message : 'Mic unavailable');
      }
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        void toggleMic();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state?.voiceActive]);

  const toggleNumbers = async () => {
    if (state?.numbersActive) {
      await window.screenDive.hideNumbers();
    } else {
      const r = await window.screenDive.showNumbers();
      setFeedback(r.count > 0 ? `${r.count} controls numbered` : 'Focus another app window first');
    }
  };

  const accentCol = state?.settings?.accentColor || '#2ce6f5';
  const hudBg = hexToRgba(state?.settings?.overlayBgColor, 0.95, 'rgba(6, 15, 29, 0.95)');
  const hudText = state?.settings?.overlayTextColor || '#ffffff';

  const modeColor = state?.emergencyStopped
    ? '#ff4d6d'
    : state?.mode === 'control'
    ? '#ff9f43'
    : state?.mode === 'automate'
    ? '#60f2b0'
    : accentCol;

  return (
    <div className="h-screen w-screen flex flex-col items-center justify-center p-1 bg-transparent">
      <div
        className="sd-drag w-full h-11 rounded-full flex items-center gap-1.5 px-2.5 shadow-2xl border"
        style={{
          background: hudBg,
          borderColor: `${modeColor}55`,
          boxShadow: `0 6px 26px rgba(0,0,0,0.65), 0 0 18px ${modeColor}22`,
        }}
      >
        <img src={logoUrl} alt="Screen Dive" className="w-6 h-6 rounded-lg shrink-0" />
        <div className="flex items-center gap-1 shrink-0">
          <span className="w-2 h-2 rounded-full sd-soft-pulse" style={{ background: modeColor }} />
          <span className="text-[10.5px] font-semibold uppercase tracking-wide" style={{ color: modeColor }}>
            {state?.emergencyStopped ? 'Stopped' : state?.mode || 'Observe'}
          </span>
        </div>

        {state?.liveStream?.connected && (
          <span className="px-1.5 py-0.5 rounded-full bg-[#60f2b0]/15 text-[#60f2b0] text-[9px] font-bold flex items-center gap-1 shrink-0">
            <Radio className="w-2.5 h-2.5" /> LIVE
          </span>
        )}

        <form onSubmit={submitCommand} className="sd-no-drag flex-1 flex items-center gap-1 min-w-0">
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={feedback || 'Prompt, redirect, or Ctrl+M for Voice...'}
            style={{ color: hudText }}
            className="w-full h-7 px-2.5 rounded-full bg-[#0f2138]/90 border border-white/10 text-[11px] placeholder-[#7ca0c4] focus:outline-none focus:border-[#2ce6f5]/60"
          />
          <button
            type="submit"
            title="Run or redirect"
            style={{ color: accentCol }}
            className="w-7 h-7 rounded-full flex items-center justify-center bg-[#2ce6f5]/15 hover:bg-[#2ce6f5]/30 transition cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>

        <button
          onClick={toggleMic}
          title="Unmute/Mute continuous real-time voice (Ctrl+M / Ctrl+Shift+M)"
          className={`sd-no-drag w-7 h-7 rounded-full flex items-center justify-center transition cursor-pointer shrink-0 ${
            state?.voiceActive
              ? state?.voiceSpeaking
                ? 'bg-[#60f2b0]/30 text-[#7dffc4]'
                : 'bg-[#2ce6f5]/25 text-[#2ce6f5]'
              : 'bg-white/5 hover:bg-white/10 text-[#9db6d3]'
          }`}
        >
          {state?.voiceActive ? <Mic className="w-3.5 h-3.5 sd-soft-pulse" /> : <MicOff className="w-3.5 h-3.5" />}
        </button>

        <button
          onClick={toggleNumbers}
          title="Show/Hide control numbers"
          className={`sd-no-drag w-7 h-7 rounded-full flex items-center justify-center transition cursor-pointer shrink-0 ${
            state?.numbersActive ? 'bg-[#2ce6f5]/25 text-[#2ce6f5]' : 'bg-white/5 hover:bg-white/10 text-[#9db6d3]'
          }`}
        >
          <Hash className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={() => window.screenDive.setOverlayVisible(!state?.overlayVisible)}
          title="Toggle desktop overlay"
          className="sd-no-drag w-7 h-7 rounded-full flex items-center justify-center bg-white/5 hover:bg-white/10 text-[#9db6d3] hover:text-white transition cursor-pointer shrink-0"
        >
          {state?.overlayVisible ? <Eye className="w-3.5 h-3.5 text-[#2ce6f5]" /> : <EyeOff className="w-3.5 h-3.5" />}
        </button>

        {state?.assistantRunning && (
          <button
            onClick={() => window.screenDive.assistantPause(!state.assistantPaused)}
            title={state.assistantPaused ? 'Resume' : 'Pause'}
            className="sd-no-drag w-7 h-7 rounded-full flex items-center justify-center bg-white/5 hover:bg-white/10 text-[#2ce6f5] transition cursor-pointer shrink-0"
          >
            {state.assistantPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          </button>
        )}

        <button
          onClick={() => window.screenDive.triggerEmergencyStop('hud_button')}
          title="EMERGENCY STOP (Double Esc or Ctrl+Alt+Shift+Esc)"
          className="sd-no-drag h-7 px-2.5 rounded-full flex items-center gap-1 bg-[#ff4d6d] hover:bg-[#ff3357] text-white text-[10px] font-bold tracking-wider transition cursor-pointer shrink-0"
        >
          <Square className="w-2.5 h-2.5 fill-current" />
          STOP
        </button>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<HudApp />);
