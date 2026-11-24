import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import {
  createParty,
  setPartyAnchorMap,
  setPartyPhase,
  getParty,
  getPartyAnchorMap,
} from "../dist/rooms.js";

test("setPartyPhase to ended from play keeps anchors", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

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

  assert.notEqual(setPartyAnchorMap(party.partyId, anchorMap), null);

  assert.notEqual(setPartyPhase(party.partyId, "play"), null);
  assert.equal(getParty(party.partyId).phase, "play");

  const ended = setPartyPhase(party.partyId, "ended");
  assert.notEqual(ended, null);
  assert.equal(ended.phase, "ended");

  const room = getParty(party.partyId);
  assert.equal(room.phase, "ended");
  assert.equal(room.players.length, 1);
  assert.equal(room.anchorMapVersion, 1);
  assert.equal(room.hostId, party.hostPlayer.id);

  assert.deepEqual(getPartyAnchorMap(party.partyId), anchorMap);
});
