import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  setPartyPhase,
  leaveParty,
  findPartyByPlayer,
} from "../dist/rooms.js";

test("find forgets a deleted scan party", () => {
  const partyA = createParty("HostA", false);
  assert.strictEqual(partyA.ok, true);

  assert.notStrictEqual(setPartyPhase(partyA.partyId, "scan"), null);

  const partyB = createParty("HostB", false);
  assert.strictEqual(partyB.ok, true);
  assert.notStrictEqual(partyB.partyId, partyA.partyId);

  assert.strictEqual(
    leaveParty(partyA.partyId, partyA.hostPlayer.id, partyA.hostPlayer.token),
    true,
  );

  assert.strictEqual(findPartyByPlayer(partyA.hostPlayer.id), undefined);

  const foundB = findPartyByPlayer(partyB.hostPlayer.id);
  assert.strictEqual(foundB.id, partyB.partyId);
  assert.strictEqual(foundB.phase, "lobby");
  assert.strictEqual(foundB.anchorMapVersion, 0);
  assert.deepStrictEqual(foundB.anchorMap, { version: 0, anchors: [] });
  assert.strictEqual(foundB.players.length, 1);
  assert.strictEqual(foundB.hostId, partyB.hostPlayer.id);
  assert.strictEqual(foundB.players[0].token, partyB.hostPlayer.token);
});
