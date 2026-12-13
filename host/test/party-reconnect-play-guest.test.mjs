import test from "node:test";
import assert from "node:assert/strict";

import {
  createParty,
  joinParty,
  setPartyAnchorMap,
  setPartyPhase,
  reconnectParty,
  getParty,
} from "../dist/rooms.js";

test("guest can reconnect during play", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

  const joined = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.equal(joined.ok, true);

  const zero = { x: 0, y: 0, z: 0 };
  const identity = { x: 0, y: 0, z: 0, w: 1 };
  const anchors = ["door", "window", "mirror", "vent", "corner"].map((type) => ({
    id: `${type}-anchor`,
    type,
    name: type,
    position: { ...zero },
    rotation: { ...identity },
  }));

  const anchorMap = {
    version: 1,
    anchors,
    roomDimensions: { width: 1, height: 1, depth: 1 },
  };

  assert.notEqual(setPartyAnchorMap(party.partyId, anchorMap), null);
  assert.notEqual(setPartyPhase(party.partyId, "play"), null);

  const again = reconnectParty({
    partyId: party.partyId,
    token: joined.token,
  });

  assert.equal(again.ok, true);
  assert.equal(again.playerId, joined.playerId);

  assert.equal(again.privateView.phase, "play");
  assert.equal(again.privateView.isHost, false);
  assert.equal(again.privateView.playerId, joined.playerId);
  assert.equal(again.privateView.otherPlayers.length, 1);
  assert.equal(again.privateView.otherPlayers[0].id, party.hostPlayer.id);
  assert.equal(again.privateView.otherPlayers[0].token, undefined);
  assert.equal(again.privateView.otherPlayers[0].frontCameraOptIn, undefined);

  assert.equal(again.room.phase, "play");
  assert.equal(again.room.players.length, 2);
  for (const player of again.room.players) {
    assert.equal(player.token, undefined);
    assert.equal(player.frontCameraOptIn, undefined);
  }

  assert.equal(getParty(party.partyId).phase, "play");
  assert.equal(getParty(party.partyId).players.length, 2);
});
