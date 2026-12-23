'use strict';

/*
 * "Smoke in the Lamp" (H5-02.lamp-wish) authoritative haunt engine on haunt-kit.js.
 * Spec: C:/haunt-work/wave15/specs/H5-02-smoke-in-the-lamp.md. Tags: LOCKED = owner lock; OWNER = approved proposal;
 * RULING = overseer; DESIGN DRAFT = invented by the spec.
 *
 * A wish spirit leaks out of an old lamp. Every phone privately holds some words that would go wrong. The team pools them
 * out loud, one player holds the lamp open at hall, another holds the sentence at spine, and the server alone judges it.
 * A wrong sentence is twisted and the answer is drawn again. The Smoke cannot be struck, only out-worded; the spirit
 * ends sealed or freed.
 */

const { buildGraph } = require('./engine.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const { soak, force } = require('./haunt-shop.js');

const {
  createHauntKit, createMulberry32, mixSeed32, normalizeNonce, freshNonce, floorMs, clone, fail, ok,
  PLAY, MOVING, TERMINAL, MAX_PLAYERS, BREATHER_MS, DISCONNECT_GRACE_MS,
} = require('./haunt-kit.js');

const SCENARIO_ID = 'H5-02.lamp-wish';
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const HAUNT_NAME = 'Smoke in the Lamp';
const SEALED_OUTCOME = 'LAMP_SEALED';
const FREED_OUTCOME = 'LAMP_FREED';
const TWISTED_X3_OUTCOME = 'LAMP_WISH_TWISTED_X3';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';
const INSUFFICIENT_ROSTER_OUTCOME = 'INSUFFICIENT_ROSTER';
const ROUND_TIME_UP_OUTCOME = 'ROUND_TIME_UP';

const LAMP_NODE = 'hall';
const DESK_NODE = 'spine';
const SMOKE_NODE = 'spine';
const PAGE_NODES = ['corner-a', 'tribute-door', 'mouth'];
const SPAWN_CYCLE = ['corner-a', 'corner-b', 'spine'];
const LAMP_KIND = 'lamp-open';
const WISH_KIND = 'lamp-wish';

const MIN_PLAYERS = 1;
const WISH_MS = 5000;
const WISH_CAP_MS = 8000;
const LAMP_CAP_MS = 20000;
const HOLD_COOLDOWN_MS = 3000;
// A hold that ends for one of these reasons costs no cooldown (safety stops, round bookkeeping).
const NO_COOLDOWN_REASONS = ['all-stop', 'host-disconnected', 'host-expired', 'stop-generation', 'round-cleared', 'complete', 'failed', 'seat-expired'];
const PAGE_AT_MS = [0, 40000, 82000]; // tuned from 30/60, 35/70 then 38/76 s so an ordinary R3 reaches 90 s
const OFFER_FIRST_MS = 20000;
const OFFER_EVERY_MS = 30000;
const OFFER_OPEN_MS = 8000;
const OFFER_CAP = 2;
const OFFER_HEAL = 40;
const OFFER_TEXT = 'Let me mend you.';
const LOOKALIKE_LINE = 'That was my word, not yours.';
const TIER_CAP = 2;
const LUNGE_FIRST_MS = 7000;
const LUNGE_TELL_MS = 1500;
const LUNGE_EVERY_MS = [11000, 9000, 7000];
const LUNGE_STRETCH_PCT = [200, 140]; // solo and duo lunge less often: fewer heroes to share the hits or revive
const LUNGE_DAMAGE = 20; // LOCKED
const TWO_NODE_SEATS = 5;
const WISP_HEALTH = 20; // LOCKED
const WISP_DAMAGE = 10; // LOCKED
const WISP_MOVE_EVERY_MS = 4000;
const WISP_ATTACK_EVERY_MS = 6000;
const WISP_STAGGER_MS = 1500;
const WISP_TELL_MS = 1000;
const WISP_REFILL_MS = 30000;
const WISP_CAP = 12;
const R1_WISPS = 3;
const R2_WAVES = 2;
const WISPS_PER_WAVE = 2;
const ROUND_LIMIT_MS = [300000, 300000, 360000];
const TWIST_LOSS = 3;
const BOSS_HP_PARTY = 200; // LOCKED (shown only: the Smoke cannot be struck)
const BOSS_HP_SOLO = 100; // LOCKED
const STRIKE_DAMAGE = 20; // LOCKED
const PUNCH_DAMAGE = 10; // LOCKED
const STRIKE_COOLDOWN_MS = 1000;
const STRIKE_RANGE_HOPS = 1;
const SIDESTEP_WINDOW_MS = 500;
const PLAYER_HP = 100;
const REVIVE_MS = 3000;
const REVIVE_HP = 50;
const TRACKING_IMMUNITY_DELAY_MS = 2500;

const ENDINGS = [{ id: 'seal', text: 'rest there sealed' }, { id: 'free', text: 'go free, owing nothing' }];
const PRACTICE = [ // the first word of each pair is the good one; the trap is public
  [['sit down'], ['stand up', 'It stands up, and so does every chair.']],
  [['on the chair'], ['on the roof', 'It is on the roof now. Fetch a ladder.']],
];

// [word, lookalike, twist line] per set, per slot. Data only: which word is true is drawn per wish.
const WORD_SETS = [
  [ // The Old Lamp
    [
      ['drift home', 'drift along', 'It drifts, and the whole house drifts with it.'],
      ['return softly', 'return slowly', 'So softly you will never know it came back.'],
      ['fold itself', 'roll itself', 'It folds, with your hallway folded inside.'],
      ['go unseen', 'go unheard', 'Unseen, yes. Still here.'],
    ],
    [
      ['into the brass lamp', 'into the glass lamp', 'A brass lamp! It chose the one on your neighbour\'s shelf.'],
      ['below the lid', 'below the lip', 'The lid of the soup pot. Dinner is spoiled.'],
      ['where it first woke', 'where it last woke', 'It woke in your dreams, so back it goes.'],
      ['inside its own flame', 'inside its own shade', 'Now the flame walks around the room.'],
    ],
    [
      ['before dawn', 'before noon', 'Before dawn. Some dawn. Not this year\'s.'],
      ['at this very breath', 'at this very blink', 'You were still breathing out. So was it.'],
      ['when the clock next strikes', 'when the clock last strikes', 'Your clock does not strike.'],
      ['while we are watching', 'while we are waiting', 'You blinked.'],
    ],
    [
      ['carrying nothing of ours', 'carrying nothing of yours', 'It carries nothing, and drops your shoes out of the window.'],
      ['leaving all as it was', 'leaving all as it is', 'As it was: a hundred years ago. Mind the dust.'],
      ['granting no more wishes', 'granting no new wishes', 'No more wishes. The old ones all come due.'],
      ['with no door left open', 'with no drawer left open', 'Every door shuts, with you on the wrong side.'],
    ],
  ],
  [ // The Full House
    [
      ['pour back', 'pour out', 'It pours, and fills your boots.'],
      ['curl up', 'curl round', 'It curls up in your bed.'],
      ['slip away', 'slip aside', 'Away from you, into your friend.'],
      ['gather itself', 'tidy itself', 'It gathers itself and every sock you own.'],
    ],
    [
      ['to the bottom of the lamp', 'to the back of the lamp', 'A lamp with no bottom. It is still falling past you.'],
      ['behind the spout', 'behind the spoon', 'It hides behind the spout and whistles all night.'],
      ['to its own small room', 'to its own spare room', 'Your room is small. Now it is its.'],
      ['past the curtain of its smoke', 'past the curtain of your smoke', 'Past your curtains, which are now smoke.'],
    ],
    [
      ['within this minute', 'within this month', 'It picked the longest minute it could find.'],
      ['as the last candle dims', 'as the last candle drips', 'Someone lights another candle.'],
      ['the moment we say so', 'the moment we say no', 'You said so twice. It only counts odd ones.'],
      ['ahead of the morning', 'ahead of the evening', 'It goes early and comes back on time.'],
    ],
    [
      ['owing us no favour', 'owing us no flavour', 'Owing nothing, it takes payment in advance.'],
      ['with every crumb of itself', 'with every scrap of itself', 'Every crumb, and every crumb in your kitchen.'],
      ['changing no one here', 'charging no one here', 'No one here changes. You are not quite "here".'],
      ['and speaking no louder', 'and singing no louder', 'No louder than now. It was already shouting inside your head.'],
    ],
  ],
  [ // The Borrowed Night
    [
      ['sink down', 'sink deep', 'It sinks. So does the floor.'],
      ['wind itself back', 'wind itself up', 'Wound back like thread, around your ankles.'],
      ['steal away', 'steam away', 'It steals away, with the kettle.'],
      ['settle whole', 'settle still', 'Whole: all of it, and every shadow too.'],
    ],
    [
      ['within the lamp we hold', 'within the lamp we found', 'You are not holding it right now.'],
      ['beneath the wick', 'beneath the wax', 'It sits under the wick and blows it out.'],
      ['to the dark it came from', 'to the dark it comes from', 'It came from under your stairs.'],
      ['behind its painted door', 'behind its printed door', 'It paints a door on your wall and sits behind it.'],
    ],
    [
      ['ere the night turns', 'ere the light turns', 'The night turns in place, forever nearly over.'],
      ['on the third knock', 'on the third cough', 'Nobody is allowed to knock. Someone knocks.'],
      ['as these words end', 'as these words bend', 'Your words never quite ended. You paused.'],
      ['and not one hour later', 'and not one hour sooner', 'Not one later. Three earlier, to unpack your things.'],
    ],
    [
      ['keeping none of our voices', 'keeping none of our vases', 'It keeps no voices. It only rents yours.'],
      ['with its promises spent', 'with its promises bent', 'Spent, on a very large and very damp surprise.'],
      ['taking no shape again', 'taking no shade again', 'No shape, so it becomes the smell.'],
      ['and waking for no one', 'and waiting for no one', 'It will not wake. It sleeps loudly on your sofa.'],
    ],
  ],
  [ // The Last Cup
    [
      ['swirl inward', 'swirl onward', 'Inward, into the teacup you are drinking from.'],
      ['shrink small', 'shrink thin', 'Small as a sneeze. You feel one coming.'],
      ['bow out', 'bow low', 'It bows. The bow takes all night.'],
      ['make its way', 'make its bed', 'It makes its way, and keeps the way.'],
    ],
    [
      ['under the lamp\'s own lid', 'under the lamp\'s own lip', 'The lamp grows a second lid. It takes the other one.'],
      ['to the place we name: this lamp', 'to the place we name: that lamp', '"This lamp," it agrees, and names your porch light Lamp.'],
      ['down the narrow neck', 'down the narrow nook', 'It stops halfway and waves.'],
      ['among its own cushions', 'among its own curtains', 'It takes your cushions so it has some.'],
    ],
    [
      ['before anyone leaves', 'before anyone laughs', 'Nobody may leave until it is ready. It is not ready.'],
      ['by the count of five', 'by the count of nine', 'It counts in its own numbers.'],
      ['now and not after', 'now and not often', 'Now. And then again, every now.'],
      ['while the lamp is warm', 'while the lamp is worn', 'It warms the lamp itself and takes its time.'],
    ],
    [
      ['harming nothing on the way', 'harming nothing in the way', 'On the way, nothing. On arrival, your teapot.'],
      ['with no twin left behind', 'with no twin left beside', 'No twin. A cousin.'],
      ['holding no grudge', 'holding no grapes', 'No grudge. Just a very long list.'],
      ['and hearing no new wish', 'and heeding no new wish', 'It hears none, and guesses.'],
    ],
  ],
];

const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// Separate server-only streams: one public outcome never narrows down another secret.
const STREAM = { set: 1, truth: 2, pages: 3, twist: 4, sweet: 5 };

function createLampHaunt(options = {}) {
  let S;

  const kit = createHauntKit({
    getState: () => S,
    rosterGate: true,
    privateTracking: true,
    hooks: {
      timers,
      playStep: advancePlayStep,
      runCommand,
      judge: judgeRun,
      judgeUnsettled,
      checkProgress,
      validateChannels,
      cancelChannels: cancelChannelExtras,
      cancelPlayerChannels: cancelRevivesBy,
      holdPriority: (ch) => (ch.kind === WISH_KIND ? 1 : 0), // the wish ends first, so a shared cause is never "lamp dropped"
      isChannelling: (pid) => S.revives.some((r) => r.reviverId === pid),
      onHoldCancelled,
      onResume,
      onPhaseEnter: (ph) => beginRound(Number(ph.slice(1))),
      onRosterReconciled: dealOrphans,
      onSeatStateChanged,
      releaseSeat,
      rebuildLobby: (plan) => { S = build({ ...S.opts, matchNonce: freshNonce(S.opts.matchNonce, plan.resetN), startAt: plan.startAt }); },
      newPlayer: () => seatDefaults(),
      afterJoin,
    },
  });
  const {
    phase, activeLogicalPhase, isPlay, log, plog, player, playersSorted, isBusy, newHold, holdResult, cancelHold,
    advanceTo, doAllStop, forceAllStop, addPlayer, setConnected, setTrackingState, expireSeats, getLog, getRecentLog,
  } = kit;

  // ------------------------------------------------------------ build / state
  const seatDefaults = () => ({ nodeId: 'hall', hp: PLAYER_HP, strikeAt: null, holdCdUntil: null, traps: [], sweet: [] });
  const freshWish = () => ({
    n: 1, set: null, truth: null, pages: null, surfaced: 0, pageAt: null, pageNodes: null, read: [], dealtTo: null,
    looks: [], twists: [], offersMade: 0, offersTaken: 0, offer: null, offerCursor: null, nextOfferAt: null,
    creditMs: 0, draft: null, practised: false, won: null, lastVoice: null,
  });

  function build(opts) {
    const layout = contract.layouts.find((l) => l.roomId === opts.roomId);
    if (!layout) throw new TypeError(`unknown room ${opts.roomId}`);
    const seed = (Number.isInteger(opts.seed) ? opts.seed : 0) >>> 0;
    const matchNonce = opts.matchNonce !== undefined ? normalizeNonce(opts.matchNonce) : 0;
    const startAt = Number.isFinite(opts.startAt) ? Math.floor(opts.startAt) : 0;
    const trackingImmunityDelayMs = floorMs(opts.trackingImmunityDelayMs, TRACKING_IMMUNITY_DELAY_MS);
    const pauseOnHostDisconnect = opts.pauseOnHostDisconnect !== false;
    const st = {
      opts: { roomId: opts.roomId, seed, matchNonce, startAt, pauseOnHostDisconnect, trackingImmunityDelayMs },
      layout,
      graph: buildGraph(fixture.config().graph),
      real: startAt, lastReal: startAt, vt: 0, host: null, players: new Map(), items: new Map(),
      camp: null, preStopCamp: null, N: 0,
      wish: freshWish(), orphans: { traps: [], sweet: [] },
      wisps: [], wispSerial: 0, spawnCursor: 0, attacks: [], atkN: 0, lastLunged: null, wave: 0,
      boss: { hp: BOSS_HP_PARTY, maxHp: BOSS_HP_PARTY, outcome: null, completedAt: null },
      revives: [], roundDeadlineAt: null, nextLungeAt: null, nextRefillAt: null,
      holds: new Map(), holdN: 0, breatherElapsed: 0,
      stopped: false, stopGeneration: 0, stoppedAt: null, stoppedBy: null,
      hostPaused: false, pauseOnHostDisconnect, trackingImmunityDelayMs,
      seen: new Map(), log: [], privateLog: [], rep: null,
    };
    const D = DEFINITION_ID;
    const done = (e) => e.complete === true;
    const failPred = (e) => e.failed === true;
    st.rep = {
      PREP: CAMP.createPhaseReporter(D, 'PREP', (e) => e.ready === true),
      R1: CAMP.createPhaseReporter(D, 'R1', done),
      R2: CAMP.createPhaseReporter(D, 'R2', done),
      R3: CAMP.createPhaseReporter(D, 'R3', done),
      fail: {
        R1: CAMP.createPhaseReporter(D, 'R1', failPred),
        R2: CAMP.createPhaseReporter(D, 'R2', failPred),
        R3: CAMP.createPhaseReporter(D, 'R3', failPred),
      },
    };
    return st;
  }

  // ------------------------------------------------------------ helpers
  const isAble = (p) => Boolean(p) && p.connected && !p.downed && p.trackingState === 'tracking';
  // A tracking blip never dodges: a hero stays targetable until the anti-cheat immunity starts.
  const isDamageable = (p) => Boolean(p) && p.connected && !p.downed && !p.trackingImmune;
  const solo = () => (S.camp ? S.N : S.players.size) === 1;
  const inR3 = () => activeLogicalPhase() === 'R3';
  const inR2 = () => activeLogicalPhase() === 'R2';
  const attemptId = () => `${inR2() ? 'practice' : 'wish'}-${S.wish.n}`;
  const tier = () => (inR3() ? Math.min(TIER_CAP, S.wish.twists.length + S.wish.offersTaken) : 0);
  const wispCap = () => Math.min(WISP_CAP, S.N * (tier() + 1));
  const smotherNode = () => (solo() ? DESK_NODE : LAMP_NODE);
  const rng = (stream, n) => createMulberry32(S.opts.seed, mixSeed32(S.opts.matchNonce, stream * 1000 + n) | 0);
  const liveAt = (ch, at) => ch.stopGeneration === S.stopGeneration && ch.leaseExpiresAt > at;
  const holdOfKind = (kind, at = S.vt) => {
    for (const ch of S.holds.values()) if (ch.kind === kind && liveAt(ch, at)) return ch;
    return null;
  };
  const inWishHold = (pid) => { const ch = S.holds.get(pid); return Boolean(ch && ch.kind === WISH_KIND && liveAt(ch, S.vt)); };
  const holdsOrdered = () => kit.holdEntriesByPriority().map(([, ch]) => ch);
  // At 3+ able seats, whoever read the last twisted sentence cannot read the very next one (stops one seat draining wishes).
  const voiceSpent = (pid) => S.wish.lastVoice === pid && playersSorted().filter(isAble).length > 2;
  const holdCooldownMs = (p) => (p && p.holdCdUntil !== null ? Math.max(0, p.holdCdUntil - S.vt) : 0);
  const nextAfter = (list, last) => (last === null ? list[0] : list.find((x) => x.id > last) || list[0]);

  function shuffle(list, r) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i -= 1) { const j = r.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  function distMap(src) {
    const d = new Map([[src, 0]]);
    if (!S.graph.get(src)) return d;
    const q = [src];
    while (q.length) {
      const c = q.shift();
      for (const n of S.graph.get(c).connections) {
        const node = S.graph.get(n);
        if (!node || node.forbidden || d.has(n)) continue;
        d.set(n, d.get(c) + 1);
        q.push(n);
      }
    }
    return d;
  }
  const hops = (a, b) => { const v = distMap(a).get(b); return v === undefined ? Infinity : v; };

  // ------------------------------------------------------------ the words
  // The only two places that know the answer: drawAnswer writes it, wrongSlots (finishWish only) reads it.
  function drawAnswer() {
    const w = S.wish;
    const truthRng = rng(STREAM.truth, w.n);
    w.truth = [0, 1, 2, 3].map(() => truthRng.int(4));
    const r = rng(STREAM.pages, w.n);
    const traps = w.truth.map((t) => shuffle([0, 1, 2, 3].filter((i) => i !== t), r)); // one trap per slot per page
    w.pages = [0, 1, 2].map((k) => shuffle([0, 1, 2, 3].map((slot) => ({ slot, word: WORD_SETS[w.set][slot][traps[slot][k]][0] })), r));
  }

  const slotWords = () => {
    if (inR2()) return PRACTICE.map((pair) => pair.map((x) => x[0]).sort(cmpStr));
    if (S.wish.set === null) return [];
    return WORD_SETS[S.wish.set].map((rows, slot) => rows.map((x) => x[0])
      .concat(S.wish.looks.filter((l) => l.slot === slot).map((l) => rows[l.idx][1])).sort(cmpStr));
  };

  function wrongSlots(words) {
    if (inR2()) return words.map((x, i) => (x === PRACTICE[i][0][0] ? -1 : i)).filter((i) => i >= 0);
    return words.map((x, i) => (x === WORD_SETS[S.wish.set][i][S.wish.truth[i]][0] ? -1 : i)).filter((i) => i >= 0);
  }

  function twistLine(slot, word) {
    if (inR2()) return PRACTICE[slot][1][1];
    const row = WORD_SETS[S.wish.set][slot].find((x) => x[0] === word);
    return row ? row[2] : LOOKALIKE_LINE;
  }

  // ------------------------------------------------------------ pages and notebooks
  // With 3+ retained seats every trap word is held twice, so one silent seat cannot bury it.
  const trapCopies = (seats) => (seats.length > 2 ? 2 : 1);

  // Deal trap words one at a time over the retained seats, in ordinal order, continuing from the last seat dealt.
  function dealTraps(words) {
    const seats = playersSorted();
    if (!seats.length) return;
    // 3 seats: deal in slot order, so each seat misses one word per slot and no phone can guess the sentence alone.
    for (const t of seats.length === 3 ? words.slice().sort((a, b) => a.slot - b.slot) : words) {
      let p = nextAfter(seats, S.wish.dealtTo);
      S.wish.dealtTo = p.id;
      for (let k = trapCopies(seats); k > 0; k -= 1, p = nextAfter(seats, p.id)) p.traps.push({ slot: t.slot, word: t.word });
    }
  }

  function surfacePages() {
    const w = S.wish;
    if (phase() !== 'R3' || w.won || !w.pages) return;
    while (w.surfaced < 3 && S.vt >= w.pageAt[w.surfaced]) {
      const k = w.surfaced;
      w.surfaced += 1;
      if (S.N > 1) dealTraps(w.pages[k]);
      log('page-surfaced', { page: k + 1, nodeId: S.N === 1 ? w.pageNodes[k] : null });
    }
    if (S.N !== 1) return;
    for (const p of playersSorted()) {
      for (let k = 0; k < w.surfaced; k += 1) {
        if (w.read.includes(k) || !isAble(p) || p.nodeId !== w.pageNodes[k]) continue;
        w.read.push(k);
        p.traps.push(...clone(w.pages[k]));
        log('page-read', { playerId: p.id, page: k + 1 });
      }
    }
  }

  // An expired seat's knowledge is never lost: it is dealt round-robin to whoever remains, after the whole batch.
  function dealOrphans() {
    const seats = playersSorted();
    const o = S.orphans;
    if (!seats.length || (!o.traps.length && !o.sweet.length)) return;
    const bySlot = (a, b) => (a.slot - b.slot) || cmpStr(a.word, b.word);
    const has = (p, t) => p.traps.some((x) => x.slot === t.slot && x.word === t.word);
    let i = 0;
    for (const t of o.traps.sort(bySlot)) {
      for (let k = 0; k < seats.length && seats.filter((p) => has(p, t)).length < trapCopies(seats); k += 1) {
        const p = seats[i++ % seats.length];
        if (!has(p, t)) p.traps.push(t);
      }
    }
    o.sweet.sort(bySlot).forEach((t, n) => seats[n % seats.length].sweet.push(t));
    o.traps = [];
    o.sweet = [];
  }

  // The Smoke changes its mind after a twisted wish: new truth, old traps wiped, due pages re-dealt at once.
  function redraw() {
    const w = S.wish;
    drawAnswer();
    for (const p of playersSorted()) p.traps = [];
    S.orphans.traps = [];
    w.read = [];
    w.surfaced = 0;
    w.pageAt = w.pageAt.map((t) => Math.max(t, S.vt)); // throwing a wish away never brings a page forward
    w.dealtTo = null;
  }

  // ------------------------------------------------------------ offers
  function offerTick() {
    const w = S.wish;
    if (phase() !== 'R3' || w.won) return;
    if (w.offer && (S.vt >= w.offer.expiresAt || !S.players.has(w.offer.playerId))) w.offer = null;
    if (w.nextOfferAt === null || S.vt < w.nextOfferAt) return;
    while (w.nextOfferAt <= S.vt) w.nextOfferAt += OFFER_EVERY_MS;
    if (w.offersTaken >= OFFER_CAP) return;
    const able = playersSorted().filter(isAble);
    if (!able.length) return;
    // Random among able seats, so the clock does not say who was asked (not the last one asked when 3+ are able).
    const pool = able.length > 2 ? able.filter((x) => x.id !== w.offerCursor) : able;
    const p = pool[rng(STREAM.sweet, 100 + w.offersMade).int(pool.length)];
    w.offerCursor = p.id;
    w.offersMade += 1;
    w.offer = { offerId: `offer-${w.offersMade}`, playerId: p.id, expiresAt: S.vt + OFFER_OPEN_MS };
    plog('offer-made', { offerId: w.offer.offerId, playerId: p.id });
  }

  function takeOffer(p, offerId) {
    const w = S.wish;
    const o = w.offer;
    if (!o || o.offerId !== offerId || o.playerId !== p.id || S.vt >= o.expiresAt || w.offersTaken >= OFFER_CAP) {
      return fail('OFFER_STALE', 'that offer is gone');
    }
    w.offer = null;
    w.offersTaken += 1;
    p.hp = Math.min(PLAYER_HP, p.hp + OFFER_HEAL);
    const open = [];
    for (let slot = 0; slot < 4; slot += 1) {
      for (let idx = 0; idx < 4; idx += 1) if (!w.looks.some((l) => l.slot === slot && l.idx === idx)) open.push({ slot, idx });
    }
    const pick = open[rng(STREAM.sweet, w.offersTaken).int(open.length)];
    w.looks.push(pick);
    const word = WORD_SETS[w.set][pick.slot][pick.idx][1];
    p.sweet.push({ slot: pick.slot, word });
    plog('offer-taken', { playerId: p.id, slot: pick.slot, word });
    log('sweet-word-taken', { tier: tier() }); // public: the tier moved; never who
    spawnUpToCap();
    return ok({ word, slot: pick.slot });
  }

  // ------------------------------------------------------------ wisps and attacks
  function spawnWisp() {
    const nodeId = SPAWN_CYCLE[S.spawnCursor % SPAWN_CYCLE.length];
    S.spawnCursor += 1;
    S.wispSerial += 1;
    const e = {
      id: `wisp-${S.wispSerial}`, serial: S.wispSerial, nodeId, health: WISP_HEALTH,
      nextMoveAt: S.vt + WISP_MOVE_EVERY_MS,
      nextAtkAt: S.vt + WISP_ATTACK_EVERY_MS + (S.wispSerial % 3) * WISP_STAGGER_MS,
    };
    S.wisps.push(e);
    log('wisp-spawned', { enemyId: e.id, nodeId });
  }
  function spawnUpToCap() {
    const n = Math.min(S.N, wispCap() - S.wisps.length);
    for (let i = 0; i < n; i += 1) spawnWisp();
  }

  function dropAttack(a, reason) {
    const i = S.attacks.indexOf(a);
    if (i !== -1) S.attacks.splice(i, 1);
    log('attack-cancelled', { id: a.id, creatureId: a.creatureId, reason });
  }

  function moveWisp(e) {
    const d = distMap(e.nodeId);
    const near = playersSorted().filter(isDamageable)
      .sort((a, b) => (d.get(a.nodeId) - d.get(b.nodeId)) || cmpStr(a.nodeId, b.nodeId) || cmpStr(a.id, b.id))[0];
    if (!near || near.nodeId === e.nodeId) return;
    const to = distMap(near.nodeId);
    const next = S.graph.get(e.nodeId).connections.filter((n) => to.get(n) === to.get(e.nodeId) - 1).sort(cmpStr)[0];
    if (!next) return;
    e.nodeId = next;
    log('enemy-moved', { enemyId: e.id, nodeId: next });
  }

  function startWispAttack(e) {
    const d = distMap(e.nodeId);
    const t = playersSorted().filter((p) => isDamageable(p) && !inWishHold(p.id) && d.get(p.nodeId) <= 1)
      .sort((a, b) => (d.get(a.nodeId) - d.get(b.nodeId)) || cmpStr(a.nodeId, b.nodeId) || cmpStr(a.id, b.id))[0];
    if (!t) return;
    const a = { id: `atk-${++S.atkN}`, kind: 'bite', creatureId: e.id, targetId: t.id, lockedNode: t.nodeId, startedAt: S.vt, hitAt: S.vt + WISP_TELL_MS, gen: S.stopGeneration };
    S.attacks.push(a);
    log('attack-started', { id: a.id, creatureId: e.id, targetId: t.id, hitInMs: WISP_TELL_MS });
  }

  function scheduleWisps() {
    for (const e of S.wisps.slice().sort((a, b) => a.serial - b.serial)) {
      const busy = () => S.attacks.some((a) => a.creatureId === e.id);
      if (S.vt >= e.nextAtkAt) { e.nextAtkAt = S.vt + WISP_ATTACK_EVERY_MS; if (!busy()) startWispAttack(e); }
      if (S.vt >= e.nextMoveAt) { e.nextMoveAt = S.vt + WISP_MOVE_EVERY_MS; if (!busy()) moveWisp(e); }
    }
  }

  // The Smoke's lunge is a ROOM tell: everyone in the named room(s) at impact is hit, unless they sidestepped.
  function scheduleLunge() {
    if (phase() !== 'R3' || S.wish.won || S.nextLungeAt === null || S.vt < S.nextLungeAt) return;
    while (S.nextLungeAt <= S.vt) S.nextLungeAt += (LUNGE_EVERY_MS[tier()] * (LUNGE_STRETCH_PCT[S.N - 1] || 100)) / 100; // whole ms
    const eligible = playersSorted().filter((p) => isDamageable(p) && !inWishHold(p.id));
    if (!eligible.length) return;
    const first = nextAfter(eligible, S.lastLunged);
    const nodeIds = [first.nodeId];
    S.lastLunged = first.id;
    if (S.N >= TWO_NODE_SEATS) {
      const others = eligible.filter((p) => p.nodeId !== first.nodeId);
      if (others.length) {
        const second = nextAfter(others, first.id);
        nodeIds.push(second.nodeId);
        S.lastLunged = second.id;
      }
    }
    const a = { id: `atk-${++S.atkN}`, kind: 'lunge', creatureId: 'smoke', nodeIds, evaded: [], startedAt: S.vt, hitAt: S.vt + LUNGE_TELL_MS, gen: S.stopGeneration };
    S.attacks.push(a);
    log('attack-started', { id: a.id, creatureId: 'smoke', nodeIds: nodeIds.slice(), hitInMs: LUNGE_TELL_MS });
  }

  function resolveDueAttacks() {
    for (const a of S.attacks.slice().sort((x, y) => (x.hitAt - y.hitAt) || cmpStr(x.id, y.id))) {
      if (!S.attacks.includes(a)) continue;
      if (a.gen !== S.stopGeneration) { dropAttack(a, 'stop-generation'); continue; }
      if (S.vt < a.hitAt) continue;
      S.attacks.splice(S.attacks.indexOf(a), 1);
      if (a.kind === 'lunge') {
        for (const p of playersSorted()) {
          if (a.nodeIds.includes(p.nodeId) && !a.evaded.includes(p.id) && isDamageable(p) && !inWishHold(p.id)) damage(p.id, LUNGE_DAMAGE, 'lunge');
        }
        log('attack-resolved', { id: a.id, creatureId: 'smoke' });
      } else {
        const t = player(a.targetId);
        const e = S.wisps.find((x) => x.id === a.creatureId);
        const hit = Boolean(e && isDamageable(t) && !inWishHold(t.id) && t.nodeId === a.lockedNode && hops(e.nodeId, t.nodeId) <= 1);
        if (hit) damage(t.id, WISP_DAMAGE, 'wisp');
        log('attack-resolved', { id: a.id, creatureId: a.creatureId, targetId: a.targetId, outcome: hit ? 'hit' : 'missed' });
      }
      if (!PLAY.includes(phase())) return;
    }
  }

  // ------------------------------------------------------------ damage / down / revive
  function damage(pid, amount, source) {
    const p = player(pid);
    if (!p || p.downed || !isPlay()) return false;
    p.hp = Math.max(0, p.hp - soak(p, amount));
    log('hit', { playerId: pid, source });
    cancelRevivesBy(pid, 'bearer-damaged'); // a lamp hold survives the hit; a revive does not
    if (p.hp === 0) kit.down(pid, { source });
    return true;
  }

  function cancelRevivesBy(pid, reason) {
    const mine = S.revives.filter((r) => r.reviverId === pid);
    if (!mine.length) return;
    S.revives = S.revives.filter((r) => r.reviverId !== pid);
    for (const r of mine) log('revive-cancelled', { reviverId: pid, targetId: r.targetId, reason });
  }

  const reviveValid = (r) => {
    const a = player(r.reviverId);
    const b = player(r.targetId);
    return Boolean(a && b && isAble(a) && b.downed && b.connected && hops(a.nodeId, b.nodeId) <= 1 && PLAY.includes(phase()));
  };

  function completeRevives() {
    const due = S.revives.filter((r) => S.vt >= r.completeAt).sort((x, y) => cmpStr(x.reviverId, y.reviverId));
    if (!due.length) return;
    S.revives = S.revives.filter((r) => !due.includes(r));
    for (const r of due) {
      if (reviveValid(r)) kit.revive(r.targetId, { by: r.reviverId });
      else log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'invalidated' });
    }
  }

  // ------------------------------------------------------------ holds
  function onHoldCancelled(ch, pid, reason) {
    const p = player(pid);
    const settled = kit.rosterStatus().settled;
    const free = NO_COOLDOWN_REASONS.includes(reason) || (reason === 'hold-cap' && !settled);
    if (p && !free) p.holdCdUntil = S.vt + HOLD_COOLDOWN_MS;
    if (ch.kind === WISH_KIND) { S.wish.creditMs = 0; S.wish.draft = null; return; }
    // The lamp dropped: the wish goes with it. No twist, nothing revealed.
    if (S.N > 1) {
      for (const other of holdsOrdered()) {
        if (other.kind !== WISH_KIND) continue;
        // Deliberately letting go of the lamp hands the reading to another seat (a cap, a down or a blip does not).
        if (reason === 'cancel' || reason === 'bearer-moved') S.wish.lastVoice = other.playerId;
        cancelHold(other.playerId, free ? reason : 'lamp-dropped');
      }
    }
  }

  function cancelChannels(reason) {
    kit.cancelAllHolds(reason);
    cancelChannelExtras(reason);
  }

  function cancelChannelExtras(reason) {
    for (const r of S.revives.slice().sort((x, y) => cmpStr(x.reviverId, y.reviverId))) {
      log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: reason || 'channels-cancelled' });
    }
    S.revives = [];
    // ALL-STOP / host loss keep the tells (re-telegraphed on resume); a round or run ending clears them.
    if (!['all-stop', 'host-disconnected', 'host-expired'].includes(reason)) S.attacks = [];
  }

  function validateChannels() {
    const ph = phase();
    for (const ch of holdsOrdered()) {
      if (S.holds.get(ch.playerId) !== ch) continue;
      const p = player(ch.playerId);
      const wish = ch.kind === WISH_KIND;
      const good = Boolean(p && isAble(p) && (ph === 'R2' || ph === 'R3') && !S.wish.won && p.nodeId === ch.nodeId && liveAt(ch, S.vt) &&
        (!wish || S.N === 1 || holdOfKind(LAMP_KIND)));
      if (!good) cancelHold(ch.playerId, 'invalidated');
      else if (S.vt - ch.startedAt >= (wish ? WISH_CAP_MS : LAMP_CAP_MS)) cancelHold(ch.playerId, 'hold-cap');
    }
    S.revives = S.revives.filter((r) => {
      const good = reviveValid(r);
      if (!good) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'invalidated' });
      return good;
    });
  }

  // ------------------------------------------------------------ judgement / terminal
  function failRun(outcome) {
    const ph = phase();
    if (!PLAY.includes(ph)) return;
    S.boss.outcome = outcome;
    S.boss.completedAt = S.vt;
    S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { failed: true, reason: outcome }, S.real);
    S.roundDeadlineAt = null;
    S.wish.offer = null;
    cancelChannels('failed');
    log('failed', { outcome });
  }

  function judgeRun(ph, roster) {
    if (S.wish.won) return;
    if (!roster.living) failRun(PARTY_WIPED_OUTCOME);
    else if (S.N > 1 && roster.size < 2) failRun(INSUFFICIENT_ROSTER_OUTCOME);
    else judgeThrees();
  }

  // A seat past grace but not yet expired: only the scenario losses (and the clock) resolve; roster losses wait.
  function judgeUnsettled(ph, roster) {
    if (roster.living === 0 || (S.N > 1 && roster.size - roster.unsettled.length < 2)) return;
    judgeThrees();
  }

  function judgeThrees() {
    if (S.wish.twists.length >= TWIST_LOSS) failRun(TWISTED_X3_OUTCOME);
  }

  // ------------------------------------------------------------ rounds
  function beginRound(round) {
    S.roundDeadlineAt = S.vt + ROUND_LIMIT_MS[round - 1];
    S.wisps = [];
    S.attacks = [];
    S.spawnCursor = 0;
    S.wave = 0;
    S.lastLunged = null;
    S.nextLungeAt = null;
    S.nextRefillAt = null;
    S.wish = freshWish();
    for (const p of playersSorted()) { p.strikeAt = null; p.holdCdUntil = null; p.traps = []; p.sweet = []; }
    if (round === 1) {
      for (let i = 0; i < R1_WISPS; i += 1) spawnWisp();
    } else if (round === 2) {
      S.wave = 1;
      for (let i = 0; i < WISPS_PER_WAVE; i += 1) spawnWisp();
    } else {
      const w = S.wish;
      w.set = rng(STREAM.set, 0).int(WORD_SETS.length);
      drawAnswer();
      w.pageNodes = shuffle(PAGE_NODES, rng(STREAM.pages, 0));
      w.pageAt = PAGE_AT_MS.map((ms) => S.vt + ms);
      w.nextOfferAt = S.vt + OFFER_FIRST_MS;
      S.nextLungeAt = S.vt + LUNGE_FIRST_MS;
      S.nextRefillAt = S.vt + WISP_REFILL_MS;
      spawnUpToCap();
      log('lamp-finale-ready', { lampNode: LAMP_NODE, deskNode: DESK_NODE, wishMs: WISH_MS });
    }
  }

  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    cancelChannels('round-cleared');
    S.wisps = [];
    S.roundDeadlineAt = null;
    for (const p of playersSorted()) { p.hp = PLAYER_HP; p.downed = false; p.strikeAt = null; p.holdCdUntil = null; }
    log('round-cleared', { round });
  }

  function checkProgress() {
    const ph = phase();
    if (!kit.canScheduleActions()) return;
    if (ph === 'R1') {
      if (!S.wisps.length) reportClear(1);
    } else if (ph === 'R2') {
      if (S.wave === 1 && !S.wisps.length) {
        S.wave = 2;
        for (let i = 0; i < WISPS_PER_WAVE; i += 1) spawnWisp();
      }
      if (S.wave === 2 && !S.wisps.length && S.wish.practised) reportClear(2);
    } else if (ph === 'R3' && S.wish.won) {
      S.boss.outcome = S.wish.won === 'seal' ? SEALED_OUTCOME : FREED_OUTCOME;
      S.boss.completedAt = S.vt;
      S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
      S.camp = CAMP.finishDebrief(S.camp, S.real);
      S.roundDeadlineAt = null;
      S.wish.offer = null;
      cancelChannels('complete');
      log('complete', { outcome: S.boss.outcome });
    }
    if (!kit.canScheduleActions()) return;
    surfacePages();
    if (phase() === 'R3' && S.vt >= S.nextRefillAt) {
      while (S.nextRefillAt <= S.vt) S.nextRefillAt += WISP_REFILL_MS;
      spawnUpToCap();
    }
    offerTick();
    scheduleLunge();
    scheduleWisps();
  }

  // ------------------------------------------------------------ clock
  // A seat past grace but not expired, judged at the START of the interval (the kit splits the step at the crossing).
  const unsettledBefore = (dt) => playersSorted().some((p) => !p.connected && (p.goneMs || 0) - dt >= DISCONNECT_GRACE_MS);

  // Credit for the interval just elapsed, on the state that held across it.
  function bankCredit(dt) {
    const ph = phase();
    if (dt <= 0 || (ph !== 'R2' && ph !== 'R3') || S.wish.won || unsettledBefore(dt)) return;
    const from = S.vt - dt;
    if (!holdOfKind(WISH_KIND, from)) return;
    if (S.N > 1 && !holdOfKind(LAMP_KIND, from)) return;
    if (S.wisps.some((e) => e.nodeId === smotherNode())) return;
    S.wish.creditMs = Math.min(WISH_MS, S.wish.creditMs + dt);
  }

  // While the roster is unsettled the offer and lunge clocks stand still (the round clock does not).
  function pauseTimers(dt) {
    if (dt <= 0 || phase() !== 'R3' || !unsettledBefore(dt)) return;
    if (S.nextLungeAt !== null) S.nextLungeAt += dt;
    if (S.wish.nextOfferAt !== null) S.wish.nextOfferAt += dt;
    if (S.wish.offer) S.wish.offer.expiresAt += dt;
  }

  function activateDueTrackingImmunities() {
    for (const p of playersSorted()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null &&
          S.vt - p.trackingLostAtVt >= S.trackingImmunityDelayMs) {
        p.trackingImmune = true;
        log('tracking-immunity-active', { playerId: p.id });
      }
    }
  }

  function advancePlayStep(dt) {
    kit.stepClock(dt);
    bankCredit(dt);
    pauseTimers(dt);
    if (!PLAY.includes(phase())) return;
    if (S.roundDeadlineAt !== null && S.vt >= S.roundDeadlineAt) { failRun(ROUND_TIME_UP_OUTCOME); return; }
    kit.expireHolds();
    kit.batch(() => { // simultaneous hits and revives settle before any loss is judged
      activateDueTrackingImmunities();
      resolveDueAttacks();
      completeRevives();
    });
  }

  function timers({ edge, future }) {
    const action = kit.canScheduleActions() ? edge : future;
    for (const p of S.players.values()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) edge(p.trackingLostAtVt + S.trackingImmunityDelayMs);
    }
    if (S.roundDeadlineAt !== null) edge(S.roundDeadlineAt);
    for (const rv of S.revives) edge(rv.completeAt);
    for (const a of S.attacks) edge(a.hitAt);
    for (const ch of S.holds.values()) future(ch.startedAt + (ch.kind === WISH_KIND ? WISH_CAP_MS : LAMP_CAP_MS));
    for (const e of S.wisps) { action(e.nextMoveAt); action(e.nextAtkAt); }
    const w = S.wish;
    if (phase() !== 'R3' || w.won) return;
    if (S.nextLungeAt !== null) action(S.nextLungeAt);
    if (S.nextRefillAt !== null) action(S.nextRefillAt);
    if (w.nextOfferAt !== null) action(w.nextOfferAt);
    if (w.offer) action(w.offer.expiresAt);
    if (w.surfaced < 3 && w.pageAt) action(w.pageAt[w.surfaced]);
  }

  // A safety resume re-announces every open tell in full, and an open offer gets its full window again.
  function onResume() {
    kit.retelegraph(S.attacks, (a) => (a.kind === 'lunge' ? LUNGE_TELL_MS : WISP_TELL_MS));
    if (S.wish.offer) S.wish.offer.expiresAt = S.vt + OFFER_OPEN_MS;
    if (S.attacks.length) log('attacks-retelegraphed', { count: S.attacks.length });
  }

  // ------------------------------------------------------------ seats
  function afterJoin(id) {
    S.boss.maxHp = S.players.size <= 1 ? BOSS_HP_SOLO : BOSS_HP_PARTY;
    S.boss.hp = S.boss.maxHp;
    return { playerId: id, nodeId: 'hall', soloNotice: S.players.size === 1 ? 'solo: hard' : null };
  }

  function onSeatStateChanged(p, info) {
    if (info.change === 'down') log('downed', { playerId: p.id, source: info.source });
    else if (info.change === 'revive') { p.hp = REVIVE_HP; log('revived', { playerId: p.id, by: info.by }); }
    else if (info.lost) {
      log('tracking-lost', { playerId: p.id });
      if (S.trackingImmunityDelayMs === 0) activateDueTrackingImmunities();
    } else if (info.recovered) log('tracking-recovered', { playerId: p.id });
  }

  function releaseSeat(p) {
    cancelHold(p.id, 'seat-expired');
    cancelRevivesBy(p.id, 'seat-expired');
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
    for (const a of S.attacks.filter((x) => x.targetId === p.id)) dropAttack(a, 'seat-expired');
    S.orphans.traps.push(...p.traps);
    S.orphans.sweet.push(...p.sweet);
    if (S.wish.offer && S.wish.offer.playerId === p.id) S.wish.offer = null;
  }

  // ------------------------------------------------------------ commands
  function dispatch(pid, cmd, real) {
    const result = kit.dispatch(pid, cmd, real);
    return typeof cmd?.commandId === 'string' ? { ...result, commandId: cmd.commandId } : result;
  }

  function attemptCheck(cmd) {
    if (typeof cmd.attemptId !== 'string' || !cmd.attemptId) return fail('INVALID_COMMAND', 'attemptId required');
    if (cmd.attemptId !== attemptId()) return fail('STALE_ATTEMPT', 'that wish has passed');
    return null;
  }

  function strikeWisp(pid, p, targetId, dmg) {
    const e = S.wisps.find((x) => x.id === targetId);
    if (!e) return fail('NOT_FOUND', 'that target is not here');
    if (hops(p.nodeId, e.nodeId) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the target');
    p.strikeAt = S.vt;
    e.health = Math.max(0, e.health - dmg);
    const gone = e.health === 0;
    log('enemy-struck', { playerId: pid, targetId: e.id, dead: gone });
    if (gone) {
      S.wisps.splice(S.wisps.indexOf(e), 1);
      for (const a of S.attacks.filter((x) => x.creatureId === e.id)) dropAttack(a, 'enemy-dead');
    }
    return ok({ targetId: e.id, damage: dmg, remainingHealth: e.health, dead: gone });
  }

  function finishWish(p, cmd) {
    const h = kit.requireHold(p.id, WISH_KIND, cmd);
    if (h.err) return h.err;
    const w = S.wish;
    if (w.creditMs < WISH_MS) return fail('HOLD_TOO_SHORT', 'keep reading');
    if ((S.N > 1 && !holdOfKind(LAMP_KIND)) || S.wisps.some((e) => e.nodeId === smotherNode())) return fail('LAMP_CLOSED', 'the lamp is not open');
    if (!kit.rosterStatus().settled) return fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled');
    const { words, ending } = w.draft;
    const wrong = wrongSlots(words);
    const practice = phase() === 'R2';
    S.holds.delete(p.id); // judged: no cancel log, no second use
    w.draft = null;
    w.creditMs = 0;
    if (!wrong.length) {
      if (practice) {
        w.practised = true;
        kit.cancelAllHolds('round-cleared');
        log('practice-wish-granted', {});
        return ok({ granted: true, practice: true });
      }
      w.won = ending;
      kit.cancelAllHolds('complete');
      log(ending === 'seal' ? SEALED_OUTCOME : FREED_OUTCOME, { playerId: p.id });
      return ok({ granted: true, ending });
    }
    const slot = wrong[rng(STREAM.twist, w.n).int(wrong.length)];
    const twist = { word: words[slot], line: twistLine(slot, words[slot]) };
    p.holdCdUntil = S.vt + HOLD_COOLDOWN_MS;
    kit.cancelAllHolds('judged'); // bites, tells and revives carry on
    w.n += 1;
    if (practice) {
      log('practice-wish-twisted', twist);
      return ok({ granted: false, twisted: 0, ...twist });
    }
    w.twists.push(twist);
    w.lastVoice = p.id;
    const count = w.twists.length;
    log('wish-twisted', { ...twist, twisted: count, tier: tier() });
    if (count >= TWIST_LOSS) kit.judge();
    else { redraw(); surfacePages(); spawnUpToCap(); }
    return ok({ granted: false, twisted: count, ...twist });
  }

  function runCommand(pid, cmd) {
    const p = player(pid);
    const ph = phase();
    const isHost = pid === S.host;
    const down = () => (p.downed ? fail('PLAYER_DOWNED', 'you are down') : null);
    const busy = () => (isBusy(pid) ? fail('ALREADY_CHANNELLING', 'already performing a hold or revive') : null);
    const cooling = () => (holdCooldownMs(p) > 0 ? fail('COOLDOWN', `wait ${holdCooldownMs(p)} ms`) : null);
    const unsettled = () => (kit.rosterStatus().settled ? null : fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled'));
    const holdRound = () => (ph === 'R2' || ph === 'R3' ? null : fail('WRONG_PHASE', 'the wish is made in R2 and R3'));
    const needChannel = () => (S.holds.has(pid) && typeof cmd.channelId !== 'string' ? fail('INVALID_COMMAND', 'channelId required') : null);

    switch (cmd.type) {
      case 'allStop': return doAllStop(pid);
      case 'resume': return kit.resume(pid);
      case 'trackingState': return setTrackingState(pid, cmd.state);
      case 'skipBreather': return kit.skipBreather(pid);
      case 'holdAck': return needChannel() || kit.holdAck(pid, cmd);
      case 'cancel': return needChannel() || kit.cancelCommand(pid, cmd);
      case 'pickupItem':
      case 'dropItem': return fail('ITEM_UNAVAILABLE', 'that item is not available here');
      case 'begin': {
        if (!isHost) return fail('NOT_HOST', 'only the host can begin');
        if (ph !== 'LOBBY') return fail('WRONG_PHASE', `cannot begin from ${ph}`);
        const n = S.players.size;
        if (n < MIN_PLAYERS || n > MAX_PLAYERS) return fail('INVALID_PARTY', 'host begin locks 1-8 seats');
        if (!playersSorted().every((x) => x.connected)) return fail('SEATS_NOT_CONNECTED', 'every reserved seat must be connected to begin');
        const layoutOk = kit.validateLayout(S.graph);
        if (!layoutOk.ok) return layoutOk;
        S.N = n;
        S.boss.maxHp = n === 1 ? BOSS_HP_SOLO : BOSS_HP_PARTY;
        S.boss.hp = S.boss.maxHp;
        S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
          runId: `lamp-${S.opts.roomId}-${S.opts.seed}`, hostActorId: S.host, layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id), seed: S.opts.seed, now: S.real,
        });
        const soloNotice = n === 1 ? 'solo: hard' : null;
        log('begin', { scenarioId: SCENARIO_ID, players: n, bossHpMax: S.boss.maxHp, soloNotice });
        return ok({ phase: phase(), bossHpMax: S.boss.maxHp, soloNotice });
      }
      case 'start': {
        if (!isHost) return fail('NOT_HOST', 'only the host can start the haunt');
        if (ph !== 'PREP') return fail('WRONG_PHASE', `cannot start from ${ph}`);
        if (!playersSorted().every((x) => x.connected)) return fail('SEATS_NOT_CONNECTED', 'every reserved seat must be connected to start');
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.PREP, { ready: true }, S.real);
        kit.syncPhase();
        log('start', {});
        return ok({ phase: phase() });
      }
      case 'move': {
        const d = down(); if (d) return d;
        if (!MOVING.includes(ph)) return fail('WRONG_PHASE', `cannot move during ${ph}`);
        if (typeof cmd.toNodeId !== 'string' || !cmd.toNodeId) return fail('INVALID_COMMAND', 'toNodeId required');
        const target = S.graph.get(cmd.toNodeId);
        if (!target) return fail('UNKNOWN_NODE', 'that place does not exist');
        if (target.forbidden) return fail('FORBIDDEN_NODE', `${target.id} is not playable`);
        if (!S.graph.get(p.nodeId).connections.includes(target.id)) return fail('NOT_ADJACENT', `${target.id} is not connected to ${p.nodeId}`);
        cancelHold(pid, 'bearer-moved');
        cancelRevivesBy(pid, 'bearer-moved');
        p.nodeId = target.id;
        log('player-moved', { playerId: pid, nodeId: target.id });
        return ok({ nodeId: target.id });
      }
      case 'beginOpen': {
        const d = down() || holdRound(); if (d) return d;
        if (S.N === 1) return fail('WRONG_PHASE', 'alone, the lamp is already open');
        const e = attemptCheck(cmd); if (e) return e;
        if (p.nodeId !== LAMP_NODE) return fail('WRONG_NODE', `open the lamp at ${LAMP_NODE}`);
        if (holdOfKind(LAMP_KIND)) return fail('LAMP_TAKEN', 'someone has the lamp');
        const x = busy() || cooling() || unsettled(); if (x) return x;
        const h = newHold(pid, LAMP_KIND, LAMP_NODE, 0);
        if (h.err) return h.err;
        log('lamp-opened', { playerId: pid });
        return ok(holdResult(h.ch, { attemptId: attemptId() }));
      }
      case 'beginWish': {
        const d = down() || holdRound(); if (d) return d;
        const e = attemptCheck(cmd); if (e) return e;
        if (p.nodeId !== DESK_NODE) return fail('WRONG_NODE', `wish at ${DESK_NODE}`);
        const lists = slotWords();
        const practice = ph === 'R2';
        if (practice && S.wish.practised) return fail('WRONG_PHASE', 'the practice wish is done');
        if (!Array.isArray(cmd.words) || cmd.words.length !== lists.length || !cmd.words.every((x) => typeof x === 'string') ||
            (!practice && !ENDINGS.some((x) => x.id === cmd.ending))) return fail('INVALID_COMMAND', 'one word per slot and an ending');
        if (!cmd.words.every((x, i) => lists[i].includes(x))) return fail('UNKNOWN_WORD', 'that word is not on the list');
        if (S.N > 1 && !holdOfKind(LAMP_KIND)) return fail('LAMP_CLOSED', 'the lamp is not open');
        if (holdOfKind(WISH_KIND)) return fail('WISH_TAKEN', 'someone is wishing');
        if (!practice && voiceSpent(pid)) return fail('VOICE_SPENT', 'another voice must read this one');
        const x = busy() || cooling() || unsettled(); if (x) return x;
        const h = newHold(pid, WISH_KIND, DESK_NODE, WISH_MS);
        if (h.err) return h.err;
        S.wish.creditMs = 0;
        S.wish.draft = { words: cmd.words.slice(), ending: practice ? null : cmd.ending };
        log('wish-started', { playerId: pid });
        return ok(holdResult(h.ch, { attemptId: attemptId(), durationMs: WISH_MS }));
      }
      case 'finishWish': {
        const d = down() || holdRound(); if (d) return d;
        return attemptCheck(cmd) || needChannel() || finishWish(p, cmd);
      }
      case 'takeOffer': {
        const d = down(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'no offers here');
        return unsettled() || takeOffer(p, cmd.offerId);
      }
      case 'sidestep': {
        const d = down(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'sidestep during a round');
        const b = busy(); if (b) return b;
        const aimed = S.attacks.filter((a) => a.gen === S.stopGeneration &&
          (a.kind === 'lunge' ? a.nodeIds.includes(p.nodeId) && !a.evaded.includes(pid) : a.targetId === pid));
        if (!aimed.length) return fail('NO_CHARGE', 'no attack is aimed at you');
        const close = aimed.filter((a) => a.hitAt - S.vt <= SIDESTEP_WINDOW_MS);
        if (!close.length) return fail('TOO_EARLY', 'sidestep in the last 500 ms before the hit');
        for (const a of close) {
          if (a.kind === 'lunge') a.evaded.push(pid); // only for this hero: the tell stays for everyone else
          else dropAttack(a, 'sidestepped');
        }
        return ok({ evaded: close.length });
      }
      case 'strike': {
        const d = down(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'strike during a round');
        if (typeof cmd.targetId !== 'string' || !cmd.targetId) return fail('INVALID_COMMAND', 'targetId required');
        if (cmd.weapon !== undefined && cmd.weapon !== 'sword' && cmd.weapon !== 'punch') return fail('INVALID_COMMAND', 'weapon must be sword or punch');
        const b = busy(); if (b) return b;
        if (p.strikeAt !== null && S.vt - p.strikeAt < STRIKE_COOLDOWN_MS) return fail('COOLDOWN', 'strike is cooling down');
        if (cmd.targetId === 'smoke') return fail('SMOKE_UNTOUCHABLE', 'the Smoke cannot be fought, only out-worded');
        return strikeWisp(pid, p, cmd.targetId, force(S, cmd.weapon === 'punch' ? PUNCH_DAMAGE : STRIKE_DAMAGE));
      }
      case 'revive': {
        const d = down(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no revives outside a round');
        const b = busy(); if (b) return b;
        const t = player(cmd.targetId);
        if (!t || t.id === pid || !t.downed) return fail('NOT_DOWNED', 'target is not down');
        if (!t.connected) return fail('NOT_CONNECTED', 'target player is not connected');
        if (hops(p.nodeId, t.nodeId) > 1) return fail('WRONG_NODE', 'reach the downed player first');
        // Revives of one target run side by side (first to finish wins), so nobody can squat a revive.
        S.revives.push({ reviverId: pid, targetId: t.id, completeAt: S.vt + REVIVE_MS });
        log('revive-started', { reviverId: pid, targetId: t.id });
        return ok({ completeAt: S.vt + REVIVE_MS });
      }
      case 'cancelRevive': {
        const i = S.revives.findIndex((x) => x.reviverId === pid);
        if (i === -1) return fail('NO_ACTIVE_REVIVE', 'no active revive to cancel');
        const [r] = S.revives.splice(i, 1);
        log('revive-cancelled', { reviverId: pid, targetId: r.targetId, reason: 'cancelled-by-player' });
        return ok({ cancelled: true, targetId: r.targetId });
      }
      default:
        return fail('UNKNOWN_COMMAND', 'unknown command type');
    }
  }

  // ------------------------------------------------------------ snapshot (allowlist; per-viewer privacy)
  function wishView() {
    const w = S.wish;
    const ph = phase();
    const live = inR2() || inR3();
    const lamp = live && holdOfKind(LAMP_KIND);
    return {
      active: live,
      practice: inR2(),
      attemptId: live ? attemptId() : null,
      slots: slotWords(),
      endings: inR3() ? clone(ENDINGS) : [],
      lampNodeId: LAMP_NODE,
      deskNodeId: DESK_NODE,
      lampOpen: Boolean(lamp),
      progressMs: live ? w.creditMs : 0,
      durationMs: WISH_MS,
      twisted: w.twists.length,
      twists: clone(w.twists),
      tier: tier(),
      pages: inR3() && S.N === 1 ? w.pageNodes.map((nodeId, k) => ({ page: k + 1, nodeId, surfacesInMs: Math.max(0, w.pageAt[k] - S.vt), read: w.read.includes(k) })) : null,
      // Debrief only, once the run is over.
      answer: (ph === 'COMPLETE' || ph === 'FAILED') && w.truth ? w.truth.map((t, i) => WORD_SETS[w.set][i][t][0]) : null,
    };
  }

  function getSnapshot(pid, opts) {
    const ph = phase();
    const me = pid ? player(pid) : null;
    const myHold = me ? S.holds.get(me.id) || null : null;
    const hold = myHold ? kit.holdView(myHold) : null;
    if (hold && hold.kind === WISH_KIND) {
      hold.remainingMs = Math.max(0, WISH_MS - S.wish.creditMs);
      hold.completeAt = S.vt + hold.remainingMs;
    }
    const d = me ? distMap(me.nodeId) : null;
    const strikeTargets = [];
    if (me && !me.downed && PLAY.includes(ph)) {
      for (const e of S.wisps) if (d.get(e.nodeId) <= STRIKE_RANGE_HOPS) strikeTargets.push(e.id);
    }
    const offer = me && S.wish.offer && S.wish.offer.playerId === me.id && S.wish.offer.expiresAt > S.vt
      ? { offerId: S.wish.offer.offerId, text: OFFER_TEXT, expiresAt: S.wish.offer.expiresAt, remainingMs: S.wish.offer.expiresAt - S.vt } : null;

    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: { id: 'LAMP', scenarioId: SCENARIO_ID, state: ph, complete: TERMINAL.includes(ph) && ph !== 'STOPPED' },
      stop: kit.stopView(),
      you: me ? {
        id: me.id, name: me.name, nodeId: me.nodeId, hp: me.hp, downed: me.downed, connected: me.connected,
        trackingState: me.trackingState, trackingImmune: me.trackingImmune, inventory: [], nearbyItems: [],
        notebook: { traps: clone(me.traps), sweet: clone(me.sweet) },
        offer,
        wishDraft: hold && hold.kind === WISH_KIND ? clone(S.wish.draft) : null,
        hold,
        holdReadyInMs: holdCooldownMs(me),
        voiceSpent: inR3() && voiceSpent(me.id),
      } : null,
      players: playersSorted().map((p) => {
        const ch = S.holds.get(p.id);
        return {
          id: p.id, name: p.name, nodeId: p.nodeId, connected: p.connected, downed: p.downed,
          roles: ch && liveAt(ch, S.vt) ? [ch.kind === WISH_KIND ? 'wisher' : 'lamp-holder'] : [],
        };
      }),
      nodes: Array.from(S.graph.values()).map((n) => ({ id: n.id, label: n.label, tags: n.tags.slice(), forbidden: n.forbidden, connections: n.connections.slice() })),
      smoke: { nodeId: SMOKE_NODE, hp: S.boss.hp, maxHp: S.boss.maxHp, outcome: S.boss.outcome },
      creature: { species: 'smoke', nodeId: SMOKE_NODE, frozen: false },
      haunt: {
        scenarioId: SCENARIO_ID,
        name: HAUNT_NAME,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        minPlayers: MIN_PLAYERS,
        soloNotice: solo() ? 'solo: hard' : null,
        round: {
          limitMs: PLAY.includes(activeLogicalPhase()) ? ROUND_LIMIT_MS[Number(activeLogicalPhase().slice(1)) - 1] : null,
          remainingMs: S.roundDeadlineAt === null ? null : Math.max(0, S.roundDeadlineAt - S.vt),
        },
        wish: wishView(),
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        wave: inR2() ? { index: S.wave, total: R2_WAVES } : null,
        enemies: S.wisps.map((e) => ({ id: e.id, kind: 'wisp', nodeId: e.nodeId, health: e.health, alive: true })),
        strikeTargets,
        attacks: S.attacks.map((a) => {
          const v = { id: a.id, creatureId: a.creatureId, hitInMs: Math.max(0, a.hitAt - S.vt) };
          if (a.kind !== 'lunge') v.targetId = a.targetId;
          else {
            v.nodeIds = a.nodeIds.slice();
            // Only the seat itself sees its own id, so the host's physical-sidestep check works unchanged.
            if (me && !me.downed && a.nodeIds.includes(me.nodeId) && !a.evaded.includes(me.id)) v.targetId = me.id;
          }
          return v;
        }),
        revives: S.revives.map((x) => ({ reviverId: x.reviverId, targetId: x.targetId, remainingMs: Math.max(0, x.completeAt - S.vt) })),
      },
    };
    if (opts && opts.director === true) {
      // Server-side Director view only. Never served to a player, the host included.
      snap.director = { wish: clone(S.wish), privateLog: clone(S.privateLog) };
    }
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore (server-private)
  const OWN = ['N', 'wish', 'orphans', 'wisps', 'wispSerial', 'spawnCursor', 'attacks', 'atkN', 'lastLunged', 'wave', 'boss',
    'revives', 'roundDeadlineAt', 'nextLungeAt', 'nextRefillAt'];

  function checkpoint() {
    const own = {};
    for (const k of OWN) own[k] = S[k];
    return clone(Object.assign({ v: 1, scenarioId: SCENARIO_ID, opts: S.opts }, kit.checkpointCore(), own));
  }

  function restore(cp, realNow) {
    const c = clone(typeof cp === 'string' ? JSON.parse(cp) : cp);
    S = build(c.opts);
    kit.restoreCore(c, seatDefaults, realNow);
    for (const k of OWN) if (c[k] !== undefined) S[k] = c[k];
    kit.expireHolds();
    if (!S.hostPaused && !S.stopped) validateChannels();
    return api;
  }

  S = build(options);
  const api = {
    _live: () => S, // haunt-shop.js and haunt-bag.js only
    _drop: dropAttack,
    addPlayer,
    join: addPlayer,
    setConnected,
    leave: (pid, real) => setConnected(pid, false, real),
    setTrackingState,
    dispatch,
    command: dispatch,
    forceAllStop,
    expireSeat: (pid, real) => expireSeats([pid], real),
    expireSeats,
    advanceTo,
    getSnapshot,
    snapshot: getSnapshot,
    getDirectorSnapshot: () => getSnapshot(null, { director: true }),
    getPrivateLog: kit.getPrivateLog,
    checkpoint,
    restore,
    reset: (opts) => { S = build(Object.assign({}, S.opts, opts || {})); return api; },
    getPhase: phase,
    phase,
    getLog,
    getRecentLog,
    getNow: () => S.vt,
    getHost: () => S.host,
    getStopGeneration: () => S.stopGeneration,
    getCampaign: () => clone(S.camp),
    getGraph: () => S.graph,
    isHostPaused: () => S.hostPaused,
    get layout() { return S.layout; },
  };
  if (options.checkpoint) restore(options.checkpoint, options.startAt);
  return api;
}

module.exports = {
  createLampHaunt,
  createHaunt: createLampHaunt,
  SCENARIO_ID, DEFINITION_ID, HAUNT_NAME,
  SEALED_OUTCOME, FREED_OUTCOME, TWISTED_X3_OUTCOME, PARTY_WIPED_OUTCOME, INSUFFICIENT_ROSTER_OUTCOME, ROUND_TIME_UP_OUTCOME,
  LAMP_NODE, DESK_NODE, SMOKE_NODE, PAGE_NODES, SPAWN_CYCLE, LAMP_KIND, WISH_KIND,
  MIN_PLAYERS, MAX_PLAYERS, WISH_MS, WISH_CAP_MS, LAMP_CAP_MS, HOLD_COOLDOWN_MS, PAGE_AT_MS,
  OFFER_FIRST_MS, OFFER_EVERY_MS, OFFER_OPEN_MS, OFFER_CAP, OFFER_HEAL, TIER_CAP,
  LUNGE_FIRST_MS, LUNGE_TELL_MS, LUNGE_EVERY_MS, LUNGE_STRETCH_PCT, LUNGE_DAMAGE, TWO_NODE_SEATS,
  WISP_HEALTH, WISP_DAMAGE, WISP_MOVE_EVERY_MS, WISP_ATTACK_EVERY_MS, WISP_TELL_MS, WISP_REFILL_MS, WISP_CAP,
  ROUND_LIMIT_MS, BOSS_HP_PARTY, BOSS_HP_SOLO, REVIVE_HP, PLAYER_HP,
  ENDINGS, PRACTICE, WORD_SETS,
};
