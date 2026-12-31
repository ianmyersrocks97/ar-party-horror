'use strict';

/*
 * haunt-night: what lasts longer than one haunt, on top of haunt-bag.js and so around all 34 engines.
 *
 *   night     one plain object the host keeps and hands to every new engine: coins, XP per belief, haunts played, kid mode, tutorial
 *   ghosts    a player who is down for a while plays on the haunt's side, with cooldowns and never against Health
 *   deeds     coins and XP for what a player does; the recap at the end is made from the same counts
 *   pickHaunt the party's things and professions choose the haunt (Math V2)
 *
 * Numbers marked DRAFT are listed in CONTRACT-night.md for the owner.
 */

const { withBag, BAG_DATA } = require('./haunt-bag.js');
const { GENRES } = require('./game-types.js');

const PLAY = ['R1', 'R2', 'R3'];
const OVER = ['COMPLETE', 'FAILED'];
const GHOST_AFTER_MS = 15000;    // DRAFT: down this long, then the haunt lets you play for it. A revive still brings you back.
const GHOST_COOLDOWN_MS = 20000; // DRAFT: one deed of any kind
const GHOST_MERCY_MS = 10000;    // DRAFT: one living player is not haunted by ghosts more often than this
const GHOST_SANITY = 5;          // DRAFT: what a ghost whisper takes, never under the floor
const PAY = { objective: 5, revive: 10, scare: 2, down: 5, ghost: 2 }; // DRAFT coins
const PAY_CAP = 40;              // DRAFT: coins from deeds per player and round
const XP = { finish: 40, win: 30, round: 10, objective: 5, revive: 10 }; // DRAFT
const LEVELS = [0, 100, 250];    // DRAFT: XP of one belief for level 1, 2, 3
const CUE_GAP_MS = [35000, 40000]; // DRAFT inside the spec's 30 to 45 s; children always 45 s
const FIRST_CUE_MS = 8000;      // DRAFT
const COMMANDS = ['ghostAct', 'nightReady', 'nightKid', 'nightSkip', 'nightNext'];

const LESSONS = [ // spec T-01 to T-12; Mom's lines are DRAFT (2 to 4 words). Loud ones never follow each other, children get none loud.
  ['T-01', 'look-at-anchor', 'Boo! Look here!', 1], ['T-02', 'check-vents', 'Check the vents.', 0], ['T-03', 'door-choke', 'Mind the doors.', 1],
  ['T-04', 'noise-radii', 'Shhh! They hear you.', 0], ['T-05', 'freeze', 'Freeze! Hold still.', 1], ['T-06', 'walk-dont-run', "Walk, don't run.", 0],
  ['T-07', 'false-steps', 'Gotcha! Not real.', 1], ['T-08', 'card-opt-in', 'Your card, sweetie.', 0], ['T-09', 'search-anchor', 'Search the corners.', 0],
  ['T-10', 'hide-corner', 'Hide! Now!', 0], ['T-11', 'all-stop-tv', 'Bang! Know ALL-STOP.', 1], ['T-12', 'badge', 'Good little hunter.', 0],
];

const ACTS = {
  whisper: ['Whisper', 'A voice in their ear. It takes a little Sanity.', true],
  knock: ['Knock', 'They hear three knocks. Nothing is there.', true],
  lights: ['Lights', 'The lights flicker for everyone.', false],
  jam: ['Jam a door', 'An empty spot is shut for 15 seconds. Not in the last round.', false],
  cold: ['Cold spot', 'An empty spot turns cold for 30 seconds.', false],
};
const GHOST_LINES = ['You left me here.', 'It is cold down here.', 'Do not turn round.', 'Come and lie down.'];
const KID_LINES = ['Boo!', 'Wooooo!', 'Tickle, tickle!'];

// ------------------------------------------------------------ the haunt roll
/** Which spec haunt each engine is: genre 0-10 and archetype 1-12. DRAFT: the spec's own tables disagree on some, see CONTRACT-night.md. */
const HAUNTS = {
  minotaur: [0, 2], 'crimson-jack': [0, 7], clown: [0, 2], scarecrow: [0, 2],
  darkness: [1, 5], brute: [1, 3], spitter: [1, 12],
  'deep-one': [2, 11], shoggoth: [2, 6], 'star-spawn': [2, 1],
  queen: [3, 12], hunter: [3, 3], moult: [3, 7],
  llorona: [4, 6], hanged: [4, 4], drowned: [4, 5],
  demon: [5, 1], lamp: [5, 6], cerberus: [5, 1],
  dracula: [6, 1], camazotz: [6, 1], werewolf: [6, 1],
  leviathan: [7, 1], kraken: [7, 3], guardian: [7, 5],
  golem: [8, 1], pharaoh: [8, 3], flood: [8, 5],
  sage: [9, 1], fairy: [9, 10], troll: [9, 8],
  talos: [10, 9], mimic: [10, 2], mech: [10, 9],
};
const MIN_PLAYERS = { kraken: 3, pharaoh: 3, mech: 4, shoggoth: 2, hunter: 2, demon: 2 };
/** LOCKED: the genres an archetype may play in, best first. */
const ALLOWED = {
  1: [6, 2, 5, 9, 7, 4], 2: [0, 4, 5, 8, 10], 3: [1, 3, 7, 2, 9], 4: [4, 5, 2, 3, 9], 5: [8, 4, 2, 7, 5], 6: [4, 2, 5, 8, 9],
  7: [0, 8, 4, 5, 3, 9], 8: [8, 9, 4, 10, 7], 9: [10, 0, 8, 5, 3], 10: [9, 4, 2, 3, 7], 11: [2, 4, 7, 5, 9], 12: [3, 1, 2, 5, 10],
};
const numberOf = (id) => Number(/\d+/.exec(id || '')?.[0] || 0);
/** party: [{items: ['D84', ...], profession: 'profession-56'}]. LOCKED: G = sum of x + y + z, genre = G mod 11, archetype = (G div 11) mod 12, walk +1. */
function pickHaunt(party, { played = [], count = party.length } = {}) {
  const x = (t) => (/^D\d+$/.test(t || '') ? ((numberOf(t) - 1) % 121) + 1 : 0); // DRAFT: the item's number is its value, 1 to 121
  const G = party.reduce((sum, p) => sum + x(p.items[0]) + numberOf(p.profession) + x(p.items[1]), 0);
  if (!G) return null; // nobody has a card
  const archetype = (Math.floor(G / 11) % 12) || 12; // DRAFT: 0 is A12
  const fits = (t) => count >= (MIN_PLAYERS[t] || 1);
  const all = Object.keys(HAUNTS).filter(fits);
  const left = all.filter((t) => !played.includes(t));
  const walk = [];
  for (let i = 0; i < 11; i++) {
    const genre = (G + i) % 11;
    const list = ALLOWED[archetype].includes(genre) ? (left.length ? left : all).filter((t) => HAUNTS[t][0] === genre) : [];
    walk.push(genre);
    if (!list.length) continue;
    const same = list.filter((t) => HAUNTS[t][1] === archetype);
    const from = same.length ? same : list;
    return { type: from[G % from.length], G, genre, archetype, game: Math.floor(G / 132) % 11, walk };
  }
  const list = left.length ? left : all; // every haunt of the allowed genres was played tonight
  return { type: list[G % list.length], G, genre: HAUNTS[list[G % list.length]][0], archetype, game: Math.floor(G / 132) % 11, walk };
}

// ------------------------------------------------------------ the night
const createNight = () => ({ haunts: 0, played: [], kid: false, taught: false, tutorial: null, reveal: null, ready: {}, players: {}, last: null, cur: null, how: 'host', pausedAt: 0 });
const levelFor = (xp) => LEVELS.filter((n) => (xp || 0) >= n).length;
const clone = (o) => JSON.parse(JSON.stringify(o));
const ok = (extra) => Object.assign({ ok: true }, extra);
const fail = (code, message) => ({ ok: false, error: { code, message } });

/** options: seed, night (shared by all engines of the evening), clock (host time in ms), onLights() */
function withNight(bare, type, options = {}) {
  const night = options.night || createNight();
  const clock = options.clock || Date.now;
  const wallet = (id) => night.players[id] || (night.players[id] = { coins: 0, xp: {} });
  const api = withBag(bare, type, { seed: options.seed, night, boxPlaces: options.boxPlaces, levelOf: (id, belief) => levelFor(night.players[id]?.xp[belief]) });
  const b = api._bag;
  if (!b) return api;
  const base = { dispatch: api.dispatch, advanceTo: api.advanceTo, getSnapshot: api.getSnapshot, checkpoint: api.checkpoint, restore: api.restore, reset: api.reset };
  const haunt = BAG_DATA.haunts[type] || { name: 'the monster' };
  const fresh = () => ({ type, phase: 'LOBBY', begun: false, over: false, rounds: 0, best: null, merchant: null, who: {}, reviving: {} });
  night.cur = fresh();
  const who = (id) => night.cur.who[id] || (night.cur.who[id] = {
    paid: false, round: 0, coins: 0, revive: 0, objective: 0, down: 0, ghost: 0, scare: 0, met: 0, items: {}, isDown: false, downAt: null, nextAct: 0, haunted: -1e9, hold: null, seen: [],
  });

  function earn(p, kind, n = 1) {
    const w = who(p.id);
    w[kind] += n;
    const coins = Math.min(PAY[kind] * n, PAY_CAP - w.round);
    if (coins > 0) { w.round += coins; w.coins += b.pay(p, coins); }
  }
  function moment(score, text) { if (!night.cur.best || score >= night.cur.best.score) night.cur.best = { score, text }; }

  // ------------------------------------------------------------ the tutorial and the reveal, in host time so every phone plays them together
  function schedule() {
    const t = clock();
    let end = t + 2000;
    if (!night.taught) {
      night.taught = true;
      let at = t + FIRST_CUE_MS;
      night.tutorial = {
        cues: LESSONS.map(([id, teaches, line, loud], i) => {
          if (i) at += night.kid ? 45000 : CUE_GAP_MS[i % 2];
          return { id, atMs: at, teaches, line, loud: Boolean(loud) && !night.kid };
        }),
      };
      end = at + 10000;
      night.tutorial.endsAtMs = end;
    }
    const name = haunt.name[0].toUpperCase() + haunt.name.slice(1);
    // The lamp's guest is never called a demon (respect rule of that haunt).
    const genre = HAUNTS[type] ? HAUNTS[type][0] : 0;
    night.reveal = { hauntType: type, name, genre: type === 'lamp' ? 'Cursed Wish' : GENRES[genre], sound: ['creak', 'whisper', 'heartbeat'][genre % 3], line: `${name} is here.`, how: night.how, atMs: end };
  }
  function endTutorial() {
    night.tutorial = null;
    if (night.reveal) night.reveal.atMs = Math.min(night.reveal.atMs, clock());
  }
  const halted = () => b.phase() === 'STOPPED' || Boolean(b.S().hostPaused);
  function pace() {
    if (halted()) { if (!night.pausedAt && (night.tutorial || night.reveal)) night.pausedAt = clock(); return; }
    if (night.pausedAt) { // after an ALL-STOP nothing is due at once: what was left moves back by the pause
      const by = clock() - night.pausedAt;
      const from = night.pausedAt;
      for (const c of night.tutorial?.cues || []) if (c.atMs > from) c.atMs += by;
      if (night.tutorial) night.tutorial.endsAtMs += by;
      if (night.reveal && night.reveal.atMs > from) night.reveal.atMs += by;
      night.pausedAt = 0;
    }
    if (night.tutorial && (clock() >= night.tutorial.endsAtMs || b.phase() !== 'PREP')) endTutorial();
  }

  // ------------------------------------------------------------ keeping up
  function turn(ph) {
    const c = night.cur;
    if (PLAY.includes(c.phase) && !OVER.includes(ph)) c.rounds += 1;
    if (ph === 'COMPLETE') c.rounds += 1;
    c.phase = ph;
    for (const w of Object.values(c.who)) { w.round = 0; w.downAt = null; }
    if (!c.begun) { c.begun = true; night.last = null; schedule(); }
    if (ph !== 'PREP') night.ready = {};
    if (!ph.startsWith('BREATHER')) { c.merchant = null; return; }
    const worst = Math.max(0, ...Object.values(c.who).map((w) => w.down));
    c.merchant = { name: 'MyR5', line: night.kid ? 'This one helps you. Maybe.' : worst > 1 ? 'You died twice. Buy this.' : worst ? 'This one saves you. Maybe.' : 'Still alive? Spend it.' };
  }
  function finish(won) {
    const c = night.cur;
    c.over = true;
    night.haunts += 1;
    night.played.push(type);
    const players = [];
    for (const p of b.S().players.values()) {
      const w = who(p.id);
      const { belief } = b.seat(p);
      const mine = wallet(p.id);
      const xp = XP.finish + (won ? XP.win : 0) + c.rounds * XP.round + w.objective * XP.objective + w.revive * XP.revive;
      const was = levelFor(mine.xp[belief]);
      if (belief) mine.xp[belief] = (mine.xp[belief] || 0) + xp;
      mine.coins = b.purse(p).coins || 0;
      mine.bag = b.seat(p).items.filter((i) => i.from !== 'starter' && i.uses !== 0).map((i) => ({ t: i.t, uses: i.uses }));
      const rank = levelFor(mine.xp[belief]);
      players.push({
        id: p.id, name: p.name, title: w.revive ? 'Lifesaver' : w.objective > 1 ? 'Did the work' : w.ghost ? 'Restless ghost' : w.down ? 'Got back up' : 'Never fell',
        revives: w.revive, objectives: w.objective, downs: w.down, ghostActs: w.ghost, scares: w.scare,
        items: Object.entries(w.items).map(([typeId, uses]) => ({ typeId, name: BAG_DATA.items[typeId]?.name || typeId, uses })), coins: w.coins, xp: belief ? xp : 0, rank, rankUp: rank > was,
      });
    }
    const name = (id) => b.player(id)?.name || 'Someone';
    night.last = {
      hauntType: type, name: haunt.name, won, rounds: c.rounds, best: c.best?.text || (won ? `Together you beat ${haunt.name}.` : `${haunt.name[0].toUpperCase()}${haunt.name.slice(1)} won this one.`),
      players, falseWhispers: b.claims().filter((x) => !x.real).slice(-6).map((x) => ({ to: x.to, name: name(x.to), text: x.text })), purses: Object.fromEntries(players.map((p) => [p.id, wallet(p.id).coins])),
    };
  }
  function sync() {
    const ph = b.phase();
    const S = b.S();
    if (ph === 'LOBBY' && night.cur.begun) { // the hunt was called off: the purse is handed out again at the next begin
      night.cur = fresh();
      for (const p of S.players.values()) b.purse(p).coins = 0;
    }
    pace();
    if (ph === 'STOPPED') return;
    if (ph !== night.cur.phase) turn(ph);
    const c = night.cur;
    const t = b.now();
    const holds = S.holds instanceof Map ? S.holds : null;
    for (const p of S.players.values()) {
      const w = who(p.id);
      if (!w.paid && ph !== 'LOBBY') { w.paid = true; if (wallet(p.id).coins) b.pay(p, wallet(p.id).coins); if (wallet(p.id).bag) b.carry(p, wallet(p.id).bag); } // last haunt's purse
      const down = Boolean(p.downed);
      if (down && !w.isDown && PLAY.includes(ph)) { w.downAt = t; earn(p, 'down'); }
      if (!down && w.isDown) {
        w.downAt = null;
        const helper = PLAY.includes(ph) && c.reviving[p.id] && b.player(c.reviving[p.id]);
        if (helper) {
          earn(helper, 'revive');
          const alone = b.party().filter((q) => !q.downed && q !== p).length === 1;
          moment(alone ? 5 : ph === 'R3' ? 4 : 3, alone ? `${helper.name} was the last one standing and brought ${p.name} back.` : `${helper.name} brought ${p.name} back.`);
        }
      }
      if (down && w.downAt === null && PLAY.includes(ph)) w.downAt = t;
      w.isDown = down;
      if (holds) { // a hold that was still running and is gone after its end time was completed by the engine itself
        const h = holds.get(p.id);
        if (w.hold && w.hold.id !== h?.id && w.hold.end <= t && !down && PLAY.includes(ph)) objective(p);
        w.hold = h && h.kind !== 'revive' && Number.isFinite(h.completeAt) ? { id: h.id, end: h.completeAt } : null;
      }
      const seen = b.seat(p).scares;
      if (seen > w.met && !down && PLAY.includes(ph)) earn(p, 'scare', seen - w.met);
      w.met = seen;
    }
    c.reviving = Object.fromEntries([...(S.revives?.values?.() || [])].filter((r) => r?.targetId).map((r) => [r.targetId, r.reviverId]));
    if (OVER.includes(ph) && !c.over) finish(ph === 'COMPLETE');
  }
  function objective(p) { earn(p, 'objective'); moment(b.phase() === 'R3' ? 2 : 1, `${p.name} got the work done${b.phase() === 'R3' ? ' in the last round' : ''}.`); }

  // ------------------------------------------------------------ the dead
  const ghostWait = (p) => { const w = who(p.id); return !p.downed || w.downAt === null || !PLAY.includes(b.phase()) ? null : Math.max(0, w.downAt + GHOST_AFTER_MS - b.now(), w.nextAct - b.now()); };
  const prey = () => b.party().filter((q) => !q.downed);
  const empty = () => b.open().filter((n) => !b.party().some((q) => b.nodeOf(q) === n.id));
  function haunted(p, cmd) {
    const act = ACTS[cmd.act] && Object.hasOwn(ACTS, cmd.act) ? cmd.act : null;
    if (!act) return fail('INVALID_ACT', 'A ghost cannot do that.');
    const wait = ghostWait(p);
    if (wait === null) return fail('WRONG_PHASE', 'You can only haunt during a round.');
    if (wait > 0) return fail('NOT_READY', `Ready in ${Math.ceil(wait / 1000)} seconds.`);
    if (ACTS[act][2]) {
      const q = b.player(cmd.targetId);
      if (!q || q.downed || !q.connected) return fail('NO_TARGET', 'Choose a living player.');
      const w = who(q.id);
      if (b.now() - w.haunted < GHOST_MERCY_MS) return fail('TOO_FAST', 'They were haunted just now. Choose another.');
      w.haunted = b.now();
      const s = b.seat(q);
      if (b.warded(s, ['whisper'])) b.note(q, 'Something tried to whisper to you. Your ward held.');
      else if (act === 'knock') {
        b.note(q, 'Knock. Knock. Knock. Nobody is there.', 'whisper');
        b.cue(q, 'ghost_knock', { fromId: p.id, fromName: p.name, intensity: 0.9 });
      } else {
        const line = b.pick(night.kid ? KID_LINES : GHOST_LINES);
        b.note(q, line, 'whisper');
        b.cue(q, 'ghost_whisper', { fromId: p.id, fromName: p.name, text: line, intensity: 0.85 });
        if (!night.kid) b.addSanity(q, -GHOST_SANITY, true);
      }
    } else if (act === 'lights') {
      if (options.onLights && options.onLights() === false) return fail('NO_EFFECT', 'The lights do not listen right now.');
      b.tell(prey(), 'The lights flicker.', 'whisper');
      b.cueAll(prey(), 'ghost_lights', { fromId: p.id, fromName: p.name, intensity: 0.9 });
    } else {
      const spots = empty();
      if (act === 'jam' && b.phase() === 'R3') return fail('WRONG_PHASE', 'Not in the last round.');
      if (!spots.length) return fail('NO_EFFECT', 'There is no empty spot.');
      const n = b.pick(spots);
      if (act === 'jam') {
        b.place(n.id, 'jam', b.now() + 15000);
        b.tell(b.party(), `The door to ${b.label(n.id)} is jammed.`, 'bad');
        b.cueAll(b.party(), 'ghost_jam', { fromId: p.id, fromName: p.name, nodeId: n.id, intensity: 0.8 });
      } else {
        b.place(n.id, 'cursed', b.now() + 30000);
        b.tell(b.party(), `It turns cold in ${b.label(n.id)}.`, 'bad');
        b.cueAll(b.party(), 'ghost_cold', { fromId: p.id, fromName: p.name, nodeId: n.id, intensity: 0.85 });
      }
    }
    who(p.id).nextAct = b.now() + GHOST_COOLDOWN_MS;
    earn(p, 'ghost');
    return ok({ act, readyInMs: GHOST_COOLDOWN_MS });
  }
  const ghostView = (p) => {
    const wait = ghostWait(p);
    if (wait === null) return null;
    return {
      readyInMs: Math.ceil(wait / 1000) * 1000, targets: prey().map((q) => q.id),
      acts: Object.entries(ACTS).map(([id, [name, effect, needsTarget]]) => ({ id, name, effect, needsTarget, usable: wait === 0 && !(id === 'jam' && b.phase() === 'R3') })),
    };
  };

  // ------------------------------------------------------------ commands
  /** What the host's phone or the console may do about the night itself. */
  api.hostNight = (action, value) => {
    sync();
    if (action === 'kid') { night.kid = Boolean(value); if (night.kid) for (const c of night.tutorial?.cues || []) c.loud = false; return ok({ kid: night.kid }); }
    if (action !== 'skipTutorial') return fail('INVALID_COMMAND', 'Unknown.');
    if (!night.tutorial) return fail('NO_EFFECT', 'There is no lesson running.');
    endTutorial();
    return ok();
  };
  function command(pid, cmd) {
    const p = b.player(pid);
    // refuse() only lets a downed player through as an SOS, and a ghost is a downed player.
    const no = b.refuse(p, cmd.type === 'ghostAct' ? Object.assign({}, cmd, { type: 'bagSos' }) : cmd);
    const allowWhenDowned = (cmd.type === 'nightKid' || cmd.type === 'nightSkip') && no?.error?.code === 'PLAYER_DOWNED';
    if (no && !allowWhenDowned) return cmd.type === 'ghostAct' && no.error.code === 'NOT_DOWN' ? fail('NOT_DOWN', 'You are alive. Haunting is for the dead.') : no;
    if (cmd.type === 'ghostAct') return haunted(p, cmd);
    if (cmd.type === 'nightReady') {
      if (!['LOBBY', 'PREP'].includes(b.phase())) return fail('WRONG_PHASE', 'The hunt has begun already.');
      if (cmd.ready === false) delete night.ready[pid]; else night.ready[pid] = true;
      return ok({ ready: cmd.ready !== false });
    }
    if (api.getHost() !== pid) return fail('NOT_HOST', 'Only the host can do that.');
    return cmd.type === 'nightKid' ? api.hostNight('kid', cmd.on) : cmd.type === 'nightSkip' ? api.hostNight('skipTutorial') : fail('WRONG_PHASE', 'The haunt is not over yet.'); // nightNext is the host's: it swaps the engine
  }
  api.dispatch = api.command = (pid, cmd, real) => {
    sync();
    if (cmd && COMMANDS.includes(cmd.type)) {
      const w = b.player(pid) && who(pid);
      const seen = w && w.seen.find(([id]) => id === cmd.commandId);
      if (seen) return Object.assign(clone(seen[1]), { replayed: true });
      if (Number.isFinite(real)) { base.advanceTo(real); sync(); }
      const r = command(pid, cmd);
      if (w && r.ok) { w.seen.push([cmd.commandId, clone(r)]); if (w.seen.length > 32) w.seen.shift(); }
      return r;
    }
    const held = cmd?.type === 'bagUse' && b.player(pid) && (b.player(pid).shop?.items || b.player(pid).items || []).find((i) => i.instanceId === cmd.itemId);
    const r = base.dispatch(pid, cmd, real);
    const p = b.player(pid);
    if (r.ok && !r.replayed && p && cmd) {
      const w = who(pid);
      const used = r.typeId || (cmd.type === 'bagUse' && held?.sourceId);
      if (cmd.type === 'bagUse' && used) w.items[used] = (w.items[used] || 0) + 1;
      if (/^(finish|complete|deliver)/.test(cmd.type)) { objective(p); w.hold = null; }
    }
    sync();
    return r;
  };
  api.advanceTo = (...a) => { const r = base.advanceTo(...a); sync(); return r; };
  if (base.reset) api.reset = (...a) => { base.reset(...a); night.cur = fresh(); return api; };

  // ------------------------------------------------------------ what everyone sees, and what only you see
  // On the wire a level is a `rank` and a lie a `falseWhisper`: "level" is a microphone word and "lies" an engine's secret in the privacy tests.
  function shared() {
    const recap = night.last && clone(night.last);
    if (recap) delete recap.purses;
    const quiet = halted();
    const early = ['LOBBY', 'PREP'].includes(b.phase());
    return {
      version: 1, kid: night.kid, haunts: night.haunts, played: night.played.slice(),
      players: [...b.S().players.values()].map((p) => ({
        id: p.id, ready: Boolean(night.ready[p.id]), rank: b.seat(p).belief ? b.seat(p).level : 1, ghost: ghostWait(p) !== null && b.now() >= who(p.id).downAt + GHOST_AFTER_MS, hacking: Boolean(b.seat(p).hack),
      })),
      waiting: early ? b.party().filter((p) => !night.ready[p.id]).map((p) => p.name) : [],
      tutorial: quiet || !night.tutorial ? null : clone(night.tutorial),
      reveal: quiet || !night.reveal || !['PREP', 'R1'].includes(b.phase()) ? null : Object.assign({}, night.reveal),
      merchant: night.cur.merchant, recap,
    };
  }
  api.getSnapshot = (pid, ...rest) => {
    const snap = base.getSnapshot(pid, ...rest);
    sync();
    if (!snap || !Array.isArray(snap.players)) return snap;
    snap.night = shared();
    const p = snap.you && b.player(snap.you.id ?? pid);
    if (p) {
      const { belief } = b.seat(p);
      const xp = wallet(p.id).xp[belief] || 0;
      const done = night.last?.players.find((q) => q.id === p.id);
      snap.you = Object.assign({}, snap.you, {
        night: {
          coins: who(p.id).paid ? b.purse(p).coins || 0 : wallet(p.id).coins, xp, rank: levelFor(xp), nextRankXp: LEVELS.find((n) => n > xp) ?? null, ghost: ghostView(p),
          recap: done ? { purse: night.last.purses[p.id], falseWhispers: night.last.falseWhispers.filter((x) => x.to === p.id).map((x) => x.text), coins: done.coins, xp: done.xp, rankUp: done.rankUp } : null,
        },
      });
    }
    return snap;
  };
  if (api.snapshot) api.snapshot = api.getSnapshot;
  /** For the console only: what each player holds in coins. */
  api.nightPurses = () => { sync(); return Object.fromEntries([...b.S().players.values()].map((p) => [p.id, who(p.id).paid ? b.purse(p).coins || 0 : wallet(p.id).coins])); };
  /** What the roll needs from the party. */
  api.nightCards = () => b.party().map((p) => ({ items: b.seat(p).items.map((i) => i.t), profession: b.seat(p).job }));

  api.checkpoint = (...a) => {
    sync();
    const cp = base.checkpoint(...a);
    return typeof cp === 'string' ? JSON.stringify(Object.assign(JSON.parse(cp), { night })) : Object.assign(cp, { night: clone(night) });
  };
  api.restore = (cp, ...a) => {
    const c = typeof cp === 'string' ? JSON.parse(cp) : cp;
    if (c.night) Object.assign(night, clone(c.night)); // the same object: the host and the bag hold it too
    base.restore(cp, ...a);
    sync();
    return api;
  };
  sync();
  return api;
}

module.exports = { withNight, createNight, pickHaunt, levelFor, HAUNTS, MIN_PLAYERS, NIGHT_COMMANDS: COMMANDS, LESSONS };
