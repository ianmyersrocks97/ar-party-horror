'use strict';

// Source-backed map and Director information. Producers and UI consumers are
// owned by the runtime integrator; private results never enter global events.
const C = require('./catalog.cjs');
const clone = value => JSON.parse(JSON.stringify(value));
const fail = message => { throw new Error(message); };
const PLAYER_FIELDS = ['searchedRooms', 'foundItemAnchors', 'monsterPings'];

function setup(rt) {
  if (!rt?.state || typeof rt.state !== 'object') fail('Runtime state is required');
  if (rt.state.professionInformation === undefined) rt.state.professionInformation = emptyState();
  const data = rt.state.professionInformation;
  validateState(data);
  return data;
}
function emptyState() { return { version: 1, searchedRooms: {}, foundItemAnchors: {}, monsterPings: {}, uses: {}, privateResults: {} }; }
function validateState(data) {
  const keys = value => value && typeof value === 'object' && !Array.isArray(value);
  if (!keys(data) || Object.keys(data).sort().join(',') !== 'foundItemAnchors,monsterPings,privateResults,searchedRooms,uses,version' || data.version !== 1) fail('Invalid profession information state');
  for (const key of PLAYER_FIELDS) if (!keys(data[key])) fail('Invalid profession information marker maps');
  if (!keys(data.uses) || !keys(data.privateResults)) fail('Invalid profession information private maps');
  for (const rows of Object.values(data.searchedRooms)) if (!Array.isArray(rows) || rows.some(value => typeof value !== 'string' || !value)) fail('Invalid searched-room history');
  for (const rows of Object.values(data.foundItemAnchors)) if (!Array.isArray(rows) || rows.some(row => !keys(row) || Object.keys(row).sort().join(',') !== 'anchorId,itemId' || typeof row.itemId !== 'string' || !C.roles.includes(row.anchorId))) fail('Invalid found-item history');
  for (const rows of Object.values(data.monsterPings)) if (!Array.isArray(rows) || rows.some(row => !keys(row) || Object.keys(row).sort().join(',') !== 'expiresAt,monsterId,nodeRole,pingAt' || typeof row.monsterId !== 'string' || !C.roles.includes(row.nodeRole) || !Number.isFinite(row.pingAt) || row.expiresAt !== row.pingAt + 30000)) fail('Invalid monster-ping history');
  for (const value of Object.values(data.uses)) if (!Number.isSafeInteger(value) || value < 1) fail('Invalid profession information use counter');
  for (const result of Object.values(data.privateResults)) if (!keys(result) || Object.keys(result).sort().join(',') !== 'at,kind,result,sourceId' || typeof result.sourceId !== 'string' || typeof result.kind !== 'string' || !Number.isFinite(result.at) || !keys(result.result)) fail('Invalid private information result');
  return true;
}
function requireRunning(rt) {
  if (!rt?.state || rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  if (typeof rt.now !== 'function') fail('Injected clock is required');
  const now = rt.now(); if (!Number.isFinite(now)) fail('Finite clock is required');
  return now;
}
function actor(rt, actorId, professionId, minTier = 1, maxTier = 3) {
  const p = rt.state.players?.[actorId];
  if (!p || p.id !== actorId || p.connected !== true || !Number.isFinite(p.health) || p.health <= 0) fail('Actor must be connected and living');
  if (p.classId !== professionId || !Number.isInteger(p.professionTier || 1) || (p.professionTier || 1) < minTier || (p.professionTier || 1) > maxTier) fail('Actor profession tier does not support this information action');
  return p;
}
function currentHaunt(rt, hauntId) {
  const actual = rt.state.extensions?.campaign?.runId || rt.state.campaign?.runId || rt.state.id;
  if (typeof actual !== 'string' || !actual || actual !== hauntId) fail('Authoritative current hauntId is required');
  return actual;
}
function currentRoundKey(state) {
  const has = (value, key) => value && typeof value === 'object' && Object.prototype.hasOwnProperty.call(value, key);
  if (has(state.extensions, 'campaign')) {
    const value = state.extensions.campaign?.roundKey;
    return typeof value === 'string' && value ? value : null;
  }
  if (has(state, 'campaign')) {
    const value = state.campaign?.roundKey;
    return typeof value === 'string' && value ? value : null;
  }
  return typeof state.roundKey === 'string' && state.roundKey ? state.roundKey : null;
}
function round(rt, roundKey) {
  const actual = currentRoundKey(rt.state);
  if (typeof actual !== 'string' || !actual || actual !== roundKey) fail('Authoritative current roundKey is required');
  return actual;
}
function graphDistances(rt, startRole) {
  if (!C.roles.includes(startRole)) fail('Actor must have a valid map anchor');
  const edges = rt.room?.graph?.edges;
  if (!Array.isArray(edges)) fail('Authoritative item map graph is required');
  const distances = new Map([[startRole, 0]]), queue = [startRole];
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i];
    for (const edge of edges) {
      if (!Array.isArray(edge) || edge.length !== 2) continue;
      const next = edge[0] === at ? edge[1] : edge[1] === at ? edge[0] : null;
      if (next && C.roles.includes(next) && !distances.has(next)) { distances.set(next, distances.get(at) + 1); queue.push(next); }
    }
  }
  return distances;
}
function nearestItem(rt, actorId, predicate) {
  const p = rt.state.players[actorId], distances = graphDistances(rt, p.nodeRole);
  const candidates = Object.values(rt.state.items || {}).filter(item => item && typeof item.id === 'string' && C.roles.includes(item.nodeRole) && distances.has(item.nodeRole) && predicate(item));
  candidates.sort((a, b) => distances.get(a.nodeRole) - distances.get(b.nodeRole) || a.id.localeCompare(b.id));
  return candidates[0] || null;
}
function currentRoom(rt, item) { return item.roomId || rt.state.roomId || rt.room?.roomId || rt.room?.id || null; }
function useKey(actorId, sourceId, windowId) { return `${actorId}:${sourceId}:${windowId}`; }
function spendOnce(data, actorId, sourceId, windowId) {
  const key = useKey(actorId, sourceId, windowId);
  if (data.uses[key]) fail('Information action already used in this window');
  data.uses[key] = 1;
}
function storeResult(data, actorId, sourceId, kind, result, at) {
  data.privateResults[actorId] = { sourceId, kind, result: clone(result), at };
  return clone(data.privateResults[actorId]);
}

function recordSearchedRoom(rt, actorId, roomId) {
  requireRunning(rt);
  const p = rt.state.players?.[actorId];
  if (!p || p.connected !== true || !Number.isFinite(p.health) || p.health <= 0) fail('Connected living participant required');
  if (typeof roomId !== 'string' || !roomId) fail('Authoritative searched room is required');
  const data = setup(rt), rows = data.searchedRooms[actorId] ||= [];
  if (!rows.includes(roomId)) rows.push(roomId);
  rows.sort();
  return true;
}
function recordItemFound(rt, actorId, itemId) {
  requireRunning(rt);
  const p = rt.state.players?.[actorId];
  if (!p || p.connected !== true || !Number.isFinite(p.health) || p.health <= 0) fail('Connected living participant required');
  const item = rt.state.items?.[itemId];
  if (!item || item.id !== itemId || item.owner !== actorId || item.found !== true || !C.roles.includes(item.nodeRole) || !Array.isArray(p.inventory) || !p.inventory.includes(itemId)) fail('An actual found-item acquisition is required');
  const data = setup(rt), rows = data.foundItemAnchors[actorId] ||= [];
  if (!rows.some(row => row.itemId === itemId)) rows.push({ itemId, anchorId: item.nodeRole });
  rows.sort((a, b) => a.anchorId.localeCompare(b.anchorId) || a.itemId.localeCompare(b.itemId));
  return true;
}
function recordMonsterPing(rt, actorId, monsterId, nodeRole, pingAt) {
  const now = requireRunning(rt), p = rt.state.players?.[actorId];
  if (!p || p.connected !== true || !Number.isFinite(p.health) || p.health <= 0) fail('Connected living participant required');
  if (typeof monsterId !== 'string' || !rt.state.monsters?.[monsterId] || !C.roles.includes(nodeRole) || !Number.isFinite(pingAt) || pingAt > now) fail('An authoritative monster ping is required');
  const data = setup(rt), rows = data.monsterPings[actorId] ||= [];
  const ping = { monsterId, nodeRole, pingAt, expiresAt: pingAt + 30000 };
  const index = rows.findIndex(row => row.monsterId === monsterId);
  if (index < 0) rows.push(ping); else rows[index] = ping;
  rows.sort((a, b) => a.monsterId.localeCompare(b.monsterId));
  return true;
}

function nearestUnfoundItem(rt, actorId, hauntId) {
  const now = requireRunning(rt), p = actor(rt, actorId, 'profession-25', 3, 3), data = setup(rt), window = currentHaunt(rt, hauntId);
  const item = nearestItem(rt, actorId, candidate => candidate.found === false);
  if (!item) fail('No unfound item is reachable');
  spendOnce(data, actorId, 'profession-25-item-hint', window);
  return storeResult(data, actorId, 'profession-25', 'nearest-unfound-item', { roomId: currentRoom(rt, item), nodeRole: item.nodeRole }, now);
}
function scanMonsterHealth(rt, actorId, monsterId, hauntId) {
  const now = requireRunning(rt), actorP = actor(rt, actorId, 'profession-17', 3, 3), data = setup(rt), window = currentHaunt(rt, hauntId);
  const monster = rt.state.monsters?.[monsterId];
  if (!monster || monster.id !== monsterId || !Number.isFinite(monster.health)) fail('Monster has no authoritative finite current Health');
  spendOnce(data, actorId, 'profession-17-health-scan', window);
  return storeResult(data, actorP.id, 'profession-17', 'monster-health', { monsterId, health: monster.health }, now);
}
function retailHint(rt, actorId, requestedTier, { roundKey, anchorTypes } = {}) {
  const now = requireRunning(rt);
  const p = rt.state.players?.[actorId];
  if (!p || p.id !== actorId || p.connected !== true || !Number.isFinite(p.health) || p.health <= 0) fail('Actor must be connected and living');
  if (p.classId !== 'profession-26' || !Number.isInteger(p.professionTier || 1) || ![1, 2, 3].includes(p.professionTier || 1)) fail('Actor profession tier does not support this information action');
  const tier = p.professionTier || 1;
  if (requestedTier !== undefined && requestedTier !== tier) fail('Requested retail tier does not match the actor tier');
  const data = setup(rt), window = round(rt, roundKey);
  const nearest = nearestItem(rt, actorId, item => item.owner === null);
  if (!nearest) fail('No unclaimed item is reachable');
  const roomId = currentRoom(rt, nearest);
  let result;
  if (tier === 1) result = { roomId };
  else {
    if (!anchorTypes || typeof anchorTypes !== 'object' || Array.isArray(anchorTypes) || typeof anchorTypes[nearest.nodeRole] !== 'string' || !anchorTypes[nearest.nodeRole]) fail('Authoritative anchor-type mapping is required');
    result = { roomId, anchorType: anchorTypes[nearest.nodeRole] };
    if (tier === 3) {
      const others = Object.values(rt.state.items || {}).filter(item => item && item.id !== nearest.id && currentRoom(rt, item) === roomId)
        .sort((a, b) => a.id.localeCompare(b.id))
        .map(item => ({ itemId: item.id, typeId: item.typeId }));
      result.otherItems = others;
    }
  }
  const key = useKey(actorId, 'profession-26-retail-hint', window), used = data.uses[key] || 0;
  if (used >= tier) fail('Retail hint use limit reached this round');
  data.uses[key] = used + 1;
  return storeResult(data, actorId, 'profession-26', 'nearest-unclaimed-item', result, now);
}
function snapshot(rt, viewerId) {
  if (!rt?.state || !rt.state.players) fail('Runtime state is required');
  const p = rt.state.players?.[viewerId];
  if (!p || p.id !== viewerId) fail('Authenticated viewer is required');
  if (rt.state.lifecycle !== 'RUNNING') return { searchedRooms: [], foundItemAnchors: [], monsterPings: [], lastResult: null, uses: { unfoundHint: { used: 0, limit: 0 }, retailHint: { used: 0, limit: 0, roundKey: null } } };
  if (typeof rt.now !== 'function') fail('Finite clock is required');
  const now = rt.now();
  if (!Number.isFinite(now)) fail('Finite clock is required');
  const data = rt.state.professionInformation ? rt.state.professionInformation : emptyState();
  validateState(data);
  const own = p.classId === 'profession-16';
  const tier = p.professionTier || 1;
  const pings = own && tier >= 3 ? (data.monsterPings[viewerId] || []).filter(row => now < row.expiresAt).map(clone) : [];
  const lastResult = data.privateResults[viewerId] ? clone(data.privateResults[viewerId]) : null;
  const hauntId = rt.state.extensions?.campaign?.runId || rt.state.campaign?.runId || rt.state.id;
  const activeRoundKey = currentRoundKey(rt.state);
  const hintUsed = p.classId === 'profession-25' && tier >= 3 && hauntId ? data.uses[useKey(viewerId, 'profession-25-item-hint', hauntId)] || 0 : 0;
  const retailUsed = p.classId === 'profession-26' && activeRoundKey ? data.uses[useKey(viewerId, 'profession-26-retail-hint', activeRoundKey)] || 0 : 0;
  return {
    searchedRooms: own ? [...(data.searchedRooms[viewerId] || [])] : [],
    foundItemAnchors: own && tier >= 2 ? clone(data.foundItemAnchors[viewerId] || []) : [],
    monsterPings: pings,
    lastResult,
    uses: {
      unfoundHint: { used: hintUsed, limit: p.classId === 'profession-25' && tier >= 3 ? 1 : 0, hauntId: p.classId === 'profession-25' && tier >= 3 ? hauntId : null },
      retailHint: { used: retailUsed, limit: p.classId === 'profession-26' && activeRoundKey ? tier : 0, roundKey: p.classId === 'profession-26' ? activeRoundKey : null }
    }
  };
}
function tick(rt) {
  if (!rt?.state || rt.state.lifecycle !== 'RUNNING') return 0;
  const now = requireRunning(rt), data = setup(rt); let removed = 0;
  for (const [actorId, rows] of Object.entries(data.monsterPings)) {
    const kept = rows.filter(row => now < row.expiresAt); removed += rows.length - kept.length;
    if (kept.length) data.monsterPings[actorId] = kept; else delete data.monsterPings[actorId];
  }
  return removed;
}
function reset(rt) {
  if (rt?.state) rt.state.professionInformation = { version: 1, searchedRooms: {}, foundItemAnchors: {}, monsterPings: {}, uses: {}, privateResults: {} };
}

module.exports = { setup, validateState, recordSearchedRoom, recordItemFound, recordMonsterPing, nearestUnfoundItem, scanMonsterHealth, retailHint, snapshot, tick, reset };
