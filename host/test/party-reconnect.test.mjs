import test from "node:test";
import assert from "node:assert/strict";
import { createParty, reconnectParty, getParty } from "../dist/rooms.js";

test("host can reconnect to their party", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);
  assert.ok(party.hostPlayer.id);
  assert.ok(party.hostPlayer.token);

  const again = reconnectParty({
    partyId: party.partyId,
    token: party.hostPlayer.token,
  });

  assert.equal(again.ok, true);
  assert.equal(again.playerId, party.hostPlayer.id);

  assert.equal(again.room.players.length, 1);
  const player = again.room.players[0];
  assert.equal(player.token, undefined);
  assert.equal(player.frontCameraOptIn, undefined);
  assert.equal(again.room.phase, "lobby");

  assert.equal(again.privateView.playerId, party.hostPlayer.id);
  assert.equal(again.privateView.isHost, true);
  assert.equal(again.privateView.phase, "lobby");
  assert.equal(again.privateView.otherPlayers.length, 0);

  assert.equal(getParty(party.partyId).players.length, 1);
});
