import { test } from "node:test";
import assert from "node:assert/strict";

import {
  createParty,
  joinParty,
  setPlayerReady,
  getParty,
} from "../dist/rooms.js";

test("a live token cannot ready the other player", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const joined = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.equal(joined.ok, true);

  const guestWithHostToken = setPlayerReady(
    party.partyId,
    joined.playerId,
    party.hostPlayer.token,
    true,
  );
  assert.equal(guestWithHostToken.ok, false);
  assert.equal(guestWithHostToken.error, "Invalid token");
  assert.equal(guestWithHostToken.allReady, undefined);

  const hostWithGuestToken = setPlayerReady(
    party.partyId,
    party.hostPlayer.id,
    joined.token,
    true,
  );
  assert.equal(hostWithGuestToken.ok, false);
  assert.equal(hostWithGuestToken.error, "Invalid token");
  assert.equal(hostWithGuestToken.allReady, undefined);

  const afterMismatch = getParty(party.partyId);
  assert.equal(afterMismatch.players.length, 2);
  assert.equal(afterMismatch.phase, "lobby");
  assert.equal(afterMismatch.hostId, party.hostPlayer.id);

  const guestReady = setPlayerReady(
    party.partyId,
    joined.playerId,
    joined.token,
    true,
  );
  assert.equal(guestReady.ok, true);
  assert.equal(guestReady.allReady, true);

  const finalParty = getParty(party.partyId);
  assert.equal(finalParty.hostId, party.hostPlayer.id);
  assert.equal(finalParty.players.length, 2);
});
