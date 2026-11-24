import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { createParty, joinParty, getParty } from "../dist/rooms.js";

test("joining one party does not affect another", () => {
  const partyA = createParty("HostA", false);
  assert.strictEqual(partyA.ok, true, "partyA createParty ok should be true");

  const partyB = createParty("HostB", false);
  assert.strictEqual(partyB.ok, true, "partyB createParty ok should be true");
  assert.notStrictEqual(partyA.partyId, partyB.partyId, "party ids should differ");

  assert.strictEqual(getParty(partyA.partyId).players.length, 1, "partyA should start with 1 player");
  assert.strictEqual(getParty(partyB.partyId).players.length, 1, "partyB should start with 1 player");

  const joined = joinParty({
    partyId: partyA.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.strictEqual(joined.ok, true, "joinParty ok should be true");

  assert.strictEqual(joined.room.players.length, 2, "joined room should have 2 players");
  for (const player of joined.room.players) {
    assert.strictEqual(player.token, undefined, "public player token should be undefined");
    assert.strictEqual(player.frontCameraOptIn, undefined, "public player frontCameraOptIn should be undefined");
    assert.notStrictEqual(player.id, partyB.hostPlayer.id, "public player id should not equal partyB host id");
  }

  assert.strictEqual(getParty(partyA.partyId).players.length, 2, "partyA should now have 2 players");
  assert.strictEqual(getParty(partyA.partyId).phase, "lobby", "partyA phase should be lobby");
  assert.strictEqual(getParty(partyA.partyId).hostId, partyA.hostPlayer.id, "partyA hostId should be its host");

  assert.strictEqual(getParty(partyB.partyId).players.length, 1, "partyB should still have 1 player");
  assert.strictEqual(getParty(partyB.partyId).phase, "lobby", "partyB phase should be lobby");
  assert.strictEqual(getParty(partyB.partyId).hostId, partyB.hostPlayer.id, "partyB hostId should be its host");
  assert.strictEqual(getParty(partyB.partyId).players[0].id, partyB.hostPlayer.id, "partyB's only player should be its host");
});
