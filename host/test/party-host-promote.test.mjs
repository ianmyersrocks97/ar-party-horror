import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import {
  createParty,
  joinParty,
  leaveParty,
  getParty,
  isHost,
  getPlayerByToken,
} from "../dist/rooms.js";

test("party host leave promotes first remaining guest", () => {
  const party = createParty("Host", false);
  assert.strictEqual(party.ok, true, "createParty ok should be true");

  const two = joinParty({ partyId: party.partyId, playerName: "Two", frontCameraOptIn: false });
  assert.strictEqual(two.ok, true, "second join should be ok");

  const three = joinParty({ partyId: party.partyId, playerName: "Three", frontCameraOptIn: false });
  assert.strictEqual(three.ok, true, "third join should be ok");

  assert.notStrictEqual(party.hostPlayer.id, two.playerId, "host and two ids differ");
  assert.notStrictEqual(party.hostPlayer.id, three.playerId, "host and three ids differ");
  assert.notStrictEqual(two.playerId, three.playerId, "two and three ids differ");

  const left = leaveParty(party.partyId, party.hostPlayer.id, party.hostPlayer.token);
  assert.strictEqual(left, true, "leaveParty by host should return true");

  assert.strictEqual(
    getPlayerByToken(party.hostPlayer.token),
    null,
    "host token should be revoked",
  );

  const stored = getParty(party.partyId);
  assert.ok(stored, "party should still exist");
  assert.strictEqual(stored.players.length, 2, "two players remain");
  assert.strictEqual(stored.phase, "lobby", "phase stays lobby");
  assert.strictEqual(stored.hostId, two.playerId, "first remaining guest becomes host");

  const storedTwo = stored.players.find((p) => p.id === two.playerId);
  assert.ok(storedTwo, "two should be in storage");
  assert.strictEqual(storedTwo.isHost, true, "two is host");
  assert.strictEqual(storedTwo.token, two.token, "two keeps its token");

  const storedThree = stored.players.find((p) => p.id === three.playerId);
  assert.ok(storedThree, "three should be in storage");
  assert.strictEqual(storedThree.isHost, false, "three is not host");
  assert.strictEqual(storedThree.token, three.token, "three keeps its token");

  assert.strictEqual(
    stored.players.some((p) => p.id === party.hostPlayer.id),
    false,
    "old host is removed",
  );

  assert.strictEqual(isHost(party.partyId, two.playerId), true, "two is host");
  assert.strictEqual(isHost(party.partyId, three.playerId), false, "three is not host");
  assert.strictEqual(isHost(party.partyId, party.hostPlayer.id), false, "old host is not host");

  assert.strictEqual(
    getPlayerByToken(two.token),
    two.playerId,
    "two token maps to two playerId",
  );
});
