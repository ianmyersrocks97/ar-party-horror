'use strict';

/*
 * Minotaur R1 "LEARN" gameplay engine - DEVELOPMENT SLICE.
 *
 * Pure, dependency-free, clock-injected. The server owns transport; this module
 * owns rules and state. It is NOT loaded by the production host or the AR build.
 *
 * Sources (read before writing):
 *   sim/part2/hidden_files/gap-lane-07-haunt-recipe-minotaur-fleshed-20261110.md
 *   sim/part2/b2-09-minotaur/index.js (haunt spec; R1 deliveries = 2)
 *   sim/monster-graph/index.js (patrol/investigate/search/lose; DRAFT timings)
 *
 * Open design items are deliberately NOT implemented here: the 10s fell window,
 * 1s stun reading, A0/A1 mapping, G=755 derivation, false offerings, coins/XP,
 * boss HP/damage, calf counts, combat, death/win text, full-haunt win.
 */

const FORBIDDEN_TAGS = new Set(['no-go', 'stairs', 'outside', 'locked']);
const MAX_EVENTS = 200;
const MAX_SEEN = 500;
// DEV transport policy, independent of the three-second game rule.
const HOLD_LEASE_MS = 1000;

const CREATURE_STATES = ['Patrol', 'Investigate', 'Search', 'Lose', 'Stopped'];
const CREATURE_DEFAULTS = {
  investigateMs: 4000,
  loseMs: 5000,
  searchMaxNodes: 2,
  searchMaxMs: 15000,
  stepMs: 1200,
  noiseTtlMs: 8000,
};

function fail(code, message) {
  return { ok: false, error: { code, message } };
}

function ok(extra) {
  return Object.assign({ ok: true }, extra || {});
}

function intOr(value, fallback) {
  return Number.isInteger(value) ? value : fallback;
}

function buildGraph(rawNodes) {
  if (!Array.isArray(rawNodes) || rawNodes.length === 0) {
    throw new TypeError('graph must contain at least one node');
  }
  const nodes = new Map();
  for (const raw of rawNodes) {
    if (!raw || typeof raw.id !== 'string' || raw.id.trim() === '') {
      throw new TypeError('every node needs a non-empty string id');
    }
    const id = raw.id.trim();
    if (nodes.has(id)) throw new TypeError(`duplicate node id: ${id}`);
    const tags = Array.from(new Set(
      (raw.tags || []).map((t) => String(t).trim().toLowerCase()).filter(Boolean)
    ));
    nodes.set(id, {
      id,
      label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : id,
      tags,
      forbidden: tags.some((t) => FORBIDDEN_TAGS.has(t)),
      connections: new Set(),
    });
  }
  for (const raw of rawNodes) {
    const from = nodes.get(raw.id.trim());
    for (const target of raw.connections || []) {
      if (!nodes.has(target)) {
        throw new TypeError(`node ${from.id} connects to unknown node ${target}`);
      }
      if (target === from.id) throw new TypeError(`node ${from.id} connects to itself`);
      from.connections.add(target);
      nodes.get(target).connections.add(from.id);
    }
  }
  for (const node of nodes.values()) {
    node.connections = Array.from(node.connections).sort();
  }
  return nodes;
}

function validateRound(round) {
  if (!round || typeof round !== 'object') throw new TypeError('round config required');
  const id = String(round.id || '').trim();
  if (!id) throw new TypeError('round.id required');
  const deliveriesTarget = intOr(round.deliveriesTarget, 0);
  if (deliveriesTarget < 1) throw new TypeError('round.deliveriesTarget must be >= 1');
  const channelMs = intOr(round.channelMs, 0);
  if (channelMs < 0) throw new TypeError('round.channelMs must be >= 0');
  const doorNodeId = String(round.doorNodeId || '').trim();
  if (!doorNodeId) throw new TypeError('round.doorNodeId required');
  return {
    id,
    deliveriesTarget,
    channelMs,
    doorNodeId,
    requireWitness: round.requireWitness !== false,
  };
}

function firstAllowed(nodes) {
  for (const node of nodes.values()) {
    if (!node.forbidden) return node.id;
  }
  throw new TypeError('graph has no allowed node');
}

function bfsNextHop(nodes, fromId, toId) {
  if (fromId === toId) return null;
  const queue = [fromId];
  const prev = new Map([[fromId, null]]);
  while (queue.length) {
    const current = queue.shift();
    for (const neighbor of nodes.get(current).connections) {
      if (nodes.get(neighbor).forbidden || prev.has(neighbor)) continue;
      prev.set(neighbor, current);
      if (neighbor === toId) {
        let cursor = neighbor;
        while (prev.get(cursor) !== fromId) cursor = prev.get(cursor);
        return cursor;
      }
      queue.push(neighbor);
    }
  }
  return null;
}

function createEngine(options = {}) {
  const nodes = buildGraph(options.graph);
  const round = validateRound(options.round);
  if (!nodes.has(round.doorNodeId) || nodes.get(round.doorNodeId).forbidden) {
    throw new TypeError('round.doorNodeId must be an allowed node in the graph');
  }
  const cfg = Object.assign({
    startNodeId: firstAllowed(nodes),
  }, CREATURE_DEFAULTS, options.creature || {});
  // Optional brain seam (brain.js): replaces stepCreature/noteNoise when supplied.
  const brain = options.brain || null;
  if (!nodes.has(cfg.startNodeId) || nodes.get(cfg.startNodeId).forbidden) {
    throw new TypeError('creature.startNodeId must be an allowed node');
  }

  let clock = intOr(options.startAt, 0);
  let seq = 0;
  const events = [];
  const seen = new Map();

  const state = {
    roundState: round.id,
    stopGeneration: 0,
    stopped: false,
    stoppedAt: null,
    stoppedBy: null,
    roundCompleted: false,
    deliveries: 0,
    players: new Map(),
    offerings: new Map(),
    channels: new Map(),
    creature: {
      nodeId: cfg.startNodeId,
      prevNodeId: null,
      state: 'Patrol',
      lastKnown: null,
      investigateUntil: 0,
      searchUntil: 0,
      searchVisits: 0,
      loseUntil: 0,
      nextStepAt: clock + cfg.stepMs,
      frozen: false,
    },
  };

  function emit(type, data) {
    seq += 1;
    events.push(Object.assign({ seq, at: clock, type }, data || {}));
    if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS);
    return seq;
  }

  // ---------------------------------------------------------------- players

  function addPlayer(input) {
    const id = String((input && input.id) || '').trim();
    const name = String((input && input.name) || id).trim().slice(0, 24) || id;
    const nodeId = String((input && input.nodeId) || firstAllowed(nodes)).trim();
    if (!id) return fail('INVALID_PLAYER', 'player id required');
    if (state.players.has(id)) return fail('PLAYER_EXISTS', `player ${id} already exists`);
    const node = nodes.get(nodeId);
    if (!node) return fail('UNKNOWN_NODE', `node ${nodeId} does not exist`);
    if (node.forbidden) return fail('FORBIDDEN_NODE', `node ${nodeId} is off limits`);
    state.players.set(id, {
      id,
      name,
      nodeId,
      nodeSince: clock,
      connected: true,
      carryingOfferingId: null,
    });
    emit('player-joined', { playerId: id, nodeId });
    return ok({ playerId: id });
  }

  function setConnected(playerId, connected) {
    const player = state.players.get(playerId);
    if (!player) return fail('UNKNOWN_PLAYER', `unknown player ${playerId}`);
    if (player.connected === connected) return ok();
    player.connected = connected;
    if (connected) {
      player.nodeSince = clock;
      emit('player-reconnected', { playerId });
      return ok();
    }
    cancelChannelFor(playerId, 'player-disconnected');
    if (player.carryingOfferingId) {
      dropOffering(playerId);
    }
    cancelUnwitnessedChannels('witness-disconnected');
    emit('player-disconnected', { playerId });
    return ok();
  }

  function dropOffering(playerId) {
    const player = state.players.get(playerId);
    if (!player || !player.carryingOfferingId) return false;
    const offering = state.offerings.get(player.carryingOfferingId);
    player.carryingOfferingId = null;
    if (!offering) return false;
    offering.state = 'STAGED';
    offering.carriedBy = null;
    offering.nodeId = player.nodeId;
    emit('offering-dropped', { offeringId: offering.id, nodeId: player.nodeId, playerId });
    return true;
  }

  // -------------------------------------------------------------- offerings

  for (const raw of options.offerings || []) {
    const id = String((raw && raw.id) || '').trim();
    if (!id) throw new TypeError('offering id required');
    if (state.offerings.has(id)) throw new TypeError(`duplicate offering id: ${id}`);
    const nodeId = String((raw && raw.nodeId) || '').trim();
    const node = nodes.get(nodeId);
    if (!node) throw new TypeError(`offering ${id} on unknown node ${nodeId}`);
    if (node.forbidden) throw new TypeError(`offering ${id} on forbidden node ${nodeId}`);
    state.offerings.set(id, {
      id,
      label: String((raw && raw.label) || id).slice(0, 48),
      nodeId,
      state: 'STAGED',
      carriedBy: null,
      deliveredAt: null,
    });
  }

  // --------------------------------------------------------------- channels

  function cancelChannelFor(playerId, reason) {
    const channel = state.channels.get(playerId);
    if (!channel) return false;
    state.channels.delete(playerId);
    emit('channel-cancelled', {
      playerId,
      offeringId: channel.offeringId,
      reason,
    });
    return true;
  }

  function cancelUnwitnessedChannels(reason) {
    for (const [playerId, channel] of Array.from(state.channels.entries())) {
      const bearer = state.players.get(playerId);
      if (!bearer || !bearer.connected || bearer.nodeId !== channel.nodeId) {
        cancelChannelFor(playerId, reason || 'bearer-moved');
        continue;
      }
      // Continuously-valid initial witnesses only. A witness that departs is
      // removed permanently; a later re-entry does not count (continuous
      // presence for the full channel, no rotating absences).
      const valid = channel.validWitnessIds.filter((id) => {
        const w = state.players.get(id);
        return w && w.connected && w.nodeId === channel.nodeId;
      });
      if (valid.length !== channel.validWitnessIds.length) {
        channel.validWitnessIds = valid;
      }
      if (valid.length === 0) cancelChannelFor(playerId, reason || 'witness-lost');
    }
  }

  function witnessCandidates(playerId, nodeId) {
    const ids = [];
    for (const p of state.players.values()) {
      if (p.id !== playerId && p.connected && p.nodeId === nodeId) ids.push(p.id);
    }
    return ids;
  }

  // ---------------------------------------------------------------- creature

  function lastKnownConfidence(nowMs) {
    const lk = state.creature.lastKnown;
    if (!lk) return 0;
    const ttl = Math.max(1, lk.ttlMs);
    return Math.max(0, Math.min(1, 1 - (nowMs - lk.at) / ttl));
  }

  function enterInvestigate(nowMs) {
    state.creature.state = 'Investigate';
    state.creature.investigateUntil = nowMs + cfg.investigateMs;
  }

  function enterSearch(nowMs) {
    state.creature.state = 'Search';
    state.creature.searchVisits = 0;
    state.creature.searchUntil = nowMs + cfg.searchMaxMs;
  }

  function enterLose(nowMs) {
    state.creature.state = 'Lose';
    state.creature.loseUntil = nowMs + cfg.loseMs;
    state.creature.lastKnown = null;
  }

  function enterPatrol() {
    state.creature.state = 'Patrol';
    state.creature.lastKnown = null;
    state.creature.searchVisits = 0;
  }

  function moveCreature(nodeId) {
    const target = nodes.get(nodeId);
    const from = nodes.get(state.creature.nodeId);
    if (!target || target.forbidden) return false;
    if (!from || !from.connections.includes(nodeId)) return false;
    state.creature.prevNodeId = state.creature.nodeId;
    state.creature.nodeId = nodeId;
    return true;
  }

  function nextHop(fromId, toId) {
    return bfsNextHop(nodes, fromId, toId);
  }

  function patrolStep() {
    const from = nodes.get(state.creature.nodeId);
    const optionsList = from.connections.filter((id) => !nodes.get(id).forbidden);
    if (optionsList.length === 0) return false;
    const nonBacktrack = optionsList.filter((id) => id !== state.creature.prevNodeId);
    const pool = nonBacktrack.length ? nonBacktrack : optionsList;
    return moveCreature(pool[0]);
  }

  function syncBrain() {
    const b = brain.getState();
    const c = state.creature;
    c.nodeId = b.nodeId;
    c.prevNodeId = b.prevNodeId;
    c.state = b.state;
    c.lastKnown = b.lastKnown;
  }

  function runBrain(nowMs) {
    brain.setPlayers(Array.from(state.players.values()).map((p) => ({
      id: p.id, nodeId: p.nodeId, connected: p.connected,
    })));
    for (const ev of brain.advanceTo(nowMs) || []) {
      if (ev.type === 'attack') {
        emit('creature-attack', { targetId: ev.targetId, nodeId: ev.nodeId, damage: ev.damage });
      }
    }
    syncBrain();
  }

  function noteNoise(nodeId, info) {
    const node = nodes.get(nodeId);
    if (!node || node.forbidden) return false;
    if (state.stopped || state.creature.frozen) return false;
    if (brain) {
      runBrain(clock);
      const heard = brain.noise(nodeId, info && info.radius, {
        realOrFake: info && info.realOrFake,
        sourcePlayerId: info && info.sourcePlayerId,
        loud: !!(info && info.loud),
      });
      syncBrain();
      emit('creature-noise', {
        nodeId,
        realOrFake: (info && info.realOrFake) === 'fake' ? 'fake' : 'real',
        sourcePlayerId: (info && info.sourcePlayerId) || null,
      });
      return heard.heard;
    }
    const at = intOr(info && info.at, clock);
    state.creature.lastKnown = {
      nodeId,
      at,
      ttlMs: cfg.noiseTtlMs,
      realOrFake: (info && info.realOrFake) === 'fake' ? 'fake' : 'real',
    };
    if (state.creature.state === 'Patrol' || state.creature.state === 'Lose') {
      enterInvestigate(at);
    }
    emit('creature-noise', {
      nodeId,
      realOrFake: state.creature.lastKnown.realOrFake,
      sourcePlayerId: (info && info.sourcePlayerId) || null,
    });
    return true;
  }

  function stepCreature(nowMs) {
    const c = state.creature;
    if (c.frozen || state.stopped || state.roundState !== round.id) return;
    if (brain) {
      runBrain(nowMs);
      return;
    }

    const confidence = lastKnownConfidence(nowMs);
    if (c.lastKnown && confidence <= 0) {
      if (c.state === 'Investigate' || c.state === 'Search') enterLose(nowMs);
    }
    if (c.state === 'Investigate' && nowMs >= c.investigateUntil) enterSearch(nowMs);
    if (c.state === 'Search') {
      if (nowMs >= c.searchUntil || c.searchVisits >= cfg.searchMaxNodes) enterLose(nowMs);
    }
    if (c.state === 'Lose' && nowMs >= c.loseUntil) enterPatrol();
    if (nowMs < c.nextStepAt) return;
    c.nextStepAt = nowMs + cfg.stepMs;

    if ((c.state === 'Investigate' || c.state === 'Search') && c.lastKnown) {
      if (c.nodeId !== c.lastKnown.nodeId) {
        const hop = nextHop(c.nodeId, c.lastKnown.nodeId);
        if (!hop) {
          enterLose(nowMs);
          return;
        }
        if (moveCreature(hop) && c.state === 'Search') c.searchVisits += 1;
        return;
      }
      // Arrived at the last-known node: dwell here. Investigate/search timers
      // and noise fading drive the transition to Lose; arrival alone does not
      // skip investigation/search.
      return;
    }
    if (c.state === 'Patrol') patrolStep();
  }

  // ---------------------------------------------------------------- dispatch

  function playerView(playerId) {
    return state.players.get(playerId) || null;
  }

  function checkEnvelope(playerId, command) {
    if (!command || typeof command !== 'object') return fail('INVALID_COMMAND', 'command object required');
    if (typeof command.commandId !== 'string' || command.commandId.trim() === '') {
      return fail('INVALID_COMMAND', 'commandId required');
    }
    if (!Number.isInteger(command.stopGeneration)) {
      return fail('INVALID_COMMAND', 'stopGeneration required');
    }
    const player = playerView(playerId);
    if (!player) return fail('UNKNOWN_PLAYER', `unknown player ${playerId}`);
    if (!player.connected) return fail('NOT_CONNECTED', 'player is not connected');
    if (command.stopGeneration !== state.stopGeneration) {
      return fail('STALE_GENERATION', 'command belongs to an older stop generation');
    }
    if (state.stopped && command.type !== 'allStop' && command.type !== 'cancel') {
      return fail('STOPPED', 'the session is latched STOPPED');
    }
    return null;
  }

  function isCompleted() {
    return state.roundState === 'R1_COMPLETE' || state.roundCompleted;
  }

  function requireActiveRound(command) {
    if (isCompleted()) return fail('ROUND_COMPLETE', 'R1 is complete; further play is not part of this slice');
    return null;
  }

  function doMove(player, toNodeId) {
    if (typeof toNodeId !== 'string' || !toNodeId.trim()) {
      return fail('INVALID_COMMAND', 'toNodeId required');
    }
    const target = nodes.get(toNodeId.trim());
    if (!target) return fail('UNKNOWN_NODE', `node ${toNodeId} does not exist`);
    if (target.forbidden) return fail('FORBIDDEN_NODE', `${target.id} is ${target.tags.join('/')}`);
    const from = nodes.get(player.nodeId);
    if (!from.connections.includes(target.id)) {
      return fail('NOT_ADJACENT', `${target.id} is not connected to ${player.nodeId}`);
    }
    // Departure cancels the mover's own channel and any channel they witnessed.
    cancelChannelFor(player.id, 'bearer-moved');
    player.nodeId = target.id;
    player.nodeSince = clock;
    cancelUnwitnessedChannels('witness-moved');
    noteNoise(target.id, { realOrFake: 'real', sourcePlayerId: player.id, at: clock });
    emit('player-moved', { playerId: player.id, nodeId: target.id });
    return ok({ nodeId: target.id });
  }

  function doPickup(player, offeringId) {
    if (typeof offeringId !== 'string' || !offeringId.trim()) {
      return fail('INVALID_COMMAND', 'offeringId required');
    }
    const offering = state.offerings.get(offeringId.trim());
    if (!offering) return fail('UNKNOWN_OFFERING', `offering ${offeringId} does not exist`);
    if (player.carryingOfferingId) {
      return fail('PLAYER_CARRYING', `already carrying ${player.carryingOfferingId}`);
    }
    if (offering.state !== 'STAGED') {
      return fail('OFFERING_NOT_STAGED', `offering is ${offering.state}`);
    }
    if (offering.nodeId !== player.nodeId) {
      return fail('WRONG_NODE', `offering is at ${offering.nodeId}, player at ${player.nodeId}`);
    }
    offering.state = 'CARRIED';
    offering.carriedBy = player.id;
    offering.nodeId = null;
    player.carryingOfferingId = offering.id;
    emit('offering-picked-up', { offeringId: offering.id, playerId: player.id });
    return ok({ offeringId: offering.id });
  }

  function doDeliver(player, offeringId, channelId) {
    if (typeof offeringId !== 'string' || !offeringId.trim()) {
      return fail('INVALID_COMMAND', 'offeringId required');
    }
    const offering = state.offerings.get(offeringId.trim());
    if (!offering) return fail('UNKNOWN_OFFERING', `offering ${offeringId} does not exist`);
    if (!player.carryingOfferingId || player.carryingOfferingId !== offering.id) {
      return fail('OFFERING_NOT_CARRIED', 'you are not carrying that offering');
    }
    if (offering.state !== 'CARRIED' || offering.carriedBy !== player.id) {
      return fail('OFFERING_NOT_CARRIED', 'offering ownership mismatch');
    }
    if (player.nodeId !== round.doorNodeId && round.doorNodeId) {
      return fail('WRONG_NODE', `deliveries happen at ${round.doorNodeId}`);
    }
    if (state.channels.has(player.id)) {
      return fail('ALREADY_CHANNELLING', 'already delivering');
    }
    const witnesses = witnessCandidates(player.id, player.nodeId);
    if (round.requireWitness && witnesses.length === 0) {
      return fail('NO_WITNESS', 'a second connected player must be at the door for the whole hold');
    }
    const channel = {
      id: channelId,
      playerId: player.id,
      offeringId: offering.id,
      nodeId: player.nodeId,
      startedAt: clock,
      completeAt: clock + round.channelMs,
      witnessIds: witnesses.slice(),
      validWitnessIds: witnesses.slice(),
      leaseExpiresAt: clock + HOLD_LEASE_MS,
      holdAcknowledgedAt: clock,
      stopGeneration: state.stopGeneration,
    };
    state.channels.set(player.id, channel);
    noteNoise(player.nodeId, { realOrFake: 'real', sourcePlayerId: player.id, at: clock });
    emit('channel-started', {
      playerId: player.id,
      offeringId: offering.id,
      completeAt: channel.completeAt,
      witnessIds: witnesses.slice(),
      leaseExpiresAt: channel.leaseExpiresAt,
    });
    return ok({ channelId, completeAt: channel.completeAt, leaseExpiresAt: channel.leaseExpiresAt });
  }

  function doAllStop(player) {
    if (state.stopped) {
      return ok({ alreadyStopped: true, stopGeneration: state.stopGeneration });
    }
    state.stopped = true;
    state.roundState = 'STOPPED';
    state.stopGeneration += 1;
    state.stoppedAt = clock;
    state.stoppedBy = player.id;
    for (const playerId of Array.from(state.channels.keys())) {
      cancelChannelFor(playerId, 'all-stop');
    }
    if (brain) brain.stop();
    state.creature.state = 'Stopped';
    state.creature.lastKnown = null;
    state.creature.frozen = true;
    emit('all-stop', { playerId: player.id, stopGeneration: state.stopGeneration });
    return ok({ stopGeneration: state.stopGeneration });
  }

  function doCancel(playerId, channelId) {
    const channel = state.channels.get(playerId);
    if (!channel) return ok({ cancelled: false, alreadyStopped: state.stopped });
    if (channel.id !== channelId) return fail('STALE_CHANNEL', 'cancel belongs to another hold');
    if (channel.stopGeneration !== state.stopGeneration) {
      return ok({ cancelled: false, reason: 'stale-generation' });
    }
    cancelChannelFor(playerId, 'cancel');
    return ok({ cancelled: true });
  }

  function doHoldAck(playerId, channelId, finish) {
    const channel = state.channels.get(playerId);
    if (!channel) return ok({ acked: false, reason: 'no-channel' });
    if (channel.id !== channelId) return fail('STALE_CHANNEL', 'confirmation belongs to another hold');
    if (channel.stopGeneration !== state.stopGeneration) {
      return ok({ acked: false, reason: 'stale-generation' });
    }
    if (state.stopped) {
      cancelChannelFor(playerId, 'all-stop');
      return ok({ acked: false, reason: 'stopped' });
    }
    const now = clock;
    if (finish) {
      if (now < channel.completeAt) return fail('HOLD_TOO_SHORT', 'three seconds of continuous hold required');
      completeDelivery(channel);
      return ok({ completed: true });
    }
    channel.holdAcknowledgedAt = now;
    channel.leaseExpiresAt = Math.min(now + HOLD_LEASE_MS, channel.completeAt + HOLD_LEASE_MS);
    return ok({ acked: true, leaseExpiresAt: channel.leaseExpiresAt });
  }

  function completeDelivery(channel) {
    const player = state.players.get(channel.playerId);
    const offering = state.offerings.get(channel.offeringId);
    state.channels.delete(channel.playerId);
    if (!player || !offering) return;

    const witness = channel.validWitnessIds.find((id) => {
      const w = state.players.get(id);
      return w && w.connected && w.nodeId === channel.nodeId;
    });
    if (state.stopped || isCompleted()) {
      emit('channel-cancelled', { playerId: player.id, offeringId: offering.id, reason: 'round-not-active' });
      return;
    }
    if (!player.connected || player.nodeId !== channel.nodeId || player.carryingOfferingId !== offering.id) {
      emit('channel-cancelled', { playerId: player.id, offeringId: offering.id, reason: 'delivery-interrupted' });
      return;
    }
    if (offering.state !== 'CARRIED' || offering.carriedBy !== player.id) {
      emit('channel-cancelled', { playerId: player.id, offeringId: offering.id, reason: 'ownership-lost' });
      return;
    }
    if (round.requireWitness && !witness) {
      emit('channel-cancelled', { playerId: player.id, offeringId: offering.id, reason: 'witness-lost' });
      return;
    }

    offering.state = 'DELIVERED';
    offering.carriedBy = null;
    offering.nodeId = null;
    offering.deliveredAt = clock;
    player.carryingOfferingId = null;
    state.deliveries += 1;
    noteNoise(channel.nodeId, { realOrFake: 'real', sourcePlayerId: player.id, at: clock });
    emit('delivery-completed', {
      offeringId: offering.id,
      playerId: player.id,
      witnessId: witness || null,
      deliveries: state.deliveries,
      target: round.deliveriesTarget,
    });
    if (state.deliveries >= round.deliveriesTarget && !isCompleted()) {
      state.roundCompleted = true;
      state.roundState = 'R1_COMPLETE';
      state.creature.frozen = true;
      state.creature.state = 'Stopped';
      state.creature.lastKnown = null;
      for (const playerId of Array.from(state.channels.keys())) {
        cancelChannelFor(playerId, 'round-complete');
      }
      emit('round-complete', {
        roundId: round.id,
        deliveries: state.deliveries,
        note: 'R1 LEARN complete. This slice does not implement a full-haunt win.',
      });
    }
  }

  function tick(nowMs) {
    if (!Number.isFinite(nowMs)) return false;
    if (nowMs < clock) return false;
    clock = nowMs;
    if (!state.stopped && state.roundState === round.id) {
      for (const channel of Array.from(state.channels.values())) {
        if (clock >= channel.leaseExpiresAt) {
          cancelChannelFor(channel.playerId, 'lease-expired');
          continue;
        }
        // Completion requires a fresh, matching finishDelivery command while
        // the lease is active. A tick alone never consumes an offering.
      }
      stepCreature(clock);
    }
    return true;
  }

  function dispatch(playerId, command, atMs) {
    if (Number.isFinite(atMs) && atMs >= clock) clock = atMs;
    // Enforce expiry at the command boundary too: late traffic between ticks
    // must never renew an expired hold or confirm an unattended delivery.
    for (const channel of Array.from(state.channels.values())) {
      if (clock >= channel.leaseExpiresAt) cancelChannelFor(channel.playerId, 'lease-expired');
    }
    if (!command || typeof command !== 'object') return fail('INVALID_COMMAND', 'command object required');

    const guard = checkEnvelope(playerId, command);
    if (guard) return guard;

    const key = `${playerId}:${command.commandId}`;
    if (seen.has(key)) {
      return Object.assign({}, seen.get(key), { replayed: true });
    }

    let result;
    const type = command.type;
    if (type === 'move') {
      const active = requireActiveRound(command);
      result = active || doMove(state.players.get(playerId), command.toNodeId);
    } else if (type === 'pickup') {
      const active = requireActiveRound(command);
      result = active || doPickup(state.players.get(playerId), command.offeringId);
    } else if (type === 'deliver') {
      const active = requireActiveRound(command);
      result = active || doDeliver(state.players.get(playerId), command.offeringId, command.commandId);
    } else if (type === 'cancel') {
      result = doCancel(playerId, command.channelId);
    } else if (type === 'allStop') {
      result = doAllStop(state.players.get(playerId));
    } else if (type === 'holdAck') {
      result = doHoldAck(playerId, command.channelId, false);
    } else if (type === 'finishDelivery') {
      result = doHoldAck(playerId, command.channelId, true);
    } else {
      result = fail('UNKNOWN_COMMAND', `unknown command type ${String(type)}`);
    }

    seen.set(key, result);
    if (seen.size > MAX_SEEN) {
      const oldest = seen.keys().next().value;
      seen.delete(oldest);
    }
    return result;
  }

  // ---------------------------------------------------------------- snapshot

  function buildSnapshot(playerId) {
    const me = state.players.get(playerId) || null;
    const channel = state.channels.get(playerId) || null;
    const confidence = lastKnownConfidence(clock);
    const players = Array.from(state.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      nodeId: p.nodeId,
      connected: p.connected,
      carryingOfferingId: p.carryingOfferingId,
    }));
    const offerings = Array.from(state.offerings.values()).map((o) => ({
      id: o.id,
      label: o.label,
      nodeId: o.nodeId,
      state: o.state,
      carriedBy: o.carriedBy,
    }));
    const nodeList = Array.from(nodes.values()).map((n) => ({
      id: n.id,
      label: n.label,
      tags: n.tags.slice(),
      forbidden: n.forbidden,
      connections: n.connections.slice(),
    }));
    const channelProgress = channel
      ? Math.max(0, Math.min(1, (clock - channel.startedAt) / Math.max(1, round.channelMs)))
      : 0;
    return {
      type: 'snapshot',
      at: clock,
      devLabel: options.devLabel || 'SIMULATED DEVELOPMENT INPUT',
      round: {
        id: round.id,
        state: state.roundState,
        deliveries: state.deliveries,
        target: round.deliveriesTarget,
        channelMs: round.channelMs,
        requireWitness: round.requireWitness,
        complete: isCompleted(),
      },
      stop: {
        stopped: state.stopped,
        generation: state.stopGeneration,
        stoppedAt: state.stoppedAt,
        stoppedBy: state.stoppedBy,
      },
      you: me ? {
        id: me.id,
        name: me.name,
        nodeId: me.nodeId,
        connected: me.connected,
        carryingOfferingId: me.carryingOfferingId,
        channel: channel ? {
          id: channel.id,
          offeringId: channel.offeringId,
          startedAt: channel.startedAt,
          completeAt: channel.completeAt,
          leaseExpiresAt: channel.leaseExpiresAt,
          progress: channelProgress,
          witnessIds: channel.witnessIds.slice(),
        } : null,
      } : null,
      players,
      offerings,
      nodes: nodeList,
      creature: {
        nodeId: state.creature.nodeId,
        state: state.creature.state,
        lastKnown: state.creature.lastKnown ? {
          nodeId: state.creature.lastKnown.nodeId,
          confidence: confidence,
          realOrFake: state.creature.lastKnown.realOrFake,
        } : null,
        frozen: state.creature.frozen,
      },
      creatureRules: {
        note: 'DRAFT timings from the sim monster graph; not user-locked.',
        investigateMs: cfg.investigateMs,
        loseMs: cfg.loseMs,
        searchMaxNodes: cfg.searchMaxNodes,
        searchMaxMs: cfg.searchMaxMs,
        stepMs: cfg.stepMs,
        noiseTtlMs: cfg.noiseTtlMs,
      },
      recentEvents: events.slice(-20),
    };
  }

  // initial players/offerings are added through the same validated paths
  for (const player of options.players || []) {
    const added = addPlayer(player);
    if (!added.ok) throw new TypeError(added.error.message);
  }

  if (brain) syncBrain();

  function forceAllStop(byId, nowMs) {
    if (Number.isFinite(nowMs)) tick(nowMs);
    return doAllStop({ id: String(byId || 'server') });
  }

  function forceCancelChannel(playerId, reason) {
    return cancelChannelFor(playerId, reason || 'force-cancelled');
  }

  return {
    addPlayer,
    setConnected,
    dispatch,
    forceAllStop,
    forceCancelChannel,
    advanceTo: tick,
    getSnapshot: buildSnapshot,
    getEvents: (sinceSeq) => events.filter((e) => e.seq > (intOr(sinceSeq, -1) + 1)),
    noteNoise,
    getBrain: () => brain,
    getNow: () => clock,
    getRound: () => round,
    getGraph: () => nodes,
    _state: state,
  };
}

module.exports = {
  createEngine,
  buildGraph,
  bfsNextHop,
  CREATURE_DEFAULTS,
  MAX_SEEN,
  FORBIDDEN_TAGS,
  CREATURE_STATES,
};
