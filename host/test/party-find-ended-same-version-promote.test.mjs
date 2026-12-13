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

test("find follows the host promoted during ended after a same-version window replaces the door", () => {
  const partyA = createParty("HostA", false);
  assert.strictEqual(partyA.ok, true);

  const joined = joinParty({
    partyId: partyA.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.strictEqual(joined.ok, true);
  assert.notStrictEqual(joined.playerId, partyA.hostPlayer.id);

  assert.notStrictEqual(setPartyPhase(partyA.partyId, "scan"), null);
  const ended = setPartyPhase(partyA.partyId, "ended");
  assert.notStrictEqual(ended, null);

  const doorMap = {
    version: 1,
    anchors: [
      {
        id: "door-anchor",
        type: "door",
        name: "door",
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0, w: 1 },
      },
    ],
    roomDimensions: { width: 1, height: 1, depth: 1 },
  };
  assert.notStrictEqual(setPartyAnchorMap(partyA.partyId, doorMap), null);

  const windowMap = {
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
  assert.notStrictEqual(setPartyAnchorMap(partyA.partyId, windowMap), null);

  const partyB = createParty("HostB", false);
  assert.strictEqual(partyB.ok, true);
  assert.notStrictEqual(partyB.partyId, partyA.partyId);

  assert.strictEqual(
    leaveParty(partyA.partyId, partyA.hostPlayer.id, partyA.hostPlayer.token),
    true,
  );

  assert.strictEqual(findPartyByPlayer(partyA.hostPlayer.id), undefined);

  const foundGuest = findPartyByPlayer(joined.playerId);
  assert.strictEqual(foundGuest.id, partyA.partyId);
  assert.strictEqual(foundGuest.phase, "ended");
  assert.strictEqual(foundGuest.anchorMapVersion, 1);
  assert.deepStrictEqual(foundGuest.anchorMap, windowMap);
  assert.strictEqual(foundGuest.anchorMap.anchors.length, 1);
  assert.strictEqual(
    foundGuest.anchorMap.anchors.some(
      (anchor) => anchor.id === "door-anchor" || anchor.type === "door",
    ),
    false,
  );
  assert.strictEqual(foundGuest.players.length, 1);
  assert.strictEqual(foundGuest.hostId, joined.playerId);
  assert.strictEqual(foundGuest.players[0].id, joined.playerId);
  assert.strictEqual(foundGuest.players[0].isHost, true);
  assert.strictEqual(foundGuest.players[0].token, joined.token);

  const foundB = findPartyByPlayer(partyB.hostPlayer.id);
  assert.strictEqual(foundB.id, partyB.partyId);
  assert.strictEqual(foundB.phase, "lobby");
  assert.strictEqual(foundB.anchorMapVersion, 0);
});
