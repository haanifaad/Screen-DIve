/**
 * Live end-to-end test of Screen Dive's virtual mouse & keyboard control on Windows.
 * Launches a clean Notepad window, drives real virtual mouse + keyboard input,
 * verifies the typed text actually appears on screen via offline WinRT OCR,
 * tests background virtual input without cursor movement, and closes Notepad cleanly.
 */
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const { EngineClient } = require('../dist-electron/electron/engineClient');
const { SessionStore } = require('../dist-electron/electron/sessionStore');
const { AiService } = require('../dist-electron/electron/aiService');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run() {
  const eng = new EngineClient(process.cwd());
  await eng.start();

  // Launch clean Notepad instance
  const np = spawn('notepad.exe', [], { detached: true, stdio: 'ignore' });
  np.unref();
  await sleep(1100);

  const wins = await eng.call('list_windows', {});
  const npWin = wins.find((w) => w.processName.toLowerCase().includes('notepad'));
  assert.ok(npWin, 'Notepad window opened');

  try {
    // 1. Focus Notepad & position cleanly, then wait for WinUI Text editor to finish mounting
    await eng.call('window_action', { hwnd: npWin.hwnd, action: 'focus' });
    await eng.call('window_action', { hwnd: npWin.hwnd, action: 'move_resize', x: 180, y: 120, width: 760, height: 480 });
    await sleep(500);

    let uiaField = { found: false, bounds: { x: 190, y: 215, width: 720, height: 320 } };
    for (let i = 0; i < 8; i++) {
      uiaField = await eng.call('uia_find_field', { query: '' });
      if (uiaField.found) break;
      await sleep(250);
    }
    console.log('UIA_FIELD:', JSON.stringify(uiaField));
    assert.strictEqual(uiaField.found, true, 'uia_find_field located Notepad editor control');
    assert.ok(uiaField.bounds && uiaField.bounds.width >= 50, 'uia_find_field returned valid bounds');

    // 2. Virtual mouse click inside Notepad text area with cursor-restore enabled
    await eng.call('mouse_move', { x: 90, y: 90, smooth: false });
    await sleep(60);
    const restoreBase = await eng.call('get_cursor');
    const cx = uiaField.bounds.x + Math.round(uiaField.bounds.width / 2);
    const cy = uiaField.bounds.y + Math.round(uiaField.bounds.height / 3);
    await eng.call('mouse_click', { x: cx, y: cy, button: 'left', smooth: true, restoreCursor: true });
    await sleep(150);
    const restoreAfter = await eng.call('get_cursor');
    assert.ok(
      Math.abs(restoreAfter.x - restoreBase.x) <= 2 && Math.abs(restoreAfter.y - restoreBase.y) <= 2,
      `restoreCursor returned physical cursor (${restoreBase.x},${restoreBase.y} -> ${restoreAfter.x},${restoreAfter.y})`
    );

    // 2b. Verify UIA element discovery + dialog radar on live Notepad
    const uiaFile = await eng.call('uia_click_by_name', { query: 'File', invokeOnly: false });
    console.log('UIA_BTN_FILE:', JSON.stringify(uiaFile));
    assert.strictEqual(uiaFile.found, true, 'uia_click_by_name located File menu control');

    const dialogs = await eng.call('detect_dialogs', {});
    assert.ok(Array.isArray(dialogs), 'detect_dialogs returned an array');

    // Open a clean empty tab so Windows 11 Notepad session restore does not pollute OCR
    await eng.call('key_hotkey', { keys: ['ctrl', 'n'] });
    await sleep(250);
    await eng.call('mouse_click', { x: cx, y: cy, button: 'left', smooth: false, restoreCursor: true });
    await sleep(120);
    await eng.call('key_hotkey', { keys: ['ctrl', 'a'] });
    await eng.call('key_press', { key: 'backspace' });
    await sleep(120);

    // 3. Virtual keyboard type (Unicode + scan codes, default 10ms pacing)
    const phrase1 = 'SCREENDIVE VIRTUAL KEYBOARD OK';
    await eng.call('key_type', { text: phrase1 + '\n', delayMs: 12 });
    await sleep(300);

    // 4. Cursor-free background virtual type (PostMessage WM_CHAR to focused child HWND)
    const cursorBefore = await eng.call('get_cursor');
    await eng.call('virtual_click', { x: cx, y: cy + 40, button: 'left' });
    await eng.call('virtual_type', { text: 'BACKGROUND VIRTUAL OK' });
    const cursorAfter = await eng.call('get_cursor');
    assert.strictEqual(cursorBefore.x, cursorAfter.x, 'Background virtual input kept physical cursor free');

    await sleep(400);

    // 5. Verify via offline OCR that the text actually landed inside Notepad on screen
    const ocr = await eng.call('ocr_screen', {
      monitorIndex: 0,
      region: { x: 180, y: 120, width: 760, height: 480 },
    });
    const text = (ocr.fullText || '').toUpperCase();
    console.log('NOTEPAD_OCR:', JSON.stringify(text));
    assert.ok(text.includes('SCREENDIVE') && text.includes('KEYBOARD'), 'SendInput virtual keyboard rendered in Notepad');
    assert.ok(text.includes('BACKGROUND'), 'Background WM_CHAR virtual keyboard rendered in Notepad');

    // 6. Verify AI chooses virtual mouse/keyboard actions against this live Notepad screenshot
    const store = new SessionStore(process.env.APPDATA + '/screen-dive');
    const settings = store.loadSettings();
    if (settings.providers.gemini && settings.providers.gemini.apiKey) {
      const cap = await eng.call('capture_screen', { monitorIndex: 0, maxWidth: 1280, format: 'jpeg', quality: 72 });
      const fg = await eng.call('get_active_window');
      const ai = new AiService();
      const res = await ai.ask(
        { ...settings.ai, provider: 'gemini', model: settings.providers.gemini.model, apiKey: settings.providers.gemini.apiKey, supportsVision: true },
        'Select all text in Notepad and type REPLACED BY AI',
        [],
        {
          mode: 'control',
          activeWindow: fg,
          windows: await eng.call('list_windows', {}),
          ocr,
          screenshotDataUrl: cap.dataUrl,
          monitorBounds: { x: 0, y: 0, width: 1920, height: 1080 },
          turnNumber: 1,
          maxTurns: 4,
        }
      );
      console.log('AI_ACTIONS:', JSON.stringify(res.message.actions?.map((a) => ({ type: a.type, params: a.params }))));
      assert.ok(Array.isArray(res.message.actions) && res.message.actions.length > 0, 'AI emitted virtual mouse/keyboard actions');
    }
  } finally {
    // Clean up Notepad without saving changes
    try {
      await eng.call('window_action', { hwnd: npWin.hwnd, action: 'focus' });
      await sleep(150);
      await eng.call('key_hotkey', { keys: ['ctrl', 'a'] });
      await eng.call('key_press', { key: 'backspace' });
      await sleep(100);
      await eng.call('window_action', { hwnd: npWin.hwnd, action: 'close' });
      await sleep(250);
      // If Windows 11 Notepad asks "Save changes?", press Don't Save via shortcut or tab
      const rem = await eng.call('list_windows', {});
      const still = rem.find((w) => w.hwnd === npWin.hwnd);
      if (still) {
        await eng.call('key_hotkey', { keys: ['alt', 'n'] });
      }
    } catch {
      // ignore cleanup
    }
    await eng.stop();
  }
  console.log('VIRTUAL_INPUT_E2E_PASSED');
}

run().catch((err) => {
  console.error('VIRTUAL_INPUT_E2E_FAILED:', err);
  process.exit(1);
});
