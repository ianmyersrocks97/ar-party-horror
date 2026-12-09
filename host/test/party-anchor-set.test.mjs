import test from "node:test";
import assert from "node:assert/strict";

import {
  createParty,
  setPartyAnchorMap,
  getPartyAnchorMap,
  getParty,
} from "../dist/rooms.js";

test("setPartyAnchorMap stores the anchor map on a real party", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  assert.deepEqual(getPartyAnchorMap(party.partyId), { version: 0, anchors: [] });
  assert.equal(getParty(party.partyId).anchorMapVersion, 0);

  const stub = {
    version: 1,
    anchors: [],
    roomDimensions: { width: 1, height: 1, depth: 1 },
  };

  const stored = setPartyAnchorMap(party.partyId, stub);
  assert.notEqual(stored, null);
  assert.equal(stored.anchorMapVersion, 1);

  assert.deepEqual(getPartyAnchorMap(party.partyId), stub);

  assert.equal(getParty(party.partyId).phase, "lobby");
  assert.equal(getParty(party.partyId).players.length, 1);
  assert.equal(getParty(party.partyId).anchorMapVersion, 1);

  const missingId = "00000000-0000-4000-8000-000000000099";
  assert.equal(setPartyAnchorMap(missingId, stub), null);
  assert.equal(getParty(missingId), undefined);
});
