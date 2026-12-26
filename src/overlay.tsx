import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import type { OverlayState } from './types/screendive';

function hexToRgba(hex: string | undefined, alpha: number, fallback = 'rgba(6, 15, 29, 0.94)'): string {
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

function OverlayApp() {
  const [state, setState] = useState<OverlayState | null>(null);

  useEffect(() => {
    const off = window.screenDive.onOverlayUpdate((next) => setState(next));
    return off;
  }, []);

  if (!state || !state.visible) {
    return null;
  }

  const scale = state.dpiScale || 1;
  const ox = state.monitorBounds?.x || 0;
  const oy = state.monitorBounds?.y || 0;

  const toLocal = (px: number, py: number) => ({
    x: (px - ox) / scale,
    y: (py - oy) / scale,
  });

  const borderCol = state.borderColor || '#2ce6f5';
  const panelBg = hexToRgba(state.bgColor, 0.94);
  const textCol = state.textColor || '#eaf4ff';
  const visibleAnnotations = state.annotations.filter((an) => !an.hidden);

  return (
    <div className="fixed inset-0 pointer-events-none overflow-hidden">
      {/* Subtle futuristic screen-edge aura while session is active */}
      {state.activeBorder && (
        <div
          className="fixed inset-0 pointer-events-none transition-colors duration-300"
          style={{
            boxShadow: `inset 0 0 0 2px ${borderCol}aa, inset 0 0 28px ${borderCol}33`,
          }}
        />
      )}

      {/* Compact live continuous-voice indicator over any desktop app */}
      {state.voice?.active && (
        <div
          className="fixed bottom-6 left-6 max-w-[380px] rounded-full px-3.5 py-2 flex items-center gap-2.5 shadow-2xl pointer-events-none"
          style={{
            background: panelBg,
            border: `1px solid ${state.voice.speaking ? '#60f2b0' : borderCol}cc`,
            boxShadow: `0 10px 28px rgba(0,0,0,0.65), 0 0 20px ${(state.voice.speaking ? '#60f2b0' : borderCol)}33`,
          }}
        >
          <div className="flex items-end gap-[2.5px] h-4 shrink-0">
            {[0.45, 0.9, 1.0, 0.65].map((mult, idx) => {
              const lvl = state.voice?.speaking ? Math.max(0.25, state.voice.level * mult) : 0.2;
              return (
                <div
                  key={idx}
                  className="w-[3px] rounded-full transition-all duration-75"
                  style={{
                    height: `${Math.round(lvl * 16)}px`,
                    background: state.voice?.speaking ? '#60f2b0' : borderCol,
                  }}
                />
              );
            })}
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: state.voice.speaking ? '#60f2b0' : borderCol }}>
              {state.voice.status}
            </div>
            {state.voice.heard && (
              <div className="text-[11px] truncate max-w-[260px]" style={{ color: textCol }}>
                &ldquo;{state.voice.heard}&rdquo;
              </div>
            )}
          </div>
        </div>
      )}

      {/* Annotations SVG Layer (lines, arrows, freehand paths) */}
      <svg className="fixed inset-0 w-full h-full pointer-events-none">
        <defs>
          <marker id="sd-arrow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto">
            <path d="M0,0 L0,6 L9,3 z" fill={borderCol} />
          </marker>
        </defs>
        {visibleAnnotations.map((an) => {
          const col = an.color || borderCol;
          if ((an.kind === 'arrow' || an.kind === 'line') && an.toX !== undefined && an.toY !== undefined) {
            const p1 = toLocal(an.x, an.y);
            const p2 = toLocal(an.toX, an.toY);
            return (
              <line
                key={an.id}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={col}
                strokeWidth={3}
                strokeLinecap="round"
                markerEnd={an.kind === 'arrow' ? 'url(#sd-arrow)' : undefined}
                style={{ filter: `drop-shadow(0 0 8px ${col})` }}
              />
            );
          }
          if (an.kind === 'path' && an.points && an.points.length > 1) {
            const d = an.points
              .map((pt, i) => {
                const l = toLocal(pt.x, pt.y);
                return `${i === 0 ? 'M' : 'L'} ${l.x} ${l.y}`;
              })
              .join(' ');
            return (
              <path
                key={an.id}
                d={d}
                fill="none"
                stroke={col}
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ filter: `drop-shadow(0 0 6px ${col})` }}
              />
            );
          }
          return null;
        })}
      </svg>

      {/* Boxes, circles, grids, numbered badges, answer cards, ripples, labels */}
      {visibleAnnotations.map((an) => {
        const col = an.color || borderCol;
        const pos = toLocal(an.x, an.y);
        const isPinned = Boolean(an.pinned || an.anchor);

        if (an.kind === 'grid') {
          const rows = Math.max(2, Math.min(8, an.rows || 3));
          const cols = Math.max(2, Math.min(8, an.cols || 3));
          const w = (an.width || 420) / scale;
          const h = (an.height || 420) / scale;
          const cells = Array.from({ length: rows * cols }, (_, idx) => idx + 1);
          return (
            <div
              key={an.id}
              className="fixed rounded-2xl pointer-events-none"
              style={{
                left: pos.x,
                top: pos.y,
                width: w,
                height: h,
                background: hexToRgba(state.bgColor, 0.28, 'rgba(6, 15, 29, 0.28)'),
                border: `2.5px solid ${col}`,
                boxShadow: `0 0 28px ${col}44`,
                display: 'grid',
                gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
                gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              }}
            >
              {an.label && (
                <div
                  className="absolute -top-7 left-0 px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap shadow-xl"
                  style={{ background: panelBg, color: textCol, border: `1px solid ${col}` }}
                >
                  {an.label}
                </div>
              )}
              {cells.map((n) => (
                <div
                  key={n}
                  className="border flex items-start justify-start p-1.5 text-[10px] font-mono opacity-75"
                  style={{ borderColor: `${col}66`, color: textCol }}
                >
                  {n}
                </div>
              ))}
            </div>
          );
        }

        if (an.kind === 'ripple') {
          return (
            <div key={an.id} style={{ left: pos.x, top: pos.y }} className="fixed pointer-events-none">
              <div
                className="sd-ripple rounded-full border-2"
                style={{ width: 42, height: 42, borderColor: col, boxShadow: `0 0 18px ${col}` }}
              />
              {an.label && (
                <div
                  className="absolute -translate-x-1/2 -top-9 px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap shadow-lg"
                  style={{ background: panelBg, color: textCol, border: `1px solid ${col}88` }}
                >
                  {an.label}
                </div>
              )}
            </div>
          );
        }

        if (an.kind === 'circle' || an.kind === 'ellipse') {
          const r = (an.radius || 38) / scale;
          const w = an.kind === 'ellipse' ? (an.width || 110) / scale : r * 2;
          const h = an.kind === 'ellipse' ? (an.height || 64) / scale : r * 2;
          const left = an.kind === 'circle' ? pos.x - r : pos.x;
          const top = an.kind === 'circle' ? pos.y - r : pos.y;
          return (
            <div
              key={an.id}
              className="fixed rounded-full pointer-events-none"
              style={{
                left,
                top,
                width: w,
                height: h,
                border: `2.5px solid ${col}`,
                background: `${col}14`,
                boxShadow: `0 0 22px ${col}66`,
              }}
            >
              {an.label && (
                <div
                  className="absolute -top-7 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap flex items-center gap-1"
                  style={{ background: panelBg, color: textCol, border: `1px solid ${col}` }}
                >
                  {isPinned && <span className="w-1.5 h-1.5 rounded-full" style={{ background: '#60f2b0' }} />}
                  {an.label}
                </div>
              )}
            </div>
          );
        }

        if (an.kind === 'step') {
          const w = Math.max(24, (an.width || 60) / scale);
          const h = Math.max(20, (an.height || 28) / scale);
          return (
            <div
              key={an.id}
              className="fixed rounded-lg pointer-events-none"
              style={{
                left: pos.x,
                top: pos.y,
                width: w,
                height: h,
                border: `1.5px solid ${col}bb`,
                background: `${col}12`,
              }}
            >
              <div
                className="absolute -top-3 -left-3 min-w-[24px] h-6 px-1.5 rounded-full flex items-center justify-center text-[11px] font-bold text-[#04101d] shadow-xl"
                style={{ background: col, boxShadow: `0 0 14px ${col}` }}
              >
                {an.stepNumber}
              </div>
            </div>
          );
        }

        if (an.kind === 'card') {
          return (
            <div
              key={an.id}
              className="fixed max-w-[360px] rounded-2xl p-3.5 pointer-events-none shadow-2xl"
              style={{
                left: Math.max(16, pos.x),
                top: Math.max(16, pos.y),
                background: panelBg,
                border: `1px solid ${col}aa`,
                boxShadow: `0 12px 36px rgba(0,0,0,0.65), 0 0 24px ${col}33`,
              }}
            >
              {an.label && (
                <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: col }}>
                  <span>{an.label}</span>
                  {isPinned && <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#60f2b0]/20 text-[#60f2b0]">PINNED</span>}
                </div>
              )}
              <div className="text-xs leading-relaxed whitespace-pre-wrap" style={{ color: textCol }}>
                {an.text || an.label}
              </div>
            </div>
          );
        }

        if (an.kind === 'box' || an.kind === 'spotlight') {
          const w = (an.width || 120) / scale;
          const h = (an.height || 44) / scale;
          return (
            <div
              key={an.id}
              className="fixed rounded-xl pointer-events-none"
              style={{
                left: pos.x,
                top: pos.y,
                width: w,
                height: h,
                border: `2px solid ${col}`,
                background: `${col}18`,
                boxShadow: `0 0 22px ${col}55, inset 0 0 12px ${col}22`,
              }}
            >
              {(an.label || an.stepNumber || isPinned) && (
                <div
                  className="absolute -top-7 left-0 flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap shadow-xl"
                  style={{ background: panelBg, color: textCol, border: `1px solid ${col}` }}
                >
                  {isPinned && <span className="w-1.5 h-1.5 rounded-full" style={{ background: '#60f2b0' }} />}
                  {an.stepNumber && (
                    <span
                      className="inline-flex items-center justify-center w-4 h-4 rounded-full text-[10px] font-bold text-[#04101d]"
                      style={{ background: col }}
                    >
                      {an.stepNumber}
                    </span>
                  )}
                  {an.label}
                </div>
              )}
            </div>
          );
        }

        if (an.kind === 'label') {
          return (
            <div
              key={an.id}
              className="fixed flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium shadow-2xl pointer-events-none"
              style={{
                left: pos.x,
                top: pos.y,
                background: panelBg,
                color: textCol,
                border: `1px solid ${col}`,
                boxShadow: `0 0 22px ${col}44`,
              }}
            >
              <span className="w-2 h-2 rounded-full" style={{ background: isPinned ? '#60f2b0' : col }} />
              {an.label}
            </div>
          );
        }

        if (an.kind === 'keybadge') {
          return (
            <div
              key={an.id}
              className="fixed bottom-16 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-mono font-semibold shadow-2xl pointer-events-none"
              style={{
                background: panelBg,
                color: textCol,
                border: `1px solid ${col}`,
                boxShadow: `0 8px 26px rgba(0,0,0,0.6), 0 0 20px ${col}44`,
              }}
            >
              <span className="w-2 h-2 rounded-full sd-soft-pulse" style={{ background: col }} />
              {an.label}
            </div>
          );
        }

        if (an.kind === 'narrator') {
          return (
            <div
              key={an.id}
              className="fixed bottom-6 right-6 w-[340px] rounded-2xl p-3.5 pointer-events-none shadow-2xl"
              style={{
                background: panelBg,
                border: `1px solid ${col}99`,
                boxShadow: `0 12px 36px rgba(0,0,0,0.7), 0 0 24px ${col}33`,
              }}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider" style={{ color: col }}>
                  <span className="w-2 h-2 rounded-full sd-soft-pulse" style={{ background: col }} />
                  {an.label || 'Screen Dive Live'}
                </div>
                {an.stepNumber !== undefined && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold text-[#04101d]" style={{ background: col }}>
                    Step {an.stepNumber}
                  </span>
                )}
              </div>
              <div className="text-xs leading-relaxed whitespace-pre-wrap" style={{ color: textCol }}>
                {an.text || an.label}
              </div>
            </div>
          );
        }

        if (an.kind === 'trail') {
          return (
            <div
              key={an.id}
              className="fixed rounded-full pointer-events-none"
              style={{
                left: pos.x - 4,
                top: pos.y - 4,
                width: 8,
                height: 8,
                background: `${col}88`,
                boxShadow: `0 0 10px ${col}`,
              }}
            />
          );
        }

        if (an.kind === 'cursor') {
          return (
            <div
              key={an.id}
              className="fixed pointer-events-none flex items-start gap-1.5"
              style={{
                left: pos.x,
                top: pos.y,
                transition: 'left 170ms cubic-bezier(0.22, 1, 0.36, 1), top 170ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <div className="relative">
                <div
                  className="absolute -inset-2 rounded-full opacity-50"
                  style={{ background: `radial-gradient(circle, ${col}55 0%, transparent 70%)` }}
                />
                <svg width="26" height="26" viewBox="0 0 24 24" className="relative" style={{ filter: `drop-shadow(0 0 10px ${col})` }}>
                  <path
                    d="M4 2 L20 11.5 L12.5 13.5 L9.5 21 Z"
                    fill={col}
                    stroke="#04101d"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              {an.label && (
                <span
                  className="mt-4 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold text-[#04101d] whitespace-nowrap shadow-xl"
                  style={{ background: col, boxShadow: `0 0 12px ${col}66` }}
                >
                  {an.label}
                </span>
              )}
            </div>
          );
        }

        return null;
      })}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<OverlayApp />);
