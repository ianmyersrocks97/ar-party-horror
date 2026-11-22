import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { item } from "./index.js";

test("D43 not live, history true", () => {
  const result = item("D43");
  assert.equal(result.live, false);
  assert.equal(result.history, true);
  assert.equal(result.name, "Coffee Cup Blessing");
});

test("D49 not live, history true", () => {
  const result = item("D49");
  assert.equal(result.live, false);
  assert.equal(result.history, true);
  assert.equal(result.name, "Volunteer Lanyard");
});

test("D59 not live, history true", () => {
  const result = item("D59");
  assert.equal(result.live, false);
  assert.equal(result.history, true);
  assert.equal(result.name, "Relief Society Basket");
});

test("D60 not live, history true", () => {
  const result = item("D60");
  assert.equal(result.live, false);
  assert.equal(result.history, true);
  assert.equal(result.name, "Deseret Honey Jar");
});

test("D64 not live, history true", () => {
  const result = item("D64");
  assert.equal(result.live, false);
  assert.equal(result.history, true);
  assert.equal(result.name, "Challah Bread");
});

test("D80 not live, history true", () => {
  const result = item("D80");
  assert.equal(result.live, false);
  assert.equal(result.history, true);
  assert.equal(result.name, "Meditation Cushion");
});

test("D144 not live, history true", () => {
  const result = item("D144");
  assert.equal(result.live, false);
  assert.equal(result.history, true);
  assert.equal(result.name, "Bridge Chart");
});

test("D148 not live, history true", () => {
  const result = item("D148");
  assert.equal(result.live, false);
  assert.equal(result.history, true);
  assert.equal(result.name, "Thetan Token");
});

test("D01 is OPEN", () => {
  const result = item("D01");
  assert.deepStrictEqual(result, { status: "OPEN" });
});

test("D99 is OPEN", () => {
  const result = item("D99");
  assert.deepStrictEqual(result, { status: "OPEN" });
});