import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  setPartyPhase,
  setPartyAnchorMap,
  getPartyAnchorMap,
  getParty,
} from "../dist/rooms.js";

test("a restored scan map stays on its party", () => {
  const partyA = createParty("HostA", false);
  assert.equal(partyA.ok, true);

  const partyB = createParty("HostB", false);
  assert.equal(partyB.ok, true);
  assert.notEqual(partyA.partyId, partyB.partyId);

  assert.notEqual(setPartyPhase(partyA.partyId, "scan"), null);

  const first = {
    version: 1,
    anchors: [
      {
        id: "window-anchor",
        type: "window",
        name: "window",
        position: { x: 1, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0, w: 1 },
      },
    ],
    roomDimensions: { width: 2, height: 3, depth: 4 },
  };

  assert.notEqual(setPartyAnchorMap(partyA.partyId, first), null);

  const cleared = {
    version: 2,
    anchors: [],
    roomDimensions: { width: 2, height: 3, depth: 4 },
  };

  assert.notEqual(setPartyAnchorMap(partyA.partyId, cleared), null);
  assert.equal(getParty(partyA.partyId).phase, "scan");
  assert.equal(getParty(partyA.partyId).anchorMapVersion, 2);
  assert.deepEqual(getPartyAnchorMap(partyA.partyId), cleared);
  assert.equal(getPartyAnchorMap(partyA.partyId).anchors.length, 0);

  const restored = {
    version: 3,
    anchors: [
      {
        id: "door-anchor",
        type: "door",
        name: "door",
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0, w: 1 },
      },
    ],
    roomDimensions: { width: 1, height: 1, depth: 1 },
  };

  const stored = setPartyAnchorMap(partyA.partyId, restored);
  assert.notEqual(stored, null);
  assert.equal(stored.phase, "scan");
  assert.equal(stored.anchorMapVersion, 3);
  assert.deepEqual(stored.anchorMap, restored);

  assert.deepEqual(getPartyAnchorMap(partyA.partyId), restored);
  assert.notDeepEqual(getPartyAnchorMap(partyA.partyId), cleared);
  assert.equal(getPartyAnchorMap(partyA.partyId).anchors.length, 1);
  assert.equal(getPartyAnchorMap(partyA.partyId).anchors[0].id, "door-anchor");
  assert.equal(getPartyAnchorMap(partyA.partyId).anchors[0].type, "door");
  assert.deepEqual(
    getPartyAnchorMap(partyA.partyId).anchors.filter((anchor) => anchor.type === "window"),
    [],
  );

  const roomA = getParty(partyA.partyId);
  assert.equal(roomA.phase, "scan");
  assert.equal(roomA.anchorMapVersion, 3);
  assert.equal(roomA.players.length, 1);
  assert.equal(roomA.hostId, partyA.hostPlayer.id);

  assert.deepEqual(getPartyAnchorMap(partyB.partyId), { version: 0, anchors: [] });

  const roomB = getParty(partyB.partyId);
  assert.equal(roomB.phase, "lobby");
  assert.equal(roomB.anchorMapVersion, 0);
  assert.equal(roomB.players.length, 1);
  assert.equal(roomB.hostId, partyB.hostPlayer.id);
});
