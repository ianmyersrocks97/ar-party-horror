import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import WebSocket from "ws";
import { Server } from "socket.io";

const DIST_SOCKET = new URL("../dist/socket.js", import.meta.url).href;
const DIST_DATABASE = new URL("../dist/database.js", import.meta.url).href;

class WireClient {
  constructor(url, label) {
    this.url = url;
    this.label = label;
    this.ws = null;
    this.records = [];
    this.waiters = new Set();
    this.connected = false;
    this.handshake = null;
    this.closed = false;
    this.protocolErrors = [];
  }

  connect(timeoutMs = 5000) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          ws.terminate();
        } catch {}
        reject(new Error(`${this.label}: connect timeout after ${timeoutMs}ms`));
      }, timeoutMs);
      const finish = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) reject(err);
        else resolve();
      };
      ws.on("error", (err) => finish(err));
      ws.on("close", () => {
        this.closed = true;
        if (!this.connected) finish(new Error(`${this.label}: closed before connect`));
      });
      ws.on("message", (data) => {
        this.handle(data.toString());
        if (this.connected) finish();
      });
    });
  }

  sendRaw(packet) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(packet);
    }
  }

  emit(name, payload) {
    this.sendRaw(`42${JSON.stringify([name, payload])}`);
  }

  handle(raw) {
    const packets = raw.includes("\x1e") ? raw.split("\x1e") : [raw];
    for (const packet of packets) {
      if (!packet) continue;
      try {
        if (packet.startsWith("0")) {
          this.handshake = JSON.parse(packet.slice(1));
          this.sendRaw("40");
          continue;
        }
        if (packet === "2") {
          this.sendRaw("3");
          continue;
        }
        if (packet.startsWith("40")) {
          this.connected = true;
          continue;
        }
        if (packet.startsWith("42")) {
          const envelope = JSON.parse(packet.slice(2));
          if (!Array.isArray(envelope) || typeof envelope[0] !== "string") {
            throw new Error(`unexpected event envelope: ${packet}`);
          }
          this.record(envelope[0], envelope[1]);
        }
      } catch (err) {
        this.protocolErrors.push(err instanceof Error ? err.message : String(err));
      }
    }
  }

  record(name, payload) {
    const rec = { name, payload, consumed: false };
    this.records.push(rec);
    for (const waiter of [...this.waiters]) {
      if (waiter.name !== name) continue;
      if (!waiter.predicate(payload, rec)) continue;
      rec.consumed = true;
      waiter.resolve(payload);
      break;
    }
  }

  waitFor(name, predicate = () => true, timeoutMs = 4000) {
    for (const rec of this.records) {
      if (rec.consumed || rec.name !== name) continue;
      if (predicate(rec.payload, rec)) {
        rec.consumed = true;
        return Promise.resolve(rec.payload);
      }
    }
    return new Promise((resolve, reject) => {
      const waiter = { name, predicate, resolve: null, timer: null };
      waiter.timer = setTimeout(() => {
        this.waiters.delete(waiter);
        reject(new Error(`${this.label}: timeout after ${timeoutMs}ms waiting for '${name}'`));
      }, timeoutMs);
      waiter.resolve = (payload) => {
        clearTimeout(waiter.timer);
        this.waiters.delete(waiter);
        resolve(payload);
      };
      this.waiters.add(waiter);
    });
  }

  seen(name, predicate = () => true) {
    return this.records.some((rec) => rec.name === name && predicate(rec.payload, rec));
  }

  async close() {
    for (const waiter of [...this.waiters]) {
      clearTimeout(waiter.timer);
      this.waiters.delete(waiter);
    }
    if (!this.ws) return;
    if (this.ws.readyState === WebSocket.OPEN) {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 1000);
        this.ws.once("close", () => {
          clearTimeout(timer);
          resolve();
        });
        this.ws.close();
      });
    } else if (this.ws.readyState === WebSocket.CONNECTING) {
      try {
        this.ws.terminate();
      } catch {}
    }
  }
}

function assertNoPrivatePlayerFields(players, label) {
  assert.ok(Array.isArray(players), `${label}: players must be an array`);
  for (const player of players) {
    assert.ok(player && typeof player === "object", `${label}: player must be an object`);
    assert.equal(
      Object.prototype.hasOwnProperty.call(player, "token"),
      false,
      `${label}: leaked token`
    );
    assert.equal(
      Object.prototype.hasOwnProperty.call(player, "frontCameraOptIn"),
      false,
      `${label}: leaked frontCameraOptIn`
    );
  }
}

test("Phase1 two-client Socket.IO journey", async () => {
  const tempCwd = mkdtempSync(join(tmpdir(), "haunt-phase1-"));
  const previousCwd = process.cwd();
  process.chdir(tempCwd);

  const { registerSocketHandlers } = await import(DIST_SOCKET);
  const { closeDatabase } = await import(DIST_DATABASE);

  const httpServer = createServer((req, res) => {
    res.statusCode = 404;
    res.end("not found");
  });
  const io = new Server(httpServer, {
    transports: ["websocket"],
    cors: { origin: "*" },
  });
  registerSocketHandlers(io);

  const port = await new Promise((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(0, "127.0.0.1", () => resolve(httpServer.address().port));
  });
  const wsUrl = `ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`;
  const host = new WireClient(wsUrl, "host");
  const guest = new WireClient(wsUrl, "guest");

  try {
    await Promise.all([host.connect(), guest.connect()]);

    host.emit("createRoom", { hostName: "HostA", frontCameraOptIn: true });
    const created = await host.waitFor("roomCreated");
    assert.equal(created.ok, true, `createRoom failed: ${created.error}`);
    const partyId = created.partyId;
    assert.match(partyId, /^[A-Z0-9]{6}$/);
    const hostId = created.hostPlayer.id;
    const hostToken = created.hostPlayer.token;
    assert.equal(typeof hostToken, "string", "host token missing");
    assertNoPrivatePlayerFields(created.room.players, "roomCreated.room.players");
    const hostPrivate = await host.waitFor("privateView");
    assert.equal(hostPrivate.playerId, hostId);

    guest.emit("join", { partyId, playerName: "GuestB", frontCameraOptIn: true });
    const joined = await guest.waitFor("joined");
    assert.equal(joined.ok, true, `join failed: ${joined.error}`);
    const guestId = joined.playerId;
    const guestToken = joined.token;
    assert.equal(typeof guestToken, "string", "guest token missing");
    assertNoPrivatePlayerFields(joined.room.players, "joined.room.players");
    const guestPrivate = await guest.waitFor("privateView");
    assert.equal(guestPrivate.playerId, guestId);

    const hostLobbyState = await host.waitFor(
      "roomState",
      (state) => state.phase === "lobby" && state.players.length === 2
    );
    const guestLobbyState = await guest.waitFor(
      "roomState",
      (state) => state.phase === "lobby" && state.players.length === 2
    );
    assertNoPrivatePlayerFields(hostLobbyState.players, "host lobby roomState");
    assertNoPrivatePlayerFields(guestLobbyState.players, "guest lobby roomState");

    host.emit("ready", { playerId: hostId, token: hostToken, ready: true });
    const hostReadyUpdate = await host.waitFor("readyUpdate", (update) => update.playerId === hostId);
    assert.equal(hostReadyUpdate.allReady, false, "host-ready alone must not satisfy allReady");
    await guest.waitFor("readyUpdate", (update) => update.playerId === hostId);

    guest.emit("ready", { playerId: guestId, token: guestToken, ready: true });
    const guestReadyUpdate = await guest.waitFor("readyUpdate", (update) => update.playerId === guestId);
    assert.equal(guestReadyUpdate.allReady, true, "guest ready should complete allReady");
    await host.waitFor("readyUpdate", (update) => update.playerId === guestId && update.allReady === true);

    await host.waitFor("phaseChanged", (change) => change.from === "lobby" && change.to === "scan");
    await guest.waitFor("phaseChanged", (change) => change.from === "lobby" && change.to === "scan");
    const hostScanState = await host.waitFor("roomState", (state) => state.phase === "scan");
    const guestScanState = await guest.waitFor("roomState", (state) => state.phase === "scan");
    assertNoPrivatePlayerFields(hostScanState.players, "host scan roomState");
    assertNoPrivatePlayerFields(guestScanState.players, "guest scan roomState");

    host.emit("phaseRequest", { targetPhase: "play" });
    const gate = await host.waitFor("error", (err) => err.code === "INSUFFICIENT_ANCHORS");
    assert.equal(gate.code, "INSUFFICIENT_ANCHORS");
    assert.equal(
      host.seen("phaseChanged", (change) => change.to === "play"),
      false,
      "host saw play before anchors"
    );
    assert.equal(
      guest.seen("phaseChanged", (change) => change.to === "play"),
      false,
      "guest saw play before anchors"
    );

    const anchorTypes = ["door", "window", "mirror", "vent", "corner"];
    const anchors = anchorTypes.map((type, index) => ({
      id: randomUUID(),
      type,
      name: `A${index}-${type}`,
      position: { x: index, y: index + 1, z: index + 2 },
      rotation: { x: 0, y: 0, z: 0, w: 1 },
      scale: { x: 1, y: 1, z: 1 },
      trackableId: `track-${index}`,
    }));

    let hostMap = null;
    let guestMap = null;
    for (let index = 0; index < anchors.length; index += 1) {
      const version = index + 1;
      host.emit("anchorTagged", { anchor: anchors[index] });
      hostMap = await host.waitFor("anchorMapUpdate", (map) => map.version === version);
      guestMap = await guest.waitFor("anchorMapUpdate", (map) => map.version === version);
      const hostAnchorState = await host.waitFor("roomState", (state) => state.anchorMapVersion === version);
      const guestAnchorState = await guest.waitFor("roomState", (state) => state.anchorMapVersion === version);
      assert.equal(hostAnchorState.phase, "scan", `host phase after anchor ${version}`);
      assert.equal(guestAnchorState.phase, "scan", `guest phase after anchor ${version}`);
    }
    assert.equal(hostMap.anchors.length, 5, "host map must hold 5 anchors");
    assert.equal(guestMap.anchors.length, 5, "guest map must hold 5 anchors");
    assert.deepEqual(new Set(hostMap.anchors.map((anchor) => anchor.type)), new Set(anchorTypes));
    assert.deepEqual(new Set(guestMap.anchors.map((anchor) => anchor.type)), new Set(anchorTypes));

    host.emit("phaseRequest", { targetPhase: "play" });
    await host.waitFor("phaseChanged", (change) => change.from === "scan" && change.to === "play");
    await guest.waitFor("phaseChanged", (change) => change.from === "scan" && change.to === "play");
    const hostPlayState = await host.waitFor("roomState");
    const guestPlayState = await guest.waitFor("roomState");
    assert.equal(hostPlayState.phase, "play", `host roomState phase after play request: ${hostPlayState.phase}`);
    assert.equal(guestPlayState.phase, "play", `guest roomState phase after play request: ${guestPlayState.phase}`);
    assertNoPrivatePlayerFields(hostPlayState.players, "host play roomState");
    assertNoPrivatePlayerFields(guestPlayState.players, "guest play roomState");

    const stopReason = "phase1 wire stop";
    guest.emit("allStop", { reason: stopReason, triggeredBy: guestId, timestamp: Date.now() });
    const hostStopChange = await host.waitFor("phaseChanged", (change) => change.to === "ended");
    const guestStopChange = await guest.waitFor("phaseChanged", (change) => change.to === "ended");
    assert.equal(hostStopChange.from, "play", `host stop from: ${hostStopChange.from}`);
    assert.equal(guestStopChange.from, "play", `guest stop from: ${guestStopChange.from}`);
    const hostStop = await host.waitFor("allStop", (event) => event.reason === stopReason);
    const guestStop = await guest.waitFor("allStop", (event) => event.reason === stopReason);
    assert.equal(hostStop.triggeredBy, guestId);
    assert.equal(guestStop.triggeredBy, guestId);

    guest.emit("reconnect", { partyId, token: guestToken });
    const reconnected = await guest.waitFor("reconnected");
    assert.equal(reconnected.ok, true, `reconnect failed: ${reconnected.error}`);
    assert.equal(reconnected.room.phase, "ended", `authoritative room phase: ${reconnected.room.phase}`);
    assert.equal(reconnected.privateView.phase, "ended", `authoritative private phase: ${reconnected.privateView.phase}`);
    assertNoPrivatePlayerFields(reconnected.room.players, "reconnected.room.players");
    assertNoPrivatePlayerFields(reconnected.privateView.otherPlayers, "reconnected.privateView.otherPlayers");

    for (const client of [host, guest]) {
      for (const rec of client.records) {
        if (rec.name === "roomState") {
          assertNoPrivatePlayerFields(rec.payload.players, `${client.label} roomState(${rec.payload.phase}).players`);
          assert.equal(
            JSON.stringify(rec.payload).includes('"frontCameraOptIn"'),
            false,
            `${client.label} roomState leaked frontCameraOptIn`
          );
        }
        if (rec.name === "privateView") {
          assertNoPrivatePlayerFields(rec.payload.otherPlayers, `${client.label} privateView.otherPlayers`);
        }
      }
      assert.equal(client.protocolErrors.length, 0, `${client.label} protocol errors: ${client.protocolErrors.join("; ")}`);
    }

    assert.equal(
      host.records.some((rec) => JSON.stringify(rec.payload).includes(guestToken)),
      false,
      "host received guest token"
    );
    assert.equal(
      guest.records.some((rec) => JSON.stringify(rec.payload).includes(hostToken)),
      false,
      "guest received host token"
    );
  } finally {
    await host.close();
    await guest.close();
    await new Promise((resolve) => io.close(() => resolve()));
    if (httpServer.listening) {
      await new Promise((resolve) => httpServer.close(() => resolve()));
    }
    closeDatabase();
    process.chdir(previousCwd);
    try {
      rmSync(tempCwd, { recursive: true, force: true });
    } catch {}
  }
});
