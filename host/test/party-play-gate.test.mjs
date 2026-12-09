import { canEnterPlay } from "../dist/rooms.js";
import { strict as assert } from "assert";

assert.strictEqual(canEnterPlay(null).ok, false);
assert.strictEqual(canEnterPlay(null).code, "INSUFFICIENT_ANCHORS");
assert.strictEqual(canEnterPlay(null).message, "Must tag 5 anchors before starting play");

assert.strictEqual(
  canEnterPlay({ anchors: [{ type: "door" }, { type: "window" }, { type: "mirror" }, { type: "vent" }] }).ok,
  false
);
assert.strictEqual(
  canEnterPlay({ anchors: [{ type: "door" }, { type: "window" }, { type: "mirror" }, { type: "vent" }] }).code,
  "INSUFFICIENT_ANCHORS"
);

assert.strictEqual(
  canEnterPlay({ anchors: [{ type: "door" }, { type: "door" }, { type: "door" }, { type: "door" }, { type: "door" }] }).ok,
  false
);
assert.strictEqual(
  canEnterPlay({ anchors: [{ type: "door" }, { type: "door" }, { type: "door" }, { type: "door" }, { type: "door" }] }).code,
  "MISSING_ANCHOR_TYPES"
);
assert.strictEqual(
  canEnterPlay({ anchors: [{ type: "door" }, { type: "door" }, { type: "door" }, { type: "door" }, { type: "door" }] }).message,
  "Must tag all 5 anchor types: door, window, mirror, vent, corner"
);

assert.strictEqual(canEnterPlay({ anchors: [{ type: "door" }, { type: "window" }, { type: "mirror" }, { type: "vent" }, { type: "corner" }] }).ok, true);