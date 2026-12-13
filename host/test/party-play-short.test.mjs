import test from "node:test";
import { strict as assert } from "node:assert";
import {
  createParty,
  setPartyAnchorMap,
  setPartyPhase,
  getParty,
  canEnterPlay,
} from "../dist/rooms.js";

test("play phase blocked when only four anchors tagged", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const anchors = [
    { id: "anchor-door", name: "door", type: "door", position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
    { id: "anchor-window", name: "window", type: "window", position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
    { id: "anchor-mirror", name: "mirror", type: "mirror", position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
    { id: "anchor-vent", name: "vent", type: "vent", position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
  ];

  const anchorMap = {
    version: 1,
    anchors,
    roomDimensions: { width: 1, height: 1, depth: 1 },
  };

  assert.equal(canEnterPlay(anchorMap).ok, false);
  assert.equal(canEnterPlay(anchorMap).code, "INSUFFICIENT_ANCHORS");

  const stored = setPartyAnchorMap(party.partyId, anchorMap);
  assert.notEqual(stored, null);
  assert.equal(stored.anchorMapVersion, 1);

  assert.equal(setPartyPhase(party.partyId, "play"), null);

  const room = getParty(party.partyId);
  assert.equal(room.phase, "lobby");
  assert.equal(room.players.length, 1);
  assert.equal(room.anchorMapVersion, 1);
});
