import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import {
  createParty,
  joinParty,
  getPlayerByToken,
  getPlayerToken,
  getParty,
} from "../dist/rooms.js";

test("player token lookups resolve both directions without changing the party", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const joined = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.equal(joined.ok, true);

  assert.equal(getPlayerByToken(party.hostPlayer.token), party.hostPlayer.id);
  assert.equal(getPlayerByToken(joined.token), joined.playerId);

  assert.equal(
    getPlayerByToken("00000000-0000-0000-0000-000000000000"),
    null
  );

  assert.equal(getPlayerToken(party.hostPlayer.id), party.hostPlayer.token);
  assert.equal(getPlayerToken(joined.playerId), joined.token);

  assert.equal(
    getPlayerToken("00000000-0000-4000-8000-000000000001"),
    undefined
  );

  assert.equal(getParty(party.partyId).players.length, 2);
});
