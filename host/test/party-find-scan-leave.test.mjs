import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  joinParty,
  setPartyPhase,
  setPartyAnchorMap,
  leaveParty,
  findPartyByPlayer,
} from "../dist/rooms.js";

test("find forgets a guest who leaves scan", () => {
  const partyA = createParty("HostA", false);
  assert.strictEqual(partyA.ok, true);

  const joined = joinParty({
    partyId: partyA.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.strictEqual(joined.ok, true);

  assert.notStrictEqual(setPartyPhase(partyA.partyId, "scan"), null);

  const anchorMap = {
    version: 1,
    anchors: [
      {
        id: "window-anchor",
        type: "window",
        name: "window",
        position: { x: 1, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0, w: 1 },
      },
    ],
    roomDimensions: { width: 2, height: 3, depth: 4 },
  };

  assert.notStrictEqual(setPartyAnchorMap(partyA.partyId, anchorMap), null);

  const partyB = createParty("HostB", false);
  assert.strictEqual(partyB.ok, true);

  assert.strictEqual(
    leaveParty(partyA.partyId, joined.playerId, joined.token),
    true,
  );

  assert.strictEqual(findPartyByPlayer(joined.playerId), undefined);

  const foundHost = findPartyByPlayer(partyA.hostPlayer.id);
  assert.strictEqual(foundHost.id, partyA.partyId);
  assert.strictEqual(foundHost.phase, "scan");
  assert.strictEqual(foundHost.anchorMapVersion, 1);
  assert.deepStrictEqual(foundHost.anchorMap, anchorMap);
  assert.strictEqual(foundHost.players.length, 1);
  assert.strictEqual(foundHost.hostId, partyA.hostPlayer.id);
  assert.strictEqual(foundHost.players[0].id, partyA.hostPlayer.id);
  assert.strictEqual(foundHost.players[0].token, partyA.hostPlayer.token);

  const foundB = findPartyByPlayer(partyB.hostPlayer.id);
  assert.strictEqual(foundB.id, partyB.partyId);
  assert.strictEqual(foundB.phase, "lobby");
  assert.strictEqual(foundB.anchorMapVersion, 0);
});
