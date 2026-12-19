'use strict';

const DATA = require('./haunt-finales-wave2.json');
const scenarios = DATA.scenarios;
const byId = new Map(scenarios.map(s => [s.id, s]));
const owns = id => byId.has(id);
const current = rt => byId.get(rt.state.scenarioId);
const living = rt => Object.values(rt.state.players).filter(p => p.health > 0);
const held = (rt, role) => Object.values(rt.state.objective.holds || {}).filter(h => h.role === role);
const event = (rt, type, actor, data) => rt.event(type, actor, data);
const BLESSED_WATER_IDS = new Set(['D02', 'D19', 'D23']);

function failObjective(rt, reason) {
  if (rt.state.lifecycle !== 'RUNNING') return;
  rt.state.lifecycle = 'FAILED';
  rt.state.objective.holds = {};
  rt.state.objective.failure = reason;
  rt.clearTemporaryEffects();
  event(rt, 'failed', null, { reason });
}

function isMinotaurStunned(rt, o, now) {
  return now < (o.wallStunUntil || 0) || now < (rt.state.effects.suppressionUntil || 0);
}

function hasDistinctWitness(rt, actorId, nodeRole) {
  return living(rt).some(p => p.id !== actorId && p.connected && p.nodeRole === nodeRole);
}

function hasDualKrakenLights(rt, throwerId) {
  const a = held(rt, 'kraken-light-a').filter(h => {
    const p = rt.state.players[h.actor];
    return h.actor !== throwerId && p?.connected && p.health > 0 && p.nodeRole === 'mouth';
  });
  const b = held(rt, 'kraken-light-b').filter(h => {
    const p = rt.state.players[h.actor];
    return h.actor !== throwerId && p?.connected && p.health > 0 && p.nodeRole === 'mouth';
  });
  for (const ha of a) {
    if (b.some(hb => hb.actor !== ha.actor)) return true;
  }
  return false;
}

function allLivingAt(rt, nodeRole) {
  const players = living(rt);
  return players.length > 0 && players.every(p => p.connected && p.nodeRole === nodeRole);
}

function start(rt) {
  const s = current(rt);
  if (!s) return;
  const o = rt.state.objective;
  o.roles = { ...s.roles };
  if (s.id === 'H0-01.minotaur-labyrinth') {
    Object.assign(o, {
      chargeTelegraphed: false,
      chargeReadyAt: 0,
      wallStunUntil: 0,
      falls: 0,
      threadLaid: false
    });
  } else if (s.id === 'H5-03.cerberus-gate') {
    Object.assign(o, {
      tributesDelivered: 0,
      markTags: 0,
      trueNameSpoken: false
    });
  } else if (s.id === 'H7-02.kraken-head') {
    Object.assign(o, { nodeDenied: true });
  } else if (s.id === 'H8-02.pharaoh-burn') {
    const connected = Object.values(rt.state.players).filter(p => p.connected).length;
    const requiredBurners = connected >= 3 ? 3 : (connected === 2 ? 2 : 1);
    Object.assign(o, {
      soloDraftTwoFire: connected === 1,
      requiredBurners,
      mummies: 0,
      soloFiresLit: [],
      burnStartedAt: null,
      burnKey: null
    });
  } else if (s.id === 'H0-03.humming-clown') {
    Object.assign(o, {
      hits: 0,
      throwActive: false,
      throwTargetId: null,
      throwImpactAt: 0
    });
  }
  event(rt, 'haunt-objective-started', null, { scenarioId: s.id, simulated: true });
}

function validateBegin(rt, actorId, role) {
  const s = current(rt);
  if (!s || rt.state.lifecycle !== 'RUNNING') return;
  const o = rt.state.objective, now = rt.now();
  if (s.id === 'H0-01.minotaur-labyrinth' && role === 'minotaur-strike' && !isMinotaurStunned(rt, o, now)) {
    throw Error('Stun the Minotaur before striking');
  }
  if (s.id === 'H5-03.cerberus-gate') {
    if (role === 'cerberus-tribute' && !hasDistinctWitness(rt, actorId, 'tribute-door')) {
      throw Error('A distinct connected living witness must be at tribute-door');
    }
    if (role === 'cerberus-gate') {
      if ((o.tributesDelivered || 0) < s.tributesRequired) throw Error('Deliver all three tributes before passing the gate');
      if (!allLivingAt(rt, 'tribute-door')) throw Error('All living players must gather at tribute-door');
    }
    if (role === 'cerberus-mirror') {
      if (!o.trueNameSpoken) throw Error('Speak the true name at spine first');
      if (now >= (rt.state.effects.suppressionUntil || 0)) throw Error('Suppress Cerberus before banishing at the mirror');
    }
  }
  if (s.id === 'H0-03.humming-clown' && role === 'clown-strike' && now >= (rt.state.effects.suppressionUntil || 0)) {
    throw Error('Suppress the clown before striking');
  }
}

function onHoldCancelled() {}

function tick(rt, now) {
  const s = current(rt);
  if (!s || rt.state.lifecycle !== 'RUNNING') return;
  const o = rt.state.objective;
  if (s.id === 'H0-01.minotaur-labyrinth') {
    if (o.threadLaid && allLivingAt(rt, 'tribute-door')) {
      event(rt, 'minotaur-escaped', null, { simulated: true });
      rt.finish();
    }
    return;
  }
  if (s.id === 'H8-02.pharaoh-burn' && !o.soloDraftTwoFire) {
    const reqRoles = Array.from({ length: o.requiredBurners }, (_, i) => `pharaoh-fire-${i + 1}`);
    const holds = reqRoles.map(role => held(rt, role).find(h => {
      const p = rt.state.players[h.actor];
      return p?.connected && p.health > 0 && p.nodeRole === 'mouth';
    }));
    const valid = (o.mummies || 0) === 0
      && holds.every(Boolean)
      && new Set(holds.map(h => h.actor)).size === o.requiredBurners;
    const key = valid ? holds.map(h => `${h.actor}:${h.holdId}:${h.seq}`).sort().join('|') : null;
    if (!valid || (o.burnStartedAt != null && o.burnKey !== key)) {
      o.burnStartedAt = null;
      o.burnKey = null;
      return;
    }
    if (o.burnStartedAt == null) {
      o.burnStartedAt = now;
      o.burnKey = key;
    }
    if (now - o.burnStartedAt >= s.burnDurationMs) {
      event(rt, 'pharaoh-burned', null, { burners: holds.map(h => h.actor), simulated: true });
      rt.finish();
    }
    return;
  }
  if (s.id === 'H0-03.humming-clown') {
    if (o.throwActive && now >= o.throwImpactAt) {
      const targetId = o.throwTargetId;
      o.throwActive = false;
      o.throwTargetId = null;
      o.throwImpactAt = 0;
      const target = targetId && rt.state.players[targetId];
      event(rt, 'clown-throw-hit', targetId, { simulated: true });
      if (target?.connected && target.health > 0) {
        rt.damage(targetId, 'health', 20, 'clown-throw');
      }
    }
  }
}

function recordMinotaurFall(rt, actorId, source) {
  const s = byId.get('H0-01.minotaur-labyrinth');
  const o = rt.state.objective;
  o.falls = (o.falls || 0) + 1;
  event(rt, 'minotaur-fall', actorId, { falls: o.falls, required: s.fallsRequired, source, simulated: true });
  if (o.falls >= s.fallsRequired) rt.finish();
}

function confirm(rt, actorId, hold) {
  const s = current(rt);
  if (!s || rt.state.lifecycle !== 'RUNNING') return;
  const o = rt.state.objective, now = rt.now();
  tick(rt, now);
  if (rt.state.lifecycle !== 'RUNNING') return;
  const live = o.holds?.[actorId];
  if (!live || live.holdId !== hold.holdId || live.seq !== hold.seq) return;

  if (s.id === 'H0-01.minotaur-labyrinth') {
    if (hold.role === 'thread-exit') {
      if (now - hold.startedAt < rt.individualHoldDuration(actorId, s.threadDurationMs)) return;
      o.threadLaid = true;
      rt.cancel(actorId);
      event(rt, 'minotaur-thread-laid', actorId, { simulated: true });
      if (allLivingAt(rt, 'tribute-door')) {
        event(rt, 'minotaur-escaped', actorId, { simulated: true });
        rt.finish();
      }
    } else if (hold.role === 'minotaur-strike') {
      if (!isMinotaurStunned(rt, o, now)) return;
      if (now - hold.startedAt < rt.individualHoldDuration(actorId, s.strikeDurationMs)) return;
      rt.cancel(actorId);
      recordMinotaurFall(rt, actorId, 'hold-strike');
    }
    return;
  }

  if (s.id === 'H5-03.cerberus-gate') {
    if (hold.role === 'cerberus-tribute') {
      if (!hasDistinctWitness(rt, actorId, 'tribute-door')) return;
      if (now - hold.startedAt < rt.individualHoldDuration(actorId, s.tributeDurationMs)) return;
      o.tributesDelivered = (o.tributesDelivered || 0) + 1;
      rt.cancel(actorId);
      event(rt, 'cerberus-tribute-delivered', actorId, { count: o.tributesDelivered, required: s.tributesRequired, simulated: true });
    } else if (hold.role === 'cerberus-gate') {
      if ((o.tributesDelivered || 0) < s.tributesRequired || !allLivingAt(rt, 'tribute-door')) return;
      if (now - hold.startedAt < rt.individualHoldDuration(actorId, s.gateDurationMs)) return;
      rt.cancel(actorId);
      event(rt, 'cerberus-gate-passed', actorId, { simulated: true });
      rt.finish();
    } else if (hold.role === 'cerberus-mirror') {
      const sup = rt.state.effects.suppressionUntil || 0;
      if (!o.trueNameSpoken || (now >= sup && hold.startedAt >= sup)) return;
      if (now - hold.startedAt < rt.individualHoldDuration(actorId, s.banishDurationMs)) return;
      rt.cancel(actorId);
      event(rt, 'cerberus-banished', actorId, { simulated: true });
      rt.finish();
    }
    return;
  }

  if (s.id === 'H7-02.kraken-head' && hold.role === 'kraken-clear') {
    if (now - hold.startedAt < rt.individualHoldDuration(actorId, s.clearDurationMs)) return;
    o.nodeDenied = false;
    rt.cancel(actorId);
    event(rt, 'kraken-node-cleared', actorId, { simulated: true });
    return;
  }

  if (s.id === 'H8-02.pharaoh-burn' && o.soloDraftTwoFire && ['pharaoh-fire-1', 'pharaoh-fire-2'].includes(hold.role)) {
    if ((o.mummies || 0) > 0) return;
    if (now - hold.startedAt < rt.individualHoldDuration(actorId, s.burnDurationMs)) return;
    if (!o.soloFiresLit.includes(hold.role)) {
      o.soloFiresLit.push(hold.role);
      o.soloFiresLit.sort();
      event(rt, 'pharaoh-fire-lit', actorId, { role: hold.role, count: o.soloFiresLit.length, simulated: true });
    }
    rt.cancel(actorId);
    if (o.soloFiresLit.includes('pharaoh-fire-1') && o.soloFiresLit.includes('pharaoh-fire-2')) {
      event(rt, 'pharaoh-burned', actorId, { soloDraftTwoFire: true, simulated: true });
      rt.finish();
    }
    return;
  }

  if (s.id === 'H0-03.humming-clown' && hold.role === 'clown-strike') {
    if (now >= (rt.state.effects.suppressionUntil || 0)) return;
    if (now - hold.startedAt < rt.individualHoldDuration(actorId, s.strikeDurationMs)) return;
    rt.cancel(actorId);
    o.hits = (o.hits || 0) + 1;
    event(rt, 'clown-hit', actorId, { hits: o.hits, required: s.hitsRequired, simulated: true });
    if (o.hits >= s.hitsRequired) {
      event(rt, 'clown-defeated', actorId, { hits: o.hits, simulated: true });
      rt.finish();
    }
  }
}

function afterCreatureDamage(rt, actorId, type) {
  const s = current(rt);
  if (!s || rt.state.lifecycle !== 'RUNNING') return;
  const o = rt.state.objective, now = rt.now();
  if (s.id === 'H0-01.minotaur-labyrinth' && isMinotaurStunned(rt, o, now)) {
    recordMinotaurFall(rt, actorId, type?.id || 'damage');
  }
}

function onItemUsed(rt, actorId, type) {
  const s = current(rt);
  if (!s || rt.state.lifecycle !== 'RUNNING' || !type) return;
  const o = rt.state.objective, p = rt.state.players[actorId];
  if (s.id === 'H7-02.kraken-head' && BLESSED_WATER_IDS.has(type.id) && p?.nodeRole === 'mouth' && !o.nodeDenied && hasDualKrakenLights(rt, actorId)) {
    event(rt, 'kraken-banished', actorId, { sourceId: type.id, simulated: true });
    rt.finish();
  }
}

function action(rt, actorId, actionName) {
  const s = current(rt);
  if (!s || rt.state.lifecycle !== 'RUNNING') throw Error('Haunt action is unavailable');
  const p = rt.actionPlayer(actorId), o = rt.state.objective, now = rt.now();

  if (s.id === 'H0-01.minotaur-labyrinth') {
    if (actionName === 'h0-charge-telegraph') {
      o.chargeTelegraphed = true;
      o.chargeReadyAt = now + s.chargeTellMs;
      event(rt, 'minotaur-charge-telegraph', actorId, { chargeReadyAt: o.chargeReadyAt, simulated: true });
      return rt.snapshot();
    }
    if (actionName === 'h0-sidestep') {
      if (!o.chargeTelegraphed) throw Error('Wait for the charge telegraph before sidestepping');
      o.chargeTelegraphed = false;
      o.chargeReadyAt = 0;
      o.wallStunUntil = Math.max(o.wallStunUntil || 0, now + s.wallStunMs);
      event(rt, 'minotaur-wall-stunned', actorId, { until: o.wallStunUntil, simulated: true });
      return rt.snapshot();
    }
    if (actionName === 'h0-stun-strike') {
      if (p.nodeRole !== 'mouth') throw Error('Reach mouth to strike the Minotaur');
      if (!isMinotaurStunned(rt, o, now)) throw Error('Stun the Minotaur before striking');
      recordMinotaurFall(rt, actorId, 'h0-stun-strike');
      return rt.snapshot();
    }
  }

  if (s.id === 'H5-03.cerberus-gate') {
    if (actionName === 'h5-cerberus-tag') {
      o.markTags = (o.markTags || 0) + 1;
      event(rt, 'cerberus-mark-tag', actorId, { markTags: o.markTags, maxMarkTags: s.maxMarkTags, simulated: true });
      if (o.markTags >= s.maxMarkTags) failObjective(rt, 'CERBERUS_TRIBUTE_TAKEN');
      return rt.snapshot();
    }
    if (actionName === 'h5-cerberus-true-name') {
      if (p.nodeRole !== 'spine') throw Error('Reach spine to speak the true name');
      o.trueNameSpoken = true;
      event(rt, 'cerberus-true-name-spoken', actorId, { simulated: true });
      return rt.snapshot();
    }
  }

  if (s.id === 'H7-02.kraken-head') {
    if (actionName === 'h7-deny-node') {
      o.nodeDenied = true;
      event(rt, 'kraken-node-denied', actorId, { nodeRole: 'hall-fork', simulated: true });
      return rt.snapshot();
    }
    if (actionName === 'h7-throw-water') {
      if (p.nodeRole !== 'mouth') throw Error('Reach mouth to throw blessed water');
      if (o.nodeDenied) throw Error('Clear the denied hall-fork node first');
      if (!hasDualKrakenLights(rt, actorId)) throw Error('Two distinct teammates must hold kraken-light-a and kraken-light-b at mouth');
      event(rt, 'kraken-banished', actorId, { sourceId: 'h7-throw-water', simulated: true });
      rt.finish();
      return rt.snapshot();
    }
  }

  if (s.id === 'H8-02.pharaoh-burn') {
    if (actionName === 'h8-spawn-mummy') {
      o.mummies = (o.mummies || 0) + 1;
      o.burnStartedAt = null;
      o.burnKey = null;
      event(rt, 'pharaoh-mummy-spawned', actorId, { mummies: o.mummies, simulated: true });
      return rt.snapshot();
    }
    if (actionName === 'h8-clear-mummy') {
      if ((o.mummies || 0) > 0) o.mummies--;
      event(rt, 'pharaoh-mummy-cleared', actorId, { mummies: o.mummies, simulated: true });
      return rt.snapshot();
    }
  }

  if (s.id === 'H0-03.humming-clown') {
    if (actionName === 'h0-clown-throw') {
      o.throwActive = true;
      o.throwTargetId = actorId;
      o.throwImpactAt = now + s.tellWindowMs;
      event(rt, 'clown-throw-telegraph', actorId, { targetId: actorId, impactAt: o.throwImpactAt, simulated: true });
      return rt.snapshot();
    }
    if (actionName === 'h0-clown-dodge') {
      if (!o.throwActive) throw Error('No incoming Humming Throw to dodge');
      o.throwActive = false;
      o.throwTargetId = null;
      o.throwImpactAt = 0;
      event(rt, 'clown-throw-dodged', actorId, { simulated: true });
      return rt.snapshot();
    }
  }

  throw Error('Haunt action is unavailable');
}

module.exports = { DATA, scenarios, owns, start, validateBegin, tick, confirm, action, afterCreatureDamage, onItemUsed, onHoldCancelled };
