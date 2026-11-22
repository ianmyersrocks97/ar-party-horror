"use strict";

const SAFE_STEPS = new Set([
  "S-01", "S-02", "S-03", "S-04",
  "S-05", "S-06", "S-07", "S-08",
]);

const preHauntLength = null;
const fadeMinutes = null;
let rows = [];

function preHaunt() {
  return { attracts: false, ping: false, announced: false };
}

function record({ step, tier }) {
  if (tier === "kid") {
    return {
      attracts: false,
      announced: false,
      momOnly: true,
      waller: false,
      fadeApplied: false,
    };
  }

  if (SAFE_STEPS.has(step)) {
    return { attracts: false, announced: false };
  }

  if (step === "S-09" || step === "S-10") {
    rows.push({ step, attracts: true, announced: false });
    return { attracts: true, announced: false };
  }

  return { status: "OPEN" };
}

function log() {
  return rows;
}

function reset() {
  rows = [];
}

module.exports = {
  preHaunt,
  record,
  log,
  reset,
  preHauntLength,
  fadeMinutes,
};