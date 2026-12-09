import test from "node:test";
import assert from "node:assert/strict";

import {
  createParty,
  setPartyAnchorMap,
  setPartyPhase,
  getParty,
  getPartyAnchorMap,
} from "../dist/rooms.js";

test("setPartyPhase('play') changes only the named party", () => {
  const partyA = createParty("HostA", false);
  assert.equal(partyA.ok, true);

  const partyB = createParty("HostB", false);
  assert.equal(partyB.ok, true);
  assert.notEqual(partyA.partyId, partyB.partyId);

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

  assert.notEqual(setPartyAnchorMap(partyA.partyId, anchorMap), null);

  const playing = setPartyPhase(partyA.partyId, "play");
  assert.notEqual(playing, null);
  assert.equal(playing.phase, "play");

  assert.equal(getParty(partyA.partyId).phase, "play");
  assert.equal(getParty(partyA.partyId).players.length, 1);
  assert.equal(getParty(partyA.partyId).anchorMapVersion, 1);

  assert.equal(getParty(partyB.partyId).phase, "lobby");
  assert.equal(getParty(partyB.partyId).players.length, 1);
  assert.equal(getParty(partyB.partyId).anchorMapVersion, 0);
  assert.equal(getParty(partyB.partyId).hostId, partyB.hostPlayer.id);

  assert.deepEqual(getPartyAnchorMap(partyB.partyId), { version: 0, anchors: [] });
});
