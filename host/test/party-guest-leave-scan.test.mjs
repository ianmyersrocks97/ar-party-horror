import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import {
  createParty,
  joinParty,
  setPartyPhase,
  leaveParty,
  getParty,
  isHost,
  getPlayerByToken,
} from "../dist/rooms.js";

test("guest leave during scan keeps phase scan and the original host", () => {
  const party = createParty("Host", false);
  assert.strictEqual(party.ok, true, "createParty ok should be true");

  const joined = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.strictEqual(joined.ok, true, "guest join should be ok");

  assert.notStrictEqual(
    setPartyPhase(party.partyId, "scan"),
    null,
    "setPartyPhase scan should not be null",
  );

  assert.strictEqual(
    leaveParty(party.partyId, joined.playerId, joined.token),
    true,
    "leaveParty by guest should return true",
  );

  assert.strictEqual(
    getPlayerByToken(joined.token),
    null,
    "guest token should be revoked",
  );

  const stored = getParty(party.partyId);
  assert.ok(stored, "party should still exist");

  assert.strictEqual(stored.phase, "scan", "phase stays scan after guest leave");
  assert.strictEqual(stored.players.length, 1, "one player remains");
  assert.strictEqual(stored.hostId, party.hostPlayer.id, "original host stays host");
  assert.strictEqual(stored.anchorMapVersion, 0, "anchorMapVersion stays 0");
  assert.deepEqual(
    stored.anchorMap,
    { version: 0, anchors: [] },
    "anchorMap seed stays intact",
  );

  assert.strictEqual(stored.players[0].id, party.hostPlayer.id, "remaining player is the host");
  assert.strictEqual(stored.players[0].isHost, true, "remaining player is host");
  assert.strictEqual(stored.players[0].token, party.hostPlayer.token, "host keeps its token");

  assert.strictEqual(isHost(party.partyId, party.hostPlayer.id), true, "original host is host");
  assert.strictEqual(isHost(party.partyId, joined.playerId), false, "left guest is not host");

  assert.strictEqual(
    getPlayerByToken(party.hostPlayer.token),
    party.hostPlayer.id,
    "host token maps to host playerId",
  );
});
