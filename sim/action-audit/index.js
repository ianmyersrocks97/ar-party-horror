const crypto = require('crypto');

let seqCounter = 0;
let lastHash = '';

const lockedDamages = {
  gun: 20,
  punch: 10,
  spear: 20,
  trident: 20,
  cattleProd: 10,
  bowShort: 10,
  sword: 20,
  axe: 20,
};

function __resetState() {
  seqCounter = 0;
  lastHash = '';
}

function record(name) {
  if (lockedDamages[name] !== undefined) {
    const damage = lockedDamages[name];
    seqCounter += 1;
    const currentSeq = seqCounter;
    const prevHash = seqCounter === 1 ? '' : lastHash;

    const payload = JSON.stringify({ name, damage });
    const hash = crypto
      .createHash('sha256')
      .update(prevHash + payload)
      .digest('hex');

    const entry = {
      seq: currentSeq,
      type: 'attack',
      payload,
      prevHash,
      hash,
    };

    lastHash = hash;

    return {
      name,
      damage,
      damageStatus: 'LOCKED',
      cooldown: null,
      cooldownStatus: 'DRAFT',
      sanityCost: null,
      sanityCostStatus: 'DRAFT',
      entry,
    };
  } else {
    return { status: 'OPEN', name, damage: null };
  }
}

function verify(entries) {
  if (entries.length === 0) {
    return { ok: true };
  }

  let expectedPrevHash = '';

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];

    if (entry.seq !== i + 1) {
      return { ok: false, seq: entry.seq };
    }

    if (entry.prevHash !== expectedPrevHash) {
      return { ok: false, seq: entry.seq };
    }

    const computedHash = crypto
      .createHash('sha256')
      .update(entry.prevHash + entry.payload)
      .digest('hex');

    if (computedHash !== entry.hash) {
      return { ok: false, seq: entry.seq };
    }

    expectedPrevHash = entry.hash;
  }

  return { ok: true };
}

module.exports = { record, verify, __resetState };