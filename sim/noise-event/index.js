'use strict'

// Radius and decay are draft. whole-house stays a label. null decay means seconds were not given.
const DRAFT = {
  whisper: { radius: 3, decay: 3 },
  talk: { radius: 6, decay: 5 },
  scream: { radius: 'whole-house', decay: 10 },
  'walk-slow': { radius: 1, decay: 1 },
  'walk-normal': { radius: 4, decay: 3 },
  run: { radius: 10, decay: 6 },
  drop: { radius: 5, decay: 4 },
  door: { radius: 5, decay: 4 },
  hack: { radius: 6, decay: null, glow: true },
  'melee-swing': { radius: 5, decay: null },
  gunshot: { radius: 'whole-house', decay: null },
  bow: { radius: 3, decay: null },
}

const FAKE_LURE_REJECT = new Set(['no-go', 'stairs', 'outside', 'locked'])

function makeNoise({ kind, sourcePlayer, sourceNode, timestamp, realOrFake, preHaunt }) {
  const draft = DRAFT[kind]
  if (!draft) {
    throw new Error(`Unknown kind: ${kind}`)
  }
  const noise = {
    sourcePlayer,
    sourceNode,
    radius: draft.radius,
    decay: draft.decay,
    timestamp,
    realOrFake,
    attracts: kind === 'scream' && preHaunt === false,
    status: 'DRAFT',
  }
  if (Object.prototype.hasOwnProperty.call(draft, 'glow')) {
    noise.glow = draft.glow
  }
  return noise
}

function allowLure({ realOrFake, destination }) {
  if (realOrFake === 'real') {
    return { allowed: true }
  }
  return { allowed: !FAKE_LURE_REJECT.has(destination) }
}

module.exports = { makeNoise, allowLure }
