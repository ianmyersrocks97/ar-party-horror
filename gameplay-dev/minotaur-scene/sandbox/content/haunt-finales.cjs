'use strict';

const DATA = require('./haunt-finales.json');
const Wave2 = require('./haunt-finales-wave2.cjs');
const scenarios = [...DATA.scenarios, ...Wave2.scenarios];
const byId = new Map(DATA.scenarios.map(s => [s.id, s]));
const owns = id => byId.has(id) || Wave2.owns(id);
const current = rt => byId.get(rt.state.scenarioId);
const living = rt => Object.values(rt.state.players).filter(p => p.health > 0);
const held = (rt, role) => Object.values(rt.state.objective.holds || {}).filter(h => h.role === role);
const event = (rt, type, actor, data) => rt.event(type, actor, data);

function failObjective(rt, reason) {
  if (rt.state.lifecycle !== 'RUNNING') return;
  rt.state.lifecycle = 'FAILED';
  rt.state.objective.holds = {};
  rt.state.objective.failure = reason;
  rt.clearTemporaryEffects();
  event(rt, 'failed', null, { reason });
}

function start(rt) {
  if (Wave2.owns(rt.state.scenarioId)) return Wave2.start(rt);
  const s = current(rt);
  if (!s) return;
  const o = rt.state.objective;
  o.roles = { ...s.roles };
  if (s.id === 'H8-01.golem-wipe') {
    Object.assign(o, { falls: 0, recoveries: 0, downed: false, wipePinned: false, lastSuppressionUntil: 0 });
  } else if (s.id === 'H1-02.lay-them-to-rest') {
    Object.assign(o, { barricadeHealth: s.barricadeMaxHealth, downed: false, wipePinned: false, lastSuppressionUntil: 0, attempt: 0 });
  } else if (s.id === 'H4-03.drowned-seal') {
    const solo = Object.values(rt.state.players).filter(p => p.connected).length === 1;
    const deadlineAt = rt.now() + (solo ? s.soloTimerMs : s.multiplayerTimerMs);
    Object.assign(o, { solo, deadlineAt, remainingMs: deadlineAt - rt.now(), saltComplete: false, pourComplete: false, carrierId: null, waterLevel: 0, attempt: 0, attemptActors: { salt: null, pour: null } });
  } else if (s.id === 'H2-02.shoggoth-banish') {
    const sorted = Object.keys(rt.state.players).sort();
    Object.assign(o, { stage: 'r3', chosenId: sorted[1] || sorted[0], chosenCured: false, trueNameSpoken: false, callerId: null, validSince: null, validHolds: null, attempt: 0, tier: 0 });
  } else if (s.id === 'H5-01.demon-banish') {
    Object.assign(o, { signedBy: [], loopholeBroken: false, trueNameSpoken: false, banishElapsed: 0, lastTickAt: null, reaperMark: null, wasBanishing: false });
  } else if (s.id === 'H6-03.werewolf-restraint') {
    Object.assign(o, { silverStunUntil: 0, calmed: false, silverHitsWhileStunned: 0, holdSince: null, holdKey: null });
  } else if (s.id === 'H7-03.guardian-wakes') {
    Object.assign(o, { websCut: [], trueNameSpoken: false, downed: false, wipePinned: false, lastSuppressionUntil: 0, lastStunActor: null });
  } else if (s.id === 'H9-02.fairy-vote') {
    Object.assign(o, { changelingRevealed: false, trueNameSpoken: false, removedVoters: [] });
  } else if (s.id === 'H9-03.troll-toll') {
    const solo = Object.values(rt.state.players).filter(p => p.connected).length === 1;
    Object.assign(o, { solo, riddlesAnswered: 0, riddleAnswerers: [], circuitPowered: false, petrified: [] });
  }
  event(rt, 'haunt-objective-started', null, { scenarioId: s.id, simulated: true });
}

function validateBegin(rt, actorId, role) {
  if (Wave2.owns(rt.state.scenarioId)) return Wave2.validateBegin(rt, actorId, role);
  const s = current(rt);
  if (!s || rt.state.lifecycle !== 'RUNNING') return;
  const o = rt.state.objective;
  if (s.id === 'H8-01.golem-wipe' && role === 'golem-wipe' && !o.downed) {
    throw Error('The Golem must be knocked down before wiping its forehead');
  }
  if (s.id === 'H1-02.lay-them-to-rest' && role === 'brute-wipe') {
    if (!o.downed || o.barricadeHealth <= 0) throw Error('The brute must be knocked down while the barricade stands');
  }
  if (s.id === 'H7-03.guardian-wakes' && role === 'guardian-wipe') {
    if ((o.websCut || []).length !== 3 || !o.trueNameSpoken || !o.downed) {
      throw Error('Cut all three webs, speak the true name, and knock down the guardian first');
    }
    if (living(rt).length > 1 && actorId === o.lastStunActor) {
      throw Error('A different player must wipe the guardian forehead');
    }
  }
  if (s.id === 'H9-02.fairy-vote' && (o.removedVoters || []).includes(actorId)) {
    throw Error('Removed voters cannot participate');
  }
  if (s.id === 'H9-03.troll-toll' && (o.petrified || []).includes(actorId)) {
    throw Error('Petrified players must be blessed before acting');
  }
}

function checkDownedWindow(rt, o, now, wipeRole, maxRecoveries, recoverEvent) {
  const sup = rt.state.effects.suppressionUntil || 0;
  if (sup > now && sup > (o.lastSuppressionUntil || 0)) {
    if (o.falls !== undefined) o.falls++;
    o.downed = true;
    o.lastSuppressionUntil = sup;
    event(rt, recoverEvent === 'golem-recovered' ? 'golem-fell' : 'guardian-fell', null, { suppressionUntil: sup, simulated: true });
  }
  const activeWipe = held(rt, wipeRole).some(h => rt.state.players[h.actor]?.connected && rt.state.players[h.actor].health > 0);
  if (o.downed && activeWipe) o.wipePinned = true;
  if (o.downed && now >= sup && !activeWipe) {
    o.downed = false;
    o.wipePinned = false;
    if (maxRecoveries) {
      o.recoveries = (o.recoveries || 0) + 1;
      event(rt, recoverEvent, null, { recoveries: o.recoveries, maxRecoveries, simulated: true });
      if (o.recoveries >= maxRecoveries) failObjective(rt, 'GOLEM_RECOVERED_X3');
    }
  }
}

function onHoldCancelled(rt, actorId, hold) {
  if (Wave2.owns(rt.state.scenarioId)) return Wave2.onHoldCancelled(rt, actorId, hold);
  const s = current(rt);
  if (!s || !hold || rt.state.lifecycle !== 'RUNNING') return;
  const o = rt.state.objective;
  if (s.id === 'H8-01.golem-wipe' && hold.role === 'golem-wipe' && o.wipePinned && rt.now() >= (rt.state.effects.suppressionUntil || 0)) {
    o.downed = false;
    o.wipePinned = false;
    o.recoveries = (o.recoveries || 0) + 1;
    event(rt, 'golem-recovered', actorId, { recoveries: o.recoveries, maxRecoveries: s.maxRecoveries, simulated: true });
    if (o.recoveries >= s.maxRecoveries) failObjective(rt, 'GOLEM_RECOVERED_X3');
  }
  if (s.id === 'H4-03.drowned-seal' && !o.solo) {
    if ((hold.role === 'drowned-salt' && !o.saltComplete) || (hold.role === 'drowned-pour' && !o.pourComplete)) {
      o.waterLevel++;
      o.saltComplete = false;
      o.pourComplete = false;
      o.attempt++;
      o.attemptActors = { salt: null, pour: null };
      event(rt, 'drowned-attempt-reset', actorId, { reason: 'hold-cancelled', waterLevel: o.waterLevel, attempt: o.attempt, simulated: true });
    }
  }
}

function tick(rt, now) {
  if (Wave2.owns(rt.state.scenarioId)) return Wave2.tick(rt, now);
  const s = current(rt);
  if (!s || rt.state.lifecycle !== 'RUNNING') return;
  const o = rt.state.objective;
  if (s.id === 'H8-01.golem-wipe') {
    checkDownedWindow(rt, o, now, 'golem-wipe', s.maxRecoveries, 'golem-recovered');
    return;
  }
  if (s.id === 'H1-02.lay-them-to-rest') {
    checkDownedWindow(rt, o, now, 'brute-wipe', 0, 'brute-recovered');
    if (o.barricadeHealth <= 0) {
      for (const h of held(rt, 'brute-wipe')) {
        rt.cancel(h.actor);
        o.attempt++;
        event(rt, 'brute-attempt-reset', h.actor, { reason: 'barricade-broken', attempt: o.attempt, simulated: true });
      }
    }
    return;
  }
  if (s.id === 'H4-03.drowned-seal') {
    o.remainingMs = Math.max(0, o.deadlineAt - now);
    if (now >= o.deadlineAt) { failObjective(rt, 'Drowned flood timer expired'); return; }
    if (o.carrierId) {
      const carrier = rt.state.players[o.carrierId];
      if (!carrier || !carrier.connected || carrier.health <= 0) {
        o.carrierId = null;
        o.waterLevel++;
        if (!o.solo) {
          o.saltComplete = false;
          o.pourComplete = false;
          o.attempt++;
          o.attemptActors = { salt: null, pour: null };
          event(rt, 'drowned-attempt-reset', null, { reason: 'carrier-dropped', waterLevel: o.waterLevel, attempt: o.attempt, simulated: true });
        } else {
          event(rt, 'drowned-item-dropped', null, { waterLevel: o.waterLevel, simulated: true });
        }
      }
    }
    return;
  }
  if (s.id === 'H2-02.shoggoth-banish') {
    if (!o.chosenCured && o.chosenId && rt.state.players[o.chosenId]?.health <= 0) {
      failObjective(rt, 'CHOSEN_KILLED');
      return;
    }
    const caller = held(rt, 'shoggoth-mirror')[0];
    const circles = held(rt, 'shoggoth-circle');
    const players = living(rt);
    const valid = caller && players.length >= 2 && circles.length === players.length - 1
      && new Set([caller.actor, ...circles.map(h => h.actor)]).size === players.length
      && players.every(p => p.connected) && circles.every(h => h.actor !== caller.actor)
      && o.chosenCured && o.trueNameSpoken && o.callerId === caller.actor;
    const holdKey = valid ? JSON.stringify([caller, ...circles].map(h => [h.actor, h.holdId, h.seq]).sort((a, b) => a[0].localeCompare(b[0]))) : null;
    if (!valid || (o.validSince != null && o.validHolds !== holdKey)) {
      if (o.validSince != null) {
        o.stage = 'r2-intensified';
        o.attempt++;
        o.tier++;
        o.trueNameSpoken = false;
        o.callerId = null;
        event(rt, 'shoggoth-circle-broken', null, { stage: o.stage, attempt: o.attempt, tier: o.tier, simulated: true });
      }
      o.validSince = null;
      o.validHolds = null;
      return;
    }
    if (o.validSince == null) { o.validSince = now; o.validHolds = holdKey; }
    if (now - o.validSince >= s.durationMs) {
      event(rt, 'shoggoth-banished', caller.actor, { durationMs: s.durationMs, simulated: true });
      rt.finish();
    }
    return;
  }
  if (s.id === 'H5-01.demon-banish') {
    const caller = held(rt, 'demon-banish')[0];
    const circles = held(rt, 'demon-circle');
    const players = living(rt);
    const valid = caller && players.length >= 2 && o.trueNameSpoken && (o.signedBy || []).length === 0
      && circles.length === players.length - 1
      && new Set([caller.actor, ...circles.map(h => h.actor)]).size === players.length
      && players.every(p => p.connected) && circles.every(h => h.actor !== caller.actor);
    if (valid) {
      const delta = o.lastTickAt != null ? Math.max(0, now - o.lastTickAt) : 0;
      o.banishElapsed = (o.banishElapsed || 0) + delta;
      o.lastTickAt = now;
      o.wasBanishing = true;
      const needed = rt.individualHoldDuration(caller.actor, s.banishDurationMs);
      if (o.banishElapsed >= needed) {
        event(rt, 'demon-lord-banished', caller.actor, { elapsedMs: o.banishElapsed, simulated: true });
        rt.finish();
      }
    } else {
      o.lastTickAt = null;
      if (o.wasBanishing) {
        o.wasBanishing = false;
        const candidates = players.filter(p => p.connected).sort((a, b) => a.health - b.health || a.id.localeCompare(b.id));
        if (candidates.length) {
          o.reaperMark = candidates[0].id;
          event(rt, 'demon-reaper-mark', null, { targetId: o.reaperMark, simulated: true });
        }
      }
    }
    return;
  }
  if (s.id === 'H6-03.werewolf-restraint') {
    const holdA = held(rt, 'wolf-hold-a')[0];
    const holdB = held(rt, 'wolf-hold-b')[0];
    const stunned = now < (o.silverStunUntil || 0) || now < (rt.state.effects.suppressionUntil || 0);
    const bothHeld = holdA && holdB && holdA.actor !== holdB.actor
      && rt.state.players[holdA.actor]?.connected && rt.state.players[holdB.actor]?.connected
      && rt.state.players[holdA.actor].health > 0 && rt.state.players[holdB.actor].health > 0;
    const valid = o.calmed && bothHeld && (stunned || o.holdSince != null);
    const holdKey = valid ? `${holdA.actor}:${holdA.holdId}:${holdA.seq}|${holdB.actor}:${holdB.holdId}:${holdB.seq}` : null;
    if (!valid || (o.holdSince != null && o.holdKey !== holdKey)) {
      if (o.holdSince != null) {
        o.holdSince = null;
        o.holdKey = null;
        o.calmed = false;
        event(rt, 'werewolf-hold-broken', null, { simulated: true });
      }
      return;
    }
    if (o.holdSince == null) { o.holdSince = now; o.holdKey = holdKey; }
    if (now - o.holdSince >= s.grappleDurationMs + s.holdDurationMs) {
      event(rt, 'werewolf-restrained', null, { holders: [holdA.actor, holdB.actor], simulated: true });
      rt.finish();
    }
    return;
  }
  if (s.id === 'H7-03.guardian-wakes') {
    checkDownedWindow(rt, o, now, 'guardian-wipe', 0, 'guardian-recovered');
    return;
  }
}

function confirm(rt, actorId, hold) {
  if (Wave2.owns(rt.state.scenarioId)) return Wave2.confirm(rt, actorId, hold);
  const s = current(rt);
  if (!s || rt.state.lifecycle !== 'RUNNING') return;
  const o = rt.state.objective, now = rt.now();
  tick(rt, now);
  if (rt.state.lifecycle !== 'RUNNING') return;
  const live = o.holds?.[actorId];
  if (!live || live.holdId !== hold.holdId || live.seq !== hold.seq) return;
  if (s.id === 'H8-01.golem-wipe' && hold.role === 'golem-wipe') {
    if (!o.downed) return;
    if (now - hold.startedAt < rt.individualHoldDuration(actorId, s.wipeDurationMs)) return;
    rt.cancel(actorId);
    event(rt, 'golem-word-wiped', actorId, { falls: o.falls, simulated: true });
    rt.finish();
    return;
  }
  if (s.id === 'H1-02.lay-them-to-rest') {
    if (hold.role === 'brute-barricade') {
      if (now - hold.startedAt < rt.individualHoldDuration(actorId, s.reboardDurationMs)) return;
      rt.cancel(actorId);
      o.barricadeHealth = s.barricadeMaxHealth;
      event(rt, 'barricade-reboarded', actorId, { health: o.barricadeHealth, simulated: true });
    } else if (hold.role === 'brute-wipe') {
      if (!o.downed || o.barricadeHealth <= 0) return;
      if (now - hold.startedAt < rt.individualHoldDuration(actorId, s.wipeDurationMs)) return;
      rt.cancel(actorId);
      event(rt, 'brute-laid-to-rest', actorId, { simulated: true });
      rt.finish();
    }
    return;
  }
  if (s.id === 'H4-03.drowned-seal') {
    const carrierMult = o.carrierId === actorId ? 1.5 : 1;
    if (hold.role === 'drowned-salt') {
      const needed = Math.round(rt.individualHoldDuration(actorId, s.saltDurationMs) * carrierMult);
      if (now - hold.startedAt < needed) return;
      o.saltComplete = true;
      o.attemptActors.salt = actorId;
      rt.cancel(actorId);
      event(rt, 'drowned-salt-complete', actorId, { simulated: true });
    } else if (hold.role === 'drowned-pour') {
      if (o.solo && !o.saltComplete) return;
      if (!o.solo && o.attemptActors.salt === actorId) return;
      const needed = Math.round(rt.individualHoldDuration(actorId, s.pourDurationMs) * carrierMult);
      if (now - hold.startedAt < needed) return;
      o.pourComplete = true;
      o.attemptActors.pour = actorId;
      rt.cancel(actorId);
      event(rt, 'drowned-pour-complete', actorId, { simulated: true });
    } else if (hold.role === 'drowned-place') {
      if (o.carrierId !== actorId || !o.saltComplete || !o.pourComplete) return;
      if (!o.solo && actorId === o.attemptActors.salt) return;
      const needed = Math.round(rt.individualHoldDuration(actorId, s.placeDurationMs) * 1.5);
      if (now - hold.startedAt < needed) return;
      rt.cancel(actorId);
      event(rt, 'drowned-ghost-sealed', actorId, { waterLevel: o.waterLevel, simulated: true });
      rt.finish();
    }
    return;
  }
  if (s.id === 'H5-01.demon-banish' && hold.role === 'demon-loophole') {
    if (now - hold.startedAt < rt.individualHoldDuration(actorId, s.loopholeDurationMs)) return;
    o.loopholeBroken = true;
    o.signedBy = [];
    rt.cancel(actorId);
    event(rt, 'demon-loophole-broken', actorId, { simulated: true });
    return;
  }
  if (s.id === 'H7-03.guardian-wakes') {
    if (/^web-[1-3]$/.test(hold.role)) {
      if (now - hold.startedAt < rt.individualHoldDuration(actorId, s.webCutDurationMs)) return;
      if (!o.websCut.includes(hold.role)) {
        o.websCut.push(hold.role);
        o.websCut.sort();
        event(rt, 'guardian-web-cut', actorId, { web: hold.role, count: o.websCut.length, simulated: true });
      }
      rt.cancel(actorId);
    } else if (hold.role === 'guardian-wipe') {
      if (o.websCut.length !== 3 || !o.trueNameSpoken || !o.downed) return;
      if (living(rt).length > 1 && actorId === o.lastStunActor) return;
      if (now - hold.startedAt < rt.individualHoldDuration(actorId, s.wipeDurationMs)) return;
      rt.cancel(actorId);
      event(rt, 'guardian-unmade', actorId, { simulated: true });
      rt.finish();
    }
    return;
  }
  if (s.id === 'H9-02.fairy-vote' && hold.role === 'fairy-banish') {
    if (!o.changelingRevealed || !o.trueNameSpoken || (o.removedVoters || []).includes(actorId)) return;
    const ward = held(rt, 'fairy-ward').find(h => h.actor !== actorId && !(o.removedVoters || []).includes(h.actor) && rt.state.players[h.actor]?.connected && rt.state.players[h.actor].health > 0);
    if (!ward) return;
    if (now - hold.startedAt < rt.individualHoldDuration(actorId, s.banishDurationMs)) return;
    rt.cancel(actorId);
    event(rt, 'fairy-banished', actorId, { wardHolder: ward.actor, simulated: true });
    rt.finish();
    return;
  }
  if (s.id === 'H9-03.troll-toll') {
    if (hold.role === 'troll-circuit') {
      if (now - hold.startedAt < rt.individualHoldDuration(actorId, s.circuitDurationMs)) return;
      o.circuitPowered = true;
      rt.cancel(actorId);
      event(rt, 'troll-circuit-powered', actorId, { simulated: true });
    } else if (hold.role === 'troll-bridge') {
      if (o.riddlesAnswered !== 3 || !o.circuitPowered) return;
      if (!o.solo) {
        const ward = held(rt, 'troll-ward').find(h => h.actor !== actorId && !(o.petrified || []).includes(h.actor) && rt.state.players[h.actor]?.connected && rt.state.players[h.actor].health > 0);
        if (!ward) return;
      }
      if (now - hold.startedAt < rt.individualHoldDuration(actorId, s.bridgeDurationMs)) return;
      rt.cancel(actorId);
      event(rt, 'troll-toll-paid', actorId, { simulated: true });
      rt.finish();
    }
  }
}

function recordSilverHit(rt, actorId, durationMs = 10000) {
  const s = current(rt);
  if (!s || s.id !== 'H6-03.werewolf-restraint' || rt.state.lifecycle !== 'RUNNING') return;
  const o = rt.state.objective, now = rt.now();
  const alreadyStunned = now < (rt.state.effects.suppressionUntil || 0) || now < (o.silverStunUntil || 0);
  o.silverStunUntil = Math.max(o.silverStunUntil || 0, now + durationMs);
  if (alreadyStunned) {
    o.silverHitsWhileStunned = (o.silverHitsWhileStunned || 0) + 1;
    event(rt, 'werewolf-silver-hit', actorId, { count: o.silverHitsWhileStunned, required: s.silverStakeHits, simulated: true });
    if (o.silverHitsWhileStunned >= s.silverStakeHits) {
      event(rt, 'werewolf-silver-staked', actorId, { hits: o.silverHitsWhileStunned, simulated: true });
      rt.finish();
    }
  } else {
    event(rt, 'werewolf-silver-stunned', actorId, { until: o.silverStunUntil, simulated: true });
  }
}

function afterCreatureDamage(rt, actorId, type) {
  if (Wave2.owns(rt.state.scenarioId)) return Wave2.afterCreatureDamage(rt, actorId, type);
  const s = current(rt);
  if (!s || rt.state.lifecycle !== 'RUNNING') return;
  const o = rt.state.objective;
  if (s.id === 'H7-03.guardian-wakes') o.lastStunActor = actorId;
  if (s.id === 'H6-03.werewolf-restraint' && type?.silver) recordSilverHit(rt, actorId, type.durationMs || 10000);
}

function onItemUsed(rt, actorId, type) {
  if (Wave2.owns(rt.state.scenarioId)) return Wave2.onItemUsed(rt, actorId, type);
  const s = current(rt);
  if (!s || rt.state.lifecycle !== 'RUNNING' || !type) return;
  const o = rt.state.objective, now = rt.now();
  if (s.id === 'H6-03.werewolf-restraint') {
    if (type.id === 'D72' && (now < (o.silverStunUntil || 0) || now < (rt.state.effects.suppressionUntil || 0))) {
      o.calmed = true;
      event(rt, 'werewolf-calmed', actorId, { sourceId: 'D72', simulated: true });
    } else if (type.id === 'D275') {
      o.silverStunUntil = Math.max(o.silverStunUntil || 0, now + 10000);
      event(rt, 'werewolf-bound', actorId, { sourceId: 'D275', until: o.silverStunUntil, simulated: true });
    }
  }
  if (s.id === 'H7-03.guardian-wakes' && type.id === 'D286') {
    const map = { 'hall-fork': 'web-1', 'corner-a': 'web-2', 'corner-b': 'web-3' };
    const web = map[rt.state.players[actorId]?.nodeRole];
    if (web && !o.websCut.includes(web)) {
      o.websCut.push(web);
      o.websCut.sort();
      event(rt, 'guardian-web-cut', actorId, { web, sourceId: 'D286', count: o.websCut.length, simulated: true });
    }
  }
}

function action(rt, actorId, actionName) {
  if (Wave2.owns(rt.state.scenarioId)) return Wave2.action(rt, actorId, actionName);
  const s = current(rt);
  if (!s || rt.state.lifecycle !== 'RUNNING') throw Error('Haunt action is unavailable');
  const p = rt.actionPlayer(actorId), o = rt.state.objective;
  if (s.id === 'H1-02.lay-them-to-rest' && actionName === 'h1-brute-hit') {
    o.barricadeHealth = Math.max(0, o.barricadeHealth - s.bruteHitDamage);
    event(rt, o.barricadeHealth === 0 ? 'barricade-broken' : 'barricade-damaged', actorId, { health: o.barricadeHealth, simulated: true });
    if (o.barricadeHealth === 0) {
      for (const h of held(rt, 'brute-wipe')) {
        rt.cancel(h.actor);
        o.attempt++;
        event(rt, 'brute-attempt-reset', h.actor, { reason: 'barricade-broken', attempt: o.attempt, simulated: true });
      }
    }
    return rt.snapshot();
  }
  if (s.id === 'H4-03.drowned-seal') {
    if (actionName === 'h4-pickup-drowned-item') {
      if (p.nodeRole !== 'hall') throw Error('Reach hall to pick up the drowned item');
      o.carrierId = actorId;
      event(rt, 'drowned-item-picked-up', actorId, { simulated: true });
      return rt.snapshot();
    }
    if (actionName === 'h4-water-rise') {
      o.waterLevel++;
      event(rt, 'drowned-water-rise', actorId, { waterLevel: o.waterLevel, simulated: true });
      return rt.snapshot();
    }
  }
  if (s.id === 'H2-02.shoggoth-banish') {
    if (actionName === 'h2-cure-chosen') {
      if (p.nodeRole !== 'hall') throw Error('Reach hall to cure the Chosen');
      if (actorId === o.chosenId) throw Error('Another living player must cure the Chosen');
      const chosen = rt.state.players[o.chosenId];
      if (!chosen || !chosen.connected || chosen.health <= 0 || chosen.nodeRole !== 'hall') throw Error('The Chosen must be connected and living at hall');
      o.chosenCured = true;
      event(rt, 'chosen-cured', actorId, { chosenId: o.chosenId, simulated: true });
      return rt.snapshot();
    }
    if (actionName === 'h2-speak-true-name') {
      if (p.nodeRole !== 'spine') throw Error('Reach spine to speak the true name');
      if (!o.chosenCured) throw Error('Cure the Chosen before speaking the true name');
      o.trueNameSpoken = true;
      o.callerId = actorId;
      o.stage = 'r3';
      event(rt, 'shoggoth-true-name-spoken', actorId, { simulated: true });
      return rt.snapshot();
    }
    if (actionName === 'h2-wrong-name') {
      o.tier++;
      event(rt, 'shoggoth-tier-increased', actorId, { tier: o.tier, simulated: true });
      return rt.snapshot();
    }
  }
  if (s.id === 'H5-01.demon-banish') {
    if (actionName === 'h5-sign-bargain') {
      if (!o.signedBy.includes(actorId)) o.signedBy.push(actorId);
      o.loopholeBroken = false;
      event(rt, 'demon-bargain-signed', actorId, { count: o.signedBy.length, simulated: true });
      if (o.signedBy.length > living(rt).length / 2) failObjective(rt, 'BARGAIN_MAJORITY_SIGNED');
      return rt.snapshot();
    }
    if (actionName === 'h5-speak-true-name') {
      if (p.nodeRole !== 'spine') throw Error('Reach spine to speak the true name');
      o.trueNameSpoken = true;
      event(rt, 'demon-true-name-spoken', actorId, { simulated: true });
      return rt.snapshot();
    }
  }
  if (s.id === 'H6-03.werewolf-restraint') {
    if (actionName === 'h6-silver-hit') {
      if (p.nodeRole !== 'mouth') throw Error('Reach mouth to strike the werewolf');
      recordSilverHit(rt, actorId, 10000);
      return rt.snapshot();
    }
    if (actionName === 'h6-calm-bowl') {
      if (p.nodeRole !== 'mouth') throw Error('Reach mouth to calm the werewolf');
      if (rt.now() >= (o.silverStunUntil || 0) && rt.now() >= (rt.state.effects.suppressionUntil || 0)) {
        throw Error('Stun the werewolf with silver before calming it');
      }
      o.calmed = true;
      event(rt, 'werewolf-calmed', actorId, { simulated: true });
      return rt.snapshot();
    }
  }
  if (s.id === 'H7-03.guardian-wakes' && actionName === 'h7-speak-true-name') {
    if (p.nodeRole !== 'spine') throw Error('Reach spine to speak the true name');
    if (o.websCut.length !== 3) throw Error('Cut all three anchor-webs first');
    o.trueNameSpoken = true;
    event(rt, 'guardian-true-name-spoken', actorId, { simulated: true });
    return rt.snapshot();
  }
  if (s.id === 'H9-02.fairy-vote') {
    if ((o.removedVoters || []).includes(actorId)) throw Error('Removed voters cannot act');
    if (actionName === 'h9-vote-changeling') {
      o.changelingRevealed = true;
      event(rt, 'fairy-changeling-revealed', actorId, { simulated: true });
      return rt.snapshot();
    }
    if (actionName === 'h9-vote-wrong') {
      o.removedVoters.push(actorId);
      rt.cancel(actorId);
      event(rt, 'fairy-voter-taken', actorId, { removedCount: o.removedVoters.length, simulated: true });
      const remaining = living(rt).filter(x => !o.removedVoters.includes(x.id)).length;
      if (remaining < 2) failObjective(rt, 'FAIRY_TOOK_PARTY');
      return rt.snapshot();
    }
    if (actionName === 'h9-speak-true-name') {
      if (p.nodeRole !== 'spine') throw Error('Reach spine to speak the true name');
      if (!o.changelingRevealed) throw Error('Reveal the changeling with the Circle Vote first');
      o.trueNameSpoken = true;
      event(rt, 'fairy-true-name-spoken', actorId, { simulated: true });
      return rt.snapshot();
    }
  }
  if (s.id === 'H9-03.troll-toll') {
    if (actionName === 'h9-bless-stone') {
      if (o.petrified.includes(actorId)) throw Error('Petrified players cannot bless');
      const targetId = o.petrified.find(id => rt.state.players[id]?.nodeRole === p.nodeRole);
      if (!targetId) throw Error('Stand at the same node as a petrified player to bless them');
      o.petrified = o.petrified.filter(id => id !== targetId);
      event(rt, 'troll-stone-freed', actorId, { targetId, simulated: true });
      return rt.snapshot();
    }
    if (o.petrified.includes(actorId)) throw Error('Petrified players must be blessed before acting');
    const r = /^h9-riddle-([1-3])$/.exec(actionName);
    if (r) {
      const part = Number(r[1]);
      if (part !== o.riddlesAnswered + 1) throw Error('Answer the riddle parts in order');
      const eligibleCount = living(rt).filter(x => !o.petrified.includes(x.id)).length;
      if (!o.solo && eligibleCount > o.riddleAnswerers.length && o.riddleAnswerers.includes(actorId)) {
        throw Error('Each riddle part must be answered by a different player while available');
      }
      o.riddlesAnswered = part;
      o.riddleAnswerers.push(actorId);
      event(rt, 'troll-riddle-answered', actorId, { part, simulated: true });
      return rt.snapshot();
    }
    if (actionName === 'h9-riddle-wrong') {
      o.petrified.push(actorId);
      rt.cancel(actorId);
      event(rt, 'troll-player-petrified', actorId, { simulated: true });
      return rt.snapshot();
    }
  }
  throw Error('Haunt action is unavailable');
}

module.exports = { DATA, scenarios, owns, start, validateBegin, tick, confirm, action, afterCreatureDamage, onItemUsed, onHoldCancelled };
