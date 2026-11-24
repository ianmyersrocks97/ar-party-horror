import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import {
  createParty,
  setPartyAnchorMap,
  setPartyPhase,
  joinParty,
  getParty,
} from "../dist/rooms.js";

test("party join rejected while party in play", () => {
  const party = createParty("Host", false);
  assert.strictEqual(party.ok, true, `createParty ok: ${party.ok}`);

  const types = ["door", "window", "mirror", "vent", "corner"];
  const anchors = types.map((type, i) => ({
    id: `anchor-${i}`,
    name: type,
    type,
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
  }));

  const anchorMap = {
    version: 1,
    anchors,
    roomDimensions: { width: 1, height: 1, depth: 1 },
  };

  const mapped = setPartyAnchorMap(party.partyId, anchorMap);
  assert.notStrictEqual(mapped, null, "setPartyAnchorMap returned null");

  const played = setPartyPhase(party.partyId, "play");
  assert.notStrictEqual(played, null, "setPartyPhase play returned null");
  assert.strictEqual(
    getParty(party.partyId).phase,
    "play",
    `phase: ${getParty(party.partyId).phase}`,
  );

  const joined = joinParty({
    partyId: party.partyId,
    playerName: "Two",
    frontCameraOptIn: false,
  });
  assert.strictEqual(joined.ok, false, `joined ok: ${joined.ok}`);
  assert.strictEqual(
    joined.error,
    "Party already in progress",
    `joined error: ${joined.error}`,
  );

  assert.strictEqual(
    getParty(party.partyId).players.length,
    1,
    `players length: ${getParty(party.partyId).players.length}`,
  );
  assert.strictEqual(
    getParty(party.partyId).phase,
    "play",
    `final phase: ${getParty(party.partyId).phase}`,
  );
  assert.strictEqual(
    getParty(party.partyId).hostId,
    party.hostPlayer.id,
    `hostId: ${getParty(party.partyId).hostId}`,
  );
});
