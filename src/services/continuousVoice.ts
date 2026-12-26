/**
 * Continuous hands-free real-time microphone capture & adaptive Voice Activity Detection (VAD).
 * Runs inside the hidden-safe root renderer (backgroundThrottling: false) so Screen Dive
 * listens continuously with ZERO Send/Finish buttons across all tabs and while working
 * in other applications.
 *
 * Key properties (tuned against real Windows Realtek Microphone Array levels):
 * - Hardware echoCancellation + noiseSuppression + autoGainControl enabled.
 * - 120 Hz–3800 Hz speech bandpass filter cuts fan rumble & hiss before VAD.
 * - Rolling 25th-percentile adaptive noise floor (NOT capped at 0.03) so rooms with
 *   0.045+ ambient floor cleanly trigger on speech AND cleanly endpoint on pauses.
 * - 450 ms pre-roll ring buffer so opening syllables are never clipped.
 * - Auto-chunks nonstop monologues every 6 s so Screen Dive reacts continuously.
 * - Streams raw 16 kHz PCM16 chunks in `live-ws` mode or crisp 16 kHz mono WAV utterances in `cloud-audio` mode.
 */

export type ContinuousVoiceEngineMode = 'cloud-audio' | 'live-ws' | 'offline-sapi';

function downsampleTo16k(input: Float32Array, inputRate: number): Int16Array {
  const targetRate = 16000;
  if (inputRate === targetRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }
  const ratio = inputRate / targetRate;
  const outLen = Math.max(1, Math.round(input.length / ratio));
  const out = new Int16Array(outLen);
  let pos = 0;
  for (let i = 0; i < outLen; i++) {
    const nextPos = Math.min(input.length, Math.round((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = pos; j < nextPos; j++) {
      sum += input[j];
      count++;
    }
    const sample = count > 0 ? sum / count : input[Math.min(pos, input.length - 1)];
    const clamped = Math.max(-1, Math.min(1, sample));
    out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    pos = nextPos;
  }
  return out;
}

function encodeWav16k(chunks: Int16Array[]): { wav: ArrayBuffer; durationMs: number } {
  let totalSamples = 0;
  for (const c of chunks) totalSamples += c.length;
  const sampleRate = 16000;
  const dataBytes = totalSamples * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);

  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  const out = new Int16Array(buf, 44, totalSamples);
  let cursor = 0;
  for (const c of chunks) {
    out.set(c, cursor);
    cursor += c.length;
  }
  return { wav: buf, durationMs: Math.round((totalSamples / sampleRate) * 1000) };
}

function percentile15(values: number[]): number {
  if (values.length === 0) return 0.008;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.floor(sorted.length * 0.15);
  return sorted[Math.max(0, Math.min(sorted.length - 1, idx))];
}

export class ContinuousVoiceController {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private hpFilter: BiquadFilterNode | null = null;
  private lpFilter: BiquadFilterNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private muteGain: GainNode | null = null;
  private watchdog: number | null = null;
  private wantRunning = false;
  private reconnecting = false;
  private running = false;
  private engineMode: ContinuousVoiceEngineMode = 'cloud-audio';
  private silenceMs = 600;

  private rmsHistory: number[] = [];
  private noiseFloor = 0.008;
  private speaking = false;
  private lastVoiceAt = 0;
  private speechStartedAt = 0;
  private utterancePeakRms = 0;
  private preRoll: Int16Array[] = [];
  private preRollSamples = 0;
  private speechChunks: Int16Array[] = [];
  private speechSamples = 0;
  private voicedFrames = 0;
  private lastLevelSentAt = 0;

  public async start(engineMode: ContinuousVoiceEngineMode, silenceMs = 600): Promise<void> {
    this.engineMode = engineMode;
    this.silenceMs = Math.max(400, Math.min(1800, silenceMs || 600));
    this.wantRunning = true;

    if (this.running) {
      if (this.ctx && this.ctx.state !== 'running') {
        await this.ctx.resume().catch(() => {});
      }
      return;
    }

    await this.openStream();
    if (this.watchdog === null) {
      this.watchdog = window.setInterval(() => {
        if (!this.wantRunning || this.reconnecting) return;
        const track = this.stream?.getAudioTracks()[0];
        if (!this.stream || !track || track.readyState === 'ended') {
          void this.reconnect();
          return;
        }
        if (this.ctx && this.ctx.state !== 'running') {
          void this.ctx.resume().catch(() => {});
        }
      }, 1000);
    }
  }

  private async reconnect(): Promise<void> {
    if (!this.wantRunning || this.reconnecting) return;
    this.reconnecting = true;
    try {
      this.teardownAudioGraph();
      await this.openStream();
    } catch {
      // watchdog will retry automatically on next tick
    } finally {
      this.reconnecting = false;
    }
  }

  private async openStream(): Promise<void> {

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    }

    const track = stream.getAudioTracks()[0];
    if (track) {
      if (track.muted) {
        window.screenDive.voiceReportLevel({ speaking: false, level: 0, osMuted: true });
      }
      track.addEventListener('mute', () => {
        window.screenDive.voiceReportLevel({ speaking: false, level: 0, osMuted: true });
      });
      track.addEventListener('unmute', () => {
        window.screenDive.voiceReportLevel({ speaking: false, level: 0, osMuted: false });
      });
      track.addEventListener('ended', () => {
        if (this.wantRunning) void this.reconnect();
      });
    }

    const ctx = new AudioContext();
    ctx.onstatechange = () => {
      if (this.wantRunning && ctx.state !== 'running') {
        void ctx.resume().catch(() => {});
      }
    };
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    const source = ctx.createMediaStreamSource(stream);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 120;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3800;
    const processor = ctx.createScriptProcessor(4096, 1, 1);

    this.stream = stream;
    this.ctx = ctx;
    this.source = source;
    this.hpFilter = hp;
    this.lpFilter = lp;
    this.processor = processor;
    this.running = true;
    this.rmsHistory = [];
    this.noiseFloor = 0.008;
    this.resetUtterance();

    const nativeRate = ctx.sampleRate || 48000;
    const preRollMaxSamples = 16000 * 0.45;
    const maxUtteranceMs = 6000;
    const minUtteranceMs = 260;

    processor.onaudioprocess = (ev) => {
      if (!this.running) return;
      const input = ev.inputBuffer.getChannelData(0);

      // Compute frame RMS energy after speech bandpass filtering
      let sumSq = 0;
      for (let i = 0; i < input.length; i++) sumSq += input[i] * input[i];
      const rms = Math.sqrt(sumSq / input.length);
      const pcm = downsampleTo16k(input, nativeRate);
      const now = performance.now();

      // Stream raw PCM chunks straight over live WebSocket when connected
      if (this.engineMode === 'live-ws') {
        const copy = new ArrayBuffer(pcm.byteLength);
        new Int16Array(copy).set(pcm);
        window.screenDive.voiceSendPcmChunk(copy);
      }

      // Rolling 15th-percentile noise floor over ~5s stays locked to true room noise even during long speech
      this.rmsHistory.push(rms);
      if (this.rmsHistory.length > 60) this.rmsHistory.shift();
      const calibrated = this.rmsHistory.length >= 5;
      if (calibrated) {
        const p15 = percentile15(this.rmsHistory);
        this.noiseFloor = Math.max(0.002, Math.min(0.18, p15));
      } else {
        this.noiseFloor = Math.max(this.noiseFloor, Math.min(rms, 0.18));
      }

      const startThreshold = Math.max(0.012, Math.min(0.28, this.noiseFloor * 1.9));
      const keepThreshold = Math.max(0.008, Math.min(0.22, this.noiseFloor * 1.38));

      // Normalized visual meter above ambient noise floor so bar stays low during silence and pops when talking
      const overFloor = Math.max(0, rms - this.noiseFloor * 1.15);
      const level = calibrated ? Math.max(0, Math.min(1, overFloor / Math.max(0.04, this.noiseFloor * 2.5))) : 0;

      if (!this.speaking) {
        this.preRoll.push(pcm);
        this.preRollSamples += pcm.length;
        while (this.preRollSamples > preRollMaxSamples && this.preRoll.length > 1) {
          const dropped = this.preRoll.shift()!;
          this.preRollSamples -= dropped.length;
        }

        if (calibrated && rms >= startThreshold) {
          this.speaking = true;
          this.speechStartedAt = now;
          this.lastVoiceAt = now;
          this.utterancePeakRms = rms;
          this.speechChunks = [...this.preRoll];
          this.speechSamples = this.preRollSamples;
          this.voicedFrames = 1;
          this.preRoll = [];
          this.preRollSamples = 0;
          window.screenDive.voiceReportLevel({ speaking: true, level: Math.max(0.25, level) });
          this.lastLevelSentAt = now;
          return;
        }
      } else {
        this.speechChunks.push(pcm);
        this.speechSamples += pcm.length;
        if (rms > this.utterancePeakRms) this.utterancePeakRms = rms;
        const dynamicKeep = Math.max(keepThreshold, this.utterancePeakRms * 0.22);
        if (rms >= dynamicKeep) {
          this.lastVoiceAt = now;
          this.voicedFrames++;
        }

        const elapsedMs = now - this.speechStartedAt;
        const silentForMs = now - this.lastVoiceAt;

        if (silentForMs >= this.silenceMs || elapsedMs >= maxUtteranceMs) {
          const chunksToFlush = this.speechChunks;
          const totalDurMs = Math.round((this.speechSamples / 16000) * 1000);
          const enoughVoice = this.voicedFrames >= 2;
          this.resetUtterance();
          window.screenDive.voiceReportLevel({ speaking: false, level: 0 });

          if (this.engineMode === 'cloud-audio' && enoughVoice && totalDurMs >= minUtteranceMs && chunksToFlush.length > 0) {
            const { wav, durationMs } = encodeWav16k(chunksToFlush);
            void window.screenDive.voiceSendUtterance(wav, durationMs);
          }
          return;
        }
      }

      if (now - this.lastLevelSentAt >= 75) {
        window.screenDive.voiceReportLevel({ speaking: this.speaking, level });
        this.lastLevelSentAt = now;
      }
    };

    source.connect(hp);
    hp.connect(lp);
    lp.connect(processor);
    // Connect through a retained zero-gain node so Chromium keeps firing onaudioprocess with zero feedback
    const mute = ctx.createGain();
    mute.gain.value = 0;
    this.muteGain = mute;
    processor.connect(mute);
    mute.connect(ctx.destination);
  }

  public updateConfig(engineMode: ContinuousVoiceEngineMode, silenceMs: number): void {
    this.engineMode = engineMode;
    this.silenceMs = Math.max(400, Math.min(1800, silenceMs || 600));
  }

  public stop(): void {
    this.wantRunning = false;
    if (this.watchdog !== null) {
      window.clearInterval(this.watchdog);
      this.watchdog = null;
    }
    this.teardownAudioGraph();
    window.screenDive.voiceReportLevel({ speaking: false, level: 0 });
  }

  private teardownAudioGraph(): void {
    this.running = false;
    this.resetUtterance();
    try {
      this.processor?.disconnect();
      this.lpFilter?.disconnect();
      this.hpFilter?.disconnect();
      this.muteGain?.disconnect();
      this.source?.disconnect();
      this.stream?.getTracks().forEach((t) => t.stop());
      if (this.ctx && this.ctx.state !== 'closed') {
        void this.ctx.close();
      }
    } catch {
      // ignore teardown errors
    }
    this.processor = null;
    this.lpFilter = null;
    this.hpFilter = null;
    this.muteGain = null;
    this.source = null;
    this.stream = null;
    this.ctx = null;
  }

  private resetUtterance(): void {
    this.speaking = false;
    this.utterancePeakRms = 0;
    this.speechChunks = [];
    this.speechSamples = 0;
    this.voicedFrames = 0;
    this.preRoll = [];
    this.preRollSamples = 0;
  }
}
