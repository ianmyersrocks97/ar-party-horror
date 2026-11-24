import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import {
  createParty,
  joinParty,
  setPartyPhase,
  setPartyAnchorMap,
  leaveParty,
  getParty,
  getPartyAnchorMap,
  isHost,
  getPlayerByToken,
} from "../dist/rooms.js";

test("host leave during scan keeps the stored map and promotes the guest", () => {
  const party = createParty("Host", false);
  assert.strictEqual(party.ok, true, "createParty ok should be true");

  const joined = joinParty({ partyId: party.partyId, playerName: "Two", frontCameraOptIn: false });
  assert.strictEqual(joined.ok, true, "guest join should be ok");

  assert.notStrictEqual(
    setPartyPhase(party.partyId, "scan"),
    null,
    "setPartyPhase scan should not be null",
  );

  const anchorMap = {
    version: 1,
    anchors: [
      {
        id: "door-anchor",
        type: "door",
        name: "door",
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0, w: 1 },
      },
    ],
    roomDimensions: { width: 1, height: 1, depth: 1 },
  };

  assert.notStrictEqual(
    setPartyAnchorMap(party.partyId, anchorMap),
    null,
    "setPartyAnchorMap should not be null",
  );

  assert.strictEqual(
    leaveParty(party.partyId, party.hostPlayer.id, party.hostPlayer.token),
    true,
    "leaveParty by host should return true",
  );

  assert.strictEqual(
    getPlayerByToken(party.hostPlayer.token),
    null,
    "host token should be revoked",
  );

  const stored = getParty(party.partyId);
  assert.ok(stored, "party should still exist");

  assert.strictEqual(stored.phase, "scan", "phase stays scan");
  assert.strictEqual(stored.players.length, 1, "one player remains");
  assert.strictEqual(stored.hostId, joined.playerId, "remaining guest becomes host");
  assert.strictEqual(stored.anchorMapVersion, 1, "anchorMapVersion stays 1");
  assert.deepEqual(stored.anchorMap, anchorMap, "stored anchorMap survives host leave");

  assert.deepEqual(
    getPartyAnchorMap(party.partyId),
    anchorMap,
    "getPartyAnchorMap returns the stored anchorMap",
  );

  assert.strictEqual(stored.players[0].id, joined.playerId, "remaining player is the guest");
  assert.strictEqual(stored.players[0].isHost, true, "remaining guest is host");
  assert.strictEqual(stored.players[0].token, joined.token, "guest keeps its token");

  assert.strictEqual(isHost(party.partyId, joined.playerId), true, "guest is host");
  assert.strictEqual(isHost(party.partyId, party.hostPlayer.id), false, "old host is not host");

  assert.strictEqual(
    getPlayerByToken(joined.token),
    joined.playerId,
    "guest token maps to guest playerId",
  );
});
