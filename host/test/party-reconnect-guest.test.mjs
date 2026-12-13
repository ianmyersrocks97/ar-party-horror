import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  joinParty,
  reconnectParty,
  getParty,
} from "../dist/rooms.js";

test("guest can reconnect to their party", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const joined = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.equal(joined.ok, true);
  assert.ok(joined.playerId);
  assert.ok(joined.token);

  const again = reconnectParty({
    partyId: party.partyId,
    token: joined.token,
  });

  assert.equal(again.ok, true);
  assert.equal(again.playerId, joined.playerId);

  assert.equal(again.room.players.length, 2);
  for (const player of again.room.players) {
    assert.equal(player.token, undefined);
    assert.equal(player.frontCameraOptIn, undefined);
  }
  assert.equal(again.room.phase, "lobby");

  assert.equal(again.privateView.playerId, joined.playerId);
  assert.equal(again.privateView.isHost, false);
  assert.equal(again.privateView.phase, "lobby");
  assert.equal(again.privateView.otherPlayers.length, 1);

  const other = again.privateView.otherPlayers[0];
  assert.equal(other.id, party.hostPlayer.id);
  assert.equal(other.token, undefined);
  assert.equal(other.frontCameraOptIn, undefined);

  assert.equal(getParty(party.partyId).players.length, 2);
});
