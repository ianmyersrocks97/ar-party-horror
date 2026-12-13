import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  setPartyPhase,
  setPartyAnchorMap,
  getPartyAnchorMap,
  getParty,
} from "../dist/rooms.js";

test("a scan map keeps the version it was given", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  assert.notEqual(setPartyPhase(party.partyId, "scan"), null);

  const first = {
    version: 1,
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

  assert.notEqual(setPartyAnchorMap(party.partyId, first), null);
  assert.equal(getParty(party.partyId).anchorMapVersion, 1);

  const second = {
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

  const stored = setPartyAnchorMap(party.partyId, second);
  assert.notEqual(stored, null);
  assert.equal(stored.phase, "scan");
  assert.equal(stored.anchorMapVersion, 1);
  assert.deepEqual(stored.anchorMap, second);

  assert.deepEqual(getPartyAnchorMap(party.partyId), second);
  assert.notDeepEqual(getPartyAnchorMap(party.partyId), first);
  assert.equal(getPartyAnchorMap(party.partyId).anchors.length, 1);
  assert.equal(getPartyAnchorMap(party.partyId).anchors[0].id, "window-anchor");
  assert.equal(getPartyAnchorMap(party.partyId).anchors[0].type, "window");

  const room = getParty(party.partyId);
  assert.equal(room.phase, "scan");
  assert.equal(room.anchorMapVersion, 1);
  assert.equal(room.players.length, 1);
  assert.equal(room.hostId, party.hostPlayer.id);
});
