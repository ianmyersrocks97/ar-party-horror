import test from "node:test";
import { strict as assert } from "node:assert";
import {
  createParty,
  setPartyPhase,
  getParty,
  getPartyAnchorMap,
  canEnterPlay,
} from "../dist/rooms.js";

test("play phase blocked when anchor map is unmapped", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const seeded = getPartyAnchorMap(party.partyId);
  assert.deepEqual(seeded, { version: 0, anchors: [] });

  assert.equal(canEnterPlay(seeded).ok, false);
  assert.equal(canEnterPlay(seeded).code, "INSUFFICIENT_ANCHORS");

  assert.equal(setPartyPhase(party.partyId, "play"), null);

  const room = getParty(party.partyId);
  assert.equal(room.phase, "lobby");
  assert.equal(room.players.length, 1);
  assert.equal(room.anchorMapVersion, 0);

  assert.deepEqual(getPartyAnchorMap(party.partyId), { version: 0, anchors: [] });
});
