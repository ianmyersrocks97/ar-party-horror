import test from "node:test";
import assert from "node:assert/strict";
import {
  createParty,
  joinParty,
  setPartyPhase,
  setPartyAnchorMap,
  reconnectParty,
  getParty,
} from "../dist/rooms.js";

test("guest reconnect during ended shows the door stored after ended", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const joined = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.equal(joined.ok, true);
  assert.notEqual(joined.playerId, party.hostPlayer.id);

  assert.notEqual(setPartyPhase(party.partyId, "scan"), null);
  assert.notEqual(setPartyPhase(party.partyId, "ended"), null);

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

  assert.notEqual(setPartyAnchorMap(party.partyId, windowMap), null);

  const emptyMap = {
    version: 2,
    anchors: [],
    roomDimensions: { width: 2, height: 3, depth: 4 },
  };

  assert.notEqual(setPartyAnchorMap(party.partyId, emptyMap), null);

  const doorMap = {
    version: 3,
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

  const again = reconnectParty({
    partyId: party.partyId,
    token: joined.token,
  });

  assert.equal(again.ok, true);
  assert.equal(again.playerId, joined.playerId);

  assert.equal(again.privateView.phase, "ended");
  assert.equal(again.privateView.isHost, false);
  assert.equal(again.privateView.playerId, joined.playerId);
  assert.equal(again.privateView.anchorMapVersion, 3);
  assert.equal(again.privateView.visibleAnchors.length, 1);
  assert.equal(again.privateView.visibleAnchors[0].id, "door-anchor");
  assert.equal(again.privateView.visibleAnchors[0].type, "door");
  assert.equal(
    again.privateView.visibleAnchors.some(
      (anchor) => anchor.id === "window-anchor" || anchor.type === "window",
    ),
    false,
  );

  assert.equal(again.privateView.otherPlayers.length, 1);
  assert.equal(again.privateView.otherPlayers[0].id, party.hostPlayer.id);
  assert.equal(again.privateView.otherPlayers[0].isHost, true);
  assert.equal(again.privateView.otherPlayers[0].token, undefined);
  assert.equal(again.privateView.otherPlayers[0].frontCameraOptIn, undefined);

  assert.equal(again.room.phase, "ended");
  assert.equal(again.room.players.length, 2);
  for (const player of again.room.players) {
    assert.equal(player.token, undefined);
    assert.equal(player.frontCameraOptIn, undefined);
  }

  const room = getParty(party.partyId);
  assert.equal(room.phase, "ended");
  assert.equal(room.anchorMapVersion, 3);
  assert.equal(room.players.length, 2);
  assert.equal(room.hostId, party.hostPlayer.id);
});
