import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { createParty, joinParty, getParty, isHost } from "../dist/rooms.js";

test("party join with host name keeps distinct guest identity", () => {
  const party = createParty("Host", false);
  assert(party.ok === true, `createParty ok: ${party.ok}`);

  const joined = joinParty({
    partyId: party.partyId,
    playerName: "Host",
    frontCameraOptIn: false,
  });
  assert(joined.ok === true, `joinParty ok: ${joined.ok}`);

  assert.notStrictEqual(joined.playerId, party.hostPlayer.id);
  assert.notStrictEqual(joined.token, party.hostPlayer.token);

  assert.strictEqual(
    joined.room.players.length,
    2,
    `joined players length: ${joined.room.players.length}`,
  );
  for (const player of joined.room.players) {
    assert.strictEqual(player.token, undefined, `public player token: ${player.token}`);
    assert.strictEqual(
      player.frontCameraOptIn,
      undefined,
      `public player frontCameraOptIn: ${player.frontCameraOptIn}`,
    );
  }

  const stored = getParty(party.partyId);
  assert(stored, "stored party exists");
  assert.strictEqual(stored.players.length, 2, `stored players length: ${stored.players.length}`);
  assert.strictEqual(stored.phase, "lobby");
  assert.strictEqual(stored.hostId, party.hostPlayer.id);

  const storedHost = stored.players.find((p) => p.id === party.hostPlayer.id);
  assert(storedHost, "stored host player exists");
  assert.strictEqual(storedHost.name, "Host");
  assert.strictEqual(storedHost.isHost, true);
  assert.strictEqual(storedHost.token, party.hostPlayer.token);

  const storedGuest = stored.players.find((p) => p.id === joined.playerId);
  assert(storedGuest, "stored guest player exists");
  assert.strictEqual(storedGuest.name, "Host");
  assert.strictEqual(storedGuest.isHost, false);
  assert.strictEqual(storedGuest.token, joined.token);

  assert.strictEqual(isHost(party.partyId, party.hostPlayer.id), true);
  assert.strictEqual(isHost(party.partyId, joined.playerId), false);
});
