"use strict";

const cooldowns = new Map();
const draft = (value) => ({ value, status: "DRAFT" });
const slashByClass = {
  blade: { damage: draft(20), cooldown: draft(1.5), range: draft(2) },
  "sword-axe": { damage: draft(25), cooldown: draft(2), range: draft(2) },
  dagger: { damage: draft(10), cooldown: draft(1) },
};
const poke = { damage: draft(20), cooldown: draft(1.5), range: draft(3) };
const punch = { damage: draft(15), cooldown: draft(1), range: draft(1) };
const gun = { damage: draft(25), cooldown: draft(0.8) };
const shieldCd = draft(10);
const startingAmmo = draft(6);
function arm(id, now, seconds) { if (id != null) cooldowns.set(id, now + seconds); }
function cooling(id, now) { const until = cooldowns.get(id); return until != null && now < until; }
function noHit(extra) { return { attack: false, damage: 0, ...extra }; }
function strike(spec) {
  const hit = { attack: true, damage: { ...spec.damage }, cooldown: { ...spec.cooldown } };
  if (spec.range) hit.range = { ...spec.range };
  return hit;
}

function resolveGesture(input = {}) {
  const now = typeof input.now === "number" ? input.now : 0;
  const id = input.weaponId;
  const family = input.family;
  const attackFamily = family === "slash" || family === "poke" || family === "punch" || family === "gun";
  if (family === "hold") return { attack: false };
  if (family === "bow") return { attack: false, status: "OPEN" };
  if (attackFamily && input.axis === "horizontal") return { attack: false, damage: 0, status: "OPEN" };
  if (id != null && cooling(id, now)) {
    const held = { attack: false, damage: 0 };
    if (family === "gun") held.ammo = input.ammo;
    if (family === "shield") held.blocked = false;
    return held;
  }
  if (family === "slash") {
    const spec = slashByClass[input.weaponClass];
    if (!spec) return { attack: false, status: "OPEN" };
    const openSpeed = { swingSpeedThreshold: { status: "OPEN" } };
    if (!(input.arcDeg > 60) || input.fast !== true || input.inView !== true) return noHit(openSpeed);
    arm(id, now, spec.cooldown.value);
    return { ...strike(spec), ...openSpeed };
  }
  if (family === "poke") {
    if (input.pushedForward !== true || input.inView !== true) return noHit();
    arm(id, now, poke.cooldown.value);
    return strike(poke);
  }
  if (family === "punch") {
    if (input.fistForward !== true || input.inView !== true) return noHit();
    arm(id, now, punch.cooldown.value);
    return strike(punch);
  }
  if (family === "gun") {
    if (input.screenTap !== true || input.inView === false) return noHit({ ammo: input.ammo });
    if (typeof input.ammo !== "number") return { attack: false, damage: 0, ammo: { status: "OPEN" } };
    if (input.ammo <= 0) return { attack: false, damage: 0, ammo: 0, click: "loud" };
    arm(id, now, gun.cooldown.value);
    return { attack: true, damage: { ...gun.damage }, cooldown: { ...gun.cooldown }, ammo: input.ammo - 1 };
  }
  if (family === "shield") {
    const kind = input.kind;
    if (kind === "ritual" || kind === "curse" || kind === "sanity" || input.palmUp !== true) {
      return { attack: false, blocked: false };
    }
    if (kind != null && kind !== "physical") return { attack: false, blocked: false, status: "OPEN" };
    arm(id, now, shieldCd.value);
    return { attack: false, blocked: true, cooldown: { ...shieldCd } };
  }
  return { attack: false, status: "OPEN" };
}

module.exports = { resolveGesture, cooldowns, startingAmmo };
