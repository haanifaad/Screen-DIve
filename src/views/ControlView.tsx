import React, { useEffect, useState } from 'react';
import {
  AppWindow,
  ArrowLeftRight,
  Crosshair,
  Keyboard,
  LayoutGrid,
  Maximize2,
  Minimize2,
  MousePointerClick,
  PanelLeft,
  PanelRight,
  RefreshCw,
  Rocket,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import type { AppShortcut, AppSnapshotState, WindowInfo } from '../types/screendive';
import { Btn, GlassCard, Pill, SectionHeader } from '../components/ui';

export function ControlView({ state }: { state: AppSnapshotState | null }) {
  const [x, setX] = useState(960);
  const [y, setY] = useState(540);
  const [toX, setToX] = useState(1180);
  const [toY, setToY] = useState(540);
  const [text, setText] = useState('');
  const [hotkey, setHotkey] = useState('ctrl+s');
  const [targetElement, setTargetElement] = useState('');
  const [menuPath, setMenuPath] = useState('File > Save As');
  const [fieldTarget, setFieldTarget] = useState('');
  const [fieldText, setFieldText] = useState('');
  const [clearFirst, setClearFirst] = useState(false);
  const [pressEnter, setPressEnter] = useState(true);
  const [appSwitchName, setAppSwitchName] = useState('');
  const [windows, setWindows] = useState<WindowInfo[]>([]);
  const [apps, setApps] = useState<AppShortcut[]>([]);
  const [appQuery, setAppQuery] = useState('');
  const [status, setStatus] = useState('');
  const [cursor, setCursor] = useState({ x: 0, y: 0 });

  const loadWindows = async () => {
    try {
      setWindows(await window.screenDive.listWindows());
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadWindows();
    window.screenDive.listApps().then(setApps).catch(() => {});
    const t = setInterval(() => {
      window.screenDive.getCursor().then((c) => setCursor({ x: c.x, y: c.y })).catch(() => {});
    }, 350);
    return () => clearInterval(t);
  }, []);

  const run = async (label: string, fn: () => Promise<any>) => {
    try {
      const res = await fn();
      if (res && typeof res === 'object' && res.ok === false) {
        setStatus(`Notice: ${res.error || res.detail || label}`);
      } else if (res && typeof res === 'object' && (res.detail || res.name || res.windowTitle)) {
        setStatus(`OK: ${res.detail || res.windowTitle || `${res.name} (${res.method || 'clicked'})`}`);
      } else {
        setStatus(`OK: ${label}`);
      }
    } catch (err) {
      setStatus(`Blocked/Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const observeLocked = state?.mode === 'observe';
  const filteredApps = apps.filter((a) => a.name.toLowerCase().includes(appQuery.toLowerCase())).slice(0, 36);

  return (
    <div className="sd-fade-in space-y-5 pb-6">
      <SectionHeader
        title="Control"
        subtitle="Semantic button & menu clicking, smart field typing, app navigation, virtual pointer & window organizer"
        actions={
          <>
            <Pill tone={observeLocked ? 'danger' : 'amber'} dot>
              {observeLocked ? 'Observe Mode (Actions Locked)' : 'Control Armed'}
            </Pill>
            <Pill tone="cyan">Cursor: {cursor.x}, {cursor.y}</Pill>
            <Btn size="sm" variant="secondary" onClick={() => run('Undo', () => window.screenDive.undoLastAction())}>
              <Undo2 className="w-3.5 h-3.5" /> Undo Last
            </Btn>
          </>
        }
      />

      {observeLocked && (
        <div className="p-3 rounded-xl bg-[#ff9f43]/12 border border-[#ff9f43]/35 text-xs text-[#ffd0a1] flex items-center justify-between">
          <span>Input actions are locked while in Observe mode. Switch to Control or Automate to execute clicks, menus, and typing.</span>
          <Btn size="sm" variant="amber" onClick={() => window.screenDive.setMode('control')}>
            Enable Control
          </Btn>
        </div>
      )}

      {status && (
        <div className="px-3 py-2 rounded-xl bg-[#0b192c] border border-[#2ce6f5]/25 text-xs font-mono text-[#9deef5]">
          {status}
        </div>
      )}

      {/* Semantic Button/Menu Clicking & Smart Field Typing */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <GlassCard className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#2ce6f5]" /> Smart Button &amp; Menu Clicker
            </div>
            <Btn size="sm" variant="ghost" onClick={() => run('Show Numbers', () => window.screenDive.showNumbers())}>
              Show # Badges
            </Btn>
          </div>
          <div className="flex gap-2">
            <input
              value={targetElement}
              onChange={(e) => setTargetElement(e.target.value)}
              placeholder="Button, tab, or link name (e.g. Settings, Play, Save)..."
              className="flex-1 h-8 px-3 rounded-lg bg-[#050e1c] border border-white/12 text-xs text-white"
            />
            <Btn
              size="sm"
              variant="secondary"
              disabled={!targetElement.trim()}
              onClick={() => run(`Highlight "${targetElement}"`, () => window.screenDive.clickElementByName(targetElement, { highlightOnly: true }))}
            >
              Highlight
            </Btn>
            <Btn
              size="sm"
              variant="amber"
              disabled={!targetElement.trim()}
              onClick={() => run(`Click "${targetElement}"`, () => window.screenDive.clickElementByName(targetElement))}
            >
              Click Name
            </Btn>
          </div>
          <div className="flex gap-2">
            <input
              value={menuPath}
              onChange={(e) => setMenuPath(e.target.value)}
              placeholder="Menu path e.g. File > Save As"
              className="flex-1 h-8 px-3 rounded-lg bg-[#050e1c] border border-white/12 text-xs text-white"
            />
            <Btn
              size="sm"
              variant="secondary"
              disabled={!menuPath.trim()}
              onClick={() => run(`Menu ${menuPath}`, () => window.screenDive.openMenuPath(menuPath.split(/>|->|→/).map((s) => s.trim())))}
            >
              Open Menu Path
            </Btn>
          </div>
        </GlassCard>

        <GlassCard className="p-4 space-y-3">
          <div className="text-sm font-semibold text-white flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-[#60f2b0]" /> Type &amp; Enter Commands
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <input
              value={fieldTarget}
              onChange={(e) => setFieldTarget(e.target.value)}
              placeholder="Target field (optional, e.g. Search)"
              className="h-8 px-3 rounded-lg bg-[#050e1c] border border-white/12 text-xs text-white"
            />
            <input
              value={fieldText}
              onChange={(e) => setFieldText(e.target.value)}
              placeholder="Text or command to type..."
              className="h-8 px-3 rounded-lg bg-[#050e1c] border border-white/12 text-xs text-white"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-4 text-[#9eb4cc]">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={clearFirst} onChange={(e) => setClearFirst(e.target.checked)} />
                Clear first
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={pressEnter} onChange={(e) => setPressEnter(e.target.checked)} />
                Press Enter
              </label>
            </div>
            <Btn
              size="sm"
              variant="amber"
              disabled={!fieldText}
              onClick={() => run('Type into field', () => window.screenDive.typeIntoField(fieldTarget, fieldText, { clearFirst, pressEnter }))}
            >
              Type &amp; Enter
            </Btn>
          </div>
        </GlassCard>
      </div>

      {/* Coordinate Mouse & Raw Keyboard */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <GlassCard className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold text-white flex items-center gap-2">
              <MousePointerClick className="w-4 h-4 text-[#2ce6f5]" /> Mouse &amp; Pointer
            </div>
            <Btn
              size="sm"
              variant="ghost"
              onClick={() => {
                setX(cursor.x);
                setY(cursor.y);
              }}
            >
              <Crosshair className="w-3.5 h-3.5" /> Use Current
            </Btn>
          </div>
          <div className="grid grid-cols-4 gap-2 text-xs">
            <label className="space-y-1">
              <span className="text-[10px] text-[#7f98b5]">X</span>
              <input type="number" value={x} onChange={(e) => setX(Number(e.target.value))} className="w-full h-8 px-2 rounded-lg bg-[#050e1c] border border-white/12 text-white font-mono" />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-[#7f98b5]">Y</span>
              <input type="number" value={y} onChange={(e) => setY(Number(e.target.value))} className="w-full h-8 px-2 rounded-lg bg-[#050e1c] border border-white/12 text-white font-mono" />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-[#7f98b5]">Drag To X</span>
              <input type="number" value={toX} onChange={(e) => setToX(Number(e.target.value))} className="w-full h-8 px-2 rounded-lg bg-[#050e1c] border border-white/12 text-white font-mono" />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-[#7f98b5]">Drag To Y</span>
              <input type="number" value={toY} onChange={(e) => setToY(Number(e.target.value))} className="w-full h-8 px-2 rounded-lg bg-[#050e1c] border border-white/12 text-white font-mono" />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Btn size="sm" variant="secondary" onClick={() => run(`Move (${x},${y})`, () => window.screenDive.mouseMove(x, y, true))}>Move</Btn>
            <Btn size="sm" variant="amber" onClick={() => run(`Click (${x},${y})`, () => window.screenDive.mouseClick(x, y, 'left', false, true))}>Click</Btn>
            <Btn size="sm" variant="amber" onClick={() => run(`Double-click (${x},${y})`, () => window.screenDive.mouseClick(x, y, 'left', true, true))}>Double</Btn>
            <Btn size="sm" variant="amber" onClick={() => run(`Right-click (${x},${y})`, () => window.screenDive.mouseClick(x, y, 'right', false, true))}>Right</Btn>
            <Btn size="sm" variant="secondary" onClick={() => run('Drag', () => window.screenDive.mouseDrag(x, y, toX, toY))}>Drag</Btn>
            <Btn size="sm" variant="secondary" onClick={() => run('Scroll Down', () => window.screenDive.mouseScroll(x, y, 0, -4))}>Scroll ↓</Btn>
            <Btn size="sm" variant="secondary" onClick={() => run('Scroll Up', () => window.screenDive.mouseScroll(x, y, 0, 4))}>Scroll ↑</Btn>
          </div>
        </GlassCard>

        <GlassCard className="p-4 space-y-3">
          <div className="text-sm font-semibold text-white flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-[#2ce6f5]" /> Keyboard &amp; Shortcuts
          </div>
          <div className="flex gap-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Text to type via SendInput Unicode..."
              className="flex-1 h-8 px-3 rounded-lg bg-[#050e1c] border border-white/12 text-xs text-white"
            />
            <Btn size="sm" variant="amber" disabled={!text} onClick={() => run(`Type "${text}"`, () => window.screenDive.keyType(text))}>
              Type Text
            </Btn>
          </div>
          <div className="flex gap-2">
            <input
              value={hotkey}
              onChange={(e) => setHotkey(e.target.value)}
              placeholder="ctrl+shift+esc"
              className="flex-1 h-8 px-3 rounded-lg bg-[#050e1c] border border-white/12 text-xs text-white font-mono"
            />
            <Btn
              size="sm"
              variant="secondary"
              onClick={() => run(`Hotkey ${hotkey}`, () => window.screenDive.keyHotkey(hotkey.split('+').map((k) => k.trim())))}
            >
              Send Chord
            </Btn>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              ['Win+D', ['win', 'd']],
              ['Alt+Tab', ['alt', 'tab']],
              ['Ctrl+C', ['ctrl', 'c']],
              ['Ctrl+V', ['ctrl', 'v']],
              ['Ctrl+Z', ['ctrl', 'z']],
              ['Enter', ['enter']],
              ['Esc', ['esc']],
            ].map(([label, keys]) => (
              <button
                key={label as string}
                onClick={() => run(label as string, () => window.screenDive.keyHotkey(keys as string[]))}
                className="px-2.5 py-1 rounded-lg bg-[#071324] hover:bg-[#142d4f] border border-white/10 text-[11px] font-mono text-[#c6e2ff] cursor-pointer"
              >
                {label as string}
              </button>
            ))}
          </div>
        </GlassCard>
      </div>

      {/* App Navigation & Window Organizer */}
      <GlassCard className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold text-white flex items-center gap-2">
            <AppWindow className="w-4 h-4 text-[#2ce6f5]" /> Navigate Between Applications ({windows.length})
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              value={appSwitchName}
              onChange={(e) => setAppSwitchName(e.target.value)}
              placeholder="Switch or open app..."
              className="h-7 w-40 px-2.5 rounded-lg bg-[#050e1c] border border-white/12 text-[11px] text-white"
            />
            <Btn size="sm" variant="primary" disabled={!appSwitchName.trim()} onClick={() => run(`Switch ${appSwitchName}`, () => window.screenDive.openOrFocusApp(appSwitchName))}>
              Go
            </Btn>
            <Btn size="sm" variant="secondary" onClick={() => run('Next App', () => window.screenDive.cycleApps('next'))}>
              <ArrowLeftRight className="w-3 h-3" /> Cycle App
            </Btn>
            <Btn size="sm" variant="secondary" onClick={() => run('Snap Left', () => window.screenDive.snapWindow('left'))}>
              <PanelLeft className="w-3 h-3" />
            </Btn>
            <Btn size="sm" variant="secondary" onClick={() => run('Snap Right', () => window.screenDive.snapWindow('right'))}>
              <PanelRight className="w-3 h-3" />
            </Btn>
            {[
              ['side_by_side', 'Side by Side'],
              ['focus_sidebar', 'Focus + Sidebar'],
              ['grid', 'Grid'],
            ].map(([id, label]) => (
              <Btn key={id} size="sm" variant="secondary" onClick={() => run(`Arrange ${label}`, () => window.screenDive.arrangeWindows(id, state?.activeMonitorIndex))}>
                <LayoutGrid className="w-3 h-3" /> {label}
              </Btn>
            ))}
            <Btn size="sm" variant="ghost" onClick={loadWindows}>
              <RefreshCw className="w-3.5 h-3.5" />
            </Btn>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
          {windows.map((w) => (
            <div key={w.hwnd} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#071324] border border-white/6">
              <div className="min-w-0">
                <div className="text-xs font-medium text-white truncate flex items-center gap-1.5">
                  {w.isForeground && <span className="w-1.5 h-1.5 rounded-full bg-[#2ce6f5]" />}
                  {w.title}
                </div>
                <div className="text-[10px] font-mono text-[#6c87a6] truncate">
                  {w.processName} · {w.bounds.width}×{w.bounds.height} · {w.state}
                  {w.sensitive ? ' · SHIELDED' : ''}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button title="Focus" onClick={() => run('Focus', () => window.screenDive.windowAction(w.hwnd, 'focus'))} className="px-2 py-1 rounded-md bg-white/5 hover:bg-[#2ce6f5]/20 text-[10px] text-[#c8e4ff] cursor-pointer">Focus</button>
                <button title="Snap Left" onClick={() => run('Snap Left', () => window.screenDive.snapWindow('left', w.hwnd))} className="p-1 rounded-md bg-white/5 hover:bg-white/15 text-[#9eb4cc] cursor-pointer"><PanelLeft className="w-3 h-3" /></button>
                <button title="Snap Right" onClick={() => run('Snap Right', () => window.screenDive.snapWindow('right', w.hwnd))} className="p-1 rounded-md bg-white/5 hover:bg-white/15 text-[#9eb4cc] cursor-pointer"><PanelRight className="w-3 h-3" /></button>
                <button title="Minimize" onClick={() => run('Minimize', () => window.screenDive.windowAction(w.hwnd, 'minimize'))} className="p-1 rounded-md bg-white/5 hover:bg-white/15 text-[#9eb4cc] cursor-pointer"><Minimize2 className="w-3 h-3" /></button>
                <button title="Maximize" onClick={() => run('Maximize', () => window.screenDive.windowAction(w.hwnd, 'maximize'))} className="p-1 rounded-md bg-white/5 hover:bg-white/15 text-[#9eb4cc] cursor-pointer"><Maximize2 className="w-3 h-3" /></button>
                <button title="Close" onClick={() => run('Close', () => window.screenDive.windowAction(w.hwnd, 'close'))} className="p-1 rounded-md bg-white/5 hover:bg-[#ff4d6d]/30 text-[#ff7d95] cursor-pointer"><X className="w-3 h-3" /></button>
              </div>
            </div>
          ))}
        </div>
      </GlassCard>

      {/* Application Launcher */}
      <GlassCard className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="text-sm font-semibold text-white flex items-center gap-2">
            <Rocket className="w-4 h-4 text-[#60f2b0]" /> Application Launcher ({apps.length} discovered)
          </div>
          <input
            value={appQuery}
            onChange={(e) => setAppQuery(e.target.value)}
            placeholder="Filter installed apps..."
            className="h-8 w-56 px-3 rounded-lg bg-[#050e1c] border border-white/12 text-xs text-white"
          />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 max-h-52 overflow-y-auto pr-1">
          {filteredApps.map((a) => (
            <button
              key={a.path}
              onClick={() => run(`Launch ${a.name}`, () => window.screenDive.launchApp(a.path))}
              className="text-left p-2.5 rounded-xl bg-[#071324] hover:bg-[#122949] border border-white/6 hover:border-[#2ce6f5]/35 transition cursor-pointer"
            >
              <div className="text-xs font-medium text-white truncate">{a.name}</div>
              <div className="text-[10px] text-[#6c87a6] truncate">{a.category}</div>
            </button>
          ))}
        </div>
      </GlassCard>
    </div>
  );
}
