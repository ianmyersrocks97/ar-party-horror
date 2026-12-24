import { fork, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';

export type SeenThing = { kind: string; score: number; box: [number, number, number, number] };
export type RoomEyes = { look(jpeg: Buffer): Promise<SeenThing[]>; close(): void };
export class EyesUnavailable extends Error {}
export class EyesBusy extends Error {}

const MAX_WAITING = 4, ANSWER_MS = 60_000, IDLE_MS = 180_000, RETRY_MS = 60_000;

/**
 * The object detector in /eyes, as its own process: started by the first picture, gone after three idle minutes so the graphics
 * card is free again. Pictures live in memory only.
 */
export function createRoomEyes(script: string): RoomEyes {
  let child: ChildProcess | null = null;
  let next = 1, failedAt = -Infinity;
  let idle: NodeJS.Timeout | undefined;
  const waiting = new Map<number, { resolve(things: SeenThing[]): void; reject(error: Error): void; timer: NodeJS.Timeout }>();

  function drop(why: string) {
    const gone = child;
    child = null;
    clearTimeout(idle);
    for (const one of waiting.values()) { clearTimeout(one.timer); one.reject(new EyesUnavailable(why)); }
    waiting.clear();
    gone?.kill();
  }

  function start(): ChildProcess {
    const made = fork(script, [], { serialization: 'advanced', stdio: ['ignore', 'inherit', 'inherit', 'ipc'], windowsHide: true });
    made.on('message', (m: any) => {
      const one = waiting.get(m?.id);
      if (!one) return;
      waiting.delete(m.id);
      clearTimeout(one.timer);
      if (Array.isArray(m.things)) one.resolve(m.things);
      else { console.warn('[Haunt eyes]', m.error); one.reject(new EyesUnavailable(String(m.error))); }
    });
    const lost = (why: string) => { if (child === made) { failedAt = Date.now(); drop(why); } };
    made.on('error', (e) => lost(e.message));
    made.on('exit', (code) => lost(`stopped (${code})`));
    made.unref();
    made.channel?.unref();
    return made;
  }

  return {
    look(jpeg) {
      if (!existsSync(script) || (!child && Date.now() - failedAt < RETRY_MS)) return Promise.reject(new EyesUnavailable('not set up'));
      if (waiting.size >= MAX_WAITING) return Promise.reject(new EyesBusy());
      child ??= start();
      clearTimeout(idle);
      idle = setTimeout(() => drop('idle'), IDLE_MS).unref();
      const id = next++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { failedAt = Date.now(); drop('no answer'); }, ANSWER_MS).unref();
        waiting.set(id, { resolve, reject, timer });
        child!.send({ id, jpeg }, (error) => { if (error) drop(error.message); });
      });
    },
    close() { drop('closed'); },
  };
}
