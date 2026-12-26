import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Circle,
  Download,
  EyeOff,
  Pencil,
  Save,
  Square,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { Btn } from './ui';

type Tool = 'box' | 'arrow' | 'circle' | 'pen' | 'text' | 'blur';

interface DrawAction {
  tool: Tool;
  color: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  points?: Array<{ x: number; y: number }>;
  text?: string;
}

const COLORS = ['#2ce6f5', '#ff4d6d', '#ff9f43', '#60f2b0', '#ffffff', '#ffe066'];

export function AnnotationEditor({
  imageUrl,
  initialLabel = 'Annotated Capture',
  onSave,
  onClose,
}: {
  imageUrl: string;
  initialLabel?: string;
  onSave: (dataUrl: string, label: string, width: number, height: number) => void;
  onClose: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [tool, setTool] = useState<Tool>('box');
  const [color, setColor] = useState('#2ce6f5');
  const [label, setLabel] = useState(initialLabel);
  const [actions, setActions] = useState<DrawAction[]>([]);
  const [drawing, setDrawing] = useState<DrawAction | null>(null);
  const [dims, setDims] = useState({ w: 1280, h: 720 });

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setDims({ w: img.width, h: img.height });
      redraw(img, actions, null);
    };
    img.src = imageUrl;
  }, [imageUrl]);

  useEffect(() => {
    if (imgRef.current) redraw(imgRef.current, actions, drawing);
  }, [actions, drawing]);

  const redraw = (img: HTMLImageElement, list: DrawAction[], live: DrawAction | null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, 0, 0);

    const drawOne = (a: DrawAction) => {
      ctx.save();
      ctx.strokeStyle = a.color;
      ctx.fillStyle = a.color;
      ctx.lineWidth = Math.max(3, Math.round(img.width / 380));
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (a.tool === 'box') {
        ctx.strokeRect(a.x1, a.y1, a.x2 - a.x1, a.y2 - a.y1);
      } else if (a.tool === 'circle') {
        const cx = (a.x1 + a.x2) / 2;
        const cy = (a.y1 + a.y2) / 2;
        const rx = Math.abs(a.x2 - a.x1) / 2;
        const ry = Math.abs(a.y2 - a.y1) / 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (a.tool === 'arrow') {
        const headLen = Math.max(14, img.width / 70);
        const angle = Math.atan2(a.y2 - a.y1, a.x2 - a.x1);
        ctx.beginPath();
        ctx.moveTo(a.x1, a.y1);
        ctx.lineTo(a.x2, a.y2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(a.x2, a.y2);
        ctx.lineTo(a.x2 - headLen * Math.cos(angle - Math.PI / 6), a.y2 - headLen * Math.sin(angle - Math.PI / 6));
        ctx.lineTo(a.x2 - headLen * Math.cos(angle + Math.PI / 6), a.y2 - headLen * Math.sin(angle + Math.PI / 6));
        ctx.closePath();
        ctx.fill();
      } else if (a.tool === 'pen' && a.points && a.points.length > 1) {
        ctx.beginPath();
        ctx.moveTo(a.points[0].x, a.points[0].y);
        for (let i = 1; i < a.points.length; i++) ctx.lineTo(a.points[i].x, a.points[i].y);
        ctx.stroke();
      } else if (a.tool === 'text' && a.text) {
        const fontSize = Math.max(18, Math.round(img.width / 52));
        ctx.font = `bold ${fontSize}px "Segoe UI", sans-serif`;
        const metrics = ctx.measureText(a.text);
        ctx.fillStyle = 'rgba(7, 17, 32, 0.85)';
        ctx.fillRect(a.x1 - 6, a.y1 - fontSize - 4, metrics.width + 12, fontSize + 12);
        ctx.fillStyle = a.color;
        ctx.fillText(a.text, a.x1, a.y1);
      } else if (a.tool === 'blur') {
        const bx = Math.min(a.x1, a.x2);
        const by = Math.min(a.y1, a.y2);
        const bw = Math.abs(a.x2 - a.x1);
        const bh = Math.abs(a.y2 - a.y1);
        if (bw > 4 && bh > 4) {
          ctx.fillStyle = 'rgba(7, 17, 32, 0.94)';
          ctx.fillRect(bx, by, bw, bh);
          ctx.strokeStyle = 'rgba(255,77,109,0.6)';
          ctx.lineWidth = 2;
          ctx.strokeRect(bx, by, bw, bh);
        }
      }
      ctx.restore();
    };

    list.forEach(drawOne);
    if (live) drawOne(live);
  };

  const getCoords = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const onDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pt = getCoords(e);
    if (tool === 'text') {
      const txt = window.prompt('Enter callout text:');
      if (txt) {
        setActions((prev) => [...prev, { tool: 'text', color, x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y, text: txt }]);
      }
      return;
    }
    setDrawing({
      tool,
      color,
      x1: pt.x,
      y1: pt.y,
      x2: pt.x,
      y2: pt.y,
      points: tool === 'pen' ? [pt] : undefined,
    });
  };

  const onMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!drawing) return;
    const pt = getCoords(e);
    setDrawing((d) => {
      if (!d) return null;
      return {
        ...d,
        x2: pt.x,
        y2: pt.y,
        points: d.tool === 'pen' ? [...(d.points || []), pt] : undefined,
      };
    });
  };

  const onUp = () => {
    if (!drawing) return;
    setActions((prev) => [...prev, drawing]);
    setDrawing(null);
  };

  const handleSave = () => {
    if (!canvasRef.current) return;
    const out = canvasRef.current.toDataURL('image/png');
    onSave(out, label, dims.w, dims.h);
  };

  const handleDownload = () => {
    if (!canvasRef.current) return;
    const a = document.createElement('a');
    a.href = canvasRef.current.toDataURL('image/png');
    a.download = `${label.replace(/[^a-z0-9-_]+/gi, '_') || 'screendive'}.png`;
    a.click();
  };

  const tools: Array<{ id: Tool; icon: React.ComponentType<{ className?: string }>; label: string }> = [
    { id: 'box', icon: Square, label: 'Box' },
    { id: 'arrow', icon: ArrowUpRight, label: 'Arrow' },
    { id: 'circle', icon: Circle, label: 'Circle' },
    { id: 'pen', icon: Pencil, label: 'Pen' },
    { id: 'text', icon: Type, label: 'Text' },
    { id: 'blur', icon: EyeOff, label: 'Redact' },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-[#040a14]/92 backdrop-blur-md flex flex-col p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2">
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="h-8 px-3 rounded-lg bg-[#0b192c] border border-[#2ce6f5]/25 text-xs text-white focus:outline-none focus:border-[#2ce6f5]"
          />
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0b192c] border border-white/10">
            {tools.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setTool(t.id)}
                  title={t.label}
                  className={`flex items-center gap-1 h-7 px-2.5 rounded-lg text-[11px] font-medium cursor-pointer transition ${
                    tool === t.id ? 'bg-[#2ce6f5]/20 text-[#2ce6f5]' : 'text-[#8ea7c4] hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-1.5 ml-1">
            {COLORS.map((c) => (
              <button
                key={c}
                onClick={() => setColor(c)}
                className={`w-5 h-5 rounded-full border-2 cursor-pointer transition ${
                  color === c ? 'border-white scale-110' : 'border-transparent'
                }`}
                style={{ background: c }}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Btn variant="secondary" size="sm" onClick={() => setActions((a) => a.slice(0, -1))} disabled={actions.length === 0}>
            <Undo2 className="w-3.5 h-3.5" /> Undo
          </Btn>
          <Btn variant="secondary" size="sm" onClick={handleDownload}>
            <Download className="w-3.5 h-3.5" /> Export PNG
          </Btn>
          <Btn variant="primary" size="sm" onClick={handleSave}>
            <Save className="w-3.5 h-3.5" /> Save to Session
          </Btn>
          <Btn variant="ghost" size="sm" onClick={onClose}>
            <X className="w-4 h-4" />
          </Btn>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex items-center justify-center rounded-2xl border border-[#2ce6f5]/20 bg-[#050c17] overflow-hidden p-3">
        <canvas
          ref={canvasRef}
          onMouseDown={onDown}
          onMouseMove={onMove}
          onMouseUp={onUp}
          onMouseLeave={onUp}
          className="max-w-full max-h-full rounded-lg cursor-crosshair shadow-2xl"
        />
      </div>
    </div>
  );
}
