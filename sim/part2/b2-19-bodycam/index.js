// Cursed Footage / Bodycam Filter pipeline configuration
// B2-19 Bodycam Filter Mechanics

exports.pipelineName = "Cursed Footage"
exports.planStatus = "PROPOSED"
exports.phase2Code = false
exports.downloaded = false

exports.grainAnimated = true
exports.grainTimeSeeded = true
exports.grainStillPng = false
exports.grainBakedIntoVideo = false

exports.fullscreenPassCount = 1

exports.recHudIsUi = true
exports.recHudIsPost = false
exports.recHudParts = "blinking REC, timecode, battery, NIGHT label"

exports.phoneIsCamera = true
exports.fakeShake = false
exports.microLagTarget = "weapon"

exports.cgHands = false
exports.animatedHandMesh = false

exports.musicDuringGameplay = false
exports.motionBlur = false
exports.bokehDof = false
exports.realVideoEncode = false

exports.chaseLumen = false
exports.chaseNanite = false
exports.chaseVsm = false
exports.chaseMetaHuman = false
exports.chaseHardwareRayTracing = false

exports.stylePick = null
exports.genreTint = null

exports.arShakeVerified = false
exports.livePassClaimed = false
exports.simPassClaimed = false
exports.missing = [
  "research_notes/bodycam-visuals-realism-research-20261112-0030/report.md",
  "visual-style-recording-tv-vending.md"
]

exports.week1Steps = [
  { id: "camera-rig", kind: "data", unityFile: null },
  { id: "one-pass", kind: "data", unityFile: null },
  { id: "rec-hud", kind: "data", unityFile: null },
  { id: "baked-light-flashlight", kind: "data", unityFile: null },
  { id: "audio", kind: "data", unityFile: null },
  { id: "lite-hands", kind: "data", unityFile: null },
  { id: "performance-guardrails", kind: "data", unityFile: null }
]