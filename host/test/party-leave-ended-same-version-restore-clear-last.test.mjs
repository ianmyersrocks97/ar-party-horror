import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  setPartyPhase,
  setPartyAnchorMap,
  leaveParty,
  getParty,
  getPartyAnchorMap,
  reconnectParty,
} from "../dist/rooms.js";

test("last player leave after an ended same-version door restore clear deletes only that room", () => {
  const partyA = createParty("HostA", false);
  const partyB = createParty("HostB", false);
  assert.equal(partyA.ok, true);
  assert.equal(partyB.ok, true);
  assert.notEqual(partyA.partyId, partyB.partyId);

  assert.notEqual(setPartyPhase(partyA.partyId, "scan"), null);
  assert.notEqual(setPartyPhase(partyA.partyId, "ended"), null);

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
  assert.notEqual(setPartyAnchorMap(partyA.partyId, windowMap), null);

  const emptyMap = {
    version: 1,
    anchors: [],
    roomDimensions,
  };
  assert.notEqual(setPartyAnchorMap(partyA.partyId, emptyMap), null);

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
  assert.notEqual(setPartyAnchorMap(partyA.partyId, doorMap), null);

  const clearedMap = {
    version: 1,
    anchors: [],
    roomDimensions: { width: 1, height: 1, depth: 1 },
  };
  assert.notEqual(setPartyAnchorMap(partyA.partyId, clearedMap), null);

  const stored = getPartyAnchorMap(partyA.partyId);
  assert.deepEqual(stored, clearedMap);
  assert.notDeepEqual(stored, doorMap);
  assert.notDeepEqual(stored, windowMap);
  assert.notDeepEqual(stored, emptyMap);
  assert.notDeepEqual(stored, seeded);

  assert.equal(
    leaveParty(partyA.partyId, partyA.hostPlayer.id, partyA.hostPlayer.token),
    true,
  );

  assert.equal(getParty(partyA.partyId), undefined);
  assert.equal(getPartyAnchorMap(partyA.partyId), null);

  const again = reconnectParty({
    partyId: partyA.partyId,
    token: partyA.hostPlayer.token,
  });
  assert.equal(again.ok, false);
  assert.equal(again.error, "Party not found");

  const roomB = getParty(partyB.partyId);
  assert.equal(roomB.phase, "lobby");
  assert.equal(roomB.anchorMapVersion, 0);
  assert.equal(roomB.players.length, 1);
  assert.equal(roomB.hostId, partyB.hostPlayer.id);
  assert.deepEqual(getPartyAnchorMap(partyB.partyId), seeded);
});
