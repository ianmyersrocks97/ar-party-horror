import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  setPartyPhase,
  setPartyAnchorMap,
  getPartyAnchorMap,
  getParty,
} from "../dist/rooms.js";

test("a later scan map can clear the anchors", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  assert.notEqual(setPartyPhase(party.partyId, "scan"), null);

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

  assert.notEqual(setPartyAnchorMap(party.partyId, first), null);

  const cleared = {
    version: 2,
    anchors: [],
    roomDimensions: { width: 2, height: 3, depth: 4 },
  };

  const stored = setPartyAnchorMap(party.partyId, cleared);
  assert.notEqual(stored, null);
  assert.equal(stored.phase, "scan");
  assert.equal(stored.anchorMapVersion, 2);
  assert.deepEqual(stored.anchorMap, cleared);

  assert.deepEqual(getPartyAnchorMap(party.partyId), cleared);
  assert.equal(getPartyAnchorMap(party.partyId).anchors.length, 0);

  const room = getParty(party.partyId);
  assert.equal(room.phase, "scan");
  assert.equal(room.anchorMapVersion, 2);
  assert.equal(room.players.length, 1);
  assert.equal(room.hostId, party.hostPlayer.id);
});
