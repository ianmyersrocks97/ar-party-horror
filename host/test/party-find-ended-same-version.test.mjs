import { randomUUID } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  joinParty,
  setPartyPhase,
  setPartyAnchorMap,
  findPartyByPlayer,
} from "../dist/rooms.js";

test("find still locates both players after ended replaces a same-version door map with a window", () => {
  const partyA = createParty("HostA", false);
  assert.strictEqual(partyA.ok, true);

  const joined = joinParty({
    partyId: partyA.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.strictEqual(joined.ok, true);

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

  const foundHost = findPartyByPlayer(partyA.hostPlayer.id);
  assert.strictEqual(foundHost.id, partyA.partyId);
  assert.strictEqual(foundHost.phase, "ended");
  assert.strictEqual(foundHost.anchorMapVersion, 1);
  assert.deepStrictEqual(foundHost.anchorMap, windowMap);
  assert.strictEqual(foundHost.anchorMap.anchors.length, 1);
  assert.strictEqual(
    foundHost.anchorMap.anchors.some(
      (anchor) => anchor.id === "door-anchor" || anchor.type === "door",
    ),
    false,
  );
  assert.strictEqual(foundHost.players.length, 2);
  assert.strictEqual(foundHost.hostId, partyA.hostPlayer.id);
  assert.strictEqual(foundHost.players[0].token, partyA.hostPlayer.token);
  assert.strictEqual(findPartyByPlayer(joined.playerId).id, partyA.partyId);

  const partyB = createParty("HostB", false);
  assert.strictEqual(partyB.ok, true);
  assert.notStrictEqual(partyB.partyId, partyA.partyId);

  const foundB = findPartyByPlayer(partyB.hostPlayer.id);
  assert.strictEqual(foundB.id, partyB.partyId);
  assert.strictEqual(foundB.phase, "lobby");
  assert.strictEqual(foundB.anchorMapVersion, 0);

  assert.strictEqual(findPartyByPlayer(partyA.hostPlayer.id).id, partyA.partyId);

  const unknownId = randomUUID();
  assert.notStrictEqual(unknownId, partyA.hostPlayer.id);
  assert.notStrictEqual(unknownId, joined.playerId);
  assert.notStrictEqual(unknownId, partyB.hostPlayer.id);
  assert.strictEqual(findPartyByPlayer(unknownId), undefined);
});
