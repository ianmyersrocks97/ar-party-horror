import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { createParty, joinParty, setPlayerReady, getParty } from "../dist/rooms.js";

test("party ready both - allReady requires every guest ready", () => {
  const party = createParty("Host", false);
  assert.strictEqual(party.ok, true, `createParty ok: ${party.ok}`);

  const two = joinParty({ partyId: party.partyId, playerName: "Two", frontCameraOptIn: false });
  assert.strictEqual(two.ok, true, `joinParty Two ok: ${two.ok}`);

  const three = joinParty({ partyId: party.partyId, playerName: "Three", frontCameraOptIn: false });
  assert.strictEqual(three.ok, true, `joinParty Three ok: ${three.ok}`);

  assert.notStrictEqual(two.playerId, three.playerId, "player ids should differ");

  const onlyTwo = setPlayerReady(party.partyId, two.playerId, two.token, true);
  assert.strictEqual(onlyTwo.ok, true, `setPlayerReady Two ok: ${onlyTwo.ok}`);
  assert.strictEqual(onlyTwo.allReady, false, `one ready guest is not all-ready: ${onlyTwo.allReady}`);

  const both = setPlayerReady(party.partyId, three.playerId, three.token, true);
  assert.strictEqual(both.ok, true, `setPlayerReady Three ok: ${both.ok}`);
  assert.strictEqual(both.allReady, true, `all guests ready is all-ready: ${both.allReady}`);

  const twoOff = setPlayerReady(party.partyId, two.playerId, two.token, false);
  assert.strictEqual(twoOff.ok, true, `setPlayerReady Two off ok: ${twoOff.ok}`);
  assert.strictEqual(twoOff.allReady, false, `one guest not ready is not all-ready: ${twoOff.allReady}`);

  const current = getParty(party.partyId);
  assert.strictEqual(current.players.length, 3, `players length: ${current.players.length}`);
});
