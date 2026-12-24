'use strict';

/*
 * haunt-bag: the player's bag around EVERY haunt engine (all 34), on top of haunt-shop.js.
 *
 *   things      bag-items.json: 211 belief items and the ordinary found things. Column `does` is a short list of verbs
 *               ("hit:20:3" = 20 damage and hold it 3 s; what follows a "!" is the price you pay). The verbs are VERBS below.
 *   starter     picked on the back of the badge, put in the bag in the lobby
 *   boxes       cabinets at spots of the house (stock, unbox). Two things per player are dealt to them before round 1, the rest is
 *               rolled when one is opened; everybody sees where they hang, only players near by learn what is inside
 *   found       what lies open: a thing in an opened box, or one that was dropped
 *   shout, job  one shout per belief and one power or passive per profession, written in the same verbs
 *   light       dark rooms take Sanity, bright ones give it back; at the floor a player panics (setLight, panic)
 *   mid-round   BAAL-lance buys at full price, Programmer and Scientist hack a discount first (bagHack)
 *   director    private true or false whispers, curses, fear, jammed doors: the work the wards and truth items are for
 *
 * Seams in an engine: _live()/_core() the state object, _drop(attack, reason), optional _free(player), and guard()/force()
 * from haunt-guard.js where Health is taken and where a strike lands. Everything else goes through the engine's own commands.
 * Locked by Ian's spec: 2 places, +1 per cleared round, at most 5 (Karen +1, never puts down); 1 s into the hand, instant away;
 * +1 use and +10% on things of your own belief; a revive is never faster; nobody's walking speed changes; no Health loss from the Director.
 */

const { withShop } = require('./haunt-shop.js');
const DATA = require('./bag-items.json');

const PLAY = ['R1', 'R2', 'R3'];
const ORDER = ['LOBBY', 'PREP', 'R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3'];
const HP = 100;
const SANITY = 100;
const FLOOR = 30;            // an item or the Director never takes Sanity below this: every rite in every haunt stays possible
const EQUIP_MS = 1000;       // LOCKED
const SLOTS = 2;             // LOCKED
const SLOTS_MAX = 5;         // LOCKED
const ROUND = 9e15;          // "until the round ends"
const KEEP = 9.9e15;         // "until it is used up"
const TICK_MS = 10000;       // calm places and curses count in steps of 10 s
const RUN_MS = 4000;         // two moves inside this time is running
const WARD_HITS = 3;         // OPEN: a warded door stops this many attacks from outside
const BOSS_HOLD_MS = 1000;   // LOCKED: a boss shakes off a long freeze after 1 s
const EVENT_MS = [30000, 55000]; // OPEN: Director pace per player
const MAX_NOTES = 6;
const MAX_REPLAYS = 32;
const COMMANDS = ['bagHold', 'bagUse', 'bagOpen', 'bagTake', 'bagDrop', 'bagSay', 'bagJob', 'bagSos', 'bagHack'];
const LIGHT = { dark: 0.25, bright: 0.55, step: 2 };  // DRAFT: room light 0..1, and the Sanity it takes or gives every 10 s
const BOXES_MAX = 10;        // DRAFT, all four: more cabinets than this do not fit on the walls of one room
const FILL = 0.55;           // chance of a thing in a box nobody dealt one to
const PITY = 3;              // after this many empty boxes in a row the next one is full
const SCARE = 0.4;           // chance that an empty box is not quite empty
const PANIC_END = 50;        // DRAFT: panic starts at the floor (30, the spec's 0 is out of reach) and ends here (the spec's floor + 20)
const LANCE = 'belief-17';   // LOCKED: BAAL-lance shops during a round at full price
const HACKERS = ['profession-56', 'profession-54']; // DRAFT: Programmer and Scientist are the spec's "Hacker"
const HACK_CAP = 30;         // LOCKED: 1% off per second, at most 30%
const HACK_COOLDOWN = 60000; // DRAFT
const HACK_NOISE = 5000;     // DRAFT: a hack is heard every 5 s
const HACK_FREE = ['reportMotion', 'reportSound', 'trackingState', 'holdAck', 'selectProfession', 'allStop', 'resume']; // anything else a player does breaks the hack
const KID_DECK = ['whisper', 'whisper', 'curse', 'sluggish', 'confused', 'spot', 'jam']; // DRAFT: no taunts, no false friends, no grabs
const SHOP_PRICE = [30, 20, 20, 30, 20]; // DRAFT: ward, water, sound, weapon, healing
/** Old engines whose boss is struck by a command of its own. */
const HIT = { dracula: 'hitDracula', queen: 'hitQueen', talos: 'hitTalos', minotaur: 'hitMinotaur' };

/** Engines that never list strike targets: the name their strike command gives the boss. */
const BOSS_NAME = { guardian: 'talos', kraken: 'kraken', leviathan: 'leviathan', mech: 'mech', mimic: 'android', pharaoh: 'pharaoh' };

const BAD = {
  curse: ['Cursed: your Sanity leaks away', 40], fear: ['Afraid: you cannot gain Sanity', 30], panic: ['Panicked: things cost double Sanity', 30],
  confused: ['Confused: your clues are blurred', 30], garbled: ['Garbled: your messages are scrambled', 30], sluggish: ['Slow hands: 3 seconds to take a thing', 40],
  sight: ['False sight: something here is not real', 40], poison: ['Poisoned: you cannot be healed', 60], stuck: ['Stuck in a web: your hands are tied', 15],
};
const GROUP = { mind: ['fear', 'panic', 'confused'], grab: ['stuck'], all: Object.keys(BAD), one: Object.keys(BAD) };
const kindsOf = (list) => list.split(/[,+]/).flatMap((k) => GROUP[k] || [k]);
const GOOD = {
  hide: 'Monsters cannot see you', quiet: 'You make no noise', might: 'You hit harder', half: 'Dread does half damage', split: 'Hits are shared',
  even: 'Next hit: half to Sanity', faster: 'Your tasks go faster', finish: 'Next task ends at once', light: 'Your light burns', walk: 'Walk calmly',
  sit: 'Sit still', carry: 'You can carry a downed friend', gift: 'Next thing is free', open: 'Next jammed door opens', grip: 'Nothing leaves your hand',
  beacon: 'Your friends know where you are', shield: 'Hits do less', dodge: 'Next hit does nothing', luck: 'Luck is with you', aegis: 'Sanity shield',
  last: 'You cannot be dropped once', room: 'One more place in the bag', where: 'You track the monster', weak: 'Next hit does double damage',
};
const MOM = { // spec, persona file: at most 4 words, warm first, then she cracks, then it was never Mom
  PREP: ["Mommy's here now.", "You're safe here.", 'Stay with Mom.'], R1: ["You're doing great.", "It can't hurt you.", 'Breathe with Mom.'],
  BREATHER_1: ["Mommy's got you.", "It's okay, sweetie."], R2: ['Do what I say.', 'Mom knows best.', "Don't ask questions."],
  BREATHER_2: ['Stay put now.', 'Stop crying now.'], R3: ['Finish the job.', "I don't care.", 'No rescue coming.'],
  COMPLETE: ['It was never Mom.', 'Good little soldiers.'], FAILED: ['You were bait.', 'I never cared.'],
};
const PLANS = {
  whisper: 'whisper to you', taunt: 'scare you', curse: 'curse you', fear: 'frighten you', panic: 'make you panic', confused: 'confuse you', garbled: 'scramble your messages',
  sluggish: 'slow your hands', sight: 'show you a false thing', poison: 'poison you', stuck: 'web you', spot: 'curse a spot', jam: 'jam a door', snatch: 'knock a thing from your hand',
  behind_friend: 'stand behind your friend',
};
const DECK = ['whisper', 'whisper', 'whisper', 'whisper', 'whisper', 'taunt', 'taunt', 'behind_friend', 'behind_friend', 'curse', 'fear', 'panic', 'confused', 'garbled', 'sluggish', 'sight', 'sight', 'poison', 'stuck', 'spot', 'jam', 'snatch'];
const CUE_TTL_MS = 15000;
const MAX_CUES = 8;

const clone = (o) => JSON.parse(JSON.stringify(o));
const ok = (extra) => Object.assign({ ok: true }, extra);
const fail = (code, message) => ({ ok: false, error: { code, message } });
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const parse = (does) => {
  const [good, price = ''] = does.split('!');
  const words = (s) => s.trim().split(/\s+/).filter(Boolean).map((w) => w.split(':'));
  return { good: words(good), price: words(price) };
};
const PASSIVE = (item) => item.does.startsWith('passive:');
const freshSeat = () => ({
  belief: null, job: null, starter: null, items: [], heldId: null, heldAt: 0, fx: {}, notes: [], cues: [], fear: null, san: SANITY, lastSan: null, seen: [],
  node: null, movedAt: -1e9, movedBefore: -1e9, tick: 0, claim: null, told: 0, nextAt: null, plan: null, said: 0, jobAt: null, once: {}, down: false,
  level: 1, panic: false, scares: 0, hack: null, hackAt: 0,
});

function withBag(bare, type, options = {}) {
  const core = bare._live || bare._core;
  const api = withShop(bare);
  if (!core) return api;
  const base = {
    dispatch: api.dispatch, advanceTo: api.advanceTo, getSnapshot: api.getSnapshot, checkpoint: api.checkpoint, restore: api.restore, addPlayer: api.addPlayer || api.join, reset: api.reset,
  };
  const haunt = DATA.haunts[type] || { name: 'the monster', win: 'Do what the round asks.', danger: 'It hunts you.' };
  const seed = (Number.isInteger(options.seed) ? options.seed : 1) >>> 0;
  const fresh = () => ({ seats: {}, n: 0, rng: (seed ^ 0x9e3779b9) >>> 0, reached: 0, phase: 'LOBBY', found: [], boxes: [], misses: 0, zones: [], stunUntil: 0, lure: null, taunt: null, stuck: {}, trail: [], claims: [] });
  let bag = fresh();
  let light = null; // 0..1 once a phone has measured the room
  const kid = () => Boolean(options.night?.kid);
  const levelOf = (id, belief) => (options.levelOf ? options.levelOf(id, belief) : 1);

  // ------------------------------------------------------------ small readers
  const S = () => core();
  const now = () => api.getNow();
  const phase = () => api.getPhase();
  const brain = () => (S().cur && typeof S().cur.stun === 'function' ? S().cur : null);
  const player = (id) => S().players.get(id);
  const seat = (p) => bag.seats[p.id];
  const engineSeat = (p) => S().eng?._state?.players?.get(p.id); // Minotaur keeps the spot of a player in its own movement engine
  const nodeOf = (p) => p.nodeId ?? engineSeat(p)?.nodeId;
  const rand = () => { bag.rng = (Math.imul(bag.rng, 1664525) + 1013904223) >>> 0; return bag.rng / 0x100000000; };
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const here = (p) => [...S().players.values()].filter((q) => q.connected && !q.downed && nodeOf(q) === nodeOf(p));
  const party = () => [...S().players.values()].filter((q) => q.connected);
  const nodes = () => base.getSnapshot().nodes || [];
  const open = () => nodes().filter((n) => !n.forbidden);
  /** Boxes hang on walls, up to a few steps from their spot, and in one small room all spots are close: two spots on still counts. The phone
   *  itself measures the metres. */
  const reach = (p, nodeId) => {
    const ways = new Map(nodes().map((n) => [n.id, n.connections || []]));
    const at = nodeOf(p);
    return at === nodeId || (ways.get(at) || []).some((n) => n === nodeId || (ways.get(n) || []).includes(nodeId));
  };
  /** Everything there is to find: lying open, or dealt to a box that nobody opened. */
  const hidden = () => [...bag.found, ...bag.boxes.filter((b) => b.state === 'UNOPENED' && b.t)];
  const label = (id) => { const n = nodes().find((x) => x.id === id); return n ? `the ${n.label.replace(/\s*\(.*\)$/, '')}` : 'nowhere'; };
  const on = (s, name) => Boolean(s.fx[name] && s.fx[name].until > now());
  const job = (s) => (s.job && DATA.jobs[s.job]) || null;
  /** The number of a passive of the seat's profession ("melee:10" -> 10), 0 when it has none. */
  const perk = (s, name, col = 1) => {
    const j = job(s);
    const w = j && !j.once && parse(j.does).good.find((x) => x[0] === name);
    return w ? Number(w[col] ?? 1) : 0;
  };
  const shopItems = (p) => p.shop?.items || p.items || [];
  const purse = (p) => (p.shop && typeof p.shop.coins === 'number' ? p.shop : p);
  const pay = (p, n) => { const w = purse(p); const was = w.coins || 0; w.coins = Math.max(0, was + n); return w.coins - was; };
  const slots = (p) => {
    const s = seat(p);
    const cleared = [3, 5].filter((n) => bag.reached >= n).length;
    const charms = s.items.filter((i) => DATA.items[i.t].does === 'passive:room' || DATA.items[i.t].does.startsWith('passive:room ')).length;
    return Math.min(SLOTS_MAX, Math.max(SLOTS + cleared, 1 + (s.carried || 0))) + perk(s, 'slots') + (on(s, 'room') ? 1 : 0) + charms;
  };
  const until = (secs, own) => (secs === 'R' ? ROUND : now() + Math.round(Number(secs) * 1000 * (1 + (own || 0) / 10)));

  function sanity(p) { return typeof p.sanity === 'number' ? p.sanity : seat(p).san; }
  function setSanity(p, v) {
    if (typeof p.sanity === 'number') p.sanity = v; else seat(p).san = v;
    seat(p).lastSan = v;
  }
  /** Adds or takes Sanity. Taking stops at FLOOR, never lifts a player who is already under it, and meets the shields first. */
  function addSanity(p, n, dread) {
    const s = seat(p);
    const was = sanity(p);
    if (n > 0) {
      if (on(s, 'fear') || was >= SANITY) return 0;
      setSanity(p, Math.min(SANITY, was + n));
    } else {
      const loss = dread ? softened(s, Math.max(0, -n - perk(s, 'calmdread'))) : -n;
      setSanity(p, Math.min(was, Math.max(FLOOR, was - loss)));
    }
    return sanity(p) - was;
  }
  function softened(s, loss) {
    if (loss > 0 && on(s, 'aegis')) {
      const cut = Math.min(s.fx.aegis.n, loss);
      s.fx.aegis.n -= cut;
      loss -= cut;
      if (s.fx.aegis.n <= 0) delete s.fx.aegis;
    }
    if (loss > 0 && !s.once.half1 && s.items.some((i) => DATA.items[i.t].does === 'passive:half1')) { s.once.half1 = true; return Math.round(loss / 2); }
    if (on(s, 'half')) loss /= 2;
    return Math.round(loss * (1 - perk(s, 'dread') / 100));
  }
  function heal(p, n) {
    if (p.downed || on(seat(p), 'poison') || p.hp >= HP) return 0;
    const was = p.hp;
    p.hp = Math.min(HP, p.hp + n);
    return p.hp - was;
  }

  /** A private line for one phone. A claim is something the Director says that may be a lie; `check` tests the last one. */
  function note(p, text, kind = 'info', claim) {
    const s = seat(p);
    const said = text;
    if ((kind === 'truth' && on(s, 'confused')) || (kind !== 'bad' && on(s, 'garbled'))) text = text.replace(/[a-z]{4,}/g, (w) => w[0] + '.'.repeat(w.length - 1));
    s.notes.push({ id: ++bag.n, text, kind });
    if (s.notes.length > MAX_NOTES) s.notes.shift();
    if (claim !== undefined) {
      s.claim = { text: said, real: claim };
      bag.claims.push({ to: p.id, text: said, real: claim });
      if (bag.claims.length > 40) bag.claims.shift();
    }
    return true;
  }
  const tell = (list, text, kind) => { for (const p of list) note(p, text, kind); return true; };

  /** Ephemeral structured AR/audio cue for one phone's DreadDirector. Never leaks to other seats. */
  function cue(p, kind, extra = {}) {
    if (!p || !bag.seats[p.id]) return false;
    const s = seat(p);
    if (!Array.isArray(s.cues)) s.cues = [];
    const t = now();
    s.cues = s.cues.filter((c) => t - c.at < CUE_TTL_MS);
    s.cues.push(Object.assign({ id: ++bag.n, kind, at: t }, extra));
    if (s.cues.length > MAX_CUES) s.cues.shift();
    return true;
  }
  const cueAll = (list, kind, extra = {}) => { for (const p of list) cue(p, kind, extra); return true; };

  // ------------------------------------------------------------ the monster, whatever the engine calls it
  const mobs = (snap) => [snap.haunt?.enemies, snap.haunt?.creatures, snap.enemies, snap.creatures].find((l) => Array.isArray(l) && l.length) || [];
  function monsterNode() {
    const b = brain();
    if (b && b.getCreatureState() !== 'Stopped') return b.getNodeId();
    const snap = base.getSnapshot();
    const lead = snap.creature?.nodeId || snap.haunt?.boss?.nodeId || snap.haunt?.brute?.nodeId || snap.haunt?.hunter?.nodeId;
    return lead || mobs(snap).find((e) => e.nodeId && e.alive !== false && e.status !== 'DEAD')?.nodeId || null;
  }
  function targets(p) {
    const snap = base.getSnapshot(p.id);
    const list = [...(snap.you?.strikeTargets || snap.haunt?.strikeTargets || [])];
    if (!list.length && bossHit(p)) list.push('boss');
    if (!list.length && BOSS_NAME[type]) {
      const at = nodes().find((n) => n.id === nodeOf(p));
      const close = (id) => at && id && (at.id === id || at.connections.includes(id));
      list.push(...mobs(snap).filter((e) => e.alive !== false && !e.dead && !(e.stunnedMs > 0 && e.killable === false) && close(e.nodeId)).map((e) => e.id));
      const lair = snap.haunt?.boss?.nodeId || snap.haunt?.android?.nodeId || snap[type]?.nodeId;
      if (!list.length && ['R2', 'R3'].includes(phase()) && (!lair || close(lair))) list.push(BOSS_NAME[type]); // the engine has the last word
    }
    return list;
  }
  function bossHit(p) {
    const b = brain();
    if (!b || !HIT[type] || !['R2', 'R3'].includes(phase())) return null;
    const at = nodes().find((n) => n.id === nodeOf(p));
    return at && (at.id === b.getNodeId() || at.connections.includes(b.getNodeId())) ? HIT[type] : null;
  }
  const isBoss = (id) => id === 'boss' || !mobs(base.getSnapshot()).some((e) => e.id === id);
  function hunted() {
    const b = brain();
    const chase = b && b.getState().chase?.targetId;
    const id = chase || (S().attacks || []).find((a) => a.targetId)?.targetId;
    if (id && player(id)) return player(id);
    const from = monsterNode();
    if (!from) return null;
    const graph = new Map(nodes().map((n) => [n.id, n.connections]));
    const dist = new Map([[from, 0]]);
    for (const q = [from]; q.length;) {
      const at = q.shift();
      for (const x of graph.get(at) || []) if (!dist.has(x)) { dist.set(x, dist.get(at) + 1); q.push(x); }
    }
    const far = (p) => dist.get(nodeOf(p)) ?? 99;
    return party().filter((p) => !p.downed).sort((x, y) => far(x) - far(y) || (x.id < y.id ? -1 : 1))[0] || null;
  }
  const hasTraitor = () => S().traitorId !== undefined || S().boss?.changelingId !== undefined || S().takenId !== undefined;
  function traitor() {
    const st = S();
    const id = st.traitorId ?? st.boss?.changelingId ?? (st.takenGone ? null : st.takenId);
    return (id && player(id)) || null;
  }
  function stunMonster(ms) {
    const b = brain();
    if (b) b.stun(ms > 3000 ? BOSS_HOLD_MS : ms);
    bag.stunUntil = Math.max(bag.stunUntil, now() + ms); // the small ones hold their attacks for the whole time
    return true;
  }
  function loseSight(p, end) {
    const b = brain();
    if (!b) return;
    b.ignorePlayer(p.id, end);
    if (b.getState().chase?.targetId === p.id) b.dropTarget();
  }
  function noise(p) { const b = brain(); if (b) b.decoy(nodeOf(p)); else bag.taunt = { id: p.id, until: now() + 5000 }; }

  // ------------------------------------------------------------ places
  const zone = (nodeId, kind) => bag.zones.find((z) => z.nodeId === nodeId && z.kind === kind && z.until > now());
  function place(nodeId, kind, end, extra) {
    bag.zones = bag.zones.filter((z) => z.nodeId !== nodeId || z.kind !== kind);
    bag.zones.push(Object.assign({ nodeId, kind, until: end }, extra));
    if ((kind === 'bar' || kind === 'peace') && brain()) {
      brain().block(nodeId, end);
      if (brain().getNodeId() === nodeId && kind === 'peace') brain().push(0);
    }
    return true;
  }

  // ------------------------------------------------------------ bad things and wards
  function warded(s, kinds) {
    if (Object.values(s.fx).some((f) => f.guard && f.until > now() && kinds.some((k) => f.guard.includes(k)))) return true;
    const key = Object.keys(s.fx).find((k) => s.fx[k].ward && kinds.some((x) => s.fx[k].ward.includes(x)));
    if (!key) return false;
    s.fx[key].n -= 1;
    if (s.fx[key].n <= 0) delete s.fx[key];
    return true;
  }
  function afflict(p, kind, secs = BAD[kind][1]) {
    const s = seat(p);
    const name = BAD[kind][0].split(':')[0];
    if (warded(s, [kind, ...['mind', 'grab'].filter((g) => GROUP[g].includes(kind))])) return note(p, `${name}? Your ward stopped it.`);
    if ((kind === 'fear' || kind === 'panic') && on(s, 'light')) return false;
    s.fx[kind] = { until: now() + secs * 1000 };
    if (kind === 'sight') s.fx.sight.fake = pick(Object.keys(DATA.items));
    return note(p, `${BAD[kind][0]}.`, 'bad');
  }
  function cure(p, list) {
    const s = seat(p);
    const has = kindsOf(list).filter((k) => on(s, k));
    const gone = list === 'one' ? has.slice(0, 1) : has;
    for (const k of gone) delete s.fx[k];
    if (gone.length) note(p, 'You feel clear again.');
    return gone.length > 0;
  }
  function freed(q) {
    const s = seat(q);
    const was = on(s, 'stuck');
    delete s.fx.stuck;
    const engine = typeof api._free === 'function' && Boolean(api._free(q));
    if (was || engine) note(q, 'You are free again.');
    return was || engine;
  }

  // ------------------------------------------------------------ damage (called from inside the engine through haunt-guard.js)
  const tauntedAway = (p) => Boolean(bag.taunt && bag.taunt.until > now() && bag.taunt.id !== p.id && player(bag.taunt.id) && !player(bag.taunt.id).downed);
  const luredAway = (at) => Boolean(bag.lure && bag.lure.until > now() && bag.lure.nodeId !== at);
  function guarded(p, amount) {
    const s = seat(p);
    if (!s || !PLAY.includes(phase())) return amount;
    const at = nodeOf(p);
    if (zone(at, 'peace') || on(s, 'hide') || bag.stunUntil > now() || tauntedAway(p) || luredAway(at)) return 0;
    if (on(s, 'dodge')) { delete s.fx.dodge; note(p, 'It went right past you.'); return 0; }
    if (warded(s, ['hit'])) { note(p, 'Your ward took the hit.'); return 0; }
    const luck = perk(s, 'dodge') + (on(s, 'luck') ? 10 : 0);
    if (luck && rand() * 100 < luck) { note(p, 'It missed you.'); return 0; }
    let left = Math.max(0, amount - perk(s, 'shield') - (on(s, 'shield') ? s.fx.shield.n : 0));
    if (perk(s, 'ink') && !purse(p).tattoo && !p.tattooPool) {
      const cut = Math.min(perk(s, 'ink') - (s.once.ink || 0), left);
      s.once.ink = (s.once.ink || 0) + cut;
      left -= cut;
    }
    if (left && on(s, 'even')) { delete s.fx.even; const half = Math.floor(left / 2); addSanity(p, -half); left -= half; }
    if (left && on(s, 'split')) {
      const ids = s.fx.split.ids.filter((id) => id !== p.id && player(id) && player(id).connected && !player(id).downed);
      const part = Math.floor(left / (ids.length + 1));
      for (const id of ids) { const q = player(id); q.hp = Math.max(1, q.hp - part); } // a shared hit never drops a friend
      left -= part * ids.length;
      if (s.fx.split.once) for (const x of Object.values(bag.seats)) if (x.fx.split?.once) delete x.fx.split;
    }
    if (left >= p.hp && p.hp > 0) {
      if (on(s, 'last')) delete s.fx.last;
      else if (perk(s, 'lastchance') && !s.once.last) s.once.last = true;
      else return left;
      note(p, 'That should have dropped you. You are still up.');
      return Math.max(0, p.hp - 10);
    }
    if (perk(s, 'second') && !s.once.second && p.hp - left < 30) { s.once.second = true; left = Math.max(0, left - 10); }
    return left;
  }

  /** Attacks that an item makes impossible are cancelled the moment they are aimed, so the phones never show a false warning. */
  function sweep() {
    const t = now();
    const st = S();
    if (!Array.isArray(st.attacks) || !st.attacks.length || typeof api._drop !== 'function') return;
    let spots = null;
    for (const a of st.attacks.slice()) {
      const p = a.targetId && player(a.targetId);
      if (!p || !st.attacks.includes(a)) continue;
      const s = seat(p);
      const from = a.creatureId || a.sourceId || a.enemyId || a.crowId || null;
      const at = nodeOf(p);
      let why = null;
      if (bag.stunUntil > t) why = 'item-stun';
      else if (from && bag.stuck[from] > t) why = 'item-stick';
      else if (on(s, 'hide')) why = 'item-hidden';
      else if (on(s, 'quiet') && t - s.movedAt < 3000) why = 'item-quiet';
      else if (zone(at, 'peace')) why = 'item-peace';
      else if (tauntedAway(p)) why = 'item-taunt';
      else if (luredAway(at)) why = 'item-lure';
      else {
        const z = zone(at, 'bar');
        if (z) {
          spots = spots || new Map(mobs(base.getSnapshot()).map((e) => [e.id, e.nodeId]));
          const stands = spots.get(from) ?? (brain() ? brain().getNodeId() : null);
          if (stands !== at) {
            why = 'item-ward';
            z.hits = (z.hits || 0) + 1;
            if (z.hits >= WARD_HITS) { z.until = 0; if (brain()) brain().block(at, 0); tell(here(p), 'The ward on this spot broke.', 'bad'); }
          }
        }
      }
      if (why) api._drop(a, why);
    }
  }

  // ------------------------------------------------------------ what the Director knows
  function safeNode(p) {
    const mon = monsterNode();
    const bad = new Set([mon, ...mobs(base.getSnapshot()).map((e) => e.nodeId)]);
    const list = open();
    const near = new Set(list.find((n) => n.id === mon)?.connections || []);
    const at = nodeOf(p);
    const beside = new Set(list.find((n) => n.id === at)?.connections || []);
    const best = list.filter((n) => n.id !== at && !bad.has(n.id)).sort((a, b) => (near.has(a.id) - near.has(b.id)) || (beside.has(b.id) - beside.has(a.id)))[0];
    return best ? best.id : null;
  }
  function clueList(p, only) {
    const at = nodeOf(p);
    const list = [];
    const lying = hidden().filter((f) => f.nodeId !== at);
    if (lying.length) { const f = lying[seat(p).told % lying.length]; list.push(`${DATA.items[f.t].name} lies in ${label(f.nodeId)}.`); }
    if (only === 'item') return list;
    const mon = monsterNode();
    if (mon) list.push(`${cap(haunt.name)} is in ${label(mon)}.`);
    const safe = safeNode(p);
    if (safe) list.push(`${cap(label(safe))} is safe right now.`);
    list.push(haunt.win);
    const prey = hunted();
    if (prey) list.push(`It wants ${prey.name} most.`);
    if (hasTraitor()) list.push(traitor() ? `${traitor().name} is not who they say.` : 'None of you is a traitor.');
    list.push(haunt.danger);
    return list;
  }

  // ------------------------------------------------------------ the verbs. Each returns true when it did something, or a sentence why not.
  const timed = () => S().holds instanceof Map;
  const NO_MONSTER = 'There is no monster in the house right now.';
  const NO_FRIEND = 'You need a friend at your spot.';
  const who = (c, w) => (w === 'me' ? [c.p] : w === 'mate' ? [c.mate] : w === 'all' ? party().filter((q) => !q.downed) : here(c.p));
  const some = (list, no) => (list.some(Boolean) ? true : no);
  const put = (c, list, name, secs, extra) => { for (const q of list) seat(q).fx[name] = Object.assign({ until: until(secs, c.own) }, extra); return true; };
  const wide = (kinds) => [...kindsOf(kinds), ...kinds.split('+')];
  const VERBS = {
    hp: (c, w, n) => some(who(c, w).map((q) => {
      if (Number(n) < 0) { q.hp = Math.max(Math.min(q.hp, 10), q.hp + Number(n)); return false; } // the price of a joke item never drops you
      return heal(q, Number(n) + perk(c.s, q === c.p ? 'heal' : 'give')) > 0;
    }), 'Health is already full, or poison stops it.'),
    san: (c, w, n) => some(who(c, w).map((q) => addSanity(q, Number(n) + (Number(n) > 0 && q !== c.p ? perk(c.s, 'givesan') : 0)) > 0), 'Sanity is already full, or fear stops it.'),
    aid: (c, n) => {
      const free = freed(c.mate);
      return heal(c.mate, Number(n) + perk(c.s, 'give')) > 0 || free || addSanity(c.mate, 20 + perk(c.s, 'givesan')) > 0 || 'Your friend needs nothing right now.';
    },
    cure: (c, w, list) => some(who(c, w).map((q) => cure(q, list)), 'There is no curse or fear to clear.'),
    clean: (c) => { const at = nodeOf(c.p); bag.zones = bag.zones.filter((z) => z.nodeId !== at || z.kind !== 'cursed'); return place(at, 'clean', ROUND); },
    ward: (c, kinds, n) => { c.s.fx[`ward-${kinds}`] = { until: KEEP, ward: wide(kinds), n: Number(n), label: `Ward ready: stops one ${kinds.split('+').join(' or ')}` }; return true; },
    guard: (c, kinds, secs) => put(c, [c.p], `guard-${kinds}`, secs, { guard: wide(kinds), label: `Safe from ${kinds.split('+').join(', ')}` }),
    hide: (c, w, secs, still) => {
      const end = until(secs, c.own);
      const list = who(c, w).filter((q) => !seat(q).panic && !seat(q).hack);
      if (!list.length) return c.s.hack ? 'You glow while you hack. Stop first.' : 'You are too loud to hide. Calm down first.';
      for (const q of list) { seat(q).fx.hide = { until: end, still: Boolean(still) }; loseSight(q, end); }
      return true;
    },
    lose: (c, secs) => VERBS.hide(c, 'me', secs),
    quiet: (c, secs, w) => { for (const q of w ? here(c.p) : [c.p]) { put(c, [q], 'quiet', secs); if (brain()) brain().hush(q.id, until(secs, c.own)); } return true; },
    peace: (c, secs) => place(nodeOf(c.p), 'peace', until(secs, c.own)),
    bar: (c, secs) => place(nodeOf(c.p), 'bar', until(secs, c.own)),
    calm: (c, secs) => place(nodeOf(c.p), 'calm', until(secs, c.own)),
    truth: (c, secs) => place(nodeOf(c.p), 'truth', until(secs, c.own)),
    watch: (c) => place(nodeOf(c.p), 'watch', ROUND),
    hit: (c, n, secs) => {
      const id = c.targetId || targets(c.p)[0];
      if (!id) return 'No monster is close enough.';
      const r = strike(c, id, Number(n) * (1 + (c.own || 0) / 10));
      if (!r.ok) return r.error.message;
      if (secs > 0) pin(id, Number(secs));
      c.hit = { targetId: id, damage: r.damage };
      return true;
    },
    stick: (c, secs) => { const id = c.targetId || targets(c.p)[0]; if (!id) return 'No monster is close enough.'; pin(id, Number(secs)); return true; },
    standdown: (c, secs) => {
      const id = c.targetId && !isBoss(c.targetId) ? c.targetId : targets(c.p).find((x) => !isBoss(x));
      if (!id) return 'There is no small monster close enough.';
      bag.stuck[id] = now() + secs * 1000;
      return true;
    },
    stun: (c, secs) => stunMonster(secs * 1000),
    soothe: (c, secs) => { if (brain()) brain().stun(3000); bag.stunUntil = Math.max(bag.stunUntil, now() + secs * 1000); return true; },
    push: (c, secs) => {
      const to = brain() && brain().push(secs * 1000);
      if (to) note(c.p, `It is driven back to ${label(to)}.`, 'truth'); else stunMonster(secs * 1000);
      return true;
    },
    lure: (c, secs) => { bag.lure = { nodeId: nodeOf(c.p), until: until(secs, c.own), next: 0 }; return true; },
    taunt: (c, secs) => { bag.taunt = { id: c.p.id, until: until(secs, c.own), next: 0 }; return true; },
    noise: (c) => { noise(c.p); return false; },
    might: (c, w, n, secs, once) => put(c, who(c, w), 'might', secs, { n: Number(n), once: Boolean(once) }),
    weak: (c) => put(c, [c.p], 'weak', 30),
    faster: (c, pct, secs) => (timed() ? put(c, [c.p], 'faster', secs, { n: Number(pct) }) : 'There are no timed tasks in this haunt.'),
    finish: (c) => { if (!timed()) return 'There are no timed tasks in this haunt.'; put(c, [c.p], 'finish', 'R'); quicken(c.p, {}); return true; },
    half: (c, secs) => put(c, [c.p], 'half', secs),
    shield: (c, n, secs) => put(c, [c.p], 'shield', secs, { n: Number(n) }),
    aegis: (c, w, n) => put(c, who(c, w), 'aegis', 'R', { n: Number(n) }),
    dodge: (c, secs) => put(c, [c.p], 'dodge', secs),
    luck: (c, secs) => put(c, [c.p], 'luck', secs),
    even: (c) => put(c, [c.p], 'even', 'R'),
    split: (c, w) => {
      const list = w === 'mate' ? [c.p, c.mate] : w === 'all' ? party().filter((q) => !q.downed) : [c.p, ...here(c.p).filter((q) => q !== c.p)].slice(0, 3);
      return list.length < 2 ? 'You need a friend for this.' : put(c, list, 'split', 'R', { ids: list.map((q) => q.id), once: w === 'all' });
    },
    save: (c) => put(c, [c.mate], 'last', 'R'),
    spot: (c) => { const list = here(c.p).filter((q) => q !== c.p); return list.length ? put(c, list, 'last', 'R') : NO_FRIEND; },
    brave: (c) => { for (const q of here(c.p)) cure(q, 'mind'); return put(c, here(c.p), 'guard-mind', 20, { guard: wide('mind'), label: 'Safe from fear' }); },
    light: (c, secs) => { cure(c.p, 'fear'); return put(c, [c.p], 'light', secs); },
    walk: (c, secs) => put(c, [c.p], 'walk', secs),
    sit: (c, secs) => put(c, [c.p], 'sit', secs),
    carry: (c) => put(c, [c.p], 'carry', 60),
    grip: (c) => put(c, [c.p], 'grip', 'R'),
    beacon: (c) => { tell(party(), `${c.p.name} is in ${label(nodeOf(c.p))}.`); return put(c, [c.p], 'beacon', 'R'); },
    gift: (c, w) => { const list = w ? [c.p] : party().filter((q) => q !== c.p); return list.length ? put(c, list, 'gift', 'R') : 'You need a friend for this.'; },
    room: (c, secs) => put(c, [c.p], 'room', secs),
    open: (c) => {
      const jam = bag.zones.find((z) => z.kind === 'jam' && z.until > now());
      if (!jam) return put(c, [c.p], 'open', 'R');
      jam.until = 0;
      return tell(party(), `The door to ${label(jam.nodeId)} is open.`);
    },
    unstick: (c, w) => some(who(c, w).map(freed), 'Nobody is stuck here.'),
    coins: (c, n) => { const got = pay(c.p, Number(n)); return Number(n) > 0 || got < 0 || 'You have no coins.'; },
    gamble: (c, n) => { if (rand() < 0.5) { pay(c.p, Number(n)); note(c.p, `You win ${n} coins.`); } else { addSanity(c.p, -10); note(c.p, 'You lose. It laughs at you.', 'bad'); } return true; },
    with: (c) => (here(c.p).length > 1 ? 'You both feel fine already.' : `STOP ${NO_FRIEND}`),
    share: () => {
      const list = party().filter((q) => !q.downed);
      const mean = Math.round(list.reduce((a, q) => a + sanity(q), 0) / list.length);
      for (const q of list) setSanity(q, mean);
      return tell(list, `Everyone is at ${mean} Sanity now.`);
    },
    call: (c) => tell(party(), `${c.p.name} calls you to ${label(nodeOf(c.p))}.`),
    show: (c) => { const list = hidden().slice(0, 2); if (list.length) tell(here(c.p), list.map((f) => `${DATA.items[f.t].name}: ${label(f.nodeId)}.`).join(' '), 'truth'); return list.length > 0 || 'Nothing is hidden any more.'; },
    find: (c) => { const f = lay(pick(Object.keys(DATA.items)), nodeOf(c.p)); return note(c.p, `You find ${DATA.items[f.t].name}. It lies at your feet.`, 'truth'); },
    where: (c, secs, w) => {
      const at = monsterNode();
      if (!at) return NO_MONSTER;
      const list = w ? party() : [c.p];
      tell(list, `${cap(haunt.name)} is in ${label(at)}.`, 'truth');
      return put(c, list, 'where', secs);
    },
    far: (c) => { const f = hidden().find((x) => x.nodeId !== nodeOf(c.p)); return f ? note(c.p, `Far away you see ${DATA.items[f.t].name}, in ${label(f.nodeId)}.`, 'truth') : false; },
    next: (c, w) => {
      const at = monsterNode();
      if (!at) return NO_MONSTER;
      const to = brain() ? brain().foresee() : null;
      return tell(w ? party() : [c.p], to ? `Next it goes to ${label(to)}.` : `It stays in ${label(at)} for now.`, 'truth');
    },
    guess: (c) => {
      const at = monsterNode();
      if (!at) return NO_MONSTER;
      const to = (brain() && brain().foresee()) || at;
      const other = pick(open().filter((n) => n.id !== to));
      const real = !other || rand() < 0.6;
      return note(c.p, `The card says: next it goes to ${label(real ? to : other.id)}.`, 'whisper', real);
    },
    who: (c, w) => { const q = hunted(); return q ? tell(w ? party() : [c.p], `It hunts ${q.name} next.`, 'truth') : 'It hunts nobody right now.'; },
    all: (c) => { const at = monsterNode(); return note(c.p, `${party().map((q) => `${q.name}: ${label(nodeOf(q))}.`).join(' ')}${at ? ` ${cap(haunt.name)}: ${label(at)}.` : ''}`, 'truth'); },
    trail: (c) => {
      const at = monsterNode();
      const list = bag.trail.length ? bag.trail : at ? [at] : [];
      return list.length ? note(c.p, `It has been in: ${list.slice(-6).map((n) => label(n).slice(4)).join(', ')}.`, 'truth') : 'It has left no tracks yet.';
    },
    safe: (c) => { const id = safeNode(c.p); return id ? note(c.p, `Go to ${label(id)}. It is safe right now.`, 'truth') : 'No spot is safe right now.'; },
    paths: (c) => {
      const bad = new Set([monsterNode(), ...mobs(base.getSnapshot()).map((e) => e.nodeId)]);
      const next = open().find((n) => n.id === nodeOf(c.p))?.connections || [];
      return note(c.p, next.map((id) => `${cap(label(id))}: ${bad.has(id) ? 'NOT safe' : 'safe'}.`).join(' '), 'truth');
    },
    check: (c, w) => {
      const claim = c.s.claim;
      if (!claim) return 'Nobody has told you anything you could test yet.';
      c.s.claim = null;
      return tell(w ? party() : [c.p], `"${claim.text}" ${claim.real ? 'That was TRUE.' : 'That was a LIE.'}`, 'truth');
    },
    clue: (c, w) => {
      const list = clueList(c.p, w);
      return list.length ? tell(w === 'all' ? party() : [c.p], list[c.s.told++ % list.length], 'truth') : 'There is nothing left to tell.';
    },
    ask: (c) => VERBS.clue(c),
    kind: (c) => note(c.p, `This is ${haunt.name}. ${haunt.win}`, 'truth'),
    rounds: (c) => note(c.p, `${Math.max(0, 3 - Number(phase().slice(-1)))} more rounds after this one. At the end waits ${haunt.name}.`, 'truth'),
    traitor: (c) => note(c.p, traitor() ? `${traitor().name} is not who they say.` : 'None of you is a traitor.', 'truth'),
    trait: (c, w) => {
      const list = w === 'all' ? party().filter((q) => q !== c.p) : w === 'me' ? [c.p] : [c.mate || here(c.p).find((q) => q !== c.p)].filter(Boolean);
      if (!list.length) return NO_FRIEND;
      const line = list.map((q) => `${q.name} carries ${seat(q).items.map((i) => DATA.items[i.t].name).join(' and ') || 'nothing'} and has ${Math.round(sanity(q))} Sanity.`).join(' ');
      return tell(w === 'all' ? [c.p] : party(), line, 'truth');
    },
    early: (c) => { const plan = c.s.plan; if (!plan) return 'The Director has nothing planned for you.'; schedule(c.s); return note(c.p, `It wanted to ${PLANS[plan]}. Not any more.`, 'truth'); },
    lie: (c) => { note(c.p, `Go to ${label(pick(open()).id)}. Something good waits there. Trust me.`, 'whisper', false); return false; },
    slow: (c, secs) => { afflict(c.p, 'sluggish', Number(secs)); return false; },
    confuse: (c, secs) => { afflict(c.p, 'confused', Number(secs)); return false; },
  };
  function pin(id, secs) {
    const ms = isBoss(id) && secs > 3 ? BOSS_HOLD_MS : secs * 1000;
    bag.stuck[id] = now() + ms;
    if (isBoss(id) && brain()) brain().stun(ms);
  }
  function mightOf(s) {
    const b = { times: on(s, 'weak') ? 2 : 1, plus: perk(s, 'melee') + (on(s, 'might') ? s.fx.might.n : 0) };
    return b.times > 1 || b.plus ? b : null;
  }
  function landed(s) { delete s.fx.weak; if (s.fx.might?.once) delete s.fx.might; }
  /** One hit with a thing from the bag, through the engine's own strike: same reach, own damage, no strike cooldown. */
  function strike(c, id, damage) {
    const st = S();
    const { p, s } = c;
    const m = mightOf(s) || { times: 1, plus: 0 };
    const total = Math.round(damage * m.times + m.plus);
    const env = { commandId: `bag:${++bag.n}:${c.commandId}`.slice(0, 120), stopGeneration: generation() };
    let r;
    if (id === 'boss') r = base.dispatch(p.id, Object.assign({ type: bossHit(p) || 'strike', amount: total }, env));
    else {
      const table = st.strikeAt instanceof Map ? st.strikeAt : null;
      const before = table ? table.get(p.id) : st.strikeAt ? st.strikeAt[p.id] : p.strikeAt;
      const set = (v) => {
        if (table) { if (v == null) table.delete(p.id); else table.set(p.id, v); } else if (st.strikeAt) { if (v == null) delete st.strikeAt[p.id]; else st.strikeAt[p.id] = v; } else p.strikeAt = v ?? null;
      };
      set(null);
      st.blow = { set: total };
      try { r = base.dispatch(p.id, Object.assign({ type: 'strike', targetId: id }, env)); } finally { delete st.blow; }
      if (S() === st && player(p.id) === p) set(before);
    }
    if (r.ok) landed(s);
    return r.ok ? ok({ damage: r.damage ?? total }) : r;
  }
  /** Shortens the hold this player just began. Never a revive (LOCKED). */
  function quicken(p, r) {
    const h = timed() && S().holds.get(p.id);
    const s = seat(p);
    if (!h || !(h.completeAt > now()) || s.once.hold === h.id) return;
    const pct = on(s, 'finish') ? 100 : Math.min(90, perk(s, 'holds') + (on(s, 'faster') ? s.fx.faster.n : 0));
    if (!pct) return;
    s.once.hold = h.id;
    delete s.fx.finish;
    h.completeAt -= Math.round((h.completeAt - now()) * (pct / 100));
    if (r.completeAt !== undefined) r.completeAt = h.completeAt;
  }

  /** Runs the verbs of a thing, a shout or a profession power. */
  function run(p, does, extra = {}) {
    const c = Object.assign({ p, s: seat(p) }, extra);
    const words = parse(does);
    if (/(^|\s)(\w+:mate|aid:)/.test(does)) {
      const q = c.targetId && player(c.targetId) ? player(c.targetId) : here(p).find((x) => x !== p);
      if (!q || q === p) return fail('NO_TARGET', NO_FRIEND);
      if (!q.connected || nodeOf(q) !== nodeOf(p)) return fail('WRONG_NODE', 'Your friend must stand at your spot.');
      if (q.downed) return fail('PLAYER_DOWNED', 'Your friend is down. Hold to revive first.');
      c.mate = q;
    }
    let did = false;
    let no = 'That would do nothing right now.';
    for (const [verb, ...args] of words.good) {
      const r = VERBS[verb](c, ...args);
      if (r === true) did = true;
      else if (typeof r === 'string') {
        if (r.startsWith('STOP ')) return fail('NO_EFFECT', r.slice(5));
        if (c.monster && verb === 'hit') return fail('OUT_OF_RANGE', r);
        no = r;
      }
    }
    if (!did) return fail('NO_EFFECT', no);
    for (const [verb, ...args] of words.price) VERBS[verb](c, ...args);
    return ok(c.hit || {});
  }

  // ------------------------------------------------------------ things
  /** The level (1 to 3) that counts for a thing of your own belief, 0 for any other. LOCKED: +1 use per level and +10% on level 1. DRAFT: +20%, +30%. */
  const own = (s, t) => (s.belief && DATA.items[t].belief === s.belief ? s.level || 1 : 0);
  function make(s, t, from) {
    const d = DATA.items[t];
    return { id: `bag-${++bag.n}`, t, uses: d.uses < 0 ? -1 : d.uses + own(s, t), readyAt: 0, from };
  }
  function lay(t, nodeId, item) { const f = { id: `found-${++bag.n}`, t, nodeId, item: item || null }; bag.found.push(f); return f; }
  const anything = () => pick(Object.keys(DATA.items));
  const shuffled = (list) => { const l = [...list]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
  /** Before round 1: one box at every spot, then second ones, and the sure things dealt out among them. */
  function stock() {
    // The walked room says where a cabinet has a place; without one it is every spot of the haunt.
    const places = (options.boxPlaces ? options.boxPlaces() : []).filter((id) => open().some((n) => n.id === id));
    const spots = shuffled(places.length ? places : open().map((n) => n.id));
    if (!spots.length) return;
    const count = places.length ? Math.min(BOXES_MAX, places.length) : Math.max(spots.length, Math.min(BOXES_MAX, party().length * 4 + 4));
    bag.boxes = Array.from({ length: count }, (_, i) => ({ id: `box-${i + 1}`, nodeId: spots[i % spots.length], t: null, state: 'UNOPENED' }));
    for (const b of shuffled(bag.boxes).slice(0, party().length * 2)) b.t = anything();
  }
  /** Between rounds some boxes that were emptied are filled and shut again; without enough of those the rest goes to unopened ones. */
  function restock(count) {
    const done = bag.boxes.filter((b) => b.state === 'LOOTED' || b.state === 'EMPTY');
    const blank = bag.boxes.filter((b) => b.state === 'UNOPENED' && !b.t);
    for (const b of [...shuffled(done), ...shuffled(blank)].slice(0, count)) { b.t = anything(); b.state = 'UNOPENED'; delete b.scare; }
  }
  /** The first hand on a box decides for everybody what is in it. */
  function unbox(p, b) {
    if (b.state !== 'UNOPENED') return;
    if (!b.t && (bag.misses >= PITY || rand() < FILL)) b.t = anything();
    if (b.t) { bag.misses = 0; b.state = 'SPAWNED'; lay(b.t, b.nodeId).box = b.id; b.t = null; return; }
    bag.misses += 1;
    b.state = 'EMPTY';
    if (!kid() && rand() < SCARE) { b.scare = true; addSanity(p, -5, true); note(p, 'Something in there looked back at you.', 'bad'); }
  }
  function giveStarter(s) {
    s.items = s.items.filter((i) => i.from !== 'starter');
    if (!s.items.some((i) => i.id === s.heldId)) s.heldId = null;
    if (s.starter) s.items.unshift(make(s, s.starter, 'starter'));
  }
  /** What was left over from the last haunt of the night. Nobody loses a thing to a smaller bag. */
  function carry(p, list) {
    const s = seat(p);
    for (const { t, uses } of list) if (DATA.items[t]) s.items.push(Object.assign(make(s, t, 'found'), { uses }));
    s.carried = list.length;
  }
  function startOver() { // same badges, new bags
    const keep = Object.entries(bag.seats);
    const { rng } = bag;
    bag = fresh();
    bag.rng = rng;
    for (const [id, was] of keep) {
      const s = (bag.seats[id] = freshSeat());
      Object.assign(s, { belief: was.belief, job: was.job, starter: was.starter, level: levelOf(id, was.belief) });
      giveStarter(s);
    }
  }

  /** From the badge: belief, profession and the thing chosen on its back. The starter can change until round 1. */
  api.setLoadout = (pid, { belief = null, profession = null, starter = null } = {}) => {
    sync();
    const s = bag.seats[pid];
    if (!s) return api;
    s.belief = belief;
    if (bag.reached < 2) s.level = levelOf(pid, belief);
    s.job = DATA.jobs[profession] ? profession : null;
    const next = DATA.items[starter] && DATA.items[starter].belief === belief ? starter : null;
    if (next !== s.starter && (bag.reached < 2 || (next && !s.starter))) { s.starter = next; giveStarter(s); }
    sync();
    return api;
  };

  // ------------------------------------------------------------ the Director
  function pickPlan(s) {
    if (kid()) return pick(KID_DECK);
    const f = s.fear;
    if (!f) return pick(DECK);
    const weighted = [...DECK];
    if (f.audio > 0.55) weighted.push('taunt', 'whisper', 'whisper');
    if (f.peripheral > 0.55) weighted.push('behind_friend', 'behind_friend', 'sight');
    if (f.darkness > 0.55) weighted.push('spot', 'panic', 'fear');
    if (f.gaze > 0.55) weighted.push('sight', 'behind_friend', 'taunt');
    return pick(weighted);
  }
  function schedule(s) {
    const shaken = (s.lastSan ?? SANITY) <= FLOOR + 5 ? 0.5 : 1; // low Sanity: it finds you twice as often
    s.nextAt = now() + Math.round((EVENT_MS[0] + rand() * (EVENT_MS[1] - EVENT_MS[0])) * shaken * (kid() ? 1.5 : 1));
    s.plan = pickPlan(s);
  }
  function whisper(p, s) {
    const mon = monsterNode();
    const spot = pick(open()).id;
    const mate = pick(party().filter((q) => q !== p));
    const f = hidden().length ? pick(hidden()) : null;
    const prey = hunted();
    const real = Boolean(zone(nodeOf(p), 'truth')) || rand() < 0.5;
    const lines = [];
    if (mon) lines.push([`${cap(haunt.name)} is in ${label(real ? mon : spot)}.`, real || spot === mon, 'monster', real ? mon : spot]);
    if (f) lines.push([`Something useful lies in ${label(real ? f.nodeId : spot)}.`, real || hidden().some((x) => x.nodeId === spot), 'item', real ? f.nodeId : spot]);
    if (mate && !kid()) lines.push([`${mate.name}: I am in ${label(real ? nodeOf(mate) : spot)}. Come.`, real || nodeOf(mate) === spot, 'friend', real ? nodeOf(mate) : spot]);
    if (prey && !kid()) lines.push([real === (prey === p) ? 'It is coming for you.' : 'It does not want you now.', real, 'prey', mon || spot]);
    const [text, truth, kind, cueNode] = lines.length ? pick(lines) : ['You are not alone in here.', true, 'ambient', spot];
    if (!truth && warded(s, ['sight'])) return note(p, 'A false voice broke on your ward.');
    if (kind === 'friend' && !truth && mate && !kid()) {
      cue(p, 'doppelganger', { targetId: mate.id, targetName: mate.name, nodeId: cueNode, text, intensity: 0.85 });
    } else {
      cue(p, 'whisper', { nodeId: cueNode, text, intensity: 0.65 });
    }
    return note(p, text, 'whisper', truth);
  }
  function direct(p, s) {
    const plan = s.plan;
    schedule(s);
    s.scares += 1;
    const at = nodeOf(p);
    if (plan === 'behind_friend') {
      const mates = party().filter((q) => q !== p && !q.downed);
      if (!kid() && mates.length && !warded(s, ['sight'])) {
        const mate = pick(mates);
        cue(p, 'behind_friend', { targetId: mate.id, targetName: mate.name, nodeId: nodeOf(mate), intensity: 0.95 });
        return note(p, `Something is standing right behind ${mate.name}.`, 'whisper', false);
      }
      return whisper(p, s);
    }
    if (plan === 'whisper' || plan === 'taunt') {
      if (warded(s, ['whisper'])) return note(p, 'Something tried to whisper to you. Your ward held.');
      if (plan === 'whisper') return whisper(p, s);
      addSanity(p, -10, true);
      const line = pick([`I can hear you breathe, ${p.name}.`, 'They already left you.', 'Look behind you.', `${p.name}. ${p.name}. ${p.name}.`]);
      cue(p, 'taunt', { text: line, intensity: 0.9 });
      return note(p, line, 'bad');
    }
    if (plan === 'spot') {
      const n = pick(open());
      if (zone(n.id, 'clean')) return false;
      place(n.id, 'cursed', now() + 90000);
      // Only cue players already standing near the cursed spot so the curse location isn't spoiled globally.
      const nearby = party().filter((q) => reach(q, n.id));
      if (nearby.length) cueAll(nearby, 'cold', { nodeId: n.id, intensity: 0.65 });
      return true;
    }
    if (plan === 'jam') {
      const free = open().filter((n) => !party().some((q) => nodeOf(q) === n.id));
      if (phase() === 'R3' || !free.length) return false; // never in the last round
      const n = pick(free);
      place(n.id, 'jam', now() + 25000);
      cueAll(party(), 'jam', { nodeId: n.id, intensity: 0.75 });
      return tell(party(), `The door to ${label(n.id)} is jammed.`, 'bad');
    }
    if (plan === 'snatch') {
      const it = s.items.find((i) => i.id === s.heldId);
      if (!it || on(s, 'grip') || perk(s, 'nodrop')) return false;
      s.items.splice(s.items.indexOf(it), 1);
      s.heldId = null;
      lay(it.t, at, it);
      cue(p, 'snatch', { itemName: DATA.items[it.t].name, intensity: 0.85 });
      return note(p, `Something knocks ${DATA.items[it.t].name} out of your hand. It lies at your feet.`, 'bad');
    }
    const okAfflict = afflict(p, plan);
    if (okAfflict && plan === 'sight' && !kid()) {
      const mates = party().filter((q) => q !== p && !q.downed);
      const mate = mates.length ? pick(mates) : null;
      cue(p, mate ? 'doppelganger' : 'hallucination', {
        targetId: mate?.id, targetName: mate?.name, nodeId: pick(open()).id, intensity: 0.85,
      });
    }
    return okAfflict;
  }

  // ------------------------------------------------------------ keeping up with the engine
  function tie() {
    for (const p of S().players.values()) {
      const s = bag.seats[p.id] || (bag.seats[p.id] = freshSeat());
      if (!p.bag || p.bag.seat !== s) Object.defineProperty(p, 'bag', { value: { seat: s, guard: (n) => guarded(p, n) }, configurable: true, writable: true }); // never serialised
      if (p.name === undefined && engineSeat(p)) Object.defineProperty(p, 'name', { value: engineSeat(p).name, configurable: true, writable: true }); // Minotaur keeps names in its movement engine too
      Object.defineProperty(p, 'bagRoom', { value: Math.max(0, slots(p) - s.items.length), configurable: true, writable: true });
    }
  }
  function turn(ph) {
    bag.phase = ph;
    const at = ORDER.indexOf(ph);
    for (const s of Object.values(bag.seats)) {
      for (const k of Object.keys(s.fx)) if (s.fx[k].until === ROUND) delete s.fx[k];
      s.said = 0;
      if (s.jobAt !== 'haunt') s.jobAt = null;
      s.nextAt = null;
    }
    bag.zones = [];
    if (brain()) for (const n of nodes()) brain().block(n.id, 0);
    bag.stuck = {};
    bag.lure = bag.taunt = null;
    if (at === 1) stock();
    if (at === 4 || at === 6) restock(party().length);
    bag.reached = Math.max(bag.reached, at);
    if (PLAY.includes(ph)) for (const p of party()) { const c = perk(seat(p), 'coins'); if (c) pay(p, c); schedule(seat(p)); }
    if (ph.startsWith('BREATHER')) for (const p of party()) { addSanity(p, 30); if (perk(seat(p), 'breather', 2)) for (const q of here(p)) addSanity(q, 10); }
    if (MOM[ph]) {
      const momLine = pick(MOM[kid() ? 'PREP' : ph]);
      const stage = ph === 'R3' || ph === 'FAILED' || ph === 'COMPLETE' ? 3 : ph === 'R2' || ph === 'BREATHER_2' ? 2 : 1;
      tell(party(), `Mom: ${momLine}`);
      cueAll(party(), 'mom', { text: momLine, phase: ph, stage, intensity: stage === 3 ? 0.9 : stage === 2 ? 0.6 : 0.3 });
    } // for children she stays Mom
    if (ph === 'COMPLETE') tell(party(), `You beat ${haunt.name}.`, 'truth');
    if (ph === 'FAILED') tell(party(), `It won. Next time: ${haunt.win}`, 'truth');
  }
  function moved(p, s, at, t) {
    const from = s.node;
    s.node = at;
    if (from === null) return;
    if (s.panic) noise(p);
    const running = t - s.movedAt < RUN_MS;
    s.movedAt = t;
    if (running) for (const k of ['walk', 'light']) if (on(s, k)) { delete s.fx[k]; note(p, k === 'light' ? 'You ran. Your light is out.' : 'You ran. The calm is gone.', 'bad'); }
    if (on(s, 'sit')) { delete s.fx.sit; note(p, 'You moved. The calm is gone.', 'bad'); }
    if (on(s, 'hide') && s.fx.hide.still) { delete s.fx.hide; if (brain()) brain().unignorePlayer(p.id); note(p, 'You moved. It can see you again.', 'bad'); }
    if (on(s, 'beacon')) tell(party().filter((q) => q !== p), `${p.name} is in ${label(at)}.`);
    if (on(s, 'carry')) {
      const q = [...S().players.values()].find((x) => x.downed && nodeOf(x) === from);
      if (q) { if (q.nodeId !== undefined) q.nodeId = at; if (engineSeat(q)) engineSeat(q).nodeId = at; seat(q).node = at; }
    }
  }
  // ------------------------------------------------------------ panic, and the shop in the middle of a round
  function panics(p, s) {
    const san = sanity(p);
    if (!s.panic && san <= FLOOR) {
      s.panic = true;
      if (on(s, 'hide')) { delete s.fx.hide; if (brain()) brain().unignorePlayer(p.id); }
      if (!on(s, 'sight') && !warded(s, ['sight'])) s.fx.sight = { until: now() + BAD.sight[1] * 1000, fake: pick(Object.keys(DATA.items)) };
      cue(p, 'panic', { intensity: 1.0 });
      note(p, 'You panic. You are loud and cannot hide. Find light, or a calm spot.', 'bad');
    } else if (s.panic && san >= PANIC_END) { s.panic = false; note(p, 'You breathe again. The panic is over.'); }
  }
  const hackPct = (s) => (s.hack ? Math.min(HACK_CAP, Math.floor((now() - s.hack.at) / 1000)) : 0);
  function endHack(p, s, why) {
    if (!s.hack) return;
    s.hack = null;
    s.hackAt = now() + HACK_COOLDOWN;
    if (!why) return;
    noise(p);
    tell(party(), `The shop caught ${p.name} hacking.`, 'bad');
  }
  function hacking(p, s, t) {
    if (!s.hack) return;
    if (p.downed || !p.connected || p.hp < s.hack.hp || nodeOf(p) !== s.hack.nodeId || !PLAY.includes(phase())) return endHack(p, s, true);
    s.hack.hp = p.hp;
    if (t >= s.hack.loud) { s.hack.loud = t + HACK_NOISE; noise(p); }
  }
  const hackBlocked = (s) => {
    if (!HACKERS.includes(s.job)) return 'Only a Programmer or a Scientist can hack the shop.';
    if (!PLAY.includes(phase())) return 'You can only hack during a round.';
    return now() < s.hackAt ? `The shop is watching. Ready in ${Math.ceil((s.hackAt - now()) / 1000)} seconds.` : null;
  };
  const shopOpen = (s) => phase().startsWith('BREATHER') || (PLAY.includes(phase()) && (s.belief === LANCE || Boolean(s.hack)));

  function sync() {
    const ph = phase();
    if (ph === 'LOBBY' && bag.reached > 0) startOver();
    tie();
    if (ph !== bag.phase && ph !== 'STOPPED') turn(ph);
    const t = now();
    const play = PLAY.includes(ph) && !S().hostPaused;
    const b = play ? brain() : null;
    const mon = b ? b.getNodeId() : null;
    if (mon && bag.trail[bag.trail.length - 1] !== mon) {
      bag.trail.push(mon);
      if (bag.trail.length > 12) bag.trail.shift();
      const z = zone(mon, 'watch');
      if (z) { z.until = 0; tell(party(), `The watcher sees it: ${haunt.name} is in ${label(mon)}.`, 'truth'); }
    }
    if (bag.lure && bag.lure.until <= t) bag.lure = null;
    if (bag.taunt && bag.taunt.until <= t) bag.taunt = null;
    const pull = bag.lure || bag.taunt;
    if (b && pull && !(pull.next > t)) {
      const to = pull.nodeId || (player(pull.id) && nodeOf(player(pull.id)));
      pull.next = t + 3000;
      if (to && mon !== to) b.decoy(to);
    }
    for (const p of S().players.values()) {
      const s = seat(p);
      const at = nodeOf(p);
      if (s.node !== at) moved(p, s, at, t);
      hacking(p, s, t);
      const san = sanity(p);
      if (play && s.lastSan !== null && san < s.lastSan && san > 0) { // the haunt itself took Sanity: the shields give part of it back
        const loss = s.lastSan - san;
        setSanity(p, Math.min(SANITY, san + Math.max(0, loss - softened(s, loss))));
      } else s.lastSan = san;
      if (s.down && !p.downed) {
        for (const q of here(p)) {
          const [hp, sn] = [perk(seat(q), 'revive', 1), perk(seat(q), 'revive', 2)];
          if (q !== p && (hp || sn)) { p.hp = Math.min(HP, p.hp + hp); addSanity(p, sn); }
        }
      }
      if (p.downed && !s.down) for (const k of Object.keys(s.fx)) if (BAD[k]) delete s.fx[k];
      s.down = Boolean(p.downed);
      for (const k of Object.keys(s.fx)) {
        if (s.fx[k].until > t) continue;
        delete s.fx[k];
        if ((k === 'walk' || k === 'sit') && !p.downed) { addSanity(p, 20); note(p, 'You are calm again.'); }
      }
      if (!play || p.downed || !p.connected) continue;
      panics(p, s);
      if (s.nextAt !== null && t >= s.nextAt) direct(p, s);
      if (t - s.tick < TICK_MS) continue;
      s.tick = t;
      if (on(s, 'light')) addSanity(p, 5);
      else if (light !== null && light < LIGHT.dark) addSanity(p, kid() ? -LIGHT.step / 2 : -LIGHT.step, true);
      if (light !== null && light > LIGHT.bright) addSanity(p, LIGHT.step);
      if (zone(at, 'calm')) addSanity(p, 10);
      if (on(s, 'curse')) addSanity(p, -5, true);
      if (zone(at, 'cursed')) { addSanity(p, -5, true); note(p, 'This spot is cursed.', 'bad'); }
    }
    if (play) sweep();
  }

  // ------------------------------------------------------------ commands
  const generation = () => S().stopGeneration ?? S().eng?._state?.stopGeneration;
  function refuse(p, cmd) {
    if (!p) return fail('UNKNOWN_PLAYER', 'You are not in this haunt.');
    if (typeof cmd.commandId !== 'string' || !cmd.commandId.trim()) return fail('INVALID_COMMAND', 'commandId required');
    if (!p.connected) return fail('NOT_CONNECTED', 'You are not connected.');
    if (cmd.stopGeneration !== generation()) return fail('STALE_GENERATION', 'The game was stopped in between. Try again.');
    if (S().hostPaused) return fail('HOST_PAUSED', 'The game is paused until the host is back.');
    if (phase() === 'STOPPED') return fail('STOPPED', 'The game is stopped.');
    if (cmd.type === 'bagSos') return p.downed ? null : fail('NOT_DOWN', 'You are not down.');
    return p.downed ? fail('PLAYER_DOWNED', 'You are down.') : null;
  }
  const price = (s, d) => (on(s, 'gift') ? 0 : d.cost * (on(s, 'panic') ? 2 : 1));
  const SHAKEN = 'You are too shaken for this. Get Sanity back first.';
  /** Why this thing cannot be used now, or null. */
  function blocked(p, s, it) {
    const d = DATA.items[it.t];
    if (PASSIVE(d)) return 'It works by itself while you carry it.';
    if (!PLAY.includes(phase())) return 'Wait for the round to start.';
    if (on(s, 'stuck') && !d.does.includes('unstick:me')) return 'Your hands are tied. Wait, or let a friend free you.';
    if (it.readyAt > now()) return `Ready in ${Math.ceil((it.readyAt - now()) / 1000)} seconds.`;
    const cost = it.from === 'shop' ? 0 : price(s, d);
    return cost > 0 && sanity(p) - cost < FLOOR ? SHAKEN : null;
  }
  // Outside a round the engine clock stands still, so there a thing is in the hand at once.
  const equipLeft = (s) => (s.heldId && PLAY.includes(phase()) ? Math.max(0, s.heldAt + (on(s, 'sluggish') ? 3 : 1) * EQUIP_MS - now()) : 0);
  const shopView = (p) => shopItems(p).map((i) => ({ id: i.instanceId, t: i.sourceId, uses: i.uses, readyAt: 0, from: 'shop' }));
  const sayBlocked = (p, s) => {
    const v = DATA.phrases[s.belief];
    if (!v) return 'Choose a belief on your badge first.';
    if (!PLAY.includes(phase())) return 'Wait for the round to start.';
    if (s.said >= (perk(s, 'again') ? 2 : 1)) return 'You said it already. Next round again.';
    return v.cost && sanity(p) - v.cost < FLOOR ? SHAKEN : null;
  };
  const jobBlocked = (s) => {
    const j = job(s);
    if (!j) return 'Choose a profession on your badge first.';
    if (!j.once) return 'It works by itself.';
    if (!PLAY.includes(phase())) return 'Wait for the round to start.';
    return s.jobAt === null ? null : `You did this already. ${j.once === 'haunt' ? 'Once per haunt.' : 'Next round again.'}`;
  };

  function command(p, s, cmd) {
    const all = [...s.items, ...shopView(p)];
    const it = all.find((i) => i.id === cmd.itemId);
    switch (cmd.type) {
      case 'bagHold': {
        if (cmd.itemId === 'none') { s.heldId = null; return ok({ heldId: null }); }
        if (!it) return fail('ITEM_NOT_OWNED', 'That is not in your bag.');
        if (s.heldId !== it.id) { s.heldId = it.id; s.heldAt = now(); }
        return ok({ heldId: it.id, equipInMs: equipLeft(s) });
      }
      case 'bagUse': {
        if (!it) return fail('ITEM_NOT_OWNED', 'That is not in your bag.');
        if (s.heldId !== it.id) return fail('NOT_IN_HAND', 'Take it in your hand first.');
        if (equipLeft(s) > 0) return fail('NOT_READY', 'It is not in your hand yet.');
        const no = blocked(p, s, it);
        if (no) return fail('NOT_USABLE', no);
        if (it.from === 'shop') {
          const r = base.dispatch(p.id, Object.assign({ type: 'useItem', commandId: `bag:${++bag.n}:${cmd.commandId}`.slice(0, 120), stopGeneration: cmd.stopGeneration, itemId: it.id }, cmd.targetId ? { targetId: cmd.targetId } : {}));
          if (!shopItems(p).some((i) => i.instanceId === it.id)) s.heldId = null;
          return r;
        }
        const d = DATA.items[it.t];
        const cost = price(s, d);
        const gift = on(s, 'gift');
        const r = run(p, d.does, { targetId: cmd.targetId, monster: d.target === 'monster', own: own(s, it.t), commandId: cmd.commandId });
        if (!r.ok) return r;
        if (cost) setSanity(p, sanity(p) - cost);
        if (gift) delete s.fx.gift;
        it.uses -= 1;
        it.readyAt = now() + d.cd;
        if (it.uses <= 0) { s.items.splice(s.items.indexOf(it), 1); s.heldId = null; }
        return Object.assign(r, { typeId: it.t, remainingUses: it.uses });
      }
      case 'bagOpen': {
        const b = bag.boxes.find((x) => x.id === cmd.itemId);
        if (!b) return fail('NOT_HERE', 'It is not here any more.');
        // The phone asks by itself, so a no is no error: the box simply stays shut.
        if (reach(p, b.nodeId) && !on(s, 'stuck')) unbox(p, b);
        return ok({ boxId: b.id, state: b.state });
      }
      case 'bagTake': {
        if (on(s, 'sight') && cmd.itemId === 'found-0') { delete s.fx.sight; addSanity(p, -5, true); note(p, 'Your hand goes right through it. It was never there.', 'bad'); return ok({ fake: true }); }
        const f = bag.found.find((x) => x.id === cmd.itemId);
        if (!f || !(f.box ? reach(p, f.nodeId) : f.nodeId === nodeOf(p))) return fail('NOT_HERE', 'It is not here any more.');
        if (on(s, 'stuck')) return fail('STUCK', 'Your hands are tied.');
        if (zone(f.nodeId, 'cursed')) return fail('CURSED', 'This spot is cursed. Clean it first, or wait.');
        if (all.length >= slots(p)) return fail('BAG_FULL', perk(s, 'nodrop') ? 'Your bag is full, and you never put anything down.' : 'Your bag is full. Put something down first.');
        bag.found.splice(bag.found.indexOf(f), 1);
        const from = bag.boxes.find((b) => b.id === f.box);
        if (from) from.state = 'LOOTED';
        const got = f.item || make(s, f.t, 'found');
        s.items.push(got);
        if (!f.item && perk(s, 'finder')) pay(p, perk(s, 'finder'));
        if (PASSIVE(DATA.items[f.t]) && / noise/.test(DATA.items[f.t].does)) noise(p);
        return ok({ itemId: got.id, typeId: got.t });
      }
      case 'bagDrop': {
        if (!it) return fail('ITEM_NOT_OWNED', 'That is not in your bag.');
        if (perk(s, 'nodrop')) return fail('NEVER', 'You never put anything down.');
        if (it.from === 'shop') return fail('BOUGHT', 'You paid for this. Use it up.');
        if (!nodeOf(p) || phase() === 'LOBBY') return fail('WRONG_PHASE', 'Wait until the haunt begins.');
        s.items.splice(s.items.indexOf(it), 1);
        if (s.heldId === it.id) s.heldId = null;
        return ok({ foundId: lay(it.t, nodeOf(p), it).id });
      }
      case 'bagSay': {
        const v = DATA.phrases[s.belief];
        const no = sayBlocked(p, s);
        if (no) return fail('NOT_USABLE', no);
        const r = run(p, v.does, { commandId: cmd.commandId });
        if (!r.ok) return r;
        if (v.cost) setSanity(p, sanity(p) - v.cost);
        s.said += 1;
        tell(here(p).filter((q) => q !== p), `${p.name}: "${v.phrase}"`);
        return Object.assign(r, { phrase: v.phrase });
      }
      case 'bagJob': {
        const no = jobBlocked(s);
        if (no) return fail('NOT_USABLE', no);
        const r = run(p, job(s).does, { targetId: cmd.targetId, commandId: cmd.commandId });
        if (r.ok) s.jobAt = job(s).once;
        return r;
      }
      case 'bagHack': {
        if (cmd.on === false) { if (!s.hack) return fail('NOT_HACKING', 'You are not hacking.'); endHack(p, s); return ok(); }
        const no = s.hack ? 'You are hacking already.' : hackBlocked(s);
        if (no) return fail('NOT_USABLE', no);
        if (on(s, 'hide')) { delete s.fx.hide; if (brain()) brain().unignorePlayer(p.id); }
        s.hack = { at: now(), hp: p.hp, nodeId: nodeOf(p), loud: now() };
        return ok({ capMs: HACK_CAP * 1000 });
      }
      default: // bagSos
        if (now() - (s.once.sos ?? -1e9) < 5000) return fail('TOO_FAST', 'They heard you. Wait a moment.');
        s.once.sos = now();
        tell(party().filter((q) => q !== p), `${p.name} is down in ${label(nodeOf(p))} and calls for help.`, 'bad');
        return ok();
    }
  }

  // The shop between rounds: goods in your own belief's style next to the old four. Ward, water, sound, weapon, healing.
  function goods(s) {
    if (!s.belief) return [];
    const mine = Object.entries(DATA.items).filter(([, d]) => d.belief === s.belief && !PASSIVE(d));
    const first = (re, other) => (mine.find(([, d]) => re.test(d.does)) || [other])[0];
    const ids = [first(/ward:|guard:|half:/, 'D84'), 'COM-01', first(/call|stun|soothe|quiet/, 'D09'), first(/^hit:/, 'COM-24'), first(/hp:|san:/, 'COM-67')];
    return [...new Set(ids)].map((t) => {
      const d = DATA.items[t];
      return { id: `bag:${t}`, sourceId: t, name: d.name, cost: SHOP_PRICE[ids.indexOf(t)], uses: d.uses + own(s, t), target: d.target, effect: d.text };
    });
  }
  function buy(p, s, cmd) {
    if (!shopOpen(s)) return fail('WRONG_PHASE', 'The shop is only open between rounds.');
    const g = goods(s).find((x) => x.id === cmd.itemId);
    if (!g) return fail('INVALID_ITEM', 'The shop does not sell that.');
    if (s.items.length + shopItems(p).length >= slots(p)) return fail('BAG_FULL', 'Your bag is full.');
    const cost = Math.ceil(g.cost * (1 - hackPct(s) / 100));
    if ((purse(p).coins || 0) < cost) return fail('INSUFFICIENT_COINS', `You need ${cost} coins.`);
    pay(p, -cost);
    endHack(p, s); // one hack, one thing
    const it = make(s, g.sourceId, 'found');
    s.items.push(it);
    return ok({ item: { instanceId: it.id, id: g.id, sourceId: g.sourceId, name: g.name, uses: it.uses }, coins: purse(p).coins });
  }

  function engineCommand(pid, cmd, real) {
    const p = player(pid);
    const s = p && seat(p);
    if (p && cmd?.type === 'move') {
      const jam = zone(cmd.toNodeId, 'jam');
      if (jam && cmd.toNodeId !== nodeOf(p)) {
        if (!on(s, 'open')) return fail('JAMMED', `The door to ${label(cmd.toNodeId)} is jammed for ${Math.ceil((jam.until - now()) / 1000)} seconds. Go round, or open it.`);
        delete s.fx.open;
        jam.until = 0;
      }
    }
    const st = S();
    const swing = p && cmd && (cmd.type === 'strike' || /^hit[A-Z]/.test(cmd.type)) ? mightOf(s) : null;
    if (swing) {
      st.blow = swing;
      if (Number.isInteger(cmd.amount)) cmd = Object.assign({}, cmd, { amount: Math.min(200, cmd.amount * swing.times + swing.plus) });
    }
    let r;
    try { r = base.dispatch(pid, cmd, real); } finally { if (swing) delete st.blow; }
    const q = player(pid);
    if (r.ok && !r.replayed && q && bag.seats[pid]) {
      if (!HACK_FREE.includes(cmd.type)) endHack(q, seat(q), true);
      if (swing) landed(seat(q));
      quicken(q, r);
      const t = perk(seat(q), 'taught');
      if (t && /^(finish|complete)/.test(cmd.type)) for (const x of here(q)) addSanity(x, t);
    }
    sync();
    return r;
  }
  api.dispatch = api.command = (pid, cmd, real) => {
    sync();
    const ours = cmd && (COMMANDS.includes(cmd.type) || (cmd.type === 'shopBuy' && String(cmd.itemId).startsWith('bag:')));
    if (!ours) return engineCommand(pid, cmd, real);
    const s = bag.seats[pid];
    const seen = s && s.seen.find(([id]) => id === cmd.commandId);
    if (seen) return Object.assign(clone(seen[1]), { replayed: true });
    if (Number.isFinite(real)) { base.advanceTo(real); sync(); }
    const p = player(pid);
    let r = refuse(p, cmd);
    if (r) return r;
    r = cmd.type === 'shopBuy' ? buy(p, seat(p), cmd) : command(p, seat(p), cmd);
    if (r.ok && ['bagUse', 'bagTake', 'bagDrop', 'bagJob'].includes(cmd.type)) endHack(p, s, true);
    s.seen.push([cmd.commandId, clone(r)]);
    if (s.seen.length > MAX_REPLAYS) s.seen.shift();
    sync();
    return r;
  };
  api.advanceTo = (...a) => { sync(); const r = base.advanceTo(...a); sync(); return r; };
  if (base.addPlayer) api.addPlayer = (...a) => { const r = base.addPlayer(...a); sync(); return r; };
  if (api.join) api.join = api.addPlayer;
  if (base.reset) api.reset = (...a) => { base.reset(...a); startOver(); return api; };

  const left = (t) => (t >= ROUND ? -1 : Math.max(0, Math.ceil((t - now()) / 1000) * 1000)); // whole seconds, so a quiet phone gets no new frame each tick
  function view(p) {
    const s = seat(p);
    const near = targets(p);
    const mates = here(p).filter((q) => q !== p).map((q) => q.id);
    const mon = on(s, 'where') ? monsterNode() : null;
    const items = [...s.items, ...shopView(p)].map((i) => {
      const d = DATA.items[i.t];
      const list = d.target === 'monster' ? near : d.target === 'player' ? mates : [];
      const alone = d.target === 'player' && i.from !== 'shop'; // the shop's snack and handshake also work on yourself
      const why = blocked(p, s, i) || (alone && !list.length ? NO_FRIEND : d.target === 'monster' && !list.length ? 'No monster is close enough.' : '');
      return {
        instanceId: i.id, typeId: i.t, name: d.name, effect: d.text, uses: i.uses, usesMax: d.uses < 0 ? -1 : Math.max(i.uses, d.uses), cost: PASSIVE(d) || i.from === 'shop' ? 0 : price(s, d),
        readyInMs: left(i.readyAt), passive: PASSIVE(d), target: d.target, targets: list, usable: !why, why, from: i.from,
      };
    });
    const lying = p.downed ? [] : bag.found.filter((f) => (f.box ? reach(p, f.nodeId) : f.nodeId === nodeOf(p))).map((f) => Object.assign({ id: f.id, typeId: f.t, name: DATA.items[f.t].name }, f.box ? { boxId: f.box } : {}));
    lying.sort((x, y) => Boolean(x.boxId) - Boolean(y.boxId)); // what lies at your feet first
    if (on(s, 'sight') && !p.downed) lying.push({ id: 'found-0', typeId: s.fx.sight.fake, name: DATA.items[s.fx.sight.fake].name });
    const v = DATA.phrases[s.belief];
    const j = job(s);
    return {
      slots: slots(p), heldId: s.heldId, equipInMs: Math.ceil(equipLeft(s) / 250) * 250, sanity: Math.round(sanity(p)), sanityMax: SANITY, items, here: lying,
      // where every box hangs is no secret; what is in it is, until somebody near by looks (here)
      boxes: bag.boxes.map((b) => Object.assign({ id: b.id, nodeId: b.nodeId, state: b.state }, b.scare && reach(p, b.nodeId) ? { scare: true } : {})),
      effects: Object.entries(s.fx).filter(([, f]) => f.until > now()).map(([id, f]) => ({
        id, label: BAD[id] ? BAD[id][0] : id === 'where' && mon ? `${cap(haunt.name)}: ${label(mon).slice(4)}` : f.label || GOOD[id] || id, msLeft: left(f.until), good: !BAD[id],
      })),
      spot: ['peace', 'bar', 'calm', 'truth', 'cursed'].filter((k) => zone(nodeOf(p), k)),
      notes: s.notes.slice(),
      cues: (s.cues || []).filter((c) => now() - c.at < CUE_TTL_MS && phase() !== 'STOPPED'),
      panic: s.panic,
      shop: { open: shopOpen(s), midRound: shopOpen(s) && !phase().startsWith('BREATHER'), hack: HACKERS.includes(s.job) ? { active: Boolean(s.hack), percent: hackPct(s), max: HACK_CAP, usable: !s.hack && !hackBlocked(s), why: s.hack ? '' : hackBlocked(s) || '' } : null },
      phrase: v ? { text: v.phrase, effect: v.text, cost: v.cost, usable: !sayBlocked(p, s), why: sayBlocked(p, s) || '' } : null,
      job: j ? { name: j.name, effect: j.text, passive: !j.once, usable: !jobBlocked(s), why: jobBlocked(s) || '' } : null,
    };
  }
  /** Public: what each player holds. Private to the viewer: the bag, the things at their spot, their effects and messages. */
  api.getSnapshot = (pid, ...rest) => {
    sync();
    const snap = base.getSnapshot(pid, ...rest);
    if (!snap || !Array.isArray(snap.players)) return snap;
    snap.bagVersion = 1;
    snap.players = snap.players.map((q) => {
      const p = player(q.id);
      const s = bag.seats[q.id];
      const held = p && s && equipLeft(s) === 0 && [...s.items, ...shopView(p)].find((i) => i.id === s.heldId);
      return Object.assign({}, q, { bagHeld: held ? held.t : null });
    });
    const p = snap.you && player(snap.you.id ?? pid);
    if (p) {
      snap.you = Object.assign({}, snap.you, { bag: view(p) });
      const shop = snap.haunt?.shop;
      if (shop?.catalog) snap.haunt.shop = Object.assign({}, shop, { catalog: [...shop.catalog, ...goods(seat(p))] });
    }
    return snap;
  };
  if (api.snapshot) api.snapshot = api.getSnapshot;

  api.checkpoint = (...a) => {
    sync();
    const cp = base.checkpoint(...a);
    return typeof cp === 'string' ? JSON.stringify(Object.assign(JSON.parse(cp), { bag })) : Object.assign(cp, { bag: clone(bag) });
  };
  api.restore = (cp, ...a) => {
    base.restore(cp, ...a);
    const c = typeof cp === 'string' ? JSON.parse(cp) : cp;
    if (c.bag) bag = Object.assign({ boxes: [], misses: 0 }, clone(c.bag));
    sync();
    return api;
  };
  /** Room light 0..1 from the phones; null while nobody has measured it. */
  api.setLight = (level) => { light = Number.isFinite(level) ? level : null; };
  /** Live per-player fear telemetry vector (numbers 0..1 only) to bias the Director deck. */
  api.setFearProfile = (pid, profile) => {
    tie();
    const s = bag.seats[pid];
    if (!s || !profile || typeof profile !== 'object') return;
    const clamp01 = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.5);
    s.fear = {
      audio: clamp01(profile.audio),
      peripheral: clamp01(profile.peripheral),
      darkness: clamp01(profile.darkness),
      gaze: clamp01(profile.gaze),
    };
  };
  /** For haunt-night.js only. */
  api._bag = { carry, S, now, phase, player, party, seat, nodeOf, open, label, pick, on, warded, note, tell, cue, cueAll, addSanity, pay, purse, place, refuse, sync, claims: () => bag.claims };
  sync();
  return api;
}

module.exports = { withBag, BAG_ITEMS: DATA.items, BAG_DATA: DATA, BAG_COMMANDS: COMMANDS };
