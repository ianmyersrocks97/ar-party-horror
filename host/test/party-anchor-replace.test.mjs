import test from "node:test";
import assert from "node:assert/strict";

import {
  createParty,
  setPartyAnchorMap,
  getPartyAnchorMap,
  getParty,
} from "../dist/rooms.js";

test("setPartyAnchorMap replaces the stored anchor map", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const first = {
    version: 1,
    anchors: [],
    roomDimensions: { width: 1, height: 1, depth: 1 },
  };
  const second = {
    version: 2,
    anchors: [],
    roomDimensions: { width: 2, height: 3, depth: 4 },
  };

  const stored = setPartyAnchorMap(party.partyId, first);
  assert.notEqual(stored, null);

  const replaced = setPartyAnchorMap(party.partyId, second);
  assert.notEqual(replaced, null);
  assert.equal(replaced.anchorMapVersion, 2);

  assert.deepEqual(getPartyAnchorMap(party.partyId), second);
  assert.notDeepEqual(getPartyAnchorMap(party.partyId), first);

  assert.equal(getParty(party.partyId).phase, "lobby");
  assert.equal(getParty(party.partyId).players.length, 1);
  assert.equal(getParty(party.partyId).anchorMapVersion, 2);
});
