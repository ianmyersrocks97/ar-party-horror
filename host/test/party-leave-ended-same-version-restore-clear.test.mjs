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

test("host leave during ended keeps phase and the restored same-version cleared map", () => {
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

  assert.equal(
    leaveParty(party.partyId, party.hostPlayer.id, party.hostPlayer.token),
    true,
  );
  assert.equal(getPlayerByToken(party.hostPlayer.token), null);
  assert.equal(getPlayerByToken(joined.token), joined.playerId);

  const room = getParty(party.partyId);
  assert.notEqual(room, null);
  assert.equal(room.phase, "ended");
  assert.equal(room.players.length, 1);
  assert.equal(room.hostId, joined.playerId);
  assert.equal(room.anchorMapVersion, 1);

  assert.equal(isHost(party.partyId, joined.playerId), true);
  assert.equal(isHost(party.partyId, party.hostPlayer.id), false);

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
