import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { appendFileSync } from 'node:fs';
import WebSocket from 'ws';
import { createUnifiedLanServer } from '../../dist/unified-haunt.js';

const START_MS = 1_500_000;

// Only the offline phone contract runner opts in. This fixture creates its own
// loopback server and synthetic seats. Never persist a joined or command frame.
const snapshotFile = process.env.HAUNT_TEST_SNAPSHOT_FILE;
const scenarios = new Set([
  'H7-03.guardian-wakes', 'H8-03.high-water', 'H9-01.name-and-wards', 'H1-02.lay-them-to-rest',
  'H4-01.seance-banish', 'H7-01.three-seals', 'H3-02.no-more-hiding', 'H1-01.burn-the-darkness', 'H8-02.pharaoh-burn', 'finale:H10-03', 'H4-02.noose-cut', 'H7-02.kraken-head', 'H2-02.shoggoth-banish', 'H6-02.light-ritual', 'H3-03.the-moult', 'H3-03.the-moult.solo-no-traitor', 'H2-03.star-spawn-clock', 'H5-02.lamp-wish', 'H2-01.deep-one-name', 'H10-02.third-call', 'H1-03.own-mess', 'H0-02.lay-him-right', 'H0-04.dont-look-away', // Wave 14: wave14-room.mjs reuses this fixture
]);

function readFrame(body) {
  const frame = JSON.parse(body);
  if (snapshotFile && frame.type === 'snapshot' && scenarios.has(frame.scenarioId)) {
    const line = JSON.stringify(frame);
    assert.ok(!/"(?:secret|credentials|hostSecret|director|token|privateLog|adminToken|nonce)"\s*:/i.test(line),
      'unexpected credential or director field in synthetic snapshot');
    appendFileSync(snapshotFile, line + '\n', { mode: 0o600 });
  }
  return frame;
}

// Minimal Engine.IO v4 client for the default namespace. Frame markers keep a test
// from satisfying a post-command expectation with an older, otherwise identical state.
class Phone extends EventEmitter {
  frames = [];
  events = [];

  constructor(room, name, previous) {
    super();
    this.room = room;
    this.name = name;
    this.seq = previous?.seq ?? 0;
    this.ws = new WebSocket(`ws://127.0.0.1:${room.port}/socket.io/?EIO=4&transport=websocket`);
    this.ws.on('error', (err) => {
      this.error = err;
      this.emit('update');
    });
    this.ws.on('close', () => this.emit('update'));
    this.ws.on('message', (data) => {
      try {
        const packet = data.toString();
        if (packet.startsWith('0')) this.ws.send('40');
        else if (packet === '2') this.ws.send('3');
        else if (packet.startsWith('40')) {
          this.sid = JSON.parse(packet.slice(2)).sid;
          this.frame(previous
            ? { type: 'rejoin', playerId: previous.id, secret: previous.secret }
            : { type: 'join', name });
        } else if (packet.startsWith('42')) {
          const [event, body] = JSON.parse(packet.slice(2));
          if (event === 'frame') this.frames.push(readFrame(body));
          else this.events.push({ event, body });
        }
      } catch (err) {
        this.error = err;
      }
      this.emit('update');
    });
  }

  async wait(label, read) {
    const signal = AbortSignal.timeout(5_000);
    for (;;) {
      const value = read();
      if (value) return value;
      if (this.error) throw this.error;
      assert.notEqual(this.ws.readyState, WebSocket.CLOSED, `${this.name} disconnected awaiting ${label}`);
      try {
        await once(this, 'update', { signal });
      } catch (err) {
        if (!signal.aborted) throw err;
        const last = this.frames.at(-1);
        assert.fail(`${this.name} timed out awaiting ${label}, last frame ${last?.type} ${last?.code ?? last?.haunt?.phase}`);
      }
    }
  }

  async disconnect() {
    // Wait for the host's disconnect handler to set goneAt before moving the fake clock.
    const socket = this.room.server.io.sockets.sockets.get(this.sid);
    assert.ok(socket, 'seat must still have a live transport');
    const gone = once(socket, 'disconnect', { signal: AbortSignal.timeout(5_000) });
    this.ws.close();
    await gone;
  }

  frame(body) {
    this.ws.send('42' + JSON.stringify(['frame', JSON.stringify(body)]));
  }

  get last() {
    return this.frames.findLast((f) => f.type === 'snapshot');
  }

  snapshot(predicate, label) {
    return this.wait(label, () => this.frames.find((f) => f.type === 'snapshot' && predicate(f)));
  }

  send(type, fields = {}) {
    const commandId = fields.commandId ?? `phone-${this.id}-${++this.seq}`;
    // Match the native client. Minotaur only exposes the nested stop value.
    this.frame({ type, commandId, stopGeneration: this.last.stop?.generation ?? this.last.stopGeneration, ...fields });
    return commandId;
  }

  async command(type, fields, predicate) {
    const mark = this.frames.length;
    const id = this.send(type, fields);
    const frame = await this.wait(type, () => this.frames.slice(mark).find((f) =>
      f.type === 'snapshot' ? predicate(f) : f.commandId === id));
    assert.equal(frame.type, 'snapshot', `${type} returned ${frame.code ?? frame.type}`);
    return frame;
  }

  phase(type, expected) {
    return this.command(type, {}, (f) => f.haunt.phase === expected);
  }

  move(toNodeId) {
    return this.command('move', { toNodeId }, (f) => f.you.nodeId === toNodeId);
  }

  async expectReply(type, fields, code) {
    const mark = this.frames.length;
    const id = this.send(type, fields);
    const reply = await this.wait(`${type} returned ${code}`, () =>
      this.frames.slice(mark).find((f) => f.commandId === id));
    assert.equal(reply.code ?? reply.type, code, `${type} ${JSON.stringify(fields)}`);
    const next = this.frames.indexOf(reply) + 1;
    const refresh = await this.wait(`${type} refresh`, () => this.frames[next]);
    assert.equal(refresh.type, 'snapshot');
    return refresh;
  }

  async pose(nodeId, { dx = 0, y = 1.6, trackingState = 'tracking', stamp = this.room.now } = {}) {
    const binding = this.room.pkg.nodeBindings.find((b) => b.nodeId === nodeId);
    assert.ok(binding, `unbound pose node ${nodeId}`);
    const mark = this.events.length;
    const body = {
      frameId: this.room.pkg.frameId,
      position: [binding.position[0] + dx, y, binding.position[2]],
      timestampMs: stamp,
      trackingState,
    };
    this.ws.send('42' + JSON.stringify(['poseUpdate', body]));
    const ack = await this.wait('pose receipt', () =>
      this.events.slice(mark).find((e) => e.event === 'partyPoses' || e.event === 'poseError'));
    assert.equal(ack.event, 'partyPoses', ack.body?.message);
    assert.deepEqual(ack.body.poses.map((p) => p.playerId), trackingState === 'tracking' ? [this.id] : []);
    assert.equal(ack.body.serverTimeMs, this.room.now);
  }
}

export async function openRoom(t, hauntType, options = {}) {
  const phones = [];
  const room = {
    now: START_MS,
    get pkg() { return this.server.unified.getRoomPackage(); },
    get engine() { return this.server.unified.haunt; },
    async join(name, { previous, denied = false } = {}) {
      const phone = new Phone(this, name, previous);
      phones.push(phone);
      const joined = await phone.wait('join response', () => phone.frames[0]);
      if (denied) {
        assert.equal(joined.code, 'REJOIN_DENIED', 'a retired reservation cannot be reclaimed');
        return;
      }
      assert.equal(joined.type, 'joined', joined.code);
      if (previous) {
        assert.equal(joined.rejoined, true);
        assert.equal(joined.playerId, previous.id);
      }
      phone.id = joined.playerId;
      phone.secret = joined.secret;
      await phone.snapshot((f) => f.you.id === phone.id, 'initial seat snapshot');
      return phone;
    },
    async request(path, { method = 'GET', body, secret, etag } = {}) {
      const response = await fetch(`http://127.0.0.1:${this.port}/api/${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${secret ?? this.server.unified.adminToken}`,
          'Content-Type': 'application/json',
          ...(etag ? { 'If-Match': etag } : {}),
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(5_000),
      });
      const text = await response.text();
      assert.equal(response.status, 200, `${method} ${path} failed: ${text.slice(0, 250)}`);
      return { data: JSON.parse(text), etag: response.headers.get('etag') };
    },
    async status() {
      return (await this.request('unified/status')).data;
    },
    async post(endpoint, actor, body) {
      return (await this.request('unified/' + endpoint, { method: 'POST', secret: actor.secret, body })).data;
    },
  };
  room.server = createUnifiedLanServer({
    port: 0, hauntType, seed: 42, matchNonce: 11, tickMs: 25,
    poseBroadcastIntervalMs: 0, now: () => room.now, ...options,
  });
  t.after(async () => {
    for (const phone of phones) phone.ws.terminate();
    await room.server.close();
  });
  room.port = (await room.server.whenReady).port;
  return room;
}

export async function start(host) {
  await host.phase('begin', 'PREP');
  return host.phase('start', 'R1');
}
