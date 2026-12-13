import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  setPartyPhase,
  setPartyAnchorMap,
  getPartyAnchorMap,
  getParty,
} from "../dist/rooms.js";

test("a cleared scan map stays on its party", () => {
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

  const stored = setPartyAnchorMap(partyA.partyId, cleared);
  assert.notEqual(stored, null);
  assert.equal(stored.phase, "scan");
  assert.equal(stored.anchorMapVersion, 2);

  assert.deepEqual(getPartyAnchorMap(partyA.partyId), cleared);
  assert.equal(getPartyAnchorMap(partyA.partyId).anchors.length, 0);

  const roomA = getParty(partyA.partyId);
  assert.equal(roomA.phase, "scan");
  assert.equal(roomA.anchorMapVersion, 2);
  assert.equal(roomA.players.length, 1);
  assert.equal(roomA.hostId, partyA.hostPlayer.id);

  assert.deepEqual(getPartyAnchorMap(partyB.partyId), { version: 0, anchors: [] });

  const roomB = getParty(partyB.partyId);
  assert.equal(roomB.phase, "lobby");
  assert.equal(roomB.anchorMapVersion, 0);
  assert.equal(roomB.players.length, 1);
  assert.equal(roomB.hostId, partyB.hostPlayer.id);
});
