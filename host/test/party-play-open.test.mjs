import test from "node:test";
import assert from "node:assert/strict";

import {
  createParty,
  setPartyAnchorMap,
  setPartyPhase,
  getParty,
  canEnterPlay,
} from "../dist/rooms.js";

test("canEnterPlay accepts all five anchor types and setPartyPhase('play') opens the party", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const types = ["door", "window", "mirror", "vent", "corner"];
  const anchors = types.map((type) => ({
    id: type,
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

  assert.equal(canEnterPlay(anchorMap).ok, true);

  const stored = setPartyAnchorMap(party.partyId, anchorMap);
  assert.notEqual(stored, null);
  assert.equal(stored.anchorMapVersion, 1);

  const playing = setPartyPhase(party.partyId, "play");
  assert.notEqual(playing, null);
  assert.equal(playing.phase, "play");

  assert.equal(getParty(party.partyId).phase, "play");
  assert.equal(getParty(party.partyId).players.length, 1);
  assert.equal(getParty(party.partyId).anchorMapVersion, 1);
});
