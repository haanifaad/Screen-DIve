"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LiveStreamService = void 0;
const crypto_1 = __importDefault(require("crypto"));
const TOOL_SCHEMA = [
    {
        name: 'desktop_act',
        description: 'Interact with the desktop, draw visual teaching/game/scoreboard overlays, or save routines. In Observe mode, ONLY draw/annotate/show_numbers/save_routine are permitted.',
        parameters: {
            type: 'object',
            properties: {
                action: {
                    type: 'string',
                    enum: [
                        'click',
                        'double_click',
                        'right_click',
                        'click_element',
                        'type',
                        'type_into',
                        'hotkey',
                        'scroll',
                        'box',
                        'circle',
                        'arrow',
                        'label',
                        'card',
                        'grid',
                        'path',
                        'clear',
                        'show_numbers',
                        'click_number',
                        'open',
                        'save_routine',
                    ],
                },
                x: { type: 'number' },
                y: { type: 'number' },
                width: { type: 'number' },
                height: { type: 'number' },
                radius: { type: 'number' },
                rows: { type: 'number' },
                cols: { type: 'number' },
                toX: { type: 'number' },
                toY: { type: 'number' },
                points: { type: 'array', items: { type: 'object' } },
                text: { type: 'string' },
                field: { type: 'string' },
                pressEnter: { type: 'boolean' },
                pinned: { type: 'boolean' },
                keys: { type: 'string', description: 'Shortcut like ctrl+s or alt+tab' },
                deltaY: { type: 'number' },
                number: { type: 'number' },
            },
            required: ['action'],
        },
    },
];
/**
 * Real-time continuous screen-streaming session modeled after Skydive / Gemini Live / OpenAI Realtime.
 * Streams change-gated JPEG frames at ~1 fps over native Node WebSocket and dispatches tool calls safely.
 */
class LiveStreamService {
    ws = null;
    frameTimer = null;
    lastFrameData = '';
    status = { connected: false, framesSent: 0 };
    modeKind = null;
    openaiImages = [];
    seq = 0;
    getStatus() {
        return { ...this.status };
    }
    async start(cfg, host) {
        this.stop(host);
        const cloudChk = host.security.canCallCloudAi(cfg.provider);
        if (!cloudChk.allowed) {
            throw new Error(cloudChk.reason || 'Cloud live stream blocked in Local Processing Only mode.');
        }
        if (!cfg.apiKey) {
            throw new Error(`Add an API key for ${cfg.provider} in Settings to start a live multimodal stream.`);
        }
        if (cfg.provider === 'gemini') {
            return this.connectGeminiLive(cfg, host);
        }
        if (cfg.provider === 'openai' || cfg.provider === 'openrouter') {
            return this.connectOpenAiRealtime(cfg, host);
        }
        throw new Error('Live streaming supports Gemini Live or OpenAI Realtime. Select Gemini or OpenAI in Settings.');
    }
    stop(host) {
        if (this.frameTimer) {
            clearInterval(this.frameTimer);
            this.frameTimer = null;
        }
        if (this.ws) {
            try {
                this.ws.close();
            }
            catch {
                // ignore
            }
            this.ws = null;
        }
        this.lastFrameData = '';
        this.openaiImages = [];
        this.modeKind = null;
        this.status = { connected: false, framesSent: 0 };
        host?.onStatusChange(this.getStatus());
    }
    sendText(text) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
            throw new Error('Live stream is not connected.');
        }
        if (this.modeKind === 'gemini') {
            this.ws.send(JSON.stringify({
                clientContent: {
                    turns: [{ role: 'user', parts: [{ text }] }],
                    turnComplete: true,
                },
            }));
        }
        else if (this.modeKind === 'openai') {
            this.ws.send(JSON.stringify({
                type: 'conversation.item.create',
                item: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] },
            }));
            this.ws.send(JSON.stringify({ type: 'response.create' }));
        }
    }
    sendAudioPcm(pcm16) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN || pcm16.length === 0)
            return;
        const b64 = pcm16.toString('base64');
        if (this.modeKind === 'gemini') {
            this.ws.send(JSON.stringify({
                realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: b64 } },
            }));
        }
        else if (this.modeKind === 'openai') {
            this.ws.send(JSON.stringify({
                type: 'input_audio_buffer.append',
                audio: b64,
            }));
        }
    }
    async resolveGeminiLiveModel(cfg) {
        if (cfg.model.includes('live') || cfg.model.includes('native-audio')) {
            return cfg.model.replace(/^models\//, '');
        }
        try {
            const base = (cfg.baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
            const res = await fetch(`${base}/models?key=${encodeURIComponent(cfg.apiKey)}`);
            if (res.ok) {
                const data = (await res.json());
                const bidi = (data.models || [])
                    .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('bidiGenerateContent'))
                    .map((m) => m.name.replace(/^models\//, ''));
                if (bidi.length > 0) {
                    return bidi.find((n) => n.includes('live')) || bidi.find((n) => n.includes('flash')) || bidi[0];
                }
            }
        }
        catch {
            // fall back to default live model id
        }
        return 'gemini-live-2.5-flash-preview';
    }
    async connectGeminiLive(cfg, host) {
        const model = await this.resolveGeminiLiveModel(cfg);
        const url = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(cfg.apiKey)}`;
        return new Promise((resolve, reject) => {
            const ws = new WebSocket(url);
            this.ws = ws;
            this.modeKind = 'gemini';
            let settled = false;
            const timer = setTimeout(() => {
                if (!settled) {
                    settled = true;
                    this.stop(host);
                    reject(new Error('Gemini Live handshake timed out.'));
                }
            }, 10000);
            ws.onopen = () => {
                ws.send(JSON.stringify({
                    setup: {
                        model: `models/${model.replace(/^models\//, '')}`,
                        generationConfig: { responseModalities: ['TEXT'] },
                        systemInstruction: {
                            parts: [
                                {
                                    text: [
                                        'You are Screen Dive running in continuous live visual mode (See. Control. Interact.).',
                                        'You watch a continuous screen stream. Wait for user requests; never act on screen changes alone.',
                                        'Call desktop_act to draw highlights (box, circle, arrow, label, card, grid, path — set pinned:true to anchor to the active window), save_routine, or click/type/scroll when authorized.',
                                        'Keep replies short and actionable.',
                                        host.getCustomInstructions?.() ? `User custom instructions: ${host.getCustomInstructions()}` : '',
                                    ]
                                        .filter(Boolean)
                                        .join('\n'),
                                },
                            ],
                        },
                        contextWindowCompression: { slidingWindow: {} },
                        tools: [
                            {
                                functionDeclarations: TOOL_SCHEMA.map((t) => ({
                                    name: t.name,
                                    description: t.description,
                                    parameters: t.parameters,
                                })),
                            },
                        ],
                    },
                }));
            };
            ws.onmessage = async (ev) => {
                let msg;
                try {
                    msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
                }
                catch {
                    return;
                }
                if (msg.setupComplete && !settled) {
                    settled = true;
                    clearTimeout(timer);
                    this.status = { connected: true, provider: 'gemini-live', model, framesSent: 0 };
                    host.onStatusChange(this.getStatus());
                    this.startFramePump(host);
                    resolve(this.getStatus());
                    return;
                }
                if (msg.error) {
                    const errTxt = String(msg.error.message || msg.error.status || 'Gemini Live error');
                    this.status.error = errTxt;
                    host.onEvent({ kind: 'error', text: errTxt });
                    if (!settled) {
                        settled = true;
                        clearTimeout(timer);
                        reject(new Error(errTxt));
                    }
                    return;
                }
                const sc = msg.serverContent;
                if (sc?.modelTurn?.parts) {
                    const text = sc.modelTurn.parts
                        .filter((p) => typeof p?.text === 'string' && !p?.thought)
                        .map((p) => p.text)
                        .join('');
                    if (text) {
                        this.status.lastReply = text;
                        host.onEvent({ kind: 'reply', text });
                    }
                }
                const calls = msg.toolCall?.functionCalls;
                if (Array.isArray(calls)) {
                    const responses = [];
                    for (const fc of calls) {
                        const res = await this.executeTool(fc.args || {}, host);
                        responses.push({ id: fc.id, name: fc.name, response: res });
                    }
                    if (ws.readyState === WebSocket.OPEN) {
                        ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
                    }
                }
            };
            ws.onerror = () => {
                if (!settled) {
                    settled = true;
                    clearTimeout(timer);
                    this.stop(host);
                    reject(new Error('Gemini Live WebSocket connection failed. Check API key and model name.'));
                }
            };
            ws.onclose = () => {
                if (this.ws === ws)
                    this.stop(host);
            };
        });
    }
    async connectOpenAiRealtime(cfg, host) {
        const model = cfg.model.includes('realtime') ? cfg.model : 'gpt-realtime';
        const url = cfg.provider === 'openrouter'
            ? `wss://openrouter.ai/api/alpha/realtime?model=${encodeURIComponent(model)}`
            : `wss://api.openai.com/v1/realtime?model=${encodeURIComponent(model)}`;
        return new Promise((resolve, reject) => {
            const ws = new WebSocket(url, {
                headers: { Authorization: `Bearer ${cfg.apiKey}` },
            });
            this.ws = ws;
            this.modeKind = 'openai';
            let settled = false;
            const timer = setTimeout(() => {
                if (!settled) {
                    settled = true;
                    this.stop(host);
                    reject(new Error('OpenAI Realtime handshake timed out.'));
                }
            }, 10000);
            ws.onopen = () => {
                ws.send(JSON.stringify({
                    type: 'session.update',
                    session: {
                        type: 'realtime',
                        output_modalities: ['text'],
                        instructions: [
                            'You are Screen Dive watching a live desktop stream. Call desktop_act for highlights/grids/scoreboards or authorized actions, and keep text concise.',
                            host.getCustomInstructions?.() ? `User custom instructions: ${host.getCustomInstructions()}` : '',
                        ]
                            .filter(Boolean)
                            .join('\n'),
                        tools: TOOL_SCHEMA.map((t) => ({ type: 'function', ...t })),
                        tool_choice: 'auto',
                    },
                }));
            };
            ws.onmessage = async (ev) => {
                let msg;
                try {
                    msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
                }
                catch {
                    return;
                }
                if ((msg.type === 'session.updated' || msg.type === 'session.created') && !settled) {
                    settled = true;
                    clearTimeout(timer);
                    this.status = { connected: true, provider: `${cfg.provider}-realtime`, model, framesSent: 0 };
                    host.onStatusChange(this.getStatus());
                    this.startFramePump(host);
                    resolve(this.getStatus());
                    return;
                }
                if (msg.type === 'response.output_text.delta' && msg.delta) {
                    host.onEvent({ kind: 'delta', text: String(msg.delta) });
                }
                else if (msg.type === 'response.output_item.done' && msg.item?.type === 'function_call') {
                    let args = {};
                    try {
                        args = JSON.parse(msg.item.arguments || '{}');
                    }
                    catch {
                        // ignore
                    }
                    const res = await this.executeTool(args, host);
                    if (ws.readyState === WebSocket.OPEN) {
                        ws.send(JSON.stringify({
                            type: 'conversation.item.create',
                            item: { type: 'function_call_output', call_id: msg.item.call_id, output: JSON.stringify(res) },
                        }));
                        ws.send(JSON.stringify({ type: 'response.create' }));
                    }
                }
                else if (msg.type === 'error') {
                    host.onEvent({ kind: 'error', text: String(msg.error?.message || 'Realtime error') });
                }
            };
            ws.onerror = () => {
                if (!settled) {
                    settled = true;
                    clearTimeout(timer);
                    this.stop(host);
                    reject(new Error('Realtime WebSocket failed. Verify API key and model.'));
                }
            };
            ws.onclose = () => {
                if (this.ws === ws)
                    this.stop(host);
            };
        });
    }
    startFramePump(host) {
        if (this.frameTimer)
            clearInterval(this.frameTimer);
        this.frameTimer = setInterval(async () => {
            if (!this.ws || this.ws.readyState !== WebSocket.OPEN)
                return;
            if (host.isPrivacyShutter())
                return;
            try {
                const cap = await host.safeCapture({
                    monitorIndex: host.getMonitorIndex(),
                    maxWidth: 1024,
                    format: 'jpeg',
                    quality: 60,
                });
                if (cap.redacted || !cap.dataUrl)
                    return;
                const b64 = cap.dataUrl.includes(',') ? cap.dataUrl.split(',')[1] : cap.dataUrl;
                // Skip unchanged frames cleanly
                if (b64 === this.lastFrameData)
                    return;
                this.lastFrameData = b64;
                if (this.modeKind === 'gemini') {
                    this.ws.send(JSON.stringify({ realtimeInput: { video: { mimeType: 'image/jpeg', data: b64 } } }));
                }
                else if (this.modeKind === 'openai') {
                    this.seq++;
                    const id = `img_${this.seq}`;
                    this.ws.send(JSON.stringify({
                        type: 'conversation.item.create',
                        item: {
                            id,
                            type: 'message',
                            role: 'user',
                            content: [{ type: 'input_image', image_url: `data:image/jpeg;base64,${b64}` }],
                        },
                    }));
                    while (this.openaiImages.length >= 2) {
                        const old = this.openaiImages.shift();
                        this.ws.send(JSON.stringify({ type: 'conversation.item.delete', item_id: old }));
                    }
                    this.openaiImages.push(id);
                }
                this.status.framesSent++;
                host.onStatusChange(this.getStatus());
            }
            catch {
                // skip transient frame capture error
            }
        }, 1100);
    }
    async executeTool(args, host) {
        const act = String(args.action || '');
        const mode = host.getMode();
        const fg = await host.getActiveWindow();
        if (act === 'clear') {
            host.clearAnnotations();
            return { ok: true };
        }
        if (act === 'show_numbers') {
            const r = await host.runInstant('show numbers');
            return { ok: true, result: r.reply };
        }
        if (act === 'click_number' && args.number) {
            const r = await host.runInstant(`click ${args.number}`);
            return { ok: !r.error, result: r.reply };
        }
        if (act === 'save_routine' && host.saveRoutine) {
            const saved = await host.saveRoutine(args.text ? String(args.text) : undefined);
            return { ok: true, saved };
        }
        if (act === 'box' || act === 'circle' || act === 'arrow' || act === 'label' || act === 'card' || act === 'grid' || act === 'path') {
            const pinned = Boolean(args.pinned);
            host.pushAnnotations([
                {
                    id: crypto_1.default.randomUUID(),
                    kind: act,
                    x: Number(args.x ?? 200),
                    y: Number(args.y ?? 200),
                    width: Number(args.width ?? (act === 'grid' ? 420 : 140)),
                    height: Number(args.height ?? (act === 'grid' ? 420 : 50)),
                    radius: Number(args.radius ?? 36),
                    rows: args.rows ? Number(args.rows) : 3,
                    cols: args.cols ? Number(args.cols) : 3,
                    toX: args.toX !== undefined ? Number(args.toX) : undefined,
                    toY: args.toY !== undefined ? Number(args.toY) : undefined,
                    points: Array.isArray(args.points) ? args.points : undefined,
                    label: args.text ? String(args.text) : undefined,
                    text: args.text ? String(args.text) : undefined,
                    pinned,
                    color: '#2ce6f5',
                    expiresAt: Date.now() + (pinned ? 180000 : 14000),
                },
            ], false, { pinToWindow: pinned });
            return { ok: true, drew: act, pinned };
        }
        const chk = host.security.canControlInput(mode, fg, `live:${act}`);
        if (!chk.allowed)
            return { ok: false, error: chk.reason };
        if (act === 'click_element' && host.clickElement) {
            return host.clickElement(String(args.text || ''));
        }
        if (act === 'type_into' && host.typeInto) {
            return host.typeInto(String(args.field || ''), String(args.text || ''), Boolean(args.pressEnter));
        }
        if (act === 'click' || act === 'double_click' || act === 'right_click') {
            const x = Number(args.x ?? 0);
            const y = Number(args.y ?? 0);
            host.pushAnnotations([{ id: crypto_1.default.randomUUID(), kind: 'ripple', x, y, color: '#ff9f43', expiresAt: Date.now() + 1000 }]);
            await host.engine.call('mouse_click', { x, y, button: act === 'right_click' ? 'right' : 'left', doubleClick: act === 'double_click', smooth: true });
            return { ok: true };
        }
        if (act === 'type') {
            await host.engine.call('key_type', { text: String(args.text ?? '') });
            return { ok: true };
        }
        if (act === 'hotkey') {
            await host.engine.call('key_hotkey', { keys: String(args.keys ?? '').split('+').map((k) => k.trim()).filter(Boolean) });
            return { ok: true };
        }
        if (act === 'scroll') {
            await host.engine.call('mouse_scroll', { x: Number(args.x ?? 700), y: Number(args.y ?? 500), deltaX: 0, deltaY: Number(args.deltaY ?? -3) });
            return { ok: true };
        }
        if (act === 'open') {
            const r = await host.runInstant(`open ${String(args.text ?? '')}`);
            return { ok: Boolean(r.matched), result: r.reply };
        }
        return { ok: false, error: `Unknown tool action: ${act}` };
    }
}
exports.LiveStreamService = LiveStreamService;
