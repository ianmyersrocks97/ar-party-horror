import { test } from "node:test";
import { strict as assert } from "node:assert/strict";

import { createParty, leaveParty, isHost, getParty } from "../dist/rooms.js";

test("isHost is false for the old host after the only player leaves", () => {
  const party = createParty("Host", false);
  assert.strictEqual(party.ok, true, `createParty ok: ${JSON.stringify(party.ok)}`);

  assert.strictEqual(isHost(party.partyId, party.hostPlayer.id), true, "host before leaving");

  const left = leaveParty(party.partyId, party.hostPlayer.id, party.hostPlayer.token);
  assert.strictEqual(left, true, `leaveParty: ${JSON.stringify(left)}`);

  assert.strictEqual(getParty(party.partyId), undefined, "party is gone");

  assert.strictEqual(isHost(party.partyId, party.hostPlayer.id), false, "old host after leaving");
});
