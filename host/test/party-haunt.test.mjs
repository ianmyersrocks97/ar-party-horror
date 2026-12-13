import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { createRequire } from "node:module";
import { createParty, joinParty, setPlayerReady, setPartyAnchorMap, getPartyAnchorMap, getParty, setPartyPhase, canEnterPlay } from "../dist/rooms.js";
import { readFile } from "fs/promises";
import crypto from "crypto";

const require = createRequire(import.meta.url);
const { hauntMath } = require("../../sim/haunt-math/hauntMath.js");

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

test("party haunt math test", () => {
  const party = createParty("Host", false);
  assert.strictEqual(party.ok, true);
  const joinResult = joinParty({ partyId: party.partyId, playerName: "Two", frontCameraOptIn: false });
  assert.strictEqual(joinResult.ok, true);

  const readyOff = setPlayerReady(party.partyId, joinResult.playerId, joinResult.token, false);
  assert.strictEqual(readyOff.ok, true);
  assert.strictEqual(readyOff.allReady, false);
  assert.strictEqual(getParty(party.partyId).phase, "lobby");
  assert.strictEqual(canEnterPlay(getPartyAnchorMap(party.partyId)).ok, false);

  const readyOn = setPlayerReady(party.partyId, joinResult.playerId, joinResult.token, true);
  assert.strictEqual(readyOn.ok, true);
  assert.strictEqual(readyOn.allReady, true);
  assert.strictEqual(getParty(party.partyId).phase, "lobby");

  const setResult = setPartyAnchorMap(party.partyId, { version: 1, anchors, roomDimensions: { width, height, depth } });
  assert.ok(setResult !== null);
  assert.strictEqual(canEnterPlay(getPartyAnchorMap(party.partyId)).ok, true);

  setPartyPhase(party.partyId, "play");
  assert.strictEqual(getParty(party.partyId).phase, "play");
  assert.strictEqual(getPartyAnchorMap(party.partyId).anchors.length, 5);

  const playerCount = getParty(party.partyId).players.length;
  const haunt = hauntMath(98, playerCount);
  assert.strictEqual(haunt.G, 98);
  assert.strictEqual(haunt.genre, 10);
  assert.strictEqual(haunt.genreName, "Robots Future");
  assert.strictEqual(haunt.game, 0);
  assert.strictEqual(haunt.gameName, "Hide and Seek / Prop Hunt");
  assert.strictEqual(haunt.walked, false);
  assert.strictEqual(haunt.archetypeVerified, false);
  assert.ok(String(haunt.archetypeName).includes("UNVERIFIED"));
});
