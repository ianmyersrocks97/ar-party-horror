import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  setPartyPhase,
  leaveParty,
  getPlayerToken,
  getPlayerByToken,
} from "../dist/rooms.js";

test("token lookup forgets a deleted scan party", () => {
  const partyA = createParty("HostA", false);
  assert.equal(partyA.ok, true);

  assert.notEqual(setPartyPhase(partyA.partyId, "scan"), null);

  const partyB = createParty("HostB", false);
  assert.equal(partyB.ok, true);
  assert.notEqual(partyB.partyId, partyA.partyId);

  assert.equal(getPlayerToken(partyA.hostPlayer.id), partyA.hostPlayer.token);
  assert.equal(getPlayerByToken(partyA.hostPlayer.token), partyA.hostPlayer.id);

  assert.equal(
    leaveParty(partyA.partyId, partyA.hostPlayer.id, partyA.hostPlayer.token),
    true,
  );

  assert.equal(getPlayerToken(partyA.hostPlayer.id), undefined);
  assert.equal(getPlayerByToken(partyA.hostPlayer.token), null);

  assert.equal(getPlayerToken(partyB.hostPlayer.id), partyB.hostPlayer.token);
  assert.equal(getPlayerByToken(partyB.hostPlayer.token), partyB.hostPlayer.id);
});
