import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { createParty, getParty } from "../dist/rooms.js";

test("host front camera opt-in stays private from public room", () => {
  const party = createParty("Host", true);
  assert.equal(party.ok, true);

  assert.equal(party.hostPlayer.frontCameraOptIn, true);
  assert.equal(typeof party.hostPlayer.token, "string");

  assert.equal(party.room.players.length, 1);
  assert.equal(party.room.players[0].id, party.hostPlayer.id);

  assert.equal(party.room.players[0].frontCameraOptIn, undefined);
  assert.equal(party.room.players[0].token, undefined);

  assert.equal(getParty(party.partyId).players.length, 1);
  assert.equal(getParty(party.partyId).players[0].frontCameraOptIn, true);
  assert.equal(getParty(party.partyId).players[0].token, party.hostPlayer.token);
  assert.equal(getParty(party.partyId).phase, "lobby");
});
