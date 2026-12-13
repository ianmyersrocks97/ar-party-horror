import { test } from "node:test";
import { strict as assert } from "node:assert/strict";

import { createParty, joinParty, leaveParty, getParty } from "../dist/rooms.js";

test("join missing party returns Party not found", () => {
  const party = createParty("Host", false);

  assert.equal(party.ok, true);
  assert.ok(party.hostPlayer.token, "hostPlayer.token is missing");

  assert.equal(
    leaveParty(party.partyId, party.hostPlayer.id, party.hostPlayer.token),
    true,
  );
  assert.equal(getParty(party.partyId), undefined);

  const joined = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });

  assert.equal(joined.ok, false);
  assert.equal(joined.error, "Party not found");

  assert.equal(getParty(party.partyId), undefined);
});
