import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  setPartyPhase,
  setPartyAnchorMap,
  reconnectParty,
  getParty,
  getPartyAnchorMap,
} from "../dist/rooms.js";

test("host reconnect during ended restores the same-version door map", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  assert.notEqual(setPartyPhase(party.partyId, "scan"), null);
  assert.notEqual(setPartyPhase(party.partyId, "ended"), null);

  const roomDimensions = { width: 2, height: 3, depth: 4 };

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
    roomDimensions,
  };
  assert.notEqual(setPartyAnchorMap(party.partyId, windowMap), null);
  assertSameVersionEnded(party.partyId);

  const emptyMap = {
    version: 1,
    anchors: [],
    roomDimensions,
  };
  assert.notEqual(setPartyAnchorMap(party.partyId, emptyMap), null);
  assertSameVersionEnded(party.partyId);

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
  assert.notEqual(setPartyAnchorMap(party.partyId, doorMap), null);
  assertSameVersionEnded(party.partyId);

  const again = reconnectParty({
    partyId: party.partyId,
    token: party.hostPlayer.token,
  });

  assert.equal(again.ok, true);
  assert.equal(again.playerId, party.hostPlayer.id);

  assert.equal(again.privateView.phase, "ended");
  assert.equal(again.privateView.isHost, true);
  assert.equal(again.privateView.playerId, party.hostPlayer.id);
  assert.equal(again.privateView.anchorMapVersion, 1);
  assert.equal(again.privateView.visibleAnchors.length, 1);
  assert.equal(again.privateView.visibleAnchors[0].id, "door-anchor");
  assert.equal(again.privateView.visibleAnchors[0].type, "door");
  assert.equal(
    again.privateView.visibleAnchors.some(
      (anchor) => anchor.id === "window-anchor" || anchor.type === "window",
    ),
    false,
  );
  assert.equal(again.privateView.otherPlayers.length, 0);

  assert.equal(again.room.phase, "ended");
  assert.equal(again.room.players.length, 1);
  assert.equal(again.room.players[0].token, undefined);
  assert.equal(again.room.players[0].frontCameraOptIn, undefined);

  const room = getParty(party.partyId);
  assert.notEqual(room, null);
  assert.equal(room.phase, "ended");
  assert.equal(room.anchorMapVersion, 1);
  assert.equal(room.players.length, 1);
  assert.equal(room.hostId, party.hostPlayer.id);

  const stored = getPartyAnchorMap(party.partyId);
  assert.deepEqual(stored, doorMap);
  assert.notDeepEqual(stored, emptyMap);
  assert.notDeepEqual(stored, windowMap);
  assert.equal(stored.anchors.length, 1);
});

function assertSameVersionEnded(partyId) {
  const room = getParty(partyId);
  assert.notEqual(room, null);
  assert.equal(room.phase, "ended");
  assert.equal(room.anchorMapVersion, 1);
}
