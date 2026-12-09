import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { createParty, joinParty, getParty } from "../dist/rooms.js";

test("party full at 8 players", () => {
  const party = createParty("Host", false);
  assert(party.ok === true, `createParty ok: ${party.ok}`);

  while (getParty(party.partyId).players.length < 8) {
    const currentLength = getParty(party.partyId).players.length;
    const joined = joinParty({
      partyId: party.partyId,
      playerName: `P${currentLength}`,
      frontCameraOptIn: false,
    });
    assert(joined.ok === true, `joinParty failed at ${currentLength}: ${joined.error}`);
  }

  assert.strictEqual(getParty(party.partyId).players.length, 8, `players length: ${getParty(party.partyId).players.length}`);

  const extra = joinParty({
    partyId: party.partyId,
    playerName: "Extra",
    frontCameraOptIn: false,
  });
  assert.strictEqual(extra.ok, false, `extra join ok: ${extra.ok}`);
  assert.strictEqual(extra.error, "Party full", `extra join error: ${extra.error}`);

  assert.strictEqual(getParty(party.partyId).players.length, 8, `players length after extra: ${getParty(party.partyId).players.length}`);
});
