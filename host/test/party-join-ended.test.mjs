import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { createParty, setPartyPhase, joinParty, getParty } from "../dist/rooms.js";

test("party join rejected after party ended", () => {
  const party = createParty("Host", false);
  assert.strictEqual(party.ok, true, `createParty ok: ${party.ok}`);
  assert.strictEqual(
    getParty(party.partyId).phase,
    "lobby",
    `phase: ${getParty(party.partyId).phase}`,
  );

  const ended = setPartyPhase(party.partyId, "ended");
  assert.notStrictEqual(ended, null, "setPartyPhase ended returned null");
  assert.strictEqual(
    getParty(party.partyId).phase,
    "ended",
    `phase: ${getParty(party.partyId).phase}`,
  );

  const joined = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.strictEqual(joined.ok, false, `joined ok: ${joined.ok}`);
  assert.strictEqual(
    joined.error,
    "Party already in progress",
    `joined error: ${joined.error}`,
  );

  assert.strictEqual(
    getParty(party.partyId).players.length,
    1,
    `players length: ${getParty(party.partyId).players.length}`,
  );
  assert.strictEqual(
    getParty(party.partyId).phase,
    "ended",
    `final phase: ${getParty(party.partyId).phase}`,
  );
});
