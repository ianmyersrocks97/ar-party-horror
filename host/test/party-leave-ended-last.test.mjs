import test from "node:test";
import assert from "node:assert/strict";

import {
  createParty,
  setPartyAnchorMap,
  setPartyPhase,
  leaveParty,
  getParty,
  reconnectParty,
  isHost,
} from "../dist/rooms.js";

test("last player leaving during ended deletes the party room", () => {
  const party = createParty("Host", false);
  assert.strictEqual(party.ok, true, "createParty ok should be true");

  const partyId = party.partyId;
  const hostId = party.hostPlayer.id;
  const hostToken = party.hostPlayer.token;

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

  const withMap = setPartyAnchorMap(partyId, anchorMap);
  assert.notStrictEqual(withMap, null, "setPartyAnchorMap should return the room");

  const inPlay = setPartyPhase(partyId, "play");
  assert.notStrictEqual(inPlay, null, "setPartyPhase to play should return the room");

  const ended = setPartyPhase(partyId, "ended");
  assert.notStrictEqual(ended, null, "setPartyPhase to ended should return the room");
  assert.strictEqual(getParty(partyId).phase, "ended", "phase should be ended");

  const left = leaveParty(partyId, hostId, hostToken);
  assert.strictEqual(left, true, "leaveParty by the last player should return true");

  assert.strictEqual(getParty(partyId), undefined, "party should be deleted");

  const again = reconnectParty({ partyId, token: hostToken });
  assert.strictEqual(again.ok, false, "reconnect to a deleted party should fail");
  assert.strictEqual(again.error, "Party not found", "error should be Party not found");

  assert.strictEqual(isHost(partyId, hostId), false, "old host should not be host");
});
