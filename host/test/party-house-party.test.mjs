import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { createParty, setPartyAnchorMap, getPartyAnchorMap, canEnterPlay } from "../dist/rooms.js";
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

const party = createParty("Host", false);
assert.strictEqual(party.ok, true, "createParty ok should be true");
assert.strictEqual(typeof party.partyId, "string", "partyId should be a string");
assert.ok(party.partyId.length > 0, "partyId should be non-empty");

const roomDimensions = { width, height, depth };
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

const canEnterResult = canEnterPlay(storedMap);
assert.strict(canEnterResult.ok === true, `canEnterPlay should be ok true, got: ${JSON.stringify(canEnterResult)}`);

test("party house anchor test", () => {
  assert.ok(true, "all assertions passed");
});

console.log("Test passed! partyId:", party.partyId);