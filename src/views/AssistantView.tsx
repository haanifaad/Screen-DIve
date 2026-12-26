import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Hash,
  Image as ImageIcon,
  Layers,
  Mic,
  MicOff,
  Pause,
  Play,
  Radio,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  Workflow,
  Zap,
} from 'lucide-react';
import type {
  AiProposedAction,
  AppSnapshotState,
  AssistantMessage,
  NavSection,
} from '../types/screendive';
import { Btn, EmptyState, GlassCard, Pill, SectionHeader } from '../components/ui';

export function AssistantView({
  state,
  pendingPrompt,
  onClearPendingPrompt,
  onNavigate,
}: {
  state: AppSnapshotState | null;
  pendingPrompt: string;
  onClearPendingPrompt: () => void;
  onNavigate: (s: NavSection) => void;
}) {
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [includeShot, setIncludeShot] = useState(true);
  const [speakReplies, setSpeakReplies] = useState(false);
  const [hearing, setHearing] = useState('');
  const [liveLevel, setLiveLevel] = useState(0);
  const [liveSpeaking, setLiveSpeaking] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [lastPrompt, setLastPrompt] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const speakRef = useRef(speakReplies);
  speakRef.current = speakReplies;

  useEffect(() => {
    window.screenDive.assistantHistory().then(setMessages).catch(() => {});
    const offMsg = window.screenDive.onAssistantUpdate((m) => {
      setMessages((prev) => [...prev, m]);
    });
    const offSpeech = window.screenDive.onSpeechEvent((ev) => {
      if (ev.type === 'hypothesized') {
        setHearing(ev.text);
      } else if (ev.type === 'recognized') {
        setHearing('');
      }
    });
    const offVoice = window.screenDive.onVoiceEvent((ev) => {
      if (ev.type === 'level') {
        setLiveLevel(ev.level ?? 0);
        setLiveSpeaking(Boolean(ev.speaking));
      } else if (ev.type === 'heard') {
        setHearing('');
      } else if (ev.type === 'error' && ev.text) {
        setError(ev.text);
      }
    });
    const offLive = window.screenDive.onLiveEvent((ev) => {
      if (ev.kind === 'reply' && ev.text) {
        setMessages((prev) => [
          ...prev,
          {
            id: `live_${Date.now()}`,
            role: 'assistant',
            text: ev.text!,
            timestamp: new Date().toISOString(),
            mode: state?.mode ?? 'observe',
            provider: state?.liveStream.provider || 'live',
            model: state?.liveStream.model || 'stream',
          },
        ]);
        if (speakRef.current) void window.screenDive.speakText(ev.text);
      } else if (ev.kind === 'error' && ev.text) {
        setError(ev.text);
      }
    });
    return () => {
      offMsg();
      offSpeech();
      offVoice();
      offLive();
    };
  }, []);

  useEffect(() => {
    if (pendingPrompt) {
      const p = pendingPrompt;
      onClearPendingPrompt();
      void sendPrompt(p);
    }
  }, [pendingPrompt]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, sending]);

  const sendPrompt = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text) return;
    setError('');
    setLastPrompt(text);

    // If Live Multimodal WebSocket stream is connected, send directly into the live session!
    if (state?.liveStream?.connected) {
      setInput('');
      setMessages((prev) => [
        ...prev,
        { id: `u_${Date.now()}`, role: 'user', text, timestamp: new Date().toISOString(), mode: state.mode },
      ]);
      const inst = await window.screenDive.runInstantCommand(text);
      if (inst.matched) {
        setMessages((prev) => [
          ...prev,
          {
            id: `i_${Date.now()}`,
            role: 'assistant',
            text: inst.error || inst.reply || 'Done',
            timestamp: new Date().toISOString(),
            mode: state.mode,
            provider: 'local-instant',
            model: `${inst.durationMs ?? 1}ms`,
          },
        ]);
        return;
      }
      await window.screenDive.liveSendText(text);
      return;
    }

    // If single-turn AI is currently working, treat input as a Skydive-style LIVE REDIRECTION!
    if (sending) {
      await window.screenDive.assistantRedirect(text);
      setInput('');
      return;
    }

    setInput('');
    setMessages((prev) => [
      ...prev,
      {
        id: `local_${Date.now()}`,
        role: 'user',
        text,
        timestamp: new Date().toISOString(),
        mode: state?.mode ?? 'observe',
      },
    ]);
    setSending(true);
    try {
      const reply = await window.screenDive.assistantSend(text, { includeScreenshot: includeShot });
      setMessages((prev) => [...prev, reply]);
      if (speakRef.current && reply.text) {
        void window.screenDive.speakText(reply.text.slice(0, 320));
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      setError(raw.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, ''));
    } finally {
      setSending(false);
    }
  };

  const execAction = async (msgId: string, action: AiProposedAction) => {
    const res = await window.screenDive.assistantExecuteAction(action);
    setMessages((prev) =>
      prev.map((m) =>
        m.id !== msgId
          ? m
          : {
              ...m,
              actions: m.actions?.map((a) =>
                a.id === action.id ? { ...a, status: res.ok ? 'executed' : 'failed', error: res.error } : a
              ),
            }
      )
    );
  };

  const runAllPending = async (msg: AssistantMessage) => {
    if (!msg.actions) return;
    for (const a of msg.actions) {
      if (a.status === 'pending' || !a.status) {
        await execAction(msg.id, a);
      }
    }
  };

  const toggleVoice = async () => {
    setError('');
    try {
      if (state?.voiceActive) {
        await window.screenDive.voiceSetActive(false);
        setHearing('');
        setLiveLevel(0);
        setLiveSpeaking(false);
      } else {
        await window.screenDive.voiceSetActive(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const toggleLiveStream = async () => {
    setError('');
    try {
      if (state?.liveStream?.connected) {
        await window.screenDive.liveStop();
      } else {
        await window.screenDive.liveStart();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const clearHistory = async () => {
    await window.screenDive.assistantClear();
    setMessages([]);
  };

  const saveRoutineFromSession = async () => {
    const wf = await window.screenDive.saveRecentAsRoutine();
    setNotice(`Saved routine "${wf.name}" (${wf.steps.length} steps) in Workflows.`);
    setTimeout(() => setNotice(''), 3500);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        void toggleVoice();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state?.voiceActive]);

  const liveConnected = Boolean(state?.liveStream?.connected);

  return (
    <div className="sd-fade-in h-full flex flex-col gap-4">
      <SectionHeader
        title="AI Assistant"
        subtitle="Instant local grammar, offline Windows voice, live multimodal stream & visual overlay teaching"
        actions={
          <>
            <Pill tone={liveConnected ? 'mint' : 'cyan'} dot>
              {liveConnected
                ? `LIVE · ${state?.liveStream.framesSent ?? 0} frames`
                : `${state?.settings.ai.provider}:${state?.settings.ai.model}`}
            </Pill>
            <Btn size="sm" variant={liveConnected ? 'danger' : 'mint'} onClick={toggleLiveStream}>
              <Radio className="w-3.5 h-3.5" />
              {liveConnected ? 'Stop Live Stream' : 'Start Live Stream'}
            </Btn>
            <Btn
              size="sm"
              variant={state?.numbersActive ? 'primary' : 'secondary'}
              onClick={() => (state?.numbersActive ? window.screenDive.hideNumbers() : window.screenDive.showNumbers())}
            >
              <Hash className="w-3.5 h-3.5" />
              {state?.numbersActive ? 'Hide #' : 'Show #'}
            </Btn>
            <Btn size="sm" variant="secondary" onClick={saveRoutineFromSession} title="Save what we just did as a replayable workflow">
              <Workflow className="w-3.5 h-3.5 text-[#60f2b0]" /> Save Routine
            </Btn>
            <Btn size="sm" variant="secondary" onClick={() => onNavigate('settings')}>
              Model
            </Btn>
            <Btn size="sm" variant="ghost" onClick={clearHistory}>
              <Trash2 className="w-3.5 h-3.5" />
            </Btn>
          </>
        }
      />

      <GlassCard className="flex-1 min-h-0 flex flex-col p-4">
        <div ref={scrollRef} className="flex-1 overflow-y-auto space-y-4 pr-2">
          {messages.length === 0 ? (
            <EmptyState
              icon={<Bot className="w-6 h-6" />}
              title="See. Control. Interact."
              description="Try instant local commands (zero model latency!) like 'show numbers', 'label Look here', 'open notepad', or ask your AI to explain and highlight elements on your desktop."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  {[
                    'show numbers',
                    'label Screen Dive Ready',
                    'Explain what is currently on my screen',
                    'Are there any errors visible right now?',
                    'open notepad',
                  ].map((s) => (
                    <button
                      key={s}
                      onClick={() => sendPrompt(s)}
                      className="px-3 py-1.5 rounded-full bg-[#0d1f36] hover:bg-[#143052] border border-[#2ce6f5]/25 text-xs text-[#cde8ff] cursor-pointer transition"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              }
            />
          ) : (
            messages.map((m) => (
              <div key={m.id} className={`flex ${m.role === 'user' || m.role === 'redirect' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[82%] rounded-2xl px-4 py-3 text-xs leading-relaxed border ${
                    m.role === 'user'
                      ? 'bg-[#2ce6f5]/16 border-[#2ce6f5]/35 text-white'
                      : m.role === 'redirect'
                      ? 'bg-[#ff9f43]/16 border-[#ff9f43]/40 text-[#ffe1bf]'
                      : 'bg-[#081628] border-white/10 text-[#e4f0ff]'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1 text-[10px] uppercase tracking-wider text-[#7f98b5]">
                    {m.role === 'redirect' ? (
                      <span className="text-[#ffb870] font-semibold">Live Redirect</span>
                    ) : m.role === 'user' ? (
                      <span>You · {m.mode}</span>
                    ) : m.provider === 'local-instant' || m.provider === 'voice-instant' || m.provider === 'ollama-offload' ? (
                      <span className="text-[#60f2b0] font-semibold flex items-center gap-1">
                        <Zap className="w-3 h-3" /> {m.provider === 'ollama-offload' ? 'Local Offload' : 'Instant Local'} · {m.model}
                      </span>
                    ) : (
                      <span className="text-[#2ce6f5] font-semibold flex items-center gap-1">
                        <Sparkles className="w-3 h-3" /> Screen Dive {m.model ? `· ${m.model}` : ''}
                      </span>
                    )}
                  </div>

                  <div className="whitespace-pre-wrap">{m.text}</div>

                  {m.plan && m.plan.length > 0 && (
                    <div className="mt-2.5 pt-2 border-t border-white/8 space-y-1">
                      <div className="text-[10px] font-semibold text-[#6cdff0] uppercase">Plan</div>
                      {m.plan.map((st, idx) => (
                        <div key={idx} className="text-[11px] text-[#aac4df] flex gap-1.5">
                          <span className="text-[#2ce6f5] font-mono">{idx + 1}.</span>
                          {st}
                        </div>
                      ))}
                    </div>
                  )}

                  {m.annotations && m.annotations.length > 0 && (
                    <div className="mt-2.5 flex items-center gap-2">
                      <Pill tone="cyan">
                        <Layers className="w-3 h-3" />
                        {m.annotations.length} overlay callout{m.annotations.length > 1 ? 's' : ''} shown
                      </Pill>
                      <button
                        onClick={() => window.screenDive.pushOverlayAnnotations(m.annotations!, true)}
                        className="text-[11px] text-[#2ce6f5] hover:underline cursor-pointer"
                      >
                        Re-show
                      </button>
                    </div>
                  )}

                  {m.actions && m.actions.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-white/8 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="text-[10px] font-semibold text-[#ffb870] uppercase">
                          Actions {m.turnNumber ? `· Step ${m.turnNumber}` : ''}
                        </div>
                        {m.actions.some((a) => a.status === 'pending' || !a.status) && (
                          <Btn size="sm" variant="amber" onClick={() => runAllPending(m)}>
                            <Play className="w-3 h-3" /> Run All Pending
                          </Btn>
                        )}
                      </div>
                      {m.actions.map((a) => (
                        <div
                          key={a.id}
                          className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[#0c1d34] border border-white/8"
                        >
                          <div className="min-w-0">
                            <div className="text-[11.5px] font-medium text-white truncate">{a.label}</div>
                            <div className="text-[10px] font-mono text-[#6c87a6] truncate">
                              {a.type} {JSON.stringify(a.params)}
                            </div>
                            {a.error && <div className="text-[10px] text-[#ff7d95] mt-0.5">{a.error}</div>}
                          </div>
                          {a.status === 'executed' ? (
                            <Pill tone="mint">
                              <Check className="w-3 h-3" /> Done
                            </Pill>
                          ) : a.status === 'failed' ? (
                            <Pill tone="danger">Failed</Pill>
                          ) : (
                            <Btn size="sm" variant="amber" onClick={() => execAction(m.id, a)}>
                              <Zap className="w-3 h-3" /> Run
                            </Btn>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}

          {hearing && (
            <div className="flex items-center gap-2 text-xs text-[#60f2b0] px-2">
              <Mic className="w-3.5 h-3.5 sd-soft-pulse" />
              Hearing offline: &ldquo;{hearing}&rdquo;
            </div>
          )}

          {sending && state?.assistantPaused && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#ff9f43]/14 border border-[#ff9f43]/35 text-xs text-[#ffd2a3]">
              <span>Paused (user input or pause toggled). Click ▶ Resume or Stop.</span>
              <div className="flex gap-1.5">
                <Btn size="sm" variant="amber" onClick={() => window.screenDive.assistantPause(false)}>
                  <Play className="w-3 h-3" /> Resume
                </Btn>
                <Btn size="sm" variant="danger" onClick={() => window.screenDive.assistantStop()}>
                  Stop
                </Btn>
              </div>
            </div>
          )}

          {sending && !state?.assistantPaused && (
            <div className="flex items-center gap-2 text-xs text-[#2ce6f5] px-2">
              <span className="w-2 h-2 rounded-full bg-[#2ce6f5] sd-soft-pulse" />
              Analyzing live desktop &amp; running steps... (Type below to redirect live!)
            </div>
          )}
        </div>

        {notice && (
          <div className="mt-2 p-2.5 rounded-xl bg-[#60f2b0]/12 border border-[#60f2b0]/35 text-[11px] text-[#9ff7cf] flex items-center justify-between gap-2">
            <span>{notice}</span>
            <Btn size="sm" variant="secondary" onClick={() => onNavigate('workflows')}>Open Workflows</Btn>
          </div>
        )}

        {error && (
          <div className="mt-2 p-2.5 rounded-xl bg-[#ff4d6d]/12 border border-[#ff4d6d]/35 text-[11px] text-[#ff9bb0] flex items-center justify-between gap-2">
            <span>{error}</span>
            {lastPrompt && !sending && (
              <Btn size="sm" variant="secondary" onClick={() => sendPrompt(lastPrompt)}>
                Retry
              </Btn>
            )}
          </div>
        )}

        {state?.voiceActive && (
          <div
            className={`mt-2 px-3.5 py-2 rounded-xl border flex items-center justify-between gap-3 ${
              state.voiceOsMuted
                ? 'bg-[#ff9f43]/14 border-[#ff9f43]/50'
                : 'bg-[#071a2b] border-[#2ce6f5]/35'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex items-end gap-[2.5px] h-4 shrink-0">
                {[0.5, 1.0, 0.85, 0.55].map((mult, idx) => (
                  <div
                    key={idx}
                    className="w-[3px] rounded-full transition-all duration-75"
                    style={{
                      height: `${Math.max(3, Math.round((liveSpeaking ? Math.max(0.25, liveLevel * mult) : 0.18) * 16))}px`,
                      background: state.voiceOsMuted ? '#ff9f43' : liveSpeaking ? '#60f2b0' : '#2ce6f5',
                    }}
                  />
                ))}
              </div>
              <div className="text-[11px] truncate">
                <span className={`font-semibold ${state.voiceOsMuted ? 'text-[#ffbe7e]' : liveSpeaking ? 'text-[#60f2b0]' : 'text-[#5ef0ff]'}`}>
                  {state.voiceOsMuted ? 'Windows Microphone Is Muted' : liveSpeaking ? 'Hearing you...' : state.voiceStatus || 'Continuous Voice ON'}
                </span>
                <span className="text-[#9bb4cf] ml-2">
                  {state.voiceOsMuted
                    ? 'Your PC mic is muted at the OS/hardware level — click Unmute Windows Mic or press your mic key.'
                    : `Just keep talking — no Send or Finish button needed (${state.voiceEngine === 'live-ws' ? 'Live Audio Stream' : state.voiceEngine === 'offline-sapi' ? 'Offline Voice' : 'Real-Time Native Audio'})`}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {state.voiceOsMuted && (
                <Btn
                  size="sm"
                  variant="amber"
                  onClick={async () => {
                    setError('');
                    const r = await window.screenDive.unmuteWindowsMic();
                    if (!r.ok) setError(r.error || 'Could not unmute Windows mic — press your laptop mic mute key.');
                  }}
                >
                  Unmute Windows Mic
                </Btn>
              )}
              <Btn size="sm" variant="danger" onClick={toggleVoice}>
                <MicOff className="w-3 h-3" /> Mute
              </Btn>
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendPrompt();
          }}
          className="mt-3 pt-3 border-t border-white/8 flex items-center gap-2"
        >
          <button
            type="button"
            onClick={toggleVoice}
            title="Unmute/Mute continuous real-time voice (Ctrl+M / Ctrl+Shift+M)"
            className={`w-10 h-10 rounded-xl flex items-center justify-center border transition cursor-pointer shrink-0 ${
              state?.voiceActive
                ? liveSpeaking
                  ? 'bg-[#60f2b0]/22 border-[#60f2b0]/60 text-[#60f2b0]'
                  : 'bg-[#2ce6f5]/20 border-[#2ce6f5]/50 text-[#2ce6f5]'
                : 'bg-[#091628] border-white/10 text-[#8ea7c4] hover:text-white'
            }`}
          >
            {state?.voiceActive ? <Mic className="w-4 h-4 sd-soft-pulse" /> : <MicOff className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setSpeakReplies((v) => !v)}
            title="Speak replies aloud offline (Windows TTS)"
            className={`w-10 h-10 rounded-xl flex items-center justify-center border transition cursor-pointer shrink-0 ${
              speakReplies
                ? 'bg-[#60f2b0]/16 border-[#60f2b0]/40 text-[#60f2b0]'
                : 'bg-[#091628] border-white/10 text-[#6c87a6] hover:text-white'
            }`}
          >
            {speakReplies ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setIncludeShot((v) => !v)}
            title="Include screenshot when vision model is enabled"
            className={`w-10 h-10 rounded-xl flex items-center justify-center border transition cursor-pointer shrink-0 ${
              includeShot
                ? 'bg-[#2ce6f5]/14 border-[#2ce6f5]/35 text-[#2ce6f5]'
                : 'bg-[#091628] border-white/10 text-[#6c87a6]'
            }`}
          >
            <ImageIcon className="w-4 h-4" />
          </button>

          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              liveConnected
                ? 'Speak or type into the live continuous stream (Ctrl+M switches Voice/Text)...'
                : sending
                ? 'Type a live redirection while Screen Dive is working...'
                : 'Instant command (show numbers, draw grid, save routine) or ask AI (Ctrl+M Voice/Text)...'
            }
            className="flex-1 h-10 px-3.5 rounded-xl bg-[#050e1c] border border-[#2ce6f5]/24 text-xs text-white placeholder-[#5c7899] focus:outline-none focus:border-[#2ce6f5]"
          />

          {sending && (
            <>
              <Btn size="md" variant="secondary" onClick={() => window.screenDive.assistantPause(!state?.assistantPaused)}>
                {state?.assistantPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              </Btn>
              <Btn size="md" variant="danger" onClick={() => window.screenDive.assistantStop()}>
                <Square className="w-3.5 h-3.5 fill-current" />
              </Btn>
            </>
          )}

          <Btn type="submit" variant="primary" size="md" disabled={!input.trim()}>
            <Send className="w-3.5 h-3.5" />
            {sending ? 'Redirect' : 'Send'}
          </Btn>
        </form>
      </GlassCard>
    </div>
  );
}
