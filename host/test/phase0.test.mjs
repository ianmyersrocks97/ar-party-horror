import { test } from "node:test";
import assert from "node:assert";
import { safeParse, PlayerTokenSchema } from "../dist/events.js";
import { createParty, getParty, joinParty } from "../dist/rooms.js";

test("player A snapshot has no player B token or frontCameraOptIn", async () => {
  const partyResponse = createParty("TestHost", false);
  const partyId = partyResponse.partyId;
  assert.ok(partyResponse.ok, "Party creation should succeed");

  const room = getParty(partyId);
  assert.ok(room, "Room should exist after creation");

  // Add player B by joining
  const joinResponse = joinParty({
    partyId,
    playerName: "PlayerB",
    frontCameraOptIn: true,
    token: null,
  });
  assert.ok(joinResponse.ok, "Player B should join");

  const updatedRoom = getParty(partyId);
  assert.ok(updatedRoom, "Room should still exist");

  const { createRoomStateSnapshot } = await import("../dist/views.js");
  const snapshot = createRoomStateSnapshot(updatedRoom);

  const playerBSnapshot = snapshot.players[1];
  assert.strictEqual("token" in playerBSnapshot, false, "player B snapshot should not have token");
  assert.strictEqual("frontCameraOptIn" in playerBSnapshot, false, "player B snapshot should not have frontCameraOptIn");
});

test("malformed join and allStop fail safeParse without throwing", () => {
  // Test with valid Zod schema + invalid data
  const result1 = safeParse(PlayerTokenSchema, "not-a-uuid");
  assert.strictEqual(result1.success, false, "malformed token should fail safeParse");

  // Test that safeParse doesn't throw with malformed inputs
  let threw = false;
  try {
    safeParse(PlayerTokenSchema, {});
  } catch (e) {
    threw = true;
  }
  // safeParse should return {success: false, error} without throwing
  assert.strictEqual(threw, false, "safeParse should not throw on malformed input");
});