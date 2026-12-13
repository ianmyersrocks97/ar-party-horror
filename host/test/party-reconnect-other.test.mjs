import test from "node:test";
import assert from "node:assert/strict";

import { createParty, reconnectParty, getParty } from "../dist/rooms.js";

test("reconnectParty rejects a live token from another party and leaves both parties unchanged", () => {
  const partyA = createParty("HostA", false);
  assert.equal(partyA.ok, true);

  const partyB = createParty("HostB", false);
  assert.equal(partyB.ok, true);

  assert.notEqual(partyA.partyId, partyB.partyId);

  const crossed = reconnectParty({
    partyId: partyB.partyId,
    token: partyA.hostPlayer.token,
  });

  assert.equal(crossed.ok, false);
  assert.equal(crossed.error, "Player not in party");

  assert.equal(getParty(partyA.partyId).players.length, 1);
  assert.equal(getParty(partyB.partyId).players.length, 1);

  const home = reconnectParty({
    partyId: partyA.partyId,
    token: partyA.hostPlayer.token,
  });

  assert.equal(home.ok, true);
  assert.equal(home.playerId, partyA.hostPlayer.id);
});
