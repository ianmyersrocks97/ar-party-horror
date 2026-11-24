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

test("find follows the host promoted during scan", () => {
  const partyA = createParty("HostA", false);
  assert.strictEqual(partyA.ok, true);

  const joined = joinParty({
    partyId: partyA.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.strictEqual(joined.ok, true);
  assert.notStrictEqual(partyA.hostPlayer.id, joined.playerId);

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
    leaveParty(partyA.partyId, partyA.hostPlayer.id, partyA.hostPlayer.token),
    true,
  );

  assert.strictEqual(findPartyByPlayer(partyA.hostPlayer.id), undefined);

  const found = findPartyByPlayer(joined.playerId);
  assert.strictEqual(found.id, partyA.partyId);
  assert.strictEqual(found.phase, "scan");
  assert.strictEqual(found.anchorMapVersion, 1);
  assert.deepStrictEqual(found.anchorMap, anchorMap);
  assert.strictEqual(found.players.length, 1);
  assert.strictEqual(found.hostId, joined.playerId);
  assert.strictEqual(found.players[0].id, joined.playerId);
  assert.strictEqual(found.players[0].isHost, true);
  assert.strictEqual(found.players[0].token, joined.token);

  const foundB = findPartyByPlayer(partyB.hostPlayer.id);
  assert.strictEqual(foundB.id, partyB.partyId);
  assert.strictEqual(foundB.phase, "lobby");
  assert.strictEqual(foundB.anchorMapVersion, 0);
});
