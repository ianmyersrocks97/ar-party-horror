import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  setPartyPhase,
  setPartyAnchorMap,
  reconnectParty,
  getParty,
} from "../dist/rooms.js";

test("a scan reconnect shows the same-version replacement", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  assert.notEqual(setPartyPhase(party.partyId, "scan"), null);

  const first = {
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

  assert.notEqual(setPartyAnchorMap(party.partyId, first), null);

  const second = {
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

  assert.notEqual(setPartyAnchorMap(party.partyId, second), null);

  const again = reconnectParty({
    partyId: party.partyId,
    token: party.hostPlayer.token,
  });

  assert.equal(again.ok, true);
  assert.equal(again.playerId, party.hostPlayer.id);

  assert.equal(again.privateView.phase, "scan");
  assert.equal(again.privateView.isHost, true);
  assert.equal(again.privateView.anchorMapVersion, 1);
  assert.equal(again.privateView.visibleAnchors.length, 1);
  assert.equal(again.privateView.visibleAnchors[0].id, "window-anchor");
  assert.equal(again.privateView.visibleAnchors[0].type, "window");
  assert.equal(
    again.privateView.visibleAnchors.some((anchor) => anchor.type === "door"),
    false,
  );

  assert.equal(again.room.phase, "scan");
  assert.equal(again.room.players.length, 1);
  assert.equal(again.room.players[0].token, undefined);
  assert.equal(again.room.players[0].frontCameraOptIn, undefined);

  const room = getParty(party.partyId);
  assert.equal(room.phase, "scan");
  assert.equal(room.anchorMapVersion, 1);
  assert.equal(room.players.length, 1);
  assert.equal(room.hostId, party.hostPlayer.id);
});
