import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { createParty, joinParty, setPlayerReady, setPartyAnchorMap, getPartyAnchorMap, getParty, setPartyPhase, canEnterPlay, leaveParty } from "../dist/rooms.js";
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

test("party host leave test", async () => {
  const party = createParty("Host", false);
  assert.strictEqual(party.ok, true, "createParty ok should be true");
  assert.strictEqual(typeof party.partyId, "string", "partyId should be a string");
  assert.ok(party.partyId.length > 0, "partyId should be non-empty");
  assert.ok(party.hostPlayer, "party.hostPlayer should exist");
  assert.strictEqual(typeof party.hostPlayer.token, "string", "hostPlayer.token should be a string");
  assert.ok(party.hostPlayer.token.length > 0, "hostPlayer.token should be non-empty");

  const joinResult = joinParty({ partyId: party.partyId, playerName: "Two", frontCameraOptIn: false });
  assert.strictEqual(joinResult.ok, true, "joinParty ok should be true");
  assert.strictEqual(typeof joinResult.playerId, "string", "playerId should be a string");
  assert.strictEqual(typeof joinResult.token, "string", "token should be a string");

  const readyOn = setPlayerReady(party.partyId, joinResult.playerId, joinResult.token, true);
  assert.strictEqual(readyOn.ok, true, "setPlayerReady true should be ok");
  assert.strictEqual(readyOn.allReady, true, "the guest ready makes all-ready");

  const roomDimensions = { width, height, depth };
  const anchorMap = { version: 1, anchors, roomDimensions };
  const setResult = setPartyAnchorMap(party.partyId, anchorMap);
  assert.ok(setResult !== null, "setPartyAnchorMap should return a room");

  const storedMap = getPartyAnchorMap(party.partyId);
  assert.strict(storedMap.anchors.length === 5, `anchors length should be 5, got ${storedMap.anchors.length}`);

  assert.strictEqual(canEnterPlay(storedMap).ok, true, "canEnterPlay should be ok true after anchors set");

  const playRoom = setPartyPhase(party.partyId, "play");
  assert.strictEqual(getParty(party.partyId).phase, "play", "phase should be 'play' after setPartyPhase");
  assert.strictEqual(getPartyAnchorMap(party.partyId).anchors.length, 5, "anchor count should still be 5");

  const beforeLeave = getParty(party.partyId);
  assert.strictEqual(beforeLeave.players.length, 2, "should have 2 players before leave");

  // 1. Wrong token returns false and changes nothing
  const badLeave = leaveParty(party.partyId, party.hostPlayer.id, "00000000-0000-0000-0000-000000000000");
  assert.strictEqual(badLeave, false, "leaveParty with bad token should return false");
  const afterBad = getParty(party.partyId);
  assert.strictEqual(afterBad.players.length, 2, "still 2 players after failed leave");
  assert.strictEqual(afterBad.hostId, party.hostPlayer.id, "hostId unchanged after failed leave");

  // 2. Host leaves with real token
  const hostLeave = leaveParty(party.partyId, party.hostPlayer.id, party.hostPlayer.token);
  assert.strictEqual(hostLeave, true, "leaveParty with host token should return true");

  // 3. Remaining player promoted to host
  const room = getParty(party.partyId);
  assert.strictEqual(room.players.length, 1, "should have 1 player after host leaves");
  const remaining = room.players[0];
  assert.strictEqual(remaining.id, joinResult.playerId, "remaining player should be the guest");
  assert.strictEqual(remaining.isHost, true, "remaining player should be host");
  assert.strictEqual(room.hostId, joinResult.playerId, "hostId should be the guest id");

  // 4. Phase and anchors untouched
  assert.strictEqual(room.phase, "play", "phase should still be 'play'");
  assert.strictEqual(getPartyAnchorMap(party.partyId).anchors.length, 5, "stored anchors should still be 5");

  // 5. Leaving host token is revoked
  const hostReady = setPlayerReady(party.partyId, party.hostPlayer.id, party.hostPlayer.token, true);
  assert.strictEqual(hostReady.ok, false, "host token should be revoked after leaving");
});
