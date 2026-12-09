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

test("guest leave after ended revokes only the guest token and keeps the restored same-version cleared map", () => {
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
  assert.notEqual(setPartyPhase(party.partyId, "ended"), null);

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
  assert.notEqual(setPartyAnchorMap(party.partyId, windowMap), null);

  const emptyMap = {
    version: 1,
    anchors: [],
    roomDimensions,
  };
  assert.notEqual(setPartyAnchorMap(party.partyId, emptyMap), null);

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

  const clearedMap = {
    version: 1,
    anchors: [],
    roomDimensions: { width: 1, height: 1, depth: 1 },
  };
  assert.notEqual(setPartyAnchorMap(party.partyId, clearedMap), null);

  assert.equal(getPlayerToken(party.hostPlayer.id), party.hostPlayer.token);
  assert.equal(getPlayerToken(joined.playerId), joined.token);
  assert.equal(getPlayerByToken(party.hostPlayer.token), party.hostPlayer.id);
  assert.equal(getPlayerByToken(joined.token), joined.playerId);

  const beforeLeave = getParty(party.partyId);
  assert.notEqual(beforeLeave, null);
  const mapBeforeLeave = getPartyAnchorMap(party.partyId);
  assert.deepEqual(mapBeforeLeave, clearedMap);

  assert.equal(leaveParty(party.partyId, joined.playerId, joined.token), true);

  assert.equal(getPlayerToken(joined.playerId), undefined);
  assert.equal(getPlayerByToken(joined.token), null);
  assert.equal(getPlayerToken(party.hostPlayer.id), party.hostPlayer.token);
  assert.equal(getPlayerByToken(party.hostPlayer.token), party.hostPlayer.id);

  const room = getParty(party.partyId);
  assert.equal(room.phase, "ended");
  assert.equal(room.phase, beforeLeave.phase);
  assert.equal(room.anchorMapVersion, 1);
  assert.equal(room.anchorMapVersion, beforeLeave.anchorMapVersion);
  assert.equal(room.players.length, 1);
  assert.equal(room.hostId, party.hostPlayer.id);
  assert.equal(room.players[0].id, party.hostPlayer.id);
  assert.equal(room.players[0].token, party.hostPlayer.token);

  const stored = getPartyAnchorMap(party.partyId);
  assert.deepEqual(stored, mapBeforeLeave);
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
