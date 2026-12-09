import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  joinParty,
  setPartyPhase,
  reconnectParty,
  getParty,
} from "../dist/rooms.js";

test("the host can reconnect during scan", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const joined = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.equal(joined.ok, true);

  assert.notEqual(setPartyPhase(party.partyId, "scan"), null);

  const room = getParty(party.partyId);
  assert.equal(room.phase, "scan");
  assert.equal(room.players.length, 2);
  assert.equal(room.hostId, party.hostPlayer.id);
  assert.equal(room.anchorMapVersion, 0);
  assert.deepEqual(room.anchorMap, { version: 0, anchors: [] });

  const again = reconnectParty({
    partyId: party.partyId,
    token: party.hostPlayer.token,
  });

  assert.equal(again.ok, true);
  assert.equal(again.playerId, party.hostPlayer.id);

  assert.equal(again.privateView.phase, "scan");
  assert.equal(again.privateView.isHost, true);
  assert.equal(again.privateView.playerId, party.hostPlayer.id);
  assert.equal(again.privateView.anchorMapVersion, 0);
  assert.deepEqual(again.privateView.visibleAnchors, []);

  assert.equal(again.privateView.otherPlayers.length, 1);
  const other = again.privateView.otherPlayers[0];
  assert.equal(other.id, joined.playerId);
  assert.equal(other.isHost, false);
  assert.equal(other.token, undefined);
  assert.equal(other.frontCameraOptIn, undefined);

  assert.equal(again.room.phase, "scan");
  assert.equal(again.room.players.length, 2);

  for (const player of again.room.players) {
    assert.equal(player.token, undefined);
    assert.equal(player.frontCameraOptIn, undefined);
  }

  const final = getParty(party.partyId);
  assert.equal(final.phase, "scan");
  assert.equal(final.players.length, 2);
  assert.equal(final.hostId, party.hostPlayer.id);
});
