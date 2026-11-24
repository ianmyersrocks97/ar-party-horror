import test from "node:test";
import assert from "node:assert/strict";

import {
  createParty,
  joinParty,
  setPlayerReady,
  leaveParty,
  getParty,
} from "../dist/rooms.js";

test("guest readiness, leave, and host-only allReady", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const two = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.equal(two.ok, true);

  const three = joinParty({
    partyId: party.partyId,
    playerName: "Three",
    frontCameraOptIn: false,
  });
  assert.equal(three.ok, true);

  const onlyTwo = setPlayerReady(party.partyId, two.playerId, two.token, true);
  assert.equal(onlyTwo.ok, true);
  assert.equal(onlyTwo.allReady, false);

  assert.equal(leaveParty(party.partyId, three.playerId, three.token), true);

  const remaining = getParty(party.partyId).players;
  assert.equal(remaining.length, 2);
  const remainingIds = remaining.map((p) => p.id);
  assert.ok(remainingIds.includes(party.hostPlayer.id));
  assert.ok(remainingIds.includes(two.playerId));

  const after = setPlayerReady(party.partyId, two.playerId, two.token, true);
  assert.equal(after.ok, true);
  assert.equal(after.allReady, true);

  assert.equal(getParty(party.partyId).players.length, 2);
});
