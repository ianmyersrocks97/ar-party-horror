import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  leaveParty,
  getParty,
  reconnectParty,
} from "../dist/rooms.js";

test("a deleted party hides a bad reconnect token", () => {
  const partyA = createParty("Host", false);
  assert.equal(partyA.ok, true);

  const partyId = partyA.partyId;
  const hostId = partyA.hostPlayer.id;
  const hostToken = partyA.hostPlayer.token;

  assert.equal(leaveParty(partyId, hostId, hostToken), true);
  assert.equal(getParty(partyId), undefined);

  const bad = reconnectParty({
    partyId,
    token: "00000000-0000-0000-0000-000000000000",
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, "Party not found");

  const partyB = createParty("Other", false);
  assert.equal(partyB.ok, true);

  const again = reconnectParty({
    partyId: partyB.partyId,
    token: partyB.hostPlayer.token,
  });
  assert.equal(again.ok, true);
  assert.equal(again.playerId, partyB.hostPlayer.id);
  assert.equal(again.privateView.phase, "lobby");
  assert.equal(again.privateView.isHost, true);

  const room = getParty(partyB.partyId);
  assert.equal(room.phase, "lobby");
  assert.equal(room.players.length, 1);
  assert.equal(room.hostId, partyB.hostPlayer.id);
});
