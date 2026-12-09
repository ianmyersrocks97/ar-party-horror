import test from "node:test";
import assert from "node:assert/strict";

import {
  createParty,
  setPartyPhase,
  setPartyAnchorMap,
  leaveParty,
  getParty,
  getPartyAnchorMap,
  getPlayerToken,
  getPlayerByToken,
} from "../dist/rooms.js";

test("the last player leaving after ended deletes only that room and revokes its host token", () => {
  const partyA = createParty("HostA", false);
  assert.equal(partyA.ok, true);

  const partyB = createParty("HostB", false);
  assert.equal(partyB.ok, true);
  assert.notEqual(partyA.partyId, partyB.partyId);

  assert.notEqual(setPartyPhase(partyA.partyId, "scan"), null);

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

  assert.notEqual(setPartyAnchorMap(partyA.partyId, windowMap), null);

  const emptyMap = {
    version: 2,
    anchors: [],
    roomDimensions: { width: 2, height: 3, depth: 4 },
  };

  assert.notEqual(setPartyAnchorMap(partyA.partyId, emptyMap), null);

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

  assert.notEqual(setPartyAnchorMap(partyA.partyId, doorMap), null);

  assert.equal(getPlayerToken(partyA.hostPlayer.id), partyA.hostPlayer.token);
  assert.equal(getPlayerByToken(partyA.hostPlayer.token), partyA.hostPlayer.id);
  assert.deepEqual(getPartyAnchorMap(partyA.partyId), doorMap);

  const ended = setPartyPhase(partyA.partyId, "ended");
  assert.notEqual(ended, null);
  assert.deepEqual(getPartyAnchorMap(partyA.partyId), doorMap);

  assert.equal(
    leaveParty(partyA.partyId, partyA.hostPlayer.id, partyA.hostPlayer.token),
    true,
  );

  assert.equal(getPlayerToken(partyA.hostPlayer.id), undefined);
  assert.equal(getPlayerByToken(partyA.hostPlayer.token), null);
  assert.equal(getParty(partyA.partyId), undefined);
  assert.equal(getPartyAnchorMap(partyA.partyId), null);

  const roomB = getParty(partyB.partyId);
  assert.equal(roomB.phase, "lobby");
  assert.equal(roomB.anchorMapVersion, 0);
  assert.equal(roomB.players.length, 1);
  assert.equal(roomB.hostId, partyB.hostPlayer.id);
  assert.deepEqual(getPartyAnchorMap(partyB.partyId), { version: 0, anchors: [] });
  assert.equal(getPlayerToken(partyB.hostPlayer.id), partyB.hostPlayer.token);
  assert.equal(getPlayerByToken(partyB.hostPlayer.token), partyB.hostPlayer.id);
});
