import test from "node:test";
import assert from "node:assert/strict";

import {
  createParty,
  leaveParty,
  getParty,
  getPartyAnchorMap,
  findPartyByPlayer,
} from "../dist/rooms.js";

test("last player leaving deletes the party room", () => {
  const party = createParty("Host", false);

  assert.equal(party.ok, true);
  assert.ok(party.hostPlayer, "hostPlayer is missing");
  if (!party.hostPlayer.token) {
    console.error("Missing hostPlayer.token. Keys:", Object.keys(party));
    console.error("hostPlayer keys:", Object.keys(party.hostPlayer ?? {}));
  }
  assert.ok(party.hostPlayer.id, "hostPlayer.id is missing");
  assert.ok(party.hostPlayer.token, "hostPlayer.token is missing");

  const badToken = "00000000-0000-0000-0000-000000000000";
  assert.equal(
    leaveParty(party.partyId, party.hostPlayer.id, badToken),
    false,
  );

  const afterBadToken = getParty(party.partyId);
  assert.ok(afterBadToken, "party should still exist after a rejected leave");
  assert.equal(afterBadToken.players.length, 1);

  assert.equal(
    leaveParty(party.partyId, party.hostPlayer.id, party.hostPlayer.token),
    true,
  );

  assert.equal(getParty(party.partyId), undefined);
  assert.equal(getPartyAnchorMap(party.partyId), null);
  assert.equal(findPartyByPlayer(party.hostPlayer.id), undefined);

  assert.equal(
    leaveParty(party.partyId, party.hostPlayer.id, party.hostPlayer.token),
    false,
  );
});
