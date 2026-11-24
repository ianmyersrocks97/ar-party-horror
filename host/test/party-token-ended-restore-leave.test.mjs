import test from "node:test";
import assert from "node:assert/strict";

import {
  createParty,
  joinParty,
  setPartyPhase,
  setPartyAnchorMap,
  leaveParty,
  getParty,
  getPartyAnchorMap,
  getPlayerToken,
  getPlayerByToken,
} from "../dist/rooms.js";

test("guest leave after ended revokes only the guest token and keeps the restored door map", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const joined = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.equal(joined.ok, true);
  assert.notEqual(joined.playerId, party.hostPlayer.id);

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

  assert.equal(getPlayerToken(party.hostPlayer.id), party.hostPlayer.token);
  assert.equal(getPlayerToken(joined.playerId), joined.token);
  assert.equal(getPlayerByToken(party.hostPlayer.token), party.hostPlayer.id);
  assert.equal(getPlayerByToken(joined.token), joined.playerId);

  const ended = setPartyPhase(party.partyId, "ended");
  assert.notEqual(ended, null);
  assert.deepEqual(getPartyAnchorMap(party.partyId), doorMap);

  assert.equal(leaveParty(party.partyId, joined.playerId, joined.token), true);

  assert.equal(getPlayerToken(joined.playerId), undefined);
  assert.equal(getPlayerByToken(joined.token), null);
  assert.equal(getPlayerToken(party.hostPlayer.id), party.hostPlayer.token);
  assert.equal(getPlayerByToken(party.hostPlayer.token), party.hostPlayer.id);

  const room = getParty(party.partyId);
  assert.equal(room.phase, "ended");
  assert.equal(room.anchorMapVersion, 3);
  assert.equal(room.players.length, 1);
  assert.equal(room.hostId, party.hostPlayer.id);
  assert.equal(room.players[0].id, party.hostPlayer.id);
  assert.equal(room.players[0].token, party.hostPlayer.token);

  const stored = getPartyAnchorMap(party.partyId);
  assert.deepEqual(stored, doorMap);
  assert.equal(stored.anchors.length, 1);
  assert.equal(
    stored.anchors.some((anchor) => anchor.id === "window-anchor" || anchor.type === "window"),
    false,
  );
});
