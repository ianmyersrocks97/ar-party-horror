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

test("guest ready counts, then promoted host ready does not", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const two = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.equal(two.ok, true);

  const ready = setPlayerReady(party.partyId, two.playerId, two.token, true);
  assert.equal(ready.ok, true);
  assert.equal(ready.allReady, true);

  assert.equal(
    leaveParty(party.partyId, party.hostPlayer.id, party.hostPlayer.token),
    true,
  );

  const stored = getParty(party.partyId);
  assert.equal(stored.players.length, 1);
  assert.equal(stored.phase, "lobby");
  assert.equal(stored.hostId, two.playerId);

  assert.equal(isHost(party.partyId, two.playerId), true);

  const after = setPlayerReady(party.partyId, two.playerId, two.token, true);
  assert.equal(after.ok, true);
  assert.equal(after.allReady, false);
});
