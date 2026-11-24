import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  setPartyPhase,
  setPartyAnchorMap,
  getPartyAnchorMap,
  getParty,
} from "../dist/rooms.js";

test("ended party A replaces a same-version map and party B stays on the lobby seed", () => {
  const partyA = createParty("HostA", false);
  assert.equal(partyA.ok, true);

  const partyB = createParty("HostB", false);
  assert.equal(partyB.ok, true);
  assert.notEqual(partyA.partyId, partyB.partyId);

  assert.notEqual(setPartyPhase(partyA.partyId, "scan"), null);
  assert.notEqual(setPartyPhase(partyA.partyId, "ended"), null);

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
  assert.notEqual(setPartyAnchorMap(partyA.partyId, doorMap), null);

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
  assert.notEqual(setPartyAnchorMap(partyA.partyId, windowMap), null);

  const stored = getPartyAnchorMap(partyA.partyId);
  assert.deepEqual(stored, windowMap);
  assert.equal(stored.anchors.length, 1);
  assert.equal(stored.anchors[0].id, "window-anchor");
  assert.equal(stored.anchors[0].type, "window");
  assert.equal(
    stored.anchors.some((anchor) => anchor.id === "door-anchor" || anchor.type === "door"),
    false,
  );

  const roomA = getParty(partyA.partyId);
  assert.equal(roomA.phase, "ended");
  assert.equal(roomA.anchorMapVersion, 1);
  assert.equal(roomA.players.length, 1);
  assert.equal(roomA.hostId, partyA.hostPlayer.id);

  assert.deepEqual(getPartyAnchorMap(partyB.partyId), { version: 0, anchors: [] });

  const roomB = getParty(partyB.partyId);
  assert.equal(roomB.phase, "lobby");
  assert.equal(roomB.anchorMapVersion, 0);
  assert.equal(roomB.players.length, 1);
  assert.equal(roomB.hostId, partyB.hostPlayer.id);
});
