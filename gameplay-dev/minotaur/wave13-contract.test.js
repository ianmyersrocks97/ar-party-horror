'use strict';

// Exercise the same public API as unified-haunt.ts. Only the server sees checkpoints.
const { test } = require('node:test');
const assert = require('node:assert/strict');

const T = 1000;
const options = { roomId: 'minotaur-room-a', seed: 42, matchNonce: 804760351, startAt: T };
// Five players keep Sage's three-seat quorum intact after the two-seat expiry.
const seats = ['p1', 'p2', 'p3', 'p4', 'p5'];
let serial = 0;

function packet(h, type, fields) {
  return { type, commandId: 'wire-private-' + ++serial, stopGeneration: h.getStopGeneration(), ...fields };
}

function accepted(result) {
  assert.equal(result.ok, true, JSON.stringify(result));
  return result;
}

function denied(result, code) {
  assert.equal(result.ok, false);
  assert.equal(result.error.code, code);
}

function send(h, pid, at, type, fields) {
  return accepted(h.dispatch(pid, packet(h, type, fields), at));
}

function projection(h, viewers = seats) {
  const log = h.getLog();
  assert.deepEqual(h.getRecentLog(12), log.slice(-12));
  const frames = [null, ...viewers].map((pid) => h.getSnapshot(pid));
  assert.equal(frames[0].you, null);
  assert.equal(frames[0].at, h.getNow());
  assert.equal(frames[0].round.state, h.getPhase());
  assert.equal(frames[0].stopGeneration, h.getStopGeneration());
  return { frames, log };
}

for (const kind of ['guardian', 'brute', 'sage', 'flood', 'demon']) {
  const { createHaunt } = require('./' + kind + '-haunt.js');

  function prep() {
    const h = createHaunt(options);
    for (const id of seats) accepted(h.addPlayer({ id, name: 'Seat ' + id }));
    send(h, 'p1', T, 'begin');
    assert.equal(h.getPhase(), 'PREP');
    send(h, 'p1', T, 'move', { toNodeId: 'hall-fork' });
    send(h, 'p3', T, 'move', { toNodeId: 'corner-a' });
    return h;
  }

  function active() {
    const h = prep();
    if (kind === 'demon') {
      send(h, 'p1', T, 'pickupItem', { itemId: 'bagua-mirror' });
      send(h, 'p3', T, 'pickupItem', { itemId: 'banish-sigil' });
    }
    send(h, 'p1', T, 'start');
    assert.equal(h.getPhase(), 'R1');
    assert.equal(h.getSnapshot('p1').you.nodeId, 'hall-fork');
    assert.equal(h.getSnapshot('p3').you.nodeId, 'corner-a');
    return h;
  }

  if (kind !== 'demon') {
    test(kind + ' | an expiry at the first attack check judges the roster before sending fresh tells', () => {
      function expire(size) {
        const h = createHaunt(options);
        for (const id of seats.slice(0, size)) accepted(h.addPlayer({ id, name: 'Seat ' + id }));
        send(h, 'p1', T, 'begin');
        send(h, 'p1', T, 'start');
        accepted(h.setConnected('p2', false, T));
        accepted(h.expireSeats(['p2'], T + 6000));
        const tells = () => h.getLog().filter((e) => e.type === 'attack-started');
        if (size === 2) {
          assert.equal(h.getPhase(), 'FAILED');
          assert.equal(h.getLog().find((e) => e.type === 'failed').outcome, 'INSUFFICIENT_ROSTER');
          assert.deepEqual(tells(), []);
        } else {
          assert.equal(h.getPhase(), 'R1');
          // Guardian skips a contested attack check and retains its six-second
          // cadence. The other encounters retry the check after settlement.
          const first = kind === 'guardian' ? 12000 : 6000;
          if (kind === 'guardian') {
            assert.deepEqual(tells(), []);
            h.advanceTo(T + first);
          }
          assert.equal(tells().length, 3);
          assert.ok(tells().every((e) => e.t === first && e.targetId !== 'p2'));
          h.advanceTo(T + first + 1);
          assert.equal(tells().length, 3);
        }
      }
      expire(2);
      expire(5);
    });

    test(kind + ' | tracking details belong to the affected player and Director even after restore', () => {
      function observe(state) {
        const h = active();
        send(h, 'p2', T, 'trackingState', { state });
        h.advanceTo(T + 2501);
        const cp = h.checkpoint();
        cp.log.push({ phase: 'R1', t: cp.vt, type: 'tracking-lost', state, playerId: 'p2' });
        cp.log.push({ phase: 'R1', t: cp.vt, type: 'hold-cancelled', reason: 'tracking-lost', playerId: 'p2' });
        h.restore(JSON.parse(JSON.stringify(cp)));
        assert.equal(h.getSnapshot('p2').you.trackingState, state);
        const peer = h.getSnapshot('p1');
        const result = [h.getSnapshot(null), peer.haunt, peer.players, h.getRecentLog(), h.getLog()];
        assert.doesNotMatch(JSON.stringify(result), /tracking|"limited"|"lost"/i);
        return result;
      }
      assert.deepEqual(observe('limited'), observe('lost'));
    });
  }

  test(kind + ' | full bystander frames and public events conceal private choices', () => {
    function observe(alternate) {
      let h, viewers, secret, carrier;
      if (kind === 'demon') {
        // Demon publishes inventory by design. Its private choice is the whispered offer.
        h = active();
        const owners = seats.filter((id) => h.getSnapshot(id).you.bargain.offer);
        assert.equal(owners.length, 1);
        const [owner] = owners;
        viewers = seats.filter((id) => id !== owner);
        secret = h.getSnapshot(owner).you.bargain.offer.offerId;
        send(h, owner, T, alternate ? 'signBargain' : 'refuseBargain', { offerId: secret });
        assert.equal(h.getSnapshot(owner).you.bargain.signed, alternate);
      } else {
        h = prep();
        viewers = ['p1', 'p3', 'p5'];
        const [owner, other] = alternate ? ['p2', 'p4'] : ['p4', 'p2'];
        carrier = owner;
        const nearby = h.getSnapshot(owner).you.nearbyItems;
        assert.ok(nearby.length && nearby.every((id) => typeof id === 'string' && id.length));
        secret = nearby[0];
        send(h, owner, T, 'pickupItem', { itemId: secret });
        assert.deepEqual(h.getSnapshot(owner).you.inventory, [secret]);
        assert.deepEqual(h.getSnapshot(other).you.inventory, []);
        assert.deepEqual(h.getSnapshot(other).you.nearbyItems, nearby.slice(1));
      }
      const out = projection(h, viewers);
      if (carrier) {
        send(h, carrier, T, 'dropItem', { itemId: secret });
        assert.deepEqual(h.getSnapshot(carrier).you.inventory, []);
        assert.ok(h.getSnapshot(carrier).you.nearbyItems.includes(secret));
        out.dropLog = h.getLog();
      }
      const wire = JSON.stringify(out);
      assert.ok(!wire.includes(JSON.stringify(secret)), 'private identifier leaked');
      assert.ok(!wire.includes(String(options.matchNonce)), 'private nonce leaked');
      assert.doesNotMatch(wire, /wire-private-|"(matchNonce|privateLog|director|commandId|channelId|offerId|recipientId|answer)":/);
      if (kind !== 'demon') {
        assert.doesNotMatch(JSON.stringify([out.frames[0], out.dropLog]), /"(inventory|nearbyItems|itemId|carriedBy|holdId)":/);
        for (const frame of out.frames) {
          assert.doesNotMatch(JSON.stringify(frame.players), /"(inventory|nearbyItems|hp|sanity|hold|itemId)":/);
        }
      }
      return out;
    }
    assert.deepEqual(observe(false), observe(true));
  });

  test(kind + ' | disconnect and all-stop gates precede replay, only host resume thaws play', () => {
    const h = active();
    const move = packet(h, 'move', { toNodeId: 'hall-fork' });
    const first = accepted(h.dispatch('p2', move, T + 299.9));
    assert.equal(h.getNow(), 299);
    assert.equal(h.advanceTo(T + 298), false);
    send(h, 'p2', T + 300, 'trackingState', { state: 'lost' });
    denied(h.dispatch('p2', move, T + 300), 'TRACKING_LOST');
    send(h, 'p2', T + 300, 'trackingState', { state: 'tracking' });
    accepted(h.setConnected('p2', false, T + 300));
    denied(h.dispatch('p2', move, T + 300), 'NOT_CONNECTED');
    accepted(h.setConnected('p2', true, T + 300));
    assert.deepEqual(h.dispatch('p2', move, T + 300), { ...first, replayed: true });
    accepted(h.setConnected('p1', false, T + 300));
    assert.equal(h.isHostPaused(), true);
    const paused = projection(h);
    accepted(h.setConnected('p1', false, T + 500));
    denied(h.dispatch('p2', move, T + 5000), 'HOST_PAUSED');
    assert.deepEqual(projection(h), paused);

    const stop = packet(h, 'allStop');
    accepted(h.dispatch('p3', stop, T + 5000));
    assert.equal(h.getStopGeneration(), stop.stopGeneration + 1);
    assert.equal(send(h, 'p4', T + 6000, 'allStop').alreadyStopped, true);
    accepted(h.setConnected('p1', true, T + 7000));
    assert.equal(h.isHostPaused(), false);
    assert.equal(h.getPhase(), 'STOPPED');
    denied(h.dispatch('p2', packet(h, 'move', { toNodeId: 'hall' }), T + 8000), 'STOPPED');
    denied(h.dispatch('p3', packet(h, 'resume'), T + 8000), 'NOT_HOST');
    send(h, 'p1', T + 9000, 'resume');
    assert.equal(h.getPhase(), 'R1');
    assert.equal(h.getStopGeneration(), stop.stopGeneration + 1);
    assert.equal(h.getNow(), 300);
    assert.equal(h.getSnapshot('p2').you.nodeId, 'hall-fork');
    denied(h.dispatch('p2', move, T + 9000), 'STALE_GENERATION');
    denied(h.dispatch('p3', stop, T + 9000), 'STALE_GENERATION');
    const fresh = packet(h, 'move', { toNodeId: 'hall' });
    const reply = accepted(h.dispatch('p2', fresh, T + 9001));
    assert.equal(h.getNow(), 301);
    const after = projection(h);
    assert.deepEqual(h.dispatch('p2', fresh, T + 9001), { ...reply, replayed: true });
    assert.deepEqual(projection(h), after);
  });

  test(kind + ' | expiry over stopped PREP rebuilds a fresh connected-only lobby', () => {
    const h = prep();
    const nonce = h.checkpoint().opts.matchNonce;
    const move = packet(h, 'move', { toNodeId: 'hall-fork' });
    accepted(h.dispatch('p2', move, T));
    const carrier = kind === 'demon' ? 'p2' : 'p4';
    const itemId = kind === 'demon' ? 'bagua-mirror' : h.getSnapshot(carrier).you.nearbyItems[0];
    send(h, carrier, T, 'pickupItem', { itemId });
    assert.deepEqual(h.getSnapshot(carrier).you.inventory, [itemId]);
    send(h, 'p4', T, 'allStop');
    const late = packet(h, 'allStop');
    for (const pid of ['p1', 'p3']) accepted(h.setConnected(pid, false, T));
    // p3 is absent but not up for expiry. p4 is in the batch but still connected.
    assert.equal(accepted(h.expireSeats(['p4', 'p1'], T + 30000)).lobbyReset, true);
    assert.equal(h.getPhase(), 'LOBBY');
    assert.equal(h.getHost(), 'p2');
    assert.equal(h.getStopGeneration(), late.stopGeneration + 1);
    assert.notEqual(h.checkpoint().opts.matchNonce, nonce);
    assert.deepEqual(h.getSnapshot(carrier).you.inventory, []);
    assert.deepEqual(h.getLog().map((ev) => ev.type), ['lobby-reset']);
    assert.deepEqual(h.getSnapshot(null).players.map((p) => [p.id, p.name, p.nodeId, p.connected]),
      [['p2', 'Seat p2', 'hall-fork', true], ['p4', 'Seat p4', 'hall', true], ['p5', 'Seat p5', 'hall', true]]);
    denied(h.dispatch('p4', late, T + 30000), 'STALE_GENERATION');
    send(h, 'p2', T + 30000, 'begin');
    // The new match can reuse the same command id without replaying the old move.
    send(h, 'p2', T + 30000, 'move', { commandId: move.commandId, toNodeId: 'spine' });
    assert.equal(h.getSnapshot('p2').you.nodeId, 'spine');
  });

  test(kind + ' | active restore skips downtime and preserves exact views across simultaneous expiry', () => {
    const live = active();
    const at = T + 3179;
    const move = packet(live, 'move', { toNodeId: 'corner-a' });
    const first = accepted(live.dispatch('p5', move, T + 400));
    live.advanceTo(at);
    assert.equal(live.getPhase(), 'R1');
    assert.equal(live.getNow(), at - T);
    const copy = createHaunt(options);
    const later = at + 86400000;
    copy.restore(JSON.parse(JSON.stringify(live.checkpoint())), later);
    assert.deepEqual(copy.dispatch('p5', move, later), { ...first, replayed: true });
    assert.deepEqual(projection(copy), projection(live));
    function expire(h, now, batch) {
      accepted(h.setConnected('p1', false, now + 1));
      accepted(h.setConnected('p3', false, now + 1));
      const result = accepted(h.expireSeats(batch, now + 30001));
      assert.equal(result.promotedHost, 'p2');
      assert.equal(result.hostResumed, true);
      assert.equal(h.getNow(), at - T + 1);
      assert.deepEqual(h.getSnapshot(null).players.map((p) => p.id), ['p2', 'p4', 'p5']);
      for (const id of ['p1', 'p3']) assert.deepEqual(h.getSnapshot(id), h.getSnapshot(null));
      return result;
    }
    assert.deepEqual(expire(live, at, ['p1', 'p3']), expire(copy, later, ['p3', 'p2', 'p1', 'p3']));
    assert.deepEqual(projection(copy), projection(live));
    live.advanceTo(at + 35001);
    for (const dt of [1, 99, 1000, 3217, 5000]) copy.advanceTo(later + 30001 + dt);
    assert.equal(live.getNow(), at - T + 5001);
    assert.deepEqual(projection(copy), projection(live));
  });
}
