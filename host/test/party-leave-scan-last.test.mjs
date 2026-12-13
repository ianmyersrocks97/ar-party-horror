import test from "node:test";
import assert from "node:assert/strict";

import {
  createParty,
  setPartyPhase,
  leaveParty,
  getParty,
  getPartyAnchorMap,
  reconnectParty,
  isHost,
  getPlayerByToken,
} from "../dist/rooms.js";

test("the last player leaving scan deletes that party only", () => {
  const partyA = createParty("Host", false);
  assert.strictEqual(partyA.ok, true, "createParty partyA ok should be true");

  const inScan = setPartyPhase(partyA.partyId, "scan");
  assert.notStrictEqual(inScan, null, "setPartyPhase scan should not be null");

  const partyB = createParty("Other", false);
  assert.strictEqual(partyB.ok, true, "createParty partyB ok should be true");

  const partyAId = partyA.partyId;
  const hostAId = partyA.hostPlayer.id;
  const hostAToken = partyA.hostPlayer.token;

  assert.strictEqual(
    leaveParty(partyAId, hostAId, hostAToken),
    true,
    "leaveParty by the last player should return true",
  );

  assert.strictEqual(getParty(partyAId), undefined, "deleted party should be undefined");

  const again = reconnectParty({ partyId: partyAId, token: hostAToken });
  assert.strictEqual(again.ok, false, "reconnect to a deleted party should fail");
  assert.strictEqual(again.error, "Party not found", "error should be Party not found");

  assert.strictEqual(isHost(partyAId, hostAId), false, "old host should not be host");
  assert.strictEqual(getPlayerByToken(hostAToken), null, "leaver token should no longer map");
  assert.strictEqual(getPartyAnchorMap(partyAId), null, "deleted party anchorMap should be null");

  const kept = getParty(partyB.partyId);
  assert.ok(kept, "the other party should still exist");
  assert.strictEqual(kept.phase, "lobby", "other party stays in lobby");
  assert.strictEqual(kept.players.length, 1, "other party keeps its single player");
  assert.strictEqual(kept.hostId, partyB.hostPlayer.id, "other party host is unchanged");
  assert.strictEqual(kept.anchorMapVersion, 0, "other party anchorMapVersion stays 0");
  assert.deepEqual(
    kept.anchorMap,
    { version: 0, anchors: [] },
    "other party anchorMap seed is intact",
  );

  assert.strictEqual(
    getPlayerByToken(partyB.hostPlayer.token),
    partyB.hostPlayer.id,
    "other party token still maps to its host",
  );
});
