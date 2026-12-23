'use strict';

/*
 * haunt-shop: the breather shop and the profession powers, added around ANY haunt engine that lacks its own.
 * Minotaur and Demon keep their built-in shop. Every other engine gives this module two one-line seams:
 *   api._live()            the live state object (S.players seats, S.revives, S.strikeAt, S.vt, S.stopGeneration ...)
 *   soak(p, amount)        called where the engine subtracts HP, so Tattoo Artist and Spotter Handshake can work
 * The item list, prices and profession list come from haunt.js. Coins: engines without offerings pay per cleared round.
 */

const { SHOP_CATALOG, HAUNT_PROFESSIONS } = require('./haunt.js');
const { guard, force } = require('./haunt-guard.js');

const ITEM = new Map(SHOP_CATALOG.map((i) => [i.id, i]));
const PROFESSION = new Map(HAUNT_PROFESSIONS.map((p) => [p.id, p]));
const HP = 100;
const ROUND_COINS = 30;        // OPEN: one item per cleared round (Minotaur pays 10 per offering instead)
const ROUND_ORDER = ['LOBBY', 'PREP', 'R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3'];
const PLAY = ['R1', 'R2', 'R3'];
const SHOP_COMMANDS = ['selectProfession', 'shopBuy', 'useItem'];
const MAX_REPLAYS = 32;

const clone = (o) => JSON.parse(JSON.stringify(o));
const ok = (extra) => Object.assign({ ok: true }, extra);
const fail = (code, message) => ({ ok: false, error: { code, message } });
const freshSeat = () => ({ professionId: null, coins: 0, items: [], spotterArmed: false, tattoo: 0, seen: [] });

/** HP damage that really lands on seat `p`. Uses up the tattoo pool first, then an armed Spotter Handshake on a lethal hit. */
function soak(p, amount) {
  amount = guard(p, amount);
  const s = p && p.shop;
  if (!s || !(amount > 0)) return amount;
  const inked = Math.min(s.tattoo, amount);
  s.tattoo -= inked;
  amount -= inked;
  if (s.spotterArmed && p.hp > 0 && amount >= p.hp) {
    s.spotterArmed = false;
    return Math.max(0, p.hp - 10); // leaves the target at 10 HP (or where they were, if lower)
  }
  return amount;
}

function withShop(api) {
  if (typeof api._live !== 'function') return api; // Minotaur and Demon
  let shop = { seats: {}, itemN: 0, reached: 0, begun: false };
  const base = {
    dispatch: api.dispatch, advanceTo: api.advanceTo, getSnapshot: api.getSnapshot,
    checkpoint: api.checkpoint, restore: api.restore, addPlayer: api.addPlayer, reset: api.reset,
  };

  /** Pays rounds that were cleared since the last look, restarts the purse in a fresh lobby, ties each seat to its bag. */
  function sync() {
    const S = api._live();
    const at = ROUND_ORDER.indexOf(api.getPhase());
    if (at === 0 && shop.reached > 0) { // a new lobby keeps the chosen profession, never the winnings
      for (const id of Object.keys(shop.seats)) shop.seats[id] = Object.assign(freshSeat(), { professionId: shop.seats[id].professionId });
      shop.reached = 0;
      shop.begun = false;
    }
    for (const p of S.players.values()) {
      const seat = shop.seats[p.id] || (shop.seats[p.id] = freshSeat());
      if (p.shop !== seat) Object.defineProperty(p, 'shop', { value: seat, configurable: true, writable: true }); // never serialised
    }
    if (at > 0 && !shop.begun) {
      shop.begun = true;
      for (const s of Object.values(shop.seats)) {
        if (s.professionId === 'investor') s.coins += 10;
        if (s.professionId === 'tattoo-artist') s.tattoo = 10;
      }
    }
    if (at > shop.reached) {
      const cleared = [3, 5].filter((n) => shop.reached < n && at >= n).length;
      shop.reached = at;
      if (cleared) for (const s of Object.values(shop.seats)) s.coins += cleared * (ROUND_COINS + (s.professionId === 'entrepreneur' ? 10 : 0));
    }
  }

  function refuse(pid, cmd) {
    const S = api._live();
    if (typeof cmd.commandId !== 'string' || !cmd.commandId.trim()) return fail('INVALID_COMMAND', 'commandId required');
    const p = S.players.get(pid);
    if (!p) return fail('UNKNOWN_PLAYER', `unknown player ${pid}`);
    if (!p.connected) return fail('NOT_CONNECTED', 'player is not connected');
    if (cmd.stopGeneration !== S.stopGeneration) return fail('STALE_GENERATION', 'command belongs to an older stop generation');
    if (S.hostPaused) return fail('HOST_PAUSED', 'match is paused until the host reconnects');
    if (api.getPhase() === 'STOPPED') return fail('STOPPED', 'the session is latched STOPPED');
    if (p.trackingState && p.trackingState !== 'tracking' && cmd.type === 'useItem') return fail('TRACKING_LOST', 'AR tracking lost; outgoing actions paused');
    return null;
  }

  function shopBuy(p, s, cmd) {
    const ph = api.getPhase();
    if (ph !== 'BREATHER_1' && ph !== 'BREATHER_2') return fail('WRONG_PHASE', 'shop is only open during breathers');
    if (p.downed) return fail('PLAYER_DOWNED', 'you are down');
    const item = typeof cmd.itemId === 'string' ? ITEM.get(cmd.itemId) : null;
    if (!item) return fail('INVALID_ITEM', `unknown shop item ${String(cmd.itemId)}`);
    const capacity = p.bagRoom ?? (PROFESSION.get(s.professionId)?.capacity || 2); // haunt-bag.js counts both kinds of things
    if (s.items.length >= capacity) return fail('BAG_FULL', `bag capacity (${capacity}) reached`);
    if (s.coins < item.cost) return fail('INSUFFICIENT_COINS', `need ${item.cost} coins, have ${s.coins}`);
    s.coins -= item.cost;
    const owned = { instanceId: `shop-item-${++shop.itemN}`, id: item.id, sourceId: item.sourceId, name: item.name, uses: item.uses };
    s.items.push(owned);
    return ok({ item: clone(owned), coins: s.coins });
  }

  /** The Brick is one free throw through the engine's own strike rules: same reach, same damage, no strike cooldown. */
  function throwBrick(pid, p, cmd) {
    const S = api._live();
    const snap = base.getSnapshot(pid);
    const targets = snap.you?.strikeTargets || snap.haunt?.strikeTargets || [];
    const targetId = cmd.targetId || targets[targets.length - 1]; // bosses are listed last
    if (!targetId) return fail('OUT_OF_RANGE', 'nothing in reach');
    const table = S.strikeAt instanceof Map ? S.strikeAt : null;
    const before = table ? table.get(pid) : S.strikeAt ? S.strikeAt[pid] : p.strikeAt;
    const put = (v) => {
      if (table) { if (v == null) table.delete(pid); else table.set(pid, v); } else if (S.strikeAt) { if (v == null) delete S.strikeAt[pid]; else S.strikeAt[pid] = v; } else p.strikeAt = v ?? null;
    };
    put(null);
    const r = base.dispatch(pid, { type: 'strike', commandId: `shop-brick:${cmd.commandId}`, stopGeneration: cmd.stopGeneration, targetId });
    if (api._live() === S && S.players.get(pid) === p) put(before);
    return r.ok ? ok({ targetId, damage: 20 }) : r;
  }

  function useItem(pid, p, s, cmd, at) {
    if (!PLAY.includes(api.getPhase())) return fail('WRONG_PHASE', 'items can only be used during an active round');
    if (p.downed) return fail('PLAYER_DOWNED', 'you are down');
    const owned = s.items[at];
    let effect;
    if (owned.id === 'brick') {
      const r = throwBrick(pid, p, cmd);
      if (!r.ok) return r;
      effect = { targetId: r.targetId, damage: r.damage };
    } else {
      const own = owned.id === 'medkit';
      const target = api._live().players.get(own ? pid : cmd.targetId || pid);
      if (!target) return fail('UNKNOWN_PLAYER', `unknown player ${cmd.targetId}`);
      if (!target.connected) return fail('NOT_CONNECTED', 'target player is not connected');
      if (target.downed) return fail('PLAYER_DOWNED', 'target player is down');
      if (target.id !== pid && target.nodeId !== p.nodeId) return fail('WRONG_NODE', 'target player must be at your node');
      if (owned.id === 'shield') {
        const ts = shop.seats[target.id];
        if (ts.spotterArmed) return fail('ALREADY_ARMED', 'target already has Spotter Handshake armed');
        ts.spotterArmed = true;
        effect = { targetId: target.id, spotterArmed: true };
      } else {
        if (target.hp >= HP) return fail('FULL_HP', 'already at full HP');
        const before = target.hp;
        target.hp = Math.min(HP, target.hp + (own ? 30 : 20));
        effect = { targetId: target.id, healed: target.hp - before, hp: target.hp };
      }
    }
    owned.uses -= 1;
    if (owned.uses <= 0) s.items.splice(s.items.indexOf(owned), 1);
    return ok(Object.assign({ itemId: owned.id, instanceId: owned.instanceId, remainingUses: owned.uses }, effect));
  }

  api.dispatch = api.command = (pid, cmd, real) => {
    sync();
    const p = api._live().players.get(pid);
    const s = p && shop.seats[pid];
    const find = () => (s && typeof cmd.itemId === 'string' ? s.items.findIndex((i) => i.instanceId === cmd.itemId || i.id === cmd.itemId) : -1);
    const replay = s && cmd && s.seen.find(([id]) => id === cmd.commandId);
    if (replay && SHOP_COMMANDS.includes(cmd.type)) return Object.assign(clone(replay[1]), { replayed: true });
    // Three engines have a useItem of their own (shuttle, throwables). Only a thing from the shop bag is ours.
    const ours = cmd && SHOP_COMMANDS.includes(cmd.type) && (cmd.type !== 'useItem' || find() >= 0);
    if (!ours) {
      if (cmd && cmd.type === 'useItem' && ITEM.has(cmd.itemId)) return fail('ITEM_NOT_OWNED', `you do not have item ${cmd.itemId}`);
      const r = base.dispatch(pid, cmd, real);
      if (r.ok && !r.replayed && cmd.type === 'revive' && s?.professionId === 'locksmith') {
        const v = (api._live().revives || []).find((x) => x.reviverId === pid);
        if (v) { v.completeAt -= Math.round((v.completeAt - api.getNow()) * 0.1); r.completeAt = v.completeAt; }
      }
      sync();
      return r;
    }
    if (Number.isFinite(real)) { base.advanceTo(real); sync(); }
    let r = refuse(pid, cmd);
    if (r) return r;
    if (cmd.type === 'selectProfession') {
      if (api.getPhase() !== 'LOBBY') r = fail('WRONG_PHASE', `cannot select profession from ${api.getPhase()}`);
      else if (cmd.professionId !== 'none' && !PROFESSION.has(cmd.professionId)) r = fail('INVALID_PROFESSION', `unknown profession ${String(cmd.professionId)}`);
      else { s.professionId = cmd.professionId === 'none' ? null : cmd.professionId; r = ok({ professionId: cmd.professionId }); }
    } else if (cmd.type === 'shopBuy') r = shopBuy(p, s, cmd);
    else { const at = find(); r = at < 0 ? fail('ITEM_NOT_OWNED', `you do not have item ${cmd.itemId}`) : useItem(pid, p, s, cmd, at); }
    s.seen.push([cmd.commandId, clone(r)]);
    if (s.seen.length > MAX_REPLAYS) s.seen.shift();
    sync();
    return r;
  };
  api.advanceTo = (...a) => { sync(); const r = base.advanceTo(...a); sync(); return r; };
  if (base.addPlayer) api.addPlayer = (...a) => { const r = base.addPlayer(...a); sync(); return r; };
  if (api.join) api.join = api.addPlayer;
  if (base.reset) api.reset = (...a) => { base.reset(...a); shop = { seats: {}, itemN: 0, reached: 0, begun: false }; return api; };

  /** Public: professions and the price list. Private to the viewer: purse, bag, armed handshake. */
  api.getSnapshot = (pid, ...rest) => {
    sync();
    const snap = base.getSnapshot(pid, ...rest);
    const s = snap?.you && shop.seats[snap.you.id];
    const ph = api.getPhase();
    return Object.assign(snap, {
      players: snap.players.map((p) => Object.assign({}, p, { professionId: shop.seats[p.id]?.professionId || null })),
      haunt: Object.assign(snap.haunt, {
        shop: { open: ph === 'BREATHER_1' || ph === 'BREATHER_2', catalog: clone(SHOP_CATALOG) },
        professions: clone(HAUNT_PROFESSIONS),
      }),
      you: s ? Object.assign(snap.you, { coins: s.coins, professionId: s.professionId, shopItems: clone(s.items), spotterArmed: s.spotterArmed }) : snap.you,
    });
  };
  if (api.snapshot) api.snapshot = api.getSnapshot;

  api.checkpoint = (...a) => {
    const cp = base.checkpoint(...a);
    return typeof cp === 'string' ? JSON.stringify(Object.assign(JSON.parse(cp), { shop })) : Object.assign(cp, { shop: clone(shop) });
  };
  api.restore = (cp, ...a) => {
    base.restore(cp, ...a);
    const c = typeof cp === 'string' ? JSON.parse(cp) : cp;
    if (c.shop) shop = clone(c.shop);
    sync();
    return api;
  };
  sync();
  return api;
}

module.exports = { withShop, soak, force, ROUND_COINS };
