import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { createParty, leaveParty, getParty, getPlayerByToken } from "../dist/rooms.js";

test("leaveParty for a player of another party is rejected", () => {
  const partyA = createParty("HostA", false);
  assert.strictEqual(partyA.ok, true, "partyA createParty ok should be true");

  const partyB = createParty("HostB", false);
  assert.strictEqual(partyB.ok, true, "partyB createParty ok should be true");

  assert.notStrictEqual(partyA.partyId, partyB.partyId, "party ids should differ");

  const crossed = leaveParty(partyB.partyId, partyA.hostPlayer.id, partyA.hostPlayer.token);
  assert.strictEqual(crossed, false, "crossed leave should return false");

  const roomAAfterCross = getParty(partyA.partyId);
  const roomBAfterCross = getParty(partyB.partyId);
  assert.strictEqual(roomAAfterCross.players.length, 1, "partyA should still have 1 player");
  assert.strictEqual(roomBAfterCross.players.length, 1, "partyB should still have 1 player");

  assert.strictEqual(
    getPlayerByToken(partyA.hostPlayer.token),
    partyA.hostPlayer.id,
    "partyA host token should still validate to its player id"
  );

  const ownLeave = leaveParty(partyA.partyId, partyA.hostPlayer.id, partyA.hostPlayer.token);
  assert.strictEqual(ownLeave, true, "own-party leave should return true");

  assert.strictEqual(getParty(partyA.partyId), undefined, "partyA should be gone after last player leaves");
  assert.strictEqual(getParty(partyB.partyId).players.length, 1, "partyB should still have 1 player");
});
