import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { createParty, joinParty, getParty } from "../dist/rooms.js";

test("guest front camera opt-in stays private from public room", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const joined = joinParty({ partyId: party.partyId, playerName: "Two", frontCameraOptIn: true });
  assert.equal(joined.ok, true);
  assert.equal(typeof joined.token, "string");

  assert.equal(joined.room.players.length, 2);
  for (const player of joined.room.players) {
    assert.equal(player.frontCameraOptIn, undefined);
    assert.equal(player.token, undefined);
  }

  assert.equal(joined.room.players.some((p) => p.id === party.hostPlayer.id), true);
  assert.equal(joined.room.players.some((p) => p.id === joined.playerId), true);

  const stored = getParty(party.partyId);
  assert.equal(stored.players.length, 2);
  assert.equal(stored.phase, "lobby");

  const storedGuest = stored.players.find((p) => p.id === joined.playerId);
  assert.equal(storedGuest.frontCameraOptIn, true);
  assert.equal(storedGuest.token, joined.token);

  const storedHost = stored.players.find((p) => p.id === party.hostPlayer.id);
  assert.equal(storedHost.frontCameraOptIn, false);
  assert.equal(storedHost.token, party.hostPlayer.token);
});
