import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { createParty, joinParty, setPlayerReady, setPartyAnchorMap, getPartyAnchorMap, getParty, setPartyPhase, canEnterPlay } from "../dist/rooms.js";
import { createActor } from "xstate";
import { partyMachine, getSnapshotForPlayer } from "../dist/machine.js";
import { readFile } from "fs/promises";
import crypto from "crypto";

const glbPath = "C:\\Users\\ianmy\\Downloads\\residential house 3d model.glb";
const glbBuffer = await readFile(glbPath);

const jsonChunkLen = glbBuffer.readUInt32LE(12);
const jsonStart = 20;
const jsonEnd = jsonStart + jsonChunkLen;
const json = JSON.parse(glbBuffer.slice(jsonStart, jsonEnd).toString("utf-8"));

let bounds = null;
for (const acc of json.accessors) {
  if (acc.min && acc.max && acc.min.length === 3 && acc.max.length === 3) {
    bounds = { min: [...acc.min], max: [...acc.max] };
    break;
  }
}

if (!bounds) {
  console.error("No VEC3 accessor with min/max found");
  throw new Error("No VEC3 accessor with min/max found");
}

const xMin = bounds.min[0], yMin = bounds.min[1], zMin = bounds.min[2];
const xMax = bounds.max[0], yMax = bounds.max[1], zMax = bounds.max[2];
const width = xMax - xMin;
const height = yMax - yMin;
const depth = zMax - zMin;

const anchors = [
  { id: crypto.randomUUID(), type: "door", name: "door", position: { x: xMin, y: yMin, z: zMin }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
  { id: crypto.randomUUID(), type: "window", name: "window", position: { x: xMin, y: yMin, z: zMax }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
  { id: crypto.randomUUID(), type: "mirror", name: "mirror", position: { x: xMax, y: yMin, z: zMin }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
  { id: crypto.randomUUID(), type: "vent", name: "vent", position: { x: xMax, y: yMin, z: zMax }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
  { id: crypto.randomUUID(), type: "corner", name: "corner", position: { x: xMin, y: yMax, z: zMin }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
];

test("party stop both writes", async () => {
  const party = createParty("Host", false);
  assert.strictEqual(party.ok, true, "createParty ok should be true");
  assert.strictEqual(typeof party.partyId, "string", "partyId should be a string");
  assert.ok(party.partyId.length > 0, "partyId should be non-empty");

  const joinResult = joinParty({ partyId: party.partyId, playerName: "Two", frontCameraOptIn: false });
  assert.strictEqual(joinResult.ok, true, "joinParty ok should be true");
  assert.strictEqual(typeof joinResult.playerId, "string", "playerId should be a string");
  assert.strictEqual(typeof joinResult.token, "string", "token should be a string");

  const readyOff = setPlayerReady(party.partyId, joinResult.playerId, joinResult.token, false);
  assert.strictEqual(readyOff.ok, true, "setPlayerReady false should be ok");
  assert.strictEqual(readyOff.allReady, false, "one guest not ready is not all-ready");
  const partyAfterReady = getParty(party.partyId);
  assert.strict(partyAfterReady.phase === "lobby", `phase should be "lobby", got "${partyAfterReady.phase}"`);
  assert.strictEqual(canEnterPlay(getPartyAnchorMap(party.partyId)).ok, false, "canEnterPlay should be ok false before anchors");

  const readyOn = setPlayerReady(party.partyId, joinResult.playerId, joinResult.token, true);
  assert.strictEqual(readyOn.ok, true, "setPlayerReady true should be ok");
  assert.strictEqual(readyOn.allReady, true, "the guest ready makes all-ready");
  const partyAfterAllReady = getParty(party.partyId);
  assert.strict(partyAfterAllReady.phase === "lobby", `phase should still be "lobby" after all ready, got "${partyAfterAllReady.phase}"`);

  const roomDimensions = { width, height, depth };
  const setPhaseBeforeAnchors = setPartyPhase(party.partyId, "play");
  assert.strictEqual(setPhaseBeforeAnchors, null, "setPartyPhase 'play' before anchors should return null");
  assert.strictEqual(getParty(party.partyId).phase, "lobby", `phase should be "lobby" before anchors, got "${getParty(party.partyId).phase}"`);

  const anchorMap = { version: 1, anchors, roomDimensions };
  const setResult = setPartyAnchorMap(party.partyId, anchorMap);
  assert.ok(setResult !== null, "setPartyAnchorMap should return a room");

  const storedMap = getPartyAnchorMap(party.partyId);
  assert.strict(storedMap.anchors.length === 5, `anchors length should be 5, got ${storedMap.anchors.length}`);

  const types = new Set(storedMap.anchors.map(a => a.type));
  assert.ok(types.has("door"), "should have door type");
  assert.ok(types.has("window"), "should have window type");
  assert.ok(types.has("mirror"), "should have mirror type");
  assert.ok(types.has("vent"), "should have vent type");
  assert.ok(types.has("corner"), "should have corner type");

  assert.strictEqual(canEnterPlay(storedMap).ok, true, "canEnterPlay should be ok true after anchors set");

  const playRoom = setPartyPhase(party.partyId, "play");
  assert.strictEqual(getParty(party.partyId).phase, "play", "phase should be 'play' after setPartyPhase");
  assert.strictEqual(getPartyAnchorMap(party.partyId).anchors.length, 5, "anchor count should still be 5");

  if (!party.hostPlayer || !party.hostPlayer.id) {
    console.error("party.hostPlayer keys:", party.hostPlayer && Object.keys(party.hostPlayer));
    console.error("party keys:", Object.keys(party));
    throw new Error("party.hostPlayer.id is missing");
  }

  const actor = createActor(partyMachine);
  actor.start();

  assert.strictEqual(actor.getSnapshot().value, "lobby", "actor should start in lobby");

  actor.send({ type: "PLAYER_JOINED", player: { id: party.hostPlayer.id, name: "Host", isHost: true } });
  actor.send({ type: "PLAYER_JOINED", player: { id: joinResult.playerId, name: "Two", isHost: false } });

  actor.send({ type: "ALL_READY" });
  assert.strictEqual(actor.getSnapshot().value, "scan", "actor should be in scan after ALL_READY");

  actor.send({ type: "HOST_REQUESTS_PLAY" });
  assert.strictEqual(actor.getSnapshot().value, "scan", "actor should still be scan before anchor map");

  actor.send({ type: "ANCHOR_MAP_RECEIVED", anchorMap: getPartyAnchorMap(party.partyId) });

  actor.send({ type: "HOST_REQUESTS_PLAY" });
  assert.strictEqual(actor.getSnapshot().value, "play", "actor should be in play after anchors");

  const guestSnapshotPlay = getSnapshotForPlayer(actor, joinResult.playerId);
  assert.strictEqual(guestSnapshotPlay.phase, "play", "guest snapshot phase should be 'play'");
  assert.strictEqual(guestSnapshotPlay.isHost, false, "guest snapshot isHost should be false");

  actor.send({ type: "ALL_STOP", reason: "stop", triggeredBy: party.hostPlayer.id });
  const endRoom = setPartyPhase(party.partyId, "ended");
  assert.ok(endRoom !== null, "setPartyPhase 'ended' should return a room");

  assert.strictEqual(actor.getSnapshot().value, "ended", "actor should be in ended after ALL_STOP");
  assert.strictEqual(getSnapshotForPlayer(actor, joinResult.playerId).phase, "ended", "guest snapshot phase should be 'ended'");
  assert.strictEqual(getSnapshotForPlayer(actor, party.hostPlayer.id).phase, "ended", "host snapshot phase should be 'ended'");
  assert.strictEqual(getParty(party.partyId).phase, "ended", "getParty phase should be 'ended'");
  assert.strictEqual(getPartyAnchorMap(party.partyId).anchors.length, 5, "anchor count should still be 5 after stop");

  actor.stop();
});
