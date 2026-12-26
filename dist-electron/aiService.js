"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiService = void 0;
const crypto_1 = __importDefault(require("crypto"));
function buildSystemPrompt(ctx) {
    const modeRule = ctx.mode === 'observe'
        ? 'MODE IS OBSERVE (READ-ONLY). You MUST NOT propose mouse/keyboard/window control actions! Only explain, analyze, or emit visual overlay "annotations" (boxes, arrows, labels) to teach or guide the user.'
        : ctx.mode === 'control'
            ? 'MODE IS CONTROL (USER-AUTHORIZED). You may propose structured actions (click, double_click, right_click, move, scroll, type, hotkey, wait, focus_window, arrange_windows, ocr, annotate, done) with exact physical screen coordinates, plus visual annotations.'
            : 'MODE IS AUTOMATE. Propose clean, repeatable multi-step actions and clear teaching annotations.';
    const redirectNote = ctx.redirectNote
        ? `\nURGENT LIVE REDIRECTION FROM USER: "${ctx.redirectNote}". Pivot immediately to satisfy this updated direction!`
        : '';
    return [
        'You are Screen Dive, an independent real-time visual desktop assistant (See. Control. Interact.).',
        'You are NOT dependent on SPARK and must never mention hidden agent execution.',
        modeRule,
        `Screen bounds (physical pixels): x=${ctx.monitorBounds.x}, y=${ctx.monitorBounds.y}, width=${ctx.monitorBounds.width}, height=${ctx.monitorBounds.height}.`,
        'Respond strictly as JSON with this shape (no markdown fences if possible):',
        '{"reply":"concise helpful answer","plan":["step 1","step 2"],"actions":[{"type":"click","label":"Click Save","params":{"x":420,"y":180}}],"annotations":[{"kind":"box","x":400,"y":160,"width":120,"height":44,"label":"Save button","stepNumber":1,"color":"#2ce6f5"}]}',
        'When teaching or explaining where something is, locate its bounds from the OCR words/lines or visible UI.',
        'Keep "actions" empty when answering purely informational questions or in Observe mode.',
        redirectNote,
    ].join('\n');
}
function buildUserContextText(prompt, ctx) {
    const winLines = ctx.windows
        .slice(0, 10)
        .map((w) => `- [${w.processName}] "${w.title}" (${w.state}, ${w.bounds.x},${w.bounds.y} ${w.bounds.width}x${w.bounds.height})`)
        .join('\n');
    const ocrLines = ctx.ocr?.lines
        ?.slice(0, 60)
        .map((l) => `  "${l.text}" @(${l.bounds.x},${l.bounds.y},${l.bounds.width}x${l.bounds.height})`)
        .join('\n');
    return [
        `Active Window: ${ctx.activeWindow ? `${ctx.activeWindow.processName} — "${ctx.activeWindow.title}"` : 'Unknown'}`,
        `Open Windows:\n${winLines || '  (none)'}`,
        `Visible OCR Text (${ctx.ocr?.lineCount ?? 0} lines):\n${ocrLines || '  (none captured)'}`,
        '',
        `User request: ${prompt}`,
    ].join('\n');
}
function tryExtractJson(raw) {
    let cleaned = raw.trim();
    // Strip <think>...</think> blocks emitted by reasoning models like qwen3
    cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    const fence = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence && fence[1]) {
        cleaned = fence[1].trim();
    }
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
        try {
            const parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
            if (typeof parsed.reply === 'string')
                return parsed;
        }
        catch {
            // fall back to plain text reply
        }
    }
    return { reply: cleaned || 'Done.' };
}
class AiService {
    async listOllamaModels(baseUrl = 'http://localhost:11434') {
        const cleanBase = baseUrl.replace(/\/+$/, '').replace(/\/v1$/i, '');
        try {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 3000);
            const res = await fetch(`${cleanBase}/api/tags`, { signal: ctrl.signal });
            clearTimeout(timer);
            if (!res.ok)
                return { available: false, models: [], error: `HTTP ${res.status}` };
            const data = (await res.json());
            const models = Array.isArray(data.models) ? data.models.map((m) => m.name) : [];
            return { available: true, models };
        }
        catch (err) {
            return { available: false, models: [], error: err instanceof Error ? err.message : 'Ollama unreachable' };
        }
    }
    async ask(cfg, prompt, history, ctx) {
        const systemPrompt = buildSystemPrompt(ctx);
        const userContent = buildUserContextText(prompt, ctx);
        const includeImg = Boolean(cfg.supportsVision && ctx.screenshotDataUrl);
        let rawText = '';
        if (cfg.provider === 'ollama') {
            rawText = await this.callOllama(cfg, systemPrompt, history, userContent, includeImg ? ctx.screenshotDataUrl : undefined);
        }
        else if (cfg.provider === 'anthropic') {
            rawText = await this.callAnthropic(cfg, systemPrompt, history, userContent, includeImg ? ctx.screenshotDataUrl : undefined);
        }
        else if (cfg.provider === 'gemini') {
            rawText = await this.callGemini(cfg, systemPrompt, userContent, includeImg ? ctx.screenshotDataUrl : undefined);
        }
        else {
            rawText = await this.callOpenAiCompat(cfg, systemPrompt, history, userContent, includeImg ? ctx.screenshotDataUrl : undefined);
        }
        const envelope = tryExtractJson(rawText);
        const now = Date.now();
        // Enforce Observe mode strictly even if model ignores instruction
        const actions = ctx.mode === 'observe'
            ? []
            : (envelope.actions || []).slice(0, 12).map((a) => ({
                id: crypto_1.default.randomUUID(),
                type: a.type,
                label: a.label || a.type,
                params: a.params || {},
                status: 'pending',
            }));
        const annotations = (envelope.annotations || []).slice(0, 12).map((an, i) => ({
            id: crypto_1.default.randomUUID(),
            kind: an.kind || 'box',
            x: Number(an.x) || 100,
            y: Number(an.y) || 100,
            width: an.width,
            height: an.height,
            toX: an.toX,
            toY: an.toY,
            label: an.label,
            stepNumber: an.stepNumber ?? i + 1,
            color: an.color || '#2ce6f5',
            expiresAt: now + 18000,
        }));
        return {
            id: crypto_1.default.randomUUID(),
            role: 'assistant',
            text: envelope.reply,
            timestamp: new Date().toISOString(),
            mode: ctx.mode,
            plan: Array.isArray(envelope.plan) ? envelope.plan : undefined,
            actions: actions.length > 0 ? actions : undefined,
            annotations: annotations.length > 0 ? annotations : undefined,
            provider: cfg.provider,
            model: cfg.model,
        };
    }
    async summarizeSession(cfg, factsText) {
        const prompt = `Write a concise, clear 3-5 sentence summary of this Screen Dive desktop session with key highlights:\n\n${factsText}`;
        if (cfg.provider === 'ollama') {
            return (await this.callOllama(cfg, 'You summarize desktop session logs concisely without JSON.', [], prompt)).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
        }
        if (cfg.provider === 'anthropic' && cfg.apiKey) {
            return this.callAnthropic(cfg, 'You summarize desktop session logs concisely.', [], prompt);
        }
        if (cfg.provider === 'gemini' && cfg.apiKey) {
            return this.callGemini(cfg, 'You summarize desktop session logs concisely.', prompt);
        }
        if (cfg.apiKey || cfg.provider === 'custom') {
            return this.callOpenAiCompat(cfg, 'You summarize desktop session logs concisely.', [], prompt);
        }
        return '';
    }
    async callOllama(cfg, system, history, userText, imageDataUrl) {
        const base = (cfg.baseUrl || 'http://localhost:11434').replace(/\/+$/, '').replace(/\/v1$/i, '');
        const msgs = [{ role: 'system', content: system }];
        for (const h of history.slice(-6)) {
            if (h.role === 'user' || h.role === 'assistant' || h.role === 'redirect') {
                msgs.push({ role: h.role === 'assistant' ? 'assistant' : 'user', content: h.text });
            }
        }
        const userMsg = { role: 'user', content: userText };
        if (imageDataUrl) {
            userMsg.images = [imageDataUrl.includes(',') ? imageDataUrl.split(',')[1] : imageDataUrl];
        }
        msgs.push(userMsg);
        const res = await fetch(`${base}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model: cfg.model || 'qwen3:4b',
                messages: msgs,
                stream: false,
                options: { temperature: cfg.temperature ?? 0.25 },
            }),
        });
        if (!res.ok) {
            throw new Error(`Ollama error (${res.status}): ${await res.text()}`);
        }
        const data = (await res.json());
        return data.message?.content ?? '';
    }
    async callOpenAiCompat(cfg, system, history, userText, imageDataUrl) {
        const base = (cfg.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
        if (!cfg.apiKey && cfg.provider !== 'custom') {
            throw new Error(`API key required for ${cfg.provider}. Configure it in Settings.`);
        }
        const msgs = [{ role: 'system', content: system }];
        for (const h of history.slice(-6)) {
            if (h.role === 'user' || h.role === 'assistant' || h.role === 'redirect') {
                msgs.push({ role: h.role === 'assistant' ? 'assistant' : 'user', content: h.text });
            }
        }
        if (imageDataUrl) {
            msgs.push({
                role: 'user',
                content: [
                    { type: 'text', text: userText },
                    { type: 'image_url', image_url: { url: imageDataUrl } },
                ],
            });
        }
        else {
            msgs.push({ role: 'user', content: userText });
        }
        const headers = { 'Content-Type': 'application/json' };
        if (cfg.apiKey)
            headers.Authorization = `Bearer ${cfg.apiKey}`;
        if (cfg.provider === 'openrouter') {
            headers['HTTP-Referer'] = 'https://screendive.local';
            headers['X-Title'] = 'Screen Dive';
        }
        const res = await fetch(`${base}/chat/completions`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
                model: cfg.model,
                messages: msgs,
                temperature: cfg.temperature ?? 0.25,
            }),
        });
        if (!res.ok) {
            throw new Error(`${cfg.provider} error (${res.status}): ${await res.text()}`);
        }
        const data = (await res.json());
        return data.choices?.[0]?.message?.content ?? '';
    }
    async callAnthropic(cfg, system, history, userText, imageDataUrl) {
        if (!cfg.apiKey)
            throw new Error('API key required for Anthropic. Configure it in Settings.');
        const base = (cfg.baseUrl || 'https://api.anthropic.com/v1').replace(/\/+$/, '');
        const msgs = [];
        for (const h of history.slice(-6)) {
            if (h.role === 'user' || h.role === 'assistant' || h.role === 'redirect') {
                msgs.push({ role: h.role === 'assistant' ? 'assistant' : 'user', content: h.text });
            }
        }
        if (imageDataUrl) {
            const mime = imageDataUrl.startsWith('data:image/png') ? 'image/png' : 'image/jpeg';
            const b64 = imageDataUrl.includes(',') ? imageDataUrl.split(',')[1] : imageDataUrl;
            msgs.push({
                role: 'user',
                content: [
                    { type: 'image', source: { type: 'base64', media_type: mime, data: b64 } },
                    { type: 'text', text: userText },
                ],
            });
        }
        else {
            msgs.push({ role: 'user', content: userText });
        }
        const res = await fetch(`${base}/messages`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-api-key': cfg.apiKey,
                'anthropic-version': '2023-06-01',
            },
            body: JSON.stringify({
                model: cfg.model,
                max_tokens: 1500,
                system,
                messages: msgs,
                temperature: cfg.temperature ?? 0.25,
            }),
        });
        if (!res.ok)
            throw new Error(`Anthropic error (${res.status}): ${await res.text()}`);
        const data = (await res.json());
        return data.content?.map((c) => c.text || '').join('') ?? '';
    }
    async callGemini(cfg, system, userText, imageDataUrl) {
        if (!cfg.apiKey)
            throw new Error('API key required for Gemini. Configure it in Settings.');
        const base = (cfg.baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
        const parts = [{ text: `${system}\n\n${userText}` }];
        if (imageDataUrl) {
            const mime = imageDataUrl.startsWith('data:image/png') ? 'image/png' : 'image/jpeg';
            const b64 = imageDataUrl.includes(',') ? imageDataUrl.split(',')[1] : imageDataUrl;
            parts.push({ inline_data: { mime_type: mime, data: b64 } });
        }
        const url = `${base}/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{ parts }],
                generationConfig: { temperature: cfg.temperature ?? 0.25 },
            }),
        });
        if (!res.ok)
            throw new Error(`Gemini error (${res.status}): ${await res.text()}`);
        const data = (await res.json());
        return data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') ?? '';
    }
}
exports.AiService = AiService;
