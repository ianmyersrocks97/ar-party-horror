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
  getPlayerByToken,
  isHost,
} from "../dist/rooms.js";

test("crossed leave tokens after ended remove nobody and the guest's own leave keeps the restored same-version cleared map", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const joined = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.equal(joined.ok, true);
  assert.notEqual(joined.playerId, party.hostPlayer.id);

  const scanned = setPartyPhase(party.partyId, "scan");
  const ended = setPartyPhase(party.partyId, "ended");
  assert.notEqual(scanned, null);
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

  const guestWithHostToken = leaveParty(
    party.partyId,
    joined.playerId,
    party.hostPlayer.token,
  );
  assert.equal(guestWithHostToken, false);

  const hostWithGuestToken = leaveParty(
    party.partyId,
    party.hostPlayer.id,
    joined.token,
  );
  assert.equal(hostWithGuestToken, false);

  const afterCross = getParty(party.partyId);
  assert.notEqual(afterCross, null);
  assert.equal(afterCross.players.length, 2);
  assert.equal(afterCross.phase, "ended");
  assert.equal(afterCross.anchorMapVersion, 1);
  assert.equal(afterCross.hostId, party.hostPlayer.id);

  const afterCrossMap = getPartyAnchorMap(party.partyId);
  assert.deepEqual(afterCrossMap, clearedMap);
  assert.notDeepEqual(afterCrossMap, doorMap);
  assert.notDeepEqual(afterCrossMap, windowMap);
  assert.notDeepEqual(afterCrossMap, emptyMap);
  assert.notDeepEqual(afterCrossMap, seeded);
  assert.equal(getPlayerByToken(party.hostPlayer.token), party.hostPlayer.id);
  assert.equal(getPlayerByToken(joined.token), joined.playerId);

  const left = leaveParty(party.partyId, joined.playerId, joined.token);
  assert.equal(left, true);
  assert.equal(getPlayerByToken(joined.token), null);

  const room = getParty(party.partyId);
  assert.notEqual(room, null);
  assert.equal(room.players.length, 1);
  assert.equal(room.phase, "ended");
  assert.equal(room.anchorMapVersion, 1);
  assert.equal(room.hostId, party.hostPlayer.id);
  assert.equal(room.players[0].id, party.hostPlayer.id);
  assert.equal(room.players[0].token, party.hostPlayer.token);

  assert.equal(isHost(party.partyId, party.hostPlayer.id), true);
  assert.equal(isHost(party.partyId, joined.playerId), false);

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
  assert.equal(getPlayerByToken(party.hostPlayer.token), party.hostPlayer.id);
});
