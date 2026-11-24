import { test } from "node:test";
import assert from "node:assert/strict";

import {
  createParty,
  setPartyAnchorMap,
  setPartyPhase,
  getParty,
  canEnterPlay,
} from "../dist/rooms.js";

test("five anchors missing corner (closet instead) blocks play", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const anchors = ["door", "window", "mirror", "vent", "closet"].map((type, i) => ({
    id: `00000000-0000-4000-8000-00000000000${i}`,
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

  assert.equal(anchors.length, 5);

  const verdict = canEnterPlay(anchorMap);
  assert.equal(verdict.ok, false);
  assert.equal(verdict.code, "MISSING_ANCHOR_TYPES");

  const stored = setPartyAnchorMap(party.partyId, anchorMap);
  assert.notEqual(stored, null);
  assert.equal(stored.anchorMapVersion, 1);

  const phaseResult = setPartyPhase(party.partyId, "play");
  assert.equal(phaseResult, null);

  const room = getParty(party.partyId);
  assert.equal(room.phase, "lobby");
  assert.equal(room.players.length, 1);
  assert.equal(room.anchorMap.anchors.length, 5);
});
