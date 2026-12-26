import React, { useEffect, useState } from 'react';
import {
  Crosshair,
  Diff,
  Layers,
  ScanText,
  Terminal,
  Trash2,
} from 'lucide-react';
import type {
  AppSnapshotState,
  ChangeResult,
  InteractionEvent,
  LogEntry,
  OcrResult,
  PixelInfo,
  UiaElement,
} from '../types/screendive';
import { Btn, GlassCard, Pill, SectionHeader } from '../components/ui';

type Tab = 'uia' | 'coords' | 'ocr' | 'compare' | 'events' | 'console';

function UiaNodeView({ node, depth = 0, onHighlight }: { node: UiaElement; depth?: number; onHighlight: (el: UiaElement) => void }) {
  const [open, setOpen] = useState(depth < 2);
  const hasKids = node.children && node.children.length > 0;
  return (
    <div style={{ marginLeft: depth * 12 }} className="text-[11px]">
      <div className="flex items-center gap-1.5 py-1 px-2 rounded-md hover:bg-white/6">
        <button onClick={() => hasKids && setOpen(!open)} className="w-4 text-[#6c87a6] cursor-pointer">
          {hasKids ? (open ? '▾' : '▸') : '·'}
        </button>
        <span className="text-[#2ce6f5] font-mono text-[10px]">{node.controlType}</span>
        <span className="text-white truncate">{node.name || '(unnamed)'}</span>
        {node.isPassword && <Pill tone="danger">PASSWORD</Pill>}
        {node.automationId && <span className="text-[#6c87a6] font-mono text-[10px] truncate">#{node.automationId}</span>}
        <button
          onClick={() => onHighlight(node)}
          className="ml-auto text-[10px] text-[#6cdff0] hover:underline shrink-0 cursor-pointer"
        >
          Highlight
        </button>
      </div>
      {open && hasKids && node.children!.map((c, i) => <UiaNodeView key={i} node={c} depth={depth + 1} onHighlight={onHighlight} />)}
    </div>
  );
}

export function InspectorView({ state }: { state: AppSnapshotState | null }) {
  const [tab, setTab] = useState<Tab>('uia');
  const [tree, setTree] = useState<{ root: UiaElement; nodeCount: number } | null>(null);
  const [pixel, setPixel] = useState<PixelInfo | null>(null);
  const [hoveredEl, setHoveredEl] = useState<UiaElement | null>(null);
  const [ocr, setOcr] = useState<OcrResult | null>(null);
  const [shotA, setShotA] = useState('');
  const [shotB, setShotB] = useState('');
  const [diff, setDiff] = useState<ChangeResult | null>(null);
  const [events, setEvents] = useState<InteractionEvent[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [cmd, setCmd] = useState('');
  const [consoleOut, setConsoleOut] = useState<Array<{ cmd: string; out: string; ok: boolean }>>([]);

  useEffect(() => {
    window.screenDive.getEvents().then(setEvents).catch(() => {});
    window.screenDive.getLogs().then(setLogs).catch(() => {});
    const offEv = window.screenDive.onEventAdded((ev) => setEvents((p) => [ev, ...p].slice(0, 200)));
    const offLog = window.screenDive.onLogAdded((l) => setLogs((p) => [l, ...p].slice(0, 200)));
    return () => {
      offEv();
      offLog();
    };
  }, []);

  useEffect(() => {
    if (tab !== 'coords') return;
    const t = setInterval(async () => {
      try {
        const px = await window.screenDive.getPixelInfo();
        setPixel(px);
        setHoveredEl(await window.screenDive.uiaElementAt(px.x, px.y));
      } catch {
        // skip
      }
    }, 500);
    return () => clearInterval(t);
  }, [tab]);

  const highlightElement = (el: UiaElement) => {
    void window.screenDive.pushOverlayAnnotations(
      [
        {
          id: `uia_${Date.now()}`,
          kind: 'box',
          x: el.bounds.x,
          y: el.bounds.y,
          width: Math.max(12, el.bounds.width),
          height: Math.max(12, el.bounds.height),
          label: `${el.controlType}: ${el.name}`.slice(0, 32),
          color: '#2ce6f5',
          expiresAt: Date.now() + 5000,
        },
      ],
      true
    );
  };

  const captureSlot = async (slot: 'A' | 'B') => {
    const cap = await window.screenDive.captureScreen({
      monitorIndex: state?.activeMonitorIndex ?? 0,
      maxWidth: 1024,
      format: 'jpeg',
      quality: 80,
    });
    if (cap.redacted) return;
    if (slot === 'A') setShotA(cap.dataUrl);
    else setShotB(cap.dataUrl);
  };

  const runDiff = async () => {
    if (!shotA || !shotB) return;
    setDiff(await window.screenDive.compareImages(shotA, shotB, 14));
  };

  const runConsole = async (e: React.FormEvent) => {
    e.preventDefault();
    const c = cmd.trim();
    if (!c) return;
    setCmd('');
    const r = await window.screenDive.runConsoleCommand(c);
    setConsoleOut((p) => [...p, { cmd: c, out: r.output, ok: r.ok }]);
  };

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'uia', label: 'UI Tree' },
    { id: 'coords', label: 'Coordinate & Pixel' },
    { id: 'ocr', label: 'OCR Debugger' },
    { id: 'compare', label: 'Screenshot Diff' },
    { id: 'events', label: 'Events & Logs' },
    { id: 'console', label: 'Dev Console' },
  ];

  return (
    <div className="sd-fade-in h-full flex flex-col gap-4">
      <SectionHeader
        title="Inspector"
        subtitle="Developer tooling: Windows UI Automation tree, pixel magnifier, OCR debug, screenshot diff & console"
        actions={
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#091628] border border-white/8">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`h-7 px-3 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                  tab === t.id ? 'bg-[#2ce6f5]/18 text-[#5ef0ff]' : 'text-[#8ea7c4] hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        }
      />

      {tab === 'uia' && (
        <GlassCard className="flex-1 min-h-0 p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="text-xs text-[#9eb4cc]">
              {tree ? `Scanned ${tree.nodeCount} UI Automation nodes from active window` : 'Scan the foreground window Accessibility Tree (password fields automatically redacted).'}
            </div>
            <div className="flex gap-2">
              <Btn size="sm" variant="secondary" onClick={() => window.screenDive.clearOverlayAnnotations()}>
                <Layers className="w-3.5 h-3.5" /> Clear Overlay
              </Btn>
              <Btn size="sm" variant="primary" onClick={async () => setTree(await window.screenDive.uiaTree(undefined, 4, 160))}>
                Scan Active Tree
              </Btn>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto rounded-xl bg-[#050e1c] border border-white/6 p-2">
            {tree?.root ? (
              <UiaNodeView node={tree.root} onHighlight={highlightElement} />
            ) : (
              <div className="text-xs text-[#6c87a6] py-12 text-center">Click &ldquo;Scan Active Tree&rdquo; to inspect live Windows UI Automation elements.</div>
            )}
          </div>
        </GlassCard>
      )}

      {tab === 'coords' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <GlassCard className="p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Crosshair className="w-4 h-4 text-[#2ce6f5]" /> Live Cursor &amp; Color Loupe
            </div>
            {pixel && (
              <div className="flex items-center gap-4">
                <div className="grid grid-cols-11 gap-px p-1 rounded-xl bg-[#040a14] border border-[#2ce6f5]/30">
                  {pixel.patch.flatMap((row, r) =>
                    row.map((hex, c) => (
                      <div
                        key={`${r}-${c}`}
                        className={`w-3.5 h-3.5 ${r === 5 && c === 5 ? 'ring-2 ring-[#2ce6f5] z-10' : ''}`}
                        style={{ background: hex }}
                      />
                    ))
                  )}
                </div>
                <div className="space-y-2 text-xs">
                  <div className="font-mono text-white text-base">
                    ({pixel.x}, {pixel.y})
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-md border border-white/20" style={{ background: pixel.hex }} />
                    <span className="font-mono text-[#9deef5]">{pixel.hex}</span>
                  </div>
                  <div className="font-mono text-[11px] text-[#7f98b5]">
                    RGB({pixel.rgb.r}, {pixel.rgb.g}, {pixel.rgb.b})
                  </div>
                </div>
              </div>
            )}
          </GlassCard>

          <GlassCard className="p-4 space-y-2">
            <div className="text-sm font-semibold text-white">Element Under Cursor (UIA)</div>
            {hoveredEl ? (
              <pre className="p-3 rounded-xl bg-[#050e1c] border border-white/8 text-[11px] font-mono text-[#b8dcf7] overflow-auto max-h-64">
                {JSON.stringify(hoveredEl, null, 2)}
              </pre>
            ) : (
              <div className="text-xs text-[#6c87a6]">Move cursor over any desktop element...</div>
            )}
          </GlassCard>
        </div>
      )}

      {tab === 'ocr' && (
        <GlassCard className="flex-1 min-h-0 p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="text-xs text-[#9eb4cc]">
              {ocr ? `${ocr.lineCount ?? 0} lines · ${ocr.durationMs ?? 0}ms · ${ocr.language}` : 'Inspect raw offline Windows.Media.Ocr output and word bounding boxes.'}
            </div>
            <Btn size="sm" variant="primary" onClick={async () => setOcr(await window.screenDive.ocrScreen({ monitorIndex: state?.activeMonitorIndex ?? 0 }))}>
              <ScanText className="w-3.5 h-3.5" /> Run OCR Scan
            </Btn>
          </div>
          <pre className="flex-1 overflow-auto p-3 rounded-xl bg-[#050e1c] border border-white/8 text-[11px] font-mono text-[#b8dcf7]">
            {ocr ? JSON.stringify(ocr, null, 2) : 'No OCR scan run yet.'}
          </pre>
        </GlassCard>
      )}

      {tab === 'compare' && (
        <GlassCard className="flex-1 min-h-0 p-4 flex flex-col gap-3 overflow-y-auto">
          <div className="flex flex-wrap items-center gap-2">
            <Btn size="sm" variant="secondary" onClick={() => captureSlot('A')}>Capture State A</Btn>
            <Btn size="sm" variant="secondary" onClick={() => captureSlot('B')}>Capture State B</Btn>
            <Btn size="sm" variant="primary" disabled={!shotA || !shotB} onClick={runDiff}>
              <Diff className="w-3.5 h-3.5" /> Compare States
            </Btn>
            {diff && (
              <Pill tone={diff.changePercent > 5 ? 'amber' : 'mint'}>
                Changed: {diff.changePercent}% ({diff.changedRegions.length} regions)
              </Pill>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {[['State A', shotA], ['State B', shotB], ['Visual Diff Heatmap', diff?.diffImage || '']].map(([lbl, src]) => (
              <div key={lbl} className="rounded-xl bg-[#050e1c] border border-white/8 overflow-hidden">
                <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#6cdff0] border-b border-white/6">{lbl}</div>
                <div className="aspect-video flex items-center justify-center p-1">
                  {src ? <img src={src} alt={lbl} className="max-w-full max-h-full rounded" /> : <span className="text-[11px] text-[#5c7a9c]">Empty</span>}
                </div>
              </div>
            ))}
          </div>
        </GlassCard>
      )}

      {tab === 'events' && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <GlassCard className="p-4 flex flex-col min-h-0">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#6cdff0]">Interaction Events ({events.length})</span>
              <Btn size="sm" variant="ghost" onClick={() => { void window.screenDive.clearEvents(); setEvents([]); }}><Trash2 className="w-3.5 h-3.5" /></Btn>
            </div>
            <div className="flex-1 overflow-y-auto space-y-1.5 font-mono text-[10.5px]">
              {events.map((e) => (
                <div key={e.id} className="p-2 rounded-lg bg-[#050e1c] border border-white/6">
                  <span className="text-[#2ce6f5]">[{e.source}]</span> <span className="text-white">{e.action}</span>{' '}
                  <span className="text-[#7f98b5]">{e.detail}</span>
                </div>
              ))}
            </div>
          </GlassCard>
          <GlassCard className="p-4 flex flex-col min-h-0">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#6cdff0]">Execution Logs ({logs.length})</span>
              <Btn size="sm" variant="ghost" onClick={() => { void window.screenDive.clearLogs(); setLogs([]); }}><Trash2 className="w-3.5 h-3.5" /></Btn>
            </div>
            <div className="flex-1 overflow-y-auto space-y-1.5 font-mono text-[10.5px]">
              {logs.map((l) => (
                <div key={l.id} className="p-2 rounded-lg bg-[#050e1c] border border-white/6">
                  <span className={l.level === 'error' ? 'text-[#ff4d6d]' : l.level === 'warn' ? 'text-[#ff9f43]' : 'text-[#60f2b0]'}>[{l.level}]</span>{' '}
                  <span className="text-[#6c87a6]">{l.scope}:</span> <span className="text-[#dcebff]">{l.message}</span>
                </div>
              ))}
            </div>
          </GlassCard>
        </div>
      )}

      {tab === 'console' && (
        <GlassCard className="flex-1 min-h-0 p-4 flex flex-col gap-3">
          <div className="flex-1 overflow-y-auto rounded-xl bg-[#040a14] border border-white/8 p-3 font-mono text-[11px] space-y-2">
            <div className="text-[#5c7a9c]">Screen Dive Developer Console — type &apos;help&apos; for commands.</div>
            {consoleOut.map((item, i) => (
              <div key={i}>
                <div className="text-[#2ce6f5]">&gt; {item.cmd}</div>
                <pre className={`whitespace-pre-wrap mt-0.5 ${item.ok ? 'text-[#d2e8ff]' : 'text-[#ff7d95]'}`}>{item.out}</pre>
              </div>
            ))}
          </div>
          <form onSubmit={runConsole} className="flex gap-2">
            <div className="flex items-center px-3 rounded-xl bg-[#050e1c] border border-[#2ce6f5]/25 flex-1">
              <Terminal className="w-3.5 h-3.5 text-[#2ce6f5] mr-2" />
              <input
                value={cmd}
                onChange={(e) => setCmd(e.target.value)}
                placeholder="help | ping | monitors | windows | active | cursor | ocr | status | spark"
                className="flex-1 h-9 bg-transparent text-xs font-mono text-white focus:outline-none"
              />
            </div>
            <Btn type="submit" variant="primary" size="md">Execute</Btn>
          </form>
        </GlassCard>
      )}
    </div>
  );
}
