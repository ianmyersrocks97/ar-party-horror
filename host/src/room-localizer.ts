import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
import { randomUUID } from 'node:crypto';

export interface LocalizationResult {
  localized: boolean;
  superseded?: boolean;
  frameId?: string;
  worldFromCamera?: number[];
  inliers?: number;
  reason?: string;
  medianReprojectionPixels?: number;
}

export interface RoomLocalizerOptions {
  timeoutMs?: number;
  maxQueueSize?: number;
  executor?: (sample: Record<string, unknown>) => Promise<LocalizationResult>;
}

interface QueuedRequest {
  playerId: string;
  sample: Record<string, unknown>;
  resolve: (value: LocalizationResult) => void;
  reject: (error: Error) => void;
}

export class RoomLocalizerProcess {
  private child: ChildProcessWithoutNullStreams | null = null;
  private inFlight: {
    id: string;
    resolve: (value: LocalizationResult) => void;
    reject: (error: Error) => void;
    timer: NodeJS.Timeout;
  } | null = null;
  private queue: QueuedRequest[] = [];
  private closed = false;
  private readonly timeoutMs: number;
  private readonly maxQueueSize: number;
  private readonly executor: ((sample: Record<string, unknown>) => Promise<LocalizationResult>) | null;

  constructor(
    private python: string,
    private script: string,
    private index: string,
    options: RoomLocalizerOptions = {},
  ) {
    this.timeoutMs = options.timeoutMs ?? 15000;
    this.maxQueueSize = options.maxQueueSize ?? 16;
    this.executor = options.executor ?? null;
  }

  async locate(sample: Record<string, unknown>, explicitPlayerId?: string): Promise<LocalizationResult> {
    if (this.closed) {
      throw new Error('Room localization stopped.');
    }
    const playerId =
      explicitPlayerId ??
      (typeof sample.playerId === 'string' && sample.playerId
        ? sample.playerId
        : typeof sample.trackerId === 'string' && sample.trackerId
          ? sample.trackerId
          : 'default');

    return new Promise<LocalizationResult>((resolve, reject) => {
      // If this player already has a queued frame waiting, supersede it in place (preserve FIFO fairness).
      const existing = this.queue.find((item) => item.playerId === playerId);
      if (existing) {
        existing.resolve({
          localized: false,
          superseded: true,
          reason: 'Superseded by a newer camera frame.',
        });
        existing.sample = sample;
        existing.resolve = resolve;
        existing.reject = reject;
        return;
      }

      if (this.inFlight && this.queue.length >= this.maxQueueSize) {
        reject(new Error('Localization queue is full.'));
        return;
      }

      this.queue.push({ playerId, sample, resolve, reject });
      this.pump();
    });
  }

  getQueueDepth(): number {
    return this.queue.length + (this.inFlight ? 1 : 0);
  }

  private ensureChild(): ChildProcessWithoutNullStreams {
    if (this.child) return this.child;
    const child = spawn(this.python, [this.script, 'serve', '--index', this.index], {
      windowsHide: true,
      stdio: 'pipe',
    });
    this.child = child;
    const failAll = () => {
      if (this.child !== child) return;
      this.child = null;
      this.rejectAllPending(new Error('Room localization is unavailable.'));
    };
    child.on('error', failAll);
    child.on('exit', failAll);
    child.stderr.resume();
    const lines = createInterface({ input: child.stdout });
    lines.on('line', (line) => {
      try {
        const result = JSON.parse(line) as LocalizationResult & { requestId?: string };
        if (this.inFlight && result.requestId === this.inFlight.id) {
          const current = this.inFlight;
          this.inFlight = null;
          clearTimeout(current.timer);
          current.resolve(result);
          this.pump();
        }
      } catch {
        // Ignore diagnostics, never treat them as poses.
      }
    });
    return child;
  }

  private rejectAllPending(error: Error): void {
    if (this.inFlight) {
      const current = this.inFlight;
      this.inFlight = null;
      clearTimeout(current.timer);
      current.reject(error);
    }
    while (this.queue.length > 0) {
      const item = this.queue.shift()!;
      item.reject(error);
    }
  }

  private resetChild(): void {
    const child = this.child;
    this.child = null;
    if (child) child.kill();
  }

  private pump(): void {
    if (this.inFlight || this.queue.length === 0 || this.closed) return;
    const next = this.queue.shift()!;
    const id = randomUUID();

    const timer = setTimeout(() => {
      if (this.inFlight?.id !== id) return;
      const timedOut = this.inFlight;
      this.inFlight = null;
      timedOut.reject(new Error('Room localization timed out.'));
      this.resetChild();
      this.pump();
    }, this.timeoutMs);
    timer.unref();

    this.inFlight = { id, resolve: next.resolve, reject: next.reject, timer };

    if (this.executor) {
      this.executor(next.sample).then(
        (result) => {
          if (this.inFlight?.id !== id) return;
          const current = this.inFlight;
          this.inFlight = null;
          clearTimeout(current.timer);
          current.resolve(result);
          this.pump();
        },
        (error) => {
          if (this.inFlight?.id !== id) return;
          const current = this.inFlight;
          this.inFlight = null;
          clearTimeout(current.timer);
          current.reject(error instanceof Error ? error : new Error(String(error)));
          this.pump();
        },
      );
      return;
    }

    const child = this.ensureChild();
    child.stdin.write(JSON.stringify({ ...next.sample, requestId: id }) + '\n', (error) => {
      if (!error) return;
      if (this.inFlight?.id !== id) return;
      const failed = this.inFlight;
      this.inFlight = null;
      clearTimeout(failed.timer);
      failed.reject(new Error('Room localization write failed.'));
      this.resetChild();
      this.pump();
    });
  }

  close(): void {
    this.closed = true;
    const child = this.child;
    this.child = null;
    if (child) child.kill();
    this.rejectAllPending(new Error('Room localization stopped.'));
  }
}
