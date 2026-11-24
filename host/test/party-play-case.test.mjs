import { test } from "node:test";
import assert from "node:assert/strict";

import {
  createParty,
  setPartyAnchorMap,
  setPartyPhase,
  getParty,
  canEnterPlay,
} from "../dist/rooms.js";

test("canEnterPlay matches anchor types exactly ('Door' is not 'door')", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const anchors = ["Door", "window", "mirror", "vent", "corner"].map((type, i) => ({
    id: `00000000-0000-4000-8000-00000000010${i}`,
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

  assert.equal(canEnterPlay(anchorMap).ok, false);
  assert.equal(canEnterPlay(anchorMap).code, "MISSING_ANCHOR_TYPES");

  const stored = setPartyAnchorMap(party.partyId, anchorMap);
  assert.notEqual(stored, null);

  assert.equal(setPartyPhase(party.partyId, "play"), null);

  assert.equal(getParty(party.partyId).phase, "lobby");
  assert.equal(getParty(party.partyId).players.length, 1);
  assert.equal(getParty(party.partyId).anchorMap.anchors.length, 5);
});
