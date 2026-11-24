import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import {
  createParty,
  joinParty,
  setPartyAnchorMap,
  setPartyPhase,
  leaveParty,
  getParty,
  isHost,
  getPlayerByToken,
} from "../dist/rooms.js";

test("host leave during play keeps phase play and promotes guest", () => {
  const party = createParty("Host", false);
  assert.strictEqual(party.ok, true, "createParty ok should be true");

  const joined = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.strictEqual(joined.ok, true, "guest join should be ok");

  const anchors = [
    "door",
    "window",
    "mirror",
    "vent",
    "corner",
  ].map((type) => ({
    id: `anchor-${type}`,
    type,
    name: type,
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
  }));

  const anchorMap = {
    version: 1,
    anchors,
    roomDimensions: { width: 1, height: 1, depth: 1 },
  };

  const withMap = setPartyAnchorMap(party.partyId, anchorMap);
  assert.notStrictEqual(withMap, null, "setPartyAnchorMap should return the room");

  const inPlay = setPartyPhase(party.partyId, "play");
  assert.notStrictEqual(inPlay, null, "setPartyPhase to play should return the room");

  const left = leaveParty(
    party.partyId,
    party.hostPlayer.id,
    party.hostPlayer.token,
  );
  assert.strictEqual(left, true, "leaveParty by host should return true");

  assert.strictEqual(
    getPlayerByToken(party.hostPlayer.token),
    null,
    "host token should be revoked",
  );

  const stored = getParty(party.partyId);
  assert.ok(stored, "party should still exist");
  assert.strictEqual(stored.phase, "play", "phase stays play after host leave");
  assert.strictEqual(stored.players.length, 1, "one player remains");
  assert.strictEqual(stored.hostId, joined.playerId, "guest becomes host");
  assert.strictEqual(stored.anchorMapVersion, 1, "anchor map version is preserved");

  assert.strictEqual(stored.players[0].id, joined.playerId, "remaining player is the guest");
  assert.strictEqual(stored.players[0].isHost, true, "remaining player is host");
  assert.strictEqual(stored.players[0].token, joined.token, "remaining player keeps its token");

  assert.strictEqual(isHost(party.partyId, joined.playerId), true, "guest is host");
  assert.strictEqual(isHost(party.partyId, party.hostPlayer.id), false, "old host is not host");

  assert.strictEqual(
    getPlayerByToken(joined.token),
    joined.playerId,
    "guest token maps to guest playerId",
  );
});
