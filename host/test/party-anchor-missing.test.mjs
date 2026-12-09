import test from "node:test";
import assert from "node:assert/strict";

import {
  createParty,
  setPartyAnchorMap,
  getPartyAnchorMap,
  getParty,
} from "../dist/rooms.js";

test("anchor map calls on a missing party id are null and do not create a room", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const missingId = "00000000-0000-4000-8000-000000000099";
  assert.notEqual(missingId, party.partyId);

  const stub = {
    version: 1,
    anchors: [],
    roomDimensions: { width: 1, height: 1, depth: 1 },
  };

  assert.equal(setPartyAnchorMap(missingId, stub), null);
  assert.equal(getPartyAnchorMap(missingId), null);
  assert.equal(getParty(missingId), undefined);

  assert.deepEqual(getPartyAnchorMap(party.partyId), { version: 0, anchors: [] });

  const existing = getParty(party.partyId);
  assert.equal(existing.phase, "lobby");
  assert.equal(existing.players.length, 1);
  assert.deepEqual(existing.anchorMap, { version: 0, anchors: [] });
  assert.equal(existing.anchorMapVersion, 0);
});
