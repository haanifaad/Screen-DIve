"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.InstantCommandEngine = void 0;
const os_1 = __importDefault(require("os"));
const path_1 = __importDefault(require("path"));
const crypto_1 = __importDefault(require("crypto"));
const BROWSER_PROCS = new Set([
    'chrome',
    'msedge',
    'firefox',
    'brave',
    'opera',
    'vivaldi',
    'arc',
    'zen',
    'waterfox',
    'floorp',
    'thorium',
    'chromium',
]);
const WORD_NUMS = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
    'twenty one': 21, 'twenty two': 22, 'twenty three': 23, 'twenty four': 24, 'twenty five': 25,
    'twenty six': 26, 'twenty seven': 27, 'twenty eight': 28, 'twenty nine': 29, thirty: 30,
};
class InstantCommandEngine {
    lastScroll = null;
    async tryHandle(raw, host) {
        const start = Date.now();
        const cleaned = raw
            .trim()
            .replace(/^(?:please\s+|hey\s+screendive[,\s]+|screendive[,\s]+|can\s+you\s+|could\s+you\s+)+/i, '')
            .replace(/\s+please[.!]*$/i, '')
            .replace(/[.!]+$/, '')
            .trim();
        if (!cleaned || cleaned.includes('\n'))
            return { matched: false };
        const low = cleaned.toLowerCase();
        // Never hijack multi-clause compound tasks ("open Chrome and search for...")
        if (/^(?:open|scroll|zoom|click|type)\b/i.test(low) && /\b(?:and|then)\b/i.test(low)) {
            return { matched: false };
        }
        const mode = host.getMode();
        const fg = await host.getActiveWindow();
        const finish = (kind, reply) => {
            host.recordEvent(`instant:${kind}`, reply);
            return { matched: true, handled: true, kind, reply, durationMs: Date.now() - start };
        };
        const fail = (kind, error) => ({
            matched: true,
            handled: false,
            kind,
            error,
            reply: error,
            durationMs: Date.now() - start,
        });
        // 1. Stop / clear / privacy shutter
        if (low === 'stop' || low === 'stop everything' || low === 'emergency stop') {
            host.triggerStop('instant_command');
            return finish('stop', 'Stopped active operations.');
        }
        if (low === 'clear' || low === 'clear overlay' || low === 'clear drawings') {
            host.clearAnnotations();
            host.clearNumbers();
            return finish('clear', 'Cleared desktop overlay.');
        }
        if (/^(?:privacy shutter|shutter)\s+(on|off|toggle)$/i.test(low) || low === 'toggle privacy shutter') {
            const m = low.match(/(on|off|toggle)$/);
            const arg = m ? m[1] : 'toggle';
            const next = arg === 'toggle' ? !host.isPrivacyShutter() : arg === 'on';
            host.setPrivacyShutter(next);
            return finish('shutter', next ? 'Privacy shutter enabled (frames paused).' : 'Privacy shutter disabled.');
        }
        // 2. Numbered control overlays ("show numbers", "hide numbers", "click 3")
        if (low === 'show numbers' || low === 'show the numbers' || low === 'number controls') {
            const res = await host.engine.call('uia_actionable', { maxItems: 40 });
            const controls = res.controls || [];
            if (controls.length === 0) {
                return fail('numbers', res.selfFocused ? 'Focus another app window first, then try "show numbers".' : 'No accessible controls found in the active window.');
            }
            host.setNumbers(controls);
            const now = Date.now();
            const badges = controls.map((c) => ({
                id: `num_${c.number}`,
                kind: 'step',
                x: c.bounds.x,
                y: c.bounds.y,
                width: c.bounds.width,
                height: c.bounds.height,
                stepNumber: c.number,
                label: c.name.slice(0, 26),
                color: '#2ce6f5',
                expiresAt: now + 22000,
            }));
            host.pushAnnotations(badges, true);
            return finish('show_numbers', `Labeled ${controls.length} controls (#1–#${controls.length}). Type or say "click <number>".`);
        }
        if (low === 'hide numbers' || low === 'hide the numbers') {
            host.clearNumbers();
            host.clearAnnotations();
            return finish('hide_numbers', 'Hid control numbers.');
        }
        const clickNumMatch = low.match(/^(?:click|press|tap)\s+(?:number\s+|#)?([a-z0-9 -]+)$/i);
        if (clickNumMatch && host.getNumbers().length > 0) {
            const rawToken = clickNumMatch[1].replace(/-/g, ' ').trim();
            const num = /^\d+$/.test(rawToken) ? Number(rawToken) : WORD_NUMS[rawToken] ?? 0;
            if (num >= 1) {
                const target = host.getNumbers().find((c) => c.number === num);
                if (!target)
                    return fail('click_number', `Control #${num} is not on the active number list.`);
                const chk = host.security.canControlInput(mode, fg, `click #${num}`);
                if (!chk.allowed)
                    return fail('click_number', chk.reason || 'Blocked by security policy.');
                // Prefer background UIA Invoke (does not hijack user's physical cursor!)
                if (target.canBackgroundInvoke) {
                    const inv = await host.engine.call('uia_invoke', { targetId: target.targetId });
                    if (inv.invoked) {
                        host.clearNumbers();
                        host.pushAnnotations([{ id: crypto_1.default.randomUUID(), kind: 'ripple', x: target.bounds.x + Math.round(target.bounds.width / 2), y: target.bounds.y + Math.round(target.bounds.height / 2), color: '#60f2b0', label: target.name, expiresAt: Date.now() + 1200 }], true);
                        return finish('click_number', `Pressed #${num} ("${target.name}") via background UI Automation.`);
                    }
                }
                const cx = target.bounds.x + Math.round(target.bounds.width / 2);
                const cy = target.bounds.y + Math.round(target.bounds.height / 2);
                host.clearNumbers();
                host.pushAnnotations([{ id: crypto_1.default.randomUUID(), kind: 'ripple', x: cx, y: cy, color: '#2ce6f5', label: target.name, expiresAt: Date.now() + 1200 }], true);
                await host.engine.call('mouse_click', { x: cx, y: cy, button: 'left', smooth: true });
                return finish('click_number', `Clicked #${num} ("${target.name}").`);
            }
        }
        // 3. Direct drawing primitives on overlay (works even in Observe mode!)
        const labelMatch = cleaned.match(/^label\s+(.+)$/i);
        if (labelMatch) {
            const txt = labelMatch[1].replace(/^["']|["']$/g, '').trim();
            const cur = await host.engine.call('get_cursor');
            host.pushAnnotations([
                { id: crypto_1.default.randomUUID(), kind: 'card', x: cur.x + 18, y: Math.max(40, cur.y - 40), label: 'Screen Dive', text: txt, color: '#2ce6f5', expiresAt: Date.now() + 10000 },
            ]);
            return finish('label', `Displayed label: "${txt}"`);
        }
        const boxMatch = cleaned.match(/^(?:box|highlight)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)(?:\s+(.+))?$/i);
        if (boxMatch) {
            host.pushAnnotations([
                {
                    id: crypto_1.default.randomUUID(),
                    kind: 'box',
                    x: Number(boxMatch[1]),
                    y: Number(boxMatch[2]),
                    width: Number(boxMatch[3]),
                    height: Number(boxMatch[4]),
                    label: boxMatch[5]?.replace(/^["']|["']$/g, ''),
                    color: '#2ce6f5',
                    expiresAt: Date.now() + 12000,
                },
            ]);
            return finish('box', 'Highlighted region on desktop overlay.');
        }
        const circleMatch = cleaned.match(/^circle\s+(\d+)\s+(\d+)\s+(\d+)(?:\s+(.+))?$/i);
        if (circleMatch) {
            host.pushAnnotations([
                {
                    id: crypto_1.default.randomUUID(),
                    kind: 'circle',
                    x: Number(circleMatch[1]),
                    y: Number(circleMatch[2]),
                    radius: Number(circleMatch[3]),
                    label: circleMatch[4]?.replace(/^["']|["']$/g, ''),
                    color: '#2ce6f5',
                    expiresAt: Date.now() + 12000,
                },
            ]);
            return finish('circle', 'Drew circle on desktop overlay.');
        }
        const arrowMatch = cleaned.match(/^arrow\s+(\d+)\s+(\d+)\s+(?:to\s+)?(\d+)\s+(\d+)(?:\s+(.+))?$/i);
        if (arrowMatch) {
            host.pushAnnotations([
                {
                    id: crypto_1.default.randomUUID(),
                    kind: 'arrow',
                    x: Number(arrowMatch[1]),
                    y: Number(arrowMatch[2]),
                    toX: Number(arrowMatch[3]),
                    toY: Number(arrowMatch[4]),
                    label: arrowMatch[5]?.replace(/^["']|["']$/g, ''),
                    color: '#2ce6f5',
                    expiresAt: Date.now() + 14000,
                },
            ]);
            return finish('arrow', 'Drew arrow on desktop overlay.');
        }
        if (/^(?:draw\s+)?(?:a\s+)?(?:3x3\s+)?(?:tic\s*tac\s*toe|grid)(?:\s+board)?$/i.test(low)) {
            const b = host.getScreenBounds ? host.getScreenBounds() : { x: 0, y: 0, width: 1920, height: 1080 };
            const size = Math.min(480, Math.round(Math.min(b.width, b.height) * 0.44));
            host.pushAnnotations([
                {
                    id: crypto_1.default.randomUUID(),
                    kind: 'grid',
                    x: b.x + Math.round((b.width - size) / 2),
                    y: b.y + Math.round((b.height - size) / 2),
                    width: size,
                    height: size,
                    rows: 3,
                    cols: 3,
                    label: '3×3 Grid Board',
                    pinned: true,
                    color: '#2ce6f5',
                    expiresAt: Date.now() + 180000,
                },
            ]);
            return finish('grid', 'Drew centered 3×3 grid on desktop overlay.');
        }
        const pinMatch = cleaned.match(/^(?:pin|pin\s+note|pin\s+card)\s+(.+)$/i);
        if (pinMatch) {
            const note = pinMatch[1].replace(/^["']|["']$/g, '').trim();
            const targetWin = fg && !fg.title.toLowerCase().startsWith('screen dive') ? fg : null;
            const px = targetWin ? targetWin.bounds.x + 28 : 120;
            const py = targetWin ? targetWin.bounds.y + 72 : 120;
            host.pushAnnotations([
                {
                    id: crypto_1.default.randomUUID(),
                    kind: 'card',
                    x: px,
                    y: py,
                    label: targetWin ? `Pinned · ${targetWin.processName}` : 'Pinned Note',
                    text: note,
                    pinned: true,
                    color: '#2ce6f5',
                    expiresAt: Date.now() + 300000,
                },
            ], false, { pinToWindow: Boolean(targetWin) });
            return finish('pin_note', `Pinned note${targetWin ? ` to ${targetWin.processName}` : ''}: "${note}"`);
        }
        // 3b. Save or replay routines locally ("save what we just did as a routine", "run routine ...")
        const saveRoutineMatch = cleaned.match(/^save\s+(?:what\s+we\s+just\s+did|this|recent(?:\s+actions)?|session)(?:\s+as(?:\s+a)?\s+routine)?(?:\s+(.+))?$|^save\s+routine(?:\s+(.+))?$/i);
        if (saveRoutineMatch && host.saveRoutine) {
            const rName = (saveRoutineMatch[1] || saveRoutineMatch[2] || '').replace(/^["']|["']$/g, '').trim() || undefined;
            const saved = await host.saveRoutine(rName);
            return finish('save_routine', `Saved routine "${saved.name}" (${saved.stepsCount} steps) in Workflows.`);
        }
        const runRoutineMatch = cleaned.match(/^(?:run|replay)\s+(?:the\s+)?routine\s+(.+)$/i);
        if (runRoutineMatch && host.runRoutineByName) {
            const q = runRoutineMatch[1].replace(/^["']|["']$/g, '').trim();
            const res = await host.runRoutineByName(q);
            if (!res.found)
                return fail('run_routine', `No saved routine matching "${q}".`);
            return finish('run_routine', `Replayed routine "${res.name}" (${res.status}).`);
        }
        const menuEarlyMatch = cleaned.match(/^open\s+menu\s+(.+)$/i);
        if (menuEarlyMatch && host.executeSemantic && !/\band\b|\bthen\b/i.test(low)) {
            const chk = host.security.canControlInput(mode, fg, `instant:${low}`);
            if (!chk.allowed)
                return fail('input_blocked', chk.reason || 'Switch to Control or Automate mode.');
            const items = menuEarlyMatch[1].split(/>|->|→|\//).map((s) => s.trim()).filter(Boolean);
            const r = await host.executeSemantic('open_menu', { path: items }, `Menu ${items.join(' → ')}`);
            return r.ok ? finish('open_menu', r.detail || 'Opened menu.') : fail('open_menu', r.error || 'Menu navigation failed.');
        }
        // 4. Screenshot / window arrangement
        if (low === 'screenshot' || low === 'take a screenshot' || low === 'capture screen') {
            await host.captureScreenshot(`Instant Shot ${new Date().toLocaleTimeString()}`);
            return finish('screenshot', 'Captured and saved screenshot.');
        }
        const arrMatch = low.match(/^arrange\s+(?:windows?\s+)?(side by side|grid|focus|cascade|stack)$/i);
        if (arrMatch) {
            const chk = host.security.canControlInput(mode, fg, 'arrange_windows');
            if (!chk.allowed)
                return fail('arrange', chk.reason || 'Switch to Control or Automate mode.');
            const map = {
                'side by side': 'side_by_side',
                grid: 'grid',
                focus: 'focus_sidebar',
                cascade: 'cascade',
                stack: 'stack_vertical',
            };
            const layout = map[arrMatch[1].toLowerCase()] || 'side_by_side';
            const r = await host.engine.call('arrange_windows', { layout, monitorIndex: host.getMonitorIndex() });
            return finish('arrange', `Arranged ${r.arranged} windows (${layout}).`);
        }
        // 5. Open standard folders or installed applications
        const openMatch = cleaned.match(/^open\s+(?:up\s+)?(?:the\s+)?(.+?)(?:\s+(?:app|application|browser|window|program|folder))?$/i);
        if (openMatch) {
            const target = openMatch[1].trim().replace(/^["']|["']$/g, '');
            const tLow = target.toLowerCase();
            const home = os_1.default.homedir();
            const folderMap = {
                downloads: path_1.default.join(home, 'Downloads'),
                desktop: path_1.default.join(home, 'Desktop'),
                documents: path_1.default.join(home, 'Documents'),
                pictures: path_1.default.join(home, 'Pictures'),
                videos: path_1.default.join(home, 'Videos'),
                explorer: 'explorer.exe',
                'file explorer': 'explorer.exe',
                files: 'explorer.exe',
                notepad: 'notepad.exe',
                calculator: 'calc.exe',
                calc: 'calc.exe',
                terminal: 'wt.exe',
                cmd: 'cmd.exe',
                powershell: 'powershell.exe',
                settings: 'ms-settings:',
                'windows settings': 'ms-settings:',
                paint: 'mspaint.exe',
                edge: 'msedge.exe',
                'microsoft edge': 'msedge.exe',
                chrome: 'chrome.exe',
                'google chrome': 'chrome.exe',
                brave: 'brave.exe',
                'brave browser': 'brave.exe',
                firefox: 'firefox.exe',
            };
            let launchTarget = folderMap[tLow];
            if (!launchTarget && !tLow.includes(' ') && /\.[a-z]{2,6}$/i.test(tLow)) {
                launchTarget = `https://${target}`;
            }
            if (!launchTarget) {
                const apps = await host.engine.call('list_apps');
                const hit = apps.find((a) => a.name.toLowerCase() === tLow) ||
                    apps.find((a) => a.name.toLowerCase().includes(tLow)) ||
                    apps.find((a) => tLow.split(/\s+/).every((tok) => a.name.toLowerCase().includes(tok)));
                if (hit)
                    launchTarget = hit.path;
            }
            if (launchTarget) {
                // Prefer Start Menu shortcut if direct exe isn't in PATH (e.g. brave.exe)
                if (launchTarget.endsWith('.exe') && !launchTarget.includes('\\')) {
                    const apps = await host.engine.call('list_apps');
                    const stem = launchTarget.replace(/\.exe$/i, '');
                    const shortcut = apps.find((a) => a.name.toLowerCase() === stem) || apps.find((a) => a.name.toLowerCase().includes(stem));
                    if (shortcut)
                        launchTarget = shortcut.path;
                }
                await host.engine.call('launch_app', { path: launchTarget });
                return finish('open', `Opened ${target}.`);
            }
            return { matched: false };
        }
        // 5b. Direct single-step URL opening ("go to youtube", "open youtube.com")
        const goUrlMatch = cleaned.match(/^(?:go\s+to|visit|navigate\s+to)\s+(?:the\s+)?([a-z0-9.-]+(?:\.[a-z]{2,6})?(?:\/[^\s]*)?)$/i);
        if (goUrlMatch && !/\s/.test(goUrlMatch[1])) {
            const site = goUrlMatch[1];
            const url = /^https?:\/\//i.test(site) ? site : site.includes('.') ? `https://${site}` : `https://www.${site}.com`;
            await host.engine.call('launch_app', { path: url });
            return finish('open_url', `Opened ${url}.`);
        }
        // 6. Fast local scrolling / paging / repeat ("a little more", "again")
        const requireInput = () => {
            const chk = host.security.canControlInput(mode, fg, `instant:${low}`);
            return chk.allowed ? null : fail('input_blocked', chk.reason || 'Switch to Control or Automate mode.');
        };
        const scrollMatch = low.match(/^scroll\s+(up|down)(?:\s+(?:by\s+)?(\d+|a\s+bit|a\s+little|a\s+lot))?$/i);
        if (scrollMatch) {
            const blk = requireInput();
            if (blk)
                return blk;
            const dir = scrollMatch[1].toLowerCase() === 'up' ? 1 : -1;
            const mod = (scrollMatch[2] || '').toLowerCase();
            let notches = 4;
            if (mod.includes('bit') || mod.includes('little'))
                notches = 2;
            else if (mod.includes('lot'))
                notches = 10;
            else if (/^\d+$/.test(mod))
                notches = Math.max(1, Math.min(25, Number(mod)));
            const dy = dir * notches;
            const cur = await host.engine.call('get_cursor');
            await host.engine.call('mouse_scroll', { x: cur.x, y: cur.y, deltaX: 0, deltaY: dy });
            this.lastScroll = { at: Date.now(), dy };
            return finish('scroll', `Scrolled ${dir > 0 ? 'up' : 'down'}.`);
        }
        if (low === 'page down' || low === 'page up' || /^scroll\s+(up|down)\s+(?:a\s+)?(?:full\s+)?page$/i.test(low)) {
            const blk = requireInput();
            if (blk)
                return blk;
            const isUp = low.includes('up');
            await host.engine.call('key_press', { key: isUp ? 'pageup' : 'pagedown' });
            this.lastScroll = { at: Date.now(), dy: isUp ? 9 : -9 };
            return finish('page', isUp ? 'Paged up.' : 'Paged down.');
        }
        if ((low === 'again' || low === 'a little more' || low === 'a bit more' || low === 'scroll more') &&
            this.lastScroll &&
            Date.now() - this.lastScroll.at <= 15000) {
            const blk = requireInput();
            if (blk)
                return blk;
            const dy = low.includes('little') || low.includes('bit')
                ? Math.sign(this.lastScroll.dy) * Math.max(1, Math.round(Math.abs(this.lastScroll.dy) / 2))
                : this.lastScroll.dy;
            const cur = await host.engine.call('get_cursor');
            await host.engine.call('mouse_scroll', { x: cur.x, y: cur.y, deltaX: 0, deltaY: dy });
            this.lastScroll = { at: Date.now(), dy };
            return finish('repeat_scroll', 'Repeated scroll.');
        }
        // 7. Browser & universal shortcuts
        const proc = (fg?.processName || '').toLowerCase().replace(/\.exe$/, '');
        const isBrowser = BROWSER_PROCS.has(proc);
        const shortcutTable = [
            { rx: /^(?:next|switch to next)\s+tab$/i, keys: ['ctrl', 'tab'], label: 'Switched to next tab.' },
            { rx: /^(?:previous|prev)\s+tab$/i, keys: ['ctrl', 'shift', 'tab'], label: 'Switched to previous tab.' },
            { rx: /^zoom\s+in$/i, keys: ['ctrl', 'plus'], label: 'Zoomed in.' },
            { rx: /^zoom\s+out$/i, keys: ['ctrl', 'minus'], label: 'Zoomed out.' },
            { rx: /^reset\s+zoom$/i, keys: ['ctrl', '0'], label: 'Reset zoom.' },
            { rx: /^undo(?:\s+(?:that|it))?$/i, keys: ['ctrl', 'z'], label: 'Sent Undo (Ctrl+Z).' },
            { rx: /^select\s+all$/i, keys: ['ctrl', 'a'], label: 'Selected all.' },
            { rx: /^copy(?:\s+selection)?$/i, keys: ['ctrl', 'c'], label: 'Copied selection.' },
            { rx: /^paste$/i, keys: ['ctrl', 'v'], label: 'Pasted.' },
            { rx: /^switch\s+(?:apps|windows)$/i, keys: ['alt', 'tab'], label: 'Switched application.' },
            { rx: /^(?:open\s+(?:a\s+)?)?new\s+tab$/i, keys: ['ctrl', 't'], browserOnly: true, label: 'Opened new tab.' },
            { rx: /^close\s+tab$/i, keys: ['ctrl', 'w'], browserOnly: true, label: 'Closed tab.' },
            { rx: /^reopen\s+closed\s+tab$/i, keys: ['ctrl', 'shift', 't'], browserOnly: true, label: 'Reopened closed tab.' },
            { rx: /^(?:find|find\s+on\s+page|open\s+find\s+bar)$/i, keys: ['ctrl', 'f'], browserOnly: true, label: 'Opened find bar.' },
            { rx: /^(?:go\s+)?back$/i, keys: ['alt', 'left'], browserOnly: true, label: 'Went back.' },
            { rx: /^go\s+forward$/i, keys: ['alt', 'right'], browserOnly: true, label: 'Went forward.' },
            { rx: /^(?:reload|refresh)(?:\s+(?:this|the)\s+page)?$/i, keys: ['ctrl', 'r'], browserOnly: true, label: 'Reloaded page.' },
        ];
        for (const s of shortcutTable) {
            if (s.rx.test(low) && (!s.browserOnly || isBrowser)) {
                const blk = requireInput();
                if (blk)
                    return blk;
                await host.engine.call('key_hotkey', { keys: s.keys });
                return finish('shortcut', s.label);
            }
        }
        // Direct "type <text>" or "press <chord>"
        const typeMatch = cleaned.match(/^type\s+(.+)$/i);
        if (typeMatch) {
            const blk = requireInput();
            if (blk)
                return blk;
            const val = typeMatch[1];
            await host.engine.call('key_type', { text: val });
            return finish('type', `Typed ${val.length} characters.`);
        }
        const pressMatch = cleaned.match(/^press\s+([a-z0-9+_ -]+)$/i);
        if (pressMatch && pressMatch[1].length <= 36) {
            const blk = requireInput();
            if (blk)
                return blk;
            const keys = pressMatch[1].split(/[+\s]+/).map((k) => k.trim()).filter(Boolean);
            await host.engine.call('key_hotkey', { keys });
            return finish('press', `Pressed ${keys.join('+')}.`);
        }
        // 8. Single-step semantic local navigation (window snap/cycle, button click, menu path) with 0 LLM tokens!
        if (host.executeSemantic) {
            const snapM = low.match(/^snap\s+(?:window\s+)?(left|right|center|maximize|minimize)$|^maximize\s+window$|^minimize\s+window$/i);
            if (snapM) {
                const blk = requireInput();
                if (blk)
                    return blk;
                const pos = (snapM[1] || (low.startsWith('maximize') ? 'maximize' : 'minimize')).toLowerCase();
                const r = await host.executeSemantic('snap_window', { position: pos }, `Snap ${pos}`);
                return r.ok ? finish('snap', `Snapped window (${pos}).`) : fail('snap', r.error || 'Snap failed');
            }
            if (low === 'next app' || low === 'previous app' || low === 'prev app') {
                const blk = requireInput();
                if (blk)
                    return blk;
                const dir = low.startsWith('prev') ? 'prev' : 'next';
                const r = await host.executeSemantic('cycle_apps', { direction: dir }, `Cycle ${dir}`);
                return r.ok ? finish('cycle', r.detail || 'Switched app.') : fail('cycle', r.error || 'Switch failed');
            }
            const switchMatch = cleaned.match(/^switch\s+to\s+(.+)$/i);
            if (switchMatch && !/\band\b|\bthen\b/i.test(low)) {
                const blk = requireInput();
                if (blk)
                    return blk;
                const appN = switchMatch[1].trim();
                const r = await host.executeSemantic('open_or_focus_app', { app: appN }, `Switch to ${appN}`);
                return r.ok ? finish('switch_app', r.detail || `Switched to ${appN}.`) : fail('switch_app', r.error || 'App not found');
            }
            const btnMatch = cleaned.match(/^(?:click|press)\s+(?:the\s+)?(?:button|tab|link|icon)\s+(.+)$/i);
            if (btnMatch && !/\band\b|\bthen\b/i.test(low)) {
                const blk = requireInput();
                if (blk)
                    return blk;
                const targetBtn = btnMatch[1].replace(/^["']|["']$/g, '').trim();
                const r = await host.executeSemantic('click_element', { name: targetBtn }, `Click ${targetBtn}`);
                return r.ok ? finish('click_element', r.detail || `Clicked ${targetBtn}.`) : fail('click_element', r.error || `Could not find "${targetBtn}".`);
            }
        }
        return { matched: false };
    }
}
exports.InstantCommandEngine = InstantCommandEngine;
