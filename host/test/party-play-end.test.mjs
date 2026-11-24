import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { readFile } from "fs/promises";
import crypto from "crypto";
import { createActor } from "xstate";
import { partyMachine, getSnapshotForPlayer } from "../dist/machine.js";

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

const anchors = [
  { id: crypto.randomUUID(), type: "door", name: "door", position: { x: xMin, y: yMin, z: zMin }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
  { id: crypto.randomUUID(), type: "window", name: "window", position: { x: xMin, y: yMin, z: zMax }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
  { id: crypto.randomUUID(), type: "mirror", name: "mirror", position: { x: xMax, y: yMin, z: zMin }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
  { id: crypto.randomUUID(), type: "vent", name: "vent", position: { x: xMax, y: yMin, z: zMax }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
  { id: crypto.randomUUID(), type: "corner", name: "corner", position: { x: xMin, y: yMax, z: zMin }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
];

test("party play end test", () => {
  const actor = createActor(partyMachine);
  actor.start();

  assert.equal(actor.getSnapshot().value, "lobby");

  const host = { id: crypto.randomUUID(), name: "Host", isHost: true };
  const guest = { id: crypto.randomUUID(), name: "Two", isHost: false };

  actor.send({ type: "PLAYER_JOINED", player: host });
  actor.send({ type: "PLAYER_JOINED", player: guest });

  actor.send({ type: "ALL_READY" });
  assert.equal(actor.getSnapshot().value, "scan");

  actor.send({ type: "HOST_REQUESTS_PLAY" });
  assert.equal(actor.getSnapshot().value, "scan");

  actor.send({ type: "ANCHOR_MAP_RECEIVED", anchorMap: { version: 1, anchors } });

  actor.send({ type: "HOST_REQUESTS_PLAY" });
  assert.equal(actor.getSnapshot().value, "play");

  const view = getSnapshotForPlayer(actor, guest.id);
  assert.ok(view !== null);
  assert.equal(view.phase, "play");
  assert.equal(view.isHost, false);
  assert.equal(view.visibleAnchors.anchors.length, 5);
  assert.equal(view.visibleAnchors.anchors.filter((a) => a.type === "door").length, 1);

  assert.equal(getSnapshotForPlayer(actor, "missing-player"), null);

  const hostView = getSnapshotForPlayer(actor, host.id);
  assert.ok(hostView !== null);
  assert.equal(hostView.phase, "play");
  assert.equal(hostView.isHost, true);

  actor.send({ type: "ALL_STOP", reason: "stop", triggeredBy: host.id });

  assert.equal(actor.getSnapshot().value, "ended");
  assert.equal(getSnapshotForPlayer(actor, guest.id).phase, "ended");
  assert.equal(getSnapshotForPlayer(actor, host.id).phase, "ended");

  actor.stop();
});
