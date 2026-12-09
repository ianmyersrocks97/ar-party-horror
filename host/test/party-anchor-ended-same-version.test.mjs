import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  setPartyPhase,
  setPartyAnchorMap,
  getParty,
  getPartyAnchorMap,
} from "../dist/rooms.js";

test("ended party replaces an anchor map that keeps the same version", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const scanned = setPartyPhase(party.partyId, "scan");
  assert.notEqual(scanned, null);

  const ended = setPartyPhase(party.partyId, "ended");
  assert.notEqual(ended, null);

  const hostId = party.hostPlayer.id;

  const doorMap = {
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
  assert.notEqual(setPartyAnchorMap(party.partyId, doorMap), null);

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

  const room = getParty(party.partyId);
  assert.notEqual(room, null);
  assert.equal(room.phase, "ended");
  assert.equal(room.anchorMapVersion, 1);
  assert.equal(room.players.length, 1);
  assert.equal(room.hostId, hostId);

  const stored = getPartyAnchorMap(party.partyId);
  assert.deepEqual(stored, windowMap);
  assert.equal(stored.anchors.length, 1);
  assert.equal(stored.anchors[0].id, "window-anchor");
  assert.equal(stored.anchors[0].type, "window");
  assert.equal(
    stored.anchors.some((anchor) => anchor.id === "door-anchor" || anchor.type === "door"),
    false,
  );
});
