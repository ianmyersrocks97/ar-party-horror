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

test("guest leave after ended keeps phase ended and original host", () => {
  const party = createParty("Host", false);
  assert.strictEqual(party.ok, true, "createParty ok should be true");

  const joined = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.strictEqual(joined.ok, true, "guest join should be ok");

  const anchors = ["door", "window", "mirror", "vent", "corner"].map((type) => ({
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

  const inEnded = setPartyPhase(party.partyId, "ended");
  assert.notStrictEqual(inEnded, null, "setPartyPhase to ended should return the room");
  assert.strictEqual(getParty(party.partyId).phase, "ended", "phase is ended before leave");

  const left = leaveParty(party.partyId, joined.playerId, joined.token);
  assert.strictEqual(left, true, "leaveParty by guest should return true");

  assert.strictEqual(
    getPlayerByToken(joined.token),
    null,
    "guest token should be revoked",
  );

  const stored = getParty(party.partyId);
  assert.ok(stored, "party should still exist");
  assert.strictEqual(stored.phase, "ended", "phase stays ended after guest leave");
  assert.strictEqual(stored.players.length, 1, "one player remains");
  assert.strictEqual(stored.hostId, party.hostPlayer.id, "original host stays host");
  assert.strictEqual(stored.anchorMapVersion, 1, "anchor map version is preserved");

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
