import test from "node:test";
import { strict as assert } from "node:assert";
import {
  createParty,
  setPartyAnchorMap,
  setPartyPhase,
  getParty,
  canEnterPlay,
} from "../dist/rooms.js";

test("setPartyPhase('play') rejects a stored anchor map missing anchor types", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const anchors = ["a1", "a2", "a3", "a4", "a5"].map((id) => ({
    id,
    type: "door",
    name: "door",
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
  }));

  const anchorMap = {
    version: 1,
    anchors,
    roomDimensions: { width: 1, height: 1, depth: 1 },
  };

  assert.equal(canEnterPlay(anchorMap).ok, false);
  assert.equal(canEnterPlay(anchorMap).code, "MISSING_ANCHOR_TYPES");

  const stored = setPartyAnchorMap(party.partyId, anchorMap);
  assert.notEqual(stored, null);
  assert.equal(stored.anchorMapVersion, 1);

  assert.equal(setPartyPhase(party.partyId, "play"), null);

  assert.equal(getParty(party.partyId).phase, "lobby");
  assert.equal(getParty(party.partyId).players.length, 1);
  assert.equal(getParty(party.partyId).anchorMapVersion, 1);
});
