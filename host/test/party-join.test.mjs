import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { createParty, joinParty } from "../dist/rooms.js";

test("party join", () => {
  const created = createParty("Host", false);
  assert(created.ok === true, `createParty ok: ${created.ok}`);
  assert(typeof created.partyId === "string", `partyId type: ${typeof created.partyId}`);
  assert(created.partyId.length > 0, `partyId length: ${created.partyId.length}`);

  const joined = joinParty({
    partyId: created.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert(joined.ok === true, `joinParty ok: ${joined.ok}`);
  assert(typeof joined.playerId === "string", `playerId type: ${typeof joined.playerId}`);
  assert(joined.playerId.length > 0, `playerId length: ${joined.playerId.length}`);
  assert(typeof joined.token === "string", `token type: ${typeof joined.token}`);
  assert(joined.token.length > 0, `token length: ${joined.token.length}`);
  assert.strictEqual(joined.room.players.length, 2, `players length: ${joined.room.players.length}`);
});