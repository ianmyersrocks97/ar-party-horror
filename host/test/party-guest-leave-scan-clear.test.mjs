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
  isHost,
  getPlayerByToken,
} from "../dist/rooms.js";

test("guest leave during scan keeps the cleared map", () => {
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

  const first = {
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
  assert.notEqual(setPartyAnchorMap(party.partyId, first), null);

  const cleared = {
    version: 2,
    anchors: [],
    roomDimensions: { width: 2, height: 3, depth: 4 },
  };
  assert.notEqual(setPartyAnchorMap(party.partyId, cleared), null);

  assert.equal(leaveParty(party.partyId, joined.playerId, joined.token), true);
  assert.equal(getPlayerByToken(joined.token), null);

  const stored = getParty(party.partyId);
  assert.ok(stored);
  assert.equal(stored.phase, "scan");
  assert.equal(stored.players.length, 1);
  assert.equal(stored.hostId, party.hostPlayer.id);
  assert.equal(stored.anchorMapVersion, 2);
  assert.deepEqual(stored.anchorMap, cleared);
  assert.deepEqual(getPartyAnchorMap(party.partyId), cleared);
  assert.equal(getPartyAnchorMap(party.partyId).anchors.length, 0);
  assert.equal(stored.players[0].id, party.hostPlayer.id);
  assert.equal(stored.players[0].isHost, true);
  assert.equal(stored.players[0].token, party.hostPlayer.token);
  assert.equal(isHost(party.partyId, party.hostPlayer.id), true);
  assert.equal(isHost(party.partyId, joined.playerId), false);
  assert.equal(getPlayerByToken(party.hostPlayer.token), party.hostPlayer.id);
});
