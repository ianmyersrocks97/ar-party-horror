'use strict';

// P5 T3's source-defined tattoo glow is a private, read-only proximity warning.
// It intentionally reports no monster identity, position, path, or timing.
const C = require('./catalog.cjs');
const ROOM = require('../contract.cjs');
const KNOWN_ROLES = new Set(ROOM.graph.map(node => node.id));
// Match the immutable identity and graph that validateRoom treats as fixed.
const APPROVED = new Map(ROOM.layouts.map(room => [room.roomId, { schemaVersion: room.schemaVersion, frameId: room.frameId, graph: JSON.stringify(room.graph) }]));

const SOURCE = Object.freeze({
  file: 'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md',
  line: 351,
  rowSha256: '07CF80974FB76317EC6AFBA09855A794CD1B575A783636587B97CEE0F5ED850B',
  text: '| T3 | Thick Skin | The first 30 damage you take in a haunt is absorbed by your ink, and your tattoos glow when the monster is within one node (warning). |'
});

const unavailable = () => ({ available: false, warning: false });

function validGraph(rt) {
  const room = rt?.room, approved = APPROVED.get(room?.roomId);
  if (!approved || room.schemaVersion !== approved.schemaVersion || room.frameId !== approved.frameId) return null;
  try { if (JSON.stringify(room.graph) !== approved.graph) return null; } catch { return null; }
  const edges = room?.graph?.edges;
  if (!Array.isArray(edges) || edges.length === 0) return null;
  const normalized = [];
  for (const edge of edges) {
    if (!Array.isArray(edge) || edge.length !== 2) return null;
    const [a, b] = edge;
    if (!KNOWN_ROLES.has(a) || !KNOWN_ROLES.has(b) || a === b) return null;
    // The approved physical-room graph also includes forbidden roles; these
    // are not movement edges for this source query.
    if (C.roles.includes(a) && C.roles.includes(b)) normalized.push([a, b]);
  }
  return normalized.length ? normalized : null;
}

function snapshot(rt, actorId) {
  if (!rt?.state || rt.state.lifecycle !== 'RUNNING' || typeof actorId !== 'string' || !actorId) return unavailable();
  const roomId = rt.room?.roomId;
  if (typeof roomId !== 'string' || !roomId || rt.state.roomId !== roomId) return unavailable();
  const edges = validGraph(rt);
  if (!edges) return unavailable();

  const actor = rt.state.players?.[actorId];
  if (!actor || actor.id !== actorId || actor.connected !== true || !Number.isFinite(actor.health) || actor.health <= 0
      || actor.classId !== 'profession-5' || actor.professionTier !== 3 || !C.roles.includes(actor.nodeRole)) return unavailable();
  if (actor.roomId !== undefined && actor.roomId !== roomId) return unavailable();

  const monsters = rt.state.monsters;
  if (!monsters || typeof monsters !== 'object' || Array.isArray(monsters)) return unavailable();
  let warning = false;
  for (const [key, monster] of Object.entries(monsters)) {
    if (!monster || typeof monster !== 'object' || Array.isArray(monster) || (monster.id !== undefined && monster.id !== key)) return unavailable();
    const rooms = [monster.roomId, monster.physicalRoomId].filter(value => value !== undefined);
    if (rooms.some(value => typeof value !== 'string' || !value) || (rooms.length === 2 && rooms[0] !== rooms[1])) return unavailable();
    if (rooms.length && rooms[0] !== roomId) continue;
    if (!C.roles.includes(monster.nodeRole)) return unavailable();
    if (monster.nodeRole === actor.nodeRole || edges.some(([a, b]) =>
      (a === actor.nodeRole && b === monster.nodeRole) || (b === actor.nodeRole && a === monster.nodeRole))) warning = true;
  }
  return { available: true, warning };
}

module.exports = { SOURCE, snapshot };
