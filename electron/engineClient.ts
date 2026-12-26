import { spawn, ChildProcessWithoutNullStreams } from 'child_process';
import path from 'path';
import readline from 'readline';
import { EventEmitter } from 'events';
import fs from 'fs';
import { EngineStatus } from '../src/types/screendive';

interface PendingReq {
  resolve: (val: unknown) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

/**
 * Private stdio JSON-lines IPC client for screendive-native.exe.
 * Exposes ZERO TCP/HTTP/WebSocket ports so no external agent (e.g. SPARK) can connect to it.
 */
export class EngineClient extends EventEmitter {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private pending = new Map<number, PendingReq>();
  private nextId = 1;
  private readyPromise: Promise<void> | null = null;
  private exePath: string;
  private lastStatus: EngineStatus = { running: false, status: 'stopped' };

  constructor(appRoot: string) {
    super();
    this.exePath = path.join(appRoot, 'engine', 'screendive-native.exe');
  }

  public getStatus(): EngineStatus {
    return { ...this.lastStatus, running: this.proc !== null && !this.proc.killed };
  }

  public async start(): Promise<void> {
    if (this.proc && !this.proc.killed) return;
    if (!fs.existsSync(this.exePath)) {
      this.lastStatus = { running: false, status: 'missing_binary' };
      throw new Error(`Native engine missing at ${this.exePath}. Run npm run build:engine.`);
    }

    this.readyPromise = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Native engine did not report ready within 10s'));
      }, 10000);

      const proc = spawn(this.exePath, [], {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });
      this.proc = proc;

      const rl = readline.createInterface({ input: proc.stdout });
      let readyFired = false;

      rl.on('line', (line) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(trimmed) as Record<string, unknown>;
        } catch {
          return;
        }

        if (msg.event === 'ready') {
          this.lastStatus = {
            running: true,
            status: 'ok',
            version: String(msg.version ?? '1.0.0'),
            ocrAvailable: Boolean(msg.ocrAvailable),
            ocrLanguage: String(msg.ocrLanguage ?? 'unknown'),
          };
          if (!readyFired) {
            readyFired = true;
            clearTimeout(timeout);
            resolve();
          }
          this.emit('ready', this.lastStatus);
          return;
        }

        if (msg.event === 'emergency_stop') {
          this.lastStatus.emergencyTripped = true;
          this.emit('emergency_stop', String(msg.source ?? 'native_hotkey'));
          return;
        }

        if (msg.event === 'user_takeover') {
          this.emit('user_takeover', String(msg.source ?? 'physical_input'));
          return;
        }

        if (msg.event === 'speech_hypothesized' || msg.event === 'speech_recognized') {
          this.emit('speech', {
            type: msg.event === 'speech_hypothesized' ? 'hypothesized' : 'recognized',
            text: String(msg.text ?? ''),
            confidence: typeof msg.confidence === 'number' ? msg.confidence : undefined,
          });
          return;
        }

        const id = Number(msg.id);
        const pending = this.pending.get(id);
        if (pending) {
          this.pending.delete(id);
          clearTimeout(pending.timer);
          if (msg.ok) {
            pending.resolve(msg.data);
          } else {
            pending.reject(new Error(String(msg.error ?? 'Engine command failed')));
          }
        }
      });

      proc.stderr.on('data', (chunk) => {
        this.emit('stderr', chunk.toString('utf8'));
      });

      proc.on('exit', (code) => {
        this.proc = null;
        this.lastStatus = { running: false, status: `exited_${code ?? 'null'}` };
        for (const [, p] of this.pending) {
          clearTimeout(p.timer);
          p.reject(new Error('Native engine exited'));
        }
        this.pending.clear();
        if (!readyFired) {
          clearTimeout(timeout);
          reject(new Error(`Native engine exited prematurely (code ${code})`));
        }
        this.emit('exit', code);
      });

      proc.on('error', (err) => {
        this.lastStatus = { running: false, status: 'error' };
        if (!readyFired) {
          clearTimeout(timeout);
          reject(err);
        }
      });
    });

    return this.readyPromise;
  }

  public async call<T = unknown>(cmd: string, params: Record<string, unknown> = {}, timeoutMs = 20000): Promise<T> {
    if (!this.proc || this.proc.killed) {
      await this.start();
    }
    const proc = this.proc;
    if (!proc || !proc.stdin.writable) {
      throw new Error('Native engine stdin is unavailable');
    }

    const id = this.nextId++;
    const payload = JSON.stringify({ id, cmd, params }) + '\n';

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Engine command '${cmd}' timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.pending.set(id, {
        resolve: resolve as (val: unknown) => void,
        reject,
        timer,
      });

      proc.stdin.write(payload, 'utf8', (err) => {
        if (err) {
          this.pending.delete(id);
          clearTimeout(timer);
          reject(err);
        }
      });
    });
  }

  public async stop(): Promise<void> {
    if (!this.proc) return;
    try {
      this.proc.stdin.write(JSON.stringify({ id: 0, cmd: 'shutdown', params: {} }) + '\n');
    } catch {
      // ignore
    }
    const p = this.proc;
    this.proc = null;
    setTimeout(() => {
      try {
        if (!p.killed) p.kill();
      } catch {
        // ignore
      }
    }, 300);
  }
}
