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

test("party hide spots test", () => {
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

  assert.strictEqual(haunt.gameName, "Hide and Seek / Prop Hunt");

  const storedAnchors = getPartyAnchorMap(party.partyId).anchors;
  const doorAnchors = storedAnchors.filter((a) => a.type === "door");
  assert.strictEqual(doorAnchors.length, 1);

  const doorPos = doorAnchors[0].position;
  const others = storedAnchors.filter((a) => a.type !== "door");
  assert.strictEqual(others.length, 4);

  const distances = others.map((a) => {
    const p = a.position;
    assert.notDeepEqual(
      { x: p.x, y: p.y, z: p.z },
      { x: doorPos.x, y: doorPos.y, z: doorPos.z }
    );
    const dx = p.x - doorPos.x;
    const dy = p.y - doorPos.y;
    const dz = p.z - doorPos.z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
    assert.ok(distance > 0);
    return { type: a.type, distance };
  });

  console.log("distances:", JSON.stringify(distances));
});
