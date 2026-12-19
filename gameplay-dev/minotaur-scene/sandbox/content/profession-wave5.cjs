'use strict';

const C = new Proxy({}, { get(_, k) { return require('./catalog.cjs')[k]; } });

const STORE_KEY = 'professionWave5';
const SOURCE_DOCUMENT = 'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md';
const MAX_ARRAY_LEN = 64;
const MAX_LOG_LEN = 128;
const MAX_USE_COUNT = 100;
const MAX_DEPTH = 20;
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

const STORE_KEYS = Object.freeze([
  'version',
  'usesByHaunt',
  'usesByRound',
  'searchedRooms',
  'foundItemAnchors',
  'monsterPings',
  'openedDoors',
  'revealedHiddenItems',
  'monsterDecoys',
  'dimLights',
  'barricades',
  'houseAlarms',
  'mechanicalStalls',
  'houseEvents',
  'activeCarries',
  'noiseCues',
  'reviveGrogginess',
  'privateIntel'
]);

const PRIVATE_EVENT_TYPES = Object.freeze([
  'wave5-bartender-truth',
  'wave5-cashier-scan',
  'wave5-hairdresser-hint',
  'wave5-bus-driver-route',
  'wave5-police-noise-check',
  'wave5-house-cleaner-item-revealed'
]);
const PRIVATE_EVENT_SET = new Set(PRIVATE_EVENT_TYPES);

const PRIVATE_INTEL_KINDS = new Set([
  'playerTruthQuestion',
  'scanMonsterHealth',
  'trueHauntHint',
  'routeMap',
  'noiseTruthCheck'
]);

const HOUSE_EVENT_TYPES = new Set(['flood', 'fire', 'freeze']);
const ANCHOR_KINDS = new Set(['drawer', 'table']);
const ITEM_POOLS = new Set(['any', 'belief-or-pantheon']);
const PING_SPEEDS = new Set(['walking', 'running']);
const PING_SOURCES = new Set(['profession-16', 'profession-27']);
const MECHANICAL_TAGS = new Set(['robot', 'mechanical', 'machine', 'android', 'automaton', 'cybernetic']);

const DATA = {
  schema: 'profession-wave5/1',
  wave: '5C',
  sourceDocument: SOURCE_DOCUMENT,
  professions: [
    {
      id: 'profession-15',
      sourceId: 15,
      name: 'Bar Tender',
      effectName: 'Tell Me Your Problems',
      status: 'DEV wave5 slice; source-grounded T1-T3',
      effect: 'Ask the Director 1/2/3 yes/no truth questions about another player per haunt; T3 drink items heal +10 more when served.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 15. Bar Tender',
        headingLine: 431,
        sha256: '5195de5b0baa072b7c0faaad4cd436adb0c930489c3021b6eb686e23dc2f4346'
      },
      hooks: ['activateAbility', 'modifyDrinkHealAmount', 'modifyHealAmount'],
      ability: {
        action: 'playerTruthQuestion',
        cadence: 'haunt',
        targets: ['teammate'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Tell Me Your Problems',
          sourceLine: 437,
          sourceText: 'once per haunt, ask the Director one yes/no question about another player (are they the traitor? are they possessed?) and get a true answer.',
          status: 'PENDING_DEPENDENCY',
          requires: ['hidden-traitor role assignment'],
          effects: {
            abilityUses: 1,
            ability: 'playerTruthQuestion',
            answerFormat: 'yesNo',
            target: 'otherPlayer'
          }
        },
        {
          tier: 2,
          effectName: 'Tell Me Your Problems',
          sourceLine: 437,
          sourceText: 'twice per haunt, one true yes/no answer about another player each time.',
          status: 'PENDING_DEPENDENCY',
          requires: ['hidden-traitor role assignment'],
          effects: {
            abilityUses: 2,
            ability: 'playerTruthQuestion',
            answerFormat: 'yesNo',
            target: 'otherPlayer'
          }
        },
        {
          tier: 3,
          effectName: 'Tell Me Your Problems',
          sourceLine: 437,
          sourceText: 'three times per haunt, one true yes/no answer each time, and any drink item heals +10 more when you serve it.',
          status: 'PENDING_DEPENDENCY',
          requires: ['hidden-traitor role assignment', 'drink-item serving hook'],
          effects: {
            abilityUses: 3,
            ability: 'playerTruthQuestion',
            answerFormat: 'yesNo',
            target: 'otherPlayer',
            drinkHealingBonus: 10
          }
        }
      ]
    },
    {
      id: 'profession-16',
      sourceId: 16,
      name: 'Waiter / Waitress',
      effectName: 'Remembers Every Table',
      status: 'DEV wave5 slice; source-grounded T1-T3',
      effect: 'Marks searched rooms on your map; T2 also marks found-item anchors; T3 keeps monster last-known-position ping visible for 30s.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 16. Waiter / Waitress',
        headingLine: 439,
        sha256: '9b86cc5a28be3c23f709c9e4acdbfa7723fec9a2d05a49220877766b72aba7f6'
      },
      hooks: ['onRoomSearched', 'onItemDiscovered', 'recordMonsterPing', 'modifyMonsterPingDurationMs'],
      ability: null,
      tiers: [
        {
          tier: 1,
          effectName: 'Remembers Every Table',
          sourceLine: 445,
          sourceText: 'rooms you have already searched are marked on your map, so you never re-search an empty room.',
          status: 'implemented',
          requires: [],
          effects: {
            marksSearchedRooms: true
          }
        },
        {
          tier: 2,
          effectName: 'Remembers Every Table',
          sourceLine: 445,
          sourceText: 'searched rooms are marked, and anchors where you already found an item are marked too.',
          status: 'implemented',
          requires: [],
          effects: {
            marksSearchedRooms: true,
            marksSearchedItemAnchors: true
          }
        },
        {
          tier: 3,
          effectName: 'Remembers Every Table',
          sourceLine: 445,
          sourceText: "searched rooms and found-item anchors are marked, and the monster's last-known-position ping stays visible on your map for 30s instead of fading.",
          status: 'implemented',
          requires: [],
          effects: {
            marksSearchedRooms: true,
            marksSearchedItemAnchors: true,
            monsterPingVisibilitySeconds: 30
          }
        }
      ]
    },
    {
      id: 'profession-17',
      sourceId: 17,
      name: 'Cashier',
      effectName: 'Exact Change',
      status: 'DEV wave5 slice; source-grounded T1-T3',
      effect: 'Selling an item to the TV merchant yields +10/+20/+30 bonus coins; T3 scans a monster once per haunt to reveal its Health number.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 17. Cashier',
        headingLine: 447,
        sha256: '0e645e10416745c28fcaab931fd93c75a7a64d1a5fa8ac7b9e2bd7d01d615efb'
      },
      hooks: ['modifyItemSaleCoins', 'activateAbility'],
      ability: {
        action: 'scanMonsterHealth',
        cadence: 'haunt',
        targets: ['monster'],
        minTier: 3
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Exact Change',
          sourceLine: 453,
          sourceText: 'whenever you sell an item to the TV merchant, you get +10 coins on top of the price.',
          status: 'PENDING_DEPENDENCY',
          requires: ['TV merchant item-sale transaction hook'],
          effects: {
            itemSaleBonusCoins: 10
          }
        },
        {
          tier: 2,
          effectName: 'Exact Change',
          sourceLine: 453,
          sourceText: 'whenever you sell an item to the merchant, you get +20 coins on top.',
          status: 'PENDING_DEPENDENCY',
          requires: ['TV merchant item-sale transaction hook'],
          effects: {
            itemSaleBonusCoins: 20
          }
        },
        {
          tier: 3,
          effectName: 'Exact Change',
          sourceLine: 453,
          sourceText: 'whenever you sell an item to the merchant, you get +30 coins on top, and once per haunt you can scan a monster to reveal its Health number.',
          status: 'PENDING_DEPENDENCY',
          requires: ['TV merchant item-sale transaction hook'],
          effects: {
            itemSaleBonusCoins: 30,
            abilityUses: 1,
            ability: 'scanMonsterHealth'
          }
        }
      ]
    },
    {
      id: 'profession-19',
      sourceId: 19,
      name: 'Delivery Driver',
      effectName: 'Shortcut',
      status: 'DEV wave5 slice; source-grounded T1-T3',
      effect: 'Move instantly and silently to an adjacent room 1/2/3 times per haunt; T3 map shows the fastest route to the nearest objective.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 19. Delivery Driver',
        headingLine: 463,
        sha256: '19dbf3117ccad602d690fe441fbc7b0e51d064349fc83ec6dee877a6b1c35a58'
      },
      hooks: ['activateAbility', 'getFastestObjectiveRoute'],
      ability: {
        action: 'silentAdjacentMove',
        cadence: 'haunt',
        targets: ['anchor'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Shortcut',
          sourceLine: 469,
          sourceText: 'once per haunt, move instantly to any adjacent room (no walking, no noise ping for the move).',
          status: 'implemented',
          requires: [],
          effects: {
            abilityUses: 1,
            ability: 'silentAdjacentMove',
            noiseOnMove: false
          }
        },
        {
          tier: 2,
          effectName: 'Shortcut',
          sourceLine: 469,
          sourceText: 'twice per haunt, move instantly to any adjacent room.',
          status: 'implemented',
          requires: [],
          effects: {
            abilityUses: 2,
            ability: 'silentAdjacentMove',
            noiseOnMove: false
          }
        },
        {
          tier: 3,
          effectName: 'Shortcut',
          sourceLine: 469,
          sourceText: 'three times per haunt, move instantly to any adjacent room, and your map shows the fastest route to the nearest objective.',
          status: 'implemented',
          requires: [],
          effects: {
            abilityUses: 3,
            ability: 'silentAdjacentMove',
            noiseOnMove: false,
            showsFastestObjectiveRoute: true
          }
        }
      ]
    },
    {
      id: 'profession-20',
      sourceId: 20,
      name: 'Hairdresser',
      effectName: 'Steady Hands',
      status: 'DEV wave5 slice; source-grounded T1-T3',
      effect: 'Hit chance +10%/+20%/+30% on all attacks; T3 asks the Director once per haunt for one true thing about the haunt.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 20. Hairdresser',
        headingLine: 471,
        sha256: '3f846901d72b8e813a1091ecfdbd2ea5b5e15e78caa9a050ea7a08cdfac66182'
      },
      hooks: ['modifyAttackHitChance', 'activateAbility'],
      ability: {
        action: 'trueHauntHint',
        cadence: 'haunt',
        targets: ['self'],
        minTier: 3
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Steady Hands',
          sourceLine: 477,
          sourceText: 'hit chance +10% on all attacks.',
          status: 'PENDING_DEPENDENCY',
          requires: ['attack hit-resolution modifier'],
          effects: {
            attackHitChanceBonus: 0.1,
            attackHitChancePoints: 10
          }
        },
        {
          tier: 2,
          effectName: 'Steady Hands',
          sourceLine: 477,
          sourceText: 'hit chance +20% on all attacks.',
          status: 'PENDING_DEPENDENCY',
          requires: ['attack hit-resolution modifier'],
          effects: {
            attackHitChanceBonus: 0.2,
            attackHitChancePoints: 20
          }
        },
        {
          tier: 3,
          effectName: 'Steady Hands',
          sourceLine: 477,
          sourceText: 'hit chance +30% on all attacks, and once per haunt the Director tells you one true thing about the haunt (gossip, while cutting).',
          status: 'PENDING_DEPENDENCY',
          requires: ['attack hit-resolution modifier'],
          effects: {
            attackHitChanceBonus: 0.3,
            attackHitChancePoints: 30,
            abilityUses: 1,
            ability: 'trueHauntHint'
          }
        }
      ]
    },
    {
      id: 'profession-27',
      sourceId: 27,
      name: 'Security Guard',
      effectName: 'Watch the Monitors',
      status: 'DEV wave5 slice; source-grounded T1-T3',
      effect: 'Monster noise pings stay on your phone map 10s/20s/30s longer; T2 shows speed (walking/running); T3 shows exit direction.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 27. Security Guard — "Watch the Monitors"',
        headingLine: 534,
        sha256: 'fbd4d2d912ca0257ceb8a58bb2d6ae0039ab8e6c12ef84b67fd636f2c948c8a6'
      },
      hooks: ['recordMonsterPing', 'modifyMonsterPingDurationMs'],
      ability: null,
      tiers: [
        {
          tier: 1,
          effectName: 'Watch the Monitors',
          sourceLine: 540,
          sourceText: "A monster noise ping stays on your phone's map 10s after it fades for everyone else.",
          status: 'PENDING_DEPENDENCY',
          requires: ['monster noise ping persistence hook on phone map'],
          effects: {
            pingExtraSeconds: 10
          }
        },
        {
          tier: 2,
          effectName: 'Watch the Monitors',
          sourceLine: 541,
          sourceText: "The ping stays 20s longer, and shows the monster's speed (walking / running).",
          status: 'PENDING_DEPENDENCY',
          requires: ['monster noise ping persistence hook on phone map'],
          effects: {
            pingExtraSeconds: 20,
            showsMonsterSpeed: true
          }
        },
        {
          tier: 3,
          effectName: 'Watch the Monitors',
          sourceLine: 542,
          sourceText: 'The ping stays 30s longer, shows speed, and shows which direction the monster left in.',
          status: 'PENDING_DEPENDENCY',
          requires: ['monster noise ping persistence hook on phone map'],
          effects: {
            pingExtraSeconds: 30,
            showsMonsterSpeed: true,
            showsMonsterExitDirection: true
          }
        }
      ]
    },
    {
      id: 'profession-28',
      sourceId: 28,
      name: 'Janitor',
      effectName: 'Keys to Everything',
      status: 'DEV wave5 slice; source-grounded T1-T3',
      effect: 'Open 1/2/3 locked doors per haunt for free without a key; T3 opened doors cannot be locked again by the haunt.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 28. Janitor — "Keys to Everything"',
        headingLine: 545,
        sha256: 'f1c4ae5d516cf8a13fd4e6e30ce3e9cf6d61218309aca4d0161014b4af82a19a'
      },
      hooks: ['activateAbility', 'isDoorOpenedByJanitor', 'canHauntLockDoor'],
      ability: {
        action: 'freeDoorOpen',
        cadence: 'haunt',
        targets: ['door'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Keys to Everything',
          sourceLine: 550,
          sourceText: 'Open 1 locked door per haunt for free — no key item needed. The door stays open.',
          status: 'PENDING_DEPENDENCY',
          requires: ['locked-door interaction hook (free open, per-haunt use)'],
          effects: {
            abilityUses: 1,
            freeDoorOpen: true
          }
        },
        {
          tier: 2,
          effectName: 'Keys to Everything',
          sourceLine: 551,
          sourceText: 'Open 2 locked doors per haunt for free.',
          status: 'PENDING_DEPENDENCY',
          requires: ['locked-door interaction hook (free open, per-haunt use)'],
          effects: {
            abilityUses: 2,
            freeDoorOpen: true
          }
        },
        {
          tier: 3,
          effectName: 'Keys to Everything',
          sourceLine: 552,
          sourceText: 'Open 3 locked doors per haunt for free, and each door you open cannot be locked again by the haunt.',
          status: 'PENDING_DEPENDENCY',
          requires: ['locked-door interaction hook (free open, per-haunt use)'],
          effects: {
            abilityUses: 3,
            freeDoorOpen: true,
            openedDoorStaysUnlocked: true
          }
        }
      ]
    },
    {
      id: 'profession-29',
      sourceId: 29,
      name: 'House Cleaner',
      effectName: 'Finds Lost Things',
      status: 'DEV wave5 slice; source-grounded T1-T3',
      effect: 'Search a drawer or table anchor 1/2/3 times per haunt to reveal 1 extra hidden item; T3 item is always belief or pantheon.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 29. House Cleaner — "Finds Lost Things"',
        headingLine: 555,
        sha256: '6252aefcdbc8565063f5436d3a2f0a485dd5561a60ab818bc4d79f794740be72'
      },
      hooks: ['activateAbility'],
      ability: {
        action: 'revealHiddenItem',
        cadence: 'haunt',
        targets: ['anchor:self'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Finds Lost Things',
          sourceLine: 561,
          sourceText: 'Once per haunt, when you search a drawer or table anchor, the Director reveals 1 extra hidden item there.',
          status: 'PENDING_DEPENDENCY',
          requires: ['drawer/table anchor search hook (extra hidden item reveal)'],
          effects: {
            abilityUses: 1,
            extraHiddenItems: 1
          }
        },
        {
          tier: 2,
          effectName: 'Finds Lost Things',
          sourceLine: 562,
          sourceText: 'Twice per haunt, searching a drawer or table reveals 1 extra hidden item each time.',
          status: 'PENDING_DEPENDENCY',
          requires: ['drawer/table anchor search hook (extra hidden item reveal)'],
          effects: {
            abilityUses: 2,
            extraHiddenItems: 1
          }
        },
        {
          tier: 3,
          effectName: 'Finds Lost Things',
          sourceLine: 563,
          sourceText: 'Three times per haunt, searching a drawer or table reveals 1 extra hidden item each time, and the item is always a belief or pantheon item (never generic).',
          status: 'PENDING_DEPENDENCY',
          requires: ['drawer/table anchor search hook (extra hidden item reveal)', 'belief/pantheon item pool taxonomy'],
          effects: {
            abilityUses: 3,
            extraHiddenItems: 1,
            extraItemPool: 'belief-or-pantheon'
          }
        }
      ]
    },
    {
      id: 'profession-30',
      sourceId: 30,
      name: 'Pet Sitter',
      effectName: 'Treats in the Pocket',
      status: 'DEV wave5 slice; source-grounded T1-T3',
      effect: 'Once per round, turn a supporting monster into a noise decoy at a chosen node for 10s/20s/30s; T2+ harmless; T3 carries 1 item.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 30. Pet Sitter — "Treats in the Pocket"',
        headingLine: 566,
        sha256: '8a1632a149055e5589ba909ca88a53a32fd7070edb296e46896075c45f56197e'
      },
      hooks: ['activateAbility', 'activeDecoyLureNode', 'isSupportingMonsterHarmless', 'carriedDecoyItemId', 'tick'],
      ability: {
        action: 'treatDecoy',
        cadence: 'round',
        targets: ['monster'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Treats in the Pocket',
          sourceLine: 572,
          sourceText: 'Once per round, feed a supporting monster a treat: it follows you and makes noise at a node you pick for 10s, drawing the main monster there.',
          status: 'implemented',
          requires: [],
          effects: {
            abilityUses: 1,
            decoyDurationSeconds: 10
          }
        },
        {
          tier: 2,
          effectName: 'Treats in the Pocket',
          sourceLine: 573,
          sourceText: 'The decoy lasts 20s, and the supporting monster will not attack anyone while it is your decoy.',
          status: 'implemented',
          requires: [],
          effects: {
            abilityUses: 1,
            decoyDurationSeconds: 20,
            decoyHarmless: true
          }
        },
        {
          tier: 3,
          effectName: 'Treats in the Pocket',
          sourceLine: 574,
          sourceText: 'The decoy lasts 30s, will not attack anyone, and carries 1 item for you while it follows.',
          status: 'implemented',
          requires: [],
          effects: {
            abilityUses: 1,
            decoyDurationSeconds: 30,
            decoyHarmless: true,
            decoyCarriesItems: 1
          }
        }
      ]
    },
    {
      id: 'profession-31',
      sourceId: 31,
      name: 'Plumber',
      effectName: 'Through the Pipes',
      status: 'DEV wave5 slice; source-grounded T1-T3',
      effect: 'Use a vent anchor 1/2/3 times per haunt to move silently to a connected room node; T3 can bring 1 teammate.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 31. Plumber — "Through the Pipes"',
        headingLine: 577,
        sha256: 'd0d8677126ef4b49bfd0abacfd9cf00b4a23c21cd960a2bb7ef91db5ba7f3fdf'
      },
      hooks: ['activateAbility'],
      ability: {
        action: 'silentVentTravel',
        cadence: 'haunt',
        targets: ['anchor'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Through the Pipes',
          sourceLine: 583,
          sourceText: "Once per haunt, use a vent anchor to move to a connected room's node silently — no noise ping.",
          status: 'PENDING_DEPENDENCY',
          requires: ['vent anchor silent travel hook'],
          effects: {
            abilityUses: 1,
            silentVentTravel: true
          }
        },
        {
          tier: 2,
          effectName: 'Through the Pipes',
          sourceLine: 584,
          sourceText: 'Twice per haunt, silent vent travel.',
          status: 'PENDING_DEPENDENCY',
          requires: ['vent anchor silent travel hook'],
          effects: {
            abilityUses: 2,
            silentVentTravel: true
          }
        },
        {
          tier: 3,
          effectName: 'Through the Pipes',
          sourceLine: 585,
          sourceText: 'Three times per haunt, silent vent travel, and you may bring 1 teammate with you.',
          status: 'PENDING_DEPENDENCY',
          requires: ['vent anchor silent travel hook'],
          effects: {
            abilityUses: 3,
            silentVentTravel: true,
            bringTeammates: 1
          }
        }
      ]
    },
    {
      id: 'profession-32',
      sourceId: 32,
      name: 'Electrician',
      effectName: 'Rewire',
      status: 'DEV wave5 slice; source-grounded T1-T3',
      effect: 'Every battery you swap in lasts +10s/+20s/+30s longer; T3 dead battery swapped out still gives 10s of dim light.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 32. Electrician — "Rewire"',
        headingLine: 588,
        sha256: '997c6f0fc047cacff542671bc00f22d221d30bfdb077165132ad2b91c109fef1'
      },
      hooks: ['modifyBatteryDurationMs', 'onBatterySwapped', 'hasDimLight', 'tick'],
      ability: null,
      tiers: [
        {
          tier: 1,
          effectName: 'Rewire',
          sourceLine: 594,
          sourceText: 'Every battery you swap in lasts 10s longer than a normal battery.',
          status: 'PENDING_DEPENDENCY',
          requires: ['battery swap duration hook'],
          effects: {
            batteryBonusSeconds: 10
          }
        },
        {
          tier: 2,
          effectName: 'Rewire',
          sourceLine: 595,
          sourceText: 'Every battery you swap in lasts 20s longer.',
          status: 'PENDING_DEPENDENCY',
          requires: ['battery swap duration hook'],
          effects: {
            batteryBonusSeconds: 20
          }
        },
        {
          tier: 3,
          effectName: 'Rewire',
          sourceLine: 596,
          sourceText: 'Every battery you swap in lasts 30s longer, and a dead battery you swap out still gives 10s of dim light while you change it.',
          status: 'PENDING_DEPENDENCY',
          requires: ['battery swap duration hook'],
          effects: {
            batteryBonusSeconds: 30,
            swappedOutDimLightSeconds: 10
          }
        }
      ]
    },
    {
      id: 'profession-33',
      sourceId: 33,
      name: 'Carpenter',
      effectName: 'Measure Twice',
      status: 'DEV wave5 slice; source-grounded T1-T3',
      effect: 'Barricades you build have +10/+20/+30 HP (60/70/80 total); T3 broken barricade makes 10s whole-house warning noise.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 33. Carpenter — "Measure Twice"',
        headingLine: 599,
        sha256: 'dc70efcca8db12826be854173ca51cfc03f29b9c7342f8e6c377e20c3560717d'
      },
      hooks: ['modifyBarricadeHealth', 'activateAbility', 'damageBarricade', 'isBarricadeStanding', 'activeHouseAlarms', 'tick'],
      ability: {
        action: 'buildBarricade',
        cadence: 'repeatable',
        targets: ['anchor:self'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Measure Twice',
          sourceLine: 604,
          sourceText: 'Barricades you build have +10 HP (60 total instead of 50).',
          status: 'implemented',
          requires: [],
          effects: {
            barricadeBaseHealth: 50,
            barricadeHealthBonus: 10
          }
        },
        {
          tier: 2,
          effectName: 'Measure Twice',
          sourceLine: 605,
          sourceText: 'Barricades you build have +20 HP (70 total).',
          status: 'implemented',
          requires: [],
          effects: {
            barricadeBaseHealth: 50,
            barricadeHealthBonus: 20
          }
        },
        {
          tier: 3,
          effectName: 'Measure Twice',
          sourceLine: 606,
          sourceText: 'Barricades you build have +30 HP (80 total), and a monster breaking one makes whole-house noise for 10s, warning the team.',
          status: 'implemented',
          requires: [],
          effects: {
            barricadeBaseHealth: 50,
            barricadeHealthBonus: 30,
            barricadeBreakNoiseSeconds: 10
          }
        }
      ]
    },
    {
      id: 'profession-34',
      sourceId: 34,
      name: 'Mechanic',
      effectName: 'Engine Trouble',
      status: 'DEV wave5 slice; source-grounded T1-T3',
      effect: 'Hitting a robot or mechanical monster delays its next move 10s/20s/30s; T2+ next attack deals -10 damage; T3 blocks its next special power.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 34. Mechanic — "Engine Trouble"',
        headingLine: 609,
        sha256: '0c607a738d96b24549f80f520ce3fef47850514dcd1bf6bd705faea4c77f3534'
      },
      hooks: ['onMonsterHit', 'isMonsterMoveDelayed', 'consumeMechanicalAttackPenalty', 'consumeMechanicalSpecialBlock', 'tick'],
      ability: null,
      tiers: [
        {
          tier: 1,
          effectName: 'Engine Trouble',
          sourceLine: 615,
          sourceText: 'When you hit a robot or mechanical monster, its next move is delayed 10s.',
          status: 'implemented',
          requires: [],
          effects: {
            mechanicalMonsterDelaySeconds: 10
          }
        },
        {
          tier: 2,
          effectName: 'Engine Trouble',
          sourceLine: 616,
          sourceText: 'The delay is 20s, and its next attack deals 10 less damage.',
          status: 'implemented',
          requires: [],
          effects: {
            mechanicalMonsterDelaySeconds: 20,
            nextAttackDamageReduction: 10
          }
        },
        {
          tier: 3,
          effectName: 'Engine Trouble',
          sourceLine: 617,
          sourceText: 'The delay is 30s, its next attack deals 10 less damage, and it cannot use its special power on its next move.',
          status: 'implemented',
          requires: [],
          effects: {
            mechanicalMonsterDelaySeconds: 30,
            nextAttackDamageReduction: 10,
            blocksSpecialPowerNextMove: true
          }
        }
      ]
    },
    {
      id: 'profession-36',
      sourceId: 36,
      name: 'Roofer',
      effectName: 'Steady on the Roof',
      status: 'DEV wave5 slice; source-grounded T1-T3 (T3 first-hit scope pending spec)',
      effect: 'While standing still, dodge chance is +10/+20/+30; T3 first hit while still misses outright (reset scope pending specification).',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 36. Roofer — "Steady on the Roof"',
        headingLine: 630,
        sha256: 'ba7a70b06ce9a334afb46e44cf7da78fbfd7a6ff8b18c7807fad672392eaf1da'
      },
      hooks: ['modifyDodgeChance', 'evaluateStandStillFirstHit'],
      ability: null,
      tiers: [
        {
          tier: 1,
          effectName: 'Steady on the Roof',
          sourceLine: 636,
          sourceText: 'While you stand still, your dodge chance is +10.',
          status: 'PENDING_DEPENDENCY',
          requires: ['stand-still detection + dodge-chance hook'],
          effects: {
            standStillDodgeBonus: 10
          }
        },
        {
          tier: 2,
          effectName: 'Steady on the Roof',
          sourceLine: 637,
          sourceText: 'While you stand still, your dodge chance is +20.',
          status: 'PENDING_DEPENDENCY',
          requires: ['stand-still detection + dodge-chance hook'],
          effects: {
            standStillDodgeBonus: 20
          }
        },
        {
          tier: 3,
          effectName: 'Steady on the Roof',
          sourceLine: 638,
          sourceText: 'While you stand still, your dodge chance is +30, and the first hit that would land on you while still misses outright.',
          status: 'PENDING_DEPENDENCY',
          specBlocked: true,
          requires: [
            'stand-still detection + dodge-chance hook',
            'scope of "first hit ... while still" undefined (per haunt, per round, or per stand-still)'
          ],
          effects: {
            standStillDodgeBonus: 30,
            firstHitMisses: true
          }
        }
      ]
    },
    {
      id: 'profession-41',
      sourceId: 41,
      name: 'Bus Driver',
      effectName: 'Route Map',
      status: 'DEV wave5 slice; source-grounded T1-T3',
      effect: 'Ask the Director 1/2/3 times per haunt for the monster-free path to any room; T3 also shows nearest unclaimed item on the way.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 41. Bus Driver — "Route Map"',
        headingLine: 684,
        sha256: 'b49c970977224823ecefeec235414fa145c08ab9584ce51965ca9396551d500d'
      },
      hooks: ['activateAbility'],
      ability: {
        action: 'routeMap',
        cadence: 'haunt',
        targets: ['anchor'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Route Map',
          sourceLine: 690,
          sourceText: 'Once per haunt, the Director shows you the monster-free path to any room you pick.',
          status: 'implemented',
          requires: [],
          effects: {
            abilityUses: 1,
            showsMonsterFreePath: true
          }
        },
        {
          tier: 2,
          effectName: 'Route Map',
          sourceLine: 691,
          sourceText: 'Twice per haunt, the Director shows you the monster-free path to any room.',
          status: 'implemented',
          requires: [],
          effects: {
            abilityUses: 2,
            showsMonsterFreePath: true
          }
        },
        {
          tier: 3,
          effectName: 'Route Map',
          sourceLine: 692,
          sourceText: 'Three times per haunt, and the path also shows the nearest unclaimed item on the way.',
          status: 'implemented',
          requires: [],
          effects: {
            abilityUses: 3,
            showsMonsterFreePath: true,
            showsNearestUnclaimedItem: true
          }
        }
      ]
    },
    {
      id: 'profession-43',
      sourceId: 43,
      name: 'Sailor',
      effectName: 'Weather Eye',
      status: 'DEV wave5 slice; source-grounded T1-T3',
      effect: 'Early warning 10s/20s/30s before a House Event (flood/fire/freeze); T1 your room only; T2 names the room; T3 names room and event type.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 43. Sailor — "Weather Eye"',
        headingLine: 706,
        sha256: '9ed5d82cf1a2c09544fdafded3bc92e612a2476c42bd00cead5773e9d933f4a5'
      },
      hooks: ['scheduleHouseEvent', 'getWeatherWarnings', 'tick'],
      ability: null,
      tiers: [
        {
          tier: 1,
          effectName: 'Weather Eye',
          sourceLine: 713,
          sourceText: 'The Director warns you 10s before a House Event (flood / fire / freeze) hits the room you are in.',
          status: 'PENDING_DEPENDENCY',
          requires: ['House Event early-warning hook'],
          effects: {
            houseEventWarningSeconds: 10
          }
        },
        {
          tier: 2,
          effectName: 'Weather Eye',
          sourceLine: 714,
          sourceText: 'The warning comes 20s early, and tells you which room the event will hit.',
          status: 'PENDING_DEPENDENCY',
          requires: ['House Event early-warning hook'],
          effects: {
            houseEventWarningSeconds: 20,
            namesRoom: true
          }
        },
        {
          tier: 3,
          effectName: 'Weather Eye',
          sourceLine: 715,
          sourceText: 'The warning comes 30s early, names the room, and names what the event will do (flood / fire / freeze).',
          status: 'PENDING_DEPENDENCY',
          requires: ['House Event early-warning hook'],
          effects: {
            houseEventWarningSeconds: 30,
            namesRoom: true,
            namesEventType: true
          }
        }
      ]
    },
    {
      id: 'profession-44',
      sourceId: 44,
      name: 'Firefighter',
      effectName: 'Carry Them Out',
      status: 'DEV wave5 slice; source-grounded T1-T3',
      effect: 'Pick up and carry a downed teammate 1/1/2 nodes (1/2/3 times per haunt); T3 monster cannot target either player while carrying.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 44. Firefighter — "Carry Them Out"',
        headingLine: 718,
        sha256: '156deb08a7b25830bc983123b7c567676af22de5ac6ef8660e39237c25d53c7f'
      },
      hooks: ['activateAbility', 'isCarryProtected', 'canMonsterTarget'],
      ability: {
        action: 'carryDownedTeammate',
        cadence: 'haunt',
        targets: ['teammate'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Carry Them Out',
          sourceLine: 723,
          sourceText: "Once per haunt, pick up a downed teammate and carry them 1 node to a safer room (they stay downed, but out of the monster's room).",
          status: 'implemented',
          requires: [],
          effects: {
            abilityUses: 1,
            carryNodes: 1
          }
        },
        {
          tier: 2,
          effectName: 'Carry Them Out',
          sourceLine: 724,
          sourceText: 'Twice per haunt, carry a downed teammate 1 node.',
          status: 'implemented',
          requires: [],
          effects: {
            abilityUses: 2,
            carryNodes: 1
          }
        },
        {
          tier: 3,
          effectName: 'Carry Them Out',
          sourceLine: 725,
          sourceText: 'Three times per haunt, carry a downed teammate 2 nodes, and while you carry them the monster cannot target either of you.',
          status: 'implemented',
          requires: [],
          effects: {
            abilityUses: 3,
            carryNodes: 2,
            monsterCannotTargetCarrier: true
          }
        }
      ]
    },
    {
      id: 'profession-45',
      sourceId: 45,
      name: 'Police Officer',
      effectName: "Detective's Eye",
      status: 'DEV wave5 slice; source-grounded T1-T3',
      effect: 'Check 1/2/3 times per round whether the last noise heard was real or fake; T3 also reveals the fake noise lure node.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 45. Police Officer — "Detective\'s Eye"',
        headingLine: 728,
        sha256: '5bdd2e94fb692930b2a22cbc9ba1e434eb6af5f902e3ef1a4a64656283907111'
      },
      hooks: ['recordNoiseCue', 'activateAbility'],
      ability: {
        action: 'noiseTruthCheck',
        cadence: 'round',
        targets: ['self'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: "Detective's Eye",
          sourceLine: 734,
          sourceText: 'Once per round, ask the Director: was the last noise you heard real or fake? You get a true answer.',
          status: 'implemented',
          requires: [],
          effects: {
            abilityUses: 1,
            noiseTruthCheck: true
          }
        },
        {
          tier: 2,
          effectName: "Detective's Eye",
          sourceLine: 735,
          sourceText: 'Twice per round, real-or-fake check on the last noise.',
          status: 'implemented',
          requires: [],
          effects: {
            abilityUses: 2,
            noiseTruthCheck: true
          }
        },
        {
          tier: 3,
          effectName: "Detective's Eye",
          sourceLine: 736,
          sourceText: 'Three times per round, and the check also tells you which node the fake noise was trying to lure you to.',
          status: 'implemented',
          requires: [],
          effects: {
            abilityUses: 3,
            noiseTruthCheck: true,
            revealsLureNode: true
          }
        }
      ]
    },
    {
      id: 'profession-48',
      sourceId: 48,
      name: 'Paramedic',
      effectName: 'First on Scene',
      status: 'DEV wave5 slice; source-grounded T1-T3',
      effect: 'Reviving a downed teammate restores 50 Health + 10/20/30 Sanity; T3 removes the 10s groggy window so they act immediately.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 48. Paramedic — "First on Scene"',
        headingLine: 760,
        sha256: 'b0ef4ecfaa580ffa77248333614301ddbe3048ee7bf77aa939d5a6bc21857c3e'
      },
      hooks: ['modifyHealAmount', 'modifyReviveOutcome', 'activateAbility', 'isReviveGroggy', 'tick'],
      ability: {
        action: 'revive',
        cadence: 'repeatable',
        targets: ['teammate'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: 'First on Scene',
          sourceLine: 766,
          sourceText: 'When you revive a downed teammate, they also wake with 10 Sanity (normally 0).',
          status: 'implemented',
          requires: [],
          effects: {
            reviveHealth: 50,
            reviveSanity: 10,
            reviveGroggySeconds: 10
          }
        },
        {
          tier: 2,
          effectName: 'First on Scene',
          sourceLine: 767,
          sourceText: 'Your revives restore 20 Sanity as well as 50 Health.',
          status: 'implemented',
          requires: [],
          effects: {
            reviveHealth: 50,
            reviveSanity: 20,
            reviveGroggySeconds: 10
          }
        },
        {
          tier: 3,
          effectName: 'First on Scene',
          sourceLine: 768,
          sourceText: 'Your revives restore 30 Sanity as well as 50 Health, and the revived player can act immediately (no 10s groggy window).',
          status: 'implemented',
          requires: [],
          effects: {
            reviveHealth: 50,
            reviveSanity: 30,
            reviveGroggySeconds: 0
          }
        }
      ]
    },
    {
      id: 'profession-49',
      sourceId: 49,
      name: 'Dentist',
      effectName: 'Steady Hands',
      status: 'DEV wave5 slice; source-grounded T1-T3',
      effect: "Hit chance on a monster's weak point is +10/+20/+30; T3 weak-point hits deal +10 damage.",
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 49. Dentist — "Steady Hands"',
        headingLine: 771,
        sha256: '7c4f58c02e47733428a86f99a02ca4d5b580515b7838e2935ba3cea8cf3b9bad'
      },
      hooks: ['modifyAttackHitChance', 'modifyWeakPointDamage'],
      ability: null,
      tiers: [
        {
          tier: 1,
          effectName: 'Steady Hands',
          sourceLine: 777,
          sourceText: "Your hit chance on a monster's weak point is +10.",
          status: 'PENDING_DEPENDENCY',
          requires: ['monster weak-point hit-chance/damage hook'],
          effects: {
            weakPointHitChanceBonus: 10
          }
        },
        {
          tier: 2,
          effectName: 'Steady Hands',
          sourceLine: 778,
          sourceText: "Your hit chance on a monster's weak point is +20.",
          status: 'PENDING_DEPENDENCY',
          requires: ['monster weak-point hit-chance/damage hook'],
          effects: {
            weakPointHitChanceBonus: 20
          }
        },
        {
          tier: 3,
          effectName: 'Steady Hands',
          sourceLine: 779,
          sourceText: "Your hit chance on a monster's weak point is +30, and a weak-point hit deals +10 damage.",
          status: 'PENDING_DEPENDENCY',
          requires: ['monster weak-point hit-chance/damage hook'],
          effects: {
            weakPointHitChanceBonus: 30,
            weakPointDamageBonus: 10
          }
        }
      ]
    }
  ]
};

function freezeDeep(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(freezeDeep);
    Object.freeze(value);
  }
  return value;
}

freezeDeep(DATA);

const PROFESSIONS = new Map(DATA.professions.map(p => [p.id, p]));
const PROFESSION_IDS = Object.freeze(DATA.professions.map(p => p.id));

const fail = msg => { throw new Error(msg); };
const clone = x => JSON.parse(JSON.stringify(x));

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function assertSafeTree(value, depth = 0) {
  if (depth > MAX_DEPTH) fail('Checkpoint nesting limit exceeded');
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) fail('Non-finite number in checkpoint');
    return;
  }
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (Array.isArray(value)) {
    for (const item of value) assertSafeTree(item, depth + 1);
    return;
  }
  if (!isPlainObject(value)) fail('Non-plain object in checkpoint');
  for (const key of Object.getOwnPropertyNames(value)) {
    if (FORBIDDEN_KEYS.has(key)) fail(`Forbidden key in checkpoint: ${key}`);
    assertSafeTree(value[key], depth + 1);
  }
}

function assertExactKeys(obj, expected, label) {
  if (!isPlainObject(obj)) fail(`Invalid ${label}: plain object required`);
  const keys = Object.keys(obj);
  if (keys.length !== expected.length || expected.some(k => !Object.hasOwn(obj, k))) {
    fail(`Invalid ${label}: unexpected or missing keys`);
  }
}

function assertId(value, label, maxLen = 80) {
  if (typeof value !== 'string' || value.length < 1 || value.length > maxLen) {
    fail(`Invalid ${label}: non-empty string required`);
  }
}

function assertRole(value, label) {
  if (typeof value !== 'string' || !C.roles.includes(value)) {
    fail(`Invalid ${label}: unknown spatial role`);
  }
}

function assertSafeInt(value, min, max, label) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    fail(`Invalid ${label}: integer in [${min}, ${max}] required`);
  }
}

function assertTier(value, label) {
  if (value !== 1 && value !== 2 && value !== 3) {
    fail(`Invalid ${label}: tier must be 1, 2, or 3`);
  }
}

function initialState() {
  return {
    version: 1,
    usesByHaunt: {},
    usesByRound: {},
    searchedRooms: {},
    foundItemAnchors: {},
    monsterPings: [],
    openedDoors: [],
    revealedHiddenItems: [],
    monsterDecoys: [],
    dimLights: [],
    barricades: [],
    houseAlarms: [],
    mechanicalStalls: [],
    houseEvents: [],
    activeCarries: [],
    noiseCues: [],
    reviveGrogginess: [],
    privateIntel: []
  };
}

function requireRuntime(rt) {
  if (!rt || !rt.state || typeof rt.now !== 'function') {
    fail('Runtime with state and clock required');
  }
  const now = rt.now();
  if (!Number.isFinite(now) || now < 0) fail('Runtime clock must be a finite non-negative number');
  return now;
}

function emitEvent(rt, type, actorId, payload = {}) {
  if (typeof rt.event === 'function') {
    rt.event(type, actorId, payload);
  }
}

function resolveRoundKey(rt) {
  if (typeof rt?.state?.roundKey === 'string' && rt.state.roundKey.length > 0) {
    return rt.state.roundKey;
  }
  const id = typeof rt?.state?.id === 'string' && rt.state.id.length > 0 ? rt.state.id : 'session';
  const round = Number.isSafeInteger(rt?.state?.round) && rt.state.round > 0 ? rt.state.round : 1;
  return `${id}:round-${round}`;
}

function getTierSpec(actor) {
  if (!actor) return null;
  const prof = PROFESSIONS.get(actor.classId);
  if (!prof) return null;
  const tier = actor.professionTier ?? 1;
  if (tier !== 1 && tier !== 2 && tier !== 3) return null;
  const tierSpec = prof.tiers.find(t => t.tier === tier);
  return tierSpec ? { prof, tier, tierSpec, effects: tierSpec.effects } : null;
}

function getNeighbors(rt, nodeRole, extraEdges = null) {
  const edges = [];
  if (Array.isArray(rt?.room?.graph?.edges)) edges.push(...rt.room.graph.edges);
  if (Array.isArray(extraEdges)) edges.push(...extraEdges);
  const out = [];
  for (const edge of edges) {
    if (!Array.isArray(edge) || edge.length < 2) continue;
    const [a, b] = edge;
    if (a === nodeRole && b !== nodeRole && C.roles.includes(b) && !out.includes(b)) out.push(b);
    else if (b === nodeRole && a !== nodeRole && C.roles.includes(a) && !out.includes(a)) out.push(a);
  }
  out.sort();
  return out;
}

function isAdjacent(rt, from, to, extraEdges = null) {
  if (from === to) return false;
  return getNeighbors(rt, from, extraEdges).includes(to);
}

function shortestPath(rt, from, to, blockedNodes = new Set()) {
  if (!C.roles.includes(from) || !C.roles.includes(to)) return null;
  if (blockedNodes.has(to)) return null;
  if (from === to) return [from];
  const visited = new Set([from]);
  const queue = [[from]];
  while (queue.length > 0) {
    const path = queue.shift();
    const cur = path[path.length - 1];
    for (const next of getNeighbors(rt, cur)) {
      if (visited.has(next) || blockedNodes.has(next)) continue;
      const nextPath = [...path, next];
      if (next === to) return nextPath;
      visited.add(next);
      queue.push(nextPath);
    }
  }
  return null;
}

function catalogEntries() {
  return DATA.professions.map(p => ({
    id: p.id,
    sourceId: p.sourceId,
    name: p.name,
    status: p.status,
    effect: p.effect,
    source: `${p.source.file}:${p.tiers[0].sourceLine}`,
    availableTiers: [1, 2, 3],
    tiers: p.tiers.map(t => clone(t)),
    ...(p.ability ? { ability: clone(p.ability) } : {}),
    wave5: true
  }));
}

function ensure(rt) {
  if (!rt?.state) fail('Runtime state required');
  if (!isPlainObject(rt.state[STORE_KEY])) {
    rt.state[STORE_KEY] = initialState();
    return rt.state[STORE_KEY];
  }
  const s = rt.state[STORE_KEY];
  if (s.version !== 1) s.version = 1;
  for (const mapKey of ['usesByHaunt', 'usesByRound', 'searchedRooms', 'foundItemAnchors']) {
    if (!isPlainObject(s[mapKey])) s[mapKey] = {};
  }
  for (const listKey of [
    'monsterPings', 'openedDoors', 'revealedHiddenItems', 'monsterDecoys', 'dimLights',
    'barricades', 'houseAlarms', 'mechanicalStalls', 'houseEvents', 'activeCarries',
    'noiseCues', 'reviveGrogginess', 'privateIntel'
  ]) {
    if (!Array.isArray(s[listKey])) s[listKey] = [];
  }
  return s;
}

function reset(rt) {
  if (!rt?.state) return null;
  rt.state[STORE_KEY] = initialState();
  return rt.state[STORE_KEY];
}

function pruneExpired(rt, store, now, suppressConsequences = false) {
  let removed = 0;

  const nextPings = store.monsterPings.filter(x => now < x.expiresAt);
  removed += store.monsterPings.length - nextPings.length;
  store.monsterPings = nextPings;

  const nextDecoys = [];
  for (const d of store.monsterDecoys) {
    if (now >= d.expiresAt) {
      removed++;
      if (!suppressConsequences) {
        emitEvent(rt, 'wave5-pet-sitter-decoy-expired', d.actorId, {
          supportingMonsterId: d.supportingMonsterId,
          decoyNodeRole: d.decoyNodeRole
        });
      }
    } else {
      nextDecoys.push(d);
    }
  }
  store.monsterDecoys = nextDecoys;

  const nextDimLights = [];
  for (const l of store.dimLights) {
    if (now >= l.expiresAt) {
      removed++;
      if (!suppressConsequences) {
        emitEvent(rt, 'wave5-electrician-dim-light-expired', l.actorId, { nodeRole: l.nodeRole });
      }
    } else {
      nextDimLights.push(l);
    }
  }
  store.dimLights = nextDimLights;

  const nextAlarms = store.houseAlarms.filter(x => now < x.expiresAt);
  removed += store.houseAlarms.length - nextAlarms.length;
  store.houseAlarms = nextAlarms;

  const nextStalls = store.mechanicalStalls.filter(
    x => now < x.moveDelayedUntil || x.nextAttackDamageReduction > 0 || x.specialPowerBlocked
  );
  removed += store.mechanicalStalls.length - nextStalls.length;
  store.mechanicalStalls = nextStalls;

  const nextEvents = store.houseEvents.filter(x => now < x.hitsAt);
  removed += store.houseEvents.length - nextEvents.length;
  store.houseEvents = nextEvents;

  const nextGroggy = store.reviveGrogginess.filter(x => now < x.expiresAt);
  removed += store.reviveGrogginess.length - nextGroggy.length;
  store.reviveGrogginess = nextGroggy;

  return removed;
}

function tick(rt) {
  const now = requireRuntime(rt);
  const store = rt.state[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return 0;
  return pruneExpired(rt, store, now, false);
}

function pushPrivateIntel(store, entry) {
  if (store.privateIntel.length >= MAX_LOG_LEN) store.privateIntel.shift();
  store.privateIntel.push(entry);
}

// ---------- Passive & Query Helpers ----------

function isDrinkItem(itemOrContext) {
  if (!itemOrContext) return false;
  if (itemOrContext.isDrink === true) return true;
  if (itemOrContext.itemCategory === 'drink' || itemOrContext.category === 'drink') return true;
  const tags = itemOrContext.tags || itemOrContext.itemType?.tags;
  if (Array.isArray(tags) && tags.includes('drink')) return true;
  if (typeof itemOrContext.typeId === 'string') {
    const def = C.itemDefinition(itemOrContext.typeId);
    if (Array.isArray(def?.tags) && def.tags.includes('drink')) return true;
  }
  return false;
}

function modifyDrinkHealAmount(rt, actorId, baseAmount, context = {}) {
  if (!Number.isFinite(baseAmount) || baseAmount < 0) fail('Heal amount must be a finite non-negative number');
  requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return { amount: baseAmount, bonus: 0 };
  const actor = rt.state.players?.[actorId];
  const spec = getTierSpec(actor);
  if (spec?.prof.id === 'profession-15' && spec.effects.drinkHealingBonus && isDrinkItem(context)) {
    const bonus = spec.effects.drinkHealingBonus;
    return { amount: baseAmount + bonus, bonus };
  }
  return { amount: baseAmount, bonus: 0 };
}

function modifyHealAmount(rt, actorId, baseAmount, context = {}) {
  if (!Number.isFinite(baseAmount) || baseAmount < 0) fail('Heal amount must be a finite non-negative number');
  requireRuntime(rt);
  const defaultOut = { health: baseAmount, sanity: 0, healthBonus: 0, sanityBonus: 0, groggyMs: 10000 };
  if (rt.state.lifecycle !== 'RUNNING') return defaultOut;
  const actor = rt.state.players?.[actorId];
  const spec = getTierSpec(actor);
  if (!spec) return defaultOut;

  if (spec.prof.id === 'profession-15' && isDrinkItem(context)) {
    const bonus = spec.effects.drinkHealingBonus || 0;
    return {
      health: baseAmount + bonus,
      sanity: 0,
      healthBonus: bonus,
      sanityBonus: 0,
      groggyMs: 0
    };
  }

  const kind = context?.kind || 'revive';
  if (spec.prof.id === 'profession-48' && kind === 'revive') {
    const sanityBonus = spec.effects.reviveSanity || 0;
    const groggyMs = (spec.effects.reviveGroggySeconds ?? 10) * 1000;
    return {
      health: baseAmount,
      sanity: sanityBonus,
      healthBonus: 0,
      sanityBonus,
      groggyMs
    };
  }

  return defaultOut;
}

function modifyReviveOutcome(rt, actorId, baseHealth = 50) {
  return modifyHealAmount(rt, actorId, baseHealth, { kind: 'revive' });
}

function isReviveGroggy(rt, playerId) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return false;
  const now = rt.now();
  return store.reviveGrogginess.some(x => x.targetId === playerId && now < x.expiresAt);
}

function onRoomSearched(rt, actorId, nodeRole) {
  requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return { marked: false, nodeRole: null };
  const actor = rt.state.players?.[actorId];
  if (!actor || !actor.connected || actor.health <= 0) return { marked: false, nodeRole: null };
  const role = nodeRole || actor.nodeRole;
  assertRole(role, 'searched nodeRole');
  const spec = getTierSpec(actor);
  if (!spec || spec.prof.id !== 'profession-16' || !spec.effects.marksSearchedRooms) {
    return { marked: false, nodeRole: role };
  }
  const store = ensure(rt);
  if (!Array.isArray(store.searchedRooms[actorId])) store.searchedRooms[actorId] = [];
  if (!store.searchedRooms[actorId].includes(role)) {
    store.searchedRooms[actorId].push(role);
    return { marked: true, nodeRole: role };
  }
  return { marked: false, nodeRole: role };
}

function onItemDiscovered(rt, actorId, itemId, opts = {}) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') {
    return { roomMarked: false, anchorMarked: false, nodeRole: null, anchorId: null };
  }
  const actor = rt.state.players?.[actorId];
  if (!actor || !actor.connected || actor.health <= 0) {
    return { roomMarked: false, anchorMarked: false, nodeRole: null, anchorId: null };
  }
  const item = itemId ? rt.state.items?.[itemId] : null;
  const nodeRole = (item && C.roles.includes(item.nodeRole)) ? item.nodeRole : (opts.nodeRole || actor.nodeRole);
  assertRole(nodeRole, 'item discovery nodeRole');
  const spec = getTierSpec(actor);
  if (!spec || spec.prof.id !== 'profession-16') {
    return { roomMarked: false, anchorMarked: false, nodeRole, anchorId: null };
  }
  const roomRes = onRoomSearched(rt, actorId, nodeRole);
  let anchorMarked = false;
  let anchorId = null;
  if (spec.effects.marksSearchedItemAnchors) {
    anchorId = typeof opts.anchorId === 'string' && opts.anchorId.length > 0 ? opts.anchorId : `anchor:${nodeRole}`;
    assertId(anchorId, 'anchorId');
    const safeItemId = typeof itemId === 'string' && itemId.length > 0 ? itemId : `item-at-${nodeRole}`;
    assertId(safeItemId, 'itemId');
    const store = ensure(rt);
    if (!Array.isArray(store.foundItemAnchors[actorId])) store.foundItemAnchors[actorId] = [];
    const exists = store.foundItemAnchors[actorId].some(a => a.anchorId === anchorId && a.itemId === safeItemId);
    if (!exists && store.foundItemAnchors[actorId].length < MAX_ARRAY_LEN) {
      store.foundItemAnchors[actorId].push({ anchorId, nodeRole, itemId: safeItemId, foundAt: now });
      anchorMarked = true;
    }
  }
  return { roomMarked: roomRes.marked, anchorMarked, nodeRole, anchorId };
}

function modifyMonsterPingDurationMs(rt, actorId, baseDurationMs) {
  if (!Number.isFinite(baseDurationMs) || baseDurationMs < 0) fail('Ping duration must be a finite non-negative number');
  requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return Math.round(baseDurationMs);
  const actor = rt.state.players?.[actorId];
  const spec = getTierSpec(actor);
  if (!spec) return Math.round(baseDurationMs);
  if (spec.prof.id === 'profession-27') {
    return Math.round(baseDurationMs + (spec.effects.pingExtraSeconds || 0) * 1000);
  }
  if (spec.prof.id === 'profession-16' && spec.effects.monsterPingVisibilitySeconds) {
    return Math.round(Math.max(baseDurationMs, spec.effects.monsterPingVisibilitySeconds * 1000));
  }
  return Math.round(baseDurationMs);
}

function recordMonsterPing(rt, ping = {}) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return [];
  if (!isPlainObject(ping)) fail('Monster ping must be a plain object');
  const monsterId = ping.monsterId || Object.keys(rt.state.monsters || {})[0];
  assertId(monsterId, 'monsterId');
  const monster = rt.state.monsters?.[monsterId];
  const nodeRole = ping.nodeRole || monster?.nodeRole;
  assertRole(nodeRole, 'monster ping nodeRole');
  const baseDurationMs = ping.baseDurationMs !== undefined ? ping.baseDurationMs : 5000;
  if (!Number.isFinite(baseDurationMs) || baseDurationMs < 0) fail('Invalid baseDurationMs');
  const speed = ping.speed !== undefined && ping.speed !== null ? ping.speed : null;
  if (speed !== null && !PING_SPEEDS.has(speed)) fail('Invalid monster speed: must be walking or running');
  const exitDirection = ping.exitDirection !== undefined && ping.exitDirection !== null ? ping.exitDirection : null;
  if (exitDirection !== null) assertId(exitDirection, 'exitDirection');

  const store = ensure(rt);
  const recorded = [];
  for (const player of Object.values(rt.state.players || {})) {
    if (!player.connected || player.health <= 0) continue;
    const spec = getTierSpec(player);
    if (!spec) continue;
    if (spec.prof.id === 'profession-27') {
      const durationMs = modifyMonsterPingDurationMs(rt, player.id, baseDurationMs);
      const entry = {
        viewerId: player.id,
        monsterId,
        nodeRole,
        expiresAt: now + durationMs,
        speed: spec.effects.showsMonsterSpeed ? speed : null,
        exitDirection: spec.effects.showsMonsterExitDirection ? exitDirection : null,
        source: 'profession-27'
      };
      if (store.monsterPings.length >= MAX_ARRAY_LEN) store.monsterPings.shift();
      store.monsterPings.push(entry);
      recorded.push({ ...entry });
    } else if (spec.prof.id === 'profession-16' && spec.effects.monsterPingVisibilitySeconds) {
      const durationMs = modifyMonsterPingDurationMs(rt, player.id, baseDurationMs);
      const entry = {
        viewerId: player.id,
        monsterId,
        nodeRole,
        expiresAt: now + durationMs,
        speed: null,
        exitDirection: null,
        source: 'profession-16'
      };
      if (store.monsterPings.length >= MAX_ARRAY_LEN) store.monsterPings.shift();
      store.monsterPings.push(entry);
      recorded.push({ ...entry });
    }
  }
  return recorded;
}

function modifyItemSaleCoins(rt, actorId, baseCoins) {
  if (!Number.isFinite(baseCoins) || baseCoins < 0) fail('Base sale coins must be a finite non-negative number');
  requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return { total: Math.round(baseCoins), bonus: 0 };
  const actor = rt.state.players?.[actorId];
  const spec = getTierSpec(actor);
  if (spec?.prof.id === 'profession-17') {
    const bonus = spec.effects.itemSaleBonusCoins || 0;
    return { total: Math.round(baseCoins + bonus), bonus };
  }
  return { total: Math.round(baseCoins), bonus: 0 };
}

function getFastestObjectiveRoute(rt, actorId) {
  requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return null;
  const actor = rt.state.players?.[actorId];
  const spec = getTierSpec(actor);
  if (!spec || spec.prof.id !== 'profession-19' || !spec.effects.showsFastestObjectiveRoute) return null;

  const scenario = C.scenarios.find(s => s.id === rt.state.scenarioId);
  const roleMap = rt.state.objective?.roles || scenario?.roles || {};
  const candidateNodes = [...new Set(Object.values(roleMap).filter(r => C.roles.includes(r)))].sort();
  if (!candidateNodes.length) return null;

  let best = null;
  for (const targetNode of candidateNodes) {
    const path = shortestPath(rt, actor.nodeRole, targetNode);
    if (!path) continue;
    if (!best || path.length < best.path.length) {
      best = { targetNode, path, hops: path.length - 1 };
    }
  }
  return best;
}

function modifyAttackHitChance(rt, actorId, baseChance, context = {}) {
  if (!Number.isFinite(baseChance) || baseChance < 0) fail('Base hit chance must be a finite non-negative number');
  requireRuntime(rt);
  const isUnit = context?.unit === true;
  const cap = isUnit ? 1 : 100;
  if (rt.state.lifecycle !== 'RUNNING') {
    return { base: baseChance, bonus: 0, total: Math.min(cap, baseChance) };
  }
  const actor = rt.state.players?.[actorId];
  const spec = getTierSpec(actor);
  if (!spec) return { base: baseChance, bonus: 0, total: Math.min(cap, baseChance) };

  let bonus = 0;
  if (spec.prof.id === 'profession-20') {
    bonus = isUnit ? (spec.effects.attackHitChanceBonus || 0) : (spec.effects.attackHitChancePoints || 0);
  } else if (spec.prof.id === 'profession-49' && context?.weakPoint === true) {
    const pts = spec.effects.weakPointHitChanceBonus || 0;
    bonus = isUnit ? Number((pts / 100).toFixed(4)) : pts;
  }
  const total = Math.min(cap, Number((baseChance + bonus).toFixed(4)));
  return { base: baseChance, bonus, total };
}

function modifyWeakPointDamage(rt, actorId, baseDamage, context = {}) {
  if (!Number.isFinite(baseDamage) || baseDamage < 0) fail('Base damage must be a finite non-negative number');
  requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return { base: baseDamage, bonus: 0, total: baseDamage };
  const actor = rt.state.players?.[actorId];
  const spec = getTierSpec(actor);
  if (spec?.prof.id === 'profession-49' && context?.weakPoint === true && spec.effects.weakPointDamageBonus) {
    const bonus = spec.effects.weakPointDamageBonus;
    return { base: baseDamage, bonus, total: baseDamage + bonus };
  }
  return { base: baseDamage, bonus: 0, total: baseDamage };
}

function isDoorOpenedByJanitor(rt, doorId) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return false;
  return store.openedDoors.some(d => d.doorId === doorId || d.nodeRole === doorId);
}

function canHauntLockDoor(rt, doorId) {
  const store = rt?.state?.[STORE_KEY];
  if (!store) return true;
  return !store.openedDoors.some(d => d.doorId === doorId && d.lockImmune === true);
}

function activeDecoyLureNode(rt) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return null;
  const now = rt.now();
  const active = store.monsterDecoys.find(d => now < d.expiresAt);
  return active ? active.decoyNodeRole : null;
}

function isSupportingMonsterHarmless(rt, monsterId) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return false;
  const now = rt.now();
  return store.monsterDecoys.some(d => d.supportingMonsterId === monsterId && d.harmless === true && now < d.expiresAt);
}

function carriedDecoyItemId(rt, actorId) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return null;
  const now = rt.now();
  const active = store.monsterDecoys.find(d => d.actorId === actorId && d.carriedItemId && now < d.expiresAt);
  return active ? active.carriedItemId : null;
}

function modifyBatteryDurationMs(rt, actorId, baseDurationMs) {
  if (!Number.isFinite(baseDurationMs) || baseDurationMs < 0) fail('Battery duration must be a finite non-negative number');
  requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return Math.round(baseDurationMs);
  const actor = rt.state.players?.[actorId];
  const spec = getTierSpec(actor);
  if (spec?.prof.id === 'profession-32') {
    return Math.round(baseDurationMs + (spec.effects.batteryBonusSeconds || 0) * 1000);
  }
  return Math.round(baseDurationMs);
}

function onBatterySwapped(rt, actorId, opts = {}) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  const actor = rt.state.players?.[actorId];
  if (!actor || !actor.connected || actor.health <= 0) fail('Connected living participant required');
  const baseDurationMs = opts.baseDurationMs !== undefined ? opts.baseDurationMs : 30000;
  const durationMs = modifyBatteryDurationMs(rt, actorId, baseDurationMs);
  const spec = getTierSpec(actor);
  let dimLightUntil = null;
  if (spec?.prof.id === 'profession-32' && spec.effects.swappedOutDimLightSeconds) {
    const store = ensure(rt);
    dimLightUntil = now + spec.effects.swappedOutDimLightSeconds * 1000;
    if (store.dimLights.length >= MAX_ARRAY_LEN) store.dimLights.shift();
    store.dimLights.push({
      actorId,
      nodeRole: actor.nodeRole,
      expiresAt: dimLightUntil,
      tier: 3
    });
    emitEvent(rt, 'wave5-electrician-dim-light', actorId, {
      nodeRole: actor.nodeRole,
      expiresAt: dimLightUntil
    });
  }
  return { durationMs, bonusMs: durationMs - Math.round(baseDurationMs), dimLightUntil };
}

function hasDimLight(rt, actorId, nodeRole = null) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return false;
  const now = rt.now();
  return store.dimLights.some(l => now < l.expiresAt && (
    (actorId && l.actorId === actorId) || (nodeRole && l.nodeRole === nodeRole)
  ));
}

function modifyBarricadeHealth(rt, actorId, baseHp = 50) {
  if (!Number.isFinite(baseHp) || baseHp <= 0) fail('Barricade base HP must be a positive number');
  requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return Math.round(baseHp);
  const actor = rt.state.players?.[actorId];
  const spec = getTierSpec(actor);
  if (spec?.prof.id === 'profession-33') {
    return Math.round(baseHp + (spec.effects.barricadeHealthBonus || 0));
  }
  return Math.round(baseHp);
}

function isBarricadeStanding(rt, nodeRole) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return false;
  return store.barricades.some(b => b.nodeRole === nodeRole && b.hp > 0);
}

function damageBarricade(rt, barricadeId, damage, monsterId = null) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return { broken: false, remainingHp: 0, alarmUntil: null };
  if (!Number.isFinite(damage) || damage < 0) fail('Barricade damage must be a finite non-negative number');
  const store = rt.state[STORE_KEY];
  if (!store) return { broken: false, remainingHp: 0, alarmUntil: null };
  const idx = store.barricades.findIndex(b => b.barricadeId === barricadeId);
  if (idx < 0) return { broken: false, remainingHp: 0, alarmUntil: null };
  const bar = store.barricades[idx];
  bar.hp = Math.max(0, bar.hp - Math.round(damage));
  if (bar.hp > 0) {
    return { broken: false, remainingHp: bar.hp, alarmUntil: null };
  }
  store.barricades.splice(idx, 1);
  let alarmUntil = null;
  if (bar.breakNoiseSeconds > 0) {
    alarmUntil = now + bar.breakNoiseSeconds * 1000;
    if (store.houseAlarms.length >= MAX_ARRAY_LEN) store.houseAlarms.shift();
    store.houseAlarms.push({
      actorId: bar.actorId,
      barricadeId: bar.barricadeId,
      nodeRole: bar.nodeRole,
      monsterId: monsterId || null,
      expiresAt: alarmUntil
    });
    emitEvent(rt, 'wave5-carpenter-barricade-alarm', bar.actorId, {
      barricadeId: bar.barricadeId,
      nodeRole: bar.nodeRole,
      monsterId: monsterId || null,
      expiresAt: alarmUntil
    });
  }
  return { broken: true, remainingHp: 0, alarmUntil };
}

function activeHouseAlarms(rt) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return [];
  const now = rt.now();
  return store.houseAlarms
    .filter(a => now < a.expiresAt)
    .map(a => ({ barricadeId: a.barricadeId, nodeRole: a.nodeRole, monsterId: a.monsterId, expiresAt: a.expiresAt }));
}

function isMechanicalMonster(rt, monster, context = {}) {
  if (context?.isMechanical === true) return true;
  if (context?.isMechanical === false) return false;
  if (!monster) return false;
  const fields = [monster.species, monster.kind, ...(Array.isArray(monster.tags) ? monster.tags : [])]
    .filter(x => typeof x === 'string')
    .map(x => x.toLowerCase());
  if (fields.some(f => MECHANICAL_TAGS.has(f))) return true;
  if (rt?.state?.robotHaunt && !fields.includes('organic')) return true;
  return false;
}

function onMonsterHit(rt, actorId, monsterId, context = {}) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return { triggered: false };
  const actor = rt.state.players?.[actorId];
  const spec = getTierSpec(actor);
  if (!spec || spec.prof.id !== 'profession-34') return { triggered: false };
  const monster = rt.state.monsters?.[monsterId];
  if (!monster) fail('Unknown monster');
  if (!isMechanicalMonster(rt, monster, context)) return { triggered: false, reason: 'non-mechanical' };

  const store = ensure(rt);
  const delayMs = (spec.effects.mechanicalMonsterDelaySeconds || 10) * 1000;
  const stall = {
    actorId,
    monsterId,
    moveDelayedUntil: now + delayMs,
    nextAttackDamageReduction: spec.effects.nextAttackDamageReduction || 0,
    specialPowerBlocked: spec.effects.blocksSpecialPowerNextMove === true,
    tier: spec.tier
  };
  const existingIdx = store.mechanicalStalls.findIndex(s => s.monsterId === monsterId);
  if (existingIdx >= 0) store.mechanicalStalls[existingIdx] = stall;
  else {
    if (store.mechanicalStalls.length >= MAX_ARRAY_LEN) store.mechanicalStalls.shift();
    store.mechanicalStalls.push(stall);
  }
  emitEvent(rt, 'wave5-mechanic-engine-trouble', actorId, { ...stall });
  return { triggered: true, ...stall };
}

function isMonsterMoveDelayed(rt, monsterId) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return false;
  const now = rt.now();
  return store.mechanicalStalls.some(s => s.monsterId === monsterId && now < s.moveDelayedUntil);
}

function consumeMechanicalAttackPenalty(rt, monsterId, baseDamage) {
  if (!Number.isFinite(baseDamage) || baseDamage < 0) fail('Damage must be a finite non-negative number');
  requireRuntime(rt);
  const store = rt.state[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return { amount: baseDamage, reduced: baseDamage, penalty: 0 };
  const stall = store.mechanicalStalls.find(s => s.monsterId === monsterId && s.nextAttackDamageReduction > 0);
  if (!stall) return { amount: baseDamage, reduced: baseDamage, penalty: 0 };
  const penalty = stall.nextAttackDamageReduction;
  stall.nextAttackDamageReduction = 0;
  const reduced = Math.max(0, baseDamage - penalty);
  return { amount: reduced, reduced, penalty };
}

function consumeMechanicalSpecialBlock(rt, monsterId) {
  requireRuntime(rt);
  const store = rt.state[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return false;
  const stall = store.mechanicalStalls.find(s => s.monsterId === monsterId && s.specialPowerBlocked === true);
  if (!stall) return false;
  stall.specialPowerBlocked = false;
  return true;
}

function modifyDodgeChance(rt, actorId, baseDodge, context = {}) {
  if (!Number.isFinite(baseDodge) || baseDodge < 0) fail('Base dodge chance must be a finite non-negative number');
  requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return { base: baseDodge, bonus: 0, total: Math.min(100, baseDodge), standingStill: false };
  const actor = rt.state.players?.[actorId];
  const spec = getTierSpec(actor);
  if (!spec || spec.prof.id !== 'profession-36') {
    return { base: baseDodge, bonus: 0, total: Math.min(100, baseDodge), standingStill: false };
  }
  const mode = context?.movementMode !== undefined ? context.movementMode : (actor.movementMode || 'standing');
  const standingStill = mode === 'standing';
  const bonus = standingStill ? (spec.effects.standStillDodgeBonus || 0) : 0;
  return {
    base: baseDodge,
    bonus,
    total: Math.min(100, baseDodge + bonus),
    standingStill
  };
}

function evaluateStandStillFirstHit(rt, actorId, context = {}) {
  requireRuntime(rt);
  const actor = rt.state.players?.[actorId];
  const spec = getTierSpec(actor);
  if (!spec || spec.prof.id !== 'profession-36' || spec.tier < 3) {
    return { applicable: false, status: 'not-applicable', missesOutright: false };
  }
  const mode = context?.movementMode !== undefined ? context.movementMode : (actor.movementMode || 'standing');
  if (mode !== 'standing') {
    return { applicable: false, status: 'moving', missesOutright: false };
  }
  // Source text does not define reset scope (per haunt / per round / per stand-still).
  // Report PENDING_DEPENDENCY transparently instead of inventing an ungrounded scope.
  return {
    applicable: true,
    status: 'PENDING_DEPENDENCY',
    specBlocked: true,
    missesOutright: false,
    requires: ['scope of "first hit ... while still" undefined (per haunt, per round, or per stand-still)']
  };
}

function scheduleHouseEvent(rt, evt = {}) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  if (!isPlainObject(evt)) fail('House event must be a plain object');
  assertId(evt.eventId, 'eventId');
  if (!HOUSE_EVENT_TYPES.has(evt.eventType)) fail('Invalid house event type: must be flood, fire, or freeze');
  assertRole(evt.nodeRole, 'houseEvent.nodeRole');
  const hitsAt = evt.hitsAt !== undefined ? evt.hitsAt : (evt.inMs !== undefined ? now + evt.inMs : null);
  assertSafeInt(hitsAt, now + 1, Number.MAX_SAFE_INTEGER, 'houseEvent.hitsAt');

  const store = ensure(rt);
  if (store.houseEvents.some(e => e.eventId === evt.eventId)) fail('Duplicate house event ID');
  if (store.houseEvents.length >= MAX_ARRAY_LEN) store.houseEvents.shift();
  const record = { eventId: evt.eventId, eventType: evt.eventType, nodeRole: evt.nodeRole, hitsAt };
  store.houseEvents.push(record);
  return { ...record };
}

function getWeatherWarnings(rt, viewerId) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return [];
  const viewer = rt.state.players?.[viewerId];
  const spec = getTierSpec(viewer);
  if (!spec || spec.prof.id !== 'profession-43' || !viewer.connected || viewer.health <= 0) return [];
  const now = rt.now();
  const leadMs = (spec.effects.houseEventWarningSeconds || 10) * 1000;
  const warnings = [];
  for (const evt of store.houseEvents) {
    if (now >= evt.hitsAt) continue;
    if (evt.hitsAt - now > leadMs) continue;
    if (spec.tier === 1) {
      if (evt.nodeRole !== viewer.nodeRole) continue;
      warnings.push({
        eventId: evt.eventId,
        hitsAt: evt.hitsAt,
        nodeRole: null,
        inYourRoom: true,
        eventType: null
      });
    } else if (spec.tier === 2) {
      warnings.push({
        eventId: evt.eventId,
        hitsAt: evt.hitsAt,
        nodeRole: evt.nodeRole,
        inYourRoom: evt.nodeRole === viewer.nodeRole,
        eventType: null
      });
    } else {
      warnings.push({
        eventId: evt.eventId,
        hitsAt: evt.hitsAt,
        nodeRole: evt.nodeRole,
        inYourRoom: evt.nodeRole === viewer.nodeRole,
        eventType: evt.eventType
      });
    }
  }
  return warnings;
}

function isCarryProtected(rt, playerId) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return false;
  return store.activeCarries.some(c => c.untargetable === true && (c.actorId === playerId || c.targetId === playerId));
}

function canMonsterTarget(rt, playerId) {
  return !isCarryProtected(rt, playerId);
}

function recordNoiseCue(rt, cue = {}) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  if (!isPlainObject(cue)) fail('Noise cue must be a plain object');
  const cueId = cue.cueId || `noise-${now}-${(rt.state[STORE_KEY]?.noiseCues?.length || 0) + 1}`;
  assertId(cueId, 'cueId');
  assertRole(cue.nodeRole, 'noiseCue.nodeRole');
  if (typeof cue.real !== 'boolean') fail('noiseCue.real must be a boolean');
  const lureNodeRole = cue.lureNodeRole !== undefined && cue.lureNodeRole !== null ? cue.lureNodeRole : null;
  if (lureNodeRole !== null) assertRole(lureNodeRole, 'noiseCue.lureNodeRole');
  let heardBy = null;
  if (cue.heardBy !== undefined && cue.heardBy !== null) {
    if (!Array.isArray(cue.heardBy) || cue.heardBy.length > 8) fail('Invalid noiseCue.heardBy');
    const seen = new Set();
    for (const id of cue.heardBy) {
      assertId(id, 'heardBy actorId', 40);
      if (seen.has(id)) fail('Duplicate actorId in heardBy');
      seen.add(id);
    }
    heardBy = [...cue.heardBy];
  }
  const store = ensure(rt);
  if (store.noiseCues.length >= MAX_LOG_LEN) store.noiseCues.shift();
  const record = { cueId, nodeRole: cue.nodeRole, real: cue.real, lureNodeRole, at: now, heardBy };
  store.noiseCues.push(record);
  return clone(record);
}

// ---------- Active Abilities (Transactional Rollback) ----------

function isPlayerPossessed(rt, targetId, now) {
  const target = rt.state.players?.[targetId];
  if (!target) return false;
  if (target.effects?.possessed === true || target.effects?.possession === true) return true;
  const statuses = rt.state.worldEffects?.statuses || [];
  if (statuses.some(s => s.subjectType === 'player' && s.subjectId === targetId && s.type === 'possession' && (!Number.isFinite(s.expiresAt) || now < s.expiresAt))) {
    return true;
  }
  const ext = rt.state.worldEffectsDev?.externalStatuses || [];
  if (ext.some(s => s.subjectType === 'player' && s.subjectId === targetId && s.type === 'possession' && (!Number.isFinite(s.expiresAt) || now < s.expiresAt))) {
    return true;
  }
  return false;
}

function isPlayerTraitor(rt, targetId) {
  const target = rt.state.players?.[targetId];
  if (!target) return false;
  if (target.effects?.traitor === true) return true;
  if (rt.state.extensions?.traitorId === targetId) return true;
  if (rt.state.roles?.traitorId === targetId) return true;
  return false;
}

function restoreInPlace(target, snapshot) {
  if (!target || typeof target !== 'object' || !snapshot || typeof snapshot !== 'object') return;
  for (const key of Object.keys(target)) {
    if (!Object.hasOwn(snapshot, key)) delete target[key];
  }
  for (const [key, val] of Object.entries(snapshot)) {
    target[key] = val;
  }
}

function assertCanRelocate(rt, actorId) {
  if (require('./item-effects.cjs').isItemMovementBlocked(rt, actorId)) fail('Cannot relocate while movement is blocked');
  if (require('./tactical-ward-items.cjs').isMovementBlocked(rt, actorId)) fail('Cannot relocate while movement is blocked');
  if (require('./bond-utility-items.cjs').isMovementBlocked(rt, actorId)) fail('Cannot relocate while movement is blocked');
  if (require('./science-fringe-items.cjs').isMovementBlocked(rt, actorId)) fail('Cannot relocate while holding E-Meter Cans');
  if (require('./community-everyday-items.cjs').isMovementBlocked(rt, actorId)) fail('Cannot relocate while sitting on Cloud Nine Meditation Mat');
}

function activateAbility(rt, actorId, opts = {}) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  if (opts !== undefined && !isPlainObject(opts)) fail('Ability options must be a plain object');
  const actor = rt.state.players?.[actorId];
  if (!actor || !actor.connected) fail('Connected participant required');
  if (actor.health <= 0) fail('Downed participants cannot act');
  const spec = getTierSpec(actor);
  if (!spec) fail('Participant does not hold a Wave 5C profession');

  const hadStore = Object.hasOwn(rt.state, STORE_KEY);
  const oldStore = hadStore ? clone(rt.state[STORE_KEY]) : undefined;
  const oldPlayers = clone(rt.state.players);
  const oldMonsters = rt.state.monsters !== undefined ? clone(rt.state.monsters) : undefined;
  const oldItems = rt.state.items !== undefined ? clone(rt.state.items) : undefined;
  const oldEffects = rt.state.effects !== undefined ? clone(rt.state.effects) : undefined;
  const oldEvents = Array.isArray(rt.state.events) ? rt.state.events.slice() : null;

  try {
    const store = ensure(rt);
    const roundKey = resolveRoundKey(rt);
    const id = spec.prof.id;
    const tier = spec.tier;
    const e = spec.effects;
    let result;

    const consumeHauntUse = (actionKey, maxUses) => {
      const k = `${actorId}:${actionKey}`;
      const used = store.usesByHaunt[k] || 0;
      if (used >= maxUses) fail('Profession ability uses exhausted for this haunt');
      store.usesByHaunt[k] = used + 1;
      return store.usesByHaunt[k];
    };

    const consumeRoundUse = (actionKey, maxUses) => {
      const k = `${roundKey}:${actorId}:${actionKey}`;
      const used = store.usesByRound[k] || 0;
      if (used >= maxUses) fail('Profession ability uses exhausted for this round');
      store.usesByRound[k] = used + 1;
      return store.usesByRound[k];
    };

    if (id === 'profession-15') {
      const target = rt.state.players?.[opts.targetId];
      if (!target || target.id === actorId || !target.connected) {
        fail('Target must be a different connected player');
      }
      const question = opts.question || 'possessed';
      if (question !== 'possessed' && question !== 'traitor') {
        fail('Bar Tender question must be "possessed" or "traitor"');
      }
      const uses = consumeHauntUse('playerTruthQuestion', e.abilityUses);
      const answer = question === 'possessed'
        ? isPlayerPossessed(rt, target.id, now)
        : isPlayerTraitor(rt, target.id);
      const summary = `${target.name || target.id} is ${answer ? '' : 'not '}${question}.`;
      pushPrivateIntel(store, {
        viewerId: actorId,
        kind: 'playerTruthQuestion',
        at: now,
        summary,
        data: { targetId: target.id, question, answer }
      });
      emitEvent(rt, 'wave5-bartender-truth', actorId, {
        targetId: target.id,
        question,
        answer,
        uses
      });
      result = { action: 'playerTruthQuestion', targetId: target.id, question, answer, summary, uses };
    } else if (id === 'profession-17') {
      if (tier < 3) fail('Monster health scan requires Tier 3');
      const monsterId = opts.monsterId;
      assertId(monsterId, 'monsterId');
      const monster = rt.state.monsters?.[monsterId];
      if (!monster) fail('Unknown monster');
      if (!Number.isFinite(monster.health)) fail('Monster has no numeric Health value to scan');
      const uses = consumeHauntUse('scanMonsterHealth', e.abilityUses);
      const summary = `${monsterId} Health: ${monster.health}.`;
      pushPrivateIntel(store, {
        viewerId: actorId,
        kind: 'scanMonsterHealth',
        at: now,
        summary,
        data: { monsterId, health: monster.health }
      });
      emitEvent(rt, 'wave5-cashier-scan', actorId, { monsterId, health: monster.health, uses });
      result = { action: 'scanMonsterHealth', monsterId, health: monster.health, summary, uses };
    } else if (id === 'profession-19') {
      assertCanRelocate(rt, actorId);
      const toNodeRole = opts.toNodeRole;
      assertRole(toNodeRole, 'shortcut toNodeRole');
      if (!isAdjacent(rt, actor.nodeRole, toNodeRole)) {
        fail('Shortcut destination must be an adjacent room node');
      }
      const uses = consumeHauntUse('silentAdjacentMove', e.abilityUses);
      const fromNodeRole = actor.nodeRole;
      actor.nodeRole = toNodeRole;
      emitEvent(rt, 'wave5-delivery-shortcut', actorId, {
        fromNodeRole,
        toNodeRole,
        noisePing: false,
        instant: true,
        uses
      });
      result = {
        action: 'silentAdjacentMove',
        fromNodeRole,
        toNodeRole,
        noisePing: false,
        instant: true,
        uses
      };
    } else if (id === 'profession-20') {
      if (tier < 3) fail('True haunt hint requires Tier 3');
      const uses = consumeHauntUse('trueHauntHint', e.abilityUses);
      const scenario = C.scenarios.find(s => s.id === rt.state.scenarioId);
      const monsters = Object.values(rt.state.monsters || {});
      const firstMonster = monsters[0] || null;
      const fact = typeof opts.fact === 'string' && opts.fact.trim().length > 0
        ? opts.fact.trim().slice(0, 200)
        : (firstMonster
          ? `Scenario ${rt.state.scenarioId}: ${firstMonster.species || firstMonster.kind || 'entity'} is currently at ${firstMonster.nodeRole}.`
          : `Scenario ${rt.state.scenarioId}: ${scenario?.title || 'Active haunt'}.`);
      pushPrivateIntel(store, {
        viewerId: actorId,
        kind: 'trueHauntHint',
        at: now,
        summary: fact,
        data: {
          scenarioId: rt.state.scenarioId,
          monsterSpecies: firstMonster?.species || null,
          monsterNodeRole: firstMonster?.nodeRole || null
        }
      });
      emitEvent(rt, 'wave5-hairdresser-hint', actorId, { fact, uses });
      result = { action: 'trueHauntHint', fact, uses };
    } else if (id === 'profession-28') {
      const doorId = opts.doorId;
      assertId(doorId, 'doorId');
      const nodeRole = opts.nodeRole || actor.nodeRole;
      assertRole(nodeRole, 'door nodeRole');
      if (nodeRole !== actor.nodeRole) fail('Must stand at the door node to unlock it');
      if (C.roles.includes(doorId) && doorId !== actor.nodeRole) fail('Must stand at that door node to unlock it');
      if (store.openedDoors.some(d => d.doorId === doorId)) fail('Door is already opened');
      const uses = consumeHauntUse('freeDoorOpen', e.abilityUses);
      const record = {
        actorId,
        doorId,
        nodeRole,
        openedAt: now,
        lockImmune: e.openedDoorStaysUnlocked === true,
        tier
      };
      if (store.openedDoors.length >= MAX_ARRAY_LEN) fail('Opened doors storage capacity reached');
      store.openedDoors.push(record);
      emitEvent(rt, 'wave5-janitor-door-opened', actorId, { ...record, uses });
      result = { action: 'freeDoorOpen', ...record, uses };
    } else if (id === 'profession-29') {
      const anchorKind = opts.anchorKind || 'drawer';
      if (!ANCHOR_KINDS.has(anchorKind)) fail('House Cleaner search requires a drawer or table anchor');
      const nodeRole = opts.nodeRole || actor.nodeRole;
      assertRole(nodeRole, 'search nodeRole');
      if (nodeRole !== actor.nodeRole) fail('Must stand at the anchor node to search it');
      const uses = consumeHauntUse('revealHiddenItem', e.abilityUses);
      const itemId = opts.itemId !== undefined ? opts.itemId : `wave5-hidden-${actorId}-${uses}`;
      assertId(itemId, 'itemId');
      if (store.revealedHiddenItems.some(x => x.itemId === itemId)) fail('Hidden item ID already revealed');
      const itemPool = e.extraItemPool || 'any';
      const record = {
        actorId,
        itemId,
        anchorKind,
        nodeRole,
        itemPool,
        revealedAt: now,
        tier
      };
      if (store.revealedHiddenItems.length >= MAX_ARRAY_LEN) fail('Revealed hidden items capacity reached');
      store.revealedHiddenItems.push(record);
      emitEvent(rt, 'wave5-house-cleaner-item-revealed', actorId, { ...record, uses });
      result = { action: 'revealHiddenItem', ...record, uses };
    } else if (id === 'profession-30') {
      const supportingMonsterId = opts.supportingMonsterId || opts.monsterId;
      assertId(supportingMonsterId, 'supportingMonsterId');
      const supporting = rt.state.monsters?.[supportingMonsterId];
      if (!supporting) fail('Unknown supporting monster');
      if (supporting.kind !== 'swarm-weakling' && supporting.kind !== 'supporting') {
        fail('Pet Sitter treats only work on supporting monsters');
      }
      const decoyNodeRole = opts.targetNodeRole || opts.decoyNodeRole || actor.nodeRole;
      assertRole(decoyNodeRole, 'decoyNodeRole');
      let carriedItemId = null;
      if (opts.carryItemId !== undefined && opts.carryItemId !== null) {
        if (tier < 3) fail('Decoy item carrying requires Tier 3');
        assertId(opts.carryItemId, 'carryItemId');
        const item = rt.state.items?.[opts.carryItemId];
        if (!item || item.owner !== actorId) fail('Carried item must be owned by the Pet Sitter');
        carriedItemId = opts.carryItemId;
      }
      const uses = consumeRoundUse('treatDecoy', e.abilityUses);
      const durationMs = e.decoyDurationSeconds * 1000;
      const decoy = {
        actorId,
        supportingMonsterId,
        decoyNodeRole,
        expiresAt: now + durationMs,
        harmless: e.decoyHarmless === true,
        carriedItemId,
        tier
      };
      if (store.monsterDecoys.length >= MAX_ARRAY_LEN) store.monsterDecoys.shift();
      store.monsterDecoys.push(decoy);
      supporting.nodeRole = decoyNodeRole;
      if (decoy.harmless) supporting.targetId = null;
      for (const m of Object.values(rt.state.monsters || {})) {
        if (m.id !== supportingMonsterId && m.kind !== 'swarm-weakling' && m.kind !== 'supporting') {
          m.nextNode = decoyNodeRole;
        }
      }
      emitEvent(rt, 'wave5-pet-sitter-decoy', actorId, {
        supportingMonsterId,
        decoyNodeRole,
        expiresAt: decoy.expiresAt,
        harmless: decoy.harmless,
        uses
      });
      result = { action: 'treatDecoy', ...decoy, durationMs, uses };
    } else if (id === 'profession-31') {
      assertCanRelocate(rt, actorId);
      const toNodeRole = opts.toNodeRole;
      assertRole(toNodeRole, 'vent destination nodeRole');
      const ventEdges = Array.isArray(rt.state.ventConnections) ? rt.state.ventConnections : opts.ventConnections;
      if (!isAdjacent(rt, actor.nodeRole, toNodeRole, ventEdges)) {
        fail('Vent travel destination must be a connected room node');
      }
      let companion = null;
      if (opts.teammateId !== undefined && opts.teammateId !== null) {
        if (tier < 3) fail('Bringing a teammate through vents requires Tier 3');
        companion = rt.state.players?.[opts.teammateId];
        if (!companion || companion.id === actorId || !companion.connected || companion.health <= 0) {
          fail('Companion must be a different connected living teammate');
        }
        if (companion.nodeRole !== actor.nodeRole) {
          fail('Companion must be at your node to travel through the vent');
        }
        assertCanRelocate(rt, companion.id);
      }
      const uses = consumeHauntUse('silentVentTravel', e.abilityUses);
      const fromNodeRole = actor.nodeRole;
      actor.nodeRole = toNodeRole;
      if (companion) companion.nodeRole = toNodeRole;
      emitEvent(rt, 'wave5-plumber-vent-travel', actorId, {
        fromNodeRole,
        toNodeRole,
        teammateId: companion ? companion.id : null,
        noisePing: false,
        uses
      });
      result = {
        action: 'silentVentTravel',
        fromNodeRole,
        toNodeRole,
        teammateId: companion ? companion.id : null,
        noisePing: false,
        uses
      };
    } else if (id === 'profession-33') {
      const barricadeId = opts.barricadeId || `carpenter-barricade-${actor.nodeRole}-${store.barricades.length + 1}`;
      assertId(barricadeId, 'barricadeId');
      if (store.barricades.some(b => b.barricadeId === barricadeId)) fail('Barricade ID already exists');
      const baseHp = opts.baseHp !== undefined ? opts.baseHp : (e.barricadeBaseHealth || 50);
      const maxHp = modifyBarricadeHealth(rt, actorId, baseHp);
      const record = {
        actorId,
        barricadeId,
        nodeRole: actor.nodeRole,
        maxHp,
        hp: maxHp,
        breakNoiseSeconds: e.barricadeBreakNoiseSeconds || 0,
        tier
      };
      if (store.barricades.length >= MAX_ARRAY_LEN) fail('Barricade storage capacity reached');
      store.barricades.push(record);
      emitEvent(rt, 'wave5-carpenter-barricade-built', actorId, { ...record });
      result = { action: 'buildBarricade', ...record };
    } else if (id === 'profession-41') {
      const targetNodeRole = opts.targetNodeRole;
      assertRole(targetNodeRole, 'routeMap targetNodeRole');
      const uses = consumeHauntUse('routeMap', e.abilityUses);
      const blocked = new Set();
      for (const m of Object.values(rt.state.monsters || {})) {
        if (C.roles.includes(m.nodeRole)) blocked.add(m.nodeRole);
      }
      const path = shortestPath(rt, actor.nodeRole, targetNodeRole, blocked);
      let nearestUnclaimedItem = null;
      if (e.showsNearestUnclaimedItem && path) {
        const unclaimed = Object.values(rt.state.items || {})
          .filter(it => !it.owner && !it.spent && C.roles.includes(it.nodeRole))
          .sort((a, b) => a.id.localeCompare(b.id));
        let bestDist = Infinity;
        for (const it of unclaimed) {
          for (let i = 0; i < path.length; i++) {
            const pToItem = shortestPath(rt, path[i], it.nodeRole, blocked);
            if (!pToItem) continue;
            const dist = pToItem.length - 1;
            if (dist < bestDist) {
              bestDist = dist;
              nearestUnclaimedItem = { itemId: it.id, typeId: it.typeId, nodeRole: it.nodeRole, hopsFromPath: dist };
            }
          }
        }
      }
      const summary = path
        ? `Monster-free route to ${targetNodeRole}: ${path.join(' -> ')}.`
        : `No monster-free route currently exists to ${targetNodeRole}.`;
      pushPrivateIntel(store, {
        viewerId: actorId,
        kind: 'routeMap',
        at: now,
        summary,
        data: {
          targetNodeRole,
          found: Boolean(path),
          path: path || null,
          nearestUnclaimedItem
        }
      });
      emitEvent(rt, 'wave5-bus-driver-route', actorId, {
        targetNodeRole,
        found: Boolean(path),
        path: path || null,
        nearestUnclaimedItem,
        uses
      });
      result = {
        action: 'routeMap',
        targetNodeRole,
        found: Boolean(path),
        path: path || null,
        nearestUnclaimedItem,
        summary,
        uses
      };
    } else if (id === 'profession-44') {
      const subAction = opts.action || (opts.toNodeRole ? 'carry' : 'pickup');
      if (subAction === 'setDown') {
        const idx = store.activeCarries.findIndex(c => c.actorId === actorId);
        if (idx < 0) fail('Firefighter is not currently carrying a teammate');
        const carry = store.activeCarries[idx];
        store.activeCarries.splice(idx, 1);
        emitEvent(rt, 'wave5-firefighter-set-down', actorId, { targetId: carry.targetId, nodeRole: actor.nodeRole });
        result = { action: 'setDown', targetId: carry.targetId, nodeRole: actor.nodeRole };
      } else if (subAction === 'step') {
        assertCanRelocate(rt, actorId);
        const carry = store.activeCarries.find(c => c.actorId === actorId);
        if (!carry) fail('Firefighter is not currently carrying a teammate');
        if (carry.remainingNodes <= 0) fail('No remaining carry nodes left');
        const toNodeRole = opts.toNodeRole;
        assertRole(toNodeRole, 'carry step toNodeRole');
        if (!isAdjacent(rt, actor.nodeRole, toNodeRole)) fail('Carry step must move to an adjacent node');
        const target = rt.state.players?.[carry.targetId];
        if (!target || !target.connected || target.health > 0) fail('Carried teammate is no longer downed');
        const fromNodeRole = actor.nodeRole;
        actor.nodeRole = toNodeRole;
        target.nodeRole = toNodeRole;
        carry.remainingNodes -= 1;
        emitEvent(rt, 'wave5-firefighter-carry-step', actorId, {
          targetId: target.id,
          fromNodeRole,
          toNodeRole,
          remainingNodes: carry.remainingNodes
        });
        result = {
          action: 'carryStep',
          targetId: target.id,
          fromNodeRole,
          toNodeRole,
          remainingNodes: carry.remainingNodes,
          untargetable: carry.untargetable
        };
      } else if (subAction === 'pickup') {
        if (store.activeCarries.some(c => c.actorId === actorId)) fail('Already carrying a downed teammate');
        const target = rt.state.players?.[opts.targetId];
        if (!target || target.id === actorId || !target.connected || target.health > 0) {
          fail('Target must be a different connected downed teammate');
        }
        if (target.nodeRole !== actor.nodeRole) fail('Downed teammate must be at your node to pick up');
        const uses = consumeHauntUse('carryDownedTeammate', e.abilityUses);
        const carry = {
          actorId,
          targetId: target.id,
          remainingNodes: e.carryNodes,
          startedAt: now,
          untargetable: e.monsterCannotTargetCarrier === true,
          tier
        };
        store.activeCarries.push(carry);
        emitEvent(rt, 'wave5-firefighter-pickup', actorId, { ...carry, uses });
        result = { action: 'pickup', ...carry, uses };
      } else {
        // Single-command carry: pick up downed teammate and move up to e.carryNodes away
        assertCanRelocate(rt, actorId);
        if (store.activeCarries.some(c => c.actorId === actorId)) fail('Already carrying a downed teammate');
        const target = rt.state.players?.[opts.targetId];
        if (!target || target.id === actorId || !target.connected || target.health > 0) {
          fail('Target must be a different connected downed teammate');
        }
        if (target.nodeRole !== actor.nodeRole) fail('Downed teammate must be at your node to carry');
        const toNodeRole = opts.toNodeRole;
        assertRole(toNodeRole, 'carry toNodeRole');
        if (toNodeRole === actor.nodeRole) fail('Carry destination must be a different room node');
        const path = shortestPath(rt, actor.nodeRole, toNodeRole);
        if (!path || path.length - 1 > e.carryNodes) {
          fail(`Carry destination exceeds ${e.carryNodes} node limit`);
        }
        const uses = consumeHauntUse('carryDownedTeammate', e.abilityUses);
        const fromNodeRole = actor.nodeRole;
        actor.nodeRole = toNodeRole;
        target.nodeRole = toNodeRole;
        emitEvent(rt, 'wave5-firefighter-carry', actorId, {
          targetId: target.id,
          fromNodeRole,
          toNodeRole,
          nodesMoved: path.length - 1,
          untargetableWhileCarrying: e.monsterCannotTargetCarrier === true,
          uses
        });
        result = {
          action: 'carryDownedTeammate',
          targetId: target.id,
          fromNodeRole,
          toNodeRole,
          nodesMoved: path.length - 1,
          targetHealth: target.health,
          untargetableWhileCarrying: e.monsterCannotTargetCarrier === true,
          uses
        };
      }
    } else if (id === 'profession-45') {
      let lastCue = null;
      for (let i = store.noiseCues.length - 1; i >= 0; i--) {
        const c = store.noiseCues[i];
        if (c.heardBy === null || c.heardBy.includes(actorId)) {
          lastCue = c;
          break;
        }
      }
      if (!lastCue) fail('No recent noise cue to verify');
      const uses = consumeRoundUse('noiseTruthCheck', e.abilityUses);
      const lureNodeRole = (!lastCue.real && e.revealsLureNode) ? lastCue.lureNodeRole : null;
      const summary = lastCue.real
        ? `Last noise at ${lastCue.nodeRole} was REAL.`
        : (lureNodeRole
          ? `Last noise at ${lastCue.nodeRole} was FAKE (luring toward ${lureNodeRole}).`
          : `Last noise at ${lastCue.nodeRole} was FAKE.`);
      pushPrivateIntel(store, {
        viewerId: actorId,
        kind: 'noiseTruthCheck',
        at: now,
        summary,
        data: {
          cueId: lastCue.cueId,
          nodeRole: lastCue.nodeRole,
          real: lastCue.real,
          lureNodeRole
        }
      });
      emitEvent(rt, 'wave5-police-noise-check', actorId, {
        cueId: lastCue.cueId,
        real: lastCue.real,
        lureNodeRole,
        uses
      });
      result = {
        action: 'noiseTruthCheck',
        cueId: lastCue.cueId,
        nodeRole: lastCue.nodeRole,
        real: lastCue.real,
        lureNodeRole,
        summary,
        uses
      };
    } else if (id === 'profession-48') {
      const target = rt.state.players?.[opts.targetId];
      if (!target || target.id === actorId || !target.connected || target.health > 0) {
        fail('Target must be a different connected downed teammate');
      }
      if (target.nodeRole !== actor.nodeRole) fail('Target must be at your node to revive');
      const outcome = modifyReviveOutcome(rt, actorId, e.reviveHealth || 50);
      target.health = Math.min(100, outcome.health);
      target.sanity = Math.min(100, Math.max(0, target.sanity) + outcome.sanity);
      let groggyUntil = null;
      store.reviveGrogginess = store.reviveGrogginess.filter(g => g.targetId !== target.id);
      if (outcome.groggyMs > 0) {
        groggyUntil = now + outcome.groggyMs;
        store.reviveGrogginess.push({
          actorId,
          targetId: target.id,
          expiresAt: groggyUntil,
          tier
        });
      }
      emitEvent(rt, 'wave5-paramedic-revive', actorId, {
        targetId: target.id,
        health: target.health,
        sanity: target.sanity,
        sanityBonus: outcome.sanity,
        groggyUntil
      });
      result = {
        action: 'revive',
        targetId: target.id,
        health: target.health,
        sanity: target.sanity,
        sanityBonus: outcome.sanity,
        groggyMs: outcome.groggyMs,
        groggyUntil
      };
    } else {
      fail('This profession has no active ability');
    }

    if (typeof opts.onCommitted === 'function') opts.onCommitted(result);
    return result;
  } catch (err) {
    if (hadStore) rt.state[STORE_KEY] = oldStore;
    else delete rt.state[STORE_KEY];
    restoreInPlace(rt.state.players, oldPlayers);
    if (oldMonsters !== undefined && rt.state.monsters) restoreInPlace(rt.state.monsters, oldMonsters);
    if (oldItems !== undefined && rt.state.items) restoreInPlace(rt.state.items, oldItems);
    if (oldEffects !== undefined && rt.state.effects) restoreInPlace(rt.state.effects, oldEffects);
    if (oldEvents && Array.isArray(rt.state.events)) {
      rt.state.events.splice(0, rt.state.events.length, ...oldEvents);
    }
    throw err;
  }
}

const executeAbility = activateAbility;

function abilitySpec(player) {
  const spec = getTierSpec(player);
  if (!spec) return null;
  const { prof, tier, effects: e } = spec;
  const base = prof.ability;
  if (!base) return null;
  if (typeof base.minTier === 'number' && tier < base.minTier) return null;
  const uses = e.abilityUses ?? 1;
  return {
    id: base.id || base.action,
    action: base.action || base.id,
    targets: [...base.targets],
    uses,
    cadence: base.cadence || 'haunt',
    repeatable: base.cadence === 'repeatable',
    effect: prof.tiers[tier - 1]?.sourceText || prof.effect
  };
}

function abilityFromCommand(rt, actorId, target, onCommitted) {
  const actor = rt?.state?.players?.[actorId];
  const spec = getTierSpec(actor);
  if (!spec) fail('Participant does not hold a Wave 5C profession');
  const id = spec.prof.id;
  const opts = { onCommitted };

  if (id === 'profession-15') {
    if (typeof target !== 'string' || !target.startsWith('player:')) fail('Bar Tender ability requires player:<id>[:possessed|traitor]');
    const parts = target.split(':');
    opts.targetId = parts[1];
    opts.question = parts[2] || 'possessed';
  } else if (id === 'profession-17') {
    if (typeof target !== 'string' || !target.startsWith('monster:')) fail('Cashier scan requires monster:<id>');
    opts.monsterId = target.slice(8);
  } else if (id === 'profession-19') {
    if (typeof target !== 'string') fail('Delivery Driver shortcut requires anchor:<nodeRole>');
    opts.toNodeRole = target.startsWith('anchor:') ? target.slice(7) : target;
  } else if (id === 'profession-20') {
    // no extra target required
  } else if (id === 'profession-28') {
    if (typeof target === 'string' && target.startsWith('door:')) {
      const requested = target.slice(5);
      if (C.roles.includes(requested) && requested !== actor.nodeRole) {
        fail('Must stand at that door node to unlock it');
      }
      opts.doorId = requested;
    } else {
      opts.doorId = actor.nodeRole;
    }
    opts.nodeRole = actor.nodeRole;
  } else if (id === 'profession-29') {
    if (typeof target === 'string' && (target === 'drawer' || target === 'table')) {
      opts.anchorKind = target;
    } else if (typeof target === 'string' && target.startsWith('anchor:')) {
      const k = target.slice(7);
      opts.anchorKind = ANCHOR_KINDS.has(k) ? k : 'drawer';
    } else {
      opts.anchorKind = 'drawer';
    }
  } else if (id === 'profession-30') {
    if (typeof target !== 'string' || !target.startsWith('monster:')) fail('Pet Sitter treat requires monster:<id>[:<nodeRole>[:<itemId>]]');
    const parts = target.split(':');
    opts.supportingMonsterId = parts[1];
    opts.targetNodeRole = parts[2] || actor.nodeRole;
    if (parts[3]) opts.carryItemId = parts[3];
  } else if (id === 'profession-31') {
    if (typeof target !== 'string') fail('Plumber vent travel requires vent:<nodeRole>[:<teammateId>]');
    if (target.startsWith('vent:')) {
      const parts = target.split(':');
      opts.toNodeRole = parts[1];
      if (parts[2]) opts.teammateId = parts[2];
    } else if (target.startsWith('anchor:')) {
      opts.toNodeRole = target.slice(7);
    } else {
      opts.toNodeRole = target;
    }
  } else if (id === 'profession-33') {
    if (typeof target === 'string' && target.startsWith('barricade:')) {
      opts.barricadeId = target.slice(10);
    }
  } else if (id === 'profession-41') {
    if (typeof target !== 'string') fail('Bus Driver route map requires anchor:<nodeRole>');
    opts.targetNodeRole = target.startsWith('anchor:') ? target.slice(7) : target;
  } else if (id === 'profession-44') {
    if (typeof target !== 'string') fail('Firefighter carry requires player:<id>[:<toNodeRole>] or step:<toNodeRole> or setDown');
    if (target === 'setDown') {
      opts.action = 'setDown';
    } else if (target.startsWith('step:')) {
      opts.action = 'step';
      opts.toNodeRole = target.slice(5);
    } else if (target.startsWith('player:')) {
      const parts = target.split(':');
      opts.targetId = parts[1];
      if (parts[2]) opts.toNodeRole = parts[2];
    } else {
      fail('Firefighter carry requires player:<id>[:<toNodeRole>]');
    }
  } else if (id === 'profession-45') {
    // inspects last noise cue
  } else if (id === 'profession-48') {
    if (typeof target !== 'string' || !target.startsWith('player:')) fail('Paramedic revive requires player:<id>');
    opts.targetId = target.slice(7);
  } else {
    fail('This profession has no active ability');
  }

  return activateAbility(rt, actorId, opts);
}

// ---------- Checkpoint Validation / Pack / Unpack ----------

function validateState(data, ctx = null) {
  assertSafeTree(data);
  assertExactKeys(data, STORE_KEYS, 'professionWave5 store');
  if (data.version !== 1) fail('Unsupported professionWave5 store version');
  const knownPlayers = ctx?.state?.players && typeof ctx.state.players === 'object' ? ctx.state.players : null;
  const knownMonsters = ctx?.state?.monsters && typeof ctx.state.monsters === 'object' ? ctx.state.monsters : null;
  const assertKnownActor = (actorId, label) => {
    assertId(actorId, label, 40);
    if (knownPlayers && !Object.hasOwn(knownPlayers, actorId)) fail(`Unknown ${label}: ${actorId}`);
  };
  const assertKnownMonster = (monsterId, label) => {
    assertId(monsterId, label);
    if (knownMonsters && !Object.hasOwn(knownMonsters, monsterId)) fail(`Unknown ${label}: ${monsterId}`);
  };

  for (const mapKey of ['usesByHaunt', 'usesByRound']) {
    const map = data[mapKey];
    if (!isPlainObject(map)) fail(`Invalid ${mapKey}`);
    const entries = Object.entries(map);
    if (entries.length > MAX_LOG_LEN) fail(`${mapKey} exceeds entry limit`);
    for (const [k, v] of entries) {
      assertId(k, `${mapKey} key`, 160);
      if (mapKey === 'usesByHaunt' && knownPlayers) {
        const sep = k.indexOf(':');
        if (sep > 0 && !Object.hasOwn(knownPlayers, k.slice(0, sep))) fail(`Unknown usesByHaunt actor: ${k.slice(0, sep)}`);
      }
      assertSafeInt(v, 0, MAX_USE_COUNT, `${mapKey}[${k}]`);
    }
  }

  if (!isPlainObject(data.searchedRooms)) fail('Invalid searchedRooms');
  const searchedEntries = Object.entries(data.searchedRooms);
  if (searchedEntries.length > 32) fail('searchedRooms exceeds participant limit');
  for (const [actorId, list] of searchedEntries) {
    assertKnownActor(actorId, 'searchedRooms actorId');
    if (!Array.isArray(list) || list.length > C.roles.length) fail(`Invalid searchedRooms[${actorId}]`);
    const seen = new Set();
    for (const role of list) {
      assertRole(role, `searchedRooms[${actorId}] role`);
      if (seen.has(role)) fail(`Duplicate role in searchedRooms[${actorId}]`);
      seen.add(role);
    }
  }

  if (!isPlainObject(data.foundItemAnchors)) fail('Invalid foundItemAnchors');
  const anchorEntries = Object.entries(data.foundItemAnchors);
  if (anchorEntries.length > 32) fail('foundItemAnchors exceeds participant limit');
  for (const [actorId, list] of anchorEntries) {
    assertKnownActor(actorId, 'foundItemAnchors actorId');
    if (!Array.isArray(list) || list.length > MAX_ARRAY_LEN) fail(`Invalid foundItemAnchors[${actorId}]`);
    for (const x of list) {
      assertExactKeys(x, ['anchorId', 'nodeRole', 'itemId', 'foundAt'], 'foundItemAnchor');
      assertId(x.anchorId, 'foundItemAnchor.anchorId');
      assertRole(x.nodeRole, 'foundItemAnchor.nodeRole');
      assertId(x.itemId, 'foundItemAnchor.itemId');
      assertSafeInt(x.foundAt, 0, Number.MAX_SAFE_INTEGER, 'foundItemAnchor.foundAt');
    }
  }

  const checkArray = (arr, label, maxLen, itemFn) => {
    if (!Array.isArray(arr) || arr.length > maxLen) fail(`Invalid ${label} list`);
    for (const entry of arr) itemFn(entry);
  };

  checkArray(data.monsterPings, 'monsterPings', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['viewerId', 'monsterId', 'nodeRole', 'expiresAt', 'speed', 'exitDirection', 'source'], 'monsterPing');
    assertKnownActor(x.viewerId, 'monsterPing.viewerId');
    assertKnownMonster(x.monsterId, 'monsterPing.monsterId');
    assertRole(x.nodeRole, 'monsterPing.nodeRole');
    assertSafeInt(x.expiresAt, 0, Number.MAX_SAFE_INTEGER, 'monsterPing.expiresAt');
    if (x.speed !== null && !PING_SPEEDS.has(x.speed)) fail('Invalid monsterPing.speed');
    if (x.exitDirection !== null) assertId(x.exitDirection, 'monsterPing.exitDirection');
    if (!PING_SOURCES.has(x.source)) fail('Invalid monsterPing.source');
  });

  checkArray(data.openedDoors, 'openedDoors', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['actorId', 'doorId', 'nodeRole', 'openedAt', 'lockImmune', 'tier'], 'openedDoor');
    assertKnownActor(x.actorId, 'openedDoor.actorId');
    assertId(x.doorId, 'openedDoor.doorId');
    assertRole(x.nodeRole, 'openedDoor.nodeRole');
    assertSafeInt(x.openedAt, 0, Number.MAX_SAFE_INTEGER, 'openedDoor.openedAt');
    if (typeof x.lockImmune !== 'boolean') fail('Invalid openedDoor.lockImmune');
    assertTier(x.tier, 'openedDoor.tier');
    if (x.lockImmune && x.tier !== 3) fail('Invalid openedDoor.lockImmune for tier < 3');
  });

  checkArray(data.revealedHiddenItems, 'revealedHiddenItems', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['actorId', 'itemId', 'anchorKind', 'nodeRole', 'itemPool', 'revealedAt', 'tier'], 'revealedHiddenItem');
    assertKnownActor(x.actorId, 'revealedHiddenItem.actorId');
    assertId(x.itemId, 'revealedHiddenItem.itemId');
    if (!ANCHOR_KINDS.has(x.anchorKind)) fail('Invalid revealedHiddenItem.anchorKind');
    assertRole(x.nodeRole, 'revealedHiddenItem.nodeRole');
    if (!ITEM_POOLS.has(x.itemPool)) fail('Invalid revealedHiddenItem.itemPool');
    assertSafeInt(x.revealedAt, 0, Number.MAX_SAFE_INTEGER, 'revealedHiddenItem.revealedAt');
    assertTier(x.tier, 'revealedHiddenItem.tier');
  });

  checkArray(data.monsterDecoys, 'monsterDecoys', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['actorId', 'supportingMonsterId', 'decoyNodeRole', 'expiresAt', 'harmless', 'carriedItemId', 'tier'], 'monsterDecoy');
    assertKnownActor(x.actorId, 'monsterDecoy.actorId');
    assertKnownMonster(x.supportingMonsterId, 'monsterDecoy.supportingMonsterId');
    assertRole(x.decoyNodeRole, 'monsterDecoy.decoyNodeRole');
    assertSafeInt(x.expiresAt, 0, Number.MAX_SAFE_INTEGER, 'monsterDecoy.expiresAt');
    if (typeof x.harmless !== 'boolean') fail('Invalid monsterDecoy.harmless');
    if (x.carriedItemId !== null) assertId(x.carriedItemId, 'monsterDecoy.carriedItemId');
    assertTier(x.tier, 'monsterDecoy.tier');
    if (x.carriedItemId !== null && x.tier !== 3) fail('Invalid monsterDecoy.carriedItemId for tier < 3');
  });

  checkArray(data.dimLights, 'dimLights', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['actorId', 'nodeRole', 'expiresAt', 'tier'], 'dimLight');
    assertKnownActor(x.actorId, 'dimLight.actorId');
    assertRole(x.nodeRole, 'dimLight.nodeRole');
    assertSafeInt(x.expiresAt, 0, Number.MAX_SAFE_INTEGER, 'dimLight.expiresAt');
    if (x.tier !== 3) fail('Invalid dimLight.tier: must be 3');
  });

  checkArray(data.barricades, 'barricades', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['actorId', 'barricadeId', 'nodeRole', 'maxHp', 'hp', 'breakNoiseSeconds', 'tier'], 'barricade');
    assertKnownActor(x.actorId, 'barricade.actorId');
    assertId(x.barricadeId, 'barricade.barricadeId');
    assertRole(x.nodeRole, 'barricade.nodeRole');
    assertSafeInt(x.maxHp, 1, 200, 'barricade.maxHp');
    assertSafeInt(x.hp, 0, x.maxHp, 'barricade.hp');
    assertSafeInt(x.breakNoiseSeconds, 0, 60, 'barricade.breakNoiseSeconds');
    assertTier(x.tier, 'barricade.tier');
  });

  checkArray(data.houseAlarms, 'houseAlarms', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['actorId', 'barricadeId', 'nodeRole', 'monsterId', 'expiresAt'], 'houseAlarm');
    assertId(x.actorId, 'houseAlarm.actorId', 40);
    assertId(x.barricadeId, 'houseAlarm.barricadeId');
    assertRole(x.nodeRole, 'houseAlarm.nodeRole');
    if (x.monsterId !== null) assertId(x.monsterId, 'houseAlarm.monsterId');
    assertSafeInt(x.expiresAt, 0, Number.MAX_SAFE_INTEGER, 'houseAlarm.expiresAt');
  });

  checkArray(data.mechanicalStalls, 'mechanicalStalls', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['actorId', 'monsterId', 'moveDelayedUntil', 'nextAttackDamageReduction', 'specialPowerBlocked', 'tier'], 'mechanicalStall');
    assertId(x.actorId, 'mechanicalStall.actorId', 40);
    assertId(x.monsterId, 'mechanicalStall.monsterId');
    assertSafeInt(x.moveDelayedUntil, 0, Number.MAX_SAFE_INTEGER, 'mechanicalStall.moveDelayedUntil');
    assertSafeInt(x.nextAttackDamageReduction, 0, 100, 'mechanicalStall.nextAttackDamageReduction');
    if (typeof x.specialPowerBlocked !== 'boolean') fail('Invalid mechanicalStall.specialPowerBlocked');
    assertTier(x.tier, 'mechanicalStall.tier');
  });

  checkArray(data.houseEvents, 'houseEvents', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['eventId', 'eventType', 'nodeRole', 'hitsAt'], 'houseEvent');
    assertId(x.eventId, 'houseEvent.eventId');
    if (!HOUSE_EVENT_TYPES.has(x.eventType)) fail('Invalid houseEvent.eventType');
    assertRole(x.nodeRole, 'houseEvent.nodeRole');
    assertSafeInt(x.hitsAt, 0, Number.MAX_SAFE_INTEGER, 'houseEvent.hitsAt');
  });

  checkArray(data.activeCarries, 'activeCarries', 32, x => {
    assertExactKeys(x, ['actorId', 'targetId', 'remainingNodes', 'startedAt', 'untargetable', 'tier'], 'activeCarry');
    assertId(x.actorId, 'activeCarry.actorId', 40);
    assertId(x.targetId, 'activeCarry.targetId', 40);
    assertSafeInt(x.remainingNodes, 0, 2, 'activeCarry.remainingNodes');
    assertSafeInt(x.startedAt, 0, Number.MAX_SAFE_INTEGER, 'activeCarry.startedAt');
    if (typeof x.untargetable !== 'boolean') fail('Invalid activeCarry.untargetable');
    assertTier(x.tier, 'activeCarry.tier');
    if (x.untargetable && x.tier !== 3) fail('Invalid activeCarry.untargetable for tier < 3');
  });

  checkArray(data.noiseCues, 'noiseCues', MAX_LOG_LEN, x => {
    assertExactKeys(x, ['cueId', 'nodeRole', 'real', 'lureNodeRole', 'at', 'heardBy'], 'noiseCue');
    assertId(x.cueId, 'noiseCue.cueId');
    assertRole(x.nodeRole, 'noiseCue.nodeRole');
    if (typeof x.real !== 'boolean') fail('Invalid noiseCue.real');
    if (x.lureNodeRole !== null) assertRole(x.lureNodeRole, 'noiseCue.lureNodeRole');
    assertSafeInt(x.at, 0, Number.MAX_SAFE_INTEGER, 'noiseCue.at');
    if (x.heardBy !== null) {
      if (!Array.isArray(x.heardBy) || x.heardBy.length > 8) fail('Invalid noiseCue.heardBy');
      const seen = new Set();
      for (const id of x.heardBy) {
        assertId(id, 'noiseCue.heardBy id', 40);
        if (seen.has(id)) fail('Duplicate actorId in noiseCue.heardBy');
        seen.add(id);
      }
    }
  });

  checkArray(data.reviveGrogginess, 'reviveGrogginess', 32, x => {
    assertExactKeys(x, ['actorId', 'targetId', 'expiresAt', 'tier'], 'reviveGrogginess');
    assertId(x.actorId, 'reviveGrogginess.actorId', 40);
    assertId(x.targetId, 'reviveGrogginess.targetId', 40);
    assertSafeInt(x.expiresAt, 0, Number.MAX_SAFE_INTEGER, 'reviveGrogginess.expiresAt');
    assertTier(x.tier, 'reviveGrogginess.tier');
  });

  checkArray(data.privateIntel, 'privateIntel', MAX_LOG_LEN, x => {
    assertExactKeys(x, ['viewerId', 'kind', 'at', 'summary', 'data'], 'privateIntel');
    assertId(x.viewerId, 'privateIntel.viewerId', 40);
    if (!PRIVATE_INTEL_KINDS.has(x.kind)) fail('Invalid privateIntel.kind');
    assertSafeInt(x.at, 0, Number.MAX_SAFE_INTEGER, 'privateIntel.at');
    assertId(x.summary, 'privateIntel.summary', 240);
    if (!isPlainObject(x.data)) fail('Invalid privateIntel.data');
  });

  return true;
}

function pack(rt) {
  requireRuntime(rt);
  const raw = Object.hasOwn(rt.state, STORE_KEY) ? rt.state[STORE_KEY] : initialState();
  validateState(raw);
  return clone(raw);
}

function unpack(rt, data, opts = {}) {
  const now = requireRuntime(rt);
  if (opts !== undefined && !isPlainObject(opts)) fail('Unpack options must be a plain object');
  validateState(data);
  const restored = clone(data);
  rt.state[STORE_KEY] = restored;
  const suppressConsequences = opts.suppressConsequences === true;
  if (suppressConsequences) {
    pruneExpired(rt, restored, now, true);
  } else {
    emitEvent(rt, 'wave5-state-unpacked', null, { version: restored.version });
    if (rt.state.lifecycle === 'RUNNING') {
      pruneExpired(rt, restored, now, false);
    }
  }
  return rt.state[STORE_KEY];
}

// ---------- Per-Viewer Snapshot Redaction & Event Redaction ----------

function snapshot(rt, viewerId) {
  const empty = {
    openedDoors: [],
    activeBarricades: [],
    activeHouseAlarms: [],
    activeDecoys: [],
    dimLitRooms: [],
    delayedMonsterIds: [],
    searchedRooms: [],
    foundItemAnchors: [],
    monsterPings: [],
    weatherWarnings: [],
    fastestObjectiveRoute: null,
    privateIntel: [],
    revealedHiddenItems: [],
    carryProtected: false,
    reviveGroggy: false,
    carriedDecoyItemId: null
  };
  if (!rt?.state || rt.state.lifecycle !== 'RUNNING') return empty;
  const now = rt.now();
  const store = rt.state[STORE_KEY];
  const fastestObjectiveRoute = viewerId ? getFastestObjectiveRoute(rt, viewerId) : null;
  if (!store) {
    return { ...empty, fastestObjectiveRoute };
  }

  return {
    openedDoors: store.openedDoors.map(d => ({
      doorId: d.doorId,
      nodeRole: d.nodeRole,
      lockImmune: d.lockImmune
    })),
    activeBarricades: store.barricades.filter(b => b.hp > 0).map(b => ({
      barricadeId: b.barricadeId,
      nodeRole: b.nodeRole,
      hp: b.hp,
      maxHp: b.maxHp
    })),
    activeHouseAlarms: store.houseAlarms.filter(a => now < a.expiresAt).map(a => ({
      barricadeId: a.barricadeId,
      nodeRole: a.nodeRole,
      expiresAt: a.expiresAt
    })),
    activeDecoys: store.monsterDecoys.filter(d => now < d.expiresAt).map(d => ({
      supportingMonsterId: d.supportingMonsterId,
      decoyNodeRole: d.decoyNodeRole,
      expiresAt: d.expiresAt,
      harmless: d.harmless
    })),
    dimLitRooms: [...new Set(store.dimLights.filter(l => now < l.expiresAt).map(l => l.nodeRole))],
    delayedMonsterIds: [...new Set(store.mechanicalStalls.filter(s => now < s.moveDelayedUntil).map(s => s.monsterId))],
    searchedRooms: viewerId ? [...(store.searchedRooms[viewerId] || [])] : [],
    foundItemAnchors: viewerId ? (store.foundItemAnchors[viewerId] || []).map(a => ({ ...a })) : [],
    monsterPings: viewerId
      ? store.monsterPings
        .filter(p => p.viewerId === viewerId && now < p.expiresAt)
        .map(p => ({
          monsterId: p.monsterId,
          nodeRole: p.nodeRole,
          expiresAt: p.expiresAt,
          speed: p.speed,
          exitDirection: p.exitDirection,
          source: p.source
        }))
      : [],
    weatherWarnings: viewerId ? getWeatherWarnings(rt, viewerId) : [],
    fastestObjectiveRoute,
    privateIntel: viewerId
      ? store.privateIntel
        .filter(x => x.viewerId === viewerId)
        .map(x => clone({ kind: x.kind, at: x.at, summary: x.summary, data: x.data }))
      : [],
    revealedHiddenItems: viewerId
      ? store.revealedHiddenItems
        .filter(x => x.actorId === viewerId)
        .map(x => ({ itemId: x.itemId, anchorKind: x.anchorKind, nodeRole: x.nodeRole, itemPool: x.itemPool, revealedAt: x.revealedAt }))
      : [],
    carryProtected: viewerId ? isCarryProtected(rt, viewerId) : false,
    reviveGroggy: viewerId ? isReviveGroggy(rt, viewerId) : false,
    carriedDecoyItemId: viewerId ? carriedDecoyItemId(rt, viewerId) : null
  };
}

function isPrivateEvent(event) {
  return Boolean(event && PRIVATE_EVENT_SET.has(event.type));
}

function redactEvent(event, viewerId) {
  if (!event) return null;
  if (PRIVATE_EVENT_SET.has(event.type)) {
    return event.actor === viewerId ? event : null;
  }
  return event;
}

module.exports = {
  STORE_KEY,
  DATA,
  PROFESSIONS,
  PROFESSION_IDS,
  PRIVATE_EVENT_TYPES,
  initialState,
  catalogEntries,
  ensure,
  reset,
  tick,
  abilitySpec,
  abilityFromCommand,
  activateAbility,
  executeAbility,
  pack,
  unpack,
  validateState,
  snapshot,
  isPrivateEvent,
  redactEvent,
  // Passive & query hooks
  modifyDrinkHealAmount,
  modifyHealAmount,
  modifyReviveOutcome,
  isReviveGroggy,
  onRoomSearched,
  onItemDiscovered,
  recordMonsterPing,
  modifyMonsterPingDurationMs,
  modifyItemSaleCoins,
  getFastestObjectiveRoute,
  modifyAttackHitChance,
  modifyWeakPointDamage,
  isDoorOpenedByJanitor,
  canHauntLockDoor,
  activeDecoyLureNode,
  isSupportingMonsterHarmless,
  carriedDecoyItemId,
  modifyBatteryDurationMs,
  onBatterySwapped,
  hasDimLight,
  modifyBarricadeHealth,
  isBarricadeStanding,
  damageBarricade,
  activeHouseAlarms,
  onMonsterHit,
  isMonsterMoveDelayed,
  consumeMechanicalAttackPenalty,
  consumeMechanicalSpecialBlock,
  modifyDodgeChance,
  evaluateStandStillFirstHit,
  scheduleHouseEvent,
  getWeatherWarnings,
  isCarryProtected,
  canMonsterTarget,
  recordNoiseCue
};
