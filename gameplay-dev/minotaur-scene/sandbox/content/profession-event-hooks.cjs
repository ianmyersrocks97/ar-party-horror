'use strict';
// DEV producers 'capture' and 'scare' plus the YouTuber (76), Photographer (79) and Comedian (86) consumers.
// "Room" = connected living players sharing the actor's nodeRole (the runtime's only player grouping).
const P = require('./progression.cjs');
const KEY = 'professionEventHooks';
const fail = m => { throw new Error(m); };
const rowOf = p => P.DATA.professions.find(x => x.id === p.classId)?.tiers.find(t => t.tier === (p.professionTier || 1))?.effects;
const alive = p => p?.connected && p.health > 0;
const roomOf = (rt, node) => Object.values(rt.state.players).filter(p => alive(p) && p.nodeRole === node);
const store = rt => rt.state[KEY] ??= { marks: [] };
function heal(players, n) { for (const p of players) p.sanity = Math.min(100, p.sanity + n); }
function prune(rt) {
  const s = rt.state[KEY]; if (!s) return;
  s.marks = s.marks.filter(m => rt.now() < m.expiresAt);
}
function capture(rt, actorId, monsterId, adjacent) {
  const actor = rt.state.players[actorId], monster = rt.state.monsters?.[monsterId];
  if (!alive(actor)) fail('Connected living participant required');
  if (!monster || !(monster.nodeRole === actor.nodeRole || adjacent(rt, monster.nodeRole, actor.nodeRole))) fail('Monster is not in frame');
  const e = rowOf(actor) || {}, now = rt.now(), applied = {};
  const mark = (kind, ms, value) => store(rt).marks.push({ viewerId: actorId, kind, monsterId, expiresAt: now + ms, ...value });
  if (actor.classId === 'profession-76') {
    if (e.captureSanityToSelf) { heal([actor], e.captureSanityToSelf); applied.sanity = e.captureSanityToSelf; }
    if (e.captureSanityToRoom) { heal(roomOf(rt, actor.nodeRole), e.captureSanityToRoom); applied.sanity = e.captureSanityToRoom; }
    if (e.capturedNodeMarkSeconds) { mark('node', e.capturedNodeMarkSeconds * 1000, { nodeRole: monster.nodeRole }); applied.nodeMarked = true; }
  }
  if (actor.classId === 'profession-79') {
    if (e.captureRealFakeSeconds) { mark('real-fake', e.captureRealFakeSeconds * 1000, { real: monster.fake !== true }); applied.revealed = true; }
    if (e.captureRoomSanity) { heal(roomOf(rt, actor.nodeRole), e.captureRoomSanity); applied.sanity = e.captureRoomSanity; }
    // captureCountsAsProof has no consumer: no ritual/banish Proof counter exists yet.
  }
  rt.event('dev-world-stimulus', actorId, { action: 'capture', monsterId, applied: Object.keys(applied).length > 0, simulated: true });
  return { action: 'capture', monsterId, applied };
}
function scare(rt, actorId) {
  const actor = rt.state.players[actorId];
  if (!alive(actor)) fail('Connected living participant required');
  const room = roomOf(rt, actor.nodeRole);
  // One Comedian per scare: the best tier in the room, no stacking.
  const n = Math.max(0, ...room.filter(p => p.classId === 'profession-86').map(p => rowOf(p)?.postScareRoomSanity || 0));
  if (n) heal(room, n);
  // nextTauntFails has no consumer: the runtime has no taunt producer.
  rt.event('dev-world-stimulus', actorId, { action: 'scare', nodeRole: actor.nodeRole, applied: n > 0, simulated: true });
  return { action: 'scare', applied: n > 0, sanity: n };
}
function snapshot(rt, viewerId) {
  prune(rt);
  const now = rt.now(), mine = (rt.state[KEY]?.marks || []).filter(m => m.viewerId === viewerId);
  const rem = m => m.expiresAt - now;
  return {
    revealed: mine.filter(m => m.kind === 'real-fake').map(m => ({ monsterId: m.monsterId, real: m.real, remainingMs: rem(m) })),
    marks: mine.filter(m => m.kind === 'node').map(m => ({ monsterId: m.monsterId, nodeRole: m.nodeRole, remainingMs: rem(m) }))
  };
}
const reset = rt => { delete rt.state[KEY]; };
module.exports = { KEY, capture, scare, snapshot, prune, reset };
