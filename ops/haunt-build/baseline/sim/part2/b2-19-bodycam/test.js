// Cursed Footage / Bodycam Filter pipeline tests
// B2-19 Bodycam Filter Mechanics
// Run: node --test sim/part2/b2-19-bodycam/test.js from D:\AR-Party-Horror

const { describe, it } = require("node:test")
const assert = require("node:assert/strict")
const bodycam = require("./index.js")

describe("b2-19 bodycam", () => {

it("keeps the pipeline proposed and not downloaded", () => {
  assert.strictEqual(bodycam.pipelineName, "Cursed Footage")
  assert.strictEqual(bodycam.planStatus, "PROPOSED")
  assert.strictEqual(bodycam.phase2Code, false)
  assert.strictEqual(bodycam.downloaded, false)
  assert.strictEqual(bodycam.simPassClaimed, false)
  assert.strictEqual(bodycam.livePassClaimed, false)
  assert.strictEqual(bodycam.arShakeVerified, false)
})

it("names the two missing inputs and does not summarize them", () => {
  assert.deepStrictEqual(bodycam.missing, [
    "research_notes/bodycam-visuals-realism-research-20261112-0030/report.md",
    "visual-style-recording-tv-vending.md"
  ])
})

it("keeps grain animated in one pass", () => {
  assert.strictEqual(bodycam.grainAnimated, true)
  assert.strictEqual(bodycam.grainTimeSeeded, true)
  assert.strictEqual(bodycam.grainStillPng, false)
  assert.strictEqual(bodycam.grainBakedIntoVideo, false)
  assert.strictEqual(bodycam.fullscreenPassCount, 1)
  assert.strictEqual(bodycam.realVideoEncode, false)
})

it("keeps the REC HUD as UI", () => {
  assert.strictEqual(bodycam.recHudIsUi, true)
  assert.strictEqual(bodycam.recHudIsPost, false)
  for (const part of ["blinking REC", "timecode", "battery", "NIGHT"]) {
    assert.equal(bodycam.recHudParts.includes(part), true)
  }
})

it("keeps the phone as the camera with no fake shake and no hand mesh", () => {
  assert.strictEqual(bodycam.phoneIsCamera, true)
  assert.strictEqual(bodycam.fakeShake, false)
  assert.strictEqual(bodycam.microLagTarget, "weapon")
  assert.strictEqual(bodycam.cgHands, false)
  assert.strictEqual(bodycam.animatedHandMesh, false)
})

it("keeps music, blur, and desktop chase flags off", () => {
  assert.strictEqual(bodycam.musicDuringGameplay, false)
  assert.strictEqual(bodycam.motionBlur, false)
  assert.strictEqual(bodycam.bokehDof, false)
  assert.strictEqual(bodycam.chaseLumen, false)
  assert.strictEqual(bodycam.chaseNanite, false)
  assert.strictEqual(bodycam.chaseVsm, false)
  assert.strictEqual(bodycam.chaseMetaHuman, false)
  assert.strictEqual(bodycam.chaseHardwareRayTracing, false)
  assert.strictEqual(bodycam.stylePick, null)
  assert.strictEqual(bodycam.genreTint, null)
})

it("lists seven data steps and no Unity file", () => {
  const expectedSteps = [
    "camera-rig",
    "one-pass",
    "rec-hud",
    "baked-light-flashlight",
    "audio",
    "lite-hands",
    "performance-guardrails"
  ]
  assert.strictEqual(bodycam.week1Steps.length, 7)
  for (let i = 0; i < expectedSteps.length; i++) {
    assert.strictEqual(bodycam.week1Steps[i].id, expectedSteps[i])
    assert.strictEqual(bodycam.week1Steps[i].kind, "data")
    assert.strictEqual(bodycam.week1Steps[i].unityFile, null)
  }
})
})