// CommonJS module for B2-18 professions C103-C107

'use strict';

const professions = [
  {
    id: 101,
    slot: 'C103',
    status: 'PROPOSED',
    passive: 'Bug Spray — spray your room, swarm leaves 10s (T1, 1×/haunt) / 20s (T2, 2×) / 30s + one nest destroyed (T3, 3×)',
    newGesture: false,
    movementBuff: false,
    secondHeldProp: null,
    cgHands: false,
    arHeldProp: 'spray bottle',
    tierMagnitudes: [10, 20, 30],
    tierDescriptions: [
      'T1: 10s swarm flee, 1× haunt potency',
      'T2: 20s swarm flee, 2× haunt potency',
      'T3: 30s + nest destroyed, 3× haunt potency'
    ],
    cardZoneHatL1: 'Plain work cap, dark',
    cardZoneHatL2: 'Work cap + respirator mask strap over ears',
    cardZoneHatL3: 'Work cap + full respirator mask (face accessory, over selfie, under hat)',
    cardZoneBelowL1: 'Spray-tank strap diagonally over chest',
    cardZoneBelowL2: 'Tank strap + belt of trap boxes',
    cardZoneBelowL3: 'Tank strap + belt + bug-spray can clipped to belt',
    excludedAssets: ['Tropical Pith Helmet', 'Suushimi binoculars'],
    excludedAssetsUsable: [false, false]
  },
  {
    id: 102,
    slot: 'C104',
    status: 'PROPOSED',
    passive: 'Whistle Stop — blow the whistle while the monster chases a teammate, it chases YOU for 10s (T1, 1×/haunt) / 20s (T2, 2×) / 30s + rescued teammate +10 Sanity (T3, 3×)',
    newGesture: false,
    movementBuff: false,
    secondHeldProp: null,
    cgHands: false,
    arHeldProp: 'whistle on lanyard',
    tierMagnitudes: [10, 20, 30],
    tierDescriptions: [
      'T1: 10s monster retargets to Lifeguard, 1× haunt potency',
      'T2: 20s monster retargets to Lifeguard, 2× haunt potency',
      'T3: 30s + rescued teammate +10 Sanity, 3× haunt potency'
    ],
    cardZoneHatL1: 'Red lifeguard cap / visor',
    cardZoneHatL2: 'Red cap + sunglasses',
    cardZoneHatL3: 'Red cap + sunglasses + sunburn / zinc nose stripe (makeup)',
    cardZoneBelowL1: 'Whistle on a lanyard over the belief shirt',
    cardZoneBelowL2: 'Whistle lanyard + red-cross pin on chest',
    cardZoneBelowL3: 'Whistle lanyard + red-cross pin + rescue-buoy strap over shoulder',
    excludedAssets: ['bone whistle (Maya)', 'Whistle (The Hunt Museum)'],
    excludedAssetsUsable: [false, false]
  },
  {
    id: 103,
    slot: 'C105',
    status: 'PROPOSED',
    passive: 'Enclosure — shut a supporting monster in the room it is in, it cannot leave for 10s (T1, 1×/haunt) / 20s (T2, 2×) / 30s + it cannot make noise (T3, 3×)',
    newGesture: false,
    movementBuff: false,
    secondHeldProp: null,
    cgHands: false,
    arHeldProp: 'key ring',
    tierMagnitudes: [10, 20, 30],
    tierDescriptions: [
      'T1: 10s monster cannot leave room, 1× haunt potency',
      'T2: 20s monster cannot leave room, 2× haunt potency',
      'T3: 30s + monster cannot make noise, 3× haunt potency'
    ],
    cardZoneHatL1: 'Safari / pith helmet, khaki',
    cardZoneHatL2: 'Pith helmet + binoculars strap over hat',
    cardZoneHatL3: 'Pith helmet + binoculars around neck + khaki vest collar',
    cardZoneBelowL1: 'Key ring on a belt loop over the belief shirt',
    cardZoneBelowL2: 'Key ring + feed-bucket strap',
    cardZoneBelowL3: 'Key ring + feed-bucket strap + animal-tag lanyard',
    excludedAssets: ['Tropical Pith Helmet', 'Suushimi binoculars'],
    excludedAssetsUsable: [false, false]
  },
  {
    id: 104,
    slot: 'C106',
    status: 'PROPOSED',
    passive: 'Trail Signs — ask the Director which room the monster will enter next (T1, 1×/round) / + pace (T2, 2×) / + pace + 10s early warning (T3, 3×)',
    newGesture: false,
    movementBuff: false,
    secondHeldProp: null,
    cgHands: false,
    arHeldProp: 'compass',
    tierMagnitudes: [10, 20, 30],
    tierDescriptions: [
      'T1: Director reveals next room, 1× haunt potency',
      'T2: + pace, 2× haunt potency',
      'T3: + pace + 10s early warning, 3× haunt potency'
    ],
    cardZoneHatL1: 'Flat-brim ranger hat, green',
    cardZoneHatL2: 'Ranger hat + sunglasses',
    cardZoneHatL3: 'Ranger hat + sunglasses + pine-tree pin on hat band',
    cardZoneBelowL1: 'Ranger badge pin on chest over belief shirt',
    cardZoneBelowL2: 'Badge pin + binoculars strap',
    cardZoneBelowL3: 'Badge pin + binoculars + compass on a lanyard',
    excludedAssets: [],
    excludedAssetsUsable: []
  },
  {
    id: 105,
    slot: 'C107',
    status: 'PROPOSED',
    passive: 'We Buy Anything — pawned items sell for +10 coins (T1) / +20 (T2) / +30 + one spent item pawned for 10 coins (T3), on top of the locked pawn formula (50% ↓10 + spent 10 flat + gold +10)',
    newGesture: false,
    movementBuff: false,
    secondHeldProp: null,
    cgHands: false,
    arHeldProp: 'jeweller\'s loupe',
    tierMagnitudes: [10, 20, 30],
    tierDescriptions: [
      'T1: +10 coins bonus',
      'T2: +20 coins bonus',
      'T3: +30 + one spent item pawned for 10 coins'
    ],
    cardZoneHatL1: 'Flat cap, grey',
    cardZoneHatL2: 'Flat cap + jeweller\'s loupe over one eye',
    cardZoneHatL3: 'Flat cap + loupe + grey moustache / sideburns (makeup/hair)',
    cardZoneBelowL1: 'Gold chain over the belief shirt',
    cardZoneBelowL2: 'Gold chain + pawn-ticket pin on chest',
    cardZoneBelowL3: 'Gold chain + pawn-ticket pin + magnifier on a cord',
    excludedAssets: [],
    excludedAssetsUsable: []
  }
];

const binocularsOwners = {
  zookeeper: 'national-park',
  ranger: 'german-6x30',
  status: 'PROPOSED'
};

const folded = false;
const assetsDownloaded = 0;
const openLocks = [1, 2, 3, 4, 5, 6].map(id => ({ id, selected: null }));
const pawnShopMerchantDuringRound = false;
const excludedAssets = ['Tropical Pith Helmet', 'Suushimi binoculars'];

module.exports = {
  professions,
  binocularsOwners,
  folded,
  assetsDownloaded,
  openLocks,
  pawnShopMerchantDuringRound,
  excludedAssets
};