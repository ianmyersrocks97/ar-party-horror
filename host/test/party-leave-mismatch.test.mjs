import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  joinParty,
  leaveParty,
  getParty,
  isHost,
  getPlayerByToken,
} from "../dist/rooms.js";

test("a live token cannot remove the other player", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const joined = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.equal(joined.ok, true);

  const guestIdWithHostToken = leaveParty(
    party.partyId,
    joined.playerId,
    party.hostPlayer.token
  );
  assert.equal(guestIdWithHostToken, false);

  const hostIdWithGuestToken = leaveParty(
    party.partyId,
    party.hostPlayer.id,
    joined.token
  );
  assert.equal(hostIdWithGuestToken, false);

  const afterCrossedLeaves = getParty(party.partyId);
  assert.equal(afterCrossedLeaves.players.length, 2);
  assert.equal(afterCrossedLeaves.phase, "lobby");
  assert.equal(afterCrossedLeaves.hostId, party.hostPlayer.id);

  assert.equal(getPlayerByToken(party.hostPlayer.token), party.hostPlayer.id);
  assert.equal(getPlayerByToken(joined.token), joined.playerId);

  assert.equal(
    leaveParty(party.partyId, joined.playerId, joined.token),
    true
  );

  assert.equal(getPlayerByToken(joined.token), null);

  const stored = getParty(party.partyId);
  assert.equal(stored.players.length, 1);
  assert.equal(stored.phase, "lobby");
  assert.equal(stored.hostId, party.hostPlayer.id);

  assert.equal(stored.players[0].id, party.hostPlayer.id);
  assert.equal(stored.players[0].token, party.hostPlayer.token);

  assert.equal(isHost(party.partyId, party.hostPlayer.id), true);
  assert.equal(isHost(party.partyId, joined.playerId), false);

  assert.equal(getPlayerByToken(party.hostPlayer.token), party.hostPlayer.id);
});
