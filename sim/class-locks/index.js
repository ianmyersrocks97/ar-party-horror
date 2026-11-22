'use strict';

const USE_LEVELS = {
  L0: 3,
  L1: 4,
  L2: 5,
  L3: 6,
};

const AFFINITY = {
  L0: { percent: 0, status: 'OPEN' },
  L1: { percent: 10, status: 'LOCKED' },
  L2: { percent: 20, status: 'LOCKED' },
  L3: { percent: 30, status: 'LOCKED' },
};

const KAREN = {
  purse: {
    inventorySlots: 2,
    upgradeTo: 4,
  },
  hoarder: {
    cannotDrop: true,
  },
};

const MOVEMENT_SPEED_BUFF_TYPES = new Set(['speed', 'haste', 'quickness', 'swiftness']);

function isMovementSpeedBuff(buff) {
  if (!buff || !buff.type) return false;
  const type = buff.type.toLowerCase();
  return MOVEMENT_SPEED_BUFF_TYPES.has(type);
}

const REVIVE_CHANNEL_DURATION = 3; // seconds, fixed, not shortened

function getLockLevel(affinity) {
  if (affinity === 'L1') return { level: 4, status: 'LOCKED', percent: 10 };
  if (affinity === 'L2') return { level: 5, status: 'LOCKED', percent: 20 };
  if (affinity === 'L3') return { level: 6, status: 'LOCKED', percent: 30 };
  return { level: 3, status: 'OPEN', percent: 0 };
}

function checkKarenFeature(feature) {
  if (feature === 'purse') {
    return { ...KAREN.purse };
  }
  if (feature === 'hoarder') {
    return { ...KAREN.hoarder };
  }
  return null;
}

function getReviveChannelDuration() {
  return REVIVE_CHANNEL_DURATION;
}

module.exports = {
  USE_LEVELS,
  AFFINITY,
  KAREN,
  isMovementSpeedBuff,
  getLockLevel,
  checkKarenFeature,
  getReviveChannelDuration,
};