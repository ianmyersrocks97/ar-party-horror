import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  joinParty,
  leaveParty,
  findPartyByPlayer,
  getParty,
} from "../dist/rooms.js";

test("findPartyByPlayer locates current players and forgets a guest who left", () => {
  const partyA = createParty("HostA", false);
  assert.strictEqual(partyA.ok, true);

  const joined = joinParty({
    partyId: partyA.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.strictEqual(joined.ok, true);

  assert.strictEqual(findPartyByPlayer(partyA.hostPlayer.id).id, partyA.partyId);
  assert.strictEqual(findPartyByPlayer(joined.playerId).id, partyA.partyId);
  assert.strictEqual(
    findPartyByPlayer("00000000-0000-4000-8000-000000000001"),
    undefined
  );

  const partyB = createParty("HostB", false);
  assert.strictEqual(partyB.ok, true);
  assert.notStrictEqual(partyB.partyId, partyA.partyId);

  assert.strictEqual(findPartyByPlayer(partyB.hostPlayer.id).id, partyB.partyId);
  assert.strictEqual(findPartyByPlayer(partyA.hostPlayer.id).id, partyA.partyId);

  assert.strictEqual(
    leaveParty(partyA.partyId, joined.playerId, joined.token),
    true
  );
  assert.strictEqual(findPartyByPlayer(joined.playerId), undefined);
  assert.strictEqual(findPartyByPlayer(partyA.hostPlayer.id).id, partyA.partyId);
  assert.strictEqual(getParty(partyA.partyId).players.length, 1);
  assert.strictEqual(getParty(partyB.partyId).players.length, 1);
});
