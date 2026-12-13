import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  joinParty,
  setPartyPhase,
  setPartyAnchorMap,
  leaveParty,
  reconnectParty,
  getParty,
  getPartyAnchorMap,
  getPlayerByToken,
} from "../dist/rooms.js";

test("revoked host token reconnect during ended keeps the same-version window", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const hostId = party.hostPlayer.id;
  const hostToken = party.hostPlayer.token;

  const joined = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.equal(joined.ok, true);
  assert.notEqual(joined.playerId, hostId);

  assert.notEqual(setPartyPhase(party.partyId, "scan"), null);
  assert.notEqual(setPartyPhase(party.partyId, "ended"), null);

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

  const left = leaveParty(party.partyId, hostId, hostToken);
  assert.equal(left, true);
  assert.equal(getPlayerByToken(hostToken), null);

  const again = reconnectParty({
    partyId: party.partyId,
    token: hostToken,
  });

  assert.equal(again.ok, false);
  assert.equal(again.error, "Invalid or expired token");
  assert.notEqual(again.error, "Party not found");

  const room = getParty(party.partyId);
  assert.equal(room.phase, "ended");
  assert.equal(room.anchorMapVersion, 1);
  assert.equal(room.players.length, 1);
  assert.equal(room.hostId, joined.playerId);

  const stored = getPartyAnchorMap(party.partyId);
  assert.deepEqual(stored, windowMap);
  assert.equal(stored.anchors.length, 1);
  assert.equal(
    stored.anchors.some(
      (anchor) => anchor.id === "door-anchor" || anchor.type === "door",
    ),
    false,
  );
});
