import { createActor } from "xstate";
import { partyMachine } from "../dist/machine.js";
import { canEnterPlay } from "../dist/rooms.js";
import { readFile } from "fs/promises";

const glbPath = "C:\\Users\\ianmy\\Downloads\\residential house 3d model.glb";

const glbBuffer = await readFile(glbPath);
const jsonChunkLen = glbBuffer.readUInt32LE(12);
const jsonChunk = glbBuffer.slice(20, 20 + jsonChunkLen).toString("utf-8");
const json = JSON.parse(jsonChunk);

const accessors = json.accessors;
let bounds = null;
for (const acc of accessors) {
  if (acc.min && acc.max && acc.min.length === 3 && acc.max.length === 3) {
    bounds = { min: [...acc.min], max: [...acc.max] };
    break;
  }
}

if (!bounds) {
  console.error("No VEC3 accessor with min/max found");
  process.exit(1);
}

const xMin = bounds.min[0], yMin = bounds.min[1], zMin = bounds.min[2];
const xMax = bounds.max[0], yMax = bounds.max[1], zMax = bounds.max[2];

const anchors = [
  { type: "door",   position: [xMin, yMin, zMin] },
  { type: "window", position: [xMin, yMin, zMax] },
  { type: "mirror", position: [xMax, yMin, zMin] },
  { type: "vent",   position: [xMax, yMin, zMax] },
  { type: "corner", position: [xMin, yMax, zMin] },
];

const anchorMap = { version: 1, anchors };

const enterResult = canEnterPlay(anchorMap);
if (enterResult.ok !== true) {
  console.error("canEnterPlay failed:", enterResult);
  process.exit(1);
}

const actor = createActor(partyMachine);
actor.start({ anchorMapVersion: 1, anchorMap });

let phase = actor.getSnapshot().value;
if (phase !== "lobby") {
  console.error("Expected lobby phase, got:", phase);
  process.exit(1);
}

actor.send({ type: "ALL_READY" });

phase = actor.getSnapshot().value;
if (phase !== "scan") {
  console.error("Expected scan phase after ALL_READY, got:", phase);
  process.exit(1);
}

// Send ANCHOR_MAP_RECEIVED with the anchorMap before requesting play.
actor.send({ type: "ANCHOR_MAP_RECEIVED", anchorMap });

actor.send({ type: "HOST_REQUESTS_PLAY" });

phase = actor.getSnapshot().value;
if (phase !== "play") {
  console.error("Expected play phase after HOST_REQUESTS_PLAY, got:", phase);
  process.exit(1);
}

actor.stop();

console.log("Bounds read: min=[", xMin, ",", yMin, ",", zMin, "], max=[", xMax, ",", yMax, ",", zMax, "]");
console.log("Anchors:", JSON.stringify(anchors, null, 2));
console.log("Test passed!");