import React, { useEffect, useState } from 'react';
import {
  Download,
  FolderClock,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AuditEntry, SessionRecord } from '../types/screendive';
import { Btn, EmptyState, GlassCard, Pill, SectionHeader } from '../components/ui';

export function SessionsView() {
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [selected, setSelected] = useState<SessionRecord | null>(null);
  const [audits, setAudits] = useState<AuditEntry[]>([]);
  const [tab, setTab] = useState<'sessions' | 'audit'>('sessions');
  const [notice, setNotice] = useState('');

  const load = async () => {
    setSessions(await window.screenDive.listSessions());
    setAudits(await window.screenDive.getAuditLogs());
  };

  useEffect(() => {
    void load();
  }, []);

  const openSession = async (id: string) => {
    setSelected(await window.screenDive.getSession(id));
  };

  const removeSession = async (id: string) => {
    await window.screenDive.deleteSession(id);
    if (selected?.id === id) setSelected(null);
    await load();
  };

  const exportSession = async (id: string) => {
    const res = await window.screenDive.exportSession(id);
    if (res.path) setNotice(`Exported session to ${res.path}`);
  };

  const importSession = async () => {
    const res = await window.screenDive.importSession();
    if (res.session) {
      setNotice(`Imported "${res.session.title}"`);
      await load();
    } else if (res.error) {
      setNotice(`Import failed: ${res.error}`);
    }
  };

  const summarize = async () => {
    if (!selected) return;
    const s = await window.screenDive.generateSessionSummary(selected.id);
    setSelected({ ...selected, summary: s });
    await load();
  };

  return (
    <div className="sd-fade-in h-full flex flex-col gap-4">
      <SectionHeader
        title="Sessions"
        subtitle="Persistent session history, interaction replay, summaries, import/export & security audit logs"
        actions={
          <>
            <div className="flex p-1 rounded-xl bg-[#091628] border border-white/8">
              <button onClick={() => setTab('sessions')} className={`h-7 px-3 rounded-lg text-[11px] font-medium cursor-pointer ${tab === 'sessions' ? 'bg-[#2ce6f5]/18 text-[#5ef0ff]' : 'text-[#8ea7c4]'}`}>
                Sessions ({sessions.length})
              </button>
              <button onClick={() => setTab('audit')} className={`h-7 px-3 rounded-lg text-[11px] font-medium cursor-pointer ${tab === 'audit' ? 'bg-[#2ce6f5]/18 text-[#5ef0ff]' : 'text-[#8ea7c4]'}`}>
                Audit Log ({audits.length})
              </button>
            </div>
            <Btn size="sm" variant="secondary" onClick={importSession}>
              <Upload className="w-3.5 h-3.5" /> Import JSON
            </Btn>
          </>
        }
      />

      {notice && (
        <div className="px-3 py-2 rounded-xl bg-[#0b192c] border border-[#2ce6f5]/25 text-xs text-[#9deef5]">
          {notice}
        </div>
      )}

      {tab === 'sessions' ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-4">
          <GlassCard className="xl:col-span-4 p-3 overflow-y-auto space-y-2">
            {sessions.length === 0 ? (
              <EmptyState
                icon={<FolderClock className="w-6 h-6" />}
                title="No saved sessions yet"
                description="Click 'Ready' in the top bar to start a session, or import a Screen Dive JSON bundle."
              />
            ) : (
              sessions.map((s) => (
                <button
                  key={s.id}
                  onClick={() => openSession(s.id)}
                  className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                    selected?.id === s.id
                      ? 'bg-[#2ce6f5]/14 border-[#2ce6f5]/40'
                      : 'bg-[#071324] border-white/6 hover:border-[#2ce6f5]/28'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white truncate">{s.title}</span>
                    <Pill tone={s.mode === 'control' ? 'amber' : s.mode === 'automate' ? 'mint' : 'cyan'}>{s.mode}</Pill>
                  </div>
                  <div className="text-[10px] text-[#6c87a6] mt-1">
                    {new Date(s.startedAt).toLocaleString()} · {s.events.length} events · {s.screenshots.length} shots
                  </div>
                </button>
              ))
            )}
          </GlassCard>

          <GlassCard className="xl:col-span-8 p-4 flex flex-col min-h-0 gap-3 overflow-y-auto">
            {!selected ? (
              <EmptyState
                icon={<FolderClock className="w-6 h-6" />}
                title="Select a session to inspect"
                description="View interaction timeline, bookmarks, screenshots, AI summaries, or export the session."
              />
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/8">
                  <div>
                    <div className="text-base font-semibold text-white">{selected.title}</div>
                    <div className="text-[11px] text-[#7f98b5]">
                      Started {new Date(selected.startedAt).toLocaleString()}
                      {selected.endedAt ? ` · Ended ${new Date(selected.endedAt).toLocaleString()}` : ' · Active'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Btn size="sm" variant="secondary" onClick={summarize}>
                      <Sparkles className="w-3.5 h-3.5 text-[#2ce6f5]" /> Summarize
                    </Btn>
                    <Btn size="sm" variant="secondary" onClick={() => exportSession(selected.id)}>
                      <Download className="w-3.5 h-3.5" /> Export
                    </Btn>
                    <Btn size="sm" variant="danger" onClick={() => removeSession(selected.id)}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </Btn>
                  </div>
                </div>

                {selected.summary && (
                  <div className="p-3 rounded-xl bg-[#2ce6f5]/8 border border-[#2ce6f5]/25 text-xs text-[#d6f4ff]">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#2ce6f5] mb-1">Summary</div>
                    {selected.summary}
                  </div>
                )}

                {selected.screenshots.length > 0 && (
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
                    {selected.screenshots.map((sh) => (
                      <div key={sh.id} className="rounded-xl overflow-hidden bg-[#050e1c] border border-white/8">
                        {sh.dataUrl && <img src={sh.dataUrl} alt={sh.label} className="w-full aspect-video object-cover" />}
                        <div className="p-2 text-[10.5px] text-[#dcebff] truncate">{sh.label}</div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6cdff0]">
                    Interaction Timeline ({selected.events.length})
                  </div>
                  <div className="space-y-1 font-mono text-[10.5px]">
                    {selected.events.map((ev) => (
                      <div key={ev.id} className="p-2 rounded-lg bg-[#050e1c] border border-white/6 flex items-center gap-2">
                        <span className="text-[#5c7a9c] shrink-0">{new Date(ev.timestamp).toLocaleTimeString()}</span>
                        <span className="text-[#2ce6f5] shrink-0">[{ev.source}]</span>
                        <span className="text-white shrink-0">{ev.action}</span>
                        <span className="text-[#8ea7c4] truncate">{ev.detail}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </GlassCard>
        </div>
      ) : (
        <GlassCard className="flex-1 min-h-0 p-4 flex flex-col gap-2 overflow-y-auto">
          <div className="flex items-center gap-2 text-xs text-[#8ea7c4] mb-1">
            <ShieldCheck className="w-4 h-4 text-[#60f2b0]" />
            Every permission decision, sensitive-window block, emergency stop, and SPARK boundary check is recorded locally.
          </div>
          <div className="space-y-1.5 font-mono text-[11px]">
            {audits.map((a) => (
              <div key={a.id} className="p-2.5 rounded-xl bg-[#050e1c] border border-white/6 flex items-center gap-3">
                <span className="text-[#5c7a9c] shrink-0">{new Date(a.timestamp).toLocaleTimeString()}</span>
                <Pill tone={a.level === 'stop' ? 'danger' : a.level === 'block' ? 'amber' : a.level === 'allow' ? 'mint' : 'cyan'}>
                  {a.level}
                </Pill>
                <span className="text-[#6cdff0] uppercase text-[10px] shrink-0">{a.category}</span>
                <span className="text-[#dcebff]">{a.message}</span>
              </div>
            ))}
          </div>
        </GlassCard>
      )}
    </div>
  );
}
