import test from "node:test";
import assert from "node:assert/strict";
import { createParty, setPartyPhase, getParty } from "../dist/rooms.js";

test("setPartyPhase changes only the named party", () => {
  const partyA = createParty("HostA", false);
  assert.equal(partyA.ok, true);

  const partyB = createParty("HostB", false);
  assert.equal(partyB.ok, true);
  assert.notEqual(partyA.partyId, partyB.partyId);

  assert.equal(getParty(partyA.partyId).phase, "lobby");
  assert.equal(getParty(partyB.partyId).phase, "lobby");

  const moved = setPartyPhase(partyA.partyId, "scan");
  assert.notEqual(moved, null);
  assert.equal(moved.phase, "scan");

  assert.equal(getParty(partyA.partyId).phase, "scan");
  assert.equal(getParty(partyA.partyId).players.length, 1);

  assert.equal(getParty(partyB.partyId).phase, "lobby");
  assert.equal(getParty(partyB.partyId).players.length, 1);
});
