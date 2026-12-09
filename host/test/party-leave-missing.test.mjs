import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  leaveParty,
  getParty,
  getPlayerByToken,
} from "../dist/rooms.js";

test("leaveParty with a valid token but missing party id returns false and does not revoke the token", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const missingId = "00000000-0000-4000-8000-000000000099";
  assert.notEqual(missingId, party.partyId);

  assert.equal(
    leaveParty(missingId, party.hostPlayer.id, party.hostPlayer.token),
    false
  );

  assert.equal(getParty(party.partyId).players.length, 1);
  assert.equal(
    getPlayerByToken(party.hostPlayer.token),
    party.hostPlayer.id
  );

  assert.equal(
    leaveParty(party.partyId, party.hostPlayer.id, party.hostPlayer.token),
    true
  );

  assert.equal(getParty(party.partyId), undefined);
  assert.equal(getParty(missingId), undefined);
});
