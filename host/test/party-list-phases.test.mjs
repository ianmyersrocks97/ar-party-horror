import { test } from "node:test";
import { strict as assert } from "node:assert/strict";

import {
  createParty,
  setPartyAnchorMap,
  setPartyPhase,
  getAllParties,
} from "../dist/rooms.js";

test("getAllParties lists a play party and a lobby party with their own phase", () => {
  const partyA = createParty("HostA", false);
  assert.equal(partyA.ok, true);

  const anchorTypes = ["door", "window", "mirror", "vent", "corner"];
  const anchors = anchorTypes.map((type) => ({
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

  assert.notEqual(setPartyAnchorMap(partyA.partyId, anchorMap), null);
  assert.notEqual(setPartyPhase(partyA.partyId, "play"), null);

  const partyB = createParty("HostB", false);
  assert.equal(partyB.ok, true);
  assert.notEqual(partyA.partyId, partyB.partyId);

  const listed = getAllParties();

  const entryA = listed.find((room) => room.id === partyA.partyId);
  assert.equal(entryA.phase, "play");
  assert.equal(entryA.players.length, 1);

  const entryB = listed.find((room) => room.id === partyB.partyId);
  assert.equal(entryB.phase, "lobby");
  assert.equal(entryB.players.length, 1);
});
