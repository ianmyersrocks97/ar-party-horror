'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const J = require('./crimson-jack-haunt.js');

const EQUIV_N = Math.max(50, Number(process.env.CRIMSON_JACK_EQUIV_N) || 50);
const PACE_N = Math.max(40, Number(process.env.CRIMSON_JACK_PACE_N) || 40);
const PACE_SIZES = process.env.CRIMSON_JACK_PACE_FULL ? [1, 2, 3, 4, 5, 6, 7, 8] : [1, 2, 3, 8];
const ROOM = 'minotaur-room-a';
const FAR = 1e9;
const lcg = (seed) => { let x = (seed * 2654435761) >>> 0; return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 0x100000000; }; };

// ----------------------------------------------------------------------------------------------- harness
function make(n = 2, opts = {}) {
  const ids = Array.from({ length: n }, (_, i) => `p${i + 1}`);
  const engineOpts = { roomId: ROOM, seed: opts.seed ?? 42, matchNonce: opts.matchNonce ?? 11, startAt: 1000 };
  const h = J.createCrimsonJackHaunt(engineOpts);
  for (const id of ids) h.addPlayer({ id, name: id.toUpperCase() });
  let now = 1000;
  let seq = 0;
  const script = [];
  const g = { h, ids, engineOpts, script };
  // Every mutation goes through op() so a run can be replayed with different clock slicing.
  g.op = (name, ...args) => { script.push({ at: now, name, args: JSON.parse(JSON.stringify(args)) }); return h[name](...args, now); };
  g.now = () => now;
  g.vt = () => h.getNow();
  g.advance = (ms) => { now += ms; h.advanceTo(now); };
  g.cmd = (pid, type, fields = {}) => {
    const cmd = { type, commandId: `c${++seq}`, stopGeneration: h.getStopGeneration() };
    if (type === 'beginRite' || type === 'finishRite') cmd.attemptId = h.getSnapshot(pid).haunt.rite.attemptId;
    return g.op('dispatch', pid, Object.assign(cmd, fields));
  };
  g.ok = (pid, type, fields) => { const r = g.cmd(pid, type, fields); assert.equal(r.ok, true, `${pid} ${type}: ${JSON.stringify(r)}`); return r; };
  g.code = (pid, type, fields) => { const r = g.cmd(pid, type, fields); return r.ok ? 'OK' : r.error.code; };
  g.snap = (pid) => h.getSnapshot(pid);
  g.hz = () => h.getSnapshot(null).haunt;
  g.jack = () => h.getSnapshot(null).jack;
  g.heir = () => g.hz().heirId;
  g.others = () => ids.filter((x) => x !== g.heir());
  g.answer = () => h.getDirectorSnapshot().director.answer;
  g.node = (pid) => g.snap(pid).you.nodeId;
  g.path = (from, to) => {
    const gr = h.getGraph();
    const prev = new Map([[from, null]]);
    const q = [from];
    while (q.length) {
      const c = q.shift();
      for (const x of gr.get(c).connections) if (!gr.get(x).forbidden && !prev.has(x)) { prev.set(x, c); q.push(x); }
    }
    const out = [];
    for (let k = to; k !== from; k = prev.get(k)) out.unshift(k);
    return out;
  };
  g.walk = (pid, to) => { for (const s of g.path(g.node(pid), to)) g.ok(pid, 'move', { toNodeId: s }); };
  g.run = (ms, holders = []) => {
    for (let left = ms; left > 0;) {
      const step = Math.min(500, left);
      g.advance(step);
      left -= step;
      for (const [pid, ch] of holders) g.cmd(pid, 'holdAck', { channelId: ch });
    }
  };
  g.mutate = (fn) => { const cp = h.checkpoint(); fn(cp); h.restore(cp); };
  // No husks and no Jack swings, so a scenario runs alone.
  g.quiet = () => g.mutate((cp) => { cp.husks = []; cp.attacks = []; cp.nextRefillAt = cp.vt + FAR; cp.jack.swingReadyAt = cp.vt + FAR; }) || g;
  g.clearHusks = () => { g.mutate((cp) => { cp.husks = []; cp.attacks = []; }); g.advance(1); };
  g.begin = () => { g.ok('p1', 'begin'); g.ok('p1', 'start'); return g; };
  g.toR3 = () => {
    g.begin();
    g.clearHusks();
    g.ok('p1', 'skipBreather');
    g.clearHusks();
    g.clearHusks();
    g.ok('p1', 'skipBreather');
    assert.equal(h.phase(), 'R3');
    return g;
  };
  return g;
}

// Stand a scenario up: all clues out, Jack risen next to the grave, heir there with the gift, door held / barred.
function ready(g, { answer = g.answer(), quiet = true } = {}) {
  if (quiet) g.quiet();
  const heir = g.heir();
  const solo = g.ids.length === 1;
  g.walk(heir, 'hall');
  if (!g.snap(heir).you.inventory.includes(`gift-${answer.gift}`)) {
    for (const item of g.snap(heir).you.inventory) g.ok(heir, 'dropItem', { itemId: item });
    g.ok(heir, 'pickupItem', { itemId: `gift-${answer.gift}` });
  }
  const door = solo ? heir : g.others()[0];
  g.walk(door, 'hall-fork');
  if (g.snap(door).you.doorReadyInMs) g.run(g.snap(door).you.doorReadyInMs);
  const d = g.ok(door, 'beginDoor');
  if (solo) { g.run(3000, [[door, d.channelId]]); g.ok(door, 'finishDoor', { channelId: d.channelId }); }
  g.walk(heir, answer.spot);
  return { heir, door, doorCh: solo ? null : d.channelId };
}

function knockDown(g, heir, holders = []) {
  g.mutate((cp) => {
    cp.jack.risen = true;
    cp.jack.nodeId = cp.players.find((p) => p.id === heir).nodeId;
    cp.jack.bracedUntil = null;
    cp.jack.nextHopAt = cp.vt + 5000;
  });
  for (let i = 0; i < 6 && !g.jack().down; i += 1) { g.ok(heir, 'strike', { targetId: 'jack' }); if (!g.jack().down) g.run(1000, holders); }
  assert.equal(g.jack().down, true);
}

// Full rite from a ready() position. `facing` lets a caller force a wrong rest.
const doorOf = (s) => (s.doorCh ? [[s.door, s.doorCh]] : []);
function rite(g, s, facing = g.answer().facing) {
  knockDown(g, s.heir, doorOf(s));
  const r = g.ok(s.heir, 'beginRite', { facing });
  const holders = [[s.heir, r.channelId]];
  if (s.doorCh) holders.push([s.door, s.doorCh]);
  g.run(6500, holders);
  return g.ok(s.heir, 'finishRite', { channelId: r.channelId });
}

// ----------------------------------------------------------------------------------------------- bots
const STYLES = {
  careful: { hop: 3000, react: 400, step: 0.9, talk: 8000, mistake: 0.02 },
  ordinary: { hop: 4000, react: 900, step: 0.5, talk: 15000, mistake: 0.15 },
  sloppy: { hop: 5000, react: 1600, step: 0.2, talk: 25000, mistake: 0.35 },
};

// Plays from whatever phase the haunt is in. Knows only what the players' own screens show.
function play(g, styleName, seed, opts = {}) {
  const st = STYLES[styleName];
  const rnd = lcg(seed * 31 + g.ids.length);
  const solo = g.ids.length === 1;
  const seat = new Map(g.ids.map((id) => [id, { freeAt: 0, moveTo: null, ackAt: 0, seen: new Set() }]));
  let attempt = null;
  let plan = null;
  let solvedAt = null;
  let r3Start = null;
  const TICK = 250;
  for (let tick = 0; tick < 12000; tick += 1) {
    const ph = g.h.phase();
    if (ph === 'COMPLETE' || ph === 'FAILED') break;
    if (ph.startsWith('BREATHER')) { g.cmd(g.h.getHost(), 'skipBreather'); continue; }
    if (opts.chaos) opts.chaos(g, rnd, tick);
    if (ph === 'R3' && r3Start === null) r3Start = g.vt();
    const views = new Map(g.ids.filter((id) => g.snap(id).you).map((id) => [id, g.snap(id)]));
    const pub = g.snap(null);
    const hz = pub.haunt;
    const jack = pub.jack;
    const heir = hz.heirId;
    if (ph === 'R3' && hz.rite.attemptId !== attempt) { attempt = hz.rite.attemptId; plan = null; solvedAt = null; }
    // Pool the clues the seats can see; once one value per category is left, talk it over, then decide.
    if (ph === 'R3' && !plan) {
      const no = new Set([...views.values()].flatMap((v) => v.you.clues.map((c) => c.id)));
      const left = Object.fromEntries(J.CATEGORIES.map((c) => [c,
        { spot: J.SPOTS, gift: J.GIFTS, facing: J.FACINGS }[c].filter((v) => !no.has(`not-${c}-${v}`))]));
      if (J.CATEGORIES.every((c) => left[c].length === 1)) {
        if (solvedAt === null) solvedAt = g.vt();
        if (g.vt() - solvedAt >= (solo ? st.talk / 3 : st.talk)) {
          plan = Object.fromEntries(J.CATEGORIES.map((c) => [c, left[c][0]]));
          if (rnd() < st.mistake) {
            const c = J.CATEGORIES[Math.floor(rnd() * 3)];
            const wrong = { spot: J.SPOTS, gift: J.GIFTS, facing: J.FACINGS }[c].filter((v) => v !== plan[c]);
            plan[c] = wrong[Math.floor(rnd() * wrong.length)];
          }
        }
      }
    }
    const able = [...views.values()].filter((v) => v.you.connected && !v.you.downed && v.you.trackingState === 'tracking');
    const doorSeat = solo ? heir : (able.find((v) => v.you.id !== heir && v.you.hold) || able.find((v) => v.you.id !== heir))?.you.id;
    const downed = [...views.values()].find((v) => v.you.downed && v.you.connected);
    const medic = downed && able.filter((v) => !v.you.hold && v.you.id !== doorSeat && v.you.id !== heir)
      .concat(able.filter((v) => !v.you.hold))[0]?.you.id;

    for (const v of able) {
      const id = v.you.id;
      const me = seat.get(id);
      const now = g.vt();
      const hold = g.snap(id).you.hold;
      // A tell aimed at me: decide once per attack whether I react in time.
      const tell = g.snap(id).haunt.attacks.find((a) => a.targetId === id && a.hitInMs <= 500 && !me.seen.has(a.id));
      if (tell) { me.seen.add(tell.id); if (rnd() < st.step) g.cmd(id, 'sidestep'); }
      if (hold) {
        if (now >= me.ackAt) { g.cmd(id, 'holdAck', { channelId: hold.id }); me.ackAt = now + 500; }
        if (hold.kind === J.RITE_KIND && hz.rite.creditMs >= J.RITE_MS) g.cmd(id, 'finishRite', { channelId: hold.id });
        if (hold.kind === J.DOOR_KIND && solo && g.vt() >= hold.startedAt + J.BAR_HOLD_MS) g.cmd(id, 'finishDoor', { channelId: hold.id });
        continue;
      }
      if (now < me.freeAt) continue;
      if (me.moveTo) { g.cmd(id, 'move', { toNodeId: me.moveTo }); me.moveTo = null; continue; }
      const go = (node) => {
        if (v.you.nodeId === node) return false;
        me.moveTo = g.path(v.you.nodeId, node)[0];
        me.freeAt = now + st.hop;
        return true;
      };
      const act = (type, fields) => { const r = g.cmd(id, type, fields); me.freeAt = now + (type === 'strike' ? Math.max(1000, st.react) : st.react); return r.ok; };
      const dist = (a, b) => (a === b ? 0 : g.path(a, b).length);
      if (downed && id === medic && g.h.phase() !== 'PREP') {
        if (dist(v.you.nodeId, downed.you.nodeId) <= 1) { if (act('revive', { targetId: downed.you.id })) me.freeAt = now + 3200; } else go(downed.you.nodeId);
        continue;
      }
      const husk = v.haunt.enemies.find((e) => v.haunt.strikeTargets.includes(e.id));
      const inReach = jack.risen && !jack.down && dist(v.you.nodeId, jack.nodeId) <= 1;
      if (ph !== 'R3') {
        if (husk) act('strike', { targetId: husk.id });
        else if (pub.haunt.enemies.length) go(pub.haunt.enemies[0].nodeId);
        continue;
      }
      const hv = views.get(heir);
      const spot = plan && plan.spot;
      const heirReady = plan && hv && hv.you.inventory.includes(`gift-${plan.gift}`) && hv.you.nodeId === spot;
      const doorUp = solo ? hz.door.barred && hz.door.barRemainingMs > 9000 : hz.door.holderIds.length > 0;
      const canKnock = heirReady && doorUp && !jack.braced && jack.risen && !jack.down && dist(spot, jack.nodeId) <= 1;

      if (id === heir) {
        if (heirReady && jack.down && (solo ? hz.door.barred && hz.door.barRemainingMs >= J.BAR_MIN_MS : doorUp) && !v.you.riteReadyInMs) {
          act('beginRite', { facing: plan.facing });
        } else if (canKnock && inReach) act('strike', { targetId: 'jack' });
        else if (husk) act('strike', { targetId: husk.id });
        else if (solo && !plan) {
          const need = hz.stones.find((s) => s.lit && !v.you.clues.some((c) => c.category === s.category));
          if (need) { if (!go(need.nodeId)) act('readStone'); }
        } else if (plan && !v.you.inventory.includes(`gift-${plan.gift}`)) {
          if (go('hall')) continue;
          if (v.you.inventory.length) act('dropItem', { itemId: v.you.inventory[0] });
          else act('pickupItem', { itemId: `gift-${plan.gift}` });
        } else if (plan && solo && (!hz.door.barred || (hz.door.barRemainingMs <= 9000 && !jack.down))) {
          if (!go('hall-fork') && !v.you.doorReadyInMs) act('beginDoor');
        } else if (plan) go(spot);
      } else if (id === doorSeat && plan) {
        if (go('hall-fork')) continue;
        if (heirReady && (jack.down || (!jack.braced && jack.risen && dist(spot, jack.nodeId) <= 1)) && !v.you.doorReadyInMs) act('beginDoor');
        else if (husk) act('strike', { targetId: husk.id });
      } else if (canKnock && inReach) act('strike', { targetId: 'jack' });
      else if (husk) act('strike', { targetId: husk.id });
      else if (plan) go(spot);
    }
    g.advance(TICK);
  }
  const hits = g.h.getLog().filter((e) => e.type === 'hit' && e.phase === 'R3');
  return {
    phase: g.h.phase(),
    outcome: g.jack().outcome,
    r3Ms: r3Start === null ? 0 : g.vt() - r3Start,
    damage: hits.reduce((a, e) => a + (e.source === 'husk' ? J.HUSK_DAMAGE : J.SWING_DAMAGE), 0),
    wrong: g.hz().rite.wrongRests,
  };
}

// ----------------------------------------------------------------------------------------------- deal and guessing
const SEATS = (n) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const VALUES = { spot: J.SPOTS, gift: J.GIFTS, facing: J.FACINGS };
const candidates = (clues) => J.CATEGORIES.map((c) => VALUES[c].filter((v) => !clues.some((x) => x.category === c && x.not === v)));
const combos = (clues) => candidates(clues).reduce((a, l) => a * l.length, 1);

test('deal: nine clues leave exactly the answer at every party size, and no clue can be skipped', () => {
  for (let n = 1; n <= 8; n += 1) {
    for (let seed = 0; seed < 200; seed += 1) {
      const { answer, order } = J.drawFor(seed, seed * 7, 1 + (seed % 3));
      const dealt = n === 1 ? order : SEATS(n).flatMap((p) => J.dealFor(order, SEATS(n), p));
      assert.equal(new Set(dealt.map((c) => c.id)).size, 9);
      assert.deepEqual(candidates(dealt).map((l) => l[0]), [answer.spot, answer.gift, answer.facing]);
      assert.equal(combos(dealt), 1);
      for (const c of dealt) assert.equal(combos(dealt.filter((x) => x !== c)), 2);
      if (n >= 2) {
        for (const p of SEATS(n)) {
          const mine = J.dealFor(order, SEATS(n), p);
          assert.ok(mine.length >= 1);
          for (const cat of J.CATEGORIES) assert.ok(mine.filter((c) => c.category === cat).length < 3);
        }
      }
    }
  }
});

test('blind guessing: no information stays near 4.6% over three rites, one lone phone near 23% with two, never better', () => {
  const trials = 20000;
  const rnd = lcg(99);
  const sim = (n) => {
    let wins = 0;
    for (let t = 0; t < trials; t += 1) {
      let won = false;
      for (let attempt = 1; attempt <= 3 && !won; attempt += 1) {
        const { answer, order } = J.drawFor(t, t * 13 + 5, attempt);
        const own = n ? J.dealFor(order, SEATS(n), 'p1') : []; // p1 gets the most clues at every size
        const guess = candidates(own).map((l) => l[Math.floor(rnd() * l.length)]);
        won = guess[0] === answer.spot && guess[1] === answer.gift && guess[2] === answer.facing;
      }
      if (won) wins += 1;
    }
    return wins / trials;
  };
  const rates = { none: sim(0) };
  for (let n = 2; n <= 8; n += 1) rates[`n${n}`] = sim(n);
  console.log('guess rates over three rites', JSON.stringify(rates));
  assert.ok(Math.abs(rates.none - (1 - (63 / 64) ** 3)) < 0.008);
  assert.ok(Math.abs(rates.n2 - (1 - (11 / 12) ** 3)) < 0.012);
  for (let n = 3; n <= 8; n += 1) assert.ok(rates[`n${n}`] < 1 - (26 / 27) ** 3 + 0.012, `n=${n}`);
});

test('the engine deals what drawFor says, over time, and each private clue stays in its owner\'s view', () => {
  for (const n of [1, 2, 3, 5, 8]) {
    const g = make(n).toR3();
    g.quiet();
    const all = () => new Map(g.ids.map((id) => [id, g.snap(id).you.clues.map((c) => c.id)]));
    if (n > 1) {
      assert.ok([...all().values()].flat().every((id) => id.startsWith('not-spot-')), 'only spot clues at t+0');
      g.run(J.CLUE_EVERY_MS);
      assert.ok([...all().values()].flat().every((id) => !id.startsWith('not-facing-')));
      g.run(J.CLUE_EVERY_MS);
    } else {
      g.walk('p1', 'spine');
      assert.equal(g.code('p1', 'readStone'), 'STONE_DARK');
      g.run(J.SOLO_CLUE_EVERY_MS * 2);
      for (const [node] of Object.entries(J.STONES)) { g.walk('p1', node); g.ok('p1', 'readStone'); }
    }
    const views = all();
    const flat = [...views.values()].flat();
    assert.equal(new Set(flat).size, 9);
    assert.equal(flat.length, n >= 3 ? 12 : 9, 'at 80 s the three spot clues have a second copy');
    // Non-vacuous: every clue is in its owner's snapshot and nowhere else a player, TV or log can see.
    const publicText = JSON.stringify([g.snap(null), g.h.getLog(), g.h.getRecentLog(99), g.h.getCampaign()]);
    for (const [owner, mine] of views) {
      for (const clue of mine) {
        assert.ok(JSON.stringify(g.snap(owner)).includes(clue));
        assert.ok(!publicText.includes(clue), `${clue} leaked to public`);
        const holders = g.ids.filter((id) => JSON.stringify(g.snap(id)).includes(clue));
        assert.ok(holders.length === 1 || (n >= 3 && holders.length === 2 && clue.startsWith('not-spot-')), `${clue}: ${holders}`);
      }
    }
    assert.ok(!publicText.includes('"answer"'));
  }
});

test('privacy: different secrets, same public history, byte-identical to everyone not entitled to them', () => {
  const sameHeir = [];
  for (let nonce = 1; sameHeir.length < 2 && nonce < 200; nonce += 1) {
    const g = make(3, { matchNonce: nonce }).toR3().quiet();
    if (!sameHeir.length || (g.heir() === sameHeir[0].heir() && JSON.stringify(g.answer()) !== JSON.stringify(sameHeir[0].answer()))) sameHeir.push(g);
  }
  const [a, b] = sameHeir;
  for (const g of [a, b]) { g.run(70000); g.cmd('p2', 'move', { toNodeId: 'corner-a' }); g.cmd('p2', 'beginDoor'); g.cmd('p1', 'readStone'); }
  const strip = (s) => { const c = JSON.parse(JSON.stringify(s)); if (c.you) delete c.you.clues; return c; };
  for (const id of [null, 'p1', 'p2', 'p3']) assert.equal(JSON.stringify(strip(a.snap(id))), JSON.stringify(strip(b.snap(id))));
  assert.equal(JSON.stringify(a.h.getLog()), JSON.stringify(b.h.getLog()));
  assert.notDeepEqual(a.answer(), b.answer());
  // Still identical across the late clue copies and the Heir role passing to another seat.
  const first = a.heir();
  for (const g of [a, b]) g.run(140000);
  assert.notEqual(a.heir(), first);
  for (const id of [null, 'p1', 'p2', 'p3']) assert.equal(JSON.stringify(strip(a.snap(id))), JSON.stringify(strip(b.snap(id))));
  assert.equal(JSON.stringify(a.h.getLog()), JSON.stringify(b.h.getLog()));
  // A checkpoint restore keeps the same separation, and a finished haunt shows no clues.
  a.h.restore(a.h.checkpoint());
  assert.equal(JSON.stringify(strip(a.snap(null))), JSON.stringify(strip(b.snap(null))));
  const s = ready(a);
  assert.equal(rite(a, s).completed, true);
  for (const id of a.ids) assert.deepEqual(a.snap(id).you.clues, []);
});

// ----------------------------------------------------------------------------------------------- rite
test('rite: needs him down, wakes him, credits only while he is up and the door is held', () => {
  const g = make(3).toR3().quiet();
  g.run(61000);
  const s = ready(g);
  const facing = g.answer().facing;
  assert.equal(g.code(s.heir, 'beginRite', { facing }), 'RITUAL_BLOCKED'); // not risen / up
  knockDown(g, s.heir, doorOf(s));
  g.run(1000, [[s.door, s.doorCh]]);
  const r = g.ok(s.heir, 'beginRite', { facing });
  assert.ok(g.jack().downRemainingMs <= J.WAKE_MS);
  g.run(1000, [[s.heir, r.channelId], [s.door, s.doorCh]]);
  assert.equal(g.hz().rite.creditMs, 0, 'no credit while he is down');
  g.run(1000, [[s.heir, r.channelId], [s.door, s.doorCh]]);
  assert.equal(g.jack().down, false);
  assert.equal(g.jack().braced, true);
  assert.equal(g.hz().rite.creditMs, 500);
  assert.equal(g.code(s.heir, 'finishRite', { channelId: r.channelId }), 'HOLD_TOO_SHORT');
  // Door dropped: credit pauses, the rite hold survives.
  g.ok(s.door, 'cancel', { channelId: s.doorCh });
  g.run(1500, [[s.heir, r.channelId]]);
  assert.equal(g.hz().rite.creditMs, 500);
  assert.equal(g.code(s.heir, 'finishRite', { channelId: r.channelId }), 'RITUAL_BLOCKED');
  assert.equal(g.code(s.door, 'beginDoor'), 'COOLDOWN');
  g.run(1500, [[s.heir, r.channelId]]);
  const d = g.ok(s.door, 'beginDoor');
  g.run(4499, [[s.heir, r.channelId], [s.door, d.channelId]]);
  assert.equal(g.code(s.heir, 'finishRite', { channelId: r.channelId }), 'HOLD_TOO_SHORT', '4999 ms is refused');
  g.run(1, []);
  assert.equal(g.ok(s.heir, 'finishRite', { channelId: r.channelId }).completed, true);
  assert.equal(g.jack().outcome, J.LAID_OUTCOME);
});

test('rite: cap 10 s, then a cooldown; releasing early is free and reveals nothing', () => {
  const g = make(2).toR3().quiet();
  g.run(61000);
  const s = ready(g);
  knockDown(g, s.heir);
  g.ok(s.door, 'cancel', { channelId: s.doorCh });
  g.run(3000);
  const d = g.ok(s.door, 'beginDoor');
  const r = g.ok(s.heir, 'beginRite', { facing: 'door' });
  g.ok(s.door, 'cancel', { channelId: d.channelId });
  g.run(J.RITE_CAP_MS, [[s.heir, r.channelId]]);
  assert.equal(g.snap(s.heir).you.hold, null);
  assert.ok(g.snap(s.heir).you.riteReadyInMs > 0);
  assert.equal(g.hz().rite.wrongRests, 0);
});

test('the rite can be contested: the door swing lands on the holder and a downed holder stops the credit', () => {
  const g = make(2).toR3().quiet();
  g.run(61000);
  const s = ready(g);
  g.mutate((cp) => { cp.jack.swingReadyAt = 0; cp.players.find((p) => p.id === s.door).hp = J.SWING_DAMAGE; });
  knockDown(g, s.heir, doorOf(s));
  const r = g.ok(s.heir, 'beginRite', { facing: g.answer().facing });
  g.run(1500, [[s.heir, r.channelId], [s.door, s.doorCh]]);
  const swing = g.hz().attacks.find((a) => a.creatureId === 'jack');
  assert.deepEqual(swing.nodeIds, [J.DOOR_NODE]);
  assert.equal(swing.targetId, undefined, 'the public view never names a victim');
  assert.equal(g.snap(s.door).haunt.attacks[0].targetId, s.door);
  assert.equal(g.snap(s.heir).haunt.attacks[0].targetId, undefined);
  g.run(1500, [[s.heir, r.channelId], [s.door, s.doorCh]]);
  assert.equal(g.snap(s.door).you.downed, true);
  g.run(2000, [[s.heir, r.channelId]]);
  assert.equal(g.code(s.heir, 'finishRite', { channelId: r.channelId }), 'RITUAL_BLOCKED');
  assert.ok(g.hz().rite.creditMs < J.RITE_MS);
});

test('door holder can step aside without letting go; each seat evades only for itself', () => {
  const g = make(3).toR3().quiet();
  g.run(61000);
  const s = ready(g);
  const other = g.others()[1];
  g.walk(other, J.DOOR_NODE);
  g.mutate((cp) => { cp.jack.swingReadyAt = 0; });
  knockDown(g, s.heir, doorOf(s));
  const r = g.ok(s.heir, 'beginRite', { facing: g.answer().facing });
  g.run(1500, [[s.heir, r.channelId], [s.door, s.doorCh]]);
  assert.equal(g.code(s.door, 'sidestep'), 'TOO_EARLY');
  g.run(1100, [[s.heir, r.channelId], [s.door, s.doorCh]]);
  g.ok(s.door, 'sidestep');
  assert.equal(g.code(s.door, 'sidestep'), 'NO_CHARGE');
  assert.equal(g.code(s.heir, 'sidestep'), 'ALREADY_CHANNELLING');
  g.run(400, [[s.heir, r.channelId], [s.door, s.doorCh]]);
  assert.equal(g.snap(s.door).you.hp, 100);
  assert.ok(g.snap(s.door).you.hold);
  assert.equal(g.snap(other).you.hp, 100 - J.SWING_DAMAGE);
});

test('solo: bar needs 5 s left, the door swing is harmless, all three safety-stop paths stay winnable', () => {
  const g = make(1).toR3().quiet();
  g.run(81000);
  for (const node of Object.keys(J.STONES)) { g.walk('p1', node); g.ok('p1', 'readStone'); }
  const s = ready(g);
  knockDown(g, 'p1');
  g.mutate((cp) => { cp.rite.barUntil = cp.vt + 4999; });
  assert.equal(g.code('p1', 'beginRite', { facing: 'door' }), 'RITUAL_BLOCKED');
  g.mutate((cp) => { cp.rite.barUntil = cp.vt + 5000; cp.jack.swingReadyAt = 0; });
  let r = g.ok('p1', 'beginRite', { facing: g.answer().facing });
  g.run(2000, [['p1', r.channelId]]);
  g.ok('p1', 'allStop');
  g.run(60000);
  g.ok('p1', 'resume');
  assert.equal(g.jack().down, true);
  assert.equal(g.jack().downRemainingMs, J.SAFETY_DOWN_MS);
  assert.equal(g.jack().braced, false);
  assert.equal(g.snap('p1').you.riteReadyInMs, 0, 'no cooldown after a safety stop');
  r = g.ok('p1', 'beginRite', { facing: g.answer().facing });
  g.run(6500, [['p1', r.channelId]]);
  assert.equal(g.snap('p1').you.hp, 100);
  assert.equal(g.ok('p1', 'finishRite', { channelId: r.channelId }).completed, true);
});

test('solo can always still win until the third wrong rest, even after hp floors, get-ups and stops', () => {
  for (let seed = 1; seed <= 6; seed += 1) {
    const g = make(1, { matchNonce: seed }).toR3().quiet();
    g.run(81000);
    for (let wrong = 0; wrong <= 2; wrong += 1) {
      // Several knock-downs with no rite: HP is reset to 50 and floors at 1, and he can still be downed again.
      g.quiet();
      for (let k = 0; k < (wrong ? 1 : 3); k += 1) {
        g.run(J.BRACED_MS + J.DOWN_MS);
        knockDown(g, 'p1');
        assert.ok(g.jack().hp >= 1);
      }
      g.run(J.DOWN_MS);
      if (seed % 2) { g.ok('p1', 'allStop'); g.run(5000); g.ok('p1', 'resume'); }
      g.run(J.BRACED_MS);
      for (const node of Object.keys(J.STONES)) { g.walk('p1', node); g.ok('p1', 'readStone'); }
      const s = ready(g);
      const right = g.answer();
      const res = rite(g, s, wrong < 2 ? J.FACINGS.find((f) => f !== right.facing) : right.facing);
      if (wrong < 2) assert.deepEqual([res.wrongRest, res.tier], [true, wrong + 1]);
      else assert.equal(res.completed, true);
    }
    assert.equal(g.h.phase(), 'COMPLETE');
  }
});

test('wrong rest: new answer and deal, stones cleared, gifts home, Jack whole and dormant; stale attempts are free', () => {
  const g = make(2).toR3().quiet();
  g.run(61000);
  const before = g.answer();
  const oldAttempt = g.hz().rite.attemptId;
  const s = ready(g);
  assert.equal(rite(g, s, J.FACINGS.find((f) => f !== before.facing)).wrongRest, true);
  assert.notDeepEqual(g.answer(), before);
  assert.equal(g.hz().rite.attemptId, 'rite-a2');
  assert.ok(g.hz().gifts.every((x) => x.nodeId === J.GIFT_NODE));
  assert.deepEqual(g.hz().door.holderIds, []);
  const j = g.jack();
  assert.deepEqual([j.nodeId, j.hp, j.down, j.braced, j.tier], [J.JACK_NODE, j.maxHp, false, false, 1]);
  assert.equal(g.ids.flatMap((id) => g.snap(id).you.clues).length, 9, 'all nine arrive at once');
  assert.equal(g.code(s.heir, 'beginRite', { facing: 'door', attemptId: oldAttempt }), 'STALE_ATTEMPT');
  assert.equal(g.code(s.heir, 'finishRite', { channelId: 'x', attemptId: oldAttempt }), 'STALE_ATTEMPT');
  assert.equal(g.hz().rite.wrongRests, 1);
  g.run(J.DORMANT_MS - 1);
  assert.equal(g.jack().nodeId, J.JACK_NODE);
});

test('solo wrong rest clears the read stones', () => {
  const g = make(1).toR3().quiet();
  g.run(81000);
  for (const node of Object.keys(J.STONES)) { g.walk('p1', node); g.ok('p1', 'readStone'); }
  assert.equal(g.snap('p1').you.clues.length, 9);
  const s = ready(g);
  rite(g, s, J.FACINGS.find((f) => f !== g.answer().facing));
  assert.deepEqual(g.snap('p1').you.clues, []);
  assert.equal(g.hz().door.barred, false);
});

test('no stun-lock: eight seats hammering him still leave him up 20 s between knock-downs, swinging', () => {
  const g = make(8).toR3();
  g.mutate((cp) => { cp.husks = []; cp.nextRefillAt = cp.vt + FAR; cp.jack.risen = true; });
  const downs = [];
  let swings = 0;
  let downMs = 0;
  for (let t = 0; t < 120000; t += 250) {
    const was = g.jack().down;
    for (const id of g.ids) {
      const v = g.snap(id);
      if (v.you.hp < 60) g.mutate((cp) => { for (const p of cp.players) { p.downed = false; p.hp = 100; } });
      for (const step of g.path(g.node(id), g.jack().nodeId).slice(0, -1)) g.cmd(id, 'move', { toNodeId: step });
      g.cmd(id, 'strike', { targetId: 'jack' });
    }
    g.advance(250);
    if (g.jack().down) downMs += 250;
    if (!was && g.jack().down) downs.push(g.vt());
  }
  swings = g.h.getLog().filter((e) => e.type === 'attack-resolved' && e.creatureId === 'jack').length;
  assert.ok(downs.length >= 2);
  for (let i = 1; i < downs.length; i += 1) assert.ok(downs[i] - downs[i - 1] >= J.DOWN_MS + J.BRACED_MS);
  assert.ok(downMs / 120000 < 0.45, `down ${downMs}`);
  assert.ok(swings >= 3, `swings ${swings}`);
});

test('braced hits move the bar but never the knock-down window; punches count 10', () => {
  const g = make(2).toR3();
  g.run(10000);
  g.quiet();
  const heir = g.heir();
  knockDown(g, heir);
  g.run(1000);
  assert.equal(g.code(heir, 'strike', { targetId: 'jack' }), 'JACK_DOWN');
  g.run(J.DOWN_MS - 1000);
  const hp = g.jack().hp;
  for (let i = 0; i < 5; i += 1) { g.walk(heir, g.jack().nodeId); g.ok(heir, 'strike', { targetId: 'jack', weapon: 'punch' }); g.run(1000); }
  assert.equal(g.jack().down, false);
  assert.equal(g.jack().hp, hp - 50);
});

// ----------------------------------------------------------------------------------------------- losses, roster, errors
test('every loss code', () => {
  let g = make(2).begin();
  g.mutate((cp) => { for (const e of cp.husks) { e.nextAtkAt = e.nextMoveAt = cp.vt + FAR; } });
  g.advance(J.ROUND_LIMIT_MS);
  assert.equal(g.jack().outcome, J.ROUND_TIME_UP_OUTCOME);

  for (const [n, limit] of [[1, J.R3_LIMIT_SOLO_MS], [2, J.R3_LIMIT_PARTY_MS]]) {
    g = make(n).toR3();
    g.quiet();
    g.advance(limit - 1);
    assert.equal(g.h.phase(), 'R3');
    g.advance(1);
    assert.equal(g.jack().outcome, J.ROUND_TIME_UP_OUTCOME);
  }

  g = make(1).toR3();
  g.advance(200000);
  assert.equal(g.jack().outcome, J.PARTY_WIPED_OUTCOME);

  g = make(2).toR3().quiet();
  g.op('setConnected', 'p2', false);
  g.advance(J.DISCONNECT_GRACE_MS);
  assert.equal(g.code('p1', 'beginDoor') === 'OK', false);
  g.op('expireSeats', ['p2']);
  assert.equal(g.jack().outcome, J.INSUFFICIENT_ROSTER_OUTCOME);

  g = make(2).toR3().quiet();
  g.run(61000);
  for (let i = 0; i < 3; i += 1) {
    const s = ready(g);
    rite(g, s, J.FACINGS.find((f) => f !== g.answer().facing));
    if (i < 2) g.run(J.DORMANT_MS);
  }
  assert.equal(g.jack().outcome, J.RISEN_X3_OUTCOME);
  assert.equal(g.h.phase(), 'FAILED');
});

test('command errors', () => {
  const lobby = make(2);
  assert.equal(lobby.code('p2', 'begin'), 'NOT_HOST');
  assert.equal(lobby.code('p1', 'move', { toNodeId: 'hall-fork' }), 'NOT_STARTED');
  const g = make(2).toR3();
  g.quiet();
  const heir = g.heir();
  const other = g.others()[0];
  assert.equal(g.code('p1', 'begin'), 'WRONG_PHASE');
  assert.equal(g.code(other, 'move', { toNodeId: 'stairwell' }), 'FORBIDDEN_NODE');
  assert.equal(g.code(other, 'move', { toNodeId: 'mouth' }), 'NOT_ADJACENT');
  assert.equal(g.code(other, 'move', { toNodeId: 'attic' }), 'UNKNOWN_NODE');
  assert.equal(g.code(other, 'pickupItem', { itemId: 'gift-ring' }), 'ITEM_UNAVAILABLE', 'only the Heir carries: no squatting the gift');
  assert.equal(g.code(heir, 'pickupItem', { itemId: 'nope' }), 'ITEM_UNAVAILABLE');
  g.ok(heir, 'pickupItem', { itemId: 'gift-ring' });
  assert.equal(g.code(heir, 'pickupItem', { itemId: 'gift-coin' }), 'ITEM_UNAVAILABLE');
  assert.equal(g.code(other, 'dropItem', { itemId: 'gift-ring' }), 'ITEM_UNAVAILABLE');
  assert.equal(g.code(other, 'readStone'), 'NOT_SOLO');
  assert.equal(g.code(heir, 'beginDoor'), 'HEIR_CANNOT_HOLD');
  assert.equal(g.code(other, 'beginDoor'), 'WRONG_NODE');
  assert.equal(g.code(other, 'beginRite', { facing: 'door' }), 'NOT_HEIR');
  assert.equal(g.code(heir, 'beginRite', { facing: 'north' }), 'INVALID_COMMAND');
  assert.equal(g.code(heir, 'beginRite', { facing: 'door' }), 'WRONG_NODE');
  g.walk(other, 'hall-fork');
  const d = g.ok(other, 'beginDoor');
  assert.equal(g.code(other, 'beginDoor'), 'ALREADY_CHANNELLING');
  assert.equal(g.code(other, 'strike', { targetId: 'jack' }), 'ALREADY_CHANNELLING');
  assert.equal(g.code(other, 'finishDoor', { channelId: d.channelId }), 'NOT_SOLO');
  assert.equal(g.code(other, 'holdAck', { channelId: 'hold-999' }), 'STALE_CHANNEL');
  assert.equal(g.code(heir, 'strike', { targetId: 'jack' }), 'NOT_FOUND', 'not risen yet');
  g.walk(heir, 'corner-a');
  assert.equal(g.code(heir, 'beginRite', { facing: 'door' }), 'RITUAL_BLOCKED');
  g.ok(heir, 'dropItem', { itemId: 'gift-ring' });
  assert.equal(g.code(heir, 'beginRite', { facing: 'door' }), 'NO_GIFT');
  g.run(J.RISE_MS, [[other, d.channelId]]);
  assert.equal(g.code(heir, 'strike', { targetId: 'jack' }), 'OUT_OF_RANGE');
  assert.equal(g.code(heir, 'strike', { targetId: 'husk-99' }), 'NOT_FOUND');
  assert.equal(g.code(heir, 'sidestep'), 'NO_CHARGE');
  assert.equal(g.code(heir, 'cancelRevive'), 'NO_ACTIVE_REVIVE');
  g.run(J.DOOR_CAP_MS, [[other, d.channelId]]);
  assert.equal(g.snap(other).you.hold, null, 'door hold is capped');
});

test('seat loss: a short drop keeps the Heir; 5 s offline passes the role; expiry re-deals', () => {
  const g = make(3).toR3().quiet();
  g.run(81000);
  g.quiet();
  const heir = g.heir();
  const next = g.ids[(g.ids.indexOf(heir) + 1) % 3];
  g.ok(heir, 'pickupItem', { itemId: 'gift-ring' });
  const clues = g.snap(heir).you.clues;
  g.op('setConnected', heir, false);
  g.run(J.HEIR_GONE_MS - 1);
  g.op('setConnected', heir, true);
  assert.equal(g.heir(), heir);
  assert.deepEqual(g.snap(heir).you.clues, clues);
  assert.deepEqual(g.snap(heir).you.inventory, ['gift-ring']);
  g.walk(heir, 'corner-a');
  g.walk(next, J.DOOR_NODE);
  const d = g.ok(next, 'beginDoor');
  g.op('setConnected', heir, false);
  g.run(J.HEIR_GONE_MS - 1, [[next, d.channelId]]);
  assert.equal(g.heir(), heir);
  assert.equal(g.hz().heirPassInMs, 1);
  g.run(1);
  assert.equal(g.heir(), next);
  assert.equal(g.h.getLog().at(-1).reason, 'left');
  assert.equal(g.snap(next).you.hold, null, 'the new Heir lets go of the door');
  assert.equal(g.hz().gifts.find((x) => x.id === 'gift-ring').nodeId, 'corner-a', 'the gift drops where the old Heir stood');
  g.run(30000);
  g.ok(next, 'move', { toNodeId: g.path(g.node(next), 'hall')[0] }); // not idle
  g.run(J.DISCONNECT_GRACE_MS - J.HEIR_GONE_MS - 30000);
  const hop = g.h.checkpoint().jack.nextHopAt;
  const survivors = g.ids.filter((x) => x !== heir);
  assert.equal(g.code(survivors[1], 'strike', { targetId: 'jack' }) === 'OK', false);
  g.run(5000);
  assert.equal(g.h.checkpoint().jack.nextHopAt, hop + 5000, 'Jack\'s clock stands still while unsettled');
  g.op('expireSeats', [heir]);
  assert.equal(g.heir(), next);
  assert.equal(combos(survivors.flatMap((id) => g.snap(id).you.clues)), 1);
});

test('unsettled roster ends a live rite with no cooldown and puts him down again', () => {
  const g = make(3).toR3().quiet();
  g.run(61000);
  const s = ready(g);
  const third = g.others()[1];
  g.op('setConnected', third, false);
  g.run(J.DISCONNECT_GRACE_MS - 4000);
  const d = g.ok(s.door, 'beginDoor');
  knockDown(g, s.heir, [[s.door, d.channelId]]);
  const r = g.ok(s.heir, 'beginRite', { facing: 'door' });
  g.run(1500, [[s.heir, r.channelId], [s.door, d.channelId]]);
  assert.ok(g.snap(s.heir).you.hold, 'live until the seat passes grace');
  g.run(1000, [[s.heir, r.channelId], [s.door, d.channelId]]);
  assert.equal(g.snap(s.heir).you.hold, null);
  assert.equal(g.snap(s.heir).you.riteReadyInMs, 0);
  assert.equal(g.jack().down, true);
  assert.equal(g.jack().downRemainingMs, J.SAFETY_DOWN_MS);
  assert.equal(g.code(s.heir, 'beginRite', { facing: 'door' }), 'RITUAL_BLOCKED');
});

test('ALL-STOP twice mid-tell re-announces the full tell; a tracking blip still gets hit; lost 2.5 s is immune', () => {
  const g = make(2).toR3();
  g.quiet();
  g.mutate((cp) => { cp.jack.risen = true; cp.jack.nodeId = 'hall'; cp.jack.swingReadyAt = 0; cp.jack.nextHopAt = cp.vt + FAR; });
  g.advance(500);
  assert.equal(g.hz().attacks.length, 1);
  g.ok('p1', 'allStop');
  g.ok('p2', 'allStop');
  g.run(30000);
  g.ok('p1', 'resume');
  assert.equal(g.hz().attacks[0].hitInMs, J.SWING_TELL_MS);
  g.op('setTrackingState', 'p2', 'lost');
  g.run(J.SWING_TELL_MS);
  assert.equal(g.snap('p2').you.hp, 100 - J.SWING_DAMAGE);
  g.run(10000);
  assert.equal(g.snap('p2').you.hp, 100 - J.SWING_DAMAGE, 'immune after 2.5 s');
});

test('host drop freezes Jack and the clues', () => {
  const g = make(2).toR3();
  g.run(10000);
  const before = JSON.stringify([g.jack(), g.hz().rite.clueInMs]);
  g.op('setConnected', 'p1', false);
  g.advance(90000);
  g.op('setConnected', 'p1', true);
  assert.equal(JSON.stringify([g.jack(), g.hz().rite.clueInMs]), before);
});

// ----------------------------------------------------------------------------------------------- full runs, pacing
test('full winning runs, all rounds, ordinary play, with real damage', () => {
  for (const n of [1, 2, 3, 8]) {
    let won = null;
    for (let seed = 1; seed <= 20 && !won; seed += 1) {
      const g = make(n, { matchNonce: seed }).begin();
      const r = play(g, 'ordinary', seed);
      if (r.outcome === J.LAID_OUTCOME && r.damage > 0) won = r;
    }
    assert.ok(won, `n=${n}`);
  }
});

test('pacing table', () => {
  const med = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
  const rows = [];
  for (const n of PACE_SIZES) {
    for (const style of Object.keys(STYLES)) {
      const runs = [];
      for (let seed = 1; seed <= PACE_N; seed += 1) runs.push(play(make(n, { matchNonce: seed }).toR3(), style, seed));
      const wins = runs.filter((r) => r.outcome === J.LAID_OUTCOME);
      const losses = {};
      for (const r of runs) if (r.outcome !== J.LAID_OUTCOME) losses[r.outcome] = (losses[r.outcome] || 0) + 1;
      rows.push({
        n, style, runs: PACE_N, win: `${Math.round((100 * wins.length) / PACE_N)}%`,
        medWinS: wins.length ? Math.round(med(wins.map((r) => r.r3Ms)) / 1000) : null,
        medDmg: med(runs.map((r) => r.damage)),
        losses: JSON.stringify(losses),
      });
    }
  }
  console.table(rows);
  for (const row of rows.filter((r) => r.style === 'ordinary')) {
    assert.ok(row.medWinS >= (row.n === 1 ? 120 : 90) && row.medWinS <= (row.n === 1 ? 240 : 180), JSON.stringify(row));
    assert.ok(row.medDmg > 0, JSON.stringify(row));
    assert.ok(parseInt(row.win, 10) >= (row.n === 1 ? 75 : 90), JSON.stringify(row));
  }
  for (const row of rows.filter((r) => r.style === 'careful')) assert.ok(parseInt(row.win, 10) >= 50, JSON.stringify(row));
});

// ----------------------------------------------------------------------------------------------- determinism
function chaos() {
  const gone = new Map();
  return (g, rnd) => {
    const x = rnd();
    const who = g.ids[Math.floor(rnd() * g.ids.length)];
    if (x < 0.004) { g.op('setConnected', who, false); gone.set(who, g.vt()); }
    else if (x < 0.012) { g.op('setConnected', who, true); gone.delete(who); }
    else if (x < 0.015) g.op('setTrackingState', who, 'lost');
    else if (x < 0.03) g.op('setTrackingState', who, 'tracking');
    else if (x < 0.032) g.cmd(who, 'allStop');
    else if (x < 0.07 && g.h.getSnapshot(null).stop.stopped) g.cmd(g.h.getHost(), 'resume');
    for (const [id, at] of gone) if (g.vt() - at > 62000) { g.op('expireSeats', [id]); gone.delete(id); }
  };
}

test('determinism: replaying a chaotic run with a finer clock gives the identical state', () => {
  for (let seed = 1; seed <= EQUIV_N; seed += 1) {
    const n = 1 + (seed % 4);
    const g = make(n, { matchNonce: seed }).begin();
    play(g, ['careful', 'ordinary', 'sloppy'][seed % 3], seed, { chaos: chaos() });
    const end = g.now();
    const replay = (slice) => {
      const h = J.createCrimsonJackHaunt(g.engineOpts);
      for (const id of g.ids) h.addPlayer({ id, name: id.toUpperCase() });
      const rnd = lcg(seed + 500);
      let at = 1000;
      const to = (t) => { while (slice && at < t) { at = Math.min(t, at + 1 + Math.floor(rnd() * slice)); h.advanceTo(at); } at = t; };
      for (const s of g.script) { to(s.at); h[s.name](...JSON.parse(JSON.stringify(s.args)), s.at); }
      to(end);
      h.advanceTo(end);
      return h;
    };
    const coarse = replay(0);
    const fine = replay(90);
    assert.deepEqual(fine.checkpoint(), coarse.checkpoint(), `seed ${seed}`);
  }
});

test('checkpoint mid-R3 continues identically; restore(cp, realNow) rebases', () => {
  const g = make(3).toR3().quiet();
  g.run(61000);
  const s = ready(g);
  knockDown(g, s.heir, doorOf(s));
  const r = g.ok(s.heir, 'beginRite', { facing: g.answer().facing });
  g.run(2000, [[s.heir, r.channelId], [s.door, s.doorCh]]);
  const cp = JSON.stringify(g.h.checkpoint());
  const copy = J.createCrimsonJackHaunt(g.engineOpts).restore(cp);
  for (const h of [g.h, copy]) h.advanceTo(g.now() + 1000);
  assert.deepEqual(copy.checkpoint(), g.h.checkpoint());
  const later = J.createCrimsonJackHaunt(g.engineOpts).restore(cp, 9e6);
  assert.deepEqual(later.getSnapshot(s.heir).jack, J.createCrimsonJackHaunt(g.engineOpts).restore(cp).getSnapshot(s.heir).jack);
  later.advanceTo(9e6 + 1000);
  assert.equal(later.getNow(), JSON.parse(cp).vt + 1000);
});

// ----------------------------------------------------------------------------------------------- review r1: the four blockers
// All clues out, no husks or swings, so only the Heir's clocks matter.
const idleSetup = (n = 4, opts) => { const g = make(n, opts).toR3().quiet(); g.run(2 * J.CLUE_EVERY_MS); g.quiet(); return g; };
const ring = (g, id) => g.ids[(g.ids.indexOf(id) + 1) % g.ids.length];
const nonceWithHeir = (n, pid) => { for (let k = 1; k < 500; k += 1) if (make(n, { matchNonce: k }).toR3().heir() === pid) return k; throw new Error('no nonce'); };

test('idle Heir: the role passes 45 s after all clues are out, and nothing else changes', () => {
  const g = idleSetup();
  const heir = g.heir();
  g.run(J.HEIR_IDLE_MS - J.HEIR_WARN_MS - 1);
  assert.equal(g.hz().heirPassInMs, null, 'no countdown before the last 10 s');
  g.run(1);
  assert.equal(g.hz().heirPassInMs, J.HEIR_WARN_MS);
  g.run(J.HEIR_WARN_MS - 1);
  assert.equal(g.heir(), heir);
  const before = [g.ids.map((id) => g.snap(id).you.clues), g.hz().rite.attemptId, g.answer()];
  g.run(1);
  assert.equal(g.heir(), ring(g, heir));
  assert.deepEqual(g.h.getLog().at(-1), { ...g.h.getLog().at(-1), type: 'heir-changed', playerId: ring(g, heir), reason: 'idle' });
  assert.deepEqual([g.ids.map((id) => g.snap(id).you.clues), g.hz().rite.attemptId, g.answer()], before);
  assert.equal(g.code(heir, 'beginRite', { facing: 'door' }), 'NOT_HEIR');
  // The ring comes back to a seat only after every other seat has had it.
  const seen = [heir, g.heir()];
  for (let i = 0; i < 2; i += 1) { g.run(J.HEIR_IDLE_MS); seen.push(g.heir()); }
  assert.equal(new Set(seen).size, 4);
});

test('idle Heir: acks, twitches, rejects, replays and reconnects do not reset the clock; accepted work does', () => {
  let g = idleSetup();
  let heir = g.heir();
  g.run(30000);
  g.cmd(heir, 'trackingState', { state: 'lost' });
  g.cmd(heir, 'trackingState', { state: 'tracking' });
  g.cmd(heir, 'cancel', {});
  g.cmd(heir, 'holdAck', { channelId: 'x' });
  g.cmd(heir, 'strike', { targetId: 'nope' });
  g.cmd(heir, 'move', { toNodeId: 'attic' });
  g.op('setConnected', heir, false);
  g.run(100);
  g.op('setConnected', heir, true);
  g.run(J.HEIR_IDLE_MS - 30100);
  assert.notEqual(g.heir(), heir);
  g = idleSetup();
  heir = g.heir();
  g.run(30000);
  g.ok(heir, 'move', { toNodeId: g.path(g.node(heir), 'corner-a')[0] });
  g.run(J.HEIR_IDLE_MS - 1);
  assert.equal(g.heir(), heir);
  g.run(1);
  assert.notEqual(g.heir(), heir);
});

test('stalling Heir: a pacer is never idle but loses the role after 120 s', () => {
  const g = idleSetup();
  const heir = g.heir();
  const hall = g.node(heir);
  const step = g.path(hall, 'corner-a')[0];
  let t = 0;
  while (t + 10000 < J.HEIR_STALL_MS) { g.run(10000); t += 10000; g.ok(heir, 'move', { toNodeId: g.node(heir) === hall ? step : hall }); }
  g.run(J.HEIR_STALL_MS - t - 1);
  assert.equal(g.heir(), heir);
  g.run(1);
  assert.notEqual(g.heir(), heir);
});

test('the Heir clocks freeze for ALL-STOP, host loss and an unsettled roster', () => {
  const nonce = nonceWithHeir(4, 'p2');
  for (const freeze of ['stop', 'host']) {
    const g = idleSetup(4, { matchNonce: nonce });
    g.run(30000);
    if (freeze === 'stop') { g.ok('p1', 'allStop'); g.run(600000); g.ok('p1', 'resume'); }
    else { g.op('setConnected', 'p1', false); g.advance(600000); g.op('setConnected', 'p1', true); }
    g.run(J.HEIR_IDLE_MS - 30001);
    assert.equal(g.heir(), 'p2', freeze);
    g.run(1);
    assert.equal(g.heir(), 'p3', freeze);
  }
  // Past grace nothing moves, however long the host waits to expire the seat, and the time left is kept.
  const g = idleSetup(4, { matchNonce: nonce });
  g.op('setConnected', 'p4', false);
  g.run(J.HEIR_IDLE_MS - 1);
  g.ok('p2', 'move', { toNodeId: g.path(g.node('p2'), 'corner-a')[0] });
  g.run(J.DISCONNECT_GRACE_MS - J.HEIR_IDLE_MS + 1 + 200000);
  assert.equal(g.heir(), 'p2');
  g.op('expireSeats', ['p4']);
  const left = J.HEIR_IDLE_MS - (J.DISCONNECT_GRACE_MS - J.HEIR_IDLE_MS + 1);
  g.run(left - 1);
  assert.equal(g.heir(), 'p2');
  g.run(1);
  assert.equal(g.heir(), 'p3');
});

test('the role never passes mid-rite or to a downed or absent seat, and an open swing survives the pass', () => {
  let g = idleSetup(3);
  const s = ready(g);
  knockDown(g, s.heir, doorOf(s));
  g.mutate((cp) => { cp.rite.surfaceAt = [-FAR, -FAR, -FAR]; cp.watch.stallAt = cp.vt - J.HEIR_STALL_MS + 2000; });
  const r = g.ok(s.heir, 'beginRite', { facing: 'door' });
  g.run(6000, [[s.heir, r.channelId], [s.door, s.doorCh]]);
  assert.equal(g.heir(), s.heir, 'the live rite runs on');
  g.ok(s.heir, 'cancel', { channelId: r.channelId });
  assert.notEqual(g.heir(), s.heir, 'it passes the moment the rite is let go');

  g = idleSetup(4);
  let heir = g.heir();
  g.mutate((cp) => { const p = cp.players.find((x) => x.id === ring(g, heir)); p.downed = true; p.hp = 0; });
  g.run(J.HEIR_IDLE_MS);
  assert.equal(g.heir(), ring(g, ring(g, heir)), 'skips the downed seat');

  g = idleSetup(2);
  heir = g.heir();
  g.mutate((cp) => { const p = cp.players.find((x) => x.id !== heir); p.downed = true; p.hp = 0; });
  g.run(100000);
  assert.equal(g.heir(), heir, 'nobody to take it');
  assert.equal(g.hz().heirPassInMs, null);

  g = idleSetup(3);
  heir = g.heir();
  g.run(J.HEIR_IDLE_MS - 500);
  g.mutate((cp) => {
    cp.jack.risen = true; cp.jack.nodeId = cp.players.find((p) => p.id === heir).nodeId;
    cp.jack.swingReadyAt = cp.vt; cp.jack.nextHopAt = cp.vt + 9000;
  });
  g.run(1);
  const hop = g.h.checkpoint().jack.nextHopAt;
  g.run(1000);
  assert.notEqual(g.heir(), heir);
  assert.ok(g.hz().attacks.some((a) => a.creatureId === 'jack'));
  assert.equal(g.h.checkpoint().jack.nextHopAt, hop);
});

test('a Heir who is also the host passes at expiry, to a seat that is up', () => {
  const g = idleSetup(4, { matchNonce: nonceWithHeir(4, 'p1') });
  g.mutate((cp) => { const p = cp.players.find((x) => x.id === 'p2'); p.downed = true; p.hp = 0; });
  g.op('setConnected', 'p1', false);
  g.advance(90000);
  assert.equal(g.heir(), 'p1');
  g.op('expireSeats', ['p1']);
  assert.equal(g.heir(), 'p3');
});

test('silent Mourner: 60 s after a clue surfaces the next seat gets a copy, at 3+ seats only', () => {
  for (const n of [2, 3, 8]) {
    const g = make(n).toR3().quiet();
    const seen = (id) => g.snap(id).you.clues.map((c) => c.id).filter((c) => c.startsWith('not-spot-'));
    g.run(J.CLUE_SPILL_MS - 1);
    assert.equal(g.ids.flatMap(seen).length, 3);
    const first = seen('p1');
    g.run(1);
    assert.equal(g.ids.flatMap(seen).length, n === 2 ? 3 : 6, `n=${n}`);
    if (n > 2) for (const c of first) assert.ok(seen('p2').includes(c));
    g.run(2 * J.CLUE_EVERY_MS); // every original and copy is out
    for (const silent of g.ids) {
      const rest = g.ids.filter((x) => x !== silent).flatMap((id) => g.snap(id).you.clues);
      if (n > 2) assert.equal(combos(rest), 1, `n=${n} without ${silent}`);
      else assert.ok(combos(rest) > 1, 'a duo still needs both');
    }
    for (const id of g.ids) if (n > 2) assert.ok(combos(g.snap(id).you.clues) >= 8, 'no lone phone solves it');
  }
});

test('revive: 3 s to 50 HP, one hop, cancelled by a hit, and no seat can squat it', () => {
  const g = make(4).toR3().quiet();
  const down = (id) => g.mutate((cp) => { const p = cp.players.find((x) => x.id === id); p.downed = true; p.hp = 0; });
  down('p2');
  g.walk('p4', 'corner-a');
  g.walk('p4', g.path('corner-a', 'corner-b')[0]);
  assert.ok(g.path(g.node('p4'), g.node('p2')).length > 1);
  assert.equal(g.code('p4', 'revive', { targetId: 'p2' }), 'WRONG_NODE');
  g.ok('p1', 'revive', { targetId: 'p2' });
  g.run(100);
  g.ok('p3', 'revive', { targetId: 'p2' }); // side by side
  for (let i = 0; i < 20; i += 1) { g.run(100); g.ok('p1', 'cancelRevive'); g.ok('p1', 'revive', { targetId: 'p2' }); }
  g.run(999);
  assert.equal(g.snap('p2').you.downed, true);
  g.run(1);
  assert.deepEqual([g.snap('p2').you.downed, g.snap('p2').you.hp, g.snap('p2').you.sanity], [false, J.REVIVE_HP, J.REVIVE_SANITY]);
  assert.deepEqual(g.hz().revives, []);
  down('p2');
  g.ok('p1', 'revive', { targetId: 'p2' });
  g.mutate((cp) => {
    cp.jack.risen = true; cp.jack.nodeId = cp.players.find((p) => p.id === 'p1').nodeId;
    cp.jack.swingReadyAt = cp.vt; cp.jack.nextHopAt = cp.vt + FAR;
  });
  g.advance(1);
  g.run(J.SWING_TELL_MS);
  assert.equal(g.snap('p1').you.hp, 100 - J.SWING_DAMAGE);
  assert.deepEqual(g.hz().revives, []);
  g.run(3000);
  assert.equal(g.snap('p2').you.downed, true);
});

test('a revive finishes through the target phone dropping, but cannot start while it is offline', () => {
  const g = make(3).toR3().quiet();
  g.mutate((cp) => { const p = cp.players.find((x) => x.id === 'p2'); p.downed = true; p.hp = 0; });
  g.op('setConnected', 'p2', false);
  assert.equal(g.code('p1', 'revive', { targetId: 'p2' }), 'NOT_CONNECTED');
  g.op('setConnected', 'p2', true);
  g.ok('p1', 'revive', { targetId: 'p2' });
  g.run(1000);
  g.op('setConnected', 'p2', false);
  g.run(1999);
  assert.equal(g.hz().revives.length, 1);
  g.run(1);
  g.op('setConnected', 'p2', true);
  assert.deepEqual([g.snap('p2').you.downed, g.snap('p2').you.hp], [false, J.REVIVE_HP]);
});

test('ALL-STOP, a tracking blip and a lapsed hold share one re-down per earned knock-down', () => {
  const g = make(2).toR3().quiet();
  g.run(81000);
  const s = ready(g);
  knockDown(g, s.heir);
  const begin = () => {
    g.run(Math.max(g.snap(s.heir).you.riteReadyInMs, g.snap(s.door).you.doorReadyInMs));
    if (!g.snap(s.door).you.hold) g.ok(s.door, 'beginDoor');
    return g.ok(s.heir, 'beginRite', { facing: 'door' });
  };
  begin();
  g.ok('p1', 'allStop'); g.ok('p1', 'resume');
  assert.equal(g.jack().downRemainingMs, J.SAFETY_DOWN_MS);
  begin();
  g.ok('p1', 'allStop'); g.ok('p1', 'resume');
  assert.ok(g.jack().downRemainingMs <= J.WAKE_MS, 'the second stop gives nothing');
  for (const how of ['tracking', 'lease']) {
    // A new knock-down re-arms the grant.
    g.run(J.BRACED_MS + J.DOWN_MS);
    g.mutate((cp) => { cp.rite.creditMs = 0; });
    knockDown(g, s.heir);
    for (const first of [true, false]) {
      begin();
      if (how === 'tracking') { g.op('setTrackingState', s.heir, 'lost'); g.run(200); g.op('setTrackingState', s.heir, 'tracking'); } else g.run(J.HOLD_LEASE_MS);
      assert.equal(g.snap(s.heir).you.hold, null);
      if (first) {
        assert.ok(g.jack().downRemainingMs > 5000, `${how} re-downs once`);
        assert.equal(g.snap(s.heir).you.riteReadyInMs, 0);
      } else {
        assert.ok(g.jack().downRemainingMs <= J.WAKE_MS, `${how} only once`);
        assert.ok(g.snap(s.heir).you.riteReadyInMs > 0);
      }
    }
  }
});

// ----------------------------------------------------------------------------------------------- review r1: P2 fixes and test gaps
test('a wrong rest never reveals which part was right, and the chosen facing stays private', () => {
  const act = { spot: J.SPOTS[0], gift: J.GIFTS[0], facing: J.FACINGS[0] };
  const want = ['spot', 'gift', 'facing', 'spot,gift,facing'];
  const found = new Map();
  for (let nonce = 1; found.size < want.length && nonce < 5000; nonce += 1) {
    const { answer } = J.drawFor(42, nonce, 1);
    const key = J.CATEGORIES.filter((c) => answer[c] !== act[c]).join();
    if (!want.includes(key) || found.has(key)) continue;
    const g = make(2, { matchNonce: nonce }).toR3().quiet();
    if (g.heir() === 'p2') found.set(key, g);
  }
  assert.equal(found.size, want.length);
  const seen = [...found.values()].map((g) => {
    g.run(81000);
    const s = ready(g, { answer: act });
    const reply = rite(g, s, act.facing);
    assert.equal(reply.wrongRest, true);
    const strip = (v) => { const c = JSON.parse(JSON.stringify(v)); if (c.you) delete c.you.clues; return c; };
    return JSON.stringify([{ ...reply, commandId: 0 }, [null, ...g.ids].map((id) => strip(g.snap(id))), g.h.getLog(), g.h.getCampaign()]);
  });
  for (const other of seen.slice(1)) assert.equal(other, seen[0]);

  const [a, b] = ['door', 'window'].map((facing) => {
    const g = make(3).toR3().quiet();
    g.run(81000);
    const s = ready(g);
    knockDown(g, s.heir, doorOf(s));
    const r = g.ok(s.heir, 'beginRite', { facing });
    g.run(3000, [[s.heir, r.channelId], [s.door, s.doorCh]]);
    return JSON.stringify([[null, ...g.ids].map((id) => g.snap(id)), g.h.getLog()]);
  });
  assert.equal(a, b);
});

test('each wrong rest speeds up his walk and swing; small parties get a slower swing', () => {
  for (const [n, extra] of [[1, J.SOLO_SWING_EXTRA_MS], [2, J.DUO_SWING_EXTRA_MS], [3, 0]]) {
    for (let tier = 0; tier < 3; tier += 1) {
      const g = make(n).toR3().quiet();
      g.mutate((cp) => {
        cp.rite.wrongRests = tier; cp.jack.risen = true; cp.jack.nodeId = 'hall';
        cp.jack.nextHopAt = cp.vt; cp.jack.swingReadyAt = cp.vt;
      });
      g.advance(1);
      const at = g.vt();
      assert.equal(g.h.checkpoint().jack.nextHopAt - at, J.TIERS[tier].stepMs);
      g.run(J.SWING_TELL_MS);
      assert.equal(g.h.checkpoint().jack.swingReadyAt - g.vt(), J.TIERS[tier].swingCdMs + extra, `n=${n} tier=${tier}`);
    }
  }
});

test('he stalks the Heir, not the nearest hero', () => {
  const g = make(3).toR3().quiet();
  const heir = g.heir();
  const nodes = [...g.h.getGraph().values()].filter((x) => !x.forbidden).map((x) => x.id);
  let pick = null;
  for (const from of nodes) for (const far of nodes) for (const close of nodes) {
    if (!pick && from !== far && from !== close && g.path(from, close).length < g.path(from, far).length && g.path(from, far)[0] !== g.path(from, close)[0]) pick = { from, far, close };
  }
  assert.ok(pick);
  g.walk(heir, pick.far);
  for (const id of g.others()) g.walk(id, pick.close);
  g.mutate((cp) => { cp.jack.risen = true; cp.jack.nodeId = pick.from; cp.jack.nextHopAt = cp.vt; });
  g.advance(1);
  assert.equal(g.jack().nodeId, g.path(pick.from, pick.far)[0]);
});

test('door swings: again in the same rite, and a knock-down cancels an open one', () => {
  let g = make(3).toR3().quiet();
  g.run(81000);
  const s = ready(g);
  knockDown(g, s.heir, doorOf(s));
  g.mutate((cp) => { cp.rite.wrongRests = 2; cp.jack.swingReadyAt = 0; });
  const r = g.ok(s.heir, 'beginRite', { facing: 'door' });
  g.run(9500, [[s.heir, r.channelId], [s.door, s.doorCh]]);
  assert.equal(g.h.getLog().filter((e) => e.type === 'attack-started' && e.nodeId === J.DOOR_NODE).length, 2);

  g = make(3).toR3().quiet();
  g.mutate((cp) => { cp.jack.risen = true; cp.jack.nodeId = 'hall'; cp.jack.swingReadyAt = 0; cp.jack.nextHopAt = cp.vt + FAR; });
  g.advance(1);
  assert.equal(g.hz().attacks.length, 1);
  for (const id of g.ids) g.ok(id, 'strike', { targetId: 'jack' });
  assert.equal(g.jack().down, true);
  assert.deepEqual(g.hz().attacks, []);
});

test('dropping offline during a tell is not a dodge', () => {
  const g = make(3).toR3().quiet();
  g.mutate((cp) => { cp.jack.risen = true; cp.jack.nodeId = 'hall'; cp.jack.swingReadyAt = 0; cp.jack.nextHopAt = cp.vt + FAR; });
  g.advance(1);
  g.run(J.SWING_TELL_MS - 20);
  g.op('setConnected', 'p2', false);
  g.op('setConnected', 'p3', false);
  g.run(40);
  g.op('setConnected', 'p2', true);
  assert.equal(g.snap('p2').you.hp, 100 - J.SWING_DAMAGE);
  // Gone before the tell started: not a target.
  g.run(J.TIERS[0].swingCdMs + J.SWING_TELL_MS);
  g.op('setConnected', 'p3', true);
  assert.equal(g.snap('p3').you.hp, 100 - J.SWING_DAMAGE);
});

test('husks: a hit costs 10, the refill stops at the cap, and their clocks freeze while unsettled', () => {
  let g = make(8).toR3();
  g.mutate((cp) => { cp.jack.riseAt = cp.vt + FAR; });
  assert.equal(g.hz().enemies.length, 4);
  g.mutate((cp) => { for (const e of cp.husks) { e.nextAtkAt = e.nextMoveAt = cp.vt + FAR; } });
  g.run(J.REFILL_MS);
  assert.equal(g.hz().enemies.length, 4);
  g.mutate((cp) => { const e = cp.husks[0]; e.nodeId = 'hall'; e.nextAtkAt = cp.vt; });
  g.run(J.HUSK_TELL_MS + 1);
  assert.equal(g.ids.reduce((sum, id) => sum + 100 - g.snap(id).you.hp, 0), J.HUSK_DAMAGE);
  g.walk('p2', 'corner-a'); // not the host: a host drop would freeze play
  g.mutate((cp) => { const e = cp.husks[0]; e.nodeId = 'corner-a'; e.nextAtkAt = cp.vt; e.nextMoveAt = cp.vt + FAR; });
  g.advance(1);
  assert.equal(g.hz().attacks.find((x) => x.creatureId !== 'jack').targetId, 'p2');
  g.op('setConnected', 'p2', false);
  g.run(J.HUSK_TELL_MS);
  assert.equal(g.ids.reduce((sum, id) => sum + 100 - g.snap(id).you.hp, 0), 2 * J.HUSK_DAMAGE, 'dropping is not a dodge');

  g = make(3).toR3();
  g.mutate((cp) => { for (const e of cp.husks) { e.nextAtkAt = e.nextMoveAt = cp.vt + FAR; } cp.rite.barUntil = cp.vt + FAR; });
  g.op('setConnected', 'p3', false);
  g.run(J.DISCONNECT_GRACE_MS);
  const clocks = () => { const c = g.h.checkpoint(); return [c.rite.barUntil - c.vt, c.nextRefillAt - c.vt, c.husks[0].nextAtkAt - c.vt]; };
  const before = clocks();
  g.run(10000);
  assert.deepEqual(clocks(), before);
});

test('a rebuilt lobby and reset() both draw a fresh nonce', () => {
  const nonce = (g) => g.h.checkpoint().opts.matchNonce;
  const g = make(3).begin();
  g.h.restore(g.h.checkpoint());
  const h = J.createCrimsonJackHaunt(g.engineOpts);
  for (const id of g.ids) h.addPlayer({ id, name: id });
  h.reset();
  const next = h.checkpoint().opts.matchNonce;
  assert.notEqual(next, g.engineOpts.matchNonce);
  const p = make(3);
  p.ok('p1', 'begin');
  p.op('setConnected', 'p3', false);
  p.run(J.DISCONNECT_GRACE_MS);
  p.op('expireSeats', ['p3']);
  assert.equal(p.h.phase(), 'LOBBY');
  assert.equal(nonce(p), next, 'the same mix as the first reset');
});

test('pacing floor: the last clue is not out before 80 s', () => {
  const g = make(2).toR3().quiet();
  const facing = () => g.ids.flatMap((id) => g.snap(id).you.clues).filter((c) => c.category === 'facing').length;
  g.run(79999);
  assert.equal(facing(), 0);
  g.run(1);
  assert.equal(facing(), 3);
});
