import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { createActor } from "xstate";
import { partyMachine } from "../dist/machine.js";

test("party phase - lobby -> scan -> ended", () => {
  const actor = createActor(partyMachine);
  actor.start();

  // Initial state should be "lobby"
  const snapshot1 = actor.getSnapshot();
  assert.strictEqual(snapshot1.value, "lobby", `Expected "lobby", got "${snapshot1.value}"`);

  // Send ALL_READY, should transition to "scan"
  actor.send({ type: "ALL_READY" });
  const snapshot2 = actor.getSnapshot();
  assert.strictEqual(snapshot2.value, "scan", `Expected "scan", got "${snapshot2.value}"`);

  // Send ALL_STOP, should transition to "ended"
  actor.send({ type: "ALL_STOP", reason: "stop", triggeredBy: "p1" });
  const snapshot3 = actor.getSnapshot();
  assert.strictEqual(snapshot3.value, "ended", `Expected "ended", got "${snapshot3.value}"`);

  actor.stop();
});