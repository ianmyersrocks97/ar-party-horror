// animation-file times stay OPEN

const CHANNELS = {
  pickup: { seconds: 3, status: 'DRAFT' },
  door: { seconds: 5, status: 'DRAFT' },
  barricade: { seconds: 10, status: 'DRAFT' },
  use: { seconds: 3, status: 'DRAFT' },
  reload: { seconds: 2, status: 'DRAFT' },
  equip: { seconds: 1, status: 'DRAFT' },
  unequip: { seconds: 0, status: 'DRAFT' },
  batterySwap: { seconds: 2, status: 'DRAFT' },
  heal: { seconds: 3, status: 'DRAFT' },
  revive: { seconds: 3, status: 'LOCKED' },
  ritual: { seconds: 10, status: 'DRAFT' },
  grapple: { seconds: 1, status: 'DRAFT' },
  pushBlocked: { seconds: 10, status: 'DRAFT' },
  crucifixHold: { seconds: 2, status: 'DRAFT' },
  bagOpen: { seconds: 3, status: 'LOCKED' },
}

const EXEMPT = new Set(['revive', 'bagOpen'])

const CANCEL_REASONS = {
  'all-stop': 'LOCKED',
  hit: 'DRAFT',
  'left-anchor': 'DRAFT',
  'lost-sight': 'DRAFT',
}

function row(name) {
  if (!Object.hasOwn(CHANNELS, name)) {
    throw new Error(`Unknown channel: ${name}`)
  }
  return CHANNELS[name]
}

export function channelSeconds(name) {
  return row(name).seconds
}

function withAgility(base, agility) {
  const reduction = Math.min(0.5, agility * 0.02)
  const seconds = base * (1 - reduction)
  const floor = base / 2
  return seconds < floor ? floor : seconds
}

export function effectiveSeconds({ name, agility, sluggishHands }) {
  const found = row(name)
  if (EXEMPT.has(name)) {
    return { seconds: found.seconds, status: found.status }
  }
  const agilityOn = typeof agility === 'number' && agility !== 0
  if (sluggishHands === true && agilityOn) {
    return { status: 'OPEN' }
  }
  if (sluggishHands === true) {
    return { seconds: found.seconds * 1.5, status: 'DRAFT' }
  }
  if (agilityOn) {
    return { seconds: withAgility(found.seconds, agility), status: 'DRAFT' }
  }
  return { seconds: found.seconds, status: found.status }
}

export function cancel({ reason }) {
  if (!Object.hasOwn(CANCEL_REASONS, reason)) {
    throw new Error(`Unknown cancel reason: ${reason}`)
  }
  return { cancelled: true, cost: 0, effect: false, status: CANCEL_REASONS[reason] }
}
