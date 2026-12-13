import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { createParty, setPlayerReady, getParty } from "../dist/rooms.js";

test("party ready other - token valid but player not in named party", () => {
  const partyA = createParty("HostA", false);
  assert.strictEqual(partyA.ok, true, `partyA ok: ${partyA.ok}`);

  const partyB = createParty("HostB", false);
  assert.strictEqual(partyB.ok, true, `partyB ok: ${partyB.ok}`);
  assert.notStrictEqual(partyA.partyId, partyB.partyId, "party ids differ");

  const crossed = setPlayerReady(
    partyB.partyId,
    partyA.hostPlayer.id,
    partyA.hostPlayer.token,
    true,
  );
  assert.strictEqual(crossed.ok, false, `crossed ok: ${crossed.ok}`);
  assert.strictEqual(crossed.error, "Player not in party", `crossed error: ${crossed.error}`);
  assert.strictEqual(crossed.allReady, undefined, `crossed allReady: ${crossed.allReady}`);

  assert.strictEqual(getParty(partyA.partyId).players.length, 1, "partyA still has 1 player");
  assert.strictEqual(getParty(partyB.partyId).players.length, 1, "partyB still has 1 player");

  const home = setPlayerReady(
    partyA.partyId,
    partyA.hostPlayer.id,
    partyA.hostPlayer.token,
    true,
  );
  assert.strictEqual(home.ok, true, `home ok: ${home.ok}`);
  assert.strictEqual(home.allReady, false, `home allReady: ${home.allReady}`);
});
