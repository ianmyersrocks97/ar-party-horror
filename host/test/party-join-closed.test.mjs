import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { createParty, joinParty, setPartyPhase, getParty } from "../dist/rooms.js";

test("party join closed after leaving lobby", () => {
  const party = createParty("Host", false);
  assert(party.ok === true, `createParty ok: ${party.ok}`);

  const first = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert(first.ok === true, `first join ok: ${first.ok}`);
  assert(typeof first.playerId === "string", `first playerId type: ${typeof first.playerId}`);
  assert(first.playerId.length > 0, `first playerId length: ${first.playerId.length}`);

  const moved = setPartyPhase(party.partyId, "scan");
  assert(moved !== null, `setPartyPhase scan returned null`);
  assert.strictEqual(
    getParty(party.partyId).phase,
    "scan",
    `phase: ${getParty(party.partyId).phase}`,
  );

  const second = joinParty({
    partyId: party.partyId,
    playerName: "Three",
    frontCameraOptIn: false,
  });
  assert.strictEqual(second.ok, false, `second join ok: ${second.ok}`);
  assert.strictEqual(second.error, "Party already in progress", `second error: ${second.error}`);

  assert.strictEqual(
    getParty(party.partyId).players.length,
    2,
    `players length: ${getParty(party.partyId).players.length}`,
  );
});
