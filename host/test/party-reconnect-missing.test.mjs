import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  leaveParty,
  reconnectParty,
  getParty,
} from "../dist/rooms.js";

test("reconnectParty fails when party no longer exists", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const partyId = party.partyId;
  const hostId = party.hostPlayer.id;
  const hostToken = party.hostPlayer.token;

  const left = leaveParty(partyId, hostId, hostToken);
  assert.equal(left, true);

  assert.equal(getParty(partyId), undefined);

  const again = reconnectParty({ partyId, token: hostToken });
  assert.equal(again.ok, false);
  assert.equal(again.error, "Party not found");

  assert.equal(getParty(partyId), undefined);
});
