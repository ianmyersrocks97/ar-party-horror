import test from "node:test";
import assert from "node:assert/strict";
import { createParty, joinParty, setPlayerReady, getParty } from "../dist/rooms.js";

test("setPlayerReady rejects a bad token without changing state", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const joined = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.equal(joined.ok, true);

  const bad = setPlayerReady(
    party.partyId,
    joined.playerId,
    "00000000-0000-0000-0000-000000000000",
    true,
  );
  assert.equal(bad.ok, false);
  assert.equal(bad.error, "Invalid token");
  assert.equal(bad.allReady, undefined);

  assert.equal(getParty(party.partyId).players.length, 2);

  const good = setPlayerReady(party.partyId, joined.playerId, joined.token, true);
  assert.equal(good.ok, true);
  assert.equal(good.allReady, true);
});
