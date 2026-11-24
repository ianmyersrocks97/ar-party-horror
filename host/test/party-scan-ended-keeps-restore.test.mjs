import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  setPartyPhase,
  setPartyAnchorMap,
  getPartyAnchorMap,
  getParty,
} from "../dist/rooms.js";

test("ended from scan keeps the restored door map", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  assert.notEqual(setPartyPhase(party.partyId, "scan"), null);

  const windowMap = {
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

  assert.notEqual(setPartyAnchorMap(party.partyId, windowMap), null);

  const emptyMap = {
    version: 2,
    anchors: [],
    roomDimensions: { width: 2, height: 3, depth: 4 },
  };

  assert.notEqual(setPartyAnchorMap(party.partyId, emptyMap), null);

  const doorMap = {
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

  assert.notEqual(setPartyAnchorMap(party.partyId, doorMap), null);

  const ended = setPartyPhase(party.partyId, "ended");
  assert.notEqual(ended, null);
  assert.equal(ended.phase, "ended");
  assert.equal(ended.anchorMapVersion, 3);
  assert.equal(ended.players.length, 1);
  assert.equal(ended.hostId, party.hostPlayer.id);

  const room = getParty(party.partyId);
  assert.notEqual(room, null);
  assert.equal(room.phase, "ended");
  assert.equal(room.anchorMapVersion, 3);
  assert.equal(room.players.length, 1);
  assert.equal(room.hostId, party.hostPlayer.id);

  const stored = getPartyAnchorMap(party.partyId);
  assert.deepEqual(stored, doorMap);
  assert.equal(stored.anchors.length, 1);
  assert.equal(stored.anchors[0].id, "door-anchor");
  assert.equal(stored.anchors[0].type, "door");
  assert.equal(
    stored.anchors.some((anchor) => anchor.id === "window-anchor" || anchor.type === "window"),
    false,
  );
  assert.notDeepEqual(stored, emptyMap);
  assert.notDeepEqual(stored, windowMap);
});
