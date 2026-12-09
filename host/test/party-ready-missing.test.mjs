import test from "node:test";
import assert from "node:assert/strict";

import { createParty, leaveParty, setPlayerReady, getParty } from "../dist/rooms.js";

test("setPlayerReady on a deleted party reports Party not found", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const { partyId } = party;
  const hostPlayerId = party.hostPlayer.id;
  const hostToken = party.hostPlayer.token;

  assert.equal(leaveParty(partyId, hostPlayerId, hostToken), true);
  assert.equal(getParty(partyId), undefined);

  const ready = setPlayerReady(partyId, hostPlayerId, hostToken, true);
  assert.equal(ready.ok, false);
  assert.equal(ready.error, "Party not found");
  assert.equal(ready.allReady, undefined);

  assert.equal(getParty(partyId), undefined);
});
