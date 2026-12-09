import test from "node:test";
import assert from "node:assert/strict";

import {
  createParty,
  setPartyAnchorMap,
  setPartyPhase,
  reconnectParty,
  getParty,
} from "../dist/rooms.js";

test("host can reconnect after the party ended", () => {
  const party = createParty("Host", false);
  assert.equal(party.ok, true);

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
  assert.notEqual(setPartyPhase(party.partyId, "ended"), null);
  assert.equal(getParty(party.partyId).phase, "ended");

  const again = reconnectParty({
    partyId: party.partyId,
    token: party.hostPlayer.token,
  });

  assert.equal(again.ok, true);
  assert.equal(again.playerId, party.hostPlayer.id);

  assert.equal(again.privateView.phase, "ended");
  assert.equal(again.privateView.isHost, true);
  assert.equal(again.privateView.otherPlayers.length, 0);

  assert.equal(again.room.phase, "ended");
  assert.equal(again.room.players.length, 1);
  const player = again.room.players[0];
  assert.equal(player.token, undefined);
  assert.equal(player.frontCameraOptIn, undefined);

  assert.equal(getParty(party.partyId).phase, "ended");
  assert.equal(getParty(party.partyId).players.length, 1);
});
