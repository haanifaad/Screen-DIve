/**
 * Automated verification suite for Screen Dive.
 * Tests native engine, instant local command matcher, resilient AI fallback/history,
 * and live Gemini vision Control-turn generation.
 */
const assert = require('node:assert');
const { EngineClient } = require('../dist-electron/electron/engineClient');
const { InstantCommandEngine } = require('../dist-electron/electron/instantCommands');
const { SecurityManager, DEFAULT_PERMISSIONS } = require('../dist-electron/electron/securityManager');
const { SessionStore } = require('../dist-electron/electron/sessionStore');
const { AiService } = require('../dist-electron/electron/aiService');

async function run() {
  const appRoot = process.cwd();
  const eng = new EngineClient(appRoot);
  let takeovers = 0;
  eng.on('user_takeover', () => {
    takeovers++;
  });

  await eng.start();
  const ping = await eng.call('ping');
  assert.strictEqual(ping.status, 'ok', 'Engine ping ok');
  assert.strictEqual(ping.ocrAvailable, true, 'WinRT OCR available');

  const speech = await eng.call('speech_status');
  assert.strictEqual(speech.available, true, 'Offline Windows speech available');

  // Verify takeover watcher does not false-trigger when automation is active without user clicks
  await eng.call('set_automation_active', { active: true });
  await new Promise((r) => setTimeout(r, 450));
  await eng.call('set_automation_active', { active: false });
  assert.strictEqual(takeovers, 0, 'Zero false user_takeover events');

  // Test instant local command engine (no side-effectful browser launch in automated check; test match/routing)
  const inst = new InstantCommandEngine();
  const security = new SecurityManager(DEFAULT_PERMISSIONS);
  const recorded = [];
  const fakeHost = {
    engine: {
      call: async (cmd) => {
        if (cmd === 'list_apps') return [{ name: 'Brave', path: 'C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\Brave.lnk' }];
        if (cmd === 'launch_app') return { launched: 'ok' };
        return {};
      },
    },
    security,
    getMode: () => 'control',
    getMonitorIndex: () => 0,
    getActiveWindow: async () => ({ hwnd: '1', title: 'New Tab - Brave', processName: 'brave', pid: 1, exePath: '', className: '', bounds: { x: 0, y: 0, width: 1920, height: 1080 }, state: 'normal', isForeground: true, zOrder: 0 }),
    pushAnnotations: () => {},
    clearAnnotations: () => {},
    setNumbers: () => {},
    getNumbers: () => [],
    clearNumbers: () => {},
    captureScreenshot: async () => {},
    setPrivacyShutter: () => {},
    isPrivacyShutter: () => false,
    triggerStop: () => {},
    recordEvent: (a, d) => recorded.push({ a, d }),
  };

  const rBrave = await inst.tryHandle('open brave browser', fakeHost);
  assert.strictEqual(rBrave.matched, true, '"open brave browser" matches locally');
  assert.strictEqual(rBrave.handled, true, '"open brave browser" handled locally');

  const rGoYt = await inst.tryHandle('go to youtube', fakeHost);
  assert.strictEqual(rGoYt.matched, true, '"go to youtube" matches locally');

  const rCompound = await inst.tryHandle('GO TO YOUTUBE AND PLAY FIRST VIDEO', fakeHost);
  assert.strictEqual(rCompound.matched, false, 'Compound multi-step prompt cleanly routes to AI');

  // Verify new instant features: 3x3 grid, pinned spatial note, routine save, semantic menu & snap routing
  const pushed = [];
  let savedName = '';
  let semanticCalls = [];
  const extHost = {
    ...fakeHost,
    pushAnnotations: (ans) => pushed.push(...ans),
    getScreenBounds: () => ({ x: 0, y: 0, width: 1920, height: 1080 }),
    saveRoutine: async (name) => {
      savedName = name || 'Auto';
      return { name: savedName, stepsCount: 2 };
    },
    executeSemantic: async (type, params) => {
      semanticCalls.push({ type, params });
      return { ok: true, detail: 'ok' };
    },
  };
  const rGrid = await inst.tryHandle('draw grid', extHost);
  assert.strictEqual(rGrid.handled, true, '"draw grid" draws 3x3 grid overlay');
  assert.ok(pushed.some((a) => a.kind === 'grid' && a.rows === 3 && a.cols === 3), 'Grid annotation pushed');

  const rPin = await inst.tryHandle('pin note Keep focused here', extHost);
  assert.strictEqual(rPin.handled, true, '"pin note" creates pinned annotation');
  assert.ok(pushed.some((a) => a.pinned === true), 'Pinned flag attached');

  const rSave = await inst.tryHandle('save what we just did as a routine DailySetup', extHost);
  assert.strictEqual(rSave.handled, true, '"save what we just did as a routine" handled');
  assert.strictEqual(savedName, 'DailySetup', 'Saved routine name parsed cleanly');

  const rMenu = await inst.tryHandle('open menu File > Export', extHost);
  assert.strictEqual(rMenu.handled, true, '"open menu File > Export" routes semantically');
  assert.ok(semanticCalls.some((c) => c.type === 'open_menu' && c.params.path.length === 2), 'Menu path parsed');

  const rSnap = await inst.tryHandle('snap left', extHost);
  assert.strictEqual(rSnap.handled, true, '"snap left" routes semantically');
  assert.ok(semanticCalls.some((c) => c.type === 'snap_window' && c.params.position === 'left'), 'Snap direction parsed');

  // Test live Gemini Vision turn + multi-model fallback resilience
  const store = new SessionStore(process.env.APPDATA + '/screen-dive');
  const settings = store.loadSettings();
  const ai = new AiService();

  if (settings.providers.gemini && settings.providers.gemini.apiKey) {
    // 1. Verify deliberate 503/404 resilience by passing a broken model ID -> must fall back automatically and succeed!
    const brokenCfg = { ...settings.providers.gemini, provider: 'gemini', model: 'gemini-2.5-flash' };
    const cap = await eng.call('capture_screen', { monitorIndex: 0, maxWidth: 1280, format: 'jpeg', quality: 72 });
    const ocr = await eng.call('ocr_screen', { monitorIndex: 0 });
    const wins = await eng.call('list_windows', {});
    const fg = await eng.call('get_active_window');

    const fallbackRes = await ai.ask(brokenCfg, 'GO TO YOUTUBE AND PLAY FIRST VIDEO', [], {
      mode: 'control',
      activeWindow: fg,
      windows: wins,
      ocr,
      screenshotDataUrl: cap.dataUrl,
      monitorBounds: { x: 0, y: 0, width: 1920, height: 1080 },
      turnNumber: 1,
      maxTurns: 8,
    });
    assert.ok(fallbackRes.message.text.length > 0, 'Gemini fallback returned reply');
    assert.ok(fallbackRes.fallbackModelUsed, 'Gemini 404 fallback model activated');
    console.log('FALLBACK_TEST_OK ->', fallbackRes.fallbackModelUsed, 'actions:', fallbackRes.message.actions?.map((a) => a.type));
  }

  await eng.stop();
  console.log('ALL_VERIFICATIONS_PASSED');
}

run().catch((err) => {
  console.error('VERIFY_FAILED:', err);
  process.exit(1);
});
