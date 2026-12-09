import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { createParty, leaveParty, getAllParties } from "../dist/rooms.js";

test("party list reflects created and left parties", () => {
  const hostA = createParty("HostA", false);
  const hostB = createParty("HostB", false);

  assert.equal(hostA.ok, true);
  assert.equal(hostB.ok, true);
  assert.equal(typeof hostA.hostPlayer.id, "string");
  assert.equal(typeof hostA.hostPlayer.token, "string");
  assert.equal(typeof hostB.hostPlayer.id, "string");
  assert.equal(typeof hostB.hostPlayer.token, "string");

  const ids = getAllParties().map((room) => room.id);
  assert.equal(ids.includes(hostA.partyId), true);
  assert.equal(ids.includes(hostB.partyId), true);

  const left = leaveParty(hostA.partyId, hostA.hostPlayer.id, hostA.hostPlayer.token);
  assert.equal(left, true);

  const after = getAllParties().map((room) => room.id);
  assert.equal(after.includes(hostA.partyId), false);
  assert.equal(after.includes(hostB.partyId), true);
});
