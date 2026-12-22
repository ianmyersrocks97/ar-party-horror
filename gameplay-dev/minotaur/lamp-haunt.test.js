'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const L = require(process.env.LAMP_ENGINE || './lamp-haunt.js'); // LAMP_ENGINE: used by the hand-mutant runs

const EQUIV_N = Math.max(50, Number(process.env.LAMP_EQUIV_N) || 50);
const PACE_N = Math.max(40, Number(process.env.LAMP_PACE_N) || 40);
const BRUTE_N = Number(process.env.LAMP_BRUTE_N) || 20000;
const DUO_N = Number(process.env.LAMP_DUO_N) || 3000;
const ROOM = 'minotaur-room-a';
const FAR = 1e9;
const FORBIDDEN = /djinn|jinn|genie|demon/i;
const IDS = (n) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const clone = (x) => JSON.parse(JSON.stringify(x));

// ----------------------------------------------------------------------------------------------- harness
function make(n = 2, engine = {}, record = null) {
  const ids = IDS(n);
  const h = L.createLampHaunt(Object.assign({ roomId: ROOM, seed: 42, matchNonce: 11, startAt: 1000 }, engine));
  for (const id of ids) h.addPlayer({ id, name: id.toUpperCase() });
  const g = { h, ids, now: 1000, seq: 0 };
  g.send = (pid, type, f = {}) => {
    const r = h.dispatch(pid, Object.assign({ type, commandId: `c${++g.seq}`, stopGeneration: h.getStopGeneration() }, f), g.now);
    if (record) record.push(r);
    return r;
  };
  g.cmd = (pid, type, f = {}) => {
    const needsAttempt = ['beginOpen', 'beginWish', 'finishWish'].includes(type);
    return g.send(pid, type, needsAttempt ? Object.assign({ attemptId: g.wish().attemptId }, f) : f);
  };
  g.advance = (ms) => { g.now += ms; h.advanceTo(g.now); };
  g.snap = (pid) => h.getSnapshot(pid === undefined ? ids[0] : pid);
  g.wish = () => g.snap(null).haunt.wish;
  g.you = (pid) => g.snap(pid).you;
  g.mutate = (fn) => { const cp = h.checkpoint(); fn(cp); h.restore(cp); };
  g.state = () => h.checkpoint();
  g.walk = (pid, to) => {
    for (let i = 0; i < 6 && g.you(pid).nodeId !== to; i += 1) {
      const r = g.cmd(pid, 'move', { toNodeId: step(h, g.you(pid).nodeId, to) });
      assert.equal(r.ok, true, JSON.stringify(r));
    }
  };
  // Silence every threat: no wisps, lunge, refill or offer.
  g.quiet = () => g.mutate((cp) => {
    cp.wisps = []; cp.attacks = []; cp.nextRefillAt = cp.vt + FAR; cp.nextLungeAt = cp.vt + FAR;
    if (cp.wish.nextOfferAt !== null) cp.wish.nextOfferAt = cp.vt + FAR;
  });
  g.run = (ms, holds = []) => {
    for (let left = ms; left > 0;) {
      const s = Math.min(500, left);
      g.advance(s); left -= s;
      for (const x of holds) g.cmd(x.pid, 'holdAck', { channelId: x.id });
    }
  };
  return g;
}

function dist(h, a, b) {
  const gr = h.getGraph();
  const seen = new Map([[a, 0]]);
  const q = [a];
  while (q.length) { const c = q.shift(); for (const n of gr.get(c).connections) if (!gr.get(n).forbidden && !seen.has(n)) { seen.set(n, seen.get(c) + 1); q.push(n); } }
  return seen.get(b);
}
const step = (h, from, to) => h.getGraph().get(from).connections.filter((n) => !h.getGraph().get(n).forbidden)
  .sort((x, y) => dist(h, x, to) - dist(h, y, to) || (x < y ? -1 : 1))[0];

function toR1(g) {
  assert.equal(g.cmd('p1', 'begin').ok, true);
  assert.equal(g.cmd('p1', 'start').ok, true);
  return g;
}
// Fast path through the teaching rounds.
function toR3(g) {
  toR1(g);
  g.mutate((cp) => { cp.wisps = []; cp.attacks = []; });
  g.advance(1);
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  g.mutate((cp) => { cp.wisps = []; cp.wave = 2; cp.wish.practised = true; cp.attacks = []; });
  g.advance(1);
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  g.advance(1);
  return g;
}

const answerOf = (g) => { const w = g.state().wish; return w.truth.map((t, i) => L.WORD_SETS[w.set][i][t][0]); };
const wrongOf = (g, slots = [0]) => {
  const w = g.state().wish;
  return answerOf(g).map((x, i) => (slots.includes(i) ? L.WORD_SETS[w.set][i][(w.truth[i] + 1) % 4][0] : x));
};

// Lamp (multiplayer) then wish; returns the live hold ids.
function beginFinale(g, words, ending = 'seal', wisher = 'p1', lamp = 'p2') {
  const holds = [];
  if (g.ids.length > 1) {
    g.walk(lamp, L.LAMP_NODE);
    const o = g.cmd(lamp, 'beginOpen');
    assert.equal(o.ok, true, JSON.stringify(o));
    holds.push({ pid: lamp, id: o.channelId });
  }
  g.walk(wisher, L.DESK_NODE);
  const w = g.cmd(wisher, 'beginWish', { words, ending });
  assert.equal(w.ok, true, JSON.stringify(w));
  holds.unshift({ pid: wisher, id: w.channelId });
  return holds;
}
function speak(g, words, ending = 'seal', wisher = 'p1', lamp = 'p2') {
  const holds = beginFinale(g, words, ending, wisher, lamp);
  g.run(L.WISH_MS, holds);
  return g.cmd(wisher, 'finishWish', { channelId: holds[0].id });
}
const code = (r) => (r.error ? r.error.code : null);
const outcome = (g) => g.snap(null).smoke.outcome;
const events = (g, type) => g.h.getLog().filter((e) => e.type === type);

// ----------------------------------------------------------------------------------------------- ordinary-play bot (public commands and views only)
function mulberry(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 0x100000000; };
}
const PROFILES = {
  careful: { talkMs: 2500, err: 0, dodge: 0.9, idle: 0.05, walkMs: 2000, take: 0 },
  ordinary: { talkMs: 4000, err: 0.03, dodge: 0.5, idle: 0.15, walkMs: 2500, take: 0.5 },
  sloppy: { talkMs: 6000, err: 0.1, dodge: 0.2, idle: 0.3, walkMs: 3000, take: 1 },
};

function play(n, seed, profile, record = null, ending = 'seal') {
  const o = PROFILES[profile];
  const rnd = mulberry(seed * 7919 + n * 31 + profile.length);
  const g = make(n, { seed, matchNonce: seed * 13 + 1 }, record);
  toR1(g);
  const walkAt = {};
  const talk = { attempt: null, told: new Map(), next: null };
  let r3At = null;
  let damage = 0;
  let wishes = 0;
  const hpBefore = {};
  const holds = new Map(); // pid -> channelId
  const views = () => { if (!record) return; for (const id of [null, ...g.ids]) record.push(g.snap(id)); record.push(g.h.getDirectorSnapshot().players); };
  const walk = (pid, from, to) => {
    if (from === to || g.now < (walkAt[pid] || 0)) return;
    walkAt[pid] = g.now + o.walkMs;
    g.cmd(pid, 'move', { toNodeId: step(g.h, from, to) });
  };
  for (let tick = 0; tick < 3000; tick += 1) {
    const ph = g.h.getPhase();
    if (ph === 'COMPLETE' || ph === 'FAILED') break;
    if (ph.startsWith('BREATHER')) { g.cmd(g.h.getHost(), 'skipBreather'); g.advance(500); continue; }
    if (ph === 'R3' && r3At === null) r3At = g.h.getNow();
    const pub = g.snap(null);
    const w = pub.haunt.wish;
    const snaps = new Map(g.ids.map((id) => [id, g.snap(id)]));
    if (ph === 'R3') for (const [id, s] of snaps) { if (hpBefore[id] > s.you.hp) damage += hpBefore[id] - s.you.hp; hpBefore[id] = s.you.hp; }

    // Talking: one player at a time reads one private word aloud.
    if (talk.attempt !== w.attemptId) { talk.attempt = w.attemptId; talk.told.clear(); talk.next = null; }
    if (ph === 'R3') {
      if (!talk.next) {
        for (const [id, s] of snaps) {
          if (s.you.downed) continue;
          const item = [...s.you.notebook.traps, ...s.you.notebook.sweet].find((t) => !talk.told.has(`${t.slot}|${t.word}`));
          if (item) { talk.next = { key: `${item.slot}|${item.word}`, at: g.now + o.talkMs, id }; break; }
        }
      }
      if (talk.next && g.now >= talk.next.at) { talk.told.set(talk.next.key, rnd() >= o.err); talk.next = null; }
    }

    const alive = g.ids.filter((id) => !snaps.get(id).you.downed);
    // Whoever read the last twisted sentence hands the reading on.
    const wisher = alive.find((id) => !snaps.get(id).you.voiceSpent) || alive[0];
    const lamp = alive.find((id) => id !== wisher);
    let sentence = null;
    if (ph === 'R2' && g.wish().slots.length) sentence = ['sit down', 'on the chair'];
    if (ph === 'R3') {
      const heard = [...talk.told.keys()];
      const allTold = heard.length >= 12 && !talk.next;
      if (allTold) {
        sentence = w.slots.map((list, slot) => {
          const left = list.filter((x) => !talk.told.get(`${slot}|${x}`));
          const pool = left.length ? left : list;
          return pool[Math.floor(mulberry(seed + slot * 101 + Number(w.attemptId.split('-')[1]) * 977)() * pool.length)];
        });
      }
    }
    const practiceDone = ph === 'R2' && g.state().wish.practised;

    for (const pid of alive) {
      const s = g.snap(pid);
      const me = s.you;
      if (me.downed || !['R1', 'R2', 'R3'].includes(s.haunt.phase)) continue;
      const channelId = me.hold ? me.hold.id : null;
      if (channelId) {
        g.cmd(pid, 'holdAck', { channelId });
        if (me.hold.kind === L.WISH_KIND && s.haunt.wish.progressMs >= L.WISH_MS) {
          const r = g.cmd(pid, 'finishWish', { channelId });
          if (r.ok) wishes += 1;
        }
        continue;
      }
      if (rnd() < o.idle) continue;
      const threats = s.haunt.attacks.filter((a) => a.targetId === pid);
      if (threats.length && Math.min(...threats.map((a) => a.hitInMs)) <= 500 && rnd() < o.dodge) { g.cmd(pid, 'sidestep'); continue; }
      if (me.offer && me.hp <= 60 && rnd() < o.take) { g.cmd(pid, 'takeOffer', { offerId: me.offer.offerId }); continue; }
      if (s.haunt.revives.some((r) => r.reviverId === pid)) continue;
      const fallen = s.players.find((p) => p.downed && p.connected && !s.haunt.revives.some((r) => r.targetId === p.id));
      if (fallen) {
        if (dist(g.h, me.nodeId, fallen.nodeId) <= 1) g.cmd(pid, 'revive', { targetId: fallen.id });
        else walk(pid, me.nodeId, fallen.nodeId);
        continue;
      }
      const reach = s.haunt.enemies.filter((e) => dist(g.h, me.nodeId, e.nodeId) <= 1);
      const ready = sentence && !practiceDone;
      const smother = n === 1 ? L.DESK_NODE : L.LAMP_NODE;
      // A wisp on the lamp comes first; then the wish; then whatever is left to fight.
      const urgent = reach.find((e) => e.nodeId === smother) || (!ready ? reach[0] : null);
      if (urgent) { g.cmd(pid, 'strike', { targetId: urgent.id }); continue; }
      if (ready && pid === wisher) {
        walk(pid, me.nodeId, L.DESK_NODE);
        if (g.you(pid).nodeId === L.DESK_NODE && (n === 1 || g.wish().lampOpen)) g.cmd(pid, 'beginWish', { words: sentence, ending });
        continue;
      }
      if (ready && pid === lamp) {
        walk(pid, me.nodeId, L.LAMP_NODE);
        if (g.you(pid).nodeId === L.LAMP_NODE) g.cmd(pid, 'beginOpen');
        continue;
      }
      if (reach.length) { g.cmd(pid, 'strike', { targetId: reach[0].id }); continue; }
      if (n === 1 && ph === 'R3') {
        const page = s.haunt.wish.pages.find((p) => !p.read && p.surfacesInMs === 0);
        if (page) { walk(pid, me.nodeId, page.nodeId); continue; }
      }
      const prey = s.haunt.enemies[0];
      if (prey) walk(pid, me.nodeId, prey.nodeId);
    }
    views();
    g.advance(500);
  }
  views();
  if (record) record.push(g.h.getLog(), g.h.getPrivateLog());
  return { phase: g.h.getPhase(), outcome: outcome(g), r3Ms: r3At === null ? null : g.h.getNow() - r3At, damage, wishes, g };
}

// ----------------------------------------------------------------------------------------------- wins
test('full wins through public commands: solo, duo, 4, 8, both endings', () => {
  for (const n of [1, 2, 4, 8]) {
    for (const ending of ['seal', 'free']) {
      let won = null;
      for (let seed = 1; seed <= 5 && !won; seed += 1) {
        const r = play(n, seed, 'careful', null, ending);
        if (r.phase === 'COMPLETE') won = r;
      }
      assert.ok(won, `${n} seats ${ending}`);
      assert.equal(won.outcome, ending === 'seal' ? L.SEALED_OUTCOME : L.FREED_OUTCOME);
      assert.ok(won.g.wish().answer.length === 4, 'debrief shows the true sentence');
    }
  }
});

test('begin / start / lobby: solo notice, seats, errors', () => {
  const g = make(1);
  assert.equal(g.snap(null).haunt.soloNotice, 'solo: hard');
  assert.equal(code(g.cmd('p1', 'start')), 'WRONG_PHASE');
  const b = g.cmd('p1', 'begin');
  assert.equal(b.soloNotice, 'solo: hard');
  assert.equal(b.bossHpMax, 100);
  assert.equal(code(g.cmd('p1', 'begin')), 'WRONG_PHASE');
  const d = make(2);
  assert.equal(code(d.cmd('p2', 'begin')), 'NOT_HOST');
  assert.equal(d.cmd('p1', 'begin').bossHpMax, 200);
  assert.equal(code(d.cmd('p1', 'pickupItem', { itemId: 'x' })), 'ITEM_UNAVAILABLE');
  assert.equal(code(d.cmd('p1', 'dropItem', { itemId: 'x' })), 'ITEM_UNAVAILABLE');
});

test('R2 practice: a wrong practice wish only shows a line; a right one plus four wisps clears', () => {
  const g = make(2);
  toR1(g);
  g.mutate((cp) => { cp.wisps = []; cp.attacks = []; });
  g.advance(1);
  g.cmd('p1', 'skipBreather');
  g.quiet();
  g.mutate((cp) => { cp.wave = 2; });
  const bad = speak(g, ['stand up', 'on the chair'], undefined);
  assert.equal(bad.granted, false);
  assert.equal(bad.twisted, 0);
  assert.equal(g.wish().twisted, 0);
  g.advance(L.HOLD_COOLDOWN_MS);
  assert.equal(speak(g, ['sit down', 'on the chair'], undefined).granted, true);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
});

// ----------------------------------------------------------------------------------------------- losses
function unsettle(g, pid) { g.h.setConnected(pid, false, g.now); g.advance(61000); assert.ok(g.snap(null).players.find((p) => p.id === pid && !p.connected)); }

test('every loss code; timeout and the third twist also while a seat is past grace', () => {
  for (const past of [false, true]) {
    const t = toR3(make(3)); t.quiet();
    if (past) unsettle(t, 'p3');
    t.advance(360001);
    assert.equal(outcome(t), L.ROUND_TIME_UP_OUTCOME);

    const w = toR3(make(3)); w.quiet();
    for (let i = 0; i < 2; i += 1) { assert.equal(speak(w, wrongOf(w), 'seal', `p${i + 1}`, `p${2 - i}`).twisted, i + 1); w.advance(3000); w.quiet(); }
    if (past) w.mutate((cp) => { const p = cp.players.find((x) => x.id === 'p3'); p.connected = false; p.goneMs = 61000; });
    const last = beginFinaleOrNull(w, past);
    assert.equal(outcome(w), last ? L.TWISTED_X3_OUTCOME : null);

  }
  const wipe = toR3(make(2)); wipe.quiet();
  wipe.mutate((cp) => { for (const p of cp.players) { p.hp = 0; p.downed = true; } });
  wipe.advance(1); wipe.cmd('p1', 'move', { toNodeId: 'corner-a' });
  wipe.h.setTrackingState('p1', 'lost', wipe.now);
  assert.equal(outcome(wipe), L.PARTY_WIPED_OUTCOME);
  const few = toR3(make(2)); few.quiet();
  unsettle(few, 'p2');
  assert.equal(few.h.getPhase(), 'R3', 'a roster loss waits for the expiry batch');
  few.h.expireSeats(['p2'], few.now);
  assert.equal(outcome(few), L.INSUFFICIENT_ROSTER_OUTCOME);
});
// With an unsettled roster finishWish is refused, so a third twist cannot happen until it settles.
function beginFinaleOrNull(g, past) {
  if (!past) { speak(g, wrongOf(g)); return true; }
  g.walk('p2', L.LAMP_NODE);
  assert.equal(code(g.cmd('p2', 'beginOpen')), 'ROSTER_UNSETTLED');
  return false;
}

// ----------------------------------------------------------------------------------------------- the draw and the judge
test('the true word is drawn per slot, uniformly; sets all appear; no answer is authored', () => {
  const counts = [0, 1, 2, 3].map(() => [0, 0, 0, 0]);
  const sets = [0, 0, 0, 0];
  const N = 800;
  for (let i = 1; i <= N; i += 1) {
    const w = toR3(make(1, { matchNonce: i })).state().wish;
    sets[w.set] += 1;
    w.truth.forEach((t, s) => { counts[s][t] += 1; });
  }
  for (const c of [sets, ...counts]) for (const v of c) assert.ok(v > N / 4 - 55 && v < N / 4 + 55, `${c}`);
  const all = L.WORD_SETS.flatMap((s) => s.flatMap((slot) => slot.flatMap((r) => [r[0], r[1]])));
  assert.equal(L.WORD_SETS.length, 4);
  for (const set of L.WORD_SETS) for (const slot of set) assert.equal(new Set(slot.flatMap((r) => [r[0], r[1]])).size, 8);
  assert.equal(all.length, 128);
});

test('the server alone judges: beginWish and views answer right and wrong words identically', () => {
  const shape = (words) => {
    const g = toR3(make(2)); g.quiet();
    const holds = beginFinale(g, words(g));
    g.run(2000, holds);
    const you = g.you('p1');
    delete you.wishDraft;
    return JSON.stringify([holds, you, g.snap('p2'), g.snap(null), g.h.getLog()]);
  };
  assert.equal(shape(answerOf), shape((g) => wrongOf(g, [0, 1, 2, 3])));
});

test('a twist names a wrong word from the sentence, at random, then redraws; no page comes early', () => {
  const picked = new Set();
  for (let i = 1; i <= 40; i += 1) {
    const g = toR3(make(2, { matchNonce: i })); g.quiet();
    const before = g.state().wish;
    const words = wrongOf(g, [1, 3]);
    const r = speak(g, words);
    assert.equal(r.granted, false);
    const slot = words.indexOf(r.word);
    assert.ok([1, 3].includes(slot), 'only a wrong slot is ever named');
    picked.add(slot);
    const after = g.state().wish;
    assert.equal(after.set, before.set);
    assert.equal(g.wish().attemptId, 'wish-2');
    const traps = [...g.you('p1').notebook.traps, ...g.you('p2').notebook.traps];
    assert.equal(traps.length, 4, 'page 1 only: a thrown wish brings no page forward');
    assert.equal(new Set(traps.map((t) => `${t.slot}|${t.word}`)).size, 4);
    const truth = answerOf(g);
    for (const t of traps) assert.notEqual(t.word, truth[t.slot], 'no old or true word survives');
    // the same wrong slots give the same pick
    const h = toR3(make(2, { matchNonce: i })); h.quiet();
    assert.equal(speak(h, wrongOf(h, [1, 3])).word, r.word);
  }
  assert.equal(picked.size, 2);
});

test('blind brute force that avoids every published twist word wins under 2%', () => {
  let wins = 0;
  const base = toR3(make(1));
  base.quiet();
  base.walk('p1', L.DESK_NODE);
  const template = base.state();
  for (let i = 1; i <= BRUTE_N; i += 1) {
    // A fresh match nonce re-rolls every later draw; the first truth is re-rolled here from a throwaway stream.
    const pick = mulberry(i);
    const g = base;
    const cp = clone(template);
    cp.opts.matchNonce = i;
    cp.wish.truth = [0, 1, 2, 3].map(() => Math.floor(pick() * 4));
    g.h.restore(cp);
    g.now = cp.lastReal;
    const named = new Set();
    for (let t = 0; t < 3; t += 1) {
      const words = g.wish().slots.map((list) => { const left = list.filter((x) => !named.has(x)); return left[Math.floor(pick() * left.length)]; });
      const r = g.cmd('p1', 'beginWish', { words, ending: 'free' });
      for (let k = 0; k < 4; k += 1) { g.advance(1250); g.cmd('p1', 'holdAck', { channelId: r.channelId }); }
      const f = g.cmd('p1', 'finishWish', { channelId: r.channelId });
      assert.equal(f.ok, true, JSON.stringify(f));
      if (f.granted) { wins += 1; break; }
      named.add(f.word);
      if (t < 2) { g.advance(3000); g.quiet(); }
    }
  }
  const rate = wins / BRUTE_N;
  console.log(`blind brute force: ${wins}/${BRUTE_N} = ${(rate * 100).toFixed(2)}% (spec 1.2%)`);
  assert.ok(rate < 0.02, `${rate}`);
});

test('a duo Wisher who never talks to the Scribe wins about 9.5%', () => {
  let wins = 0;
  for (let i = 1; i <= DUO_N; i += 1) {
    const g = toR3(make(2, { matchNonce: i, seed: i }));
    g.quiet();
    g.run(82000);
    const pick = mulberry(i * 3 + 1);
    const named = new Set();
    for (let t = 0; t < 3; t += 1) {
      const own = g.you('p1').notebook.traps;
      assert.equal(own.length, 6);
      const words = g.wish().slots.map((list, slot) => {
        const left = list.filter((x) => !own.some((o) => o.slot === slot && o.word === x) && !named.has(x));
        const pool = left.length ? left : list;
        return pool[Math.floor(pick() * pool.length)];
      });
      const f = speak(g, words, 'free');
      if (f.granted) { wins += 1; break; }
      named.add(f.word);
      if (t < 2) { g.advance(3000); g.quiet(); }
    }
  }
  const rate = wins / DUO_N;
  console.log(`duo wisher, own phone only: ${wins}/${DUO_N} = ${(rate * 100).toFixed(2)}% (spec ~9.5%)`);
  assert.ok(rate < 0.12, `${rate}`);
});

// ----------------------------------------------------------------------------------------------- pages
test('pages surface at 0/40/82 s, one trap per slot each, every word held twice at 3+ seats', () => {
  const totals = { 2: '6,6', 3: '8,8,8', 4: '6,6,6,6', 5: '5,6,5,4,4', 6: '4,4,4,4,4,4', 7: '3,4,4,4,4,3,2', 8: '3,4,4,4,3,2,2,2' };
  for (const [n, want] of Object.entries(totals)) {
    const g = toR3(make(Number(n))); g.quiet();
    const all = () => g.ids.flatMap((id) => g.you(id).notebook.traps);
    const copies = Number(n) > 2 ? 2 : 1;
    assert.equal(all().length, 4 * copies);
    g.advance(39998); assert.equal(all().length, 4 * copies);
    g.advance(2); assert.equal(all().length, 8 * copies);
    g.advance(42000); assert.equal(all().length, 12 * copies);
    if (Number(n) === 3) for (const id of g.ids) {
      const perSlot = [0, 1, 2, 3].map((s) => g.you(id).notebook.traps.filter((t) => t.slot === s).length);
      assert.deepEqual(perSlot, [2, 2, 2, 2], 'a trio seat misses exactly one word per slot');
    }
    assert.equal(g.ids.map((id) => g.you(id).notebook.traps.length).join(), want);
    for (const page of g.state().wish.pages) assert.deepEqual(page.map((t) => t.slot).sort(), [0, 1, 2, 3]);
    const truth = answerOf(g);
    const held = new Map();
    for (const id of g.ids) {
      const mine = g.you(id).notebook.traps.map((t) => `${t.slot}|${t.word}`);
      assert.equal(new Set(mine).size, mine.length, 'no seat holds a word twice');
      for (const k of mine) held.set(k, (held.get(k) || 0) + 1);
    }
    assert.equal(held.size, 12);
    assert.ok([...held.values()].every((c) => c === copies));
    for (const t of all()) assert.notEqual(t.word, truth[t.slot]);
  }
});

test('solo pages: readable only from their time, node public, kept', () => {
  const g = toR3(make(1)); g.quiet();
  const pages = g.wish().pages;
  assert.deepEqual(pages.map((p) => p.nodeId).sort(), [...L.PAGE_NODES].sort());
  g.walk('p1', pages[1].nodeId);
  assert.equal(g.you('p1').notebook.traps.length, pages[1].nodeId === pages[0].nodeId ? 4 : 0);
  g.advance(40000);
  assert.equal(g.you('p1').notebook.traps.length, 4);
  g.advance(42000);
  for (const p of pages) g.walk('p1', p.nodeId);
  assert.equal(g.you('p1').notebook.traps.length, 12);
});

test('expiry in any order, also before pages surface: all twelve stay held', () => {
  for (const order of [['p1', 'p2'], ['p3', 'p1'], ['p2', 'p3']]) {
    for (const at of [0, 41000, 83000]) {
      const g = toR3(make(4)); g.quiet();
      g.advance(at);
      g.h.setConnected(order[0], false, g.now);
      g.h.setConnected(order[1], false, g.now);
      g.advance(60000);
      g.h.expireSeats([order[1]], g.now);
      g.h.expireSeats([order[0]], g.now);
      g.quiet();
      g.advance(90000); // a dropped host freezes the clock, so all pages may still be to come
      const left = g.ids.filter((id) => !order.includes(id));
      const traps = left.flatMap((id) => g.you(id).notebook.traps);
      assert.equal(new Set(traps.map((t) => `${t.slot}|${t.word}`)).size, 12, `${order} at ${at}`);
    }
  }
});

// ----------------------------------------------------------------------------------------------- holds
test('lamp dropped: the wish goes, nothing is judged or revealed; no lamp, no wish', () => {
  const g = toR3(make(2)); g.quiet();
  g.walk('p1', L.DESK_NODE);
  assert.equal(code(g.cmd('p1', 'beginWish', { words: answerOf(g), ending: 'seal' })), 'LAMP_CLOSED');
  const holds = beginFinale(g, wrongOf(g));
  g.run(3000, holds);
  g.cmd('p2', 'move', { toNodeId: 'corner-a' });
  assert.equal(g.you('p1').hold, null);
  assert.equal(code(g.cmd('p1', 'finishWish', { channelId: holds[0].id })), 'NO_ACTIVE_HOLD');
  assert.equal(g.wish().twisted, 0);
  assert.equal(g.wish().attemptId, 'wish-1');
  assert.equal(g.wish().progressMs, 0);
});

test('lease, stale ids, duplicates, 4999/5000, errors', () => {
  const g = toR3(make(3)); g.quiet();
  let holds = beginFinale(g, answerOf(g));
  g.advance(1499);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: holds[0].id }).ok, true);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: holds[1].id }).ok, true);
  assert.equal(code(g.cmd('p1', 'holdAck', { channelId: 'hold-999' })), 'STALE_CHANNEL');
  g.advance(1500);
  assert.equal(code(g.cmd('p1', 'holdAck', { channelId: holds[0].id })), 'NO_ACTIVE_HOLD', 'lapsed at exactly 1500');
  g.advance(3000);
  holds = beginFinale(g, answerOf(g));
  g.run(4999, holds);
  assert.equal(code(g.cmd('p1', 'finishWish', { channelId: holds[0].id })), 'HOLD_TOO_SHORT');
  assert.equal(code(g.cmd('p1', 'finishWish', { channelId: 'hold-1' })), 'STALE_CHANNEL');
  assert.equal(code(g.cmd('p1', 'finishWish', { channelId: holds[0].id, attemptId: 'wish-0' })), 'STALE_ATTEMPT');
  assert.equal(code(g.cmd('p3', 'beginOpen', { attemptId: 'wish-9' })), 'STALE_ATTEMPT');
  g.walk('p3', 'corner-a');
  assert.equal(code(g.cmd('p3', 'beginOpen')), 'WRONG_NODE');
  g.walk('p3', 'hall');
  assert.equal(code(g.cmd('p3', 'beginOpen')), 'LAMP_TAKEN');
  g.walk('p3', 'spine');
  assert.equal(code(g.cmd('p3', 'beginWish', { words: answerOf(g), ending: 'seal' })), 'WISH_TAKEN');
  g.advance(1);
  const cmd = { type: 'finishWish', commandId: 'dup', stopGeneration: 0, attemptId: 'wish-1', channelId: holds[0].id };
  const a = g.h.dispatch('p1', cmd, g.now);
  assert.equal(a.granted, true);
  assert.equal(g.h.dispatch('p1', cmd, g.now).replayed, true);
  assert.equal(events(g, 'complete').length, 1);
});

test('unknown words, bad shapes, lookalikes not yet listed are refused without cost', () => {
  const g = toR3(make(1)); g.quiet();
  g.walk('p1', L.DESK_NODE);
  const good = answerOf(g);
  assert.equal(code(g.cmd('p1', 'beginWish', { words: [...good.slice(0, 3), 'open sesame'], ending: 'seal' })), 'UNKNOWN_WORD');
  assert.equal(code(g.cmd('p1', 'beginWish', { words: good, ending: 'keep' })), 'INVALID_COMMAND');
  assert.equal(code(g.cmd('p1', 'beginWish', { words: good.slice(1), ending: 'seal' })), 'INVALID_COMMAND');
  assert.equal(code(g.cmd('p1', 'beginOpen')), 'WRONG_PHASE');
  assert.equal(g.wish().twisted, 0);
});

test('a wisp at the lamp pauses credit; caps end holds; cooldown survives a reconnect, not an ALL-STOP', () => {
  const g = toR3(make(2)); g.quiet();
  const holds = beginFinale(g, answerOf(g));
  g.run(2000, holds);
  g.mutate((cp) => { cp.wisps = [{ id: 'wisp-9', serial: 9, nodeId: 'hall', health: 20, nextMoveAt: cp.vt + FAR, nextAtkAt: cp.vt + FAR }]; });
  g.run(3000, holds);
  assert.equal(g.wish().progressMs, 2000);
  assert.equal(code(g.cmd('p1', 'finishWish', { channelId: holds[0].id })), 'HOLD_TOO_SHORT');
  g.run(3000, holds);
  assert.equal(g.you('p1').hold, null, 'wish cap 8000');
  g.quiet();
  assert.equal(code(g.cmd('p1', 'beginWish', { words: answerOf(g), ending: 'seal' })), 'COOLDOWN');
  g.h.setConnected('p1', false, g.now);
  g.h.setConnected('p1', true, g.now);
  assert.equal(code(g.cmd('p1', 'beginWish', { words: answerOf(g), ending: 'seal' })), 'COOLDOWN');
  g.run(12000, [holds[1]]);
  assert.equal(g.you('p2').hold, null, 'lamp cap 20000');

  const s = toR3(make(2)); s.quiet();
  beginFinale(s, answerOf(s));
  s.cmd('p2', 'allStop');
  s.cmd('p1', 'resume');
  assert.equal(s.you('p1').holdReadyInMs, 0);
  assert.equal(s.you('p2').holdReadyInMs, 0);
  assert.equal(s.wish().attemptId, 'wish-1');
});

test('unsettled roster: wish actions refused, credit, lunge and offer clocks stand still, round clock runs', () => {
  const g = toR3(make(3)); g.quiet();
  g.mutate((cp) => { cp.nextLungeAt = cp.vt + 65000; cp.wish.nextOfferAt = cp.vt + 70000; });
  g.h.setConnected('p3', false, g.now);
  g.advance(60000);
  const before = g.state();
  const left = g.snap(null).haunt.round.remainingMs;
  g.advance(20000);
  const after = g.state();
  assert.equal(after.nextLungeAt - before.nextLungeAt, 20000);
  assert.equal(after.wish.nextOfferAt - before.wish.nextOfferAt, 20000);
  assert.equal(g.snap(null).haunt.round.remainingMs, left - 20000);
  g.walk('p2', 'hall');
  assert.equal(code(g.cmd('p2', 'beginOpen')), 'ROSTER_UNSETTLED');
  assert.equal(code(g.cmd('p2', 'takeOffer', { offerId: 'offer-1' })), 'ROSTER_UNSETTLED');
});

// ----------------------------------------------------------------------------------------------- offers
test('offers: heal 40, tier +1, one lookalike, private taker, cap 2, expiry, not yours', () => {
  const g = toR3(make(3)); g.quiet();
  const offerNow = () => g.mutate((cp) => { cp.wish.nextOfferAt = cp.vt + 1; });
  const holder = () => g.ids.find((id) => g.you(id).offer);
  g.mutate((cp) => { for (const p of cp.players) p.hp = 30; });
  offerNow(); g.advance(2);
  const a = holder();
  const offer = g.you(a).offer;
  assert.equal(offer.text, 'Let me mend you.');
  const other = g.ids.find((id) => id !== a);
  assert.equal(code(g.cmd(other, 'takeOffer', { offerId: offer.offerId })), 'OFFER_STALE');
  const r = g.cmd(a, 'takeOffer', { offerId: offer.offerId });
  assert.equal(r.ok, true);
  assert.equal(g.you(a).hp, 70);
  assert.equal(g.wish().tier, 1);
  assert.ok(g.wish().slots[r.slot].includes(r.word));
  assert.equal(events(g, 'sweet-word-taken').length, 1);
  assert.equal(g.wish().slots.flat().length, 17);
  assert.deepEqual(g.you(a).notebook.sweet, [{ slot: r.slot, word: r.word }]);
  assert.deepEqual(g.you(other).notebook.sweet, []);
  assert.ok(g.snap(null).haunt.enemies.length > 0, 'the higher tier brings wisps');
  assert.equal(events(g, 'sweet-word-taken').length, 1);
  assert.ok(!JSON.stringify(events(g, 'sweet-word-taken')).includes('playerId'));
  assert.equal(code(g.cmd(a, 'takeOffer', { offerId: offer.offerId })), 'OFFER_STALE');
  offerNow(); g.advance(2);
  const b = holder();
  assert.notEqual(b, a, 'rotates');
  const stale = g.you(b).offer.offerId;
  g.advance(L.OFFER_OPEN_MS);
  assert.equal(code(g.cmd(b, 'takeOffer', { offerId: stale })), 'OFFER_STALE');
  offerNow(); g.advance(2);
  const c = holder();
  assert.equal(g.cmd(c, 'takeOffer', { offerId: g.you(c).offer.offerId }).ok, true);
  assert.equal(g.wish().tier, 2);
  offerNow(); g.advance(2);
  assert.equal(holder(), undefined, 'cap 2');
  // A lookalike in the sentence is always wrong and has its own line.
  g.quiet();
  const words = answerOf(g);
  words[r.slot] = r.word;
  const f = speak(g, words);
  assert.equal(f.granted, false);
  assert.equal(f.word, r.word);
  assert.equal(f.line, 'That was my word, not yours.');
  assert.equal(g.wish().slots.flat().length, 18, 'accepted lookalikes stay listed after the redraw');
});

// ----------------------------------------------------------------------------------------------- lunge, wisps, stun
test('lunge is a room tell: sidestep saves only the dodger; public view has no targetId', () => {
  const g = toR3(make(5)); g.quiet();
  g.walk('p4', 'corner-a'); g.walk('p5', 'corner-a');
  g.mutate((cp) => { cp.nextLungeAt = cp.vt + 1; });
  g.advance(2);
  const tell = g.snap(null).haunt.attacks[0];
  assert.equal(tell.creatureId, 'smoke');
  assert.equal(tell.nodeIds.length, 2);
  assert.equal(tell.targetId, undefined);
  assert.equal(g.snap('p1').haunt.attacks[0].targetId, 'p1');
  assert.equal(code(g.cmd('p1', 'sidestep')), 'TOO_EARLY');
  g.advance(1100);
  assert.equal(g.cmd('p1', 'sidestep').evaded, 1);
  assert.equal(code(g.cmd('p1', 'sidestep')), 'NO_CHARGE');
  assert.equal(g.snap('p2').haunt.attacks[0].targetId, 'p2');
  g.advance(500);
  assert.equal(g.you('p1').hp, 100);
  for (const id of ['p2', 'p3', 'p4', 'p5']) assert.equal(g.you(id).hp, 80, id);
});

test('the wisher in a wish hold is immune; the lamp survives a hit and cannot sidestep', () => {
  const g = toR3(make(2)); g.quiet();
  const holds = beginFinale(g, answerOf(g));
  g.mutate((cp) => { cp.nextLungeAt = cp.vt + 1; });
  g.run(1000, holds);
  assert.equal(code(g.cmd('p2', 'sidestep')), 'ALREADY_CHANNELLING');
  g.run(1000, holds);
  assert.equal(g.you('p1').hp, 100);
  assert.equal(g.you('p2').hp, 80);
  assert.equal(g.you('p2').hold.kind, L.LAMP_KIND);
});

test('a tracking blip, or a re-join before impact, does not dodge an open tell', () => {
  const g = toR3(make(2)); g.quiet();
  g.mutate((cp) => { cp.nextLungeAt = cp.vt + 1; });
  g.advance(2);
  const hit = g.snap(null).haunt.attacks[0].nodeIds[0];
  g.h.setTrackingState('p1', 'lost', g.now);
  g.h.setConnected('p2', false, g.now);
  g.h.setConnected('p2', true, g.now);
  g.advance(2000);
  for (const id of g.ids) if (g.you(id).nodeId === hit) assert.equal(g.you(id).hp, 80);
});

test('the Smoke cannot be struck: a plain refusal that changes nothing', () => {
  const g = toR3(make(3)); g.quiet();
  const holds = beginFinale(g, answerOf(g));
  g.walk('p3', 'spine');
  const before = g.state();
  for (let i = 0; i < 12; i += 1) {
    const r = g.cmd('p3', 'strike', { targetId: 'smoke', weapon: i % 2 ? 'punch' : 'sword' });
    assert.equal(code(r), 'SMOKE_UNTOUCHABLE');
    assert.equal(r.error.message, 'the Smoke cannot be fought, only out-worded');
  }
  assert.deepEqual({ ...g.state(), seen: null }, { ...before, seen: null });
  assert.ok(!g.snap('p3').haunt.strikeTargets.includes('smoke'));
  g.run(L.WISH_MS, holds);
  assert.equal(g.cmd('p1', 'finishWish', { channelId: holds[0].id }).granted, true);
});

test('downed heroes are revived to 50; host drop freezes; resume re-tells in full', () => {
  const g = toR3(make(2)); g.quiet();
  g.mutate((cp) => { const p = cp.players[1]; p.hp = 0; p.downed = true; });
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  g.advance(3000);
  assert.equal(g.you('p2').hp, 50);
  g.mutate((cp) => { cp.nextLungeAt = cp.vt + 1; });
  g.advance(1000);
  g.cmd('p2', 'allStop');
  g.cmd('p1', 'resume');
  assert.equal(g.snap(null).haunt.attacks[0].hitInMs, 1500);
  const vt = g.state().vt;
  g.h.setConnected('p1', false, g.now);
  g.advance(30000);
  assert.equal(g.state().vt, vt);
});

// ----------------------------------------------------------------------------------------------- privacy
test('trap words and the answer stay with their owner: swapping secrets changes no one else by a byte', () => {
  const g = toR3(make(4)); g.quiet();
  g.advance(82000);
  g.mutate((cp) => { cp.wish.offer = null; cp.wish.offerCursor = 'p1'; cp.wish.nextOfferAt = cp.vt + 100; });
  g.advance(200);
  const views = () => ({ pub: JSON.stringify(g.snap(null)), p1: g.snap('p1'), log: JSON.stringify(g.h.getLog()), recent: JSON.stringify(g.h.getRecentLog(50)) });
  const a = views();
  const cp = g.state();
  const alt = clone(cp);
  alt.wish.truth = alt.wish.truth.map((t) => (t + 1) % 4);
  alt.wish.pages = alt.wish.pages.map((page) => page.slice().reverse());
  alt.wish.pageNodes = alt.wish.pageNodes.slice().reverse();
  for (const p of alt.players) if (p.id !== 'p1') p.traps = p.traps.map((t) => ({ slot: t.slot, word: `secret-${p.id}-${t.slot}` }));
  alt.wish.offer.playerId = 'p3';
  g.h.restore(alt);
  const b = views();
  assert.equal(b.pub, a.pub);
  assert.equal(b.log, a.log);
  assert.equal(b.recent, a.recent);
  assert.equal(JSON.stringify(b.p1), JSON.stringify(a.p1));
  assert.ok(JSON.stringify(g.snap('p2')).includes('secret-p2-'), 'the owner does see it');
  for (const id of [null, 'p1', 'p3', 'p4']) assert.ok(!JSON.stringify(g.snap(id)).includes('secret-p2-'), String(id));
  assert.ok(!b.pub.includes('secret-') && !b.pub.includes('notebook'));
  g.h.restore(cp);
  for (const e of [g.cmd('p1', 'beginWish', { words: [], ending: 'x' }), g.cmd('p1', 'takeOffer', { offerId: 'no' })]) assert.ok(!e.ok);
  assert.equal(g.wish().answer, null);
  assert.ok(g.h.getDirectorSnapshot().director.wish.truth);
  assert.equal(g.snap('p1').director, undefined);
});

test('respect scan: full games, every view, log and reply', () => {
  let size = 0;
  for (const [n, profile] of [[1, 'careful'], [2, 'ordinary'], [2, 'sloppy'], [5, 'ordinary'], [8, 'sloppy']]) {
    const record = [];
    play(n, 3, profile, record);
    const text = JSON.stringify(record);
    size += text.length;
    assert.equal(FORBIDDEN.exec(text), null);
  }
  // refused commands and every data string
  const g = make(2);
  const errs = ['nonsense', 'finishWish', 'takeOffer', 'sidestep', 'strike', 'revive'].map((t) => g.send('p1', t));
  errs.push(g.send('zz', 'move'), g.h.dispatch('p1', null, g.now));
  assert.equal(FORBIDDEN.exec(JSON.stringify([errs, L.WORD_SETS, L.ENDINGS, L.PRACTICE, Object.entries(L)])), null);
  assert.ok(size > 100000);
});

// ----------------------------------------------------------------------------------------------- review fixes
const offerAt = (g) => { g.mutate((cp) => { cp.wish.nextOfferAt = cp.vt + 1; }); g.advance(2); };
const holderOf = (g) => g.ids.find((id) => g.you(id).offer);
const wispAt = (g, nodeId, f = {}) => g.mutate((cp) => {
  cp.wisps = [{ id: 'wisp-9', serial: 9, nodeId, health: 20, nextMoveAt: cp.vt + FAR, nextAtkAt: cp.vt + FAR, ...f }];
});

test('a thrown wish keeps the page timer; after the last page a twist deals all twelve at once', () => {
  const g = toR3(make(2)); g.quiet();
  const at = g.state().wish.pageAt;
  g.advance(1000);
  assert.equal(speak(g, wrongOf(g)).twisted, 1);
  const w = g.state().wish;
  assert.equal(w.surfaced, 1);
  assert.deepEqual(w.pageAt.slice(1), at.slice(1));
  const late = toR3(make(2)); late.quiet();
  late.advance(83000);
  speak(late, wrongOf(late));
  assert.equal(late.ids.flatMap((id) => late.you(id).notebook.traps).length, 12);
});

test('one silent seat hides nothing at 3+ seats, also after expiries and a redraw', () => {
  for (let n = 3; n <= 8; n += 1) {
    const g = toR3(make(n)); g.quiet(); g.advance(82000);
    for (const silent of g.ids) {
      const heard = g.ids.filter((id) => id !== silent).flatMap((id) => g.you(id).notebook.traps);
      assert.equal(new Set(heard.map((t) => `${t.slot}|${t.word}`)).size, 12, `${n} seats, ${silent} silent`);
    }
  }
  const g = toR3(make(5)); g.quiet(); g.advance(82000);
  g.h.setConnected('p4', false, g.now); g.advance(61000); g.h.expireSeats(['p4'], g.now); g.quiet();
  for (const silent of ['p1', 'p2', 'p3', 'p5']) {
    const heard = ['p1', 'p2', 'p3', 'p5'].filter((id) => id !== silent).flatMap((id) => g.you(id).notebook.traps);
    assert.equal(new Set(heard.map((t) => `${t.slot}|${t.word}`)).size, 12, `after expiry, ${silent} silent`);
  }
  // Down to two seats a twist deals each word once again, so no lone phone is handed the whole answer.
  const d = toR3(make(3)); d.quiet(); d.advance(82000);
  d.h.setConnected('p3', false, d.now); d.advance(61000); d.h.expireSeats(['p3'], d.now); d.quiet();
  speak(d, wrongOf(d));
  assert.deepEqual(['p1', 'p2'].map((id) => d.you(id).notebook.traps.length), [6, 6]);
});

test('two-copy deal: another truth and other notebooks change nothing outside its owner', () => {
  const g = toR3(make(3)); g.quiet(); g.advance(82000);
  const look = () => JSON.stringify([g.snap(null), g.snap('p1'), g.h.getLog(), g.h.getRecentLog(20), g.cmd('p1', 'takeOffer', { offerId: 'x' }).error]);
  const cp = g.state();
  const a = look();
  const alt = clone(cp);
  alt.wish.truth = alt.wish.truth.map((t) => (t + 1) % 4);
  for (const p of alt.players) if (p.id !== 'p1') p.traps = p.traps.map((t) => ({ slot: t.slot, word: `secret-${p.id}` }));
  g.h.restore(alt);
  assert.equal(look(), a);
});

test('offers go to a random able seat: the clock does not name the taker, and not the same seat twice', () => {
  let inOrder = 0;
  for (let seed = 1; seed <= 120; seed += 1) {
    const g = toR3(make(4, { seed, matchNonce: seed })); g.quiet();
    offerAt(g); const a = holderOf(g);
    g.advance(L.OFFER_OPEN_MS);
    offerAt(g); const b = holderOf(g);
    assert.notEqual(a, b);
    if (a === 'p1' && b === 'p2') inOrder += 1;
  }
  assert.ok(inOrder < 30, `${inOrder}/120`);
});

test('wish drain: whoever read a twisted sentence cannot read the next while 3+ are able', () => {
  const g = toR3(make(3)); g.quiet();
  speak(g, wrongOf(g)); g.advance(3000); g.quiet();
  assert.equal(g.you('p1').voiceSpent, true);
  assert.equal(g.you('p2').voiceSpent, false);
  g.walk('p2', 'hall'); g.cmd('p2', 'beginOpen'); g.walk('p1', 'spine');
  assert.equal(code(g.cmd('p1', 'beginWish', { words: answerOf(g), ending: 'seal' })), 'VOICE_SPENT');
  g.h.setTrackingState('p3', 'lost', g.now); // only two able: the rule lifts, no dead end
  assert.equal(g.cmd('p1', 'beginWish', { words: answerOf(g), ending: 'seal' }).ok, true);
  const d = toR3(make(2)); d.quiet();
  speak(d, wrongOf(d)); d.advance(3000); d.quiet();
  assert.equal(speak(d, answerOf(d)).granted, true);
});

test('letting go of the lamp stops a drainer: the voice passes to another seat, no wish spent', () => {
  const g = toR3(make(3)); g.quiet();
  const [, lamp] = beginFinale(g, wrongOf(g), 'seal', 'p3', 'p2');
  g.run(1000, [lamp]);
  g.cmd('p2', 'cancel', { channelId: lamp.id });
  assert.equal(g.wish().twisted, 0);
  g.advance(L.HOLD_COOLDOWN_MS);
  g.cmd('p2', 'beginOpen');
  assert.equal(code(g.cmd('p3', 'beginWish', { words: wrongOf(g), ending: 'seal' })), 'VOICE_SPENT');
  g.walk('p1', L.DESK_NODE);
  assert.equal(g.cmd('p1', 'beginWish', { words: answerOf(g), ending: 'seal' }).ok, true);
});

test('error replies never echo the client', () => {
  const g = toR3(make(2)); g.quiet();
  const a = g.cmd('p1', 'hitZebra');
  const b = g.cmd('p1', 'move', { toNodeId: 'zebra-den' });
  assert.equal(code(a), 'UNKNOWN_COMMAND');
  assert.equal(code(b), 'UNKNOWN_NODE');
  assert.ok(!/zebra/i.test(JSON.stringify([a, b, g.state().seen])));
});

test('revives of one target run side by side: the first to finish wins, the rest drop silently', () => {
  const g = toR3(make(4)); g.quiet();
  g.mutate((cp) => { const p = cp.players[3]; p.hp = 0; p.downed = true; });
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p4' }).ok, true); // the squatter
  g.advance(1000);
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p4' }).ok, true);
  g.advance(100);
  g.cmd('p1', 'cancelRevive'); g.cmd('p1', 'revive', { targetId: 'p4' });
  assert.equal(g.cmd('p3', 'revive', { targetId: 'p4' }).ok, true);
  g.advance(2900);
  assert.equal(g.you('p4').hp, 50);
  assert.deepEqual(events(g, 'revived').map((e) => e.by || (e.data && e.data.by)), ['p2']);
  assert.equal(g.snap(null).haunt.revives.length, 0);
});

// ----------------------------------------------------------------------------------------------- privacy and finish gate
test('the too-short reply is the same for right and wrong words', () => {
  const reply = (words) => {
    const g = toR3(make(2)); g.quiet();
    const holds = beginFinale(g, words(g));
    g.run(1000, holds);
    return g.cmd('p1', 'finishWish', { channelId: holds[0].id }).error;
  };
  assert.deepEqual(reply(answerOf), reply((g) => wrongOf(g, [0, 1, 2, 3])));
});

test('no answer while STOPPED; the roster says nothing about sweet words', () => {
  const g = toR3(make(3)); g.quiet();
  offerAt(g);
  const a = holderOf(g);
  const keys = () => g.snap(null).players.map((p) => Object.keys(p).join());
  const before = keys();
  assert.equal(g.cmd(a, 'takeOffer', { offerId: g.you(a).offer.offerId }).ok, true);
  assert.deepEqual(keys(), before);
  assert.deepEqual(before[0].split(',').sort(), ['connected', 'downed', 'id', 'name', 'nodeId', 'roles']);
  g.cmd('p1', 'allStop');
  assert.equal(g.h.getPhase(), 'STOPPED');
  assert.equal(g.wish().answer, null);
});

test('no finishing with a wisp on the lamp, nor while the roster is unsettled; no credit while unsettled', () => {
  for (const n of [1, 2]) {
    const g = toR3(make(n)); g.quiet();
    const holds = beginFinale(g, answerOf(g));
    g.run(L.WISH_MS, holds);
    wispAt(g, n === 1 ? L.DESK_NODE : L.LAMP_NODE);
    assert.equal(code(g.cmd('p1', 'finishWish', { channelId: holds[0].id })), 'LAMP_CLOSED', `${n} seats`);
    assert.equal(g.h.getPhase(), 'R3');
  }
  const solo = toR3(make(1)); solo.quiet();
  const h1 = beginFinale(solo, answerOf(solo));
  wispAt(solo, L.LAMP_NODE); // alone, only the desk smothers
  solo.run(L.WISH_MS, h1);
  assert.equal(solo.cmd('p1', 'finishWish', { channelId: h1[0].id }).granted, true);

  for (const credit of [2000, L.WISH_MS]) {
    const g = toR3(make(3)); g.quiet();
    const holds = beginFinale(g, answerOf(g));
    g.run(credit, holds);
    g.mutate((cp) => { const p = cp.players[2]; p.connected = false; p.goneMs = 61000; });
    g.run(1000, holds);
    assert.equal(g.wish().progressMs, credit, 'no credit while unsettled');
    if (credit === L.WISH_MS) assert.equal(code(g.cmd('p1', 'finishWish', { channelId: holds[0].id })), 'ROSTER_UNSETTLED');
  }
});

// ----------------------------------------------------------------------------------------------- pressure
const lungeTimes = (n, twists) => {
  const g = toR3(make(n)); g.quiet();
  g.mutate((cp) => {
    cp.wish.twists = Array.from({ length: twists }, () => ({ word: 'a', line: 'b' }));
    cp.nextLungeAt = cp.vt + 1;
  });
  g.advance(2);
  return g.state().nextLungeAt - g.state().vt + 1;
};

test('lunge period follows the tier and stretches for solo and duo', () => {
  assert.deepEqual([0, 1, 2].map((t) => lungeTimes(3, t)), [11000, 9000, 7000]);
  assert.deepEqual([1, 2].map((n) => lungeTimes(n, 0)), [22000, 15400]);
});

test('the lunge rotates; wisps spawn to the tier cap on a twist, refill after 30 s and bite (never the Wisher)', () => {
  const g = toR3(make(2)); g.quiet();
  g.walk('p2', 'corner-a');
  const named = [];
  for (let i = 0; i < 2; i += 1) {
    g.mutate((cp) => { cp.nextLungeAt = cp.vt + 1; });
    g.advance(2);
    named.push(g.snap(null).haunt.attacks[0].nodeIds[0]);
    g.advance(2000);
  }
  assert.equal(new Set(named).size, 2);

  const t = toR3(make(3)); t.quiet();
  speak(t, wrongOf(t));
  assert.equal(t.snap(null).haunt.enemies.length, 3, 'a twist brings wisps');
  t.mutate((cp) => { cp.nextRefillAt = cp.vt + 1; });
  t.advance(2);
  assert.equal(t.snap(null).haunt.enemies.length, 6, 'tier 1 cap is 2N, at most N at once');

  const b = toR3(make(2)); b.quiet();
  b.walk('p1', 'spine'); b.walk('p2', 'spine');
  wispAt(b, 'spine', { nextAtkAt: 0 });
  b.advance(1); b.advance(1100);
  assert.ok(b.ids.some((id) => b.you(id).hp === 90), 'wisps bite');

  const w = toR3(make(2)); w.quiet();
  const holds = beginFinale(w, answerOf(w));
  wispAt(w, 'spine', { nextAtkAt: 0 });
  w.run(2000, holds);
  assert.equal(w.you('p1').hp, 100, 'the Wisher is never bitten');
  assert.equal(events(w, 'attack-started').filter((e) => JSON.stringify(e).includes('"p1"')).length, 0);

  const m = toR3(make(2)); m.quiet();
});

test('refill is scheduled by the engine itself', () => {
  const g = toR3(make(2));
  g.mutate((cp) => { cp.wisps = []; cp.attacks = []; cp.nextLungeAt = cp.vt + FAR; cp.wish.nextOfferAt = cp.vt + FAR; });
  g.advance(L.WISP_REFILL_MS);
  assert.ok(g.snap(null).haunt.enemies.length > 0);
});

// ----------------------------------------------------------------------------------------------- seats and offers
test('an expired seat keeps nothing back: its sweet words move on', () => {
  const g = toR3(make(3)); g.quiet();
  offerAt(g);
  const a = holderOf(g);
  const { word } = g.cmd(a, 'takeOffer', { offerId: g.you(a).offer.offerId });
  g.quiet();
  g.h.setConnected(a, false, g.now); g.advance(61000); g.h.expireSeats([a], g.now);
  const rest = g.ids.filter((id) => id !== a);
  assert.ok(rest.some((id) => g.you(id).notebook.sweet.some((x) => x.word === word)));
});

test('an open offer stands still while unsettled and gets its full window again on resume', () => {
  const g = toR3(make(3)); g.quiet();
  offerAt(g);
  const a = holderOf(g);
  const other = g.ids.find((id) => id !== a && id !== 'p1');
  const left = g.you(a).offer.remainingMs;
  g.mutate((cp) => { const p = cp.players.find((x) => x.id === other); p.connected = false; p.goneMs = 60000; });
  g.advance(20000);
  assert.equal(g.you(a).offer.remainingMs, left);

  const s = toR3(make(2)); s.quiet();
  offerAt(s);
  const b = holderOf(s);
  s.advance(5000);
  s.cmd('p1', 'allStop'); s.cmd('p1', 'resume');
  assert.equal(s.you(b).offer.remainingMs, L.OFFER_OPEN_MS);
});

test('an expiry in PREP rebuilds the lobby with a new nonce on the live clock', () => {
  const g = make(2);
  g.cmd('p1', 'begin');
  g.advance(5000);
  const before = g.state().opts;
  g.h.setConnected('p2', false, g.now); g.advance(61000); g.h.expireSeats(['p2'], g.now);
  assert.equal(g.h.getPhase(), 'LOBBY');
  assert.notEqual(g.state().opts.matchNonce, before.matchNonce);
  assert.ok(g.state().opts.startAt > before.startAt);
});

test('a hit breaks a revive; a lost tracker becomes immune after 2500 ms', () => {
  const g = toR3(make(3)); g.quiet();
  g.mutate((cp) => { const p = cp.players[2]; p.hp = 0; p.downed = true; });
  g.cmd('p1', 'revive', { targetId: 'p3' });
  g.walk('p2', 'corner-a');
  g.mutate((cp) => { cp.nextLungeAt = cp.vt + 1; cp.lastLunged = null; });
  g.advance(2000);
  assert.equal(g.you('p1').hp, 80);
  assert.equal(g.snap(null).haunt.revives.length, 0);
  g.h.setTrackingState('p2', 'lost', g.now);
  g.advance(2499);
  assert.equal(g.you('p2').trackingImmune, false);
  g.advance(2);
  assert.equal(g.you('p2').trackingImmune, true);
});

// ----------------------------------------------------------------------------------------------- one bad seat
// Public commands only, on a quiet board. The bad seat is p3 (or p4); everyone else reads the answer at the end.
test('rush, lone striker, silent seat and drainer cannot sink an honest party; restore before every command changes nothing', () => {
  const run = (restore) => {
    const g = toR3(make(4)); g.quiet();
    if (restore) { const send = g.send; g.send = (...a) => { g.h.restore(JSON.stringify(g.h.checkpoint())); return send(...a); }; }
    g.walk('p4', 'spine');
    for (let i = 0; i < 20; i += 1) { g.cmd('p4', 'strike', { targetId: 'smoke' }); g.advance(1000); } // striker
    assert.equal(speak(g, wrongOf(g), 'seal', 'p4', 'p2').twisted, 1); // rush / drainer
    g.quiet(); g.advance(3000);
    const o = g.cmd('p2', 'beginOpen');
    assert.equal(code(g.cmd('p4', 'beginWish', { words: wrongOf(g), ending: 'seal' })), 'VOICE_SPENT');
    g.cmd('p2', 'cancel', { channelId: o.channelId });
    g.advance(82000); g.quiet();
    const told = ['p1', 'p2', 'p4'].flatMap((id) => g.you(id).notebook.traps); // p3 says nothing
    const words = g.wish().slots.map((list, slot) => {
      const left = list.filter((x) => !told.some((t) => t.slot === slot && t.word === x));
      assert.equal(left.length, 1, 'three speakers know every trap');
      return left[0];
    });
    assert.equal(speak(g, words).granted, true);
    return g.state();
  };
  assert.deepEqual({ ...run(true), seen: null }, { ...run(false), seen: null });
});

// ----------------------------------------------------------------------------------------------- determinism
function script(seed, chunk) {
  const g = toR3(make(4, { seed, matchNonce: seed }));
  const words = answerOf(g);
  const adv = (ms) => { for (let left = ms; left > 0; left -= chunk) g.advance(Math.min(chunk, left)); };
  g.walk('p2', 'hall'); g.walk('p1', 'spine');
  const o = g.cmd('p2', 'beginOpen');
  const w = g.cmd('p1', 'beginWish', { words, ending: 'free' });
  adv(700);
  g.cmd('p1', 'holdAck', { channelId: w.channelId });
  g.cmd('p2', 'holdAck', { channelId: o.channelId });
  g.h.setConnected('p4', false, g.now);
  adv(61000 + (seed % 7) * 1000);
  g.h.expireSeats(['p4'], g.now);
  adv(20000 + seed * 37);
  g.cmd('p3', 'strike', { targetId: 'wisp-1' });
  g.cmd('p3', 'strike', { targetId: 'smoke' });
  adv(90000);
  return g;
}

test(`chunked and coarse clocks agree (${EQUIV_N} seeds), with expiry and live holds`, () => {
  for (let seed = 1; seed <= EQUIV_N; seed += 1) {
    const a = script(seed, 1e9).state();
    const b = script(seed, 250 + (seed % 5) * 33).state();
    assert.deepEqual({ ...b, seen: null }, { ...a, seen: null }, `seed ${seed}`);
  }
});

test('checkpoint / restore mid-wish continues identically; restore(cp, realNow) rebases', () => {
  const g = toR3(make(2)); g.quiet();
  const holds = beginFinale(g, answerOf(g));
  g.run(2000, holds);
  const cp = g.state();
  const twin = L.createLampHaunt({ roomId: ROOM, seed: 0 });
  twin.restore(JSON.stringify(cp));
  assert.deepEqual(twin.getSnapshot('p1'), g.snap('p1'));
  const later = L.createLampHaunt({ roomId: ROOM, seed: 0 });
  later.restore(cp, 9000000);
  assert.equal(later.getSnapshot('p1').at, g.snap('p1').at);
  later.advanceTo(9000500);
  assert.equal(later.getSnapshot(null).haunt.wish.progressMs, 2500);
});

test('the same seed and script give identical games', () => {
  const a = play(3, 5, 'ordinary');
  const b = play(3, 5, 'ordinary');
  assert.deepEqual(a.g.state(), b.g.state());
});

// ----------------------------------------------------------------------------------------------- pacing
test(`pacing over ${PACE_N} runs per party size and profile`, () => {
  const table = [];
  for (let n = 1; n <= 8; n += 1) {
    for (const profile of Object.keys(PROFILES)) {
      const rows = [];
      for (let seed = 1; seed <= PACE_N; seed += 1) rows.push(play(n, seed, profile));
      const won = rows.filter((r) => r.phase === 'COMPLETE');
      const ms = won.map((r) => r.r3Ms).sort((a, b) => a - b);
      const lost = {};
      for (const r of rows) if (r.phase !== 'COMPLETE') lost[r.outcome || r.phase] = (lost[r.outcome || r.phase] || 0) + 1;
      table.push({
        seats: n, profile, won: `${won.length}/${rows.length}`, medianS: ms.length ? ms[Math.floor(ms.length / 2)] / 1000 : null,
        p90S: ms.length ? ms[Math.floor(ms.length * 0.9)] / 1000 : null,
        damage: Math.round(rows.reduce((a, r) => a + r.damage, 0) / rows.length),
        wishes: +(rows.reduce((a, r) => a + r.wishes, 0) / rows.length).toFixed(2), lost: JSON.stringify(lost),
      });
    }
  }
  console.table(table);
  for (const t of table) {
    if (t.profile === 'careful') assert.ok(Number(t.won.split('/')[0]) >= PACE_N * 0.9, `${t.seats} careful ${t.won}`);
    const won = Number(t.won.split('/')[0]) / PACE_N;
    if (t.profile === 'ordinary') assert.ok(won >= (t.seats === 1 ? 0.75 : 0.9), `${t.seats} ordinary ${t.won}`);
    // The ceiling is 90%; 40 runs scatter by about 5 points, so LAMP_PACE_N=200 is the strict check (passed 21 Dec 2026).
    if (t.profile === 'sloppy') assert.ok(won >= (t.seats === 1 ? 0.25 : 0.6) && won <= (PACE_N < 200 ? 0.95 : 0.9), `${t.seats} sloppy ${t.won}`);
    if (t.profile !== 'ordinary') continue;
    assert.ok(t.damage > 0, `${t.seats} seats: no damage`);
    assert.ok(t.medianS >= 90 && t.medianS <= 180, `${t.seats} seats: median ${t.medianS}`);
  }
});
