import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  setPartyPhase,
  setPartyAnchorMap,
  getPartyAnchorMap,
  getParty,
} from "../dist/rooms.js";

test("a scan can store its anchor map", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  assert.notEqual(setPartyPhase(party.partyId, "scan"), null);

  const scanned = getParty(party.partyId);
  assert.equal(scanned.phase, "scan");
  assert.equal(scanned.anchorMapVersion, 0);
  assert.deepEqual(scanned.anchorMap, { version: 0, anchors: [] });

  const anchorMap = {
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

  const stored = setPartyAnchorMap(party.partyId, anchorMap);
  assert.notEqual(stored, null);
  assert.equal(stored.phase, "scan");
  assert.equal(stored.anchorMapVersion, 1);
  assert.deepEqual(stored.anchorMap, anchorMap);

  assert.deepEqual(getPartyAnchorMap(party.partyId), anchorMap);

  const room = getParty(party.partyId);
  assert.equal(room.phase, "scan");
  assert.equal(room.anchorMapVersion, 1);
  assert.equal(room.players.length, 1);
  assert.equal(room.hostId, party.hostPlayer.id);
});
