import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { createParty, joinParty, setPlayerReady } from "../dist/rooms.js";

test("party ready - setPlayerReady stores ready and computes allReady correctly", () => {
  const created = createParty("Host", false);
  assert(created.ok === true, `createParty ok: ${created.ok}`);
  const partyId = created.partyId;

  const joined = joinParty({
    partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert(joined.ok === true, `joinParty ok: ${joined.ok}`);

  // setPlayerReady with ready=false => ok true and allReady false (only 1 non-host, not ready)
  const r1 = setPlayerReady(partyId, joined.playerId, joined.token, false);
  assert.strictEqual(r1.ok, true, `setPlayerReady false ok: ${r1.ok}`);
  assert.strictEqual(r1.allReady, false, `setPlayerReady false allReady: ${r1.allReady}`);

  // setPlayerReady with ready=true => ok true and allReady true (only 1 non-host, now ready)
  const r2 = setPlayerReady(partyId, joined.playerId, joined.token, true);
  assert.strictEqual(r2.ok, true, `setPlayerReady true ok: ${r2.ok}`);
  assert.strictEqual(r2.allReady, true, `setPlayerReady true allReady: ${r2.allReady}`);

  // setPlayerReady with ready=false => ok true and allReady false (1 non-host, now not ready)
  const r3 = setPlayerReady(partyId, joined.playerId, joined.token, false);
  assert.strictEqual(r3.ok, true, `setPlayerReady false ok: ${r3.ok}`);
  assert.strictEqual(r3.allReady, false, `setPlayerReady false allReady: ${r3.allReady}`);

  // Invalid token should fail
  const r4 = setPlayerReady(partyId, joined.playerId, "00000000-0000-0000-0000-000000000000", true);
  assert.strictEqual(r4.ok, false, `setPlayerReady invalid token ok: ${r4.ok}`);
  // allReady should remain false (not modified on failure)
  assert.strictEqual(r4.allReady, undefined, `setPlayerReady invalid token allReady: ${r4.allReady}`);
});