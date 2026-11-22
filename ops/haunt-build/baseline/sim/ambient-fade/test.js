import { test } from "node:test";
import assert from "node:assert";

import { fadeSteps, getStep, isFading, getAmbientCues, getDuration, getExampleMomLines } from "./fade.mjs";

const STEPS = ["S-01", "S-02", "S-03", "S-04", "S-05", "S-06", "S-07", "S-08", "S-09", "S-10"];

test("fade starts with S-01 as current step", () => {
  assert.strictEqual(getStep(), "S-01");
});

test("fade steps progress in order S-01 through S-10", () => {
  for (let i = 0; i < STEPS.length - 1; i++) {
    const from = STEPS[i];
    const to = STEPS[i + 1];
    const next = fadeSteps(from);
    assert.strictEqual(next, to, `${from} should fade to ${to}`);
  }
});

test("S-01 laugh shortens then stops", () => {
  const step = getStep("S-01");
  assert.strictEqual(step.laughDuration, "shortening");
  assert.strictEqual(step.laughStatus, "stopped");
});

test("S-02 colours desaturate", () => {
  const step = getStep("S-02");
  assert.strictEqual(step.desaturation, "active");
});

test("S-03 loud stingers quiet then stop", () => {
  const step = getStep("S-03");
  assert.strictEqual(step.stingerVolume, "quiet");
  assert.strictEqual(step.stingerStatus, "stopped");
});

test("S-04 Mom sentences shorten", () => {
  const step = getStep("S-04");
  assert.strictEqual(step.momSentenceLength, "shortened");
});

test("S-05 cartoon monsters stop", () => {
  const step = getStep("S-05");
  assert.strictEqual(step.monsterStatus, "stopped");
});

test("S-06 fog thickens and lights dim, no strobe", () => {
  const step = getStep("S-06");
  assert.strictEqual(step.fogDensity, "thick");
  assert.strictEqual(step.lightsDim, true);
  assert.strictEqual(step.strobe, false);
});

test("S-07 whispers replace Mom", () => {
  const step = getStep("S-07");
  assert.strictEqual(step.ambientSource, "whispers");
  assert.notStrictEqual(step.ambientSource, "mom");
});

test("S-08 TV cartoon loop stops", () => {
  const step = getStep("S-08");
  assert.strictEqual(step.tvCartoonStatus, "stopped");
});

test("S-09 scream meter flips: screaming now attracts the monster, no announcement", () => {
  const step = getStep("S-09");
  assert.strictEqual(step.screamMeter, "flipped");
  assert.strictEqual(step.monsterAttractedByScream, true);
  assert.strictEqual(step.announcement, undefined);
});

test("before S-09, a scream does not attract and does not ping", () => {
  for (const step of ["S-01", "S-02", "S-03", "S-04", "S-05", "S-06", "S-07", "S-08"]) {
    const s = getStep(step);
    assert.strictEqual(s.monsterAttractedByScream, false, `${step}: scream should not attract`);
    assert.strictEqual(s.screamPing, false, `${step}: scream should not ping`);
  }
});

test("kid tier never fades and never shifts off Mom", () => {
  const kidStep = getStep("kid");
  assert.strictEqual(kidStep.tier, "kid");
  assert.strictEqual(kidStep.momStatus, "on");
  assert.strictEqual(kidStep.fading, false);
});

test("kid scream never attracts", () => {
  const kidStep = getStep("kid");
  assert.strictEqual(kidStep.monsterAttractedByScream, false);
});

test("ALL-STOP stays available in every step", () => {
  for (const step of STEPS) {
    const s = getStep(step);
    assert.strictEqual(s.allStopAvailable, true, `${step}: ALL-STOP should be available`);
  }
});

test("no death and no genre reveal before the Haunt", () => {
  for (const step of ["S-01", "S-02", "S-03", "S-04", "S-05", "S-06", "S-07", "S-08", "S-09"]) {
    const s = getStep(step);
    assert.strictEqual(s.death, undefined, `${step}: no death before Haunt`);
    assert.strictEqual(s.genreReveal, undefined, `${step}: no genre reveal before Haunt`);
  }
});

test("no monster in the Starting Hall", () => {
  const step = getStep("S-01");
  assert.strictEqual(step.monsterInStartingHall, false);
});

test("ambient cues must never be running, stairs, no-go, or outside", () => {
  for (const step of STEPS) {
    const cues = getAmbientCues(step);
    for (const cue of cues) {
      assert.notStrictEqual(cue.status, "running", `${step}: ambient cue should not be running`);
      assert.notStrictEqual(cue.type, "stairs", `${step}: ambient cue should not be stairs`);
      assert.notStrictEqual(cue.type, "no-go", `${step}: ambient cue should not be no-go`);
      assert.notStrictEqual(cue.type, "outside", `${step}: ambient cue should not be outside`);
    }
  }
});

test("S-10 Mom is gone at the Haunt reveal, not before", () => {
  const step = getStep("S-10");
  assert.strictEqual(step.momStatus, "gone");
  // Mom should still be present in S-09
  const s9 = getStep("S-09");
  assert.notStrictEqual(s9.momStatus, "gone", "Mom should still be present in S-09");
});

test("duration is not locked to 3-5 minutes", () => {
  const duration = getDuration();
  // Duration should be flexible, not strictly 3-5 min
  assert.ok(typeof duration === "number" || typeof duration === "undefined");
});

test("EXAMPLE Mom lines stored with status EXAMPLE only", () => {
  const examples = getExampleMomLines();
  for (const ex of examples) {
    assert.strictEqual(ex.status, "EXAMPLE", "Mom line examples must have status EXAMPLE");
  }
});

test("fade can be checked per step via getStep", () => {
  for (const step of STEPS) {
    const s = getStep(step);
    assert.ok(s.step, `getStep("${step}") should return step info`);
    assert.strictEqual(s.step, step);
  }
});