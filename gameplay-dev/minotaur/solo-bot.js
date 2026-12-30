'use strict';

// A scripted solo player that sees only what a phone sees (the seat's own snapshot). Used by the solo tests.
function route(nodes, from, to) {
  const by = new Map(nodes.map((x) => [x.id, x]));
  const prev = new Map([[from, null]]);
  const queue = [from];
  while (queue.length) {
    const at = queue.shift();
    for (const next of by.get(at).connections) {
      if (by.get(next).forbidden || prev.has(next)) continue;
      prev.set(next, at);
      queue.push(next);
    }
  }
  if (!prev.has(to)) return { length: 99, step: null };
  const path = [];
  for (let at = to; at !== from; at = prev.get(at)) path.unshift(at);
  return { length: path.length, step: path[0] || null };
}

function createBot({ fight = true } = {}) {
  const found = new Set();
  const dodged = new Set();
  let nextAt = 0;
  let strikeAt = 0;
  let idleAt = 0;
  let fleeAt = 0;
  return function decide(snap, now) {
    const h = snap.haunt;
    const you = snap.you;
    const me = you.nodeId;
    if (!h || ['LOBBY', 'COMPLETE', 'FAILED', 'STOPPED'].includes(h.phase)) return null;
    const attack = h.attacks.find((a) => a.targetId === you.id && !dodged.has(a.id));
    if (fight && attack && attack.hitInMs <= 900) { dodged.add(attack.id); return { type: 'sidestep' }; }
    // never stand in the same room as him
    const danger = h.phase !== 'PREP' && !h.breather && !h.fell.active && snap.creature.nodeId === me;
    if (danger && now >= fleeAt) {
      const exits = snap.nodes.find((x) => x.id === me).connections.filter((id) => !snap.nodes.find((x) => x.id === id).forbidden);
      fleeAt = now + 400;
      nextAt = now + 700;
      return { type: 'move', toNodeId: exits.sort((a, b) => route(snap.nodes, b, 'tribute-door').length - route(snap.nodes, a, 'tribute-door').length)[0] };
    }
    if (you.channel) return null;
    if (now < nextAt) return null;
    const act = (action, wait = 350) => { nextAt = now + wait; return action; };
    const dist = (node) => route(snap.nodes, me, node).length;
    const go = (node) => (node === me ? null : act({ type: 'move', toNodeId: route(snap.nodes, me, node).step }, 450));
    const staged = snap.offerings.filter((o) => o.state === 'STAGED' && o.nodeId);
    const nearest = (list) => list.slice().sort((a, b) => dist(a.nodeId) - dist(b.nodeId) || (a.id < b.id ? -1 : 1))[0];
    if (h.phase === 'PREP') {
      if (you.carryingOfferingId) {
        found.add(you.carryingOfferingId);
        return h.prep.found >= h.prep.need ? act({ type: 'start' }) : act({ type: 'drop' });
      }
      if (h.prep.found >= h.prep.need) return act({ type: 'start' });
      const next = nearest(staged.filter((o) => !found.has(o.id)));
      return go(next.nodeId) || act({ type: 'pickup', offeringId: next.id });
    }
    if (!fight) return go('tribute-door');
    if (h.strikeTargets.length && now - strikeAt > 1100) { strikeAt = now; return act({ type: 'strike', targetId: h.strikeTargets[0] }, 200); }
    const boss = snap.creature.nodeId;
    const hunting = snap.creature.state === 'Chase' || snap.creature.state === 'Attack';
    if ((h.phase === 'R2' || h.phase === 'R3') && hunting && dist(boss) <= 1 && now - strikeAt > 1100) { strikeAt = now; return act({ type: 'hitMinotaur', amount: 50 }, 200); }
    const prey = h.creatures.filter((c) => c.alive);
    if (h.phase === 'R2' && prey.length) return go(nearest(prey).nodeId);
    const fell = h.fell.active && !h.fell.used;
    if (!h.thread.laid && h.thread.carriedBy === null && h.thread.nodeId) return go(h.thread.nodeId) || act({ type: 'pickThread' });
    if (h.breather) return you.carryingOfferingId ? go('tribute-door') : null;
    // on the last night he must be down before anything can be laid: wait at the door and make noise until he comes
    if (h.phase === 'R3' && !fell && (you.carryingOfferingId || h.tributesRemaining === 0)) {
      const post = you.carryingOfferingId ? 'tribute-door' : h.thread.exitNodeId;
      if (me !== post) return go(post);
      if (now - idleAt > 9000) { idleAt = now; return go(route(snap.nodes, me, boss).step || 'hall-fork'); }
      return null;
    }
    if (you.carryingOfferingId) return go('tribute-door') || act({ type: 'deliver', offeringId: you.carryingOfferingId }, 600);
    if (h.tributesRemaining > 0) {
      const next = nearest(staged);
      return next ? go(next.nodeId) || act({ type: 'pickup', offeringId: next.id }) : null;
    }
    if (h.phase === 'R3' && h.thread.carriedBy === you.id) return go(h.thread.exitNodeId) || act({ type: 'layThread' });
    return null;
  };
}

module.exports = { createBot };
