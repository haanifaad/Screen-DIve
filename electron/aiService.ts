import crypto from 'crypto';
import dns from 'dns';
import net from 'net';

try {
  dns.setDefaultResultOrder('ipv4first');
  if (typeof net.setDefaultAutoSelectFamily === 'function') {
    net.setDefaultAutoSelectFamily(false);
  }
} catch {
  // ignore
}
import {
  ActionableControl,
  AiProposedAction,
  AiProviderConfig,
  AiProviderId,
  AssistantMessage,
  InteractionMode,
  OcrResult,
  OverlayAnnotation,
  WindowInfo,
} from '../src/types/screendive';

export interface AiScreenContext {
  mode: InteractionMode;
  activeWindow: WindowInfo | null;
  windows: WindowInfo[];
  ocr: OcrResult | null;
  actionableControls?: ActionableControl[];
  screenshotDataUrl?: string;
  audioDataUrl?: string;
  voiceInput?: boolean;
  redirectNote?: string;
  customInstructions?: string;
  monitorBounds: { width: number; height: number; x: number; y: number };
  turnNumber?: number;
  maxTurns?: number;
  stepFeedback?: string;
}

interface ParsedAiEnvelope {
  reply: string;
  heard?: string;
  ignored?: boolean;
  done?: boolean;
  plan?: string[];
  actions?: Array<{ type: AiProposedAction['type']; label: string; params: Record<string, unknown> }>;
  annotations?: Array<{
    kind: OverlayAnnotation['kind'];
    x: number;
    y: number;
    width?: number;
    height?: number;
    radius?: number;
    rows?: number;
    cols?: number;
    toX?: number;
    toY?: number;
    points?: Array<{ x: number; y: number }>;
    label?: string;
    text?: string;
    stepNumber?: number;
    color?: string;
    pinned?: boolean;
  }>;
}

export interface AskResult {
  message: AssistantMessage;
  heard?: string;
  ignored?: boolean;
  done: boolean;
  fallbackModelUsed?: string;
  permanentFallback?: boolean;
}

const GEMINI_FALLBACK_CASCADE = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite-preview',
  'gemini-flash-lite-latest',
  'gemini-3.6-flash',
  'gemini-4-hydrogen',
  'gemini-3.5-flash',
];

function formatApiError(provider: string, status: number, rawBody: string): string {
  try {
    const parsed = JSON.parse(rawBody) as { error?: { message?: string; status?: string } };
    const msg = parsed.error?.message;
    if (msg) return `${provider} (${status}): ${msg}`;
  } catch {
    // ignore non-json
  }
  if (status === 0) return `${provider} request timed out or failed: ${rawBody}`;
  return `${provider} error (${status}): ${rawBody.slice(0, 320)}`;
}

function isTransientStatus(status: number): boolean {
  return status === 0 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function buildSystemPrompt(ctx: AiScreenContext): string {
  const modeRule =
    ctx.mode === 'observe'
      ? 'MODE IS OBSERVE (READ-ONLY). NEVER propose control actions! Only explain or emit visual overlay "annotations" (box, circle, arrow, label) to teach or guide.'
      : ctx.mode === 'control'
      ? [
          'MODE IS CONTROL — YOUR PRIMARY PURPOSE IS OPERATING THE COMPUTER VIA VIRTUAL MOUSE AND KEYBOARD.',
          `This is turn ${ctx.turnNumber ?? 1} of ${ctx.maxTurns ?? 8}. Screen Dive captures a FRESH screenshot after each turn so you see the updated screen.`,
          'CRITICAL RULES:',
          '1) If Screen Dive or another app is covering your target window, call focus_window FIRST (e.g. {"type":"focus_window","params":{"title":"Brave"}}) before keyboard/mouse actions.',
          '2) PREFER semantic virtual actions whenever a button, menu, field, or app name is clear: open_or_focus_app (app), click_element (name), open_menu (path e.g. ["File","Save As"]), type_into (field, text, clearFirst, pressEnter), press_enter, snap_window (left|right|maximize|minimize|center), cycle_apps (next|prev) — alongside pixel-accurate click (xNorm,yNorm), double_click, right_click, drag (fromXNorm,fromYNorm,toXNorm,toYNorm), move, scroll, type, hotkey, open_url, wait.',
          '3) NEVER guess clicks for pages or menus that have not loaded yet! After opening a tab, URL, menu, or app, emit wait(2200) and set "done": false so you receive a fresh screenshot first.',
          '4) For coordinate actions, ALWAYS use normalized 0..1000 values (xNorm: 0=left..1000=right, yNorm: 0=top..1000=bottom) pointing at the visual CENTER of the item.',
          '5) ALWAYS write a concise, clear "reply" explaining what you see and what you are doing right now, and add helpful visual "annotations" (box/circle/arrow/label) around targets so the user can follow along!',
          '6) Keep going across turns until the user goal is VISIBLY completed on screen; only then emit "done": true.',
        ].join('\n')
      : 'MODE IS AUTOMATE. Emit clear, repeatable actions step-by-step and set "done": false until verified on screen.';

  const customRule = ctx.customInstructions?.trim()
    ? `\nPERSISTENT USER CUSTOM INSTRUCTIONS (Follow strictly unless overridden in the current prompt):\n${ctx.customInstructions.trim()}`
    : '';

  const redirectNote = ctx.redirectNote
    ? `\nURGENT LIVE REDIRECTION FROM USER: "${ctx.redirectNote}". Pivot immediately to satisfy this updated direction!`
    : '';

  const voiceRule = ctx.voiceInput
    ? '\nLIVE HANDS-FREE VOICE INPUT: An audio clip (16 kHz WAV) of the user speaking is attached. Listen carefully, transcribe the exact spoken words into "heard". If the clip contains ONLY silence, breathing, mouse clicks, fan noise, cough, or unintelligible background hum, return {"reply":"","heard":"","ignored":true,"done":true,"actions":[],"annotations":[]}. Otherwise act immediately on what the user said.'
    : '';

  return [
    'You are Screen Dive, an independent real-time visual desktop assistant (See. Control. Interact.).',
    modeRule,
    `Screen physical bounds: x=${ctx.monitorBounds.x}, y=${ctx.monitorBounds.y}, width=${ctx.monitorBounds.width}, height=${ctx.monitorBounds.height}.`,
    'Action types: open_or_focus_app (app), focus_window (title), click_element (name, doubleClick, rightClick), open_menu (path), type_into (field, text, clearFirst, pressEnter), press_enter, snap_window (position), cycle_apps (direction), open_url (url), launch_app (path), click (xNorm,yNorm), double_click (xNorm,yNorm), right_click (xNorm,yNorm), drag (fromXNorm,fromYNorm,toXNorm,toYNorm), move (xNorm,yNorm), scroll (xNorm,yNorm,deltaY), type (text), hotkey (keys), wait (ms), arrange_windows (layout), annotate, ocr, done.',
    'Overlay annotation kinds: box, circle, ellipse, arrow (x,y,toX,toY), line, grid (x,y,width,height,rows,cols for boards), path (points:[{x,y}]), card (x,y,label,text,pinned), label, step. Set "pinned":true on tutoring boxes/circles/cards to anchor them to the active window.',
    'Respond strictly as valid JSON (no markdown fences):',
    '{"reply":"concise update","heard":"optional transcript if voice","ignored":false,"done":false,"plan":["step 1","step 2"],"actions":[{"type":"focus_window","label":"Focus Brave","params":{"title":"Brave"}}],"annotations":[]}',
    voiceRule,
    customRule,
    redirectNote,
  ]
    .filter(Boolean)
    .join('\n');
}

function buildUserContextText(prompt: string, ctx: AiScreenContext): string {
  const winLines = ctx.windows
    .slice(0, 12)
    .map((w) => `- [${w.processName}] "${w.title}" (${w.state}, ${w.bounds.x},${w.bounds.y} ${w.bounds.width}x${w.bounds.height})`)
    .join('\n');

  const uiaLines = ctx.actionableControls
    ?.slice(0, 28)
    .map((c) => `  #${c.number} [${c.role}] "${c.name}" @(${c.bounds.x + Math.round(c.bounds.width / 2)},${c.bounds.y + Math.round(c.bounds.height / 2)})`)
    .join('\n');

  const ocrLines = ctx.ocr?.lines
    ?.slice(0, 55)
    .map((l) => `  "${l.text}" @(${l.bounds.x},${l.bounds.y},${l.bounds.width}x${l.bounds.height})`)
    .join('\n');

  return [
    `Active Window: ${ctx.activeWindow ? `${ctx.activeWindow.processName} — "${ctx.activeWindow.title}"` : 'Unknown'}`,
    `Open Windows:\n${winLines || '  (none)'}`,
    uiaLines ? `Accessible Controls in Active Window:\n${uiaLines}` : '',
    `Visible OCR Text (${ctx.ocr?.lineCount ?? 0} lines):\n${ocrLines || '  (none captured)'}`,
    ctx.stepFeedback ? `\nPrevious Step Execution Result:\n${ctx.stepFeedback}` : '',
    '',
    `User goal: ${prompt}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function tryExtractJson(raw: string): ParsedAiEnvelope {
  let cleaned = raw.trim();
  cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fence = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence && fence[1]) cleaned = fence[1].trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    try {
      const parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as ParsedAiEnvelope;
      if (typeof parsed.reply === 'string') return parsed;
    } catch {
      // fall back to plain text reply
    }
  }
  return { reply: cleaned || 'Done.', done: true };
}

export class AiService {
  public async listOllamaModels(baseUrl = 'http://localhost:11434'): Promise<{ available: boolean; models: string[]; error?: string }> {
    const cleanBase = baseUrl.replace(/\/+$/, '').replace(/\/v1$/i, '');
    try {
      const res = await fetch(`${cleanBase}/api/tags`, { signal: AbortSignal.timeout(2500) });
      if (!res.ok) return { available: false, models: [], error: `HTTP ${res.status}` };
      const data = (await res.json()) as { models?: Array<{ name: string }> };
      const models = Array.isArray(data.models) ? data.models.map((m) => m.name) : [];
      return { available: true, models };
    } catch (err) {
      return { available: false, models: [], error: err instanceof Error ? err.message : 'Ollama unreachable' };
    }
  }

  public async listProviderModels(
    provider: AiProviderId,
    baseUrl: string,
    apiKey: string
  ): Promise<{ ok: boolean; models: string[]; error?: string }> {
    try {
      if (provider === 'ollama') {
        const ol = await this.listOllamaModels(baseUrl);
        return { ok: ol.available, models: ol.models, error: ol.error };
      }
      if (provider === 'gemini') {
        if (!apiKey) return { ok: false, models: [], error: 'Enter a Gemini API key first.' };
        const base = (baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
        const res = await fetch(`${base}/models?key=${encodeURIComponent(apiKey)}`, { signal: AbortSignal.timeout(12000) });
        if (!res.ok) return { ok: false, models: [], error: formatApiError('Gemini', res.status, await res.text()) };
        const data = (await res.json()) as { models?: Array<{ name: string; supportedGenerationMethods?: string[] }> };
        const list = (data.models || [])
          .filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent'))
          .map((m) => m.name.replace(/^models\//, ''))
          .filter(
            (n) =>
              n.includes('gemini') &&
              !n.includes('tts') &&
              !n.includes('image') &&
              !n.includes('transcribe') &&
              !n.includes('robotics') &&
              !n.startsWith('gemini-2.5-')
          );
        return { ok: true, models: list };
      }
      if (provider === 'openai' || provider === 'openrouter' || provider === 'custom' || provider === 'deepseek') {
        const base = (baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
        const headers: Record<string, string> = {};
        if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
        const res = await fetch(`${base}/models`, { headers, signal: AbortSignal.timeout(12000) });
        if (!res.ok) return { ok: false, models: [], error: formatApiError(provider, res.status, await res.text()) };
        const data = (await res.json()) as { data?: Array<{ id: string }> };
        return { ok: true, models: (data.data || []).map((m) => m.id).slice(0, 60) };
      }
      return { ok: true, models: ['claude-3-7-sonnet-latest', 'claude-3-5-haiku-latest'] };
    } catch (err) {
      return { ok: false, models: [], error: err instanceof Error ? err.message : String(err) };
    }
  }

  public async ask(
    cfg: AiProviderConfig,
    prompt: string,
    history: AssistantMessage[],
    ctx: AiScreenContext
  ): Promise<AskResult> {
    const systemPrompt = buildSystemPrompt(ctx);
    const userContent = buildUserContextText(prompt, ctx);
    const includeImg = Boolean(cfg.supportsVision && ctx.screenshotDataUrl);

    let rawText = '';
    let fallbackModelUsed: string | undefined;
    let permanentFallback = false;

    if (cfg.provider === 'ollama') {
      rawText = await this.callOllama(cfg, systemPrompt, history, userContent, includeImg ? ctx.screenshotDataUrl : undefined);
    } else if (cfg.provider === 'anthropic') {
      rawText = await this.callAnthropic(cfg, systemPrompt, history, userContent, includeImg ? ctx.screenshotDataUrl : undefined);
    } else if (cfg.provider === 'gemini') {
      const g = await this.callGeminiResilient(
        cfg,
        systemPrompt,
        history,
        userContent,
        includeImg ? ctx.screenshotDataUrl : undefined,
        ctx.audioDataUrl
      );
      rawText = g.text;
      fallbackModelUsed = g.fallbackModelUsed;
      permanentFallback = Boolean(g.permanentFallback);
    } else {
      rawText = await this.callOpenAiCompat(cfg, systemPrompt, history, userContent, includeImg ? ctx.screenshotDataUrl : undefined);
    }

    const envelope = tryExtractJson(rawText);
    const now = Date.now();

    const actions: AiProposedAction[] =
      ctx.mode === 'observe'
        ? []
        : (envelope.actions || []).slice(0, 10).map((a) => ({
            id: crypto.randomUUID(),
            type: a.type,
            label: a.label || a.type,
            params: a.params || {},
            status: 'pending',
          }));

    const hasMore = envelope.done === false && actions.some((a) => a.type !== 'done');

    const annotations: OverlayAnnotation[] = (envelope.annotations || []).slice(0, 14).map((an, i) => ({
      id: crypto.randomUUID(),
      kind: an.kind || 'box',
      x: Number(an.x) || 100,
      y: Number(an.y) || 100,
      width: an.width,
      height: an.height,
      radius: an.radius,
      rows: an.rows,
      cols: an.cols,
      toX: an.toX,
      toY: an.toY,
      points: Array.isArray(an.points) ? an.points : undefined,
      label: an.label,
      text: an.text,
      stepNumber: an.stepNumber ?? i + 1,
      color: an.color || '#2ce6f5',
      pinned: Boolean(an.pinned),
      expiresAt: now + (an.pinned ? 180000 : 18000),
    }));

    return {
      done: !hasMore && (envelope.done ?? true),
      heard: typeof envelope.heard === 'string' ? envelope.heard.trim() : undefined,
      ignored: Boolean(envelope.ignored),
      fallbackModelUsed,
      permanentFallback,
      message: {
        id: crypto.randomUUID(),
        role: 'assistant',
        text: envelope.reply,
        timestamp: new Date().toISOString(),
        mode: ctx.mode,
        plan: Array.isArray(envelope.plan) ? envelope.plan : undefined,
        actions: actions.length > 0 ? actions : undefined,
        annotations: annotations.length > 0 ? annotations : undefined,
        provider: cfg.provider,
        model: fallbackModelUsed || cfg.model,
        turnNumber: ctx.turnNumber,
        isFinal: !hasMore,
      },
    };
  }

  public async summarizeSession(cfg: AiProviderConfig, factsText: string): Promise<string> {
    const prompt = `Write a concise, clear 3-5 sentence summary of this Screen Dive desktop session with key highlights:\n\n${factsText}`;
    if (cfg.provider === 'ollama') {
      return (await this.callOllama(cfg, 'You summarize desktop session logs concisely without JSON.', [], prompt)).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    }
    if (cfg.provider === 'anthropic' && cfg.apiKey) {
      return this.callAnthropic(cfg, 'You summarize desktop session logs concisely.', [], prompt);
    }
    if (cfg.provider === 'gemini' && cfg.apiKey) {
      return (await this.callGeminiResilient(cfg, 'You summarize desktop session logs concisely.', [], prompt)).text;
    }
    if (cfg.apiKey || cfg.provider === 'custom') {
      return this.callOpenAiCompat(cfg, 'You summarize desktop session logs concisely.', [], prompt);
    }
    return '';
  }

  private async callOllama(
    cfg: AiProviderConfig,
    system: string,
    history: AssistantMessage[],
    userText: string,
    imageDataUrl?: string
  ): Promise<string> {
    const base = (cfg.baseUrl || 'http://localhost:11434').replace(/\/+$/, '').replace(/\/v1$/i, '');
    const msgs: Array<Record<string, unknown>> = [{ role: 'system', content: system }];
    for (const h of history.slice(-6)) {
      if (h.role === 'user' || h.role === 'assistant' || h.role === 'redirect') {
        msgs.push({ role: h.role === 'assistant' ? 'assistant' : 'user', content: h.text });
      }
    }
    const userMsg: Record<string, unknown> = { role: 'user', content: userText };
    if (imageDataUrl) {
      userMsg.images = [imageDataUrl.includes(',') ? imageDataUrl.split(',')[1] : imageDataUrl];
    }
    msgs.push(userMsg);

    const res = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({
        model: cfg.model || 'qwen3:4b',
        messages: msgs,
        stream: false,
        options: { temperature: cfg.temperature ?? 0.2 },
      }),
    });
    if (!res.ok) throw new Error(formatApiError('Ollama', res.status, await res.text()));
    const data = (await res.json()) as { message?: { content?: string } };
    return data.message?.content ?? '';
  }

  private async callOpenAiCompat(
    cfg: AiProviderConfig,
    system: string,
    history: AssistantMessage[],
    userText: string,
    imageDataUrl?: string
  ): Promise<string> {
    const base = (cfg.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    if (!cfg.apiKey && cfg.provider !== 'custom') {
      throw new Error(`API key required for ${cfg.provider}. Configure it in Settings.`);
    }
    const msgs: Array<Record<string, unknown>> = [{ role: 'system', content: system }];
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
    } else {
      msgs.push({ role: 'user', content: userText });
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
    if (cfg.provider === 'openrouter') {
      headers['HTTP-Referer'] = 'https://screendive.local';
      headers['X-Title'] = 'Screen Dive';
    }

    let lastStatus = 0;
    let lastBody = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(`${base}/chat/completions`, {
          method: 'POST',
          headers,
          signal: AbortSignal.timeout(25000),
          body: JSON.stringify({
            model: cfg.model,
            messages: msgs,
            temperature: cfg.temperature ?? 0.2,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
          return data.choices?.[0]?.message?.content ?? '';
        }
        lastStatus = res.status;
        lastBody = await res.text();
        if (!isTransientStatus(lastStatus)) break;
      } catch (err) {
        lastStatus = 0;
        lastBody = err instanceof Error ? err.message : String(err);
      }
      await sleep(500 * (attempt + 1));
    }
    throw new Error(formatApiError(cfg.provider, lastStatus, lastBody));
  }

  private async callAnthropic(
    cfg: AiProviderConfig,
    system: string,
    history: AssistantMessage[],
    userText: string,
    imageDataUrl?: string
  ): Promise<string> {
    if (!cfg.apiKey) throw new Error('API key required for Anthropic. Configure it in Settings.');
    const base = (cfg.baseUrl || 'https://api.anthropic.com/v1').replace(/\/+$/, '');
    const msgs: Array<Record<string, unknown>> = [];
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
    } else {
      msgs.push({ role: 'user', content: userText });
    }

    const res = await fetch(`${base}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': cfg.apiKey,
        'anthropic-version': '2023-06-01',
      },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        model: cfg.model,
        max_tokens: 1500,
        system,
        messages: msgs,
        temperature: cfg.temperature ?? 0.2,
      }),
    });
    if (!res.ok) throw new Error(formatApiError('Anthropic', res.status, await res.text()));
    const data = (await res.json()) as { content?: Array<{ text?: string }> };
    return data.content?.map((c) => c.text || '').join('') ?? '';
  }

  public async transcribeAudioWithGemini(cfg: AiProviderConfig, audioDataUrl: string): Promise<string> {
    const res = await this.callGeminiResilient(
      cfg,
      'Listen to the attached audio clip. If it contains ONLY silence, static, breathing, clicks, or background noise with no clear spoken words, reply with the exact word SILENCE and nothing else. Otherwise reply with ONLY the exact words spoken, no quotes or commentary.',
      [],
      'Transcribe spoken words or reply SILENCE.',
      undefined,
      audioDataUrl
    );
    const cleaned = res.text.trim().replace(/^["']|["']$/g, '').trim();
    if (!cleaned || /^\[?(?:silence|none|empty|no speech|inaudible|noise|quiet)\]?[.!]*$/i.test(cleaned)) {
      return '';
    }
    return cleaned;
  }

  public async transcribeAudioWithOpenAi(cfg: AiProviderConfig, wavBuffer: Buffer): Promise<string> {
    if (!cfg.apiKey) return '';
    const base = (cfg.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(wavBuffer)], { type: 'audio/wav' }), 'voice.wav');
    form.append('model', 'gpt-4o-mini-transcribe');
    try {
      const res = await fetch(`${base}/audio/transcriptions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${cfg.apiKey}` },
        body: form,
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) return '';
      const data = (await res.json()) as { text?: string };
      return (data.text || '').trim();
    } catch {
      return '';
    }
  }

  private async callGeminiOnce(
    baseUrl: string,
    apiKey: string,
    model: string,
    temperature: number,
    system: string,
    history: AssistantMessage[],
    userText: string,
    imageDataUrl?: string,
    audioDataUrl?: string
  ): Promise<{ ok: boolean; status: number; text: string; rawErr: string }> {
    const base = (baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
    const contents: Array<Record<string, unknown>> = [];
    for (const h of history.slice(-6)) {
      if (h.role === 'user' || h.role === 'assistant' || h.role === 'redirect') {
        contents.push({
          role: h.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: h.text }],
        });
      }
    }

    const currentParts: Array<Record<string, unknown>> = [{ text: userText }];
    if (audioDataUrl) {
      const b64 = audioDataUrl.includes(',') ? audioDataUrl.split(',')[1] : audioDataUrl;
      currentParts.push({ inline_data: { mime_type: 'audio/wav', data: b64 } });
    }
    if (imageDataUrl) {
      const mime = imageDataUrl.startsWith('data:image/png') ? 'image/png' : 'image/jpeg';
      const b64 = imageDataUrl.includes(',') ? imageDataUrl.split(',')[1] : imageDataUrl;
      currentParts.push({ inline_data: { mime_type: mime, data: b64 } });
    }
    contents.push({ role: 'user', parts: currentParts });

    const cleanModel = model.replace(/^models\//, '');
    const url = `${base}/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(22000),
        body: JSON.stringify({
          system_instruction: { parts: [{ text: system }] },
          contents,
          generationConfig: { temperature },
        }),
      });
      if (!res.ok) {
        return { ok: false, status: res.status, text: '', rawErr: await res.text() };
      }
      const data = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      return {
        ok: true,
        status: res.status,
        text: data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') ?? '',
        rawErr: '',
      };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        text: '',
        rawErr: err instanceof Error ? err.message : String(err),
      };
    }
  }

  private async callGeminiResilient(
    cfg: AiProviderConfig,
    system: string,
    history: AssistantMessage[],
    userText: string,
    imageDataUrl?: string,
    audioDataUrl?: string
  ): Promise<{ text: string; fallbackModelUsed?: string; permanentFallback?: boolean }> {
    if (!cfg.apiKey) throw new Error('API key required for Gemini. Configure it in Settings.');

    const primary = cfg.model.replace(/^models\//, '');
    const first = await this.callGeminiOnce(cfg.baseUrl, cfg.apiKey, primary, cfg.temperature ?? 0.2, system, history, userText, imageDataUrl, audioDataUrl);
    if (first.ok) return { text: first.text };

    let lastStatus = first.status;
    let lastRaw = first.rawErr;

    // On 404 (deprecated), 429 (quota), 500/502/503/504 (high demand), or timeout: try healthy sibling Gemini models automatically!
    if (first.status === 404 || isTransientStatus(first.status)) {
      const candidates = GEMINI_FALLBACK_CASCADE.filter((m) => m !== primary);
      for (let i = 0; i < Math.min(4, candidates.length); i++) {
        await sleep(350 * (i + 1));
        const candidate = candidates[i];
        const res = await this.callGeminiOnce(cfg.baseUrl, cfg.apiKey, candidate, cfg.temperature ?? 0.2, system, history, userText, imageDataUrl, audioDataUrl);
        if (res.ok) {
          return {
            text: res.text,
            fallbackModelUsed: candidate,
            permanentFallback: first.status === 404,
          };
        }
        lastStatus = res.status;
        lastRaw = res.rawErr;
      }
    }

    throw new Error(formatApiError('Gemini', lastStatus, lastRaw));
  }
}
