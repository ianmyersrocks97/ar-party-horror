const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(process.env.STARTUP_RACE_APP || join(__dirname, 'app.mjs'), 'utf8')
  .replace(/^import .*;\r?\n/gm, '');

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function fixture({ search = '', saved = {} } = {}) {
  const elements = new Map(), calls = [], publications = [], activations = [], events = {};
  const get = id => {
    if (!elements.has(id)) elements.set(id, {
      value: '', options: [], dataset: {}, disabled: true,
      set textContent(value) {
        this.text = value;
        if (id === 'state' && value) publications.push({ state: JSON.parse(value), url: location.search });
      },
      get textContent() { return this.text || ''; },
      replaceChildren(...children) { this.options = children; this.value = children[0]?.value || ''; },
      add(option) { this.options.push(option); this.value ||= option.value; },
      append() {}
    });
    return elements.get(id);
  };
  const location = { search };
  const room = { roomId: 'room-a', visualGeometry: [] };
  const layout = { instances: [] };
  const catalog = { scenarios: [], professions: [{ id: 'profession-1' }], itemTypes: [] };
  const player = { id: 'player', connected: true, classId: 'profession-1', health: 100, inventory: [] };
  const state = (id, lifecycle = 'READY', players = {}, revision = 1) => ({
    id, lifecycle, revision, players, items: {}, events: [], effects: {}, objective: { holds: {} }
  });
  const timers = new Map(), storage = new Map(Object.entries(saved));
  const pending = new Map();
  let created = 0, disposed = 0;
  const block = (path, method = 'GET') => {
    const gate = deferred();
    pending.set(method + ' ' + path, gate);
    return gate;
  };
  const api = '/sandbox/content/api/';
  const fetch = async (url, options = {}) => {
    const path = url.slice(api.length), method = options.method || 'GET';
    calls.push({ path, method, options, search: location.search });
    const key = method + ' ' + path;
    let data;
    if (pending.has(key)) {
      const gate = pending.get(key);
      pending.delete(key);
      data = await gate.promise;
    } else {
      const [, id, action] = path.split('/');
      if (path === 'catalog') data = catalog;
      else if (path === 'roster') data = {};
      else if (path.startsWith('room?')) data = { room };
      else if (path.startsWith('layout?')) data = { layout };
      else if (path === 'run' && method === 'POST') data = { id: 'run-' + ++created };
      else if (action === 'state') data = { room, layout, state: state(id) };
      else if (action === 'join') data = { actor: 'player', token: 'new-token', epoch: 1, state: state(id, 'READY', { player }) };
      else if (action === 'command') data = state(id, 'STOPPED', { player }, 3);
      else if (action === 'disconnect') data = {};
      else assert.fail('Unexpected request ' + key);
    }
    return { ok: true, json: async () => data };
  };
  class Group {
    children = [];
    position = { set() {} };
    add(child) { this.children.push(child); }
  }
  class Renderer {
    domElement = { remove() {} };
    setPixelRatio() {}
    render() {}
    dispose() {}
  }
  const window = { addEventListener: (event, handler) => { events[event] = handler; } };
  const context = vm.createContext({
    document: { getElementById: get, createElement: () => ({}), querySelectorAll: () => [...elements.values()], addEventListener() {} },
    window, location, history: { replaceState: (_, __, url) => { location.search = url; } },
    sessionStorage: {
      getItem: key => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key)
    },
    fetch, URLSearchParams, AbortController, crypto: { randomUUID: () => 'nonce' },
    devicePixelRatio: 1, console: { error() {} },
    Option: class { constructor(text, value) { Object.assign(this, { text, value }); } },
    ResizeObserver: class { observe() {} disconnect() {} },
    setInterval: (callback, delay) => { timers.set(delay, callback); return delay; },
    clearInterval: delay => timers.delete(delay),
    THREE: {
      Group, Scene: Group, HemisphereLight: Group, DirectionalLight: Group, Color: class {},
      WebGLRenderer: Renderer, PerspectiveCamera: class extends Group { lookAt() {} }
    },
    createCampaignControls: () => ({ refresh() {} }),
    createWorldControls: () => ({ refresh() {} }),
    pastoralCareView: () => ({ allowedRoles: [], options: [] }),
    resolvePlacement: () => ({ ok: false }),
    createDressing: () => ({
      getEditVersion: () => 0,
      loadRoom: async () => () => Promise.resolve(),
      getDraft: () => null,
      setActive: active => {
        const gate = deferred();
        activations.push({ active, ...gate });
        return gate.promise;
      },
      dispose: () => { disposed++; }
    })
  });
  vm.runInContext(source, context, { filename: 'app.mjs' });
  return {
    get, location, calls, publications, activations, events, state, player, storage, block,
    poll: () => timers.get(500)?.(),
    disposed: () => disposed,
    requests: action => calls.filter(call => call.path.endsWith('/' + action))
  };
}

const flush = () => new Promise(resolve => setImmediate(resolve));

test('startup publishes READY only after model load and URL commit', async () => {
  const f = fixture();
  await flush();
  assert.equal(f.activations.length, 1);
  await f.poll();
  assert.deepEqual(f.publications, []);
  assert.equal(f.get('join').disabled, true);
  await f.get('join').onclick();
  assert.equal(f.requests('join').length, 0);

  f.activations[0].resolve();
  await flush();
  assert.equal(f.publications.at(-1).url, '?run=run-1');
  assert.equal(f.publications.at(-1).state.lifecycle, 'READY');
  assert.equal(f.get('join').disabled, false);
  await f.get('join').onclick();
  assert.equal(f.requests('join')[0].path, 'run/run-1/join');
  assert.equal(f.requests('join')[0].search, '?run=run-1');

  const running = f.block('run/run-1/state');
  const poll = f.poll();
  running.resolve({ state: f.state('run-1', 'RUNNING', { player: f.player }, 2) });
  await poll;
  assert.equal(f.get('stop').disabled, false);
  await f.get('stop').onclick();
  assert.equal(f.publications.at(-1).state.lifecycle, 'STOPPED');
});

test('reload holds READY until the saved participant has resumed', async () => {
  const f = fixture({ search: '?run=old', saved: { 'content:old': '{"token":"saved"}' } });
  const resume = f.block('run/old/resume', 'POST');
  await flush();
  f.activations[0].resolve();
  await flush();
  assert.equal(f.requests('resume').length, 1);
  await f.poll();
  await f.get('join').onclick();
  assert.deepEqual(f.publications, []);
  assert.equal(f.requests('join').length, 0);
  resume.resolve({ actor: 'player', epoch: 6, state: f.state('old', 'READY', { player: f.player }) });
  await flush();

  assert.equal(f.publications.at(-1).state.players.length, 1);
  assert.equal(f.get('join').disabled, true);
  await f.poll();
  assert.equal(f.requests('state').at(-1).options.headers.authorization, 'Bearer saved');
  assert.equal(f.requests('state').at(-1).options.headers['x-connection-epoch'], '6');
});

test('replay blocks joins and ignores a late poll from the previous run', async () => {
  const f = fixture();
  await flush();
  f.activations[0].resolve();
  await flush();
  const stale = f.block('run/run-1/state');
  const oldPoll = f.poll();
  const replacement = f.get('replay').onclick();
  await flush();
  assert.equal(f.location.search, '?run=run-1');
  assert.equal(f.get('join').disabled, true);
  await f.get('join').onclick();
  assert.equal(f.requests('join').length, 0);

  f.activations[1].resolve();
  await replacement;
  stale.resolve({ state: f.state('run-1', 'RUNNING', {}, 99) });
  await oldPoll;
  assert.equal(f.publications.at(-1).url, '?run=run-2');
  assert.equal(f.publications.at(-1).state.run, 'run-2');
  await f.get('join').onclick();
  assert.equal(f.requests('join')[0].path, 'run/run-2/join');
});

test('failed replacement restores the committed run and can be retried', async () => {
  const f = fixture();
  await flush();
  f.activations[0].resolve();
  await flush();
  const failed = f.get('replay').onclick();
  await flush();
  f.activations[1].reject(Error('model failed'));
  await flush();
  assert.equal(f.activations[2].active, f.activations[0].active);
  f.activations[2].resolve();
  await failed;
  assert.equal(f.location.search, '?run=run-1');
  assert.equal(f.publications.at(-1).state.run, 'run-1');
  assert.equal(f.get('join').disabled, false);
  assert.match(f.get('status').textContent, /model failed/);
  const retry = f.get('replay').onclick();
  await flush();
  f.activations[3].resolve();
  await retry;
  assert.equal(f.location.search, '?run=run-3');
});

test('pagehide during resume prevents publication and disconnects a late credential', async () => {
  const f = fixture({ search: '?run=old', saved: { 'content:old': '{"token":"saved"}' } });
  const resume = f.block('run/old/resume', 'POST');
  await flush();
  f.activations[0].resolve();
  await flush();
  assert.equal(f.requests('resume').length, 1);
  f.events.pagehide();
  resume.resolve({ actor: 'player', epoch: 6, state: f.state('old', 'READY', { player: f.player }) });
  await flush();
  assert.deepEqual(f.publications, []);
  assert.equal(f.disposed(), 1);
  assert.equal(f.requests('disconnect').length, 1);
  assert.equal(f.requests('disconnect')[0].options.body, '{"epoch":6}');
  assert.equal(f.storage.get('content:old'), '{"token":"saved"}');
});

test('failed initial state load can be retried from Join', async () => {
  const f = fixture();
  const state = f.block('run/run-1/state');
  state.reject(Error('state unavailable'));
  await flush();
  assert.equal(f.location.search, '');
  assert.equal(f.get('join').disabled, false);
  assert.deepEqual(f.publications, []);
  const retry = f.get('join').onclick();
  await flush();
  f.activations[0].resolve();
  await retry;
  assert.equal(f.location.search, '?run=run-2');
  assert.equal(f.requests('join')[0].path, 'run/run-2/join');
});

test('replay supersedes a delayed join without releasing a new run’s pending join', async () => {
  const f = fixture();
  await flush();
  f.activations[0].resolve();
  await flush();
  const joinResponse = f.block('run/run-1/join', 'POST');
  const joining = f.get('join').onclick();
  assert.equal(f.get('replay').disabled, false);
  const replay = f.get('replay').onclick();
  await flush();
  assert.equal(f.activations.length, 2);
  f.activations[1].resolve();
  await replay;
  assert.equal(f.location.search, '?run=run-2');
  const secondResponse = f.block('run/run-2/join', 'POST');
  const secondJoin = f.get('join').onclick();
  joinResponse.resolve({ actor: 'player', token: 'joined', epoch: 2, state: f.state('run-1', 'READY', { player: f.player }) });
  await joining;
  assert.equal(f.get('join').disabled, true);
  await f.get('join').onclick();
  assert.equal(f.requests('join').length, 2);
  assert.equal(f.storage.has('content:run-1'), false);
  const disconnects = f.requests('disconnect');
  assert.equal(disconnects.length, 1);
  assert.equal(disconnects[0].path, 'run/run-1/disconnect');
  assert.equal(disconnects[0].options.headers.authorization, 'Bearer joined');
  assert.equal(disconnects[0].options.body, '{"epoch":2}');
  secondResponse.resolve({ actor: 'player', token: 'current', epoch: 1, state: f.state('run-2', 'READY', { player: f.player }) });
  await secondJoin;
  assert.equal(f.storage.get('content:run-2'), '{"token":"current"}');
  assert.equal(f.publications.at(-1).state.run, 'run-2');
  assert.equal(f.publications.at(-1).state.players.length, 1);
});
