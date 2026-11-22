const POOL = {
  Aztec: { status: 'LOCKED', usableBy: 'anyone' },
  Mayan: { status: 'LOCKED', usableBy: 'anyone' },
  Chinese: { status: 'LOCKED', usableBy: 'anyone' },
  Greek: { status: 'LOCKED', usableBy: 'anyone' },
  Roman: { status: 'LOCKED', usableBy: 'anyone' },
  Egyptian: { status: 'LOCKED', usableBy: 'anyone' },
  'Babylonian/Anunnaki': { status: 'LOCKED', usableBy: 'anyone' },
  'Native American': { status: 'LOCKED', usableBy: 'anyone' },
  Thai: { status: 'LOCKED', usableBy: 'anyone' },
  Japanese: { status: 'LOCKED', usableBy: 'anyone' },
  Norse: { status: 'LOCKED', usableBy: 'anyone' },
  'Old Demons': { status: 'LOCKED', usableBy: 'anyone' },
};

function useCount(n) {
  return n === 1 || n === 2 || n === 3;
}

function isMonsterAllowed(name) {
  return Object.keys(POOL).includes(name);
}

module.exports = { POOL, useCount, isMonsterAllowed };