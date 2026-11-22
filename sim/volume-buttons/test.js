import { test } from "node:test";
import assert from "node:assert";
import { volumeUp, volumeDown } from "./index.js";

test("volumeUp with battery triggers batterySwap", async () => {
  const result = await volumeUp({ battery: true });
  assert.strictEqual(result.type, "swap");
  assert.strictEqual(result.noiseRadius, 3);
  assert.strictEqual(result.approximate, true);
  assert.strictEqual(result.canAttack, false);
});

test("volumeUp without battery returns click with 'No batteries.'", () => {
  const result = volumeUp({ battery: false });
  assert.strictEqual(result.type, "click");
  assert.strictEqual(result.line, "No batteries.");
});

test("volumeDown returns capture", () => {
  const result = volumeDown();
  assert.strictEqual(result.type, "capture");
  assert.strictEqual(result.noiseRadius, 5);
  assert.strictEqual(result.approximate, true);
  assert.strictEqual(result.flashPing, true);
  assert.strictEqual(result.isAttack, false);
});

test("batterySwap takes exactly 2000ms", async () => {
  const start = Date.now();
  await volumeUp({ battery: true });
  const duration = Date.now() - start;
  assert(duration >= 2000);
  assert(duration <= 2100);
});

test("canAttack is false while swapping", async () => {
  const result = await volumeUp({ battery: true });
  assert.strictEqual(result.canAttack, false);
});