import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { createParty, joinParty, setPlayerReady } from "../dist/rooms.js";

test("party ready host - host ready does not count toward allReady", () => {
  const party = createParty("Host", false);
  assert.strictEqual(party.ok, true, `createParty ok: ${party.ok}`);

  const hostOnly = setPlayerReady(party.partyId, party.hostPlayer.id, party.hostPlayer.token, true);
  assert.strictEqual(hostOnly.ok, true, `hostOnly ok: ${hostOnly.ok}`);
  assert.strictEqual(hostOnly.allReady, false, `hostOnly allReady: ${hostOnly.allReady}`);

  const joined = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.strictEqual(joined.ok, true, `joinParty ok: ${joined.ok}`);

  const hostAgain = setPlayerReady(party.partyId, party.hostPlayer.id, party.hostPlayer.token, true);
  assert.strictEqual(hostAgain.ok, true, `hostAgain ok: ${hostAgain.ok}`);
  assert.strictEqual(hostAgain.allReady, false, `hostAgain allReady: ${hostAgain.allReady}`);

  const guestReady = setPlayerReady(party.partyId, joined.playerId, joined.token, true);
  assert.strictEqual(guestReady.ok, true, `guestReady ok: ${guestReady.ok}`);
  assert.strictEqual(guestReady.allReady, true, `guestReady allReady: ${guestReady.allReady}`);

  const hostOff = setPlayerReady(party.partyId, party.hostPlayer.id, party.hostPlayer.token, false);
  assert.strictEqual(hostOff.ok, true, `hostOff ok: ${hostOff.ok}`);
  assert.strictEqual(hostOff.allReady, true, `hostOff allReady: ${hostOff.allReady}`);
});
