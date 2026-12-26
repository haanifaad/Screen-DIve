import React from 'react';
import {
  Bot,
  CircleDot,
  Crosshair,
  FolderClock,
  Home,
  Layers,
  Monitor,
  MousePointerClick,
  Puzzle,
  Settings,
  ShieldCheck,
  Workflow,
} from 'lucide-react';
import type { NavSection } from '../types/screendive';
import logoUrl from '../../assets/logo.png';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'live', label: 'Live View', icon: Monitor },
  { id: 'assistant', label: 'AI Assistant', icon: Bot },
  { id: 'control', label: 'Control', icon: MousePointerClick },
  { id: 'workflows', label: 'Workflows', icon: Workflow },
  { id: 'recorder', label: 'Recorder', icon: CircleDot },
  { id: 'inspector', label: 'Inspector', icon: Crosshair },
  { id: 'sessions', label: 'Sessions', icon: FolderClock },
  { id: 'extensions', label: 'Extensions', icon: Puzzle },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  active,
  onSelect,
  overlayVisible,
  onToggleOverlay,
  localOnly,
}: {
  active: NavSection;
  onSelect: (s: NavSection) => void;
  overlayVisible: boolean;
  onToggleOverlay: () => void;
  localOnly: boolean;
}) {
  return (
    <aside className="w-[216px] shrink-0 h-full bg-[#050d1a]/90 border-r border-[#2ce6f5]/12 flex flex-col px-3 py-3 select-none">
      {/* Brand header */}
      <div className="flex items-center gap-2.5 px-2 pb-4 mb-2 border-b border-white/6">
        <img
          src={logoUrl}
          alt="Screen Dive"
          className="w-9 h-9 rounded-xl shadow-[0_0_20px_rgba(44,230,245,0.28)]"
        />
        <div className="min-w-0">
          <div className="text-[13px] font-bold tracking-[0.14em] text-white leading-tight">
            SCREEN DIVE
          </div>
          <div className="text-[10px] text-[#5cccd9] tracking-wide mt-0.5">
            See. Control. Interact.
          </div>
        </div>
      </div>

      {/* 10 Primary Navigation Sections */}
      <nav className="flex-1 flex flex-col gap-1 overflow-y-auto pr-0.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelect(item.id)}
              className={`group flex items-center gap-2.5 px-3 py-2 rounded-xl text-[12.5px] font-medium transition duration-150 cursor-pointer text-left ${
                isActive
                  ? 'bg-[#2ce6f5]/14 text-white border border-[#2ce6f5]/35 shadow-[0_0_16px_rgba(44,230,245,0.12)]'
                  : 'text-[#8ea7c4] hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 transition ${
                  isActive ? 'text-[#2ce6f5]' : 'text-[#6c87a6] group-hover:text-[#9deef5]'
                }`}
              />
              <span className="truncate">{item.label}</span>
              {isActive && <span className="ml-auto w-1.5 h-1.5 rounded-full bg-[#2ce6f5]" />}
            </button>
          );
        })}
      </nav>

      {/* Bottom quick status card */}
      <div className="mt-3 pt-3 border-t border-white/6 space-y-2">
        <button
          onClick={onToggleOverlay}
          className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-[11px] font-medium border transition cursor-pointer ${
            overlayVisible
              ? 'bg-[#2ce6f5]/14 border-[#2ce6f5]/38 text-[#63f1ff]'
              : 'bg-[#0b192c] border-white/8 text-[#8ea7c4] hover:text-white'
          }`}
        >
          <span className="flex items-center gap-2">
            <Layers className="w-3.5 h-3.5" />
            Desktop Overlay
          </span>
          <span className="text-[10px] font-bold uppercase">{overlayVisible ? 'ON' : 'OFF'}</span>
        </button>

        <div className="px-2.5 py-2 rounded-xl bg-[#0a1728] border border-white/6 flex items-center justify-between text-[10px]">
          <span className="flex items-center gap-1.5 text-[#8ea7c4]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#60f2b0]" />
            {localOnly ? 'Local-Only' : 'Independent'}
          </span>
          <span className="font-mono text-[#5f7a99]">v1.0</span>
        </div>
      </div>
    </aside>
  );
}
