import React, { useEffect, useRef, useState } from 'react';
import type { AppSnapshotState, CaptureResult, NavSection } from './types/screendive';
import { ContinuousVoiceController } from './services/continuousVoice';
import { Sidebar } from './components/Sidebar';
import { Titlebar } from './components/Titlebar';
import { AnnotationEditor } from './components/AnnotationEditor';
import { HomeView } from './views/HomeView';
import { LiveView } from './views/LiveView';
import { AssistantView } from './views/AssistantView';
import { ControlView } from './views/ControlView';
import { WorkflowsView } from './views/WorkflowsView';
import { RecorderView } from './views/RecorderView';
import { InspectorView } from './views/InspectorView';
import { SessionsView } from './views/SessionsView';
import { ExtensionsView } from './views/ExtensionsView';
import { SettingsView } from './views/SettingsView';

export function App() {
  const [section, setSection] = useState<NavSection>('home');
  const [state, setState] = useState<AppSnapshotState | null>(null);
  const [pendingPrompt, setPendingPrompt] = useState('');
  const [annotateCap, setAnnotateCap] = useState<CaptureResult | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const voiceRef = useRef<ContinuousVoiceController | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  useEffect(() => {
    const vc = new ContinuousVoiceController();
    voiceRef.current = vc;
    window.screenDive.getState().then(setState).catch(() => {});
    const offState = window.screenDive.onStateChange(setState);
    const offStop = window.screenDive.onEmergencyStop((src) => {
      notify(`EMERGENCY STOP triggered (${src})`);
    });
    const offRedirect = window.screenDive.onRedirectNotice((txt) => {
      notify(`Live redirect queued: ${txt}`);
    });
    const offVoiceCtrl = window.screenDive.onVoiceControl((cmd) => {
      if (cmd.active && cmd.engine !== 'offline-sapi') {
        vc.updateConfig(cmd.engine, cmd.silenceMs);
        vc.start(cmd.engine, cmd.silenceMs).catch((err) => {
          const msg = err instanceof Error ? err.message : 'Microphone unavailable';
          notify(`Mic error: ${msg}`);
          void window.screenDive.voiceSetActive(false);
        });
      } else {
        vc.stop();
      }
    });
    const offNav = window.screenDive.onNavigate(setSection);
    return () => {
      vc.stop();
      offState();
      offStop();
      offRedirect();
      offVoiceCtrl();
      offNav();
    };
  }, []);

  const handleQuickPrompt = (prompt: string) => {
    setPendingPrompt(prompt);
    setSection('assistant');
  };

  const handleCaptureToEditor = async () => {
    const cap = await window.screenDive.captureScreen({
      monitorIndex: state?.activeMonitorIndex ?? 0,
      format: 'png',
    });
    if (cap.redacted) {
      notify(`Capture shielded: ${cap.redactReason}`);
      return;
    }
    setAnnotateCap(cap);
  };

  const handleToggleSession = async () => {
    if (state?.sessionActive) {
      const ended = await window.screenDive.stopSession();
      if (ended) notify(`Session saved: ${ended.title}`);
    } else {
      const started = await window.screenDive.startSession();
      notify(`Session started: ${started.title}`);
    }
  };

  const saveAnnotated = async (dataUrl: string, label: string, width: number, height: number) => {
    const saved = await window.screenDive.saveScreenshot(
      label,
      dataUrl,
      width,
      height,
      state?.activeMonitorIndex ?? 0
    );
    setAnnotateCap(null);
    notify(`Saved annotated screenshot: ${saved.filename}`);
  };

  return (
    <div className="h-screen w-screen flex sd-app-bg text-[#eaf4ff] overflow-hidden">
      <Sidebar
        active={section}
        onSelect={setSection}
        overlayVisible={Boolean(state?.overlayVisible)}
        onToggleOverlay={() => void window.screenDive.setOverlayVisible(!state?.overlayVisible)}
        localOnly={Boolean(state?.settings.permissions.localProcessingOnly)}
      />

      <div className="flex-1 min-w-0 flex flex-col h-full">
        <Titlebar
          state={state}
          onSetMode={(m) => void window.screenDive.setMode(m)}
          onEmergencyStop={() => void window.screenDive.triggerEmergencyStop('titlebar')}
          onResetStop={() => void window.screenDive.resetEmergencyStop()}
          onToggleHud={() => void window.screenDive.setHudVisible(!state?.hudVisible)}
          onToggleSession={() => void handleToggleSession()}
        />

        <main className="flex-1 min-h-0 overflow-y-auto p-5">
          {section === 'home' && (
            <HomeView
              state={state}
              onNavigate={setSection}
              onQuickPrompt={handleQuickPrompt}
              onCapture={() => void handleCaptureToEditor()}
            />
          )}
          {section === 'live' && <LiveView state={state} onAnnotateCapture={setAnnotateCap} />}
          {section === 'assistant' && (
            <AssistantView
              state={state}
              pendingPrompt={pendingPrompt}
              onClearPendingPrompt={() => setPendingPrompt('')}
              onNavigate={setSection}
            />
          )}
          {section === 'control' && <ControlView state={state} />}
          {section === 'workflows' && <WorkflowsView state={state} />}
          {section === 'recorder' && <RecorderView state={state} onAnnotateCapture={setAnnotateCap} />}
          {section === 'inspector' && <InspectorView state={state} />}
          {section === 'sessions' && <SessionsView />}
          {section === 'extensions' && <ExtensionsView />}
          {section === 'settings' && <SettingsView state={state} />}
        </main>
      </div>

      {annotateCap && (
        <AnnotationEditor
          imageUrl={annotateCap.dataUrl}
          onSave={(d, l, w, h) => void saveAnnotated(d, l, w, h)}
          onClose={() => setAnnotateCap(null)}
        />
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-[#0b1f38]/95 border border-[#2ce6f5]/45 shadow-[0_0_24px_rgba(44,230,245,0.25)] text-xs font-medium text-white sd-fade-in">
          {toast}
        </div>
      )}
    </div>
  );
}
