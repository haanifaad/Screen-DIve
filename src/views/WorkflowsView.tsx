import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Clock,
  FlaskConical,
  Play,
  Plus,
  Save,
  Square,
  Trash2,
  Workflow,
} from 'lucide-react';
import type {
  AppSnapshotState,
  WorkflowDefinition,
  WorkflowRunLog,
  WorkflowStep,
} from '../types/screendive';
import { Btn, EmptyState, GlassCard, Pill, SectionHeader, Toggle } from '../components/ui';

const STEP_TYPES: Array<{ type: WorkflowStep['type']; label: string; defaultParams: Record<string, unknown> }> = [
  { type: 'open_or_focus_app', label: 'Open / Focus App', defaultParams: { app: 'Notepad' } },
  { type: 'click_element', label: 'Click Button / Menu (UIA/OCR)', defaultParams: { name: 'File' } },
  { type: 'open_menu', label: 'Navigate Menu Path', defaultParams: { path: ['File', 'Save As'] } },
  { type: 'type_into', label: 'Type Into Named Field', defaultParams: { field: 'Search', text: 'Screen Dive', pressEnter: true } },
  { type: 'press_enter', label: 'Press Enter', defaultParams: {} },
  { type: 'snap_window', label: 'Snap Active Window', defaultParams: { position: 'left' } },
  { type: 'cycle_apps', label: 'Switch App (Next/Prev)', defaultParams: { direction: 'next' } },
  { type: 'open_url', label: 'Open URL in Browser', defaultParams: { url: 'https://google.com' } },
  { type: 'click', label: 'Mouse Click (Coords)', defaultParams: { x: 640, y: 400 } },
  { type: 'double_click', label: 'Double Click', defaultParams: { x: 640, y: 400 } },
  { type: 'right_click', label: 'Right Click', defaultParams: { x: 640, y: 400 } },
  { type: 'move', label: 'Move Cursor', defaultParams: { x: 640, y: 400 } },
  { type: 'type', label: 'Type Text', defaultParams: { text: 'Hello Screen Dive' } },
  { type: 'hotkey', label: 'Keyboard Shortcut', defaultParams: { keys: 'ctrl+s' } },
  { type: 'scroll', label: 'Scroll', defaultParams: { x: 640, y: 400, deltaY: -3 } },
  { type: 'wait', label: 'Wait (ms)', defaultParams: { ms: 600 } },
  { type: 'wait_for_text', label: 'Wait for Text (OCR)', defaultParams: { text: 'Ready', timeoutMs: 8000 } },
  { type: 'wait_for_window', label: 'Wait for Window', defaultParams: { title: 'Notepad', timeoutMs: 8000 } },
  { type: 'if_text_visible', label: 'If Text Visible (Skip Next if False)', defaultParams: { text: 'Error' } },
  { type: 'if_window_active', label: 'If Window Active', defaultParams: { title: 'Code' } },
  { type: 'focus_window', label: 'Focus Window', defaultParams: { title: 'Notepad' } },
  { type: 'arrange_windows', label: 'Arrange Windows', defaultParams: { layout: 'focus_sidebar' } },
  { type: 'screenshot', label: 'Save Screenshot', defaultParams: { label: 'Step Capture' } },
  { type: 'ocr_extract', label: 'Extract Screen OCR', defaultParams: { saveToVar: 'ocrText' } },
  { type: 'annotate', label: 'Overlay Callout', defaultParams: { x: 200, y: 120, label: 'Look here!', pinned: true } },
  { type: 'set_variable', label: 'Set Variable', defaultParams: { key: 'status', value: 'ok' } },
  { type: 'notify', label: 'Overlay Notification', defaultParams: { message: 'Step done!' } },
];

export function WorkflowsView({ state }: { state: AppSnapshotState | null }) {
  const [workflows, setWorkflows] = useState<WorkflowDefinition[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<WorkflowDefinition | null>(null);
  const [runLogs, setRunLogs] = useState<WorkflowRunLog[]>([]);
  const [running, setRunning] = useState(false);
  const [addType, setAddType] = useState<WorkflowStep['type']>('wait');

  const load = async () => {
    const list = await window.screenDive.listWorkflows();
    setWorkflows(list);
    if (!selectedId && list.length > 0) {
      setSelectedId(list[0].id);
      setDraft(structuredClone(list[0]));
    }
  };

  useEffect(() => {
    void load();
    const off = window.screenDive.onWorkflowLog((log) => {
      setRunLogs((prev) => [log, ...prev].slice(0, 80));
    });
    return off;
  }, []);

  const selectWf = (wf: WorkflowDefinition) => {
    setSelectedId(wf.id);
    setDraft(structuredClone(wf));
    setRunLogs([]);
  };

  const createNew = () => {
    const now = new Date().toISOString();
    const wf: WorkflowDefinition = {
      id: `wf_${Date.now()}`,
      name: 'New Visual Workflow',
      description: 'Reusable step-by-step desktop automation',
      category: 'Custom',
      variables: { target: '' },
      steps: [
        { id: `s_${Date.now()}`, type: 'screenshot', label: 'Capture initial frame', params: { label: 'Start' }, onError: 'skip', retries: 0 },
      ],
      createdAt: now,
      updatedAt: now,
    };
    setSelectedId(wf.id);
    setDraft(wf);
  };

  const saveDraft = async () => {
    if (!draft) return;
    const saved = await window.screenDive.saveWorkflow(draft);
    setDraft(structuredClone(saved));
    await load();
  };

  const deleteDraft = async () => {
    if (!draft) return;
    await window.screenDive.deleteWorkflow(draft.id);
    setSelectedId(null);
    setDraft(null);
    await load();
  };

  const runDraft = async (dryRun: boolean) => {
    if (!draft) return;
    await saveDraft();
    setRunLogs([]);
    setRunning(true);
    try {
      await window.screenDive.runWorkflow(draft.id, dryRun);
      await load();
    } finally {
      setRunning(false);
    }
  };

  const addStep = () => {
    if (!draft) return;
    const tpl = STEP_TYPES.find((t) => t.type === addType)!;
    const step: WorkflowStep = {
      id: `s_${Date.now()}`,
      type: tpl.type,
      label: tpl.label,
      params: { ...tpl.defaultParams },
      onError: 'abort',
      retries: 1,
    };
    setDraft({ ...draft, steps: [...draft.steps, step] });
  };

  const moveStep = (idx: number, dir: -1 | 1) => {
    if (!draft) return;
    const next = [...draft.steps];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setDraft({ ...draft, steps: next });
  };

  const updateStep = (idx: number, patch: Partial<WorkflowStep>) => {
    if (!draft) return;
    setDraft({ ...draft, steps: draft.steps.map((s, i) => (i === idx ? { ...s, ...patch } : s)) });
  };

  const saveRecentRoutine = async () => {
    const wf = await window.screenDive.saveRecentAsRoutine();
    await load();
    setSelectedId(wf.id);
    setDraft(structuredClone(wf));
  };

  return (
    <div className="sd-fade-in h-full flex flex-col gap-4">
      <SectionHeader
        title="Workflows"
        subtitle="Visual workflow builder with variables, conditions, wait-for-element/OCR, scheduling & recorded routines"
        actions={
          <>
            <Btn size="sm" variant="secondary" onClick={saveRecentRoutine} title="Turn what Screen Dive just did into a reusable routine">
              <Workflow className="w-3.5 h-3.5 text-[#60f2b0]" /> Save Recent Routine
            </Btn>
            <Btn size="sm" variant="secondary" onClick={createNew}>
              <Plus className="w-3.5 h-3.5" /> New Workflow
            </Btn>
            {draft && (
              <>
                <Btn size="sm" variant="secondary" onClick={saveDraft}>
                  <Save className="w-3.5 h-3.5" /> Save
                </Btn>
                <Btn size="sm" variant="secondary" onClick={() => runDraft(true)} disabled={running}>
                  <FlaskConical className="w-3.5 h-3.5 text-[#2ce6f5]" /> Test (Dry Run)
                </Btn>
                {running ? (
                  <Btn size="sm" variant="danger" onClick={() => window.screenDive.abortWorkflow()}>
                    <Square className="w-3.5 h-3.5 fill-current" /> Abort
                  </Btn>
                ) : (
                  <Btn size="sm" variant="mint" onClick={() => runDraft(false)}>
                    <Play className="w-3.5 h-3.5" /> Run Workflow
                  </Btn>
                )}
              </>
            )}
          </>
        }
      />

      <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Saved workflows list */}
        <GlassCard className="xl:col-span-3 p-3 flex flex-col min-h-0">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6cdff0] px-1 mb-2">
            Library ({workflows.length})
          </div>
          <div className="flex-1 overflow-y-auto space-y-1.5">
            {workflows.map((wf) => (
              <button
                key={wf.id}
                onClick={() => selectWf(wf)}
                className={`w-full text-left p-2.5 rounded-xl border transition cursor-pointer ${
                  selectedId === wf.id
                    ? 'bg-[#2ce6f5]/14 border-[#2ce6f5]/40 text-white'
                    : 'bg-[#071324] border-white/6 text-[#9eb4cc] hover:text-white'
                }`}
              >
                <div className="text-xs font-semibold truncate">{wf.name}</div>
                <div className="flex items-center justify-between mt-1 text-[10px] text-[#6c87a6]">
                  <span>{wf.steps.length} steps · {wf.category}</span>
                  {wf.lastRunStatus && (
                    <Pill tone={wf.lastRunStatus === 'success' ? 'mint' : wf.lastRunStatus === 'dry_run' ? 'cyan' : 'danger'}>
                      {wf.lastRunStatus}
                    </Pill>
                  )}
                </div>
              </button>
            ))}
          </div>
        </GlassCard>

        {/* Visual Step Builder */}
        <GlassCard className="xl:col-span-6 p-4 flex flex-col min-h-0 gap-3 overflow-y-auto">
          {!draft ? (
            <EmptyState
              icon={<Workflow className="w-6 h-6" />}
              title="Select or create a workflow"
              description="Chain visual steps, OCR checks, window layouts, and conditions into reusable automations."
            />
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <input
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  className="md:col-span-2 h-9 px-3 rounded-xl bg-[#050e1c] border border-[#2ce6f5]/25 text-sm font-semibold text-white"
                />
                <div className="flex items-center justify-end gap-2">
                  <Btn size="sm" variant="danger" onClick={deleteDraft}>
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </Btn>
                </div>
              </div>

              <input
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                placeholder="Description"
                className="h-8 px-3 rounded-lg bg-[#050e1c] border border-white/10 text-xs text-[#c8e4ff]"
              />

              {/* Schedule toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#071324] border border-white/6 text-xs">
                <div className="flex items-center gap-2 text-[#a8c4e0]">
                  <Clock className="w-3.5 h-3.5 text-[#2ce6f5]" />
                  Repeat schedule
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={10}
                    value={draft.scheduleIntervalSec ?? 60}
                    onChange={(e) => setDraft({ ...draft, scheduleIntervalSec: Number(e.target.value) })}
                    className="w-20 h-7 px-2 rounded-md bg-[#050e1c] border border-white/12 text-white font-mono text-[11px]"
                  />
                  <span className="text-[11px] text-[#7f98b5]">sec</span>
                  <Toggle
                    checked={Boolean(draft.scheduleEnabled)}
                    onChange={(v) => setDraft({ ...draft, scheduleEnabled: v })}
                  />
                </div>
              </div>

              {/* Steps Flow */}
              <div className="space-y-2">
                {draft.steps.map((s, idx) => (
                  <div key={s.id} className="p-3 rounded-xl bg-[#071324] border border-[#2ce6f5]/18 space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-[#2ce6f5]/20 text-[#2ce6f5] text-[10px] font-bold flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <input
                        value={s.label}
                        onChange={(e) => updateStep(idx, { label: e.target.value })}
                        className="flex-1 h-7 px-2 rounded-lg bg-[#050e1c] border border-white/8 text-xs text-white"
                      />
                      <Pill tone="slate">{s.type}</Pill>
                      <button onClick={() => moveStep(idx, -1)} className="p-1 text-[#7f98b5] hover:text-white cursor-pointer"><ArrowUp className="w-3.5 h-3.5" /></button>
                      <button onClick={() => moveStep(idx, 1)} className="p-1 text-[#7f98b5] hover:text-white cursor-pointer"><ArrowDown className="w-3.5 h-3.5" /></button>
                      <button
                        onClick={() => setDraft({ ...draft, steps: draft.steps.filter((_, i) => i !== idx) })}
                        className="p-1 text-[#ff7d95] hover:text-[#ff4d6d] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <input
                        value={JSON.stringify(s.params)}
                        onChange={(e) => {
                          try {
                            updateStep(idx, { params: JSON.parse(e.target.value) });
                          } catch {
                            // keep editing
                          }
                        }}
                        className="flex-1 min-w-[200px] h-7 px-2 rounded-lg bg-[#050e1c] border border-white/8 font-mono text-[10.5px] text-[#9deef5]"
                      />
                      <select
                        value={s.onError}
                        onChange={(e) => updateStep(idx, { onError: e.target.value as WorkflowStep['onError'] })}
                        className="h-7 px-2 rounded-lg bg-[#050e1c] border border-white/10 text-[10.5px] text-white"
                      >
                        <option value="abort">On error: Abort</option>
                        <option value="skip">On error: Skip</option>
                        <option value="retry">On error: Retry</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>

              {/* Add Step Bar */}
              <div className="flex items-center gap-2 pt-2 border-t border-white/8">
                <select
                  value={addType}
                  onChange={(e) => setAddType(e.target.value as WorkflowStep['type'])}
                  className="flex-1 h-8 px-2.5 rounded-lg bg-[#050e1c] border border-[#2ce6f5]/25 text-xs text-white"
                >
                  {STEP_TYPES.map((t) => (
                    <option key={t.type} value={t.type}>{t.label} ({t.type})</option>
                  ))}
                </select>
                <Btn size="sm" variant="primary" onClick={addStep}>
                  <Plus className="w-3.5 h-3.5" /> Add Step
                </Btn>
              </div>
            </>
          )}
        </GlassCard>

        {/* Live Execution Trace */}
        <GlassCard className="xl:col-span-3 p-3 flex flex-col min-h-0">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6cdff0] px-1 mb-2">
            Execution Trace ({runLogs.length})
          </div>
          <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
            {runLogs.length === 0 ? (
              <div className="text-xs text-[#6c87a6] py-8 text-center">
                Run or Test (Dry Run) a workflow to see live step-by-step traces here.
              </div>
            ) : (
              runLogs.map((l, i) => (
                <div key={i} className="p-2 rounded-lg bg-[#071324] border border-white/6 text-[11px]">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-medium text-white truncate">{l.stepLabel}</span>
                    <Pill tone={l.status === 'ok' ? 'mint' : l.status === 'dry_run' ? 'cyan' : l.status === 'running' ? 'amber' : 'danger'}>
                      {l.status}
                    </Pill>
                  </div>
                  <div className="text-[10px] text-[#7f98b5] mt-0.5 break-words">{l.detail}</div>
                </div>
              ))
            )}
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
