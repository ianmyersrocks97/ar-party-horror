import test from "node:test";
import assert from "node:assert/strict";

import {
  createParty,
  joinParty,
  setPartyPhase,
  leaveParty,
  getParty,
  getPlayerToken,
  getPlayerByToken,
} from "../dist/rooms.js";

test("token lookup follows the host promoted during scan", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const joined = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.equal(joined.ok, true);
  assert.notEqual(party.hostPlayer.id, joined.playerId);

  assert.notEqual(setPartyPhase(party.partyId, "scan"), null);

  assert.equal(getPlayerToken(party.hostPlayer.id), party.hostPlayer.token);
  assert.equal(getPlayerToken(joined.playerId), joined.token);
  assert.equal(getPlayerByToken(party.hostPlayer.token), party.hostPlayer.id);
  assert.equal(getPlayerByToken(joined.token), joined.playerId);

  assert.equal(
    leaveParty(party.partyId, party.hostPlayer.id, party.hostPlayer.token),
    true,
  );

  assert.equal(getPlayerToken(party.hostPlayer.id), undefined);
  assert.equal(getPlayerByToken(party.hostPlayer.token), null);
  assert.equal(getPlayerToken(joined.playerId), joined.token);
  assert.equal(getPlayerByToken(joined.token), joined.playerId);

  const stored = getParty(party.partyId);
  assert.equal(stored.phase, "scan");
  assert.equal(stored.players.length, 1);
  assert.equal(stored.hostId, joined.playerId);
  assert.equal(stored.players[0].token, joined.token);
});
