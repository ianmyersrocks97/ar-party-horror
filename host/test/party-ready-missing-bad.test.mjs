import test from "node:test";
import assert from "node:assert/strict";

import {
  createParty,
  joinParty,
  leaveParty,
  getParty,
  setPlayerReady,
  getPlayerByToken,
} from "../dist/rooms.js";

test("a deleted party reports not found before the token", () => {
  const partyA = createParty("Host", false);
  assert.equal(partyA.ok, true);

  const partyAId = partyA.partyId;
  const partyAHostId = partyA.hostPlayer.id;
  const partyAHostToken = partyA.hostPlayer.token;

  assert.equal(leaveParty(partyAId, partyAHostId, partyAHostToken), true);
  assert.equal(getParty(partyAId), undefined);

  const bad = setPlayerReady(
    partyAId,
    partyAHostId,
    "00000000-0000-0000-0000-000000000000",
    true,
  );
  assert.equal(bad.ok, false);
  assert.equal(bad.error, "Party not found");
  assert.equal(bad.allReady, undefined);

  const partyB = createParty("Other", false);
  assert.equal(partyB.ok, true);

  const joined = joinParty({
    partyId: partyB.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.equal(joined.ok, true);

  const ready = setPlayerReady(partyB.partyId, joined.playerId, joined.token, true);
  assert.equal(ready.ok, true);
  assert.equal(ready.allReady, true);

  const roomB = getParty(partyB.partyId);
  assert.equal(roomB.players.length, 2);
  assert.equal(roomB.phase, "lobby");
  assert.equal(roomB.hostId, partyB.hostPlayer.id);

  assert.equal(getPlayerByToken(partyB.hostPlayer.token), partyB.hostPlayer.id);
});
