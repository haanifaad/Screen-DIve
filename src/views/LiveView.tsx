import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  Camera,
  Eye,
  Layers,
  MousePointerClick,
  Pause,
  Play,
  ScanText,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AppSnapshotState,
  Bounds,
  CaptureResult,
  ChangeResult,
  OcrResult,
  VisualElement,
} from '../types/screendive';
import { Btn, GlassCard, Pill, SectionHeader } from '../components/ui';

interface WatchItem {
  id: string;
  time: string;
  kind: 'change' | 'window' | 'dialog';
  text: string;
}

export function LiveView({
  state,
  onAnnotateCapture,
}: {
  state: AppSnapshotState | null;
  onAnnotateCapture: (cap: CaptureResult) => void;
}) {
  const [streaming, setStreaming] = useState(true);
  const [fps, setFps] = useState(4);
  const [frame, setFrame] = useState<CaptureResult | null>(null);
  const [showOcrBoxes, setShowOcrBoxes] = useState(false);
  const [showVisualBoxes, setShowVisualBoxes] = useState(false);
  const [showChanges, setShowChanges] = useState(true);
  const [clickInteractive, setClickInteractive] = useState(false);
  const [ocr, setOcr] = useState<OcrResult | null>(null);
  const [visuals, setVisuals] = useState<VisualElement[]>([]);
  const [change, setChange] = useState<ChangeResult | null>(null);
  const [dialogs, setDialogs] = useState<Array<{ hwnd: string; title: string; className: string; bounds: Bounds }>>([]);
  const [watchFeed, setWatchFeed] = useState<WatchItem[]>([]);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [rightTab, setRightTab] = useState<'ocr' | 'watch'>('ocr');
  const timerRef = useRef<number | null>(null);
  const lastWinRef = useRef('');
  const lastDialogRef = useRef('');

  const monIdx = state?.activeMonitorIndex ?? 0;

  const pushWatch = (kind: WatchItem['kind'], text: string) => {
    setWatchFeed((prev) => [{ id: `${Date.now()}_${Math.random()}`, time: new Date().toLocaleTimeString(), kind, text }, ...prev].slice(0, 40));
  };

  useEffect(() => {
    const curTitle = state?.activeWindow ? `${state.activeWindow.processName}: ${state.activeWindow.title}` : '';
    if (curTitle && curTitle !== lastWinRef.current) {
      lastWinRef.current = curTitle;
      pushWatch('window', `Focused ${curTitle}`);
    }
  }, [state?.activeWindow?.hwnd, state?.activeWindow?.title]);

  useEffect(() => {
    if (!streaming) return;
    let active = true;
    let tickCount = 0;
    const tick = async () => {
      try {
        const cap = await window.screenDive.captureScreen({
          monitorIndex: monIdx,
          maxWidth: 1440,
          format: 'jpeg',
          quality: 75,
        });
        if (!active) return;
        setFrame(cap);
        if (showChanges) {
          const ch = await window.screenDive.detectChange({ monitorIndex: monIdx, threshold: 20 });
          if (active) {
            setChange(ch);
            if (!ch.baselineSet && ch.changePercent >= 6) {
              pushWatch('change', `Screen changed ${ch.changePercent}% (${ch.changedRegions.length} region${ch.changedRegions.length === 1 ? '' : 's'})`);
            }
          }
        }
        tickCount++;
        if (tickCount % 5 === 0) {
          const dlgs = await window.screenDive.detectDialogs();
          if (active) {
            setDialogs(dlgs);
            const sig = dlgs.map((d) => d.title).join('|');
            if (sig && sig !== lastDialogRef.current) {
              lastDialogRef.current = sig;
              pushWatch('dialog', `Dialog/Pop-up spotted: ${dlgs[0].title}`);
            }
          }
        }
      } catch {
        // skip transient capture error
      }
      if (active) {
        timerRef.current = window.setTimeout(tick, Math.max(120, Math.round(1000 / fps)));
      }
    };
    void tick();
    return () => {
      active = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [streaming, fps, monIdx, showChanges]);

  const runOcr = async () => {
    setOcrBusy(true);
    try {
      const res = await window.screenDive.ocrScreen({ monitorIndex: monIdx });
      setOcr(res);
      setShowOcrBoxes(true);
      setRightTab('ocr');
    } finally {
      setOcrBusy(false);
    }
  };

  const runVisualDetect = async () => {
    const res = await window.screenDive.detectVisualElements(monIdx);
    setVisuals(res);
    setShowVisualBoxes(true);
  };

  const projectToOverlay = async () => {
    if (ocr && ocr.lines.length > 0) {
      await window.screenDive.pushOverlayAnnotations(
        ocr.lines.slice(0, 14).map((l, i) => ({
          id: `ocr_${i}_${Date.now()}`,
          kind: 'box',
          x: l.bounds.x,
          y: l.bounds.y,
          width: l.bounds.width,
          height: l.bounds.height,
          label: l.text.slice(0, 26),
          color: '#2ce6f5',
          expiresAt: Date.now() + 7000,
        })),
        true
      );
    } else if (visuals.length > 0) {
      await window.screenDive.pushOverlayAnnotations(
        visuals.slice(0, 14).map((v, i) => ({
          id: `vis_${i}_${Date.now()}`,
          kind: 'box',
          x: v.x,
          y: v.y,
          width: v.width,
          height: v.height,
          color: '#60f2b0',
          expiresAt: Date.now() + 7000,
        })),
        true
      );
    }
  };

  const handleImageClick = async (e: React.MouseEvent<HTMLImageElement>) => {
    if (!frame) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / rect.width;
    const ry = (e.clientY - rect.top) / rect.height;
    const px = Math.round(capBounds.x + rx * capBounds.width);
    const py = Math.round(capBounds.y + ry * capBounds.height);

    const el = await window.screenDive.uiaElementAt(px, py);
    await window.screenDive.pushOverlayAnnotations(
      [
        {
          id: `live_pick_${Date.now()}`,
          kind: 'box',
          x: el?.bounds.width ? el.bounds.x : px - 30,
          y: el?.bounds.height ? el.bounds.y : py - 18,
          width: el?.bounds.width || 60,
          height: el?.bounds.height || 36,
          label: el?.name ? `${el.controlType}: ${el.name}` : `(${px}, ${py})`,
          color: '#2ce6f5',
          expiresAt: Date.now() + 5000,
        },
      ],
      true
    );

    if (clickInteractive && state?.mode !== 'observe') {
      await window.screenDive.mouseClick(px, py, 'left', false, true);
    }
  };

  const capBounds = frame?.captureBounds || { x: 0, y: 0, width: 1920, height: 1080 };

  const boxStyle = (x: number, y: number, w: number, h: number): React.CSSProperties => ({
    left: `${((x - capBounds.x) / capBounds.width) * 100}%`,
    top: `${((y - capBounds.y) / capBounds.height) * 100}%`,
    width: `${(w / capBounds.width) * 100}%`,
    height: `${(h / capBounds.height) * 100}%`,
  });

  return (
    <div className="sd-fade-in h-full flex flex-col gap-4">
      <SectionHeader
        title="Live View"
        subtitle="Real-time screen watch, dialog detector, offline OCR, UI regions & interactive desktop overlay"
        actions={
          <>
            <select
              value={fps}
              onChange={(e) => setFps(Number(e.target.value))}
              className="h-7 px-2 rounded-lg bg-[#0b192c] border border-[#2ce6f5]/25 text-[11px] text-white"
            >
              <option value={1}>1 FPS</option>
              <option value={2}>2 FPS</option>
              <option value={4}>4 FPS</option>
              <option value={8}>8 FPS</option>
            </select>
            <Btn size="sm" variant={streaming ? 'secondary' : 'primary'} onClick={() => setStreaming((s) => !s)}>
              {streaming ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {streaming ? 'Pause Stream' : 'Resume Stream'}
            </Btn>
            <Btn size="sm" variant="secondary" onClick={runOcr} disabled={ocrBusy}>
              <ScanText className="w-3.5 h-3.5 text-[#2ce6f5]" />
              {ocrBusy ? 'Scanning...' : 'Scan OCR'}
            </Btn>
            <Btn size="sm" variant="secondary" onClick={runVisualDetect}>
              <Sparkles className="w-3.5 h-3.5 text-[#60f2b0]" />
              Detect Regions
            </Btn>
            <Btn size="sm" variant="secondary" onClick={projectToOverlay} disabled={!ocr && visuals.length === 0}>
              <Layers className="w-3.5 h-3.5" /> Project to Overlay
            </Btn>
            <Btn
              size="sm"
              variant="primary"
              disabled={!frame || Boolean(frame.redacted)}
              onClick={() => frame && onAnnotateCapture(frame)}
            >
              <Camera className="w-3.5 h-3.5" /> Annotate Frame
            </Btn>
          </>
        }
      />

      <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-4">
        <GlassCard className="xl:col-span-9 p-3 flex flex-col gap-2 min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2 text-[11px]">
              <Pill tone={streaming ? 'mint' : 'slate'} dot>
                {streaming ? `Live · ${fps} FPS` : 'Paused'}
              </Pill>
              <Pill tone="cyan">
                <Activity className="w-3 h-3" />
                Change: {change ? `${change.changePercent}%` : '0%'}
              </Pill>
              {dialogs.length > 0 && (
                <Pill tone="amber" dot>
                  <Bell className="w-3 h-3" />
                  {dialogs.length} Dialog{dialogs.length > 1 ? 's' : ''}
                </Pill>
              )}
              <span className="text-[#7f98b5]">
                {frame ? `${frame.originalWidth}×${frame.originalHeight} · ${Math.round(frame.byteSize / 1024)} KB` : ''}
              </span>
            </div>
            <div className="flex items-center gap-2.5 text-[11px]">
              <label className="flex items-center gap-1.5 text-[#9eb4cc] cursor-pointer" title="Clicking live preview highlights or clicks in Control mode">
                <input type="checkbox" checked={clickInteractive} onChange={(e) => setClickInteractive(e.target.checked)} />
                <MousePointerClick className="w-3 h-3 text-[#ff9f43]" /> Interactive
              </label>
              <label className="flex items-center gap-1.5 text-[#9eb4cc] cursor-pointer">
                <input type="checkbox" checked={showChanges} onChange={(e) => setShowChanges(e.target.checked)} />
                Changes
              </label>
              <label className="flex items-center gap-1.5 text-[#9eb4cc] cursor-pointer">
                <input type="checkbox" checked={showOcrBoxes} onChange={(e) => setShowOcrBoxes(e.target.checked)} />
                OCR ({ocr?.lineCount ?? 0})
              </label>
              <label className="flex items-center gap-1.5 text-[#9eb4cc] cursor-pointer">
                <input type="checkbox" checked={showVisualBoxes} onChange={(e) => setShowVisualBoxes(e.target.checked)} />
                Regions ({visuals.length})
              </label>
              <button
                onClick={() => window.screenDive.clearOverlayAnnotations()}
                title="Clear desktop overlay"
                className="text-[#7f98b5] hover:text-white cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 flex items-center justify-center rounded-xl bg-[#040a14] border border-[#2ce6f5]/15 overflow-hidden relative">
            {frame?.redacted ? (
              <div className="text-center px-6">
                <ShieldAlert className="w-10 h-10 text-[#ff9f43] mx-auto mb-2" />
                <div className="text-sm font-semibold text-white">Protected Window Active</div>
                <div className="text-xs text-[#8ea7c4] mt-1">{frame.redactReason}</div>
              </div>
            ) : frame?.dataUrl ? (
              <div className="relative inline-block max-w-full max-h-full">
                <img
                  src={frame.dataUrl}
                  alt="Live stream"
                  onClick={handleImageClick}
                  className="block max-w-full max-h-[calc(100vh-260px)] rounded-lg cursor-crosshair"
                />
                {showChanges &&
                  change?.changedRegions?.map((r, i) => (
                    <div
                      key={`ch-${i}`}
                      className="absolute border border-[#ff9f43]/80 bg-[#ff9f43]/12 rounded pointer-events-none"
                      style={boxStyle(r.x, r.y, r.width, r.height)}
                    />
                  ))}
                {showVisualBoxes &&
                  visuals.map((v, i) => (
                    <div
                      key={`vis-${i}`}
                      className="absolute border border-[#60f2b0]/70 rounded pointer-events-none"
                      style={boxStyle(v.x, v.y, v.width, v.height)}
                    />
                  ))}
                {showOcrBoxes &&
                  ocr?.lines?.map((l, i) => (
                    <div
                      key={`ocr-${i}`}
                      title={l.text}
                      className="absolute border border-[#2ce6f5]/80 bg-[#2ce6f5]/10 rounded-sm pointer-events-none"
                      style={boxStyle(l.bounds.x, l.bounds.y, l.bounds.width, l.bounds.height)}
                    />
                  ))}
              </div>
            ) : (
              <div className="text-xs text-[#6c87a6] flex items-center gap-2">
                <Eye className="w-4 h-4" /> Waiting for desktop frame...
              </div>
            )}
          </div>
        </GlassCard>

        {/* Right Side OCR / Real-Time Screen Watch Feed */}
        <GlassCard className="xl:col-span-3 p-4 flex flex-col min-h-0">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#071324] border border-white/8 mb-3">
            <button
              onClick={() => setRightTab('ocr')}
              className={`flex-1 h-7 rounded-lg text-[11px] font-medium cursor-pointer ${
                rightTab === 'ocr' ? 'bg-[#2ce6f5]/18 text-[#5ef0ff]' : 'text-[#8ea7c4]'
              }`}
            >
              OCR ({ocr?.lineCount ?? 0})
            </button>
            <button
              onClick={() => setRightTab('watch')}
              className={`flex-1 h-7 rounded-lg text-[11px] font-medium cursor-pointer ${
                rightTab === 'watch' ? 'bg-[#2ce6f5]/18 text-[#5ef0ff]' : 'text-[#8ea7c4]'
              }`}
            >
              Watch ({watchFeed.length})
            </button>
          </div>

          {state?.activeWindow && (
            <div className="p-2.5 rounded-xl bg-[#071324] border border-white/6 mb-3 text-[11px]">
              <div className="font-semibold text-white truncate">{state.activeWindow.processName}</div>
              <div className="text-[#7f98b5] truncate">{state.activeWindow.title}</div>
            </div>
          )}

          {rightTab === 'ocr' ? (
            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
              {ocr?.lines?.length ? (
                ocr.lines.map((l, i) => (
                  <button
                    key={i}
                    onClick={() =>
                      window.screenDive.pushOverlayAnnotations(
                        [
                          {
                            id: `pick_${Date.now()}`,
                            kind: 'box',
                            x: l.bounds.x,
                            y: l.bounds.y,
                            width: l.bounds.width,
                            height: l.bounds.height,
                            label: l.text.slice(0, 32),
                            color: '#2ce6f5',
                            expiresAt: Date.now() + 6000,
                          },
                        ],
                        true
                      )
                    }
                    className="w-full text-left p-2 rounded-lg bg-[#071324] hover:bg-[#102542] border border-white/5 hover:border-[#2ce6f5]/35 transition cursor-pointer"
                  >
                    <div className="text-[11px] text-[#dcebff] break-words">{l.text}</div>
                    <div className="text-[9.5px] font-mono text-[#5c7a9c] mt-0.5">
                      {l.bounds.x},{l.bounds.y} · {l.bounds.width}×{l.bounds.height}
                    </div>
                  </button>
                ))
              ) : (
                <div className="text-xs text-[#6c87a6] py-6 text-center">
                  Click <span className="text-[#2ce6f5]">Scan OCR</span> to read visible text offline or click anywhere on the Live View to inspect UI elements.
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
              {watchFeed.length === 0 ? (
                <div className="text-xs text-[#6c87a6] py-6 text-center">
                  Monitoring real-time window switches, pop-up dialogs, and screen changes...
                </div>
              ) : (
                watchFeed.map((item) => (
                  <div key={item.id} className="p-2 rounded-lg bg-[#071324] border border-white/6 text-[11px]">
                    <div className="flex items-center justify-between text-[9.5px] text-[#5c7a9c]">
                      <span className={item.kind === 'dialog' ? 'text-[#ff9f43] font-semibold' : item.kind === 'window' ? 'text-[#2ce6f5]' : 'text-[#60f2b0]'}>
                        {item.kind.toUpperCase()}
                      </span>
                      <span>{item.time}</span>
                    </div>
                    <div className="text-[#dcebff] mt-0.5 break-words">{item.text}</div>
                  </div>
                ))
              )}
            </div>
          )}

          {ocr?.durationMs !== undefined && rightTab === 'ocr' && (
            <div className="pt-2 mt-2 border-t border-white/6 text-[10px] font-mono text-[#6c87a6]">
              Offline Windows OCR · {ocr.durationMs}ms · {ocr.language}
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
