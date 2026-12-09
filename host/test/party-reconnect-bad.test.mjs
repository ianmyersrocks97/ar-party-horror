import test from "node:test";
import assert from "node:assert/strict";

import { createParty, reconnectParty, getParty } from "../dist/rooms.js";

test("reconnectParty rejects a bad token and leaves the party unchanged", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const bad = reconnectParty({
    partyId: party.partyId,
    token: "00000000-0000-0000-0000-000000000000",
  });

  assert.equal(bad.ok, false);
  assert.equal(bad.error, "Invalid or expired token");
  assert.equal(getParty(party.partyId).players.length, 1);

  const again = reconnectParty({
    partyId: party.partyId,
    token: party.hostPlayer.token,
  });
  assert.equal(again.ok, true);
  assert.equal(again.playerId, party.hostPlayer.id);
});
