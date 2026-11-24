import test from "node:test";
import assert from "node:assert/strict";

import {
  createParty,
  joinParty,
  setPlayerReady,
  leaveParty,
  getParty,
  isHost,
} from "../dist/rooms.js";

test("guest promotion: first remaining guest becomes host and ready counts only non-host players", () => {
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

  const onlyTwo = setPlayerReady(
    party.partyId,
    two.playerId,
    two.token,
    true,
  );
  assert.equal(onlyTwo.ok, true);
  assert.equal(onlyTwo.allReady, false);

  assert.equal(
    leaveParty(party.partyId, party.hostPlayer.id, party.hostPlayer.token),
    true,
  );

  const stored = getParty(party.partyId);
  assert.equal(stored.players.length, 2);
  assert.equal(stored.phase, "lobby");
  assert.equal(stored.hostId, two.playerId);

  assert.equal(isHost(party.partyId, two.playerId), true);
  assert.equal(isHost(party.partyId, three.playerId), false);

  const hostReady = setPlayerReady(
    party.partyId,
    two.playerId,
    two.token,
    true,
  );
  assert.equal(hostReady.ok, true);
  assert.equal(hostReady.allReady, false);

  const guestReady = setPlayerReady(
    party.partyId,
    three.playerId,
    three.token,
    true,
  );
  assert.equal(guestReady.ok, true);
  assert.equal(guestReady.allReady, true);
});
