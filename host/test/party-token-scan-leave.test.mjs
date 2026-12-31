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

test("token lookup drops a guest who leaves scan", () => {
  const party = createParty("Host", false);
  assert.strictEqual(party.ok, true);

  const joined = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.strictEqual(joined.ok, true);

  assert.notStrictEqual(party.hostPlayer.id, joined.playerId);

  assert.notStrictEqual(setPartyPhase(party.partyId, "scan"), null);

  assert.strictEqual(getPlayerToken(party.hostPlayer.id), party.hostPlayer.token);
  assert.strictEqual(getPlayerToken(joined.playerId), joined.token);
  assert.strictEqual(getPlayerByToken(party.hostPlayer.token), party.hostPlayer.id);
  assert.strictEqual(getPlayerByToken(joined.token), joined.playerId);

  assert.strictEqual(leaveParty(party.partyId, joined.playerId, joined.token), true);

  assert.strictEqual(getPlayerToken(joined.playerId), undefined);
  assert.strictEqual(getPlayerByToken(joined.token), null);

  assert.strictEqual(getPlayerToken(party.hostPlayer.id), party.hostPlayer.token);
  assert.strictEqual(getPlayerByToken(party.hostPlayer.token), party.hostPlayer.id);

  const stored = getParty(party.partyId);
  assert.strictEqual(stored.phase, "scan");
  assert.strictEqual(stored.players.length, 1);
  assert.strictEqual(stored.hostId, party.hostPlayer.id);
  assert.strictEqual(stored.players[0].id, party.hostPlayer.id);
  assert.strictEqual(stored.players[0].token, party.hostPlayer.token);
});
