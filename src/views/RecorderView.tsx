import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Camera,
  CircleDot,
  FolderOpen,
  Sparkles,
  Square,
} from 'lucide-react';
import type { AppSnapshotState, CaptureResult, SavedScreenshot, SessionBookmark } from '../types/screendive';
import { Btn, GlassCard, Pill, SectionHeader } from '../components/ui';

export function RecorderView({
  state,
  onAnnotateCapture,
}: {
  state: AppSnapshotState | null;
  onAnnotateCapture: (cap: CaptureResult) => void;
}) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [lastVideoUrl, setLastVideoUrl] = useState('');
  const [lastVideoPath, setLastVideoPath] = useState('');
  const [screenshots, setScreenshots] = useState<SavedScreenshot[]>([]);
  const [bookmarks, setBookmarks] = useState<SessionBookmark[]>([]);
  const [bookmarkLabel, setBookmarkLabel] = useState('');
  const [summary, setSummary] = useState('');
  const [note, setNote] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameLoopRef = useRef<number | null>(null);
  const activeRef = useRef(false);

  useEffect(() => {
    return () => {
      activeRef.current = false;
      if (timerRef.current) clearInterval(timerRef.current);
      if (frameLoopRef.current) clearTimeout(frameLoopRef.current);
    };
  }, []);

  const startRecording = async () => {
    setNote('');
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    canvasRef.current = canvas;
    const ctx = canvas.getContext('2d')!;
    const stream = canvas.captureStream(5);
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
    const mr = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 1800000 });
    chunksRef.current = [];
    mr.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunksRef.current.push(ev.data);
    };
    mr.onstop = async () => {
      const blob = new Blob(chunksRef.current, { type: mime });
      setLastVideoUrl(URL.createObjectURL(blob));
      const arr = await blob.arrayBuffer();
      const saved = await window.screenDive.saveRecordingBlob(arr, mime);
      setLastVideoPath(saved.path);
      setNote(`Saved recording: ${saved.filename} (${Math.round(saved.byteSize / 1024)} KB)`);
    };
    mr.start(500);
    mediaRecorderRef.current = mr;
    activeRef.current = true;
    setRecording(true);
    setElapsed(0);

    timerRef.current = window.setInterval(() => setElapsed((e) => e + 1), 1000);

    const captureLoop = async () => {
      if (!activeRef.current) return;
      try {
        const cap = await window.screenDive.captureScreen({
          monitorIndex: state?.activeMonitorIndex ?? 0,
          maxWidth: 1280,
          format: 'jpeg',
          quality: 74,
        });
        if (!cap.redacted && cap.dataUrl) {
          const img = new Image();
          await new Promise<void>((res) => {
            img.onload = () => res();
            img.onerror = () => res();
            img.src = cap.dataUrl;
          });
          ctx.fillStyle = '#040a14';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          const scale = Math.min(canvas.width / img.width, canvas.height / img.height);
          const dw = img.width * scale;
          const dh = img.height * scale;
          ctx.drawImage(img, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
        }
      } catch {
        // skip
      }
      if (activeRef.current) frameLoopRef.current = window.setTimeout(captureLoop, 200);
    };
    void captureLoop();
  };

  const stopRecording = () => {
    activeRef.current = false;
    if (timerRef.current) clearInterval(timerRef.current);
    if (frameLoopRef.current) clearTimeout(frameLoopRef.current);
    setRecording(false);
    mediaRecorderRef.current?.stop();
  };

  const takeScreenshot = async (openEditor: boolean) => {
    const cap = await window.screenDive.captureScreen({
      monitorIndex: state?.activeMonitorIndex ?? 0,
      format: 'png',
    });
    if (cap.redacted) {
      setNote(`Screenshot blocked: ${cap.redactReason}`);
      return;
    }
    if (openEditor) {
      onAnnotateCapture(cap);
      return;
    }
    const saved = await window.screenDive.saveScreenshot(
      `Snapshot ${new Date().toLocaleTimeString()}`,
      cap.dataUrl,
      cap.width,
      cap.height,
      cap.monitorIndex
    );
    setScreenshots((prev) => [saved, ...prev]);
    setNote(`Saved screenshot: ${saved.filename}`);
  };

  const addBookmark = async () => {
    const label = bookmarkLabel.trim() || `Moment @ ${elapsed}s`;
    const bm = await window.screenDive.addBookmark(label, undefined, elapsed);
    setBookmarks((prev) => [bm, ...prev]);
    setBookmarkLabel('');
  };

  const makeSummary = async () => {
    setSummary('Generating summary...');
    const txt = await window.screenDive.generateSessionSummary();
    setSummary(txt);
  };

  const fmt = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <div className="sd-fade-in space-y-5 pb-6">
      <SectionHeader
        title="Recorder"
        subtitle="Record desktop WebM video, annotated screenshots, timeline bookmarks & AI session summaries"
        actions={
          <>
            {recording ? (
              <Btn variant="danger" onClick={stopRecording}>
                <Square className="w-3.5 h-3.5 fill-current" /> Stop ({fmt(elapsed)})
              </Btn>
            ) : (
              <Btn variant="primary" onClick={startRecording}>
                <CircleDot className="w-3.5 h-3.5" /> Start Recording
              </Btn>
            )}
            <Btn variant="secondary" onClick={() => takeScreenshot(false)}>
              <Camera className="w-3.5 h-3.5" /> Quick Shot
            </Btn>
            <Btn variant="secondary" onClick={() => takeScreenshot(true)}>
              <Camera className="w-3.5 h-3.5 text-[#2ce6f5]" /> Shot &amp; Annotate
            </Btn>
          </>
        }
      />

      {note && (
        <div className="px-3 py-2 rounded-xl bg-[#0b192c] border border-[#2ce6f5]/25 text-xs text-[#9deef5] flex items-center justify-between">
          <span>{note}</span>
          {lastVideoPath && (
            <button onClick={() => window.screenDive.showItemInFolder(lastVideoPath)} className="flex items-center gap-1 text-[#2ce6f5] hover:underline cursor-pointer">
              <FolderOpen className="w-3.5 h-3.5" /> Show File
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Playback */}
        <GlassCard className="xl:col-span-8 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold text-white">Session Playback</div>
            <Pill tone={recording ? 'danger' : 'slate'} dot>
              {recording ? `Recording ${fmt(elapsed)}` : 'Standby'}
            </Pill>
          </div>
          <div className="aspect-video w-full rounded-2xl bg-[#040a14] border border-[#2ce6f5]/16 flex items-center justify-center overflow-hidden">
            {lastVideoUrl ? (
              <video src={lastVideoUrl} controls className="w-full h-full object-contain" />
            ) : (
              <div className="text-xs text-[#6c87a6]">Start &amp; stop a recording to play it back with timeline scrubbing.</div>
            )}
          </div>
        </GlassCard>

        {/* Bookmarks & Summary */}
        <GlassCard className="xl:col-span-4 p-4 flex flex-col gap-4">
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#6cdff0] flex items-center gap-1.5">
              <Bookmark className="w-3.5 h-3.5" /> Bookmarks
            </div>
            <div className="flex gap-2">
              <input
                value={bookmarkLabel}
                onChange={(e) => setBookmarkLabel(e.target.value)}
                placeholder="Important moment label..."
                className="flex-1 h-8 px-2.5 rounded-lg bg-[#050e1c] border border-white/12 text-xs text-white"
              />
              <Btn size="sm" variant="secondary" onClick={addBookmark}>Add</Btn>
            </div>
            <div className="space-y-1 max-h-36 overflow-y-auto">
              {bookmarks.map((bm) => (
                <div key={bm.id} className="px-2.5 py-1.5 rounded-lg bg-[#071324] border border-white/6 flex items-center justify-between text-[11px]">
                  <span className="text-white truncate">{bm.label}</span>
                  <span className="font-mono text-[#2ce6f5] text-[10px]">{bm.offsetSec !== undefined ? fmt(bm.offsetSec) : ''}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-white/8">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#6cdff0] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> Session Summary
              </div>
              <Btn size="sm" variant="secondary" onClick={makeSummary}>Generate</Btn>
            </div>
            <div className="p-3 rounded-xl bg-[#071324] border border-white/6 text-xs text-[#b8d3ee] min-h-[72px] whitespace-pre-wrap">
              {summary || 'Click Generate to summarize captured events, bookmarks, and screenshots.'}
            </div>
          </div>
        </GlassCard>
      </div>

      {/* Recent Screenshots */}
      {screenshots.length > 0 && (
        <GlassCard className="p-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#6cdff0] mb-3">
            Captured Screenshots ({screenshots.length})
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {screenshots.map((s) => (
              <div key={s.id} className="rounded-xl overflow-hidden bg-[#071324] border border-white/8">
                {s.dataUrl && <img src={s.dataUrl} alt={s.label} className="w-full aspect-video object-cover" />}
                <div className="p-2 flex items-center justify-between text-[10.5px]">
                  <span className="text-white truncate">{s.label}</span>
                  {s.path && (
                    <button onClick={() => window.screenDive.showItemInFolder(s.path)} className="text-[#2ce6f5] hover:underline cursor-pointer">
                      Open
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </GlassCard>
      )}
    </div>
  );
}
