'use strict';

function catchphrase(id) {
  if (id === 'Q26') {
    return { text: 'Go to your room!', action: 'SEND', status: 'LOCKED' };
  }
  if (id >= 'Q21' && id <= 'Q25') {
    return { status: 'OPEN' };
  }
  return {};
}

const rejected = (line) => line === 'Because I said so';

const soundStunSeconds = { value: 3, status: 'LOCKED' };

const APPROVED = [
  { name: 'Hindu Aegis', status: 'APPROVED' },
  { name: 'Witch Doctor Mend', status: 'APPROVED' },
  { name: 'Jewish Unmask', status: 'APPROVED' },
];

module.exports = {
  catchphrase,
  rejected,
  soundStunSeconds,
  APPROVED,
};