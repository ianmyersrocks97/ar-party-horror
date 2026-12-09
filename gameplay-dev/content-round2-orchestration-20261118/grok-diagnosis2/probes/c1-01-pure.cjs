'use strict';
const path = require('node:path');
const fs = require('node:fs');
const root = path.resolve(__dirname, '../../../minotaur-scene/sandbox/content');
const { ContentRuntime } = require(path.join(root, 'runtime.cjs'));
const { layouts } = require(path.join(root, '../contract.cjs'));
const S = require(path.join(root, 'storage.cjs'));

function rig() {
  const r = new ContentRuntime({ room: layouts[0], layout: S.fixture(layouts[0]), now: () => 0 });
  r.join('a');
  r.join('b');
  r.start('a', 'H6-02.light-ritual');
  return r;
}
function cmd(type, id, payload, generation, actor = 'a') {
  return { commandId: id, actor, generation, type, payload };
}
function attempt(fn) {
  try {
    const value = fn();
    return { ok: true, lifecycle: value.lifecycle, holds: Object.keys(value.objective.holds) };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

const cap = rig();
const generation = cap.state.generation;
cap.state.players.a.nodeRole = 'mouth';
const begin = attempt(() => cap.command(cmd('begin', 'cached-begin', { holdId: 'hold-1', role: 'vent', seq: 1 }, generation)));
for (let n = 0; n < 4095; n++) {
  cap.command(cmd('contact', 'legitimate-contact-' + n, { kind: 'boss-contact' }, generation));
}
const results = {
  beginCached: begin.ok,
  seen: cap.seen.size,
  lifecycleBefore: cap.state.lifecycle,
  holdBefore: cap.state.objective.holds.a?.holdId || null,
  watermarkBefore: cap.inputWatermarks.a,
  gameplayRejected: attempt(() => cap.command(cmd('contact', 'one-past-cap', { kind: 'boss-contact' }, generation))),
  stopRejected: attempt(() => cap.command(cmd('stop', 'emergency-stop', {}, generation))),
  releaseRejected: attempt(() => cap.command(cmd('release', 'emergency-release', { holdId: 'hold-1', seq: 1 }, generation))),
  seenAfterRejections: cap.seen.size,
  lifecycleAfter: cap.state.lifecycle,
  holdAfterReleaseAttempt: cap.state.objective.holds.a?.holdId || null,
  watermarkAfterReleaseAttempt: cap.inputWatermarks.a,
  staleStop: attempt(() => cap.command(cmd('stop', 'stale-stop', {}, generation - 1))),
  foreignStop: attempt(() => cap.command(cmd('stop', 'foreign-stop', {}, generation, 'missing'))),
  disconnectedStop: (() => {
    const other = rig();
    other.disconnect('a');
    for (let n = 0; n < 4096; n++) other.command(cmd('contact', 'fill-' + n, { kind: 'boss-contact' }, other.state.generation, 'b'));
    return attempt(() => other.command(cmd('stop', 'dead-actor-stop', {}, other.state.generation, 'a')));
  })(),
  duplicateExact: attempt(() => cap.command(cmd('contact', 'legitimate-contact-0', { kind: 'boss-contact' }, generation))),
  duplicateMismatch: attempt(() => cap.command(cmd('contact', 'legitimate-contact-0', { kind: 'other-damage' }, generation))),
  invalidStopShape: attempt(() => cap.command({ commandId: 'bad-stop', actor: 'a', generation, type: 'stop', payload: { extra: 'no' } })),
  directReleaseBypassingDispatcher: (() => {
    const raw = rig();
    raw.state.players.a.nodeRole = 'mouth';
    raw.command(cmd('begin', 'raw-begin', { holdId: 'hold-raw', role: 'vent', seq: 1 }, raw.state.generation));
    for (let n = 0; n < 4095; n++) raw.command(cmd('contact', 'raw-contact-' + n, { kind: 'boss-contact' }, raw.state.generation));
    const before = raw.state.objective.holds.a?.holdId || null;
    raw.release('a', { holdId: 'hold-raw', seq: 1 });
    return { seen: raw.seen.size, holdBefore: before, holdAfter: raw.state.objective.holds.a?.holdId || null, watermark: raw.inputWatermarks.a, lifecycle: raw.state.lifecycle };
  })(),
  directStopBypassingDispatcher: (() => {
    const raw = rig();
    for (let n = 0; n < 4096; n++) raw.command(cmd('contact', 'stop-fill-' + n, { kind: 'boss-contact' }, raw.state.generation));
    const stopped = raw.stop('a');
    return { seen: raw.seen.size, lifecycle: stopped.lifecycle, holds: Object.keys(stopped.objective.holds), effects: stopped.effects };
  })(),
  directCancel: (() => {
    const held = cap.state.objective.holds.a?.holdId || null;
    cap.disconnect('a');
    return { holdBefore: held, holdAfter: cap.state.objective.holds.a?.holdId || null, connected: cap.state.players.a.connected, lifecycle: cap.state.lifecycle, seen: cap.seen.size };
  })()
};
const out = path.join(__dirname, 'c1-01-results.json');
fs.writeFileSync(out, JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
