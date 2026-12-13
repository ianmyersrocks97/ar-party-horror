import test from "node:test";
import assert from "node:assert/strict";

import {
    createParty,
    setPartyAnchorMap,
    setPartyPhase,
    getPartyAnchorMap,
    getParty,
} from "../dist/rooms.js";

test("moving to scan keeps the anchor map", () => {
    const party = createParty("Host", false);
    assert.equal(party.ok, true);

    const anchorMap = {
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

    const stored = setPartyAnchorMap(party.partyId, anchorMap);
    assert.notEqual(stored, null);
    assert.equal(stored.phase, "lobby");
    assert.equal(stored.anchorMapVersion, 1);

    assert.equal(getParty(party.partyId).phase, "lobby");
    assert.deepEqual(getParty(party.partyId).anchorMap, anchorMap);

    const moved = setPartyPhase(party.partyId, "scan");
    assert.notEqual(moved, null);
    assert.equal(moved.phase, "scan");
    assert.equal(moved.anchorMapVersion, 1);
    assert.deepEqual(moved.anchorMap, anchorMap);

    assert.deepEqual(getPartyAnchorMap(party.partyId), anchorMap);

    const room = getParty(party.partyId);
    assert.equal(room.phase, "scan");
    assert.equal(room.anchorMapVersion, 1);
    assert.equal(room.players.length, 1);
    assert.equal(room.hostId, party.hostPlayer.id);
});
