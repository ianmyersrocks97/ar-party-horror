import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

export interface MonsterMotionInput {
  id: string;
  key: string;
  position: [number, number, number];
  targetPosition: [number, number, number];
  stunned: boolean;
  alert: boolean;
  style: string;
}

export interface StreamedMonsterPose {
  id: string;
  key: string;
  style: string;
  seq: number;
  /** Compact 188-byte binary frame (hipOffsetY_mm:i16, footMask:u8, pad:u8, 23*quat_xyzw:i16), base64 encoded. */
  b64: string;
}

export interface MotionBricksPacket {
  roomId: string;
  serverTimeMs: number;
  engine: string;
  monsters: StreamedMonsterPose[];
}

export interface MotionBricksBridgeOptions {
  /** Enable auto-spawning the Python MotionBricks sidecar. Defaults to env HAUNT_MOTIONBRICKS=1. */
  enabled?: boolean;
  /** Path to MotionBricks repo (containing .venv + mmm_v6_soma_fp16.onnx). */
  motionBricksRoot?: string;
  /** Path to the Python sidecar script. */
  sidecarScript?: string;
  /** Stream rate in Hz (default 20 Hz, smooth 60 FPS slerp on phones). */
  hz?: number;
  /** The echoed request tag is host-only and never part of the phone packet. */
  onPacket: (packet: MotionBricksPacket, tag?: string) => void;
  /** Optional status logger. */
  log?: (msg: string) => void;
}

export interface MotionBricksStatus {
  enabled: boolean;
  running: boolean;
  ready: boolean;
  engine: string;
  lastError: string | null;
  framesEmitted: number;
  avgGenMs: number;
}

const DEFAULT_MB_ROOT = process.env.HAUNT_MOTIONBRICKS_ROOT || 'D:\\External Tools\\motionbricks';

function resolvePython(mbRoot: string): string | null {
  const winVenv = path.join(mbRoot, '.venv', 'Scripts', 'python.exe');
  if (fs.existsSync(winVenv)) return winVenv;
  const nixVenv = path.join(mbRoot, '.venv', 'bin', 'python');
  if (fs.existsSync(nixVenv)) return nixVenv;
  return null;
}

/**
 * Optional real-time NVIDIA MotionBricks sidecar bridge (Option A).
 * Runs MotionBricks SOMA on the LAN host GPU once and broadcasts tiny 188-byte/monster
 * bone delta packets over Socket.IO. If the host lacks an NVIDIA GPU or sidecar is disabled,
 * it stays dormant and phones seamlessly use the offline MotionBricks-baked horror bank (Option B).
 */
export class MotionBricksBridge {
  private readonly enabled: boolean;
  private readonly mbRoot: string;
  private readonly sidecarScript: string;
  private readonly intervalMs: number;
  private readonly onPacket: MotionBricksBridgeOptions['onPacket'];
  private readonly log: (msg: string) => void;

  private proc: ChildProcess | null = null;
  private ready = false;
  private engine = 'offline-fallback';
  private lastError: string | null = null;
  private framesEmitted = 0;
  private avgGenMs = 0;
  private lastSendAt = 0;
  private inFlight = false;
  private inFlightSince = 0;
  private currentRoomId = '';
  private closed = false;

  constructor(options: MotionBricksBridgeOptions) {
    this.enabled = options.enabled ?? (process.env.HAUNT_MOTIONBRICKS === '1');
    this.mbRoot = options.motionBricksRoot ?? DEFAULT_MB_ROOT;
    this.sidecarScript =
      options.sidecarScript ??
      path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../motionbricks/motionbricks_sidecar.py');
    this.intervalMs = Math.max(33, Math.round(1000 / Math.max(5, Math.min(30, options.hz ?? 20))));
    this.onPacket = options.onPacket;
    this.log = options.log ?? ((m) => console.log(`[MotionBricks] ${m}`));

    if (this.enabled) {
      this.start();
    }
  }

  public isReady(): boolean {
    return this.ready && this.proc !== null && !this.proc.killed;
  }

  public getStatus(): MotionBricksStatus {
    return {
      enabled: this.enabled,
      running: this.proc !== null && !this.proc.killed,
      ready: this.ready,
      engine: this.engine,
      lastError: this.lastError,
      framesEmitted: this.framesEmitted,
      avgGenMs: Math.round(this.avgGenMs * 100) / 100,
    };
  }

  private start(): void {
    if (this.closed || this.proc) return;
    const py = resolvePython(this.mbRoot);
    if (!py) {
      this.lastError = `MotionBricks venv not found under ${this.mbRoot}`;
      this.log(`${this.lastError}; phones will use offline MotionBricks fallback bank.`);
      return;
    }
    if (!fs.existsSync(this.sidecarScript)) {
      this.lastError = `Sidecar script missing: ${this.sidecarScript}`;
      this.log(this.lastError);
      return;
    }
    try {
      const child = spawn(py, [this.sidecarScript, '--mb-root', this.mbRoot, '--hz', String(Math.round(1000 / this.intervalMs))], {
        cwd: this.mbRoot,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env, PYTHONUNBUFFERED: '1' },
      });
      this.proc = child;
      // N3: Handle async stdin EPIPE errors so a sidecar crash NEVER brings down the game host!
      child.stdin?.on('error', (err) => {
        this.ready = false;
        this.inFlight = false;
        this.engine = 'offline-fallback';
        this.lastError = `stdin error: ${err.message}`;
        this.log(`${this.lastError}; phones falling back to offline MotionBricks bank.`);
      });
      const rl = readline.createInterface({ input: child.stdout });
      rl.on('line', (line) => this.handleLine(line));
      child.stderr.on('data', (buf) => {
        const text = String(buf).trim();
        if (text) this.log(`stderr: ${text.slice(0, 240)}`);
      });
      child.on('exit', (code, sig) => {
        this.proc = null;
        this.ready = false;
        this.inFlight = false;
        this.engine = 'offline-fallback';
        if (!this.closed) {
          this.lastError ??= `sidecar exited (code=${code ?? 'null'}, sig=${sig ?? 'none'})`;
          this.log(`${this.lastError}; phones falling back to offline MotionBricks bank.`);
        }
      });
      child.on('error', (err) => {
        this.proc = null;
        this.ready = false;
        this.inFlight = false;
        this.lastError = err.message;
        this.log(`spawn error: ${err.message}`);
      });
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      this.log(`failed to start sidecar: ${this.lastError}`);
    }
  }

  private handleLine(line: string): void {
    if (!line || line[0] !== '{') return;
    let msg: any;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    if (msg.type === 'ready') {
      this.ready = true;
      this.engine = typeof msg.engine === 'string' ? msg.engine : 'motionbricks-soma';
      this.lastError = null;
      this.log(`ready (engine=${this.engine})`);
      return;
    }
    if (msg.type === 'error') {
      this.ready = false;
      this.inFlight = false;
      this.engine = 'offline-fallback';
      this.lastError = typeof msg.message === 'string' ? msg.message : 'unknown sidecar error';
      this.log(`error: ${this.lastError}`);
      return;
    }
    if (msg.type === 'poses') {
      // A timed-out request can finish after a replacement has been sent.
      if (msg.serverTimeMs === this.inFlightSince) this.inFlight = false;
      if (!Array.isArray(msg.monsters) || msg.monsters.length === 0) return;
      if (typeof msg.genMs === 'number') {
        this.avgGenMs = this.framesEmitted === 0 ? msg.genMs : this.avgGenMs * 0.9 + msg.genMs * 0.1;
      }
      this.framesEmitted++;
      this.onPacket({
        roomId: this.currentRoomId,
        serverTimeMs: typeof msg.serverTimeMs === 'number' ? msg.serverTimeMs : Date.now(),
        engine: this.engine,
        monsters: msg.monsters,
      }, typeof msg.tag === 'string' ? msg.tag : undefined);
    }
  }

  /** Push active monster targets to the sidecar. Safe to call every host tick; single in-flight backpressure prevents queue blowup (N4). */
  public step(roomId: string, nowMs: number, paused: boolean, monsters: MonsterMotionInput[], tag?: string): void {
    this.currentRoomId = roomId;
    if (!this.ready || !this.proc || !this.proc.stdin || this.proc.stdin.destroyed || !this.proc.stdin.writable) return;
    if (paused || monsters.length === 0) return;
    if (this.inFlight && nowMs - this.inFlightSince < 2000) return;
    if (nowMs - this.lastSendAt < this.intervalMs) return;
    this.lastSendAt = nowMs;
    this.inFlight = true;
    this.inFlightSince = nowMs;
    const cap = this.engine.endsWith(':cpu') ? 2 : 6; // N4: keep CPU inference well under phone 450ms timeout
    try {
      const payload = JSON.stringify({
        type: 'step',
        nowMs,
        tag,
        monsters: monsters.slice(0, cap),
      });
      this.proc.stdin.write(payload + '\n');
    } catch {
      this.inFlight = false;
    }
  }

  public close(): void {
    this.closed = true;
    this.ready = false;
    if (this.proc) {
      try {
        this.proc.stdin?.end();
        this.proc.kill();
      } catch {
        // ignore
      }
      this.proc = null;
    }
  }
}
