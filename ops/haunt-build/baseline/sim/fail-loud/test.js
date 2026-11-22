"use strict";

const { test } = require("node:test");
const { strict: assert } = require("node:assert/strict");
const { handTracking, cardPick } = require("./index.js");

test("missing tracking returns exact warning", () => {
  const result = handTracking(false);
  assert.strictEqual(result.warning, "Hand tracking unavailable — tap-in-real-space gestures disabled");
});

test("missing tracking sets silentFallback false", () => {
  const result = handTracking(false);
  assert.strictEqual(result.silentFallback, false);
});

test("missing tracking sets screenTapAllowed false", () => {
  const result = handTracking(false);
  assert.strictEqual(result.screenTapAllowed, false);
});

test("present tracking has no warning", () => {
  const result = handTracking(true);
  assert.strictEqual(result.warning, null);
});

test("present tracking has mode A", () => {
  const result = handTracking(true);
  assert.strictEqual(result.mode, "A");
  assert.strictEqual(result.havingNoMotion, false);
  assert.strictEqual(result.brokie, false);
});

test("missing tracking is still mode A and not a brokie", () => {
  const result = handTracking(false);
  assert.strictEqual(result.mode, "A");
  assert.strictEqual(result.havingNoMotion, false);
  assert.strictEqual(result.brokie, false);
});

test("card pick has correct method", () => {
  const result = cardPick();
  assert.strictEqual(result.method, "center-frame-id-scan");
});

test("card pick handTrackingRequired false", () => {
  const result = cardPick();
  assert.strictEqual(result.handTrackingRequired, false);
});

test("card pick screenTapAllowed false", () => {
  const result = cardPick();
  assert.strictEqual(result.screenTapAllowed, false);
});

test("card pick havingNoMotion true", () => {
  const result = cardPick();
  assert.strictEqual(result.havingNoMotion, true);
});

test("card pick brokie true", () => {
  const result = cardPick();
  assert.strictEqual(result.brokie, true);
});

test("no mode field b or c when hand tracking present", () => {
  const result = handTracking(true);
  assert.ok(!("b" in result));
  assert.ok(!("c" in result));
});