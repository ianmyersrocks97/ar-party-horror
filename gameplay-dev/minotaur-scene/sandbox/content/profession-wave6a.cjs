'use strict';

const C = new Proxy({}, { get(_, k) { return require('./catalog.cjs')[k]; } });

const STORE_KEY = 'professionWave6a';
const SOURCE_DOCUMENT = 'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md';
const MAX_ARRAY_LEN = 64;
const MAX_LOG_LEN = 128;
const MAX_USE_KEYS = 256;
const MAX_DEPTH = 20;
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

const STORE_KEYS = Object.freeze([
  'version',
  'usesByHaunt',
  'usesByRound',
  'calmWindows',
  'tameFollowers',
  'testSubjects',
  'doorObjections',
  'loans',
  'hauntStartReveals',
  'patrolReturns',
  'monsterDecoys',
  'capturedNodeMarks',
  'directorItemRanking',
  'privateIntel'
]);
const MAP_KEYS = ['usesByHaunt', 'usesByRound'];
const LIST_KEYS = STORE_KEYS.filter(k => k !== 'version' && !MAP_KEYS.includes(k));

// Director answers are private to the asking player; everything else is a public party event.
const PRIVATE_EVENT_TYPES = Object.freeze([
  'wave6a-scientist-test',
  'wave6a-data-analyst-intel',
  'wave6a-lawyer-cross-examine',
  'wave6a-consultant-advice',
  'wave6a-influencer-follower-warning',
  'wave6a-influencer-teammate-warning',
  'wave6a-youtuber-node-marked',
  'wave6a-journalist-answer'
]);
const PRIVATE_EVENT_SET = new Set(PRIVATE_EVENT_TYPES);

const PRIVATE_INTEL_KINDS = new Set([
  'controlGroupTest',
  'lastKnownNode',
  'hiddenItemAnchor',
  'monsterNextNode',
  'directorYesNo',
  'itemAdvice',
  'followerWarning',
  'teammateTargetWarning',
  'deadlineAnswer'
]);

// Use counters are keyed `${actorId}:${action}` (haunt) and `${actorId}:${action}:${roundKey}` (round).
const HAUNT_ACTIONS = new Set([
  'tameFollower', 'grappleBreak', 'controlGroupTest', 'weaknessReveal', 'hiddenItemAnchor', 'nextNode',
  'objection', 'barricadeObjection', 'directorQuestion', 'silentDoor', 'startCoins', 'openHouse',
  'closeTheDeal', 'outsidePerspective', 'consultantAnchorReveal', 'followerWarning', 'followerPostDecoy', 'goingLive'
]);
const ROUND_ACTIONS = new Set(['animalCalm', 'lastKnownNode', 'shopDiscount', 'borrow', 'deadlineQuestion']);
const MAX_HAUNT_USES = 3;
const MAX_ROUND_USES = 1;

const TEST_KINDS = new Set(['clue', 'item', 'noise']);
const HIDDEN_ANCHOR_KINDS = new Set(['door', 'mirror', 'vent', 'corner']);
const DECOY_SOURCES = new Set(['profession-73', 'profession-74']);
const DOOR_OPERATIONS = new Set(['open', 'close']);
const ONE_WORD = /^[A-Za-z][A-Za-z-]{0,39}$/;

// DEV Director question bank: every answer is computed from live state, never supplied by the asker.
const YES_NO_QUESTIONS = Object.freeze(['monsterInMyRoom', 'monsterAdjacent', 'monsterTargetingMe', 'hiddenItemInMyRoom']);
const ONE_WORD_QUESTIONS = Object.freeze(['monsterNode', 'monsterName', 'hiddenItemNode', 'hiddenItemName']);
const SENTENCE_QUESTIONS = Object.freeze(['monster', 'hiddenItem']);
const QUESTIONS_BY_FORM = Object.freeze({
  'yes/no': YES_NO_QUESTIONS,
  'one-word': ONE_WORD_QUESTIONS,
  'sentence-clue': SENTENCE_QUESTIONS
});

const DATA = {
  schema: 'profession-wave6a/1',
  wave: '6B',
  sourceDocument: SOURCE_DOCUMENT,
  professions: [
    {
      id: 'profession-50',
      sourceId: 50,
      name: 'Veterinarian',
      effectName: 'Animal Calm',
      status: 'DEV wave6a slice; source-grounded T1-T3',
      effect: 'Supporting monsters ignore you for 10s/20s/30s per round; T3 tames one supporting monster per haunt as a follower.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 50. Veterinarian — "Animal Calm"',
        headingLine: 782,
        sha256: 'e65511678555b18a6368c0843c2179e044cbaf3a137d7abcc6c833d622627df3'
      },
      hooks: [
        'onSupportingMonsterApproach',
        'isIgnoredBySupportingMonster',
        'canSupportingMonsterTarget',
        'isMonsterTame',
        'tameFollowerLeader',
        'activateAbility'
      ],
      ability: {
        action: 'tameFollower',
        cadence: 'haunt',
        targets: ['monster'],
        minTier: 3
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Animal Calm',
          sourceLine: 788,
          sourceText: 'Supporting monsters ignore you for 10s per round — they walk past you to another player.',
          status: 'PENDING_DEPENDENCY',
          requires: ['monster targeting/ignore hook for supporting monsters', 'tame follower monster behavior'],
          effects: {
            supportingMonstersIgnoreSecondsPerRound: 10
          }
        },
        {
          tier: 2,
          effectName: 'Animal Calm',
          sourceLine: 789,
          sourceText: 'Supporting monsters ignore you for 20s per round.',
          status: 'PENDING_DEPENDENCY',
          requires: ['monster targeting/ignore hook for supporting monsters', 'tame follower monster behavior'],
          effects: {
            supportingMonstersIgnoreSecondsPerRound: 20
          }
        },
        {
          tier: 3,
          effectName: 'Animal Calm',
          sourceLine: 790,
          sourceText: 'Supporting monsters ignore you for 30s per round, and one per haunt will follow you instead of hunting (a tame follower).',
          status: 'PENDING_DEPENDENCY',
          requires: ['monster targeting/ignore hook for supporting monsters', 'tame follower monster behavior'],
          effects: {
            supportingMonstersIgnoreSecondsPerRound: 30,
            tameFollowersPerHaunt: 1,
            abilityUses: 1,
            ability: 'tameFollower'
          }
        }
      ]
    },
    {
      id: 'profession-53',
      sourceId: 53,
      name: 'Physical Therapist',
      effectName: 'Loosened Up',
      status: 'DEV wave6a slice; source-grounded T1-T3',
      effect: 'Dodge chance +10/+20/+20; T3 automatically breaks one monster grapple or grab per haunt with no Might check and no Health cost.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 53. Physical Therapist — Stretches people; knows muscles; patient coach',
        headingLine: 809,
        sha256: 'b2569c47c87ae270e8d34d6b5089f457f344b89c4a43747aee591f694b3d8f52'
      },
      hooks: ['modifyDodgeChance', 'onMonsterGrapple'],
      ability: null,
      tiers: [
        {
          tier: 1,
          effectName: 'Loosened Up',
          sourceLine: 813,
          sourceText: 'Your dodge chance is +10 (you move like someone who stretches).',
          status: 'PENDING_DEPENDENCY',
          requires: ['player dodge-chance hook', 'monster grapple/grab break hook'],
          effects: {
            dodgeChanceBonus: 10
          }
        },
        {
          tier: 2,
          effectName: 'Loosened Up',
          sourceLine: 813,
          sourceText: 'Your dodge chance is +20.',
          status: 'PENDING_DEPENDENCY',
          requires: ['player dodge-chance hook', 'monster grapple/grab break hook'],
          effects: {
            dodgeChanceBonus: 20
          }
        },
        {
          tier: 3,
          effectName: 'Loosened Up',
          sourceLine: 813,
          sourceText: 'Your dodge chance is +20, and once per haunt you break a monster\'s grapple or grab automatically, no Might check, no Health cost.',
          status: 'PENDING_DEPENDENCY',
          requires: ['player dodge-chance hook', 'monster grapple/grab break hook'],
          effects: {
            dodgeChanceBonus: 20,
            grappleBreaksPerHaunt: 1
          }
        }
      ]
    },
    {
      id: 'profession-54',
      sourceId: 54,
      name: 'Scientist',
      effectName: 'Control Group',
      status: 'DEV wave6a slice; source-grounded T1-T3',
      effect: 'Test one clue, item, or noise as real or fake 1/2/3 times per haunt; T3 one test per haunt also reveals the monster weakness in one word.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 54. Scientist — Tests hypotheses; loves data; lab notebook',
        headingLine: 815,
        sha256: 'a0d371c048028d6cca36b9002d0c8dc55ab913fd4050d27da0954e53585d8a8d'
      },
      hooks: ['activateAbility', 'recordTestSubject'],
      ability: {
        action: 'controlGroupTest',
        cadence: 'haunt',
        targets: ['clue', 'item', 'noise'],
        minTier: 1,
        subActions: [
          {
            action: 'weaknessReveal',
            cadence: 'haunt',
            uses: 1,
            minTier: 3
          }
        ]
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Control Group',
          sourceLine: 819,
          sourceText: 'Once per haunt, test one clue, item, or noise: the Director tells you true or false (real or fake).',
          status: 'PENDING_DEPENDENCY',
          requires: ['Director true/false clue-test hook', 'monster weakness reveal hook'],
          effects: {
            clueTestsPerHaunt: 1,
            abilityUses: 1,
            ability: 'controlGroupTest'
          }
        },
        {
          tier: 2,
          effectName: 'Control Group',
          sourceLine: 819,
          sourceText: 'Twice per haunt, test one clue, item, or noise: true or false.',
          status: 'PENDING_DEPENDENCY',
          requires: ['Director true/false clue-test hook', 'monster weakness reveal hook'],
          effects: {
            clueTestsPerHaunt: 2,
            abilityUses: 2,
            ability: 'controlGroupTest'
          }
        },
        {
          tier: 3,
          effectName: 'Control Group',
          sourceLine: 819,
          sourceText: 'Three times per haunt, and one test per haunt also reveals the monster\'s weakness in one word.',
          status: 'PENDING_DEPENDENCY',
          requires: ['Director true/false clue-test hook', 'monster weakness reveal hook'],
          effects: {
            clueTestsPerHaunt: 3,
            weaknessRevealTestsPerHaunt: 1,
            abilityUses: 3,
            ability: 'controlGroupTest'
          }
        }
      ]
    },
    {
      id: 'profession-55',
      sourceId: 55,
      name: 'Engineer',
      effectName: 'Built to Spec',
      status: 'DEV wave6a slice; source-grounded T1-T3',
      effect: 'Barricades you build have +10/+20/+30 HP (60/70/80 instead of 50); T3 barricade hold takes 1s instead of 2s.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 55. Engineer — Builds to spec; math brain; fixes with calculations',
        headingLine: 821,
        sha256: '63a5cfc9629e913f55bb5bbde2ca8645227c1d0b25327830f81752c5ffe5d727'
      },
      hooks: ['modifyBarricadeHealth', 'modifyBarricadeHoldMs'],
      ability: null,
      tiers: [
        {
          tier: 1,
          effectName: 'Built to Spec',
          sourceLine: 825,
          sourceText: 'Barricades you build (hold on a door, 2s) have +10 HP (60 instead of 50).',
          status: 'PENDING_DEPENDENCY',
          requires: ['barricade build HP/hold-time hook'],
          effects: {
            barricadeHpBonus: 10,
            barricadeHp: 60
          }
        },
        {
          tier: 2,
          effectName: 'Built to Spec',
          sourceLine: 825,
          sourceText: 'Your barricades have +20 HP (70 instead of 50).',
          status: 'PENDING_DEPENDENCY',
          requires: ['barricade build HP/hold-time hook'],
          effects: {
            barricadeHpBonus: 20,
            barricadeHp: 70
          }
        },
        {
          tier: 3,
          effectName: 'Built to Spec',
          sourceLine: 825,
          sourceText: 'Your barricades have +30 HP (80 instead of 50), and your barricade hold takes 1s instead of 2s.',
          status: 'PENDING_DEPENDENCY',
          requires: ['barricade build HP/hold-time hook'],
          effects: {
            barricadeHpBonus: 30,
            barricadeHp: 80,
            barricadeHoldSeconds: 1
          }
        }
      ]
    },
    {
      id: 'profession-57',
      sourceId: 57,
      name: 'Data Analyst',
      effectName: 'Spot the Pattern',
      status: 'DEV wave6a slice; source-grounded T1-T3',
      effect: 'Once per round see the monster\'s last-known node; T2 once per haunt a hidden item\'s anchor; T3 once per haunt the monster\'s next node.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 57. Data Analyst — Spreadsheets; finds patterns; loves charts',
        headingLine: 833,
        sha256: '138adfa486bd21b671999e69739138e21bf93c3ca1713675fc5407cdc01bed4a'
      },
      hooks: ['activateAbility'],
      ability: {
        action: 'lastKnownNode',
        cadence: 'round',
        targets: ['monster'],
        minTier: 1,
        subActions: [
          {
            action: 'hiddenItemAnchor',
            cadence: 'haunt',
            uses: 1,
            minTier: 2
          },
          {
            action: 'nextNode',
            cadence: 'haunt',
            uses: 1,
            minTier: 3
          }
        ]
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Spot the Pattern',
          sourceLine: 837,
          sourceText: 'Once per round, the Director shows you the monster\'s last-known node on the TV map (the same ping the monster got from noise, shown to you).',
          status: 'PENDING_DEPENDENCY',
          requires: [
            'monster last-known-node query on TV map',
            'hidden item anchor reveal hook',
            'monster next-node prediction hook'
          ],
          effects: {
            lastKnownNodeRevealsPerRound: 1,
            abilityUses: 1,
            ability: 'lastKnownNode'
          }
        },
        {
          tier: 2,
          effectName: 'Spot the Pattern',
          sourceLine: 837,
          sourceText: 'Once per round, the Director shows you the monster\'s last-known node, and once per haunt it also shows you one hidden item\'s anchor.',
          status: 'PENDING_DEPENDENCY',
          requires: [
            'monster last-known-node query on TV map',
            'hidden item anchor reveal hook',
            'monster next-node prediction hook'
          ],
          effects: {
            lastKnownNodeRevealsPerRound: 1,
            hiddenAnchorRevealsPerHaunt: 1,
            abilityUses: 1,
            ability: 'lastKnownNode'
          }
        },
        {
          tier: 3,
          effectName: 'Spot the Pattern',
          sourceLine: 837,
          sourceText: 'Once per round the last-known node, once per haunt a hidden item\'s anchor, and once per haunt the monster\'s next node (where it is going, not where it was).',
          status: 'PENDING_DEPENDENCY',
          requires: [
            'monster last-known-node query on TV map',
            'hidden item anchor reveal hook',
            'monster next-node prediction hook'
          ],
          effects: {
            lastKnownNodeRevealsPerRound: 1,
            hiddenAnchorRevealsPerHaunt: 1,
            nextNodeRevealsPerHaunt: 1,
            abilityUses: 1,
            ability: 'lastKnownNode'
          }
        }
      ]
    },
    {
      id: 'profession-59',
      sourceId: 59,
      name: 'Lawyer',
      effectName: 'Objection',
      status: 'DEV wave6a slice; source-grounded T1-T3',
      effect: 'Object to a locked or closed door 1/2/3 times per haunt (reopens, no re-lock for 10s/20s/30s); T2 one objection opens a barricaded door; T3 one true yes/no Director answer per haunt.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 59. Lawyer — Argues everything; knows loopholes; objections on point',
        headingLine: 845,
        sha256: 'b8cf52309932e33275e7edc5466cf4642f3d6964825850da0aa403891b655dd7'
      },
      hooks: [
        'activateAbility',
        'isDoorReopenedByObjection',
        'canMonsterRelockDoor',
        'isBarricadeOpenedByObjection'
      ],
      ability: {
        action: 'objection',
        cadence: 'haunt',
        targets: ['door'],
        minTier: 1,
        subActions: [
          {
            action: 'barricadeObjection',
            cadence: 'haunt',
            uses: 1,
            minTier: 2
          },
          {
            action: 'question',
            cadence: 'haunt',
            uses: 1,
            minTier: 3
          }
        ]
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Objection',
          sourceLine: 849,
          sourceText: 'Once per haunt, object to a locked or closed door: it reopens and the monster cannot re-lock it for 10s.',
          status: 'PENDING_DEPENDENCY',
          requires: ['door reopen/re-lock lock hook', 'barricaded door open hook', 'Director yes/no question hook'],
          effects: {
            doorObjectionsPerHaunt: 1,
            noRelockSeconds: 10,
            abilityUses: 1,
            ability: 'objection'
          }
        },
        {
          tier: 2,
          effectName: 'Loophole',
          sourceLine: 849,
          sourceText: 'Twice per haunt, object to a locked or closed door (reopens, cannot re-lock for 20s), and one objection per haunt also opens a barricaded door.',
          status: 'PENDING_DEPENDENCY',
          requires: ['door reopen/re-lock lock hook', 'barricaded door open hook', 'Director yes/no question hook'],
          effects: {
            doorObjectionsPerHaunt: 2,
            noRelockSeconds: 20,
            barricadeOpenObjectionsPerHaunt: 1,
            abilityUses: 2,
            ability: 'objection'
          }
        },
        {
          tier: 3,
          effectName: 'Cross-Examine',
          sourceLine: 849,
          sourceText: 'Three objections per haunt (reopens, cannot re-lock for 30s, one opens a barricaded door), and once per haunt you may ask the Director one yes/no question about the haunt and get a true answer.',
          status: 'PENDING_DEPENDENCY',
          requires: ['door reopen/re-lock lock hook', 'barricaded door open hook', 'Director yes/no question hook'],
          effects: {
            doorObjectionsPerHaunt: 3,
            noRelockSeconds: 30,
            barricadeOpenObjectionsPerHaunt: 1,
            directorQuestionsPerHaunt: 1,
            abilityUses: 3,
            ability: 'objection'
          }
        }
      ]
    },
    {
      id: 'profession-61',
      sourceId: 61,
      name: 'CEO',
      effectName: 'Eats From All Other Professions',
      status: 'DEV wave6a slice; source-grounded T1-T3',
      effect: 'USER-LOCKED mechanic: steals a single money denomination per minute from others and makes 20% interest on own money; denomination, per-player rule and tier scaling are OPEN in source, so no coins move yet.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 61. CEO — Delegates everything; talks vision; corner office',
        headingLine: 859,
        sha256: 'a75cbff839c6bb2b48da21f9600c21b3783832b56f18a4869c38836ec39ea590'
      },
      hooks: ['evaluateCeoIncome'],
      ability: null,
      tiers: [
        {
          tier: 1,
          effectName: 'Eats From All Other Professions',
          sourceLine: 863,
          sourceText: 'USER-LOCKED 2026-11-11 (user\'s words, verbatim: "CEO steals a single money denomination per minute automatically from others and makes 20% interest on their own money"). This supersedes the Executive Cut proposal (gap-lane-17 §1) and the sim/ceo-steal behaviour (takes ALL money other living players hold). OPEN DETAILS (proposed, not locked): denomination = 10 coins; steal one denomination per minute from EACH other living player; 20% interest per minute on the CEO\'s own held money.',
          status: 'PENDING_DEPENDENCY',
          specBlocked: true,
          registryStatus: 'SPEC_BLOCKED',
          requires: [
            'tier scaling of denomination and interest is OPEN in source (user to specify)',
            'denomination 10 coins and per-player steal/interest are proposed, not locked'
          ],
          effects: {
            stealsDenominationPerMinute: true,
            ownMoneyInterestPercentPerMinute: 20
          }
        },
        {
          tier: 2,
          effectName: 'Eats From All Other Professions',
          sourceLine: 863,
          sourceText: 'same mechanic as T1; tier scaling OPEN (the user\'s line does not say whether T1/T2/T3 scale the denomination and interest — user to specify; do not invent it).',
          status: 'PENDING_DEPENDENCY',
          specBlocked: true,
          registryStatus: 'SPEC_BLOCKED',
          requires: [
            'tier scaling of denomination and interest is OPEN in source (user to specify)',
            'denomination 10 coins and per-player steal/interest are proposed, not locked'
          ],
          effects: {
            stealsDenominationPerMinute: true,
            ownMoneyInterestPercentPerMinute: 20
          }
        },
        {
          tier: 3,
          effectName: 'Eats From All Other Professions',
          sourceLine: 863,
          sourceText: 'same mechanic as T1; tier scaling OPEN (see T2).',
          status: 'PENDING_DEPENDENCY',
          specBlocked: true,
          registryStatus: 'SPEC_BLOCKED',
          requires: [
            'tier scaling of denomination and interest is OPEN in source (user to specify)',
            'denomination 10 coins and per-player steal/interest are proposed, not locked'
          ],
          effects: {
            stealsDenominationPerMinute: true,
            ownMoneyInterestPercentPerMinute: 20
          }
        }
      ]
    },
    {
      id: 'profession-63',
      sourceId: 63,
      name: 'Manager',
      effectName: 'Quiet Coordination',
      status: 'DEV wave6a slice; source-grounded T1-T3',
      effect: 'While grouped with a teammate everyone\'s noise radius is 10%/20%/30% smaller; T3 once per haunt open or close one door silently.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 63. Manager — Schedules meetings; motivates team; spreadsheet boss',
        headingLine: 873,
        sha256: '896d92ca49723e01914f0aaac0668072c34e369de05c5e49e9374a07bfae1bae'
      },
      hooks: ['modifyNoiseRadius', 'activateAbility'],
      ability: {
        action: 'silentDoor',
        cadence: 'haunt',
        targets: ['door'],
        minTier: 3
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Quiet Coordination',
          sourceLine: 877,
          sourceText: 'While you are in a room with at least one teammate, everyone\'s noise radius is 10% smaller (you move as a coordinated team).',
          status: 'PENDING_DEPENDENCY',
          requires: ['noise-radius modifier hook for grouped players', 'silent door open/close hook'],
          effects: {
            groupedNoiseRadiusMultiplier: 0.9
          }
        },
        {
          tier: 2,
          effectName: 'Quiet Coordination',
          sourceLine: 877,
          sourceText: 'Noise radius 20% smaller while you are grouped with a teammate.',
          status: 'PENDING_DEPENDENCY',
          requires: ['noise-radius modifier hook for grouped players', 'silent door open/close hook'],
          effects: {
            groupedNoiseRadiusMultiplier: 0.8
          }
        },
        {
          tier: 3,
          effectName: 'Quiet Coordination',
          sourceLine: 877,
          sourceText: 'Noise radius 30% smaller while grouped, and once per haunt you may open or close one door silently (no door noise ping).',
          status: 'PENDING_DEPENDENCY',
          requires: ['noise-radius modifier hook for grouped players', 'silent door open/close hook'],
          effects: {
            groupedNoiseRadiusMultiplier: 0.7,
            silentDoorsPerHaunt: 1,
            abilityUses: 1,
            ability: 'silentDoor'
          }
        }
      ]
    },
    {
      id: 'profession-64',
      sourceId: 64,
      name: 'Accountant',
      effectName: 'Balanced Books',
      status: 'DEV wave6a slice; source-grounded T1-T3',
      effect: 'Shop prices are 10/20/20 coins cheaper for one item per round; T3 start each party night with +10 coins.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 64. Accountant — Balances books; tax season stress; calculator brain',
        headingLine: 879,
        sha256: 'b20275fa0a347e252a121b3cd50a832c3e13727a7ccad403558f41af1a93afa4'
      },
      hooks: ['modifyShopPrice', 'onShopPurchase', 'onPartyNightStart'],
      ability: null,
      tiers: [
        {
          tier: 1,
          effectName: 'Balanced Books',
          sourceLine: 883,
          sourceText: 'Shop prices are 10 coins cheaper for you, one item per round.',
          status: 'PENDING_DEPENDENCY',
          requires: ['merchant per-player price discount hook', 'party-night start coins hook'],
          effects: {
            shopDiscountCoins: 10,
            shopDiscountItemsPerRound: 1
          }
        },
        {
          tier: 2,
          effectName: 'Balanced Books',
          sourceLine: 883,
          sourceText: 'Shop prices are 20 coins cheaper for you, one item per round.',
          status: 'PENDING_DEPENDENCY',
          requires: ['merchant per-player price discount hook', 'party-night start coins hook'],
          effects: {
            shopDiscountCoins: 20,
            shopDiscountItemsPerRound: 1
          }
        },
        {
          tier: 3,
          effectName: 'Balanced Books',
          sourceLine: 883,
          sourceText: 'Shop prices are 20 coins cheaper for you, one item per round, and you start each party night with +10 coins.',
          status: 'PENDING_DEPENDENCY',
          requires: ['merchant per-player price discount hook', 'party-night start coins hook'],
          effects: {
            shopDiscountCoins: 20,
            shopDiscountItemsPerRound: 1,
            startCoinsBonus: 10
          }
        }
      ]
    },
    {
      id: 'profession-65',
      sourceId: 65,
      name: 'Banker',
      effectName: 'Line of Credit',
      status: 'DEV wave6a slice; source-grounded T1-T3',
      effect: 'Once per round borrow 10/20/30 coins from the TV merchant; repay by end of round or take 10 Sanity damage; T3 on-time repayment pays +10 coins.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 65. Banker — Suits; loans; risk assessment',
        headingLine: 885,
        sha256: '915365f9e4a59c554cf75a3b2315ff78e41a299397ec25a6f7891bd1a13b2003'
      },
      hooks: ['activateAbility', 'outstandingLoan', 'onRoundEnd', 'tick'],
      ability: {
        action: 'borrow',
        cadence: 'round',
        targets: ['self'],
        minTier: 1,
        subActions: [
          {
            action: 'repay',
            cadence: 'round',
            uses: 1,
            minTier: 1
          }
        ]
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Line of Credit',
          sourceLine: 889,
          sourceText: 'Once per round, borrow 10 coins from the TV merchant. Repay by the end of the round or take 10 Sanity damage.',
          status: 'PENDING_DEPENDENCY',
          requires: ['merchant loan/repay hook', 'unpaid-loan Sanity penalty hook'],
          effects: {
            loanCoinsPerRound: 10,
            unpaidLoanSanityDamage: 10,
            abilityUses: 1,
            ability: 'borrow'
          }
        },
        {
          tier: 2,
          effectName: 'Line of Credit',
          sourceLine: 889,
          sourceText: 'Borrow 20 coins per round, same repayment rule.',
          status: 'PENDING_DEPENDENCY',
          requires: ['merchant loan/repay hook', 'unpaid-loan Sanity penalty hook'],
          effects: {
            loanCoinsPerRound: 20,
            unpaidLoanSanityDamage: 10,
            abilityUses: 1,
            ability: 'borrow'
          }
        },
        {
          tier: 3,
          effectName: 'Line of Credit',
          sourceLine: 889,
          sourceText: 'Borrow 30 coins per round, same repayment rule, and if you repay on time you gain +10 coins (interest paid to you).',
          status: 'PENDING_DEPENDENCY',
          requires: ['merchant loan/repay hook', 'unpaid-loan Sanity penalty hook'],
          effects: {
            loanCoinsPerRound: 30,
            unpaidLoanSanityDamage: 10,
            onTimeRepayBonusCoins: 10,
            abilityUses: 1,
            ability: 'borrow'
          }
        }
      ]
    },
    {
      id: 'profession-66',
      sourceId: 66,
      name: 'Real Estate Agent',
      effectName: 'Open House',
      status: 'DEV wave6a slice; source-grounded T1-T3',
      effect: 'At Haunt start the Director reveals 1/2/3 hidden anchors on the TV map; T3 also one hidden item\'s location.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 66. Real Estate Agent — Knows every house; staged rooms; open house smile',
        headingLine: 891,
        sha256: '27f21253d30ff9e4db3e04f26f444ae175d63148218525f513a01d757c188c6d'
      },
      hooks: ['onHauntStart'],
      ability: null,
      tiers: [
        {
          tier: 1,
          effectName: 'Open House',
          sourceLine: 895,
          sourceText: 'At Haunt start, the Director reveals one hidden anchor (a door, mirror, vent, or corner the house has but the party has not scanned yet) on the TV map.',
          status: 'PENDING_DEPENDENCY',
          requires: ['hidden anchor reveal hook on TV map', 'hidden item location reveal hook'],
          effects: {
            hauntStartAnchorReveals: 1
          }
        },
        {
          tier: 2,
          effectName: 'Open House',
          sourceLine: 895,
          sourceText: 'At Haunt start, two hidden anchors are revealed on the TV map.',
          status: 'PENDING_DEPENDENCY',
          requires: ['hidden anchor reveal hook on TV map', 'hidden item location reveal hook'],
          effects: {
            hauntStartAnchorReveals: 2
          }
        },
        {
          tier: 3,
          effectName: 'Open House',
          sourceLine: 895,
          sourceText: 'At Haunt start, three hidden anchors are revealed, and one hidden item\'s location is also revealed.',
          status: 'PENDING_DEPENDENCY',
          requires: ['hidden anchor reveal hook on TV map', 'hidden item location reveal hook'],
          effects: {
            hauntStartAnchorReveals: 3,
            hauntStartItemReveals: 1
          }
        }
      ]
    },
    {
      id: 'profession-68',
      sourceId: 68,
      name: 'Salesperson',
      effectName: 'Close the Deal',
      status: 'DEV wave6a slice; source-grounded T1-T3',
      effect: 'Talk a roamer in your room back to Patrol for 10s/20s/30s, 1/2/3 times per haunt; T3 it also drops its current target.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 68. Salesperson — Talks fast; closes deals; always smiling',
        headingLine: 903,
        sha256: '19ac66e42952b6129fade9c644f87ea0fd78cae5f44654daeed5c401f15ca8f1'
      },
      hooks: ['activateAbility', 'isMonsterOnPatrol'],
      ability: {
        action: 'closeTheDeal',
        cadence: 'haunt',
        targets: ['monster'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Close the Deal',
          sourceLine: 907,
          sourceText: 'Once per haunt, talk a roamer in your room down: it returns to Patrol for 10s (it stops chasing and goes back to its loop).',
          status: 'PENDING_DEPENDENCY',
          requires: ['monster Patrol-return hook', 'monster target-drop hook'],
          effects: {
            patrolReturnsPerHaunt: 1,
            patrolSeconds: 10,
            abilityUses: 1,
            ability: 'closeTheDeal'
          }
        },
        {
          tier: 2,
          effectName: 'Close the Deal',
          sourceLine: 907,
          sourceText: 'Twice per haunt, talk a roamer back to Patrol for 20s.',
          status: 'PENDING_DEPENDENCY',
          requires: ['monster Patrol-return hook', 'monster target-drop hook'],
          effects: {
            patrolReturnsPerHaunt: 2,
            patrolSeconds: 20,
            abilityUses: 2,
            ability: 'closeTheDeal'
          }
        },
        {
          tier: 3,
          effectName: 'Close the Deal',
          sourceLine: 907,
          sourceText: 'Three times per haunt, talk a roamer back to Patrol for 30s, and it also drops its current target (it forgets who it was chasing).',
          status: 'PENDING_DEPENDENCY',
          requires: ['monster Patrol-return hook', 'monster target-drop hook'],
          effects: {
            patrolReturnsPerHaunt: 3,
            patrolSeconds: 30,
            dropsTarget: true,
            abilityUses: 3,
            ability: 'closeTheDeal'
          }
        }
      ]
    },
    {
      id: 'profession-72',
      sourceId: 72,
      name: 'Consultant',
      effectName: 'Outside Perspective',
      status: 'DEV wave6a slice; source-grounded T1-T3',
      effect: 'Ask the Director which of your two equipped items is more useful 1/2/3 times per haunt; T2 also the best room to search next; T3 also one hidden item\'s anchor.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 72. Consultant — Slides; frameworks; bills by hour',
        headingLine: 927,
        sha256: 'bc734b6a7edd58c4573f4298f1848f20b956dea58b109edb3aca9eec350b732b'
      },
      hooks: ['activateAbility', 'setDirectorItemRanking'],
      ability: {
        action: 'outsidePerspective',
        cadence: 'haunt',
        targets: ['item'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Outside Perspective',
          sourceLine: 931,
          sourceText: 'Once per haunt, ask the Director which of your two equipped items is more useful for this haunt (it answers truthfully).',
          status: 'PENDING_DEPENDENCY',
          requires: ['Director equipped-item advice hook', 'best-room-to-search hook', 'hidden item anchor reveal hook'],
          effects: {
            itemAdviceUsesPerHaunt: 1,
            abilityUses: 1,
            ability: 'outsidePerspective'
          }
        },
        {
          tier: 2,
          effectName: 'Outside Perspective',
          sourceLine: 931,
          sourceText: 'Twice per haunt, and the Director also tells you the best room to search next.',
          status: 'PENDING_DEPENDENCY',
          requires: ['Director equipped-item advice hook', 'best-room-to-search hook', 'hidden item anchor reveal hook'],
          effects: {
            itemAdviceUsesPerHaunt: 2,
            revealsBestRoomToSearch: true,
            abilityUses: 2,
            ability: 'outsidePerspective'
          }
        },
        {
          tier: 3,
          effectName: 'Outside Perspective',
          sourceLine: 931,
          sourceText: 'Three times per haunt, and the Director also reveals one hidden item\'s anchor.',
          status: 'PENDING_DEPENDENCY',
          requires: ['Director equipped-item advice hook', 'best-room-to-search hook', 'hidden item anchor reveal hook'],
          effects: {
            itemAdviceUsesPerHaunt: 3,
            revealsBestRoomToSearch: true,
            hiddenAnchorReveals: 1,
            abilityUses: 3,
            ability: 'outsidePerspective'
          }
        }
      ]
    },
    {
      id: 'profession-73',
      sourceId: 73,
      name: 'Influencer Under 10k Followers',
      effectName: 'Loyal Followers',
      status: 'DEV wave6a slice; source-grounded T1-T3',
      effect: 'Followers warn you of the monster\'s node 10s before it enters your room 1/2/3 times per haunt; T2 also warn when a teammate is about to be targeted; T3 once per haunt a post distracts the monster to a decoy node for 10s.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 73. Influencer Under 10k Followers — Posts daily; small loyal audience; brand deals tiny',
        headingLine: 933,
        sha256: 'fd70971d40162bd699bb98e469d4be2c313481008e425eeaa83800805d83cd47'
      },
      hooks: ['onMonsterApproaching', 'onTeammateAboutToBeTargeted', 'activateAbility', 'activeDecoyLureNode'],
      ability: {
        action: 'followerPostDecoy',
        cadence: 'haunt',
        targets: ['anchor'],
        minTier: 3
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Loyal Followers',
          sourceLine: 937,
          sourceText: 'Once per haunt, your followers warn you: the Director tells you the monster\'s node 10s before it enters your room.',
          status: 'PENDING_DEPENDENCY',
          requires: ['monster-node early-warning hook', 'teammate-targeted warning hook', 'decoy node distraction hook'],
          effects: {
            earlyWarningsPerHaunt: 1,
            warningLeadSeconds: 10
          }
        },
        {
          tier: 2,
          effectName: 'Loyal Followers',
          sourceLine: 937,
          sourceText: 'Twice per haunt, and your followers also warn you when a teammate is about to be targeted.',
          status: 'PENDING_DEPENDENCY',
          requires: ['monster-node early-warning hook', 'teammate-targeted warning hook', 'decoy node distraction hook'],
          effects: {
            earlyWarningsPerHaunt: 2,
            warningLeadSeconds: 10,
            warnsTeammateTargeted: true
          }
        },
        {
          tier: 3,
          effectName: 'Loyal Followers',
          sourceLine: 937,
          sourceText: 'Three times per haunt, and once per haunt your post also distracts the monster to a decoy node for 10s.',
          status: 'PENDING_DEPENDENCY',
          requires: ['monster-node early-warning hook', 'teammate-targeted warning hook', 'decoy node distraction hook'],
          effects: {
            earlyWarningsPerHaunt: 3,
            warningLeadSeconds: 10,
            warnsTeammateTargeted: true,
            decoyDistractionsPerHaunt: 1,
            decoySeconds: 10,
            abilityUses: 1,
            ability: 'followerPostDecoy'
          }
        }
      ]
    },
    {
      id: 'profession-74',
      sourceId: 74,
      name: 'Influencer Over 100k Followers',
      effectName: 'Going Live',
      status: 'DEV wave6a slice; source-grounded T1-T3',
      effect: 'Go live 1/2/3 times per haunt: the monster is drawn to a decoy node away from the party for 10s/20s/30s; T3 it also loses the party\'s trail (returns to Patrol).',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 74. Influencer Over 100k Followers — Big audience; sponsorships; always filming',
        headingLine: 939,
        sha256: '58499aa0fa107b49e3f5bd368f2780a327c1b78aa9ddabf122d1f7e847bc92d0'
      },
      hooks: ['activateAbility', 'activeDecoyLureNode', 'isMonsterOnPatrol'],
      ability: {
        action: 'goingLive',
        cadence: 'haunt',
        targets: ['anchor'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Going Live',
          sourceLine: 943,
          sourceText: 'Once per haunt, go live: your audience noise draws the monster to a decoy node 10s away from the party.',
          status: 'PENDING_DEPENDENCY',
          requires: ['monster decoy-node lure hook', 'monster Patrol-return hook'],
          effects: {
            decoyLuresPerHaunt: 1,
            decoySeconds: 10,
            abilityUses: 1,
            ability: 'goingLive'
          }
        },
        {
          tier: 2,
          effectName: 'Going Live',
          sourceLine: 943,
          sourceText: 'Twice per haunt, the monster is drawn to a decoy node for 20s.',
          status: 'PENDING_DEPENDENCY',
          requires: ['monster decoy-node lure hook', 'monster Patrol-return hook'],
          effects: {
            decoyLuresPerHaunt: 2,
            decoySeconds: 20,
            abilityUses: 2,
            ability: 'goingLive'
          }
        },
        {
          tier: 3,
          effectName: 'Going Live',
          sourceLine: 943,
          sourceText: 'Three times per haunt, the monster is drawn to a decoy node for 30s, and it loses the party\'s trail (returns to Patrol).',
          status: 'PENDING_DEPENDENCY',
          requires: ['monster decoy-node lure hook', 'monster Patrol-return hook'],
          effects: {
            decoyLuresPerHaunt: 3,
            decoySeconds: 30,
            monsterReturnsToPatrol: true,
            abilityUses: 3,
            ability: 'goingLive'
          }
        }
      ]
    },
    {
      id: 'profession-76',
      sourceId: 76,
      name: 'YouTuber',
      effectName: 'Thumbnail Reaction',
      status: 'DEV wave6a slice; source-grounded T1-T3',
      effect: 'Every Capture gains +10 Sanity (T1 self) / +20 (T2 room) / +30 (T3 room); T3 the captured monster\'s node is marked for 10s.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 76. YouTuber',
        headingLine: 955,
        sha256: '0b3a748fa821ed0fdca46507e623b80397a50535707df545973c9f01f5b86bb7'
      },
      hooks: ['onMonsterCaptured'],
      ability: null,
      tiers: [
        {
          tier: 1,
          effectName: 'Thumbnail Reaction',
          sourceLine: 961,
          sourceText: 'every time you Capture (Volume DOWN) a monster, you gain +10 Sanity (the clip is that good).',
          status: 'implemented',
          requires: [],
          effects: {
            captureSanityToSelf: 10
          }
        },
        {
          tier: 2,
          effectName: 'Thumbnail Reaction',
          sourceLine: 961,
          sourceText: 'every Capture gains +20 Sanity for everyone in your room.',
          status: 'implemented',
          requires: [],
          effects: {
            captureSanityToRoom: 20
          }
        },
        {
          tier: 3,
          effectName: 'Thumbnail Reaction',
          sourceLine: 961,
          sourceText: 'every Capture gains +30 Sanity for everyone in your room, and the captured monster\'s node is marked for 10s.',
          status: 'implemented',
          requires: [],
          effects: {
            captureSanityToRoom: 30,
            capturedNodeMarkSeconds: 10
          }
        }
      ]
    },
    {
      id: 'profession-78',
      sourceId: 78,
      name: 'Journalist',
      effectName: 'Deadline Question',
      status: 'DEV wave6a slice; source-grounded T1-T3',
      effect: 'Once per round ask the Director one question: T1 true yes/no answer, T2 true one-word answer, T3 true full-sentence clue.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 78. Journalist',
        headingLine: 971,
        sha256: 'eb9167d68540dd9d9b4769afe1f3c0f6f9b1442d7b5b3747f13b3cfbf26d3a18'
      },
      hooks: ['activateAbility'],
      ability: {
        action: 'deadlineQuestion',
        cadence: 'round',
        targets: ['self'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Deadline Question',
          sourceLine: 977,
          sourceText: 'once per round, ask the Director one yes/no question and get a true answer.',
          status: 'PENDING_DEPENDENCY',
          requires: ['Director question/answer channel'],
          effects: {
            directorQuestionsPerRound: 1,
            answerForm: 'yes/no',
            abilityUses: 1,
            ability: 'deadlineQuestion'
          }
        },
        {
          tier: 2,
          effectName: 'Deadline Question',
          sourceLine: 977,
          sourceText: 'once per round, ask the Director one question and get a true one-word answer (a node name, an item name, a monster name).',
          status: 'PENDING_DEPENDENCY',
          requires: ['Director question/answer channel'],
          effects: {
            directorQuestionsPerRound: 1,
            answerForm: 'one-word',
            abilityUses: 1,
            ability: 'deadlineQuestion'
          }
        },
        {
          tier: 3,
          effectName: 'Deadline Question',
          sourceLine: 977,
          sourceText: 'once per round, ask the Director one question and get a true full-sentence clue.',
          status: 'PENDING_DEPENDENCY',
          requires: ['Director question/answer channel'],
          effects: {
            directorQuestionsPerRound: 1,
            answerForm: 'sentence-clue',
            abilityUses: 1,
            ability: 'deadlineQuestion'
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
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const isAlive = p => Boolean(p && p.connected && p.health > 0);
const isSupporting = m => m?.kind === 'swarm-weakling' || m?.kind === 'supporting';
// Own-property lookup only: an id such as 'constructor' must never resolve to an inherited member.
const own = (map, id) => (map && typeof id === 'string' && Object.hasOwn(map, id) ? map[id] : null);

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
  if (FORBIDDEN_KEYS.has(value)) fail(`Invalid ${label}: forbidden identifier`);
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
    calmWindows: [],
    tameFollowers: [],
    testSubjects: [],
    doorObjections: [],
    loans: [],
    hauntStartReveals: [],
    patrolReturns: [],
    monsterDecoys: [],
    capturedNodeMarks: [],
    directorItemRanking: [],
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

// Payload keys must never be `type`, `actor` or `at`: the runtime spreads the payload into the event.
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

const hauntUseKey = (actorId, action) => `${actorId}:${action}`;
const roundUseKey = (actorId, action, roundKey) => `${actorId}:${action}:${roundKey}`;

function parseUseKey(key, withRound) {
  const a = key.indexOf(':');
  if (a <= 0) fail('Invalid use counter key');
  const actorId = key.slice(0, a);
  const rest = key.slice(a + 1);
  if (!withRound) return { actorId, action: rest, roundKey: null };
  const b = rest.indexOf(':');
  if (b <= 0 || b === rest.length - 1) fail('Invalid round use counter key');
  return { actorId, action: rest.slice(0, b), roundKey: rest.slice(b + 1) };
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

function specFor(rt, actorId, professionId) {
  const actor = own(rt.state.players, actorId);
  const spec = getTierSpec(actor);
  return spec && spec.prof.id === professionId ? { actor, ...spec } : null;
}

function getNeighbors(rt, nodeRole) {
  const edges = Array.isArray(rt?.room?.graph?.edges) ? rt.room.graph.edges : [];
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

function isAdjacent(rt, from, to) {
  if (from === to) return false;
  return getNeighbors(rt, from).includes(to);
}

function hopDistance(rt, from, to) {
  if (!C.roles.includes(from) || !C.roles.includes(to)) return Infinity;
  if (from === to) return 0;
  const visited = new Set([from]);
  let frontier = [from];
  for (let hops = 1; frontier.length > 0; hops++) {
    const next = [];
    for (const cur of frontier) {
      for (const n of getNeighbors(rt, cur)) {
        if (visited.has(n)) continue;
        if (n === to) return hops;
        visited.add(n);
        next.push(n);
      }
    }
    frontier = next;
  }
  return Infinity;
}

function sortedPlayers(rt) {
  return Object.values(rt.state.players || {}).filter(p => p && typeof p.id === 'string').sort(byId);
}

function roamers(rt) {
  return Object.values(rt.state.monsters || {}).filter(m => m && typeof m.id === 'string' && !isSupporting(m)).sort(byId);
}

function resolveRoamer(rt, monsterId) {
  if (monsterId !== undefined && monsterId !== null) {
    assertId(monsterId, 'monsterId');
    const monster = own(rt.state.monsters, monsterId);
    if (!monster) fail('Unknown monster');
    if (isSupporting(monster)) fail('Target must be a roaming monster, not a supporting monster');
    return monster;
  }
  return roamers(rt)[0] || fail('No roaming monster is present');
}

// "Hidden" = on the floor, unowned, unspent and not yet found by the party.
function hiddenItems(rt) {
  return Object.values(rt.state.items || {})
    .filter(it => it && typeof it.id === 'string' && !it.owner && !it.spent && it.found !== true && C.roles.includes(it.nodeRole))
    .sort(byId);
}

function itemName(item) {
  const def = C.itemDefinition(item.typeId);
  return typeof def?.name === 'string' && def.name.length > 0 ? def.name : String(item.typeId);
}

const oneWord = s => String(s).trim().replace(/\s+/g, '-').slice(0, 40);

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
    wave6a: true,
    wave6aProfession: true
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
  for (const mapKey of MAP_KEYS) {
    if (!isPlainObject(s[mapKey])) s[mapKey] = {};
  }
  for (const listKey of LIST_KEYS) {
    if (!Array.isArray(s[listKey])) s[listKey] = [];
  }
  return s;
}

function reset(rt) {
  if (!rt?.state) return null;
  rt.state[STORE_KEY] = initialState();
  return rt.state[STORE_KEY];
}

function pushCapped(list, entry, max = MAX_ARRAY_LEN) {
  if (list.length >= max) list.shift();
  list.push(entry);
}

function pushPrivateIntel(store, entry) {
  pushCapped(store.privateIntel, { ...entry, summary: String(entry.summary).slice(0, 240) }, MAX_LOG_LEN);
}

// ---------- In-place transactional rollback ----------

// Restores `target` to `snapshot` without replacing `target` itself or any nested object/array that
// still exists, so references held by the runtime (rt.state.players, a player object, ...) stay valid.
function restoreInPlace(target, snapshot) {
  if (!target || typeof target !== 'object' || !snapshot || typeof snapshot !== 'object') return;
  if (Array.isArray(target)) {
    if (!Array.isArray(snapshot)) return;
    target.length = 0;
    for (const val of snapshot) target.push(val);
    return;
  }
  for (const key of Object.keys(target)) {
    if (!Object.hasOwn(snapshot, key)) delete target[key];
  }
  for (const [key, val] of Object.entries(snapshot)) {
    const cur = target[key];
    if (cur && typeof cur === 'object' && val && typeof val === 'object' && Array.isArray(cur) === Array.isArray(val)) {
      restoreInPlace(cur, val);
    } else {
      target[key] = val;
    }
  }
}

function transact(rt, fn) {
  const hadStore = Object.hasOwn(rt.state, STORE_KEY);
  const oldStore = hadStore ? clone(rt.state[STORE_KEY]) : undefined;
  const oldPlayers = clone(rt.state.players || {});
  const oldMonsters = rt.state.monsters !== undefined ? clone(rt.state.monsters) : undefined;
  const oldItems = rt.state.items !== undefined ? clone(rt.state.items) : undefined;
  const oldEffects = rt.state.effects !== undefined ? clone(rt.state.effects) : undefined;
  const oldEvents = Array.isArray(rt.state.events) ? rt.state.events.slice() : null;
  try {
    return fn();
  } catch (err) {
    if (!hadStore) delete rt.state[STORE_KEY];
    else if (isPlainObject(oldStore) && isPlainObject(rt.state[STORE_KEY])) restoreInPlace(rt.state[STORE_KEY], oldStore);
    else rt.state[STORE_KEY] = oldStore;
    if (rt.state.players) restoreInPlace(rt.state.players, oldPlayers);
    if (oldMonsters !== undefined && rt.state.monsters) restoreInPlace(rt.state.monsters, oldMonsters);
    if (oldItems !== undefined && rt.state.items) restoreInPlace(rt.state.items, oldItems);
    if (oldEffects !== undefined && rt.state.effects) restoreInPlace(rt.state.effects, oldEffects);
    if (oldEvents && Array.isArray(rt.state.events)) {
      rt.state.events.splice(0, rt.state.events.length, ...oldEvents);
    }
    throw err;
  }
}

// Shared movement-block gate. No Wave 6B ability relocates a player (decoys and patrol returns move
// monsters only); any future relocation in this module must call this first, like Wave 5C does.
function assertCanRelocate(rt, actorId) {
  if (require('./item-effects.cjs').isItemMovementBlocked(rt, actorId)) fail('Cannot relocate while movement is blocked');
  if (require('./tactical-ward-items.cjs').isMovementBlocked(rt, actorId)) fail('Cannot relocate while movement is blocked');
  if (require('./bond-utility-items.cjs').isMovementBlocked(rt, actorId)) fail('Cannot relocate while movement is blocked');
  if (require('./science-fringe-items.cjs').isMovementBlocked(rt, actorId)) fail('Cannot relocate while holding E-Meter Cans');
  if (require('./community-everyday-items.cjs').isMovementBlocked(rt, actorId)) fail('Cannot relocate while sitting on Cloud Nine Meditation Mat');
}

// ---------- Expiry ----------

function loanSanityDamage(loan) {
  return PROFESSIONS.get('profession-65').tiers[loan.tier - 1].effects.unpaidLoanSanityDamage;
}

function settleLoans(rt, store, shouldSettle) {
  let settled = 0;
  const keep = [];
  for (const loan of store.loans) {
    if (!shouldSettle(loan)) { keep.push(loan); continue; }
    settled++;
    const debtor = own(rt.state.players, loan.actorId);
    const sanityDamage = loanSanityDamage(loan);
    if (debtor && Number.isFinite(debtor.sanity)) debtor.sanity = Math.max(0, debtor.sanity - sanityDamage);
    emitEvent(rt, 'wave6a-banker-default', loan.actorId, { amount: loan.amount, sanityDamage, roundKey: loan.roundKey });
  }
  store.loans = keep;
  return settled;
}

function pruneExpired(rt, store, now, suppressConsequences = false) {
  let removed = 0;
  const dropTimed = (key, field, expiredEvent) => {
    const keep = [];
    for (const x of store[key]) {
      if (now < x[field]) { keep.push(x); continue; }
      removed++;
      if (expiredEvent && !suppressConsequences) {
        emitEvent(rt, expiredEvent, x.actorId, { monsterId: x.monsterId });
      }
    }
    store[key] = keep;
  };
  dropTimed('calmWindows', 'expiresAt');
  dropTimed('doorObjections', 'noRelockUntil');
  dropTimed('patrolReturns', 'expiresAt', 'wave6a-patrol-expired');
  dropTimed('monsterDecoys', 'expiresAt', 'wave6a-decoy-expired');
  dropTimed('capturedNodeMarks', 'expiresAt');

  const roundKey = resolveRoundKey(rt);
  for (const key of Object.keys(store.usesByRound)) {
    const roundAt = key.indexOf(':', key.indexOf(':') + 1);
    if (roundAt < 0 || key.slice(roundAt + 1) !== roundKey) { delete store.usesByRound[key]; removed++; }
  }
  // A loan still open after its round ended is a default: 10 Sanity damage (source: Banker T1-T3).
  if (!suppressConsequences) removed += settleLoans(rt, store, loan => loan.roundKey !== roundKey);
  return removed;
}

function tick(rt) {
  const now = requireRuntime(rt);
  const store = rt.state[STORE_KEY];
  if (!isPlainObject(store) || rt.state.lifecycle !== 'RUNNING') return 0;
  return pruneExpired(rt, ensure(rt), now, false);
}

function liveStore(rt) {
  const store = rt?.state?.[STORE_KEY];
  return isPlainObject(store) && rt.state.lifecycle === 'RUNNING' ? store : null;
}

// ---------- Trusted Director fixtures (called by the runtime, never by a player command) ----------

function recordTestSubject(rt, subject = {}) {
  requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  if (!isPlainObject(subject)) fail('Test subject must be a plain object');
  assertId(subject.subjectId, 'subjectId');
  if (!TEST_KINDS.has(subject.kind)) fail('Test subject kind must be clue, item, or noise');
  if (typeof subject.real !== 'boolean') fail('Test subject real flag must be a boolean');
  const nodeRole = subject.nodeRole !== undefined && subject.nodeRole !== null ? subject.nodeRole : null;
  if (nodeRole !== null) assertRole(nodeRole, 'testSubject.nodeRole');
  const store = ensure(rt);
  const record = { subjectId: subject.subjectId, kind: subject.kind, real: subject.real, nodeRole };
  store.testSubjects = store.testSubjects.filter(s => !(s.kind === record.kind && s.subjectId === record.subjectId));
  pushCapped(store.testSubjects, record, MAX_LOG_LEN);
  return { ...record };
}

function setDirectorItemRanking(rt, typeIds) {
  requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  if (!Array.isArray(typeIds) || typeIds.length > MAX_ARRAY_LEN) fail('Item ranking must be a bounded array of item type IDs');
  const seen = new Set();
  for (const typeId of typeIds) {
    assertId(typeId, 'ranked item typeId');
    if (!C.itemDefinition(typeId)) fail(`Unknown ranked item type: ${typeId}`);
    if (seen.has(typeId)) fail('Duplicate item type in ranking');
    seen.add(typeId);
  }
  ensure(rt).directorItemRanking = [...typeIds];
  return [...typeIds];
}

// ---------- Passive & Query Helpers ----------

// profession-50 Veterinarian
function onSupportingMonsterApproach(rt, actorId, monsterId) {
  const now = requireRuntime(rt);
  const none = { ignored: false, started: false, expiresAt: null };
  if (rt.state.lifecycle !== 'RUNNING') return none;
  const spec = specFor(rt, actorId, 'profession-50');
  if (!spec || !isAlive(spec.actor)) return none;
  const monster = own(rt.state.monsters, monsterId);
  if (!monster) fail('Unknown monster');
  if (!isSupporting(monster)) return none;
  const store = ensure(rt);
  const active = store.calmWindows.find(w => w.actorId === actorId && now < w.expiresAt);
  if (active) return { ignored: true, started: false, expiresAt: active.expiresAt };
  const roundKey = resolveRoundKey(rt);
  const key = roundUseKey(actorId, 'animalCalm', roundKey);
  if ((store.usesByRound[key] || 0) >= MAX_ROUND_USES) return none;
  store.usesByRound[key] = 1;
  const expiresAt = now + spec.effects.supportingMonstersIgnoreSecondsPerRound * 1000;
  pushCapped(store.calmWindows, { actorId, roundKey, expiresAt, tier: spec.tier }, 32);
  emitEvent(rt, 'wave6a-vet-animal-calm', actorId, { monsterId, expiresAt });
  return { ignored: true, started: true, expiresAt };
}

function isIgnoredBySupportingMonster(rt, actorId, monsterId) {
  const store = liveStore(rt);
  if (!store || !isSupporting(own(rt.state.monsters, monsterId))) return false;
  const now = rt.now();
  return store.calmWindows.some(w => w.actorId === actorId && now < w.expiresAt);
}

function tameFollowerLeader(rt, monsterId) {
  const store = liveStore(rt);
  if (!store) return null;
  const tame = store.tameFollowers.find(t => t.monsterId === monsterId);
  return tame ? tame.actorId : null;
}

function isMonsterTame(rt, monsterId) {
  return tameFollowerLeader(rt, monsterId) !== null;
}

function canSupportingMonsterTarget(rt, monsterId, actorId) {
  return !isMonsterTame(rt, monsterId) && !isIgnoredBySupportingMonster(rt, actorId, monsterId);
}

// profession-53 Physical Therapist
function modifyDodgeChance(rt, actorId, baseDodge) {
  if (!Number.isFinite(baseDodge) || baseDodge < 0) fail('Base dodge chance must be a finite non-negative number');
  requireRuntime(rt);
  const spec = rt.state.lifecycle === 'RUNNING' ? specFor(rt, actorId, 'profession-53') : null;
  const bonus = spec ? spec.effects.dodgeChanceBonus : 0;
  return { base: baseDodge, bonus, total: Math.min(100, baseDodge + bonus) };
}

function onMonsterGrapple(rt, actorId, monsterId) {
  requireRuntime(rt);
  const none = { broken: false, automatic: false };
  if (rt.state.lifecycle !== 'RUNNING') return none;
  const spec = specFor(rt, actorId, 'profession-53');
  if (!spec || !spec.effects.grappleBreaksPerHaunt || !isAlive(spec.actor)) return none;
  if (!own(rt.state.monsters, monsterId)) fail('Unknown monster');
  const store = ensure(rt);
  const key = hauntUseKey(actorId, 'grappleBreak');
  const used = store.usesByHaunt[key] || 0;
  if (used >= spec.effects.grappleBreaksPerHaunt) return none;
  store.usesByHaunt[key] = used + 1;
  emitEvent(rt, 'wave6a-pt-grapple-break', actorId, { monsterId, uses: used + 1 });
  return { broken: true, automatic: true, mightCheck: false, healthCost: 0, uses: used + 1 };
}

// profession-55 Engineer
function modifyBarricadeHealth(rt, actorId, baseHp = 50) {
  if (!Number.isFinite(baseHp) || baseHp <= 0) fail('Barricade base HP must be a positive number');
  requireRuntime(rt);
  const spec = rt.state.lifecycle === 'RUNNING' ? specFor(rt, actorId, 'profession-55') : null;
  return Math.round(baseHp + (spec ? spec.effects.barricadeHpBonus : 0));
}

function modifyBarricadeHoldMs(rt, actorId, baseMs = 2000) {
  if (!Number.isFinite(baseMs) || baseMs <= 0) fail('Barricade hold time must be a positive number');
  requireRuntime(rt);
  const spec = rt.state.lifecycle === 'RUNNING' ? specFor(rt, actorId, 'profession-55') : null;
  const holdSeconds = spec?.effects.barricadeHoldSeconds;
  return Math.round(holdSeconds ? Math.min(baseMs, holdSeconds * 1000) : baseMs);
}

// profession-61 CEO: the mechanic is user-locked but its numbers and tier scaling are open in source.
// Nothing moves coins until the user specifies them; this only reports the locked part truthfully.
function evaluateCeoIncome(rt, actorId) {
  requireRuntime(rt);
  const spec = specFor(rt, actorId, 'profession-61');
  if (!spec) return { applicable: false, status: 'not-applicable', coinsMoved: 0 };
  return {
    applicable: true,
    status: 'PENDING_DEPENDENCY',
    specBlocked: true,
    coinsMoved: 0,
    lockedRule: {
      stealsDenominationPerMinute: spec.effects.stealsDenominationPerMinute,
      ownMoneyInterestPercentPerMinute: spec.effects.ownMoneyInterestPercentPerMinute
    },
    requires: [...spec.tierSpec.requires]
  };
}

// profession-63 Manager: the best grouped Manager in the room applies, no stacking.
function modifyNoiseRadius(rt, actorId, baseRadius) {
  if (!Number.isFinite(baseRadius) || baseRadius < 0) fail('Noise radius must be a finite non-negative number');
  requireRuntime(rt);
  const out = { base: baseRadius, multiplier: 1, total: baseRadius, grouped: false, managerId: null };
  if (rt.state.lifecycle !== 'RUNNING') return out;
  const actor = own(rt.state.players, actorId);
  if (!isAlive(actor)) return out;
  const room = sortedPlayers(rt).filter(p => isAlive(p) && p.nodeRole === actor.nodeRole);
  if (room.length < 2) return out;
  for (const p of room) {
    const spec = getTierSpec(p);
    if (spec?.prof.id !== 'profession-63') continue;
    if (spec.effects.groupedNoiseRadiusMultiplier < out.multiplier) {
      out.multiplier = spec.effects.groupedNoiseRadiusMultiplier;
      out.managerId = p.id;
    }
  }
  out.grouped = out.managerId !== null;
  out.total = Number((baseRadius * out.multiplier).toFixed(4));
  return out;
}

// profession-64 Accountant
function modifyShopPrice(rt, actorId, basePrice) {
  if (!Number.isFinite(basePrice) || basePrice < 0) fail('Shop price must be a finite non-negative number');
  requireRuntime(rt);
  const out = { base: basePrice, discount: 0, price: basePrice, discountAvailable: false };
  if (rt.state.lifecycle !== 'RUNNING') return out;
  const spec = specFor(rt, actorId, 'profession-64');
  if (!spec) return out;
  const used = rt.state[STORE_KEY]?.usesByRound?.[roundUseKey(actorId, 'shopDiscount', resolveRoundKey(rt))] || 0;
  if (used >= spec.effects.shopDiscountItemsPerRound) return out;
  const discount = Math.min(spec.effects.shopDiscountCoins, basePrice);
  return { base: basePrice, discount, price: basePrice - discount, discountAvailable: true };
}

function onShopPurchase(rt, actorId, basePrice) {
  const quote = modifyShopPrice(rt, actorId, basePrice);
  if (!quote.discountAvailable || quote.discount <= 0) return { ...quote, discountApplied: false };
  const store = ensure(rt);
  const key = roundUseKey(actorId, 'shopDiscount', resolveRoundKey(rt));
  store.usesByRound[key] = (store.usesByRound[key] || 0) + 1;
  emitEvent(rt, 'wave6a-accountant-discount', actorId, { basePrice, discount: quote.discount, price: quote.price });
  return { ...quote, discountApplied: true };
}

function onPartyNightStart(rt, actorId) {
  requireRuntime(rt);
  const none = { granted: false, bonus: 0 };
  if (rt.state.lifecycle !== 'RUNNING') return none;
  const spec = specFor(rt, actorId, 'profession-64');
  if (!spec || !spec.effects.startCoinsBonus || !spec.actor.connected) return none;
  const store = ensure(rt);
  const key = hauntUseKey(actorId, 'startCoins');
  if ((store.usesByHaunt[key] || 0) >= 1) return none;
  store.usesByHaunt[key] = 1;
  const bonus = spec.effects.startCoinsBonus;
  spec.actor.coins = (Number.isFinite(spec.actor.coins) ? spec.actor.coins : 0) + bonus;
  emitEvent(rt, 'wave6a-accountant-start-coins', actorId, { bonus, coins: spec.actor.coins });
  return { granted: true, bonus, coins: spec.actor.coins };
}

// profession-65 Banker
function outstandingLoan(rt, actorId) {
  const store = liveStore(rt);
  const loan = store ? store.loans.find(l => l.actorId === actorId) : null;
  return loan ? { ...loan } : null;
}

function onRoundEnd(rt, roundKey = resolveRoundKey(rt)) {
  requireRuntime(rt);
  const store = liveStore(rt);
  if (!store) return 0;
  return transact(rt, () => settleLoans(rt, ensure(rt), loan => loan.roundKey === roundKey));
}

// profession-66 Real Estate Agent. `hiddenAnchors` is the runtime's list of anchors the house has but
// the party has not scanned; without it no anchor is revealed (dependency recorded on the tiers).
function onHauntStart(rt, opts = {}) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return [];
  if (!isPlainObject(opts)) fail('Haunt start options must be a plain object');
  const supplied = opts.hiddenAnchors === undefined ? [] : opts.hiddenAnchors;
  if (!Array.isArray(supplied) || supplied.length > MAX_ARRAY_LEN) fail('hiddenAnchors must be a bounded array');
  const seen = new Set();
  const anchors = supplied.map(a => {
    if (!isPlainObject(a)) fail('Hidden anchor must be a plain object');
    assertId(a.anchorId, 'hiddenAnchor.anchorId');
    if (!HIDDEN_ANCHOR_KINDS.has(a.kind)) fail('Hidden anchor kind must be door, mirror, vent, or corner');
    assertRole(a.nodeRole, 'hiddenAnchor.nodeRole');
    if (seen.has(a.anchorId)) fail('Duplicate hidden anchor ID');
    seen.add(a.anchorId);
    return { id: a.anchorId, kind: a.kind, nodeRole: a.nodeRole };
  }).sort(byId);

  return transact(rt, () => {
    const out = [];
    for (const player of sortedPlayers(rt)) {
      const spec = getTierSpec(player);
      if (spec?.prof.id !== 'profession-66' || !isAlive(player)) continue;
      const store = ensure(rt);
      const key = hauntUseKey(player.id, 'openHouse');
      if ((store.usesByHaunt[key] || 0) >= 1) continue;
      store.usesByHaunt[key] = 1;
      const known = kind => new Set(store.hauntStartReveals.filter(r => r.revealKind === kind).map(r => r.refId));
      const knownAnchors = known('anchor');
      const knownItems = known('item');
      const anchorPicks = anchors.filter(a => !knownAnchors.has(a.id)).slice(0, spec.effects.hauntStartAnchorReveals);
      const itemPicks = hiddenItems(rt).filter(it => !knownItems.has(it.id)).slice(0, spec.effects.hauntStartItemReveals || 0);
      if (store.hauntStartReveals.length + anchorPicks.length + itemPicks.length > MAX_ARRAY_LEN) {
        fail('Haunt-start reveal storage capacity reached');
      }
      for (const a of anchorPicks) {
        store.hauntStartReveals.push({ actorId: player.id, revealKind: 'anchor', refId: a.id, anchorKind: a.kind, nodeRole: a.nodeRole, revealedAt: now });
      }
      for (const it of itemPicks) {
        store.hauntStartReveals.push({ actorId: player.id, revealKind: 'item', refId: it.id, anchorKind: null, nodeRole: it.nodeRole, revealedAt: now });
      }
      const result = {
        actorId: player.id,
        anchors: anchorPicks.map(a => ({ anchorId: a.id, kind: a.kind, nodeRole: a.nodeRole })),
        items: itemPicks.map(it => ({ itemId: it.id, nodeRole: it.nodeRole })),
        unfilledAnchorReveals: spec.effects.hauntStartAnchorReveals - anchorPicks.length
      };
      emitEvent(rt, 'wave6a-real-estate-open-house', player.id, { anchors: result.anchors, items: result.items });
      out.push(result);
    }
    return out;
  });
}

// profession-59 Lawyer
// A door is the threshold of a node, exactly as the runtime's door checks key it (by node role).
function isDoorReopenedByObjection(rt, nodeRole) {
  const store = liveStore(rt);
  if (!store) return false;
  const now = rt.now();
  return store.doorObjections.some(d => d.nodeRole === nodeRole && now < d.noRelockUntil);
}

function canMonsterRelockDoor(rt, nodeRole) {
  return !isDoorReopenedByObjection(rt, nodeRole);
}

function isBarricadeOpenedByObjection(rt, nodeRole) {
  const store = liveStore(rt);
  if (!store) return false;
  const now = rt.now();
  return store.doorObjections.some(d => d.opensBarricade && d.nodeRole === nodeRole && now < d.noRelockUntil);
}

// profession-68 Salesperson / profession-74 Influencer Over 100k (T3)
function isMonsterOnPatrol(rt, monsterId) {
  const store = liveStore(rt);
  if (!store) return false;
  const now = rt.now();
  return store.patrolReturns.some(p => p.monsterId === monsterId && now < p.expiresAt)
    || store.monsterDecoys.some(d => d.monsterId === monsterId && d.losesTrail && now < d.expiresAt);
}

// profession-73 / profession-74 Influencers
function activeDecoyLureNode(rt, monsterId = null) {
  const store = liveStore(rt);
  if (!store) return null;
  const now = rt.now();
  const active = store.monsterDecoys.find(d => now < d.expiresAt && (monsterId === null || d.monsterId === monsterId));
  return active ? active.decoyNodeRole : null;
}

function onMonsterApproaching(rt, monsterId, toNodeRole, etaMs) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return [];
  const monster = own(rt.state.monsters, monsterId);
  if (!monster) fail('Unknown monster');
  assertRole(toNodeRole, 'approach toNodeRole');
  if (!Number.isFinite(etaMs) || etaMs < 0) fail('Approach ETA must be a finite non-negative number');
  const eta = Math.round(etaMs);
  return transact(rt, () => {
    const warned = [];
    for (const player of sortedPlayers(rt)) {
      const spec = getTierSpec(player);
      if (spec?.prof.id !== 'profession-73' || !isAlive(player) || player.nodeRole !== toNodeRole) continue;
      if (eta > spec.effects.warningLeadSeconds * 1000) continue;
      const store = ensure(rt);
      const key = hauntUseKey(player.id, 'followerWarning');
      const used = store.usesByHaunt[key] || 0;
      if (used >= spec.effects.earlyWarningsPerHaunt) continue;
      store.usesByHaunt[key] = used + 1;
      const data = { monsterId, monsterNodeRole: String(monster.nodeRole), entersNodeRole: toNodeRole, etaMs: eta };
      pushPrivateIntel(store, {
        viewerId: player.id,
        kind: 'followerWarning',
        at: now,
        summary: `Followers warn: ${monsterId} is at ${data.monsterNodeRole} and enters your room in ${Math.ceil(eta / 1000)}s.`,
        data
      });
      emitEvent(rt, 'wave6a-influencer-follower-warning', player.id, { ...data, uses: used + 1 });
      warned.push({ viewerId: player.id, ...data, uses: used + 1 });
    }
    return warned;
  });
}

// T2+: source does not meter the teammate warning, so it is not charged against the per-haunt count.
function onTeammateAboutToBeTargeted(rt, monsterId, targetId) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return [];
  if (!own(rt.state.monsters, monsterId)) fail('Unknown monster');
  const target = own(rt.state.players, targetId);
  if (!target) fail('Unknown target player');
  return transact(rt, () => {
    const warned = [];
    for (const player of sortedPlayers(rt)) {
      const spec = getTierSpec(player);
      if (spec?.prof.id !== 'profession-73' || !spec.effects.warnsTeammateTargeted) continue;
      if (!isAlive(player) || player.id === targetId) continue;
      const store = ensure(rt);
      const data = { monsterId, targetId };
      pushPrivateIntel(store, {
        viewerId: player.id,
        kind: 'teammateTargetWarning',
        at: now,
        summary: `Followers warn: ${target.name || targetId} is about to be targeted by ${monsterId}.`,
        data
      });
      emitEvent(rt, 'wave6a-influencer-teammate-warning', player.id, data);
      warned.push({ viewerId: player.id, ...data });
    }
    return warned;
  });
}

// profession-76 YouTuber. profession-event-hooks.cjs already serves the lab's DEV `capture` producer for
// this profession; an integrator must route a Capture through one of the two, never both.
function onMonsterCaptured(rt, actorId, monsterId) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return { applied: false };
  const spec = specFor(rt, actorId, 'profession-76');
  if (!spec) return { applied: false };
  const actor = spec.actor;
  if (!isAlive(actor)) fail('Connected living participant required');
  const monster = own(rt.state.monsters, monsterId);
  if (!monster) fail('Unknown monster');
  if (monster.nodeRole !== actor.nodeRole && !isAdjacent(rt, actor.nodeRole, monster.nodeRole)) fail('Monster is not in frame');
  const e = spec.effects;
  return transact(rt, () => {
    const sanity = e.captureSanityToRoom || e.captureSanityToSelf || 0;
    const targets = e.captureSanityToRoom
      ? sortedPlayers(rt).filter(p => isAlive(p) && p.nodeRole === actor.nodeRole)
      : [actor];
    for (const p of targets) p.sanity = Math.min(100, (Number.isFinite(p.sanity) ? p.sanity : 0) + sanity);
    const healedIds = targets.map(p => p.id);
    let nodeMarkedUntil = null;
    if (e.capturedNodeMarkSeconds && C.roles.includes(monster.nodeRole)) {
      const store = ensure(rt);
      nodeMarkedUntil = now + e.capturedNodeMarkSeconds * 1000;
      pushCapped(store.capturedNodeMarks, { actorId, monsterId, nodeRole: monster.nodeRole, expiresAt: nodeMarkedUntil });
      emitEvent(rt, 'wave6a-youtuber-node-marked', actorId, { monsterId, nodeRole: monster.nodeRole, expiresAt: nodeMarkedUntil });
    }
    emitEvent(rt, 'wave6a-youtuber-capture', actorId, { monsterId, sanity, healedIds });
    return { applied: true, sanity, healedIds, nodeMarkedUntil };
  });
}

// ---------- Director truth (shared by Lawyer T3 and Journalist) ----------

function answerDirector(rt, actor, form, questionId) {
  const bank = QUESTIONS_BY_FORM[form];
  if (!bank || !bank.includes(questionId)) fail(`Director question must be one of: ${(bank || []).join(', ')}`);
  const all = roamers(rt);
  const monster = all[0] || null;
  const hidden = hiddenItems(rt);
  const needMonster = () => monster || fail('No roaming monster to ask the Director about');
  const monsterName = m => oneWord(m.species || m.kind || m.id);
  switch (questionId) {
    case 'monsterInMyRoom': return all.some(m => m.nodeRole === actor.nodeRole);
    case 'monsterAdjacent': return all.some(m => isAdjacent(rt, actor.nodeRole, m.nodeRole));
    case 'monsterTargetingMe': return all.some(m => m.targetId === actor.id);
    case 'hiddenItemInMyRoom': return hidden.some(it => it.nodeRole === actor.nodeRole);
    case 'monsterNode': return String(needMonster().nodeRole);
    case 'monsterName': return monsterName(needMonster());
    case 'hiddenItemNode': return hidden[0] ? hidden[0].nodeRole : 'none';
    case 'hiddenItemName': return hidden[0] ? oneWord(itemName(hidden[0])) : 'none';
    case 'monster': return `The ${monsterName(needMonster())} is at ${monster.nodeRole} right now.`;
    default: return hidden[0]
      ? `A hidden ${itemName(hidden[0])} is waiting at ${hidden[0].nodeRole}.`
      : 'No hidden items remain in the house.';
  }
}

function nextHiddenItemAnchor(rt, store, viewerId) {
  const shown = new Set(store.privateIntel
    .filter(x => x.viewerId === viewerId && x.kind === 'hiddenItemAnchor')
    .map(x => x.data.itemId));
  const item = hiddenItems(rt).find(it => !shown.has(it.id));
  return item ? { itemId: item.id, nodeRole: item.nodeRole, anchorId: `anchor:${item.nodeRole}` } : null;
}

// Truthful "best room to search next": most hidden items, then fewest hops from the asker, then name.
function bestSearchRoom(rt, actor) {
  const counts = new Map();
  for (const it of hiddenItems(rt)) counts.set(it.nodeRole, (counts.get(it.nodeRole) || 0) + 1);
  let best = null;
  for (const nodeRole of [...counts.keys()].sort()) {
    const cand = { nodeRole, hiddenItems: counts.get(nodeRole), hops: hopDistance(rt, actor.nodeRole, nodeRole) };
    if (!best || cand.hiddenItems > best.hiddenItems || (cand.hiddenItems === best.hiddenItems && cand.hops < best.hops)) best = cand;
  }
  if (!best) return null;
  return { nodeRole: best.nodeRole, hiddenItems: best.hiddenItems, hops: Number.isFinite(best.hops) ? best.hops : null };
}

// Source: the decoy node is "away from the party", so a remote node is explicitly permitted here.
function pickDecoyNode(rt, requested) {
  const party = new Set(sortedPlayers(rt).filter(isAlive).map(p => p.nodeRole));
  if (requested !== undefined && requested !== null) {
    assertRole(requested, 'decoyNodeRole');
    if (party.has(requested)) fail('Decoy node must be away from the party');
    return requested;
  }
  let best = null;
  let bestDist = -1;
  for (const role of [...C.roles].sort()) {
    if (party.has(role)) continue;
    let dist = Infinity;
    for (const node of party) dist = Math.min(dist, hopDistance(rt, node, role));
    const score = Number.isFinite(dist) ? dist : Number.MAX_SAFE_INTEGER;
    if (score > bestDist) { best = role; bestDist = score; }
  }
  return best || fail('No decoy node away from the party is available');
}

function isBarricaded(rt, nodeRole) {
  return require('./profession-wave5.cjs').isBarricadeStanding(rt, nodeRole)
    || require('./profession-wave4.cjs').isBarricadeBlocking(rt, nodeRole);
}

// Strict locality: the only door an actor can work is the door of the node they stand at. A door is
// named by its node role, so no label a player types can ever address a door somewhere else.
function resolveLocalDoor(actor, opts, verb) {
  assertRole(actor.nodeRole, 'door nodeRole');
  for (const named of [opts.doorId, opts.nodeRole]) {
    if (named !== undefined && named !== null && named !== actor.nodeRole) fail(`Must stand at the door node to ${verb}`);
  }
  return actor.nodeRole;
}

// ---------- Active Abilities (Transactional Rollback) ----------

function activateAbility(rt, actorId, opts = {}) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  if (!isPlainObject(opts)) fail('Ability options must be a plain object');
  const actor = own(rt.state.players, actorId);
  if (!actor || !actor.connected) fail('Connected participant required');
  if (actor.health <= 0) fail('Downed participants cannot act');
  const spec = getTierSpec(actor);
  if (!spec) fail('Participant does not hold a Wave 6B profession');

  return transact(rt, () => {
    const store = ensure(rt);
    const roundKey = resolveRoundKey(rt);
    const id = spec.prof.id;
    const tier = spec.tier;
    const e = spec.effects;
    let result;

    const consume = (map, key, maxUses, scope) => {
      const used = map[key] || 0;
      if (!(used < maxUses)) fail(`Profession ability uses exhausted for this ${scope}`);
      map[key] = used + 1;
      return used + 1;
    };
    const consumeHauntUse = (action, maxUses) => consume(store.usesByHaunt, hauntUseKey(actorId, action), maxUses, 'haunt');
    const consumeRoundUse = (action, maxUses) => consume(store.usesByRound, roundUseKey(actorId, action, roundKey), maxUses, 'round');
    const intel = (kind, summary, data) => pushPrivateIntel(store, { viewerId: actorId, kind, at: now, summary, data });

    const drawToDecoy = (action, maxUses, losesTrail) => {
      const monster = resolveRoamer(rt, opts.monsterId);
      const decoyNodeRole = pickDecoyNode(rt, opts.decoyNodeRole);
      const uses = consumeHauntUse(action, maxUses);
      const decoy = { actorId, monsterId: monster.id, decoyNodeRole, expiresAt: now + e.decoySeconds * 1000, source: id, losesTrail, tier };
      store.monsterDecoys = store.monsterDecoys.filter(d => d.monsterId !== monster.id);
      pushCapped(store.monsterDecoys, decoy);
      if (losesTrail) monster.targetId = null;
      emitEvent(rt, 'wave6a-influencer-decoy', actorId, { ...decoy, uses });
      return { action, ...decoy, durationMs: e.decoySeconds * 1000, uses };
    };

    if (id === 'profession-50') {
      if (!e.tameFollowersPerHaunt) fail('Taming a follower requires Tier 3');
      assertId(opts.monsterId, 'monsterId');
      const monster = own(rt.state.monsters, opts.monsterId);
      if (!monster) fail('Unknown monster');
      if (!isSupporting(monster)) fail('Animal Calm only tames supporting monsters');
      if (monster.nodeRole !== actor.nodeRole) fail('Supporting monster must be in your room to tame');
      if (store.tameFollowers.some(t => t.monsterId === monster.id)) fail('Supporting monster is already a tame follower');
      const uses = consumeHauntUse('tameFollower', e.tameFollowersPerHaunt);
      pushCapped(store.tameFollowers, { actorId, monsterId: monster.id, tamedAt: now }, 32);
      monster.targetId = null;
      emitEvent(rt, 'wave6a-vet-tame-follower', actorId, { monsterId: monster.id, uses });
      result = { action: 'tameFollower', monsterId: monster.id, followsActorId: actorId, uses };
    } else if (id === 'profession-54') {
      const subjectKind = opts.subjectKind;
      if (!TEST_KINDS.has(subjectKind)) fail('Control Group tests one clue, item, or noise');
      const subjectId = opts.subjectId;
      assertId(subjectId, 'subjectId');
      const subject = store.testSubjects.find(s => s.kind === subjectKind && s.subjectId === subjectId);
      let real;
      if (subject) {
        if (subjectKind !== 'noise' && subject.nodeRole !== null && subject.nodeRole !== actor.nodeRole) {
          fail('Must be in the same room as the subject to test it');
        }
        real = subject.real;
      } else if (subjectKind === 'item' && own(rt.state.items, subjectId)) {
        const item = rt.state.items[subjectId];
        if (item.owner ? item.owner !== actorId : item.nodeRole !== actor.nodeRole) fail('Item must be held or in your room to test');
        real = item.fake !== true;
      } else {
        fail('Unknown test subject');
      }
      let weakness = null;
      let weaknessMonsterId = null;
      if (opts.revealWeakness === true) {
        if (!e.weaknessRevealTestsPerHaunt) fail('Weakness reveal requires Tier 3');
        const monster = resolveRoamer(rt, opts.monsterId);
        if (typeof monster.weakness !== 'string' || !ONE_WORD.test(monster.weakness)) {
          fail('The Director has not defined a one-word weakness for this monster');
        }
        consumeHauntUse('weaknessReveal', e.weaknessRevealTestsPerHaunt);
        weakness = monster.weakness;
        weaknessMonsterId = monster.id;
      }
      const uses = consumeHauntUse('controlGroupTest', e.clueTestsPerHaunt);
      const summary = `${subjectKind} ${subjectId} is ${real ? 'REAL' : 'FAKE'}.${weakness ? ` Weakness: ${weakness}.` : ''}`;
      const data = { subjectKind, subjectId, real, weakness, weaknessMonsterId };
      intel('controlGroupTest', summary, data);
      emitEvent(rt, 'wave6a-scientist-test', actorId, { ...data, uses });
      result = { action: 'controlGroupTest', ...data, summary, uses };
    } else if (id === 'profession-57') {
      const sub = opts.action || 'lastKnownNode';
      let kind;
      let data;
      let summary;
      let uses;
      if (sub === 'lastKnownNode') {
        const monster = resolveRoamer(rt, opts.monsterId);
        assertRole(monster.nodeRole, 'monster nodeRole');
        uses = consumeRoundUse('lastKnownNode', e.lastKnownNodeRevealsPerRound);
        kind = 'lastKnownNode';
        data = { monsterId: monster.id, nodeRole: monster.nodeRole };
        summary = `${monster.id} last-known node: ${monster.nodeRole}.`;
      } else if (sub === 'hiddenItemAnchor') {
        if (!e.hiddenAnchorRevealsPerHaunt) fail('Hidden item anchor reveal requires Tier 2');
        const reveal = nextHiddenItemAnchor(rt, store, actorId) || fail('No hidden item remains to reveal');
        uses = consumeHauntUse('hiddenItemAnchor', e.hiddenAnchorRevealsPerHaunt);
        kind = 'hiddenItemAnchor';
        data = reveal;
        summary = `A hidden item is anchored at ${reveal.nodeRole}.`;
      } else if (sub === 'nextNode') {
        if (!e.nextNodeRevealsPerHaunt) fail('Next node reveal requires Tier 3');
        const monster = resolveRoamer(rt, opts.monsterId);
        if (!C.roles.includes(monster.nextNode)) fail('Monster has no planned next node');
        uses = consumeHauntUse('nextNode', e.nextNodeRevealsPerHaunt);
        kind = 'monsterNextNode';
        data = { monsterId: monster.id, nextNode: monster.nextNode };
        summary = `${monster.id} is heading to ${monster.nextNode}.`;
      } else {
        fail('Spot the Pattern action must be lastKnownNode, hiddenItemAnchor, or nextNode');
      }
      intel(kind, summary, data);
      emitEvent(rt, 'wave6a-data-analyst-intel', actorId, { intelKind: kind, ...data, uses });
      result = { action: sub, ...data, summary, uses };
    } else if (id === 'profession-59') {
      const sub = opts.action || (opts.questionId !== undefined ? 'question' : 'objection');
      if (sub === 'question') {
        if (!e.directorQuestionsPerHaunt) fail('Cross-Examine requires Tier 3');
        const questionId = opts.questionId || YES_NO_QUESTIONS[0];
        const answer = answerDirector(rt, actor, 'yes/no', questionId);
        const uses = consumeHauntUse('directorQuestion', e.directorQuestionsPerHaunt);
        const summary = `${questionId}: ${answer ? 'yes' : 'no'}.`;
        intel('directorYesNo', summary, { questionId, answer });
        emitEvent(rt, 'wave6a-lawyer-cross-examine', actorId, { questionId, answer, uses });
        result = { action: 'crossExamine', questionId, answer, summary, uses };
      } else if (sub === 'objection') {
        const nodeRole = resolveLocalDoor(actor, opts, 'object');
        if (store.doorObjections.some(d => d.nodeRole === nodeRole && now < d.noRelockUntil)) {
          fail('Door is already held open by an objection');
        }
        const opensBarricade = opts.barricaded === true || isBarricaded(rt, nodeRole);
        if (opensBarricade) {
          if (!e.barricadeOpenObjectionsPerHaunt) fail('Opening a barricaded door requires Tier 2');
          consumeHauntUse('barricadeObjection', e.barricadeOpenObjectionsPerHaunt);
        }
        const uses = consumeHauntUse('objection', e.doorObjectionsPerHaunt);
        const record = {
          actorId,
          nodeRole,
          openedAt: now,
          noRelockUntil: now + e.noRelockSeconds * 1000,
          opensBarricade,
          tier
        };
        pushCapped(store.doorObjections, record);
        emitEvent(rt, 'wave6a-lawyer-objection', actorId, { ...record, uses });
        result = { action: 'objection', ...record, uses };
      } else {
        fail('Lawyer action must be objection or question');
      }
    } else if (id === 'profession-63') {
      if (!e.silentDoorsPerHaunt) fail('Silent door requires Tier 3');
      const nodeRole = resolveLocalDoor(actor, opts, 'work it silently');
      const operation = opts.operation || 'open';
      if (!DOOR_OPERATIONS.has(operation)) fail('Silent door operation must be open or close');
      const uses = consumeHauntUse('silentDoor', e.silentDoorsPerHaunt);
      const record = { nodeRole, operation, noisePing: false };
      emitEvent(rt, 'wave6a-manager-silent-door', actorId, { ...record, uses });
      result = { action: 'silentDoor', ...record, uses };
    } else if (id === 'profession-65') {
      const sub = opts.action || 'borrow';
      const coins = Number.isFinite(actor.coins) ? actor.coins : 0;
      if (sub === 'borrow') {
        if (store.loans.some(l => l.actorId === actorId)) fail('Outstanding loan must be repaid first');
        const uses = consumeRoundUse('borrow', MAX_ROUND_USES);
        const amount = e.loanCoinsPerRound;
        actor.coins = coins + amount;
        pushCapped(store.loans, { actorId, roundKey, amount, borrowedAt: now, tier }, 32);
        emitEvent(rt, 'wave6a-banker-borrow', actorId, { amount, coins: actor.coins, roundKey });
        result = { action: 'borrow', amount, coins: actor.coins, sanityDamageIfUnpaid: e.unpaidLoanSanityDamage, uses };
      } else if (sub === 'repay') {
        const idx = store.loans.findIndex(l => l.actorId === actorId);
        if (idx < 0) fail('No outstanding loan to repay');
        const loan = store.loans[idx];
        if (loan.roundKey !== roundKey) fail('Loan is past due');
        if (coins < loan.amount) fail('Not enough coins to repay the loan');
        const bonus = e.onTimeRepayBonusCoins || 0;
        actor.coins = coins - loan.amount + bonus;
        store.loans.splice(idx, 1);
        emitEvent(rt, 'wave6a-banker-repay', actorId, { amount: loan.amount, bonus, coins: actor.coins });
        result = { action: 'repay', amount: loan.amount, bonus, coins: actor.coins };
      } else {
        fail('Banker action must be borrow or repay');
      }
    } else if (id === 'profession-68') {
      assertId(opts.monsterId, 'monsterId');
      const monster = resolveRoamer(rt, opts.monsterId);
      if (monster.nodeRole !== actor.nodeRole) fail('Roamer must be in your room to talk it down');
      const uses = consumeHauntUse('closeTheDeal', e.patrolReturnsPerHaunt);
      const record = { actorId, monsterId: monster.id, expiresAt: now + e.patrolSeconds * 1000, dropsTarget: e.dropsTarget === true, tier };
      store.patrolReturns = store.patrolReturns.filter(p => p.monsterId !== monster.id);
      pushCapped(store.patrolReturns, record);
      if (record.dropsTarget) monster.targetId = null;
      emitEvent(rt, 'wave6a-salesperson-patrol', actorId, { ...record, uses });
      result = { action: 'closeTheDeal', ...record, durationMs: e.patrolSeconds * 1000, uses };
    } else if (id === 'profession-72') {
      assertId(opts.itemIdA, 'itemIdA');
      assertId(opts.itemIdB, 'itemIdB');
      if (opts.itemIdA === opts.itemIdB) fail('Outside Perspective compares two different items');
      const owned = itemId => {
        const item = own(rt.state.items, itemId);
        if (!item || item.owner !== actorId || item.spent) fail('Outside Perspective compares two of your own equipped items');
        return item;
      };
      const a = owned(opts.itemIdA);
      const b = owned(opts.itemIdB);
      const rankA = store.directorItemRanking.indexOf(a.typeId);
      const rankB = store.directorItemRanking.indexOf(b.typeId);
      if (rankA === rankB) fail('The Director has no usefulness ruling between these items for this haunt');
      const better = rankB < 0 || (rankA >= 0 && rankA < rankB) ? a : b;
      const uses = consumeHauntUse('outsidePerspective', e.itemAdviceUsesPerHaunt);
      const bestRoom = e.revealsBestRoomToSearch ? bestSearchRoom(rt, actor) : null;
      let hiddenItemAnchor = null;
      const anchorKey = hauntUseKey(actorId, 'consultantAnchorReveal');
      if (e.hiddenAnchorReveals && (store.usesByHaunt[anchorKey] || 0) < e.hiddenAnchorReveals) {
        hiddenItemAnchor = nextHiddenItemAnchor(rt, store, actorId);
        if (hiddenItemAnchor) {
          consumeHauntUse('consultantAnchorReveal', e.hiddenAnchorReveals);
          intel('hiddenItemAnchor', `A hidden item is anchored at ${hiddenItemAnchor.nodeRole}.`, hiddenItemAnchor);
        }
      }
      const summary = `${itemName(better)} is the more useful item for this haunt.`
        + (bestRoom ? ` Search ${bestRoom.nodeRole} next.` : '');
      const data = { moreUsefulItemId: better.id, otherItemId: better === a ? b.id : a.id, bestRoom, hiddenItemAnchor };
      intel('itemAdvice', summary, data);
      emitEvent(rt, 'wave6a-consultant-advice', actorId, { ...data, uses });
      result = { action: 'outsidePerspective', ...data, summary, uses };
    } else if (id === 'profession-73') {
      if (!e.decoyDistractionsPerHaunt) fail('Follower post decoy requires Tier 3');
      result = drawToDecoy('followerPostDecoy', e.decoyDistractionsPerHaunt, false);
    } else if (id === 'profession-74') {
      result = drawToDecoy('goingLive', e.decoyLuresPerHaunt, e.monsterReturnsToPatrol === true);
    } else if (id === 'profession-78') {
      const bank = QUESTIONS_BY_FORM[e.answerForm];
      const questionId = opts.questionId || bank[0];
      const answer = answerDirector(rt, actor, e.answerForm, questionId);
      const uses = consumeRoundUse('deadlineQuestion', e.directorQuestionsPerRound);
      const summary = typeof answer === 'boolean' ? `${questionId}: ${answer ? 'yes' : 'no'}.` : `${questionId}: ${answer}`;
      intel('deadlineAnswer', summary, { questionId, answerForm: e.answerForm, answer });
      emitEvent(rt, 'wave6a-journalist-answer', actorId, { questionId, answerForm: e.answerForm, answer, uses });
      result = { action: 'deadlineQuestion', questionId, answerForm: e.answerForm, answer, summary, uses };
    } else {
      fail('This profession has no active ability');
    }

    if (typeof opts.onCommitted === 'function') opts.onCommitted(result);
    return result;
  });
}

const executeAbility = activateAbility;

function abilitySpec(player) {
  const spec = getTierSpec(player);
  if (!spec) return null;
  const { prof, tier, effects: e } = spec;
  const base = prof.ability;
  if (!base) return null;
  if (typeof base.minTier === 'number' && tier < base.minTier) return null;
  return {
    id: base.action,
    action: base.action,
    targets: [...base.targets],
    uses: e.abilityUses ?? 1,
    cadence: base.cadence,
    repeatable: false,
    effect: prof.tiers[tier - 1].sourceText,
    subActions: (base.subActions || []).filter(s => tier >= s.minTier).map(s => ({ ...s }))
  };
}

function abilityFromCommand(rt, actorId, target, onCommitted) {
  const actor = own(rt?.state?.players, actorId);
  const spec = getTierSpec(actor);
  if (!spec) fail('Participant does not hold a Wave 6B profession');
  const id = spec.prof.id;
  const opts = { onCommitted };
  const text = typeof target === 'string' ? target : '';
  const parts = text.split(':');
  const prefixed = prefix => text.startsWith(`${prefix}:`) && parts[1].length > 0;

  if (id === 'profession-50') {
    if (!prefixed('monster')) fail('Veterinarian tame requires monster:<id>');
    opts.monsterId = parts[1];
  } else if (id === 'profession-54') {
    if (!TEST_KINDS.has(parts[0]) || !prefixed(parts[0])) fail('Scientist test requires clue:<id>, item:<id> or noise:<id> [:weakness]');
    opts.subjectKind = parts[0];
    opts.subjectId = parts[1];
    if (parts[2] === 'weakness') opts.revealWeakness = true;
    else if (parts.length > 2) fail('Scientist test suffix must be :weakness');
  } else if (id === 'profession-57') {
    opts.action = parts[0] || 'lastKnownNode';
    if (parts[1]) opts.monsterId = parts[1];
  } else if (id === 'profession-59') {
    if (prefixed('question')) {
      opts.action = 'question';
      opts.questionId = parts[1];
    } else {
      opts.action = 'objection';
      if (prefixed('door')) opts.doorId = parts[1];
      if (parts[2] === 'barricaded') opts.barricaded = true;
    }
  } else if (id === 'profession-63') {
    if (prefixed('door')) opts.doorId = parts[1];
    opts.operation = (prefixed('door') ? parts[2] : parts[0]) || 'open';
  } else if (id === 'profession-65') {
    opts.action = text || 'borrow';
  } else if (id === 'profession-68') {
    if (!prefixed('monster')) fail('Salesperson requires monster:<id>');
    opts.monsterId = parts[1];
  } else if (id === 'profession-72') {
    if (!prefixed('items') || !parts[2]) fail('Consultant requires items:<itemIdA>:<itemIdB>');
    opts.itemIdA = parts[1];
    opts.itemIdB = parts[2];
  } else if (id === 'profession-73' || id === 'profession-74') {
    if (prefixed('anchor')) opts.decoyNodeRole = parts[1];
    else if (text) fail('Influencer decoy takes anchor:<nodeRole> or no target');
  } else if (id === 'profession-78') {
    if (prefixed('question')) opts.questionId = parts[1];
    else if (text) opts.questionId = text;
  } else {
    fail('This profession has no active ability');
  }

  return activateAbility(rt, actorId, opts);
}

// ---------- Checkpoint Validation / Pack / Unpack ----------

function validateState(data, ctx = null) {
  assertSafeTree(data);
  assertExactKeys(data, STORE_KEYS, 'professionWave6a store');
  if (data.version !== 1) fail('Unsupported professionWave6a store version');
  const knownPlayers = isPlainObject(ctx?.state?.players) ? ctx.state.players : null;
  const knownMonsters = isPlainObject(ctx?.state?.monsters) ? ctx.state.monsters : null;
  const assertKnownActor = (actorId, label) => {
    assertId(actorId, label, 40);
    if (knownPlayers && !Object.hasOwn(knownPlayers, actorId)) fail(`Unknown ${label}: ${actorId}`);
  };
  const assertKnownMonster = (monsterId, label) => {
    assertId(monsterId, label);
    if (knownMonsters && !Object.hasOwn(knownMonsters, monsterId)) fail(`Unknown ${label}: ${monsterId}`);
  };
  const assertTime = (value, label) => assertSafeInt(value, 0, Number.MAX_SAFE_INTEGER, label);
  const assertBool = (value, label) => { if (typeof value !== 'boolean') fail(`Invalid ${label}: boolean required`); };

  for (const mapKey of MAP_KEYS) {
    const withRound = mapKey === 'usesByRound';
    const map = data[mapKey];
    if (!isPlainObject(map)) fail(`Invalid ${mapKey}`);
    const entries = Object.entries(map);
    if (entries.length > MAX_USE_KEYS) fail(`${mapKey} exceeds entry limit`);
    for (const [k, v] of entries) {
      assertId(k, `${mapKey} key`, 200);
      const parsed = parseUseKey(k, withRound);
      assertKnownActor(parsed.actorId, `${mapKey} actor`);
      if (!(withRound ? ROUND_ACTIONS : HAUNT_ACTIONS).has(parsed.action)) fail(`Unknown ${mapKey} action: ${parsed.action}`);
      if (withRound) assertId(parsed.roundKey, `${mapKey} roundKey`, 120);
      assertSafeInt(v, 0, withRound ? MAX_ROUND_USES : MAX_HAUNT_USES, `${mapKey}[${k}]`);
    }
  }

  const checkArray = (key, maxLen, keys, itemFn) => {
    const arr = data[key];
    if (!Array.isArray(arr) || arr.length > maxLen) fail(`Invalid ${key} list`);
    for (const entry of arr) {
      assertExactKeys(entry, keys, key);
      itemFn(entry);
    }
  };
  const assertUnique = (key, field) => {
    const seen = new Set();
    for (const x of data[key]) {
      if (seen.has(x[field])) fail(`Duplicate ${field} in ${key}`);
      seen.add(x[field]);
    }
  };

  checkArray('calmWindows', 32, ['actorId', 'roundKey', 'expiresAt', 'tier'], x => {
    assertKnownActor(x.actorId, 'calmWindow.actorId');
    assertId(x.roundKey, 'calmWindow.roundKey', 120);
    assertTime(x.expiresAt, 'calmWindow.expiresAt');
    assertTier(x.tier, 'calmWindow.tier');
  });

  checkArray('tameFollowers', 32, ['actorId', 'monsterId', 'tamedAt'], x => {
    assertKnownActor(x.actorId, 'tameFollower.actorId');
    assertKnownMonster(x.monsterId, 'tameFollower.monsterId');
    assertTime(x.tamedAt, 'tameFollower.tamedAt');
  });
  assertUnique('tameFollowers', 'monsterId');

  checkArray('testSubjects', MAX_LOG_LEN, ['subjectId', 'kind', 'real', 'nodeRole'], x => {
    assertId(x.subjectId, 'testSubject.subjectId');
    if (!TEST_KINDS.has(x.kind)) fail('Invalid testSubject.kind');
    assertBool(x.real, 'testSubject.real');
    if (x.nodeRole !== null) assertRole(x.nodeRole, 'testSubject.nodeRole');
  });

  checkArray('doorObjections', MAX_ARRAY_LEN, ['actorId', 'nodeRole', 'openedAt', 'noRelockUntil', 'opensBarricade', 'tier'], x => {
    assertKnownActor(x.actorId, 'doorObjection.actorId');
    assertRole(x.nodeRole, 'doorObjection.nodeRole');
    assertTime(x.openedAt, 'doorObjection.openedAt');
    assertTime(x.noRelockUntil, 'doorObjection.noRelockUntil');
    assertBool(x.opensBarricade, 'doorObjection.opensBarricade');
    assertTier(x.tier, 'doorObjection.tier');
    if (x.noRelockUntil - x.openedAt !== x.tier * 10000) fail('Invalid doorObjection no-relock window for tier');
    if (x.opensBarricade && x.tier < 2) fail('Invalid doorObjection.opensBarricade for tier < 2');
  });

  checkArray('loans', 32, ['actorId', 'roundKey', 'amount', 'borrowedAt', 'tier'], x => {
    assertKnownActor(x.actorId, 'loan.actorId');
    assertId(x.roundKey, 'loan.roundKey', 120);
    assertTier(x.tier, 'loan.tier');
    if (x.amount !== x.tier * 10) fail('Invalid loan.amount for tier');
    assertTime(x.borrowedAt, 'loan.borrowedAt');
  });
  assertUnique('loans', 'actorId');

  checkArray('hauntStartReveals', MAX_ARRAY_LEN, ['actorId', 'revealKind', 'refId', 'anchorKind', 'nodeRole', 'revealedAt'], x => {
    assertKnownActor(x.actorId, 'hauntStartReveal.actorId');
    assertId(x.refId, 'hauntStartReveal.refId');
    if (x.revealKind === 'anchor') {
      if (!HIDDEN_ANCHOR_KINDS.has(x.anchorKind)) fail('Invalid hauntStartReveal.anchorKind');
    } else if (x.revealKind === 'item') {
      if (x.anchorKind !== null) fail('Invalid hauntStartReveal.anchorKind for item reveal');
    } else {
      fail('Invalid hauntStartReveal.revealKind');
    }
    assertRole(x.nodeRole, 'hauntStartReveal.nodeRole');
    assertTime(x.revealedAt, 'hauntStartReveal.revealedAt');
  });

  checkArray('patrolReturns', MAX_ARRAY_LEN, ['actorId', 'monsterId', 'expiresAt', 'dropsTarget', 'tier'], x => {
    assertKnownActor(x.actorId, 'patrolReturn.actorId');
    assertKnownMonster(x.monsterId, 'patrolReturn.monsterId');
    assertTime(x.expiresAt, 'patrolReturn.expiresAt');
    assertBool(x.dropsTarget, 'patrolReturn.dropsTarget');
    assertTier(x.tier, 'patrolReturn.tier');
    if (x.dropsTarget !== (x.tier === 3)) fail('Invalid patrolReturn.dropsTarget for tier');
  });
  assertUnique('patrolReturns', 'monsterId');

  checkArray('monsterDecoys', MAX_ARRAY_LEN, ['actorId', 'monsterId', 'decoyNodeRole', 'expiresAt', 'source', 'losesTrail', 'tier'], x => {
    assertKnownActor(x.actorId, 'monsterDecoy.actorId');
    assertKnownMonster(x.monsterId, 'monsterDecoy.monsterId');
    assertRole(x.decoyNodeRole, 'monsterDecoy.decoyNodeRole');
    assertTime(x.expiresAt, 'monsterDecoy.expiresAt');
    if (!DECOY_SOURCES.has(x.source)) fail('Invalid monsterDecoy.source');
    assertBool(x.losesTrail, 'monsterDecoy.losesTrail');
    assertTier(x.tier, 'monsterDecoy.tier');
    if (x.source === 'profession-73' && (x.tier !== 3 || x.losesTrail)) fail('Invalid monsterDecoy for Influencer Under 10k');
    if (x.source === 'profession-74' && x.losesTrail !== (x.tier === 3)) fail('Invalid monsterDecoy.losesTrail for tier');
  });
  assertUnique('monsterDecoys', 'monsterId');

  checkArray('capturedNodeMarks', MAX_ARRAY_LEN, ['actorId', 'monsterId', 'nodeRole', 'expiresAt'], x => {
    assertKnownActor(x.actorId, 'capturedNodeMark.actorId');
    assertKnownMonster(x.monsterId, 'capturedNodeMark.monsterId');
    assertRole(x.nodeRole, 'capturedNodeMark.nodeRole');
    assertTime(x.expiresAt, 'capturedNodeMark.expiresAt');
  });

  if (!Array.isArray(data.directorItemRanking) || data.directorItemRanking.length > MAX_ARRAY_LEN) fail('Invalid directorItemRanking list');
  for (const typeId of data.directorItemRanking) assertId(typeId, 'directorItemRanking typeId');
  if (new Set(data.directorItemRanking).size !== data.directorItemRanking.length) fail('Duplicate typeId in directorItemRanking');

  checkArray('privateIntel', MAX_LOG_LEN, ['viewerId', 'kind', 'at', 'summary', 'data'], x => {
    assertKnownActor(x.viewerId, 'privateIntel.viewerId');
    if (!PRIVATE_INTEL_KINDS.has(x.kind)) fail('Invalid privateIntel.kind');
    assertTime(x.at, 'privateIntel.at');
    assertId(x.summary, 'privateIntel.summary', 240);
    if (!isPlainObject(x.data)) fail('Invalid privateIntel.data');
    if (x.kind === 'hiddenItemAnchor') assertId(x.data.itemId, 'privateIntel.data.itemId');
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
  if (!isPlainObject(opts)) fail('Unpack options must be a plain object');
  validateState(data);
  const restored = clone(data);
  rt.state[STORE_KEY] = restored;
  if (opts.suppressConsequences === true) {
    pruneExpired(rt, restored, now, true);
  } else {
    emitEvent(rt, 'wave6a-state-unpacked', null, { version: restored.version });
    if (rt.state.lifecycle === 'RUNNING') pruneExpired(rt, restored, now, false);
  }
  return rt.state[STORE_KEY];
}

// ---------- Per-Viewer Snapshot Redaction & Event Redaction ----------

function snapshot(rt, viewerId) {
  const empty = {
    reopenedDoors: [],
    activeDecoys: [],
    patrollingMonsterIds: [],
    tameFollowers: [],
    hauntStartReveals: [],
    animalCalmUntil: null,
    outstandingLoan: null,
    shopDiscount: 0,
    capturedNodeMarks: [],
    privateIntel: []
  };
  if (!rt?.state || rt.state.lifecycle !== 'RUNNING') return empty;
  const now = rt.now();
  const viewer = viewerId ? own(rt.state.players, viewerId) : null;
  const shopDiscount = viewer ? modifyShopPrice(rt, viewerId, Number.MAX_SAFE_INTEGER).discount : 0;
  const store = liveStore(rt);
  if (!store) return { ...empty, shopDiscount };
  const mine = x => Boolean(viewerId) && x.actorId === viewerId;
  const calm = store.calmWindows.find(w => mine(w) && now < w.expiresAt);

  return {
    // Public: what the whole party can see on the TV map / in the room.
    reopenedDoors: store.doorObjections.filter(d => now < d.noRelockUntil).map(d => ({
      nodeRole: d.nodeRole,
      noRelockUntil: d.noRelockUntil,
      opensBarricade: d.opensBarricade
    })),
    activeDecoys: store.monsterDecoys.filter(d => now < d.expiresAt).map(d => ({
      monsterId: d.monsterId,
      decoyNodeRole: d.decoyNodeRole,
      expiresAt: d.expiresAt,
      losesTrail: d.losesTrail
    })),
    patrollingMonsterIds: [...new Set([
      ...store.patrolReturns.filter(p => now < p.expiresAt).map(p => p.monsterId),
      ...store.monsterDecoys.filter(d => d.losesTrail && now < d.expiresAt).map(d => d.monsterId)
    ])].sort(),
    tameFollowers: store.tameFollowers.map(t => ({ monsterId: t.monsterId, leaderId: t.actorId })),
    hauntStartReveals: store.hauntStartReveals.map(r => ({
      revealKind: r.revealKind,
      refId: r.refId,
      anchorKind: r.anchorKind,
      nodeRole: r.nodeRole
    })),
    // Private: only the viewer's own entries.
    animalCalmUntil: calm ? calm.expiresAt : null,
    outstandingLoan: (() => {
      const loan = store.loans.find(mine);
      return loan ? { amount: loan.amount, roundKey: loan.roundKey, borrowedAt: loan.borrowedAt } : null;
    })(),
    shopDiscount,
    capturedNodeMarks: store.capturedNodeMarks.filter(m => mine(m) && now < m.expiresAt).map(m => ({
      monsterId: m.monsterId,
      nodeRole: m.nodeRole,
      expiresAt: m.expiresAt
    })),
    privateIntel: viewerId
      ? store.privateIntel
        .filter(x => x.viewerId === viewerId)
        .map(x => clone({ kind: x.kind, at: x.at, summary: x.summary, data: x.data }))
      : []
  };
}

function isPrivateEvent(event) {
  return Boolean(event && PRIVATE_EVENT_SET.has(event.type));
}

function redactEvent(event, viewerId) {
  if (!event) return null;
  if (PRIVATE_EVENT_SET.has(event.type)) {
    return viewerId && event.actor === viewerId ? event : null;
  }
  return event;
}

module.exports = {
  STORE_KEY,
  DATA,
  PROFESSIONS,
  PROFESSION_IDS,
  PRIVATE_EVENT_TYPES,
  YES_NO_QUESTIONS,
  ONE_WORD_QUESTIONS,
  SENTENCE_QUESTIONS,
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
  restoreInPlace,
  assertCanRelocate,
  // Trusted Director fixtures
  recordTestSubject,
  setDirectorItemRanking,
  // Passive & query hooks
  onSupportingMonsterApproach,
  isIgnoredBySupportingMonster,
  canSupportingMonsterTarget,
  isMonsterTame,
  tameFollowerLeader,
  modifyDodgeChance,
  onMonsterGrapple,
  modifyBarricadeHealth,
  modifyBarricadeHoldMs,
  evaluateCeoIncome,
  modifyNoiseRadius,
  modifyShopPrice,
  onShopPurchase,
  onPartyNightStart,
  outstandingLoan,
  onRoundEnd,
  onHauntStart,
  isDoorReopenedByObjection,
  canMonsterRelockDoor,
  isBarricadeOpenedByObjection,
  isMonsterOnPatrol,
  activeDecoyLureNode,
  onMonsterApproaching,
  onTeammateAboutToBeTargeted,
  onMonsterCaptured
};
