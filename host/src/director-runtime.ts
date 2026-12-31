import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

let warming = false;
export function plannerWarming() { return warming; }

// A private local-only Ollama process for the Case File launcher. A user-specified
// existing server has no executable configured and is never managed here.
export function startDirectorRuntime() {
  const { HAUNT_DIRECTOR_OLLAMA: exe, HAUNT_DIRECTOR_MODELS: models,
    HAUNT_DIRECTOR_MODEL: model, HAUNT_DIRECTOR_PORT: port } = process.env;
  if (process.env.HAUNT_DIRECTOR !== '1' || !exe || !model) return;
  delete process.env.HAUNT_DIRECTOR_MODEL;
  if (!models || !existsSync(exe) || !existsSync(models) || !/^[a-z0-9_.-]+(:[a-z0-9_.-]+)?$/i.test(model) ||
      /cloud/i.test(model) ||
      !port || !/^[1-9]\d{3,4}$/.test(port) || Number(port) > 65535) return;
  const numGpu = process.env.HAUNT_DIRECTOR_GPU === '1' ? -1 : 0;
  const host = '127.0.0.1:' + port;
  warming = true;
  const controller = new AbortController();
  const child = spawn(exe, ['serve'], {
    stdio: 'ignore', windowsHide: true, env: {
      ...process.env, OLLAMA_HOST: host, OLLAMA_MODELS: models, OLLAMA_NO_CLOUD: '1',
      OLLAMA_CONTEXT_LENGTH: '2048', OLLAMA_NUM_PARALLEL: '1', OLLAMA_KEEP_ALIVE: '20m',
    },
  });
  let closed = false;
  function retire() {
    warming = false;
    if (!closed) console.warn('[Case File] Local planner unavailable. Using authored scenes.');
    closed = true;
    controller.abort();
    delete process.env.HAUNT_DIRECTOR_MODEL;
  }
  child.once('error', retire);
  child.once('exit', retire);
  const kill = () => { if (child.exitCode === null && !child.killed) child.kill(); };
  process.once('exit', kill);
  const url = 'http://' + host + '/api/generate';
  async function warm() {
    for (let attempt = 0; attempt < 15 && !closed; attempt++) {
      await delay(400, undefined, { signal: controller.signal });
      try {
        const r = await fetch(url, {
          method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, stream: false, options: { num_gpu: numGpu, num_thread: 3, num_ctx: 2048 } }),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(45000)]),
        });
        if (!r.ok) { await r.body?.cancel(); break; }
        const body = await r.json() as { done?: boolean };
        if (body?.done && !closed) {
          warming = false;
          process.env.HAUNT_DIRECTOR_MODEL = model;
          console.log('[Case File] Local planner ready (' + model + ').');
          return;
        }
        break;
      } catch (error) {
        if (closed || !(error instanceof TypeError)) break;
      }
    }
    if (!closed) kill();
  }
  void warm().catch(() => { if (!closed) kill(); });
  return async () => {
    warming = false;
    if (closed) return;
    const loaded = process.env.HAUNT_DIRECTOR_MODEL === model;
    closed = true;
    controller.abort();
    delete process.env.HAUNT_DIRECTOR_MODEL;
    if (loaded) {
      try {
        const r = await fetch(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(2000),
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, keep_alive: 0 }) });
        await r.body?.cancel();
      } catch { /* The owned server still exits below. */ }
    }
    kill();
    process.off('exit', kill);
  };
}
