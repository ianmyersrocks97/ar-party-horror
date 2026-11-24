import test from "node:test";
import assert from "node:assert/strict";

import { createParty, setPartyPhase, getParty } from "../dist/rooms.js";

test("setPartyPhase returns null for a missing party and does not create or affect real parties", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);
  assert.equal(getParty(party.partyId).phase, "lobby");

  const missingId = "00000000-0000-4000-8000-000000000099";
  assert.notEqual(missingId, party.partyId);

  assert.equal(setPartyPhase(missingId, "scan"), null);

  assert.equal(getParty(missingId), undefined);

  const realParty = getParty(party.partyId);
  assert.equal(realParty.phase, "lobby");
  assert.equal(realParty.players.length, 1);
});
