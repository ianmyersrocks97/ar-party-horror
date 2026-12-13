import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  setPartyAnchorMap,
  getPartyAnchorMap,
  getParty,
} from "../dist/rooms.js";

test("setPartyAnchorMap changes only the named party", () => {
  const partyA = createParty("HostA", false);
  assert.equal(partyA.ok, true);

  const partyB = createParty("HostB", false);
  assert.equal(partyB.ok, true);
  assert.notEqual(partyA.partyId, partyB.partyId);

  const stub = {
    version: 1,
    anchors: [],
    roomDimensions: { width: 2, height: 3, depth: 4 },
  };

  const stored = setPartyAnchorMap(partyA.partyId, stub);
  assert.notEqual(stored, null);
  assert.equal(stored.anchorMapVersion, 1);

  assert.deepEqual(getPartyAnchorMap(partyA.partyId), stub);
  assert.equal(getParty(partyA.partyId).anchorMapVersion, 1);
  assert.equal(getParty(partyA.partyId).phase, "lobby");
  assert.equal(getParty(partyA.partyId).players.length, 1);

  assert.deepEqual(getPartyAnchorMap(partyB.partyId), { version: 0, anchors: [] });
  assert.equal(getParty(partyB.partyId).anchorMapVersion, 0);
  assert.equal(getParty(partyB.partyId).phase, "lobby");
  assert.equal(getParty(partyB.partyId).players.length, 1);
});
