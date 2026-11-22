'use strict';

const bottle = {
  bottomCut: { fraction: 0.25, status: 'LOCKED' },
  maxHeight: { fraction: 0.5, status: 'LOCKED' },
  showTop: { fraction: 0.75, status: 'LOCKED' },
  renderHands: false,
  quickDraw: false,
  handModel: false,
  kind: 'bottle'
};

const sword = {
  bottomCut: { fraction: 0.25, status: 'LOCKED' },
  maxHeight: { fraction: 0.5, status: 'LOCKED' },
  renderHands: false,
  quickDraw: false,
  handModel: false,
  kind: 'sword',
  showsHandle: false
};

const magnifier = {
  bottomCut: { fraction: 0.25, status: 'LOCKED' },
  maxHeight: { fraction: 0.5, status: 'LOCKED' },
  handleBottomCut: { fraction: 0.5, status: 'LOCKED' },
  renderHands: false,
  quickDraw: false,
  handModel: false,
  kind: 'magnifier'
};

const drink = {
  bottomCut: { fraction: 0.25, status: 'LOCKED' },
  maxHeight: { fraction: 0.5, status: 'LOCKED' },
  renderHands: false,
  quickDraw: false,
  handModel: false,
  kind: 'drink',
  grows: true,
  scale: { status: 'OPEN' }
};

function frame(kind) {
  switch (kind) {
    case 'bottle':
      return bottle;
    case 'sword':
      return sword;
    case 'magnifier':
      return magnifier;
    case 'drink':
      return drink;
    default:
      throw new Error('Unknown kind: ' + kind);
  }
}

module.exports = { frame };
