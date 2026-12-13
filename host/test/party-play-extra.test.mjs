import test from "node:test";
import { strict as assert } from "node:assert";
import {
  createParty,
  setPartyAnchorMap,
  setPartyPhase,
  getParty,
  canEnterPlay,
} from "../dist/rooms.js";

test("canEnterPlay allows six anchors with all required types and setPartyPhase('play') enters play", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const base = (id, type, name) => ({
    id,
    type,
    name,
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
  });

  const anchors = [
    base("door-1", "door", "door"),
    base("window-1", "window", "window"),
    base("mirror-1", "mirror", "mirror"),
    base("vent-1", "vent", "vent"),
    base("corner-1", "corner", "corner"),
    base("door-2", "door", "door"),
  ];

  const anchorMap = {
    version: 1,
    anchors,
    roomDimensions: { width: 1, height: 1, depth: 1 },
  };

  assert.equal(anchors.length, 6);

  assert.equal(canEnterPlay(anchorMap).ok, true);

  const stored = setPartyAnchorMap(party.partyId, anchorMap);
  assert.notEqual(stored, null);
  assert.equal(stored.anchorMapVersion, 1);
  assert.equal(stored.anchorMap.anchors.length, 6);

  const playing = setPartyPhase(party.partyId, "play");
  assert.notEqual(playing, null);
  assert.equal(playing.phase, "play");

  assert.equal(getParty(party.partyId).phase, "play");
  assert.equal(getParty(party.partyId).players.length, 1);
  assert.equal(getParty(party.partyId).anchorMap.anchors.length, 6);
});
