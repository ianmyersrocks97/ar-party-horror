import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { createActor } from "xstate";
import { partyMachine } from "../dist/machine.js";
import { canEnterPlay } from "../dist/rooms.js";

test("party enter play flow - lobby -> scan -> play via anchors", () => {
  // 1. Start an actor. Assert value "lobby".
  const actor = createActor(partyMachine);
  actor.start();
  assert.strictEqual(actor.getSnapshot().value, "lobby", `initial value should be lobby, got ${actor.getSnapshot().value}`);

  // Send ALL_READY. Assert "scan".
  actor.send({ type: "ALL_READY" });
  assert.strictEqual(actor.getSnapshot().value, "scan", `after ALL_READY value should be scan, got ${actor.getSnapshot().value}`);

  // 2. Build four anchors: door, window, mirror, vent.
  // Assert canEnterPlay on that map is ok false.
  const fourAnchors = {
    anchors: [
      { type: "door" },
      { type: "window" },
      { type: "mirror" },
      { type: "vent" },
    ],
  };
  assert.strictEqual(canEnterPlay(fourAnchors).ok, false, "canEnterPlay with 4 anchors should be ok false");
  // Do not send HOST_REQUESTS_PLAY.
  assert.strictEqual(actor.getSnapshot().value, "scan", `actor should still be scan after canEnterPlay check, got ${actor.getSnapshot().value}`);

  // 3. Send HOST_REQUESTS_PLAY with only four anchors. Guard should keep us in scan.
  actor.send({ type: "HOST_REQUESTS_PLAY" });
  assert.strictEqual(actor.getSnapshot().value, "scan", `after HOST_REQUESTS_PLAY with 4 anchors value should be scan, got ${actor.getSnapshot().value}`);

  // 4. Add corner so the five types are present.
  const fiveAnchors = {
    anchors: [
      { type: "door" },
      { type: "window" },
      { type: "mirror" },
      { type: "vent" },
      { type: "corner" },
    ],
  };
  assert.strictEqual(canEnterPlay(fiveAnchors).ok, true, "canEnterPlay with 5 anchor types should be ok true");

  // 5. Send ANCHOR_MAP_RECEIVED with the five anchor types.
  actor.send({ type: "ANCHOR_MAP_RECEIVED", anchorMap: { version: 1, anchors: fiveAnchors.anchors } });

  // 6. Send { type: "HOST_REQUESTS_PLAY" }. Assert value "play".
  actor.send({ type: "HOST_REQUESTS_PLAY" });
  assert.strictEqual(actor.getSnapshot().value, "play", `after HOST_REQUESTS_PLAY value should be play, got ${actor.getSnapshot().value}`);

  // 4. Stop the actor.
  actor.stop();
});