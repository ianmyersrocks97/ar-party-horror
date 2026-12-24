import test from "node:test";
import assert from "node:assert/strict";

import {
  createParty,
  joinParty,
  leaveParty,
  getPlayerByToken,
  getPlayerToken,
  getParty,
} from "../dist/rooms.js";

test("leaveParty revokes the leaving guest's token but keeps the host", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const joined = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.equal(joined.ok, true);

  const guestId = joined.playerId;
  const guestToken = joined.token;

  assert.equal(getPlayerByToken(guestToken), guestId);

  const left = leaveParty(party.partyId, guestId, guestToken);
  assert.equal(left, true);

  assert.equal(getPlayerByToken(guestToken), null);
  assert.equal(getPlayerToken(guestId), undefined);

  assert.equal(getPlayerByToken(party.hostPlayer.token), party.hostPlayer.id);
  assert.equal(getPlayerToken(party.hostPlayer.id), party.hostPlayer.token);

  const room = getParty(party.partyId);
  assert.equal(room.players.length, 1);
  assert.equal(room.players[0].id, party.hostPlayer.id);
});
