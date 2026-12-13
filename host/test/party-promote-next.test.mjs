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

test("party promotes the next guest when the promoted host leaves", () => {
  const party = createParty("Host", false);
  assert.strictEqual(party.ok, true, "createParty ok should be true");

  const two = joinParty({ partyId: party.partyId, playerName: "Two", frontCameraOptIn: false });
  assert.strictEqual(two.ok, true, "second join should be ok");

  const three = joinParty({ partyId: party.partyId, playerName: "Three", frontCameraOptIn: false });
  assert.strictEqual(three.ok, true, "third join should be ok");

  assert.strictEqual(
    leaveParty(party.partyId, party.hostPlayer.id, party.hostPlayer.token),
    true,
    "original host leave should return true",
  );

  assert.strictEqual(
    leaveParty(party.partyId, two.playerId, two.token),
    true,
    "promoted host leave should return true",
  );

  assert.strictEqual(
    getPlayerByToken(party.hostPlayer.token),
    null,
    "original host token should be revoked",
  );
  assert.strictEqual(getPlayerByToken(two.token), null, "two token should be revoked");

  const stored = getParty(party.partyId);
  assert.ok(stored, "party should still exist");
  assert.strictEqual(stored.players.length, 1, "one player remains");
  assert.strictEqual(stored.phase, "lobby", "phase stays lobby");
  assert.strictEqual(stored.hostId, three.playerId, "last remaining guest becomes host");

  assert.strictEqual(stored.players[0].id, three.playerId, "three is first remaining player");
  assert.strictEqual(stored.players[0].isHost, true, "three is host");
  assert.strictEqual(stored.players[0].token, three.token, "three keeps its token");

  assert.strictEqual(isHost(party.partyId, three.playerId), true, "three is host");
  assert.strictEqual(isHost(party.partyId, two.playerId), false, "two is not host");

  assert.strictEqual(
    getPlayerByToken(three.token),
    three.playerId,
    "three token maps to three playerId",
  );
});
