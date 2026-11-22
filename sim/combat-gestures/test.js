"use strict";

const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { resolveGesture, cooldowns, startingAmmo } = require("./index.js");

const banned = /movementSpeed|moveSpeed|playerSpeed|speedChange|haste|walkSpeed|sprint/i;

function noMove(result) {
  const names = JSON.stringify(result);
  assert.equal(banned.test(names), false);
}

beforeEach(() => cooldowns.clear());

test("slash draft numbers, open swing speed, and miss gates", () => {
  const hit = resolveGesture({ family: "slash", weaponId: "b", weaponClass: "blade", arcDeg: 61, fast: true, inView: true, now: 0 });
  assert.equal(hit.attack, true);
  assert.deepEqual(hit.damage, { value: 20, status: "DRAFT" });
  assert.deepEqual(hit.cooldown, { value: 1.5, status: "DRAFT" });
  assert.deepEqual(hit.range, { value: 2, status: "DRAFT" });
  assert.deepEqual(hit.swingSpeedThreshold, { status: "OPEN" });
  noMove(hit);
  for (const miss of [
    { arcDeg: 60, fast: true, inView: true },
    { arcDeg: 90, fast: false, inView: true },
    { arcDeg: 90, fast: true, inView: false },
  ]) {
    const result = resolveGesture({ family: "slash", weaponId: "m", weaponClass: "blade", now: 0, ...miss });
    assert.equal(result.attack, false);
    assert.equal(result.damage, 0);
  }
  assert.equal(cooldowns.has("m"), false);
  const sword = resolveGesture({ family: "slash", weaponId: "axe", weaponClass: "sword-axe", arcDeg: 90, fast: true, inView: true, now: 0 });
  assert.deepEqual(sword.damage, { value: 25, status: "DRAFT" });
  assert.deepEqual(sword.cooldown, { value: 2, status: "DRAFT" });
  assert.deepEqual(sword.range, { value: 2, status: "DRAFT" });
  const dagger = resolveGesture({ family: "slash", weaponId: "knife", weaponClass: "dagger", arcDeg: 90, fast: true, inView: true, now: 0 });
  assert.deepEqual(dagger.damage, { value: 10, status: "DRAFT" });
  assert.deepEqual(dagger.cooldown, { value: 1, status: "DRAFT" });
  assert.equal(dagger.range, undefined);
  const unknown = resolveGesture({ family: "slash", weaponClass: "halberd", arcDeg: 90, fast: true, inView: true, now: 0 });
  assert.equal(unknown.status, "OPEN");
  assert.equal(unknown.attack, false);
  assert.equal("damage" in unknown, false);
});

test("poke, punch, gun, shield, hold, bow, and separate weapon cooldowns", () => {
  assert.equal(resolveGesture({ family: "poke", weaponId: "s", shaken: true, pushedForward: false, inView: true, now: 0 }).damage, 0);
  const pokeHit = resolveGesture({ family: "poke", weaponId: "s", shaken: true, pushedForward: true, inView: true, now: 0 });
  assert.deepEqual(pokeHit.damage, { value: 20, status: "DRAFT" });
  assert.deepEqual(pokeHit.cooldown, { value: 1.5, status: "DRAFT" });
  assert.deepEqual(pokeHit.range, { value: 3, status: "DRAFT" });
  const punchHit = resolveGesture({ family: "punch", weaponId: "f", fistForward: true, inView: true, now: 3 });
  assert.deepEqual(punchHit.damage, { value: 15, status: "DRAFT" });
  assert.deepEqual(punchHit.cooldown, { value: 1, status: "DRAFT" });
  assert.deepEqual(punchHit.range, { value: 1, status: "DRAFT" });
  assert.equal(resolveGesture({ family: "punch", fistForward: false, inView: true }).damage, 0);
  assert.equal(resolveGesture({ family: "poke", pushedForward: true, inView: false, weaponId: "pv", now: 0 }).damage, 0);
  assert.equal(resolveGesture({ family: "punch", fistForward: true, inView: false, weaponId: "pu", now: 0 }).damage, 0);
  assert.equal(cooldowns.has("pv"), false);
  const hidden = resolveGesture({ family: "gun", weaponId: "h", screenTap: true, ammo: 4, inView: false, now: 0 });
  assert.equal(hidden.damage, 0);
  assert.equal(hidden.ammo, 4);
  assert.deepEqual(startingAmmo, { value: 6, status: "DRAFT" });
  const shot = resolveGesture({ family: "gun", weaponId: "p", screenTap: true, ammo: 9, inView: true, now: 0 });
  assert.equal(shot.attack, true);
  assert.equal(shot.ammo, 8);
  assert.deepEqual(shot.damage, { value: 25, status: "DRAFT" });
  assert.deepEqual(shot.cooldown, { value: 0.8, status: "DRAFT" });
  assert.equal(shot.range, undefined);
  const cooling = resolveGesture({ family: "gun", weaponId: "p", screenTap: true, ammo: 8, inView: true, now: 0.7 });
  assert.equal(cooling.damage, 0);
  assert.equal(cooling.ammo, 8);
  assert.deepEqual(
    resolveGesture({ family: "gun", weaponId: "dry", screenTap: true, ammo: 0, inView: true, now: 0 }),
    { attack: false, damage: 0, ammo: 0, click: "loud" },
  );
  assert.equal(cooldowns.has("dry"), false);
  assert.deepEqual(resolveGesture({ family: "gun", weaponId: "unsized", screenTap: true, inView: true, now: 0 }).ammo, { status: "OPEN" });
  const blocked = resolveGesture({ family: "shield", weaponId: "board", palmUp: true, kind: "physical", now: 0 });
  assert.equal(blocked.blocked, true);
  assert.equal(blocked.attack, false);
  assert.deepEqual(blocked.cooldown, { value: 10, status: "DRAFT" });
  assert.equal(resolveGesture({ family: "shield", weaponId: "board", palmUp: true, now: 9 }).blocked, false);
  assert.equal(cooldowns.get("board"), 10);
  assert.equal(resolveGesture({ family: "shield", weaponId: "down", palmUp: false, screenTap: true, now: 0 }).blocked, false);
  assert.equal(cooldowns.has("down"), false);
  for (const kind of ["ritual", "curse", "sanity"]) {
    assert.equal(resolveGesture({ family: "shield", weaponId: "ward", palmUp: true, kind, now: 0 }).blocked, false);
  }
  assert.equal(cooldowns.has("ward"), false);
  assert.equal(resolveGesture({ family: "shield", weaponId: "ward", palmUp: true, kind: "hex", now: 0 }).status, "OPEN");
  assert.deepEqual(resolveGesture({ family: "hold", weaponId: "bag", arcDeg: 120, fast: true, inView: true, fistForward: true, now: 0 }), { attack: false });
  assert.equal(cooldowns.has("bag"), false);
  const side = resolveGesture({ family: "slash", weaponId: "side", weaponClass: "blade", axis: "horizontal", arcDeg: 90, fast: true, inView: true, now: 0 });
  assert.equal(side.attack, false);
  assert.equal(side.damage, 0);
  assert.equal(side.status, "OPEN");
  assert.equal(cooldowns.has("side"), false);
  assert.deepEqual(resolveGesture({ family: "bow", weaponId: "bow", screenTap: true, inView: true, now: 0 }), { attack: false, status: "OPEN" });
  const sword = { family: "slash", weaponId: "sword", weaponClass: "sword-axe", arcDeg: 90, fast: true, inView: true };
  const knife = { family: "slash", weaponId: "dagger", weaponClass: "dagger", arcDeg: 90, fast: true, inView: true };
  assert.equal(resolveGesture({ ...sword, now: 0 }).attack, true);
  assert.equal(resolveGesture({ ...sword, now: 0.5 }).attack, false);
  assert.equal(resolveGesture({ ...knife, now: 0.5 }).attack, true);
  assert.equal(cooldowns.get("sword"), 2);
  assert.equal(cooldowns.get("dagger"), 1.5);
  assert.equal(resolveGesture({ ...knife, now: 1.5 }).attack, true);
  assert.equal(cooldowns.get("sword"), 2);
  assert.equal(cooldowns.get("dagger"), 2.5);
  noMove(pokeHit);
  noMove(punchHit);
  noMove(shot);
  noMove(blocked);
});
