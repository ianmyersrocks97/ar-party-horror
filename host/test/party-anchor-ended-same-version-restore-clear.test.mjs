import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  setPartyPhase,
  setPartyAnchorMap,
  getParty,
  getPartyAnchorMap,
} from "../dist/rooms.js";

test("ended party clears a restored version-1 door with a same-version empty map", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const hostId = party.hostPlayer.id;

  const scanned = setPartyPhase(party.partyId, "scan");
  assert.notEqual(scanned, null);

  const ended = setPartyPhase(party.partyId, "ended");
  assert.notEqual(ended, null);

  const seeded = { version: 0, anchors: [] };
  const roomDimensions = { width: 2, height: 3, depth: 4 };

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
    roomDimensions,
  };
  const storedWindow = setPartyAnchorMap(party.partyId, windowMap);
  assert.notEqual(storedWindow, null);
  assert.equal(storedWindow.phase, "ended");
  assert.equal(storedWindow.anchorMapVersion, windowMap.version);

  const emptyMap = {
    version: 1,
    anchors: [],
    roomDimensions,
  };
  const storedEmpty = setPartyAnchorMap(party.partyId, emptyMap);
  assert.notEqual(storedEmpty, null);
  assert.equal(storedEmpty.phase, "ended");
  assert.equal(storedEmpty.anchorMapVersion, emptyMap.version);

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
  const storedDoor = setPartyAnchorMap(party.partyId, doorMap);
  assert.notEqual(storedDoor, null);
  assert.equal(storedDoor.phase, "ended");
  assert.equal(storedDoor.anchorMapVersion, doorMap.version);

  const clearedMap = {
    version: 1,
    anchors: [],
    roomDimensions: { width: 1, height: 1, depth: 1 },
  };
  const storedCleared = setPartyAnchorMap(party.partyId, clearedMap);
  assert.notEqual(storedCleared, null);
  assert.equal(storedCleared.phase, "ended");
  assert.equal(storedCleared.anchorMapVersion, clearedMap.version);

  const room = getParty(party.partyId);
  assert.notEqual(room, null);
  assert.equal(room.phase, "ended");
  assert.equal(room.anchorMapVersion, 1);
  assert.equal(room.players.length, 1);
  assert.equal(room.hostId, party.hostPlayer.id);
  assert.equal(room.hostId, hostId);

  const stored = getPartyAnchorMap(party.partyId);
  assert.deepEqual(stored, clearedMap);
  assert.notDeepEqual(stored, doorMap);
  assert.notDeepEqual(stored, windowMap);
  assert.notDeepEqual(stored, emptyMap);
  assert.notDeepEqual(stored, seeded);
  assert.equal(stored.anchors.length, 0);
  assert.equal(
    stored.anchors.some(
      (anchor) =>
        anchor.id === "door-anchor" ||
        anchor.type === "door" ||
        anchor.id === "window-anchor" ||
        anchor.type === "window",
    ),
    false,
  );
});
