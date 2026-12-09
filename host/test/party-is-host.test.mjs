import { test } from "node:test";
import { strict as assert } from "node:assert/strict";

import { createParty, joinParty, isHost, getParty } from "../dist/rooms.js";

test("isHost identifies only the host of the given party", () => {
  const partyA = createParty("HostA", false);
  assert.strictEqual(partyA.ok, true, `partyA ok: ${JSON.stringify(partyA.ok)}`);

  const joined = joinParty({
    partyId: partyA.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.strictEqual(joined.ok, true, `joined ok: ${JSON.stringify(joined.ok)}`);

  const partyB = createParty("HostB", false);
  assert.strictEqual(partyB.ok, true, `partyB ok: ${JSON.stringify(partyB.ok)}`);
  assert.notStrictEqual(partyA.partyId, partyB.partyId, "party ids differ");

  assert.strictEqual(isHost(partyA.partyId, partyA.hostPlayer.id), true, "host of A");
  assert.strictEqual(isHost(partyA.partyId, joined.playerId), false, "guest of A");
  assert.strictEqual(
    isHost(partyA.partyId, "00000000-0000-4000-8000-000000000001"),
    false,
    "unknown player id"
  );
  assert.strictEqual(isHost(partyB.partyId, partyA.hostPlayer.id), false, "host of A checked against B");

  const roomA = getParty(partyA.partyId);
  const roomB = getParty(partyB.partyId);
  assert.strictEqual(roomA.players.length, 2, `partyA players: ${roomA.players.length}`);
  assert.strictEqual(roomB.players.length, 1, `partyB players: ${roomB.players.length}`);
});
