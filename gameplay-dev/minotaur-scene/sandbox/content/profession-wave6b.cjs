'use strict';

const C = new Proxy({}, { get(_, k) { return require('./catalog.cjs')[k]; } });

const STORE_KEY = 'professionWave6b';
const SOURCE_DOCUMENT = 'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md';
const EXPANSION_SOURCE_DOCUMENT = 'sim/part2/Build-Plan-Professions-Bodycam-Filter-20261111.md';
const MAX_ARRAY_LEN = 64;
const MAX_LOG_LEN = 128;
const MAX_USE_COUNT = 100;
const MAX_DEPTH = 20;
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

const STORE_KEYS = Object.freeze([
  'version',
  'usesByHaunt',
  'usesByRound',
  'captureVerdicts',
  'captureProofCredits',
  'storyboards',
  'patrolSchedules',
  'directorCues',
  'fakeAnchors',
  'itemGlows',
  'failedAttempts',
  'tauntBlocks',
  'misdirectionPings',
  'safetyNetTrackers',
  'swarmClears',
  'roomNests',
  'whistleRetargets',
  'enclosures',
  'privateIntel'
]);

const PRIVATE_EVENT_TYPES = Object.freeze([
  'wave6b-photographer-capture',
  'wave6b-filmmaker-storyboard',
  'wave6b-writer-draft-spotted',
  'wave6b-writer-true-clue',
  'wave6b-artist-item-glow',
  'wave6b-park-ranger-trail-signs'
]);
const PRIVATE_EVENT_SET = new Set(PRIVATE_EVENT_TYPES);

const PRIVATE_INTEL_KINDS = new Set([
  'captureRealFake',
  'storyboard',
  'plotTwistDraft',
  'plotTwistTrueClue',
  'trailSigns'
]);

const DIRECTOR_CUE_KINDS = new Set(['view', 'noise', 'clue']);
const FAKE_ANCHOR_KINDS = new Set(['door', 'wall', 'mirror']);
const ATTEMPT_KINDS = new Set(['attack', 'hold']);
const COOLDOWN_CATEGORIES = new Set(['spell', 'sound-instrument', 'catchphrase']);
const PACE_VALUES = new Set(['walking', 'running', 'stalking']);
const STEP_KINDS = new Set(['ritual', 'proof']);
const SOUND_INSTRUMENT_IDS = new Set(['D09', 'D39', 'D68', 'D92', 'D116', 'D177', 'D210', 'D281']);
const SOUND_INSTRUMENT_TAGS = new Set(['sound-instrument', 'instrument', 'bell', 'horn', 'drum', 'whistle']);

const DATA = {
  schema: 'profession-wave6b/1',
  wave: '6C',
  sourceDocument: SOURCE_DOCUMENT,
  expansionSourceDocument: EXPANSION_SOURCE_DOCUMENT,
  professions: [
    {
      id: 'profession-79',
      sourceId: 79,
      name: 'Photographer',
      effectName: 'Framed Shot',
      status: 'DEV wave6b slice; source-grounded T1-T3',
      effect: 'Every Capture shows whether the monster in frame is real or fake for 10s/20s/30s; T2+ room gains +10 Sanity; T3 counts as 1 Proof for ritual/banish haunts.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 79. Photographer',
        headingLine: 979,
        sha256: '618c55dd3fa5c22886b784b56219650c7536182fc46a4e5a2017ce5004313eb0'
      },
      hooks: ['activateAbility', 'onCapture', 'getActiveCaptureVerdicts', 'getCaptureProofCount', 'tick'],
      ability: {
        action: 'framedCapture',
        cadence: 'repeatable',
        targets: ['monster'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Framed Shot',
          sourceLine: 985,
          sourceText: 'every Capture (Volume DOWN) shows whether the monster in frame is real or a fake, for 10s.',
          status: 'implemented',
          requires: [],
          effects: {
            captureRealFakeSeconds: 10
          }
        },
        {
          tier: 2,
          effectName: 'Framed Shot',
          sourceLine: 985,
          sourceText: 'every Capture shows real vs fake for 20s, and your room gains +10 Sanity.',
          status: 'implemented',
          requires: [],
          effects: {
            captureRealFakeSeconds: 20,
            captureRoomSanity: 10
          }
        },
        {
          tier: 3,
          effectName: 'Framed Shot',
          sourceLine: 985,
          sourceText: 'every Capture shows real vs fake for 30s, your room gains +10 Sanity, and the Capture counts as one piece of Proof for ritual/banish haunts.',
          status: 'PENDING_DEPENDENCY',
          requires: ['ritual/banish Proof counter that accepts a Capture credit (captureCountsAsProof)'],
          effects: {
            captureRealFakeSeconds: 30,
            captureRoomSanity: 10,
            captureCountsAsProof: 1
          }
        }
      ]
    },
    {
      id: 'profession-80',
      sourceId: 80,
      name: 'Filmmaker',
      effectName: 'Storyboard the Haunt',
      status: 'DEV wave6b slice; source-grounded T1-T3',
      effect: 'At haunt start, Director shows anchor types in all 3 rooms; T2 previews monster next patrol node 10s ahead; T3 lists haunt win-condition steps on your phone.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 80. Filmmaker',
        headingLine: 987,
        sha256: '0b21165427617616c1a5c8d4e92dec423fd5019adab211c1ab383b81b61a5f30'
      },
      hooks: ['onHauntStart', 'recordMonsterPatrol', 'getFilmmakerStoryboard', 'tick'],
      ability: null,
      tiers: [
        {
          tier: 1,
          effectName: 'Storyboard the Haunt',
          sourceLine: 993,
          sourceText: 'at Haunt start, the Director shows you the anchor types in all 3 rooms (your shot list).',
          status: 'PENDING_DEPENDENCY',
          requires: ['haunt-start anchor-type reveal'],
          effects: {
            revealAnchorTypesRooms: 3
          }
        },
        {
          tier: 2,
          effectName: 'Storyboard the Haunt',
          sourceLine: 993,
          sourceText: "at Haunt start you see the rooms' anchors, and the monster's next patrol node is shown to you 10s before it moves there.",
          status: 'PENDING_DEPENDENCY',
          requires: ['haunt-start anchor-type reveal', 'monster patrol-node preview (T2-T3)'],
          effects: {
            revealAnchorTypesRooms: 3,
            patrolPreviewSeconds: 10
          }
        },
        {
          tier: 3,
          effectName: 'Storyboard the Haunt',
          sourceLine: 993,
          sourceText: "at Haunt start you see the rooms' anchors and the monster's next patrol node 10s ahead, and the haunt's win-condition steps are listed on your phone.",
          status: 'PENDING_DEPENDENCY',
          requires: [
            'haunt-start anchor-type reveal',
            'monster patrol-node preview (T2-T3)',
            'haunt win-condition steps on phone (T3)'
          ],
          effects: {
            revealAnchorTypesRooms: 3,
            patrolPreviewSeconds: 10,
            listsWinSteps: true
          }
        }
      ]
    },
    {
      id: 'profession-81',
      sourceId: 81,
      name: 'Musician',
      effectName: 'Encore',
      status: 'DEV wave6b slice; source-grounded T1-T3',
      effect: 'Any sound instrument you use (bell, horn, drum, whistle) lasts +10s/+20s/+30s longer; T3 grants +10 Sanity to your room when played.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 81. Musician',
        headingLine: 995,
        sha256: 'acfddb7e55ee01d93c09ba638fee731922e7361ba5ada154d8b2a3eb21496327'
      },
      hooks: ['modifySoundInstrumentDurationMs', 'onSoundInstrumentPlayed'],
      ability: null,
      tiers: [
        {
          tier: 1,
          effectName: 'Encore',
          sourceLine: 1001,
          sourceText: 'any sound instrument you use (bell, horn, drum, whistle) lasts 10s longer.',
          status: 'PENDING_DEPENDENCY',
          requires: ['sound-instrument duration hook'],
          effects: {
            soundInstrumentExtraSeconds: 10
          }
        },
        {
          tier: 2,
          effectName: 'Encore',
          sourceLine: 1001,
          sourceText: 'any sound instrument you use lasts 20s longer.',
          status: 'PENDING_DEPENDENCY',
          requires: ['sound-instrument duration hook'],
          effects: {
            soundInstrumentExtraSeconds: 20
          }
        },
        {
          tier: 3,
          effectName: 'Encore',
          sourceLine: 1001,
          sourceText: 'any sound instrument you use lasts 30s longer, and your room gains +10 Sanity when you play one.',
          status: 'PENDING_DEPENDENCY',
          requires: ['sound-instrument duration hook', 'instrument-use event for room sanity (T3)'],
          effects: {
            soundInstrumentExtraSeconds: 30,
            instrumentRoomSanity: 10
          }
        }
      ]
    },
    {
      id: 'profession-83',
      sourceId: 83,
      name: 'Writer',
      effectName: 'Plot Twist',
      status: 'DEV wave6b slice; source-grounded T1-T3',
      effect: 'Spot 1/2/3 false views, fake noises, or fake clues per round (marked "draft" by Director); T3 also reveals 1 true clue per round.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 83. Writer',
        headingLine: 1011,
        sha256: 'ddc5d5cb481f9e0c0edc1f86d7c4ff59706594c0283e79d48902803acac067f4'
      },
      hooks: ['activateAbility', 'recordDirectorCue'],
      ability: {
        action: 'plotTwist',
        cadence: 'round',
        targets: ['self'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Plot Twist',
          sourceLine: 1017,
          sourceText: 'you spot one false view, fake noise, or fake clue per round (the Director marks it "draft" for you).',
          status: 'PENDING_DEPENDENCY',
          requires: ['fake view/noise/clue marking by Director'],
          effects: {
            falseSpotsPerRound: 1,
            abilityUses: 1
          }
        },
        {
          tier: 2,
          effectName: 'Plot Twist',
          sourceLine: 1017,
          sourceText: 'you spot two false views, fake noises, or fake clues per round.',
          status: 'PENDING_DEPENDENCY',
          requires: ['fake view/noise/clue marking by Director'],
          effects: {
            falseSpotsPerRound: 2,
            abilityUses: 2
          }
        },
        {
          tier: 3,
          effectName: 'Plot Twist',
          sourceLine: 1017,
          sourceText: 'you spot three per round, and the Director also reveals one true clue per round.',
          status: 'PENDING_DEPENDENCY',
          requires: ['fake view/noise/clue marking by Director', 'true clue delivery (T3)'],
          effects: {
            falseSpotsPerRound: 3,
            abilityUses: 3,
            trueCluesPerRound: 1
          }
        }
      ]
    },
    {
      id: 'profession-84',
      sourceId: 84,
      name: 'Artist',
      effectName: 'Color Code',
      status: 'DEV wave6b slice; source-grounded T1-T3',
      effect: 'Fake anchors show a red outline to you; T2 real items glow 10s when you enter a room; T3 marks monster weak point in gold for your whole party.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 84. Artist',
        headingLine: 1019,
        sha256: '0608923558e3cb1d51122408fe3d6b46fb839b92ed0d7012ccbf1748c0656e42'
      },
      hooks: ['registerFakeAnchor', 'onRoomEntered', 'getVisibleFakeAnchors', 'getGlowingItems', 'isMonsterWeakPointMarkedGold', 'tick'],
      ability: null,
      tiers: [
        {
          tier: 1,
          effectName: 'Color Code',
          sourceLine: 1025,
          sourceText: 'fake anchors (fake doors, fake walls, fake mirrors) show a red outline to you.',
          status: 'PENDING_DEPENDENCY',
          requires: ['fake-anchor outline render'],
          effects: {
            fakeAnchorOutline: 'red'
          }
        },
        {
          tier: 2,
          effectName: 'Color Code',
          sourceLine: 1025,
          sourceText: 'fake anchors show red to you, and real items glow for 10s when you enter a room.',
          status: 'PENDING_DEPENDENCY',
          requires: ['fake-anchor outline render', 'item glow on room entry (T2-T3)'],
          effects: {
            fakeAnchorOutline: 'red',
            itemGlowSeconds: 10
          }
        },
        {
          tier: 3,
          effectName: 'Color Code',
          sourceLine: 1025,
          sourceText: "fake anchors show red, real items glow for 10s, and the monster's weak point is marked in gold for your whole party.",
          status: 'PENDING_DEPENDENCY',
          requires: [
            'fake-anchor outline render',
            'item glow on room entry (T2-T3)',
            'monster weak-point marker for party (T3)'
          ],
          effects: {
            fakeAnchorOutline: 'red',
            itemGlowSeconds: 10,
            weakPointMarkGold: true
          }
        }
      ]
    },
    {
      id: 'profession-85',
      sourceId: 85,
      name: 'Graphic Designer',
      effectName: 'Client Revisions',
      status: 'DEV wave6b slice; source-grounded T1-T3',
      effect: 'Re-roll 1/2/3 failed attacks or holds per haunt (same target, new roll).',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 85. Graphic Designer',
        headingLine: 1027,
        sha256: 'f5fdc098055686156c5dfb87faa9552d302a3cd15265910c421ce2f2f265311c'
      },
      hooks: ['activateAbility', 'recordFailedAttempt'],
      ability: {
        action: 'clientRevision',
        cadence: 'haunt',
        targets: ['self'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Client Revisions',
          sourceLine: 1033,
          sourceText: 'once per haunt, re-roll one failed attack or hold (same target, new roll).',
          status: 'PENDING_DEPENDENCY',
          requires: ['failed attack/hold re-roll hook'],
          effects: {
            rerollsPerHaunt: 1,
            abilityUses: 1
          }
        },
        {
          tier: 2,
          effectName: 'Client Revisions',
          sourceLine: 1033,
          sourceText: 'twice per haunt, re-roll one failed attack or hold.',
          status: 'PENDING_DEPENDENCY',
          requires: ['failed attack/hold re-roll hook'],
          effects: {
            rerollsPerHaunt: 2,
            abilityUses: 2
          }
        },
        {
          tier: 3,
          effectName: 'Client Revisions',
          sourceLine: 1033,
          sourceText: 'three times per haunt, re-roll one failed attack or hold.',
          status: 'PENDING_DEPENDENCY',
          requires: ['failed attack/hold re-roll hook'],
          effects: {
            rerollsPerHaunt: 3,
            abilityUses: 3
          }
        }
      ]
    },
    {
      id: 'profession-86',
      sourceId: 86,
      name: 'Comedian',
      effectName: 'Punchline',
      status: 'DEV wave6b slice; source-grounded T1-T3',
      effect: 'After any scare in your room, everyone in the room recovers +10/+20/+30 Sanity; T3 makes the monster\'s next taunt fail outright.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 86. Comedian',
        headingLine: 1035,
        sha256: '0d63823aced69186449fe28f94d8996355534600adb8dfb0192ea4c0ea4b53d4'
      },
      hooks: ['onScareInRoom', 'consumeMonsterTauntFailure'],
      ability: null,
      tiers: [
        {
          tier: 1,
          effectName: 'Punchline',
          sourceLine: 1041,
          sourceText: 'after any scare in your room, everyone in the room recovers +10 Sanity (you crack the joke that breaks the tension).',
          status: 'implemented',
          requires: [],
          effects: {
            postScareRoomSanity: 10
          }
        },
        {
          tier: 2,
          effectName: 'Punchline',
          sourceLine: 1041,
          sourceText: 'after any scare in your room, everyone recovers +20 Sanity.',
          status: 'implemented',
          requires: [],
          effects: {
            postScareRoomSanity: 20
          }
        },
        {
          tier: 3,
          effectName: 'Punchline',
          sourceLine: 1041,
          sourceText: "after any scare in your room, everyone recovers +30 Sanity, and the monster's next taunt fails outright.",
          status: 'PENDING_DEPENDENCY',
          requires: ['monster taunt producer with a next-taunt-fails hook (nextTauntFails)'],
          effects: {
            postScareRoomSanity: 30,
            nextTauntFails: true
          }
        }
      ]
    },
    {
      id: 'profession-87',
      sourceId: 87,
      name: 'Magician',
      effectName: 'Misdirection',
      status: 'DEV wave6b slice; source-grounded T1-T3',
      effect: 'Send 1/2/3 fake noise pings per round to a distant node so the monster investigates the wrong room.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 87. Magician',
        headingLine: 1043,
        sha256: '2334fe087b0c70348de15f9d7be8eb332ec90ecdc0ca1eeb703f29ac183011a9'
      },
      hooks: ['activateAbility'],
      ability: {
        action: 'misdirectionPing',
        cadence: 'round',
        targets: ['anchor'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Misdirection',
          sourceLine: 1049,
          sourceText: 'once per round, send a fake noise ping to a distant node (the monster investigates the wrong room).',
          status: 'PENDING_DEPENDENCY',
          requires: ['fake noise ping to distant node', 'monster investigate-node hook'],
          effects: {
            fakeNoisePingsPerRound: 1,
            abilityUses: 1
          }
        },
        {
          tier: 2,
          effectName: 'Misdirection',
          sourceLine: 1049,
          sourceText: 'twice per round, send a fake noise ping to a distant node.',
          status: 'PENDING_DEPENDENCY',
          requires: ['fake noise ping to distant node', 'monster investigate-node hook'],
          effects: {
            fakeNoisePingsPerRound: 2,
            abilityUses: 2
          }
        },
        {
          tier: 3,
          effectName: 'Misdirection',
          sourceLine: 1049,
          sourceText: 'three times per round, send a fake noise ping to a distant node.',
          status: 'PENDING_DEPENDENCY',
          requires: ['fake noise ping to distant node', 'monster investigate-node hook'],
          effects: {
            fakeNoisePingsPerRound: 3,
            abilityUses: 3
          }
        }
      ]
    },
    {
      id: 'profession-88',
      sourceId: 88,
      name: 'DJ',
      effectName: 'Tempo',
      status: 'DEV wave6b slice; source-grounded T1-T3',
      effect: 'Your spell, sound-instrument, and catchphrase cooldowns are 10s/20s/30s shorter (never below 10s).',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 88. DJ',
        headingLine: 1051,
        sha256: 'e01a2815c877c29341fc1cc008ef653ac9b1f36e4bde46b6b831cfdb0312e902'
      },
      hooks: ['modifyCooldownMs'],
      ability: null,
      tiers: [
        {
          tier: 1,
          effectName: 'Tempo',
          sourceLine: 1057,
          sourceText: 'your spell, sound-instrument, and catchphrase cooldowns are 10s shorter (never below 10s).',
          status: 'PENDING_DEPENDENCY',
          requires: ['spell/instrument/catchphrase cooldown hook'],
          effects: {
            cooldownReductionSeconds: 10,
            cooldownFloorSeconds: 10
          }
        },
        {
          tier: 2,
          effectName: 'Tempo',
          sourceLine: 1057,
          sourceText: 'your spell, sound-instrument, and catchphrase cooldowns are 20s shorter (never below 10s).',
          status: 'PENDING_DEPENDENCY',
          requires: ['spell/instrument/catchphrase cooldown hook'],
          effects: {
            cooldownReductionSeconds: 20,
            cooldownFloorSeconds: 10
          }
        },
        {
          tier: 3,
          effectName: 'Tempo',
          sourceLine: 1057,
          sourceText: 'your spell, sound-instrument, and catchphrase cooldowns are 30s shorter (never below 10s).',
          status: 'PENDING_DEPENDENCY',
          requires: ['spell/instrument/catchphrase cooldown hook'],
          effects: {
            cooldownReductionSeconds: 30,
            cooldownFloorSeconds: 10
          }
        }
      ]
    },
    {
      id: 'profession-89',
      sourceId: 89,
      name: 'Teacher',
      effectName: 'Class Is In Session',
      status: 'DEV wave6b slice; source-grounded T1-T3',
      effect: 'Completing a ritual or proof step grants every teammate in your room +10/+20/+30 Sanity (and +10 Health at T3).',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 89. Teacher',
        headingLine: 1059,
        sha256: '47ba604183c4d50c13f9c76b0e2daf755c9e8a341aab1aa80180010b84baa393'
      },
      hooks: ['onRitualOrProofStepCompleted'],
      ability: null,
      tiers: [
        {
          tier: 1,
          effectName: 'Class Is In Session',
          sourceLine: 1065,
          sourceText: 'every time you complete a ritual or proof step, every teammate in your room gains +10 Sanity (they learned something).',
          status: 'PENDING_DEPENDENCY',
          requires: ['ritual/proof step completion event', 'room teammate sanity grant'],
          effects: {
            stepRoomSanity: 10
          }
        },
        {
          tier: 2,
          effectName: 'Class Is In Session',
          sourceLine: 1065,
          sourceText: 'every ritual or proof step you complete gives every teammate in your room +20 Sanity.',
          status: 'PENDING_DEPENDENCY',
          requires: ['ritual/proof step completion event', 'room teammate sanity grant'],
          effects: {
            stepRoomSanity: 20
          }
        },
        {
          tier: 3,
          effectName: 'Class Is In Session',
          sourceLine: 1065,
          sourceText: 'every ritual or proof step you complete gives every teammate in your room +30 Sanity and +10 Health.',
          status: 'PENDING_DEPENDENCY',
          requires: [
            'ritual/proof step completion event',
            'room teammate sanity grant',
            'room teammate health grant (T3)'
          ],
          effects: {
            stepRoomSanity: 30,
            stepRoomHealth: 10
          }
        }
      ]
    },
    {
      id: 'profession-92',
      sourceId: 92,
      name: 'Social Worker',
      effectName: 'Safety Net',
      status: 'DEV wave6b slice; source-grounded T1-T3',
      effect: 'Any downed teammate in your room recovers +10/+20/+30 Health every 10s until revived; T3 also wakes them with +10 Sanity.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 92. Social Worker',
        headingLine: 1083,
        sha256: '53a16f0581a6f2d59fe8c99aaa268b858a6f138d1f73560618fd52553b471063'
      },
      hooks: ['tick', 'onTeammateRevived', 'getSafetyNetWakeSanity'],
      ability: null,
      tiers: [
        {
          tier: 1,
          effectName: 'Safety Net',
          sourceLine: 1089,
          sourceText: 'any downed teammate in your room recovers +10 Health every 10s until revived.',
          status: 'PENDING_DEPENDENCY',
          requires: ['downed-teammate state and room tick hook'],
          effects: {
            downedHealthPerTick: 10,
            tickSeconds: 10
          }
        },
        {
          tier: 2,
          effectName: 'Safety Net',
          sourceLine: 1089,
          sourceText: 'any downed teammate in your room recovers +20 Health every 10s until revived.',
          status: 'PENDING_DEPENDENCY',
          requires: ['downed-teammate state and room tick hook'],
          effects: {
            downedHealthPerTick: 20,
            tickSeconds: 10
          }
        },
        {
          tier: 3,
          effectName: 'Safety Net',
          sourceLine: 1089,
          sourceText: 'any downed teammate in your room recovers +30 Health every 10s until revived, and wakes with +10 Sanity.',
          status: 'PENDING_DEPENDENCY',
          requires: ['downed-teammate state and room tick hook', 'downed wake sanity grant (T3)'],
          effects: {
            downedHealthPerTick: 30,
            tickSeconds: 10,
            wakeSanity: 10
          }
        }
      ]
    },
    {
      id: 'profession-96',
      sourceId: 96,
      name: 'Gamer',
      effectName: 'Quick Time',
      status: 'DEV wave6b slice; source-grounded T1-T3',
      effect: 'Dodge chance +10%/+20%/+30%; T3 makes the first monster attack that would hit you each haunt miss outright.',
      source: {
        file: SOURCE_DOCUMENT,
        heading: '## 96. Gamer (pro / hardcore)',
        headingLine: 1115,
        sha256: '05d7ef99fb45d0008b0c05a08940874fd137b8e6ad05a543263503d6ba50727d'
      },
      hooks: ['modifyDodgeChance', 'consumeFirstMonsterAttackMiss'],
      ability: null,
      tiers: [
        {
          tier: 1,
          effectName: 'Quick Time',
          sourceLine: 1121,
          sourceText: 'your dodge chance is +10% (fast reflexes, you saw the telegraph).',
          status: 'PENDING_DEPENDENCY',
          requires: ['dodge-chance stat and monster attack resolution hook'],
          effects: {
            dodgeChanceBonus: 0.1,
            dodgeChancePoints: 10
          }
        },
        {
          tier: 2,
          effectName: 'Quick Time',
          sourceLine: 1121,
          sourceText: 'your dodge chance is +20%.',
          status: 'PENDING_DEPENDENCY',
          requires: ['dodge-chance stat and monster attack resolution hook'],
          effects: {
            dodgeChanceBonus: 0.2,
            dodgeChancePoints: 20
          }
        },
        {
          tier: 3,
          effectName: 'Quick Time',
          sourceLine: 1121,
          sourceText: 'your dodge chance is +30%, and the first monster attack that would hit you each haunt misses outright.',
          status: 'PENDING_DEPENDENCY',
          requires: ['dodge-chance stat and monster attack resolution hook', 'first-attack auto-miss (T3)'],
          effects: {
            dodgeChanceBonus: 0.3,
            dodgeChancePoints: 30,
            firstMonsterAttackMisses: true
          }
        }
      ]
    },
    {
      id: 'profession-101',
      sourceId: 101,
      name: 'Exterminator',
      effectName: 'Bug Spray',
      proposedExpansion: true,
      status: 'DEV wave6b expansion slice (PROPOSED); source-grounded T1-T3',
      effect: 'Spray your room 1/2/3 times per haunt so swarm leaves for 10s/20s/30s; T3 destroys one nest anchor in your room if present.',
      source: {
        file: EXPANSION_SOURCE_DOCUMENT,
        heading: '#### 101. Exterminator — C103 — "Knows What\'s In The Walls"',
        headingLine: 45,
        sha256: null
      },
      hooks: ['activateAbility', 'isSwarmClearedFromRoom', 'registerRoomNest', 'getActiveNests', 'tick'],
      ability: {
        action: 'bugSpray',
        cadence: 'haunt',
        targets: ['anchor:self'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Bug Spray',
          sourceLine: 46,
          sourceText: 'Bug Spray — spray your room, swarm leaves 10s (T1, 1×/haunt).',
          status: 'PENDING_DEPENDENCY',
          requires: ['Swarm state/room and spray action are absent.'],
          effects: {
            swarmFleeSeconds: 10,
            usesPerHaunt: 1,
            abilityUses: 1
          }
        },
        {
          tier: 2,
          effectName: 'Bug Spray',
          sourceLine: 46,
          sourceText: 'Bug Spray — spray your room, swarm leaves 20s (T2, 2×/haunt).',
          status: 'PENDING_DEPENDENCY',
          requires: ['Swarm state/room and spray action are absent.'],
          effects: {
            swarmFleeSeconds: 20,
            usesPerHaunt: 2,
            abilityUses: 2
          }
        },
        {
          tier: 3,
          effectName: 'Bug Spray',
          sourceLine: 46,
          sourceText: 'Bug Spray — spray your room, swarm leaves 30s + one nest destroyed if present in your room (T3, 3×/haunt).',
          status: 'PENDING_DEPENDENCY',
          requires: ['Swarm state, nest anchors, and spray action are absent.'],
          effects: {
            swarmFleeSeconds: 30,
            usesPerHaunt: 3,
            abilityUses: 3,
            destroysNestInRoom: true
          }
        }
      ]
    },
    {
      id: 'profession-102',
      sourceId: 102,
      name: 'Lifeguard',
      effectName: 'Whistle Stop',
      proposedExpansion: true,
      status: 'DEV wave6b expansion slice (PROPOSED); source-grounded T1-T3',
      effect: 'Blow the whistle while a monster chases a teammate (1/2/3 per haunt) to force it to chase you for 10s/20s/30s; T3 rescued teammate gains +10 Sanity.',
      source: {
        file: EXPANSION_SOURCE_DOCUMENT,
        heading: '#### 102. Lifeguard — C104 — "On Duty"',
        headingLine: 71,
        sha256: null
      },
      hooks: ['activateAbility', 'getForcedMonsterTarget', 'tick'],
      ability: {
        action: 'whistleStop',
        cadence: 'haunt',
        targets: ['monster'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Whistle Stop',
          sourceLine: 72,
          sourceText: 'Whistle Stop — blow the whistle while the monster chases a teammate, it chases YOU for 10s (T1, 1×/haunt).',
          status: 'PENDING_DEPENDENCY',
          requires: ['Monster chase target/retarget state is absent.'],
          effects: {
            retargetSeconds: 10,
            usesPerHaunt: 1,
            abilityUses: 1
          }
        },
        {
          tier: 2,
          effectName: 'Whistle Stop',
          sourceLine: 72,
          sourceText: 'Whistle Stop — blow the whistle while the monster chases a teammate, it chases YOU for 20s (T2, 2×/haunt).',
          status: 'PENDING_DEPENDENCY',
          requires: ['Monster chase target/retarget state is absent.'],
          effects: {
            retargetSeconds: 20,
            usesPerHaunt: 2,
            abilityUses: 2
          }
        },
        {
          tier: 3,
          effectName: 'Whistle Stop',
          sourceLine: 72,
          sourceText: 'Whistle Stop — blow the whistle while the monster chases a teammate, it chases YOU for 30s + rescued teammate +10 Sanity (T3, 3×/haunt).',
          status: 'PENDING_DEPENDENCY',
          requires: ['Monster chase target/retarget state and rescue event are absent.'],
          effects: {
            retargetSeconds: 30,
            usesPerHaunt: 3,
            abilityUses: 3,
            rescuedTeammateSanity: 10
          }
        }
      ]
    },
    {
      id: 'profession-103',
      sourceId: 103,
      name: 'Zookeeper',
      effectName: 'Enclosure',
      proposedExpansion: true,
      status: 'DEV wave6b expansion slice (PROPOSED); source-grounded T1-T3',
      effect: 'Shut a supporting monster in its current room (1/2/3 per haunt) for 10s/20s/30s; T3 also prevents it from making noise.',
      source: {
        file: EXPANSION_SOURCE_DOCUMENT,
        heading: '#### 103. Zookeeper — C105 — "Enclosure"',
        headingLine: 97,
        sha256: null
      },
      hooks: ['activateAbility', 'isSupportingMonsterContained', 'canMonsterLeaveNode', 'isMonsterSilenced', 'tick'],
      ability: {
        action: 'enclosureContain',
        cadence: 'haunt',
        targets: ['monster'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Enclosure',
          sourceLine: 98,
          sourceText: 'Enclosure — shut a supporting monster in the room it is in, it cannot leave for 10s (T1, 1×/haunt).',
          status: 'PENDING_DEPENDENCY',
          requires: ['Supporting monster room/door containment state is absent.'],
          effects: {
            containSeconds: 10,
            usesPerHaunt: 1,
            abilityUses: 1
          }
        },
        {
          tier: 2,
          effectName: 'Enclosure',
          sourceLine: 98,
          sourceText: 'Enclosure — shut a supporting monster in the room it is in, it cannot leave for 20s (T2, 2×/haunt).',
          status: 'PENDING_DEPENDENCY',
          requires: ['Supporting monster room/door containment state is absent.'],
          effects: {
            containSeconds: 20,
            usesPerHaunt: 2,
            abilityUses: 2
          }
        },
        {
          tier: 3,
          effectName: 'Enclosure',
          sourceLine: 98,
          sourceText: 'Enclosure — shut a supporting monster in the room it is in, it cannot leave for 30s + it cannot make noise (T3, 3×/haunt).',
          status: 'PENDING_DEPENDENCY',
          requires: ['Supporting monster containment and noise state are absent.'],
          effects: {
            containSeconds: 30,
            usesPerHaunt: 3,
            abilityUses: 3,
            silencesMonster: true
          }
        }
      ]
    },
    {
      id: 'profession-104',
      sourceId: 104,
      name: 'Park Ranger',
      effectName: 'Trail Signs',
      proposedExpansion: true,
      status: 'DEV wave6b expansion slice (PROPOSED); source-grounded T1-T3',
      effect: 'Ask the Director which room the monster will enter next (1/2/3 per round); T2 adds pace; T3 adds 10s early warning.',
      source: {
        file: EXPANSION_SOURCE_DOCUMENT,
        heading: '#### 104. Park Ranger — C106 — "Trail Signs"',
        headingLine: 124,
        sha256: null
      },
      hooks: ['activateAbility', 'getTrailEarlyWarnings'],
      ability: {
        action: 'trailSigns',
        cadence: 'round',
        targets: ['monster'],
        minTier: 1
      },
      tiers: [
        {
          tier: 1,
          effectName: 'Trail Signs',
          sourceLine: 125,
          sourceText: 'Trail Signs — ask the Director which room the monster will enter next (T1, 1×/round).',
          status: 'PENDING_DEPENDENCY',
          requires: ['Director monster next-room prediction and round boundaries are absent.'],
          effects: {
            predictionsPerRound: 1,
            abilityUses: 1
          }
        },
        {
          tier: 2,
          effectName: 'Trail Signs',
          sourceLine: 125,
          sourceText: 'Trail Signs — ask the Director which room the monster will enter next + pace (T2, 2×/round).',
          status: 'PENDING_DEPENDENCY',
          requires: ['Director monster next-room prediction, round boundaries, and pace state are absent.'],
          effects: {
            predictionsPerRound: 2,
            abilityUses: 2,
            paceBonus: true
          }
        },
        {
          tier: 3,
          effectName: 'Trail Signs',
          sourceLine: 125,
          sourceText: 'Trail Signs — ask the Director which room the monster will enter next + pace + 10s early warning (T3, 3×/round).',
          status: 'PENDING_DEPENDENCY',
          requires: ['Director monster next-room prediction, round boundaries, and warning event are absent.'],
          effects: {
            predictionsPerRound: 3,
            abilityUses: 3,
            paceBonus: true,
            warningSeconds: 10
          }
        }
      ]
    },
    {
      id: 'profession-105',
      sourceId: 105,
      name: 'Pawn Shop Owner',
      effectName: 'We Buy Anything',
      proposedExpansion: true,
      status: 'DEV wave6b expansion slice (PROPOSED); source-grounded T1-T3',
      effect: 'Between rounds at the TV shop, pawned items sell for +10/+20/+30 coins on top of the locked pawn formula; T3 also pawns 1 spent item for 10 coins (no in-round merchant access).',
      source: {
        file: EXPANSION_SOURCE_DOCUMENT,
        heading: '#### 105. Pawn Shop Owner — C107 — "We Buy Anything"',
        headingLine: 151,
        sha256: null
      },
      hooks: ['modifyPawnSaleCoins', 'pawnSpentItem', 'hasInRoundMerchantAccess'],
      ability: null,
      tiers: [
        {
          tier: 1,
          effectName: 'We Buy Anything',
          sourceLine: 152,
          sourceText: 'We Buy Anything — pawned items sell for +10 coins on top of the locked pawn formula (T1).',
          status: 'PENDING_DEPENDENCY',
          requires: ['TV shop pawning transaction is absent.'],
          effects: {
            pawnBonusCoins: 10
          }
        },
        {
          tier: 2,
          effectName: 'We Buy Anything',
          sourceLine: 152,
          sourceText: 'We Buy Anything — pawned items sell for +20 coins on top of the locked pawn formula (T2).',
          status: 'PENDING_DEPENDENCY',
          requires: ['TV shop pawning transaction is absent.'],
          effects: {
            pawnBonusCoins: 20
          }
        },
        {
          tier: 3,
          effectName: 'We Buy Anything',
          sourceLine: 152,
          sourceText: 'We Buy Anything — pawned items sell for +30 coins + one spent item pawned for 10 coins on top of the locked pawn formula (T3).',
          status: 'PENDING_DEPENDENCY',
          requires: [
            'TV shop pawning transaction is absent.',
            'rider interaction with locked spent-item pawn formula needs source reconciliation.'
          ],
          effects: {
            pawnBonusCoins: 30,
            spentItemPawnCoins: 10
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
    captureVerdicts: [],
    captureProofCredits: {},
    storyboards: {},
    patrolSchedules: [],
    directorCues: [],
    fakeAnchors: [],
    itemGlows: [],
    failedAttempts: [],
    tauntBlocks: [],
    misdirectionPings: [],
    safetyNetTrackers: [],
    swarmClears: [],
    roomNests: [],
    whistleRetargets: [],
    enclosures: [],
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

function restoreInPlace(target, snapshotObj) {
  if (!target || typeof target !== 'object' || !snapshotObj || typeof snapshotObj !== 'object') return;
  for (const key of Object.keys(target)) {
    if (!Object.hasOwn(snapshotObj, key)) delete target[key];
  }
  for (const [key, val] of Object.entries(snapshotObj)) {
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
    ...(p.proposedExpansion ? { proposedExpansion: true } : {}),
    wave6bProfession: true,
    wave6b: true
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
  for (const mapKey of ['usesByHaunt', 'usesByRound', 'captureProofCredits', 'storyboards']) {
    if (!isPlainObject(s[mapKey])) s[mapKey] = {};
  }
  for (const listKey of [
    'captureVerdicts', 'patrolSchedules', 'directorCues', 'fakeAnchors', 'itemGlows',
    'failedAttempts', 'tauntBlocks', 'misdirectionPings', 'safetyNetTrackers',
    'swarmClears', 'roomNests', 'whistleRetargets', 'enclosures', 'privateIntel'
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

function pushPrivateIntel(store, entry) {
  if (store.privateIntel.length >= MAX_LOG_LEN) store.privateIntel.shift();
  store.privateIntel.push(entry);
}

function isSupportingMonster(monster) {
  if (!monster) return false;
  return monster.kind === 'swarm-weakling' || monster.kind === 'supporting';
}

function isSwarmMonster(monster) {
  if (!monster) return false;
  if (monster.kind === 'swarm-weakling') return true;
  if (typeof monster.species === 'string' && monster.species.toLowerCase().includes('swarm')) return true;
  if (Array.isArray(monster.tags) && monster.tags.some(t => String(t).toLowerCase() === 'swarm')) return true;
  return false;
}

function isMonsterFake(monster) {
  if (!monster) return false;
  return monster.fake === true
    || monster.isFake === true
    || monster.illusion === true
    || monster.kind === 'fake'
    || monster.kind === 'illusion';
}

function pruneExpired(rt, store, now, suppressConsequences = false) {
  let removed = 0;

  const nextVerdicts = store.captureVerdicts.filter(x => now < x.expiresAt);
  removed += store.captureVerdicts.length - nextVerdicts.length;
  store.captureVerdicts = nextVerdicts;

  const nextPatrols = store.patrolSchedules.filter(x => now < x.movesAt);
  removed += store.patrolSchedules.length - nextPatrols.length;
  store.patrolSchedules = nextPatrols;

  const nextGlows = store.itemGlows.filter(x => now < x.expiresAt);
  removed += store.itemGlows.length - nextGlows.length;
  store.itemGlows = nextGlows;

  const nextSwarmClears = [];
  for (const sc of store.swarmClears) {
    if (now >= sc.expiresAt) {
      removed++;
      if (!suppressConsequences) {
        emitEvent(rt, 'wave6b-exterminator-bug-spray-expired', sc.actorId, {
          nodeRole: sc.nodeRole
        });
      }
    } else {
      nextSwarmClears.push(sc);
    }
  }
  store.swarmClears = nextSwarmClears;

  const nextWhistles = [];
  for (const w of store.whistleRetargets) {
    if (now >= w.expiresAt) {
      removed++;
      if (!suppressConsequences) {
        emitEvent(rt, 'wave6b-lifeguard-whistle-expired', w.actorId, {
          monsterId: w.monsterId,
          rescuedTeammateId: w.rescuedTeammateId
        });
      }
    } else {
      nextWhistles.push(w);
    }
  }
  store.whistleRetargets = nextWhistles;

  const nextEnclosures = [];
  for (const enc of store.enclosures) {
    if (now >= enc.expiresAt) {
      removed++;
      if (!suppressConsequences) {
        emitEvent(rt, 'wave6b-zookeeper-enclosure-expired', enc.actorId, {
          monsterId: enc.monsterId,
          nodeRole: enc.nodeRole
        });
      }
    } else {
      nextEnclosures.push(enc);
    }
  }
  store.enclosures = nextEnclosures;

  return removed;
}

function advanceSafetyNet(rt, store, now) {
  const players = rt.state.players || {};
  const socialWorkers = [];
  for (const p of Object.values(players)) {
    if (!p || !p.connected || p.health <= 0) continue;
    const spec = getTierSpec(p);
    if (spec && spec.prof.id === 'profession-92') {
      socialWorkers.push({ actor: p, spec });
    }
  }

  // Prune trackers whose actor/target is no longer valid or no longer sharing the room
  const kept = [];
  for (const tracker of store.safetyNetTrackers) {
    const actor = players[tracker.actorId];
    const target = players[tracker.targetId];
    const spec = getTierSpec(actor);
    if (
      !actor || !actor.connected || actor.health <= 0 ||
      !spec || spec.prof.id !== 'profession-92' ||
      !target || !target.connected ||
      target.downed === false ||
      actor.nodeRole !== target.nodeRole
    ) {
      continue;
    }
    tracker.nodeRole = actor.nodeRole;
    tracker.tier = spec.tier;
    kept.push(tracker);
  }
  store.safetyNetTrackers = kept;

  // Register newly downed teammates sharing a room with a Social Worker
  for (const { actor, spec } of socialWorkers) {
    for (const target of Object.values(players)) {
      if (!target || target.id === actor.id || !target.connected) continue;
      if (target.nodeRole !== actor.nodeRole) continue;
      const isDowned = target.downed === true || target.health <= 0;
      if (!isDowned) continue;
      const existing = store.safetyNetTrackers.find(t => t.targetId === target.id);
      if (existing) {
        if (spec.tier > existing.tier) {
          existing.actorId = actor.id;
          existing.tier = spec.tier;
        }
        continue;
      }
      if (store.safetyNetTrackers.length < MAX_ARRAY_LEN) {
        store.safetyNetTrackers.push({
          actorId: actor.id,
          targetId: target.id,
          nodeRole: actor.nodeRole,
          lastTickAt: now,
          recoveredHealth: 0,
          tier: spec.tier
        });
      }
    }
  }

  // Apply 10s interval ticks
  let ticksApplied = 0;
  for (const tracker of store.safetyNetTrackers) {
    const actor = players[tracker.actorId];
    const target = players[tracker.targetId];
    const spec = getTierSpec(actor);
    if (!spec || !target) continue;
    const intervalMs = (spec.effects.tickSeconds || 10) * 1000;
    const elapsed = now - tracker.lastTickAt;
    if (elapsed >= intervalMs) {
      const steps = Math.floor(elapsed / intervalMs);
      const gain = steps * (spec.effects.downedHealthPerTick || 10);
      const before = target.health;
      target.health = Math.min(100, Math.max(0, target.health) + gain);
      const actualGain = target.health - before;
      tracker.recoveredHealth = Math.min(100, tracker.recoveredHealth + actualGain);
      tracker.lastTickAt += steps * intervalMs;
      ticksApplied += steps;
      emitEvent(rt, 'wave6b-social-worker-safety-net-tick', actor.id, {
        targetId: target.id,
        nodeRole: tracker.nodeRole,
        healthGain: actualGain,
        health: target.health,
        tier: spec.tier
      });
    }
  }
  return ticksApplied;
}

function tick(rt) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return 0;
  const hasSocialWorker = Object.values(rt.state.players || {}).some(
    p => p && p.connected && p.health > 0 && p.classId === 'profession-92'
  );
  let store = rt.state[STORE_KEY];
  if (!store) {
    if (!hasSocialWorker) return 0;
    const hasDowned = Object.values(rt.state.players || {}).some(
      p => p && p.connected && (p.downed === true || p.health <= 0)
    );
    if (!hasDowned) return 0;
    store = ensure(rt);
  }
  const removed = pruneExpired(rt, store, now, false);
  const netTicks = advanceSafetyNet(rt, store, now);
  return removed + netTicks;
}

// ---------- Passive & Query Helpers ----------

// profession-79 Photographer
function getActiveCaptureVerdicts(rt, viewerId) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING' || !viewerId) return [];
  const now = rt.now();
  return store.captureVerdicts
    .filter(v => v.viewerId === viewerId && now < v.expiresAt)
    .map(v => ({ ...v }));
}

function getCaptureProofCount(rt, actorId) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || !actorId) return 0;
  return store.captureProofCredits[actorId] || 0;
}

function onCapture(rt, actorId, opts = {}) {
  return activateAbility(rt, actorId, opts);
}

// profession-80 Filmmaker
function onHauntStart(rt, opts = {}) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  if (opts !== undefined && !isPlainObject(opts)) fail('onHauntStart options must be a plain object');

  const scenario = C.scenarios.find(s => s.id === rt.state.scenarioId);
  const roleMap = rt.state.objective?.roles || scenario?.roles || {};
  const derivedShotList = Array.isArray(opts.roomAnchors)
    ? opts.roomAnchors.slice(0, 3).map((entry, idx) => {
      if (!isPlainObject(entry)) fail('roomAnchors entry must be a plain object');
      const roomName = typeof entry.room === 'string' && entry.room.length > 0 ? entry.room.slice(0, 60) : `room-${idx + 1}`;
      const anchors = Array.isArray(entry.anchors) ? entry.anchors.map(a => String(a).slice(0, 60)).slice(0, 12) : [];
      return { room: roomName, anchors };
    })
    : (() => {
      const byNode = new Map();
      for (const [anchorName, role] of Object.entries(roleMap)) {
        if (!C.roles.includes(role)) continue;
        if (!byNode.has(role)) byNode.set(role, []);
        byNode.get(role).push(anchorName);
      }
      for (const role of C.roles) {
        if (byNode.size >= 3) break;
        if (!byNode.has(role)) byNode.set(role, ['room-anchor']);
      }
      return [...byNode.entries()].slice(0, 3).map(([room, anchors]) => ({ room, anchors }));
    })();

  const derivedWinSteps = Array.isArray(opts.winSteps)
    ? opts.winSteps.map(s => String(s).slice(0, 160)).slice(0, 8)
    : (scenario?.instructions
      ? [scenario.instructions.slice(0, 160)]
      : Object.entries(roleMap).map(([k, r]) => `Complete ${k} at ${r}`.slice(0, 160)).slice(0, 8));

  const store = ensure(rt);
  const revealed = [];
  for (const player of Object.values(rt.state.players || {})) {
    if (!player || !player.connected || player.health <= 0) continue;
    const spec = getTierSpec(player);
    if (!spec || spec.prof.id !== 'profession-80') continue;
    const winSteps = spec.effects.listsWinSteps ? [...derivedWinSteps] : null;
    const board = {
      actorId: player.id,
      shotList: clone(derivedShotList),
      winSteps,
      createdAt: now,
      tier: spec.tier
    };
    store.storyboards[player.id] = board;
    pushPrivateIntel(store, {
      viewerId: player.id,
      kind: 'storyboard',
      at: now,
      summary: `Storyboard ready (${derivedShotList.length} rooms${winSteps ? `, ${winSteps.length} win steps` : ''}).`,
      data: {
        roomsRevealed: derivedShotList.length,
        hasWinSteps: Boolean(winSteps)
      }
    });
    emitEvent(rt, 'wave6b-filmmaker-storyboard', player.id, {
      roomsRevealed: derivedShotList.length,
      winStepsCount: winSteps ? winSteps.length : 0,
      tier: spec.tier
    });
    revealed.push(clone(board));
  }
  return revealed;
}

function recordMonsterPatrol(rt, patrol = {}) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  if (!isPlainObject(patrol)) fail('Monster patrol entry must be a plain object');
  const monsterId = patrol.monsterId || Object.keys(rt.state.monsters || {})[0];
  assertId(monsterId, 'monsterId');
  const monster = rt.state.monsters?.[monsterId];
  if (!monster) fail('Unknown monster');
  const fromNodeRole = patrol.fromNodeRole || monster.nodeRole;
  assertRole(fromNodeRole, 'patrol fromNodeRole');
  const nextNodeRole = patrol.nextNodeRole || monster.nextNode;
  assertRole(nextNodeRole, 'patrol nextNodeRole');
  const movesAt = patrol.movesAt !== undefined ? patrol.movesAt : (patrol.inMs !== undefined ? now + patrol.inMs : null);
  assertSafeInt(movesAt, now + 1, Number.MAX_SAFE_INTEGER, 'patrol movesAt');
  const pace = patrol.pace !== undefined && patrol.pace !== null ? patrol.pace : 'walking';
  if (!PACE_VALUES.has(pace)) fail('Invalid monster pace: must be walking, running, or stalking');

  const store = ensure(rt);
  const record = { monsterId, fromNodeRole, nextNodeRole, movesAt, pace };
  const idx = store.patrolSchedules.findIndex(p => p.monsterId === monsterId);
  if (idx >= 0) store.patrolSchedules[idx] = record;
  else {
    if (store.patrolSchedules.length >= MAX_ARRAY_LEN) store.patrolSchedules.shift();
    store.patrolSchedules.push(record);
  }
  return { ...record };
}

function getFilmmakerStoryboard(rt, viewerId) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING' || !viewerId) return null;
  const viewer = rt.state.players?.[viewerId];
  const spec = getTierSpec(viewer);
  if (!spec || spec.prof.id !== 'profession-80' || !viewer.connected || viewer.health <= 0) return null;
  const now = rt.now();
  const board = store.storyboards[viewerId] || null;
  const previewMs = (spec.effects.patrolPreviewSeconds || 0) * 1000;
  const patrolPreviews = previewMs > 0
    ? store.patrolSchedules
      .filter(p => now < p.movesAt && (p.movesAt - now) <= previewMs)
      .map(p => ({ monsterId: p.monsterId, fromNodeRole: p.fromNodeRole, nextNodeRole: p.nextNodeRole, movesAt: p.movesAt }))
    : [];
  return {
    shotList: board ? clone(board.shotList) : [],
    patrolPreviews,
    winSteps: (spec.effects.listsWinSteps && board && board.winSteps) ? [...board.winSteps] : null
  };
}

// profession-81 Musician & profession-88 DJ helper
function isSoundInstrument(itemOrContext) {
  if (!itemOrContext) return false;
  if (itemOrContext.isSoundInstrument === true) return true;
  if (itemOrContext.category === 'sound-instrument' || itemOrContext.itemCategory === 'sound-instrument') return true;
  const tags = itemOrContext.tags || itemOrContext.itemType?.tags;
  if (Array.isArray(tags) && tags.some(t => SOUND_INSTRUMENT_TAGS.has(String(t).toLowerCase()))) return true;
  if (typeof itemOrContext.typeId === 'string') {
    if (SOUND_INSTRUMENT_IDS.has(itemOrContext.typeId)) return true;
    const def = C.itemDefinition(itemOrContext.typeId);
    if (def && /\b(bell|horn|drum|whistle)\b/i.test(def.name || '')) return true;
  }
  if (typeof itemOrContext.name === 'string' && /\b(bell|horn|drum|whistle)\b/i.test(itemOrContext.name)) {
    return true;
  }
  return false;
}

function modifySoundInstrumentDurationMs(rt, actorId, baseDurationMs, context = {}) {
  if (!Number.isFinite(baseDurationMs) || baseDurationMs < 0) {
    fail('Sound instrument duration must be a finite non-negative number');
  }
  requireRuntime(rt);
  const roundedBase = Math.round(baseDurationMs);
  if (rt.state.lifecycle !== 'RUNNING') return { baseMs: roundedBase, bonusMs: 0, totalMs: roundedBase };
  const actor = rt.state.players?.[actorId];
  const spec = getTierSpec(actor);
  if (!spec || spec.prof.id !== 'profession-81' || !actor.connected || actor.health <= 0) {
    return { baseMs: roundedBase, bonusMs: 0, totalMs: roundedBase };
  }
  if (!isSoundInstrument(context)) {
    return { baseMs: roundedBase, bonusMs: 0, totalMs: roundedBase };
  }
  const bonusMs = (spec.effects.soundInstrumentExtraSeconds || 0) * 1000;
  return { baseMs: roundedBase, bonusMs, totalMs: roundedBase + bonusMs };
}

function onSoundInstrumentPlayed(rt, actorId, context = {}) {
  requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') {
    return { triggered: false, bonusMs: 0, totalMs: 0, roomSanityDelta: 0, healedPlayerIds: [] };
  }
  const actor = rt.state.players?.[actorId];
  if (!actor || !actor.connected || actor.health <= 0) {
    return { triggered: false, bonusMs: 0, totalMs: 0, roomSanityDelta: 0, healedPlayerIds: [] };
  }
  const spec = getTierSpec(actor);
  if (!spec || spec.prof.id !== 'profession-81' || !isSoundInstrument(context)) {
    return { triggered: false, bonusMs: 0, totalMs: 0, roomSanityDelta: 0, healedPlayerIds: [] };
  }
  const baseDurationMs = context.baseDurationMs !== undefined ? context.baseDurationMs : 10000;
  const dur = modifySoundInstrumentDurationMs(rt, actorId, baseDurationMs, context);
  const roomSanityDelta = spec.effects.instrumentRoomSanity || 0;
  const healedPlayerIds = [];
  if (roomSanityDelta > 0) {
    for (const p of Object.values(rt.state.players || {})) {
      if (!p || !p.connected || p.health <= 0) continue;
      if (p.nodeRole !== actor.nodeRole) continue;
      p.sanity = Math.min(100, Math.max(0, p.sanity) + roomSanityDelta);
      healedPlayerIds.push(p.id);
    }
  }
  healedPlayerIds.sort();
  emitEvent(rt, 'wave6b-musician-encore', actorId, {
    nodeRole: actor.nodeRole,
    bonusMs: dur.bonusMs,
    totalMs: dur.totalMs,
    roomSanityDelta,
    healedPlayerIds
  });
  return {
    triggered: true,
    bonusMs: dur.bonusMs,
    totalMs: dur.totalMs,
    roomSanityDelta,
    healedPlayerIds
  };
}

// profession-83 Writer producer
function recordDirectorCue(rt, cue = {}) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  if (!isPlainObject(cue)) fail('Director cue must be a plain object');
  const cueId = cue.cueId || `cue-${now}-${(rt.state[STORE_KEY]?.directorCues?.length || 0) + 1}`;
  assertId(cueId, 'cueId');
  const cueKind = cue.cueKind || 'clue';
  if (!DIRECTOR_CUE_KINDS.has(cueKind)) fail('Invalid director cueKind: must be view, noise, or clue');
  if (typeof cue.fake !== 'boolean') fail('director cue.fake must be a boolean');
  const nodeRole = cue.nodeRole || 'hall';
  assertRole(nodeRole, 'directorCue.nodeRole');
  const text = typeof cue.text === 'string' && cue.text.trim().length > 0
    ? cue.text.trim().slice(0, 160)
    : `${cueKind} at ${nodeRole}`;
  const store = ensure(rt);
  if (store.directorCues.some(c => c.cueId === cueId)) fail('Duplicate director cueId');
  if (store.directorCues.length >= MAX_ARRAY_LEN) store.directorCues.shift();
  const record = { cueId, cueKind, fake: cue.fake, nodeRole, text, at: now, spottedBy: [] };
  store.directorCues.push(record);
  return clone(record);
}

// profession-84 Artist
function registerFakeAnchor(rt, anchor = {}) {
  requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  if (!isPlainObject(anchor)) fail('Fake anchor must be a plain object');
  assertId(anchor.anchorId, 'anchorId');
  const anchorKind = anchor.anchorKind || 'door';
  if (!FAKE_ANCHOR_KINDS.has(anchorKind)) fail('Invalid fake anchorKind: must be door, wall, or mirror');
  assertRole(anchor.nodeRole, 'fakeAnchor.nodeRole');
  const store = ensure(rt);
  if (store.fakeAnchors.some(a => a.anchorId === anchor.anchorId)) fail('Duplicate fake anchorId');
  if (store.fakeAnchors.length >= MAX_ARRAY_LEN) fail('Fake anchor storage capacity reached');
  const record = { anchorId: anchor.anchorId, anchorKind, nodeRole: anchor.nodeRole };
  store.fakeAnchors.push(record);
  return { ...record };
}

function onRoomEntered(rt, actorId, nodeRole = null) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return { glowingItemIds: [], expiresAt: null };
  const actor = rt.state.players?.[actorId];
  if (!actor || !actor.connected || actor.health <= 0) return { glowingItemIds: [], expiresAt: null };
  const role = nodeRole || actor.nodeRole;
  assertRole(role, 'entered nodeRole');
  const spec = getTierSpec(actor);
  if (!spec || spec.prof.id !== 'profession-84' || !spec.effects.itemGlowSeconds) {
    return { glowingItemIds: [], expiresAt: null };
  }
  const store = ensure(rt);
  const expiresAt = now + spec.effects.itemGlowSeconds * 1000;
  store.itemGlows = store.itemGlows.filter(g => !(g.viewerId === actorId && g.nodeRole === role));
  if (store.itemGlows.length >= MAX_ARRAY_LEN) store.itemGlows.shift();
  store.itemGlows.push({ viewerId: actorId, nodeRole: role, expiresAt });
  const glowingItemIds = Object.values(rt.state.items || {})
    .filter(it => !it.owner && !it.spent && it.nodeRole === role)
    .map(it => it.id)
    .sort();
  emitEvent(rt, 'wave6b-artist-item-glow', actorId, {
    nodeRole: role,
    glowingItemIds,
    expiresAt
  });
  return { glowingItemIds, expiresAt };
}

function getVisibleFakeAnchors(rt, viewerId) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING' || !viewerId) return [];
  const viewer = rt.state.players?.[viewerId];
  const spec = getTierSpec(viewer);
  if (!spec || spec.prof.id !== 'profession-84' || !viewer.connected || viewer.health <= 0) return [];
  return store.fakeAnchors.map(a => ({
    anchorId: a.anchorId,
    anchorKind: a.anchorKind,
    nodeRole: a.nodeRole,
    outline: spec.effects.fakeAnchorOutline || 'red'
  }));
}

function getGlowingItems(rt, viewerId) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING' || !viewerId) return [];
  const viewer = rt.state.players?.[viewerId];
  const spec = getTierSpec(viewer);
  if (!spec || spec.prof.id !== 'profession-84' || !spec.effects.itemGlowSeconds || !viewer.connected || viewer.health <= 0) {
    return [];
  }
  const now = rt.now();
  const activeRoles = new Set(
    store.itemGlows
      .filter(g => g.viewerId === viewerId && now < g.expiresAt)
      .map(g => g.nodeRole)
  );
  if (activeRoles.size === 0) return [];
  return Object.values(rt.state.items || {})
    .filter(it => !it.owner && !it.spent && activeRoles.has(it.nodeRole))
    .map(it => ({ itemId: it.id, typeId: it.typeId, nodeRole: it.nodeRole }))
    .sort((a, b) => a.itemId.localeCompare(b.itemId));
}

function isMonsterWeakPointMarkedGold(rt, monsterId = null) {
  if (!rt?.state || rt.state.lifecycle !== 'RUNNING') return false;
  if (monsterId !== null && !rt.state.monsters?.[monsterId]) return false;
  return Object.values(rt.state.players || {}).some(p => {
    if (!p || !p.connected || p.health <= 0) return false;
    const spec = getTierSpec(p);
    return Boolean(spec && spec.prof.id === 'profession-84' && spec.effects.weakPointMarkGold === true);
  });
}

// profession-85 Graphic Designer producer
function recordFailedAttempt(rt, actorId, attempt = {}) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  const actor = rt.state.players?.[actorId];
  if (!actor || !actor.connected) fail('Connected participant required');
  if (!isPlainObject(attempt)) fail('Failed attempt must be a plain object');
  const kind = attempt.kind || 'attack';
  if (!ATTEMPT_KINDS.has(kind)) fail('Failed attempt kind must be "attack" or "hold"');
  const targetId = attempt.targetId;
  assertId(targetId, 'attempt targetId');
  const nodeRole = attempt.nodeRole || actor.nodeRole;
  assertRole(nodeRole, 'attempt nodeRole');
  const store = ensure(rt);
  const attemptId = attempt.attemptId || `attempt-${actorId}-${now}-${store.failedAttempts.length + 1}`;
  assertId(attemptId, 'attemptId');
  if (store.failedAttempts.some(a => a.attemptId === attemptId)) fail('Duplicate attemptId');
  if (store.failedAttempts.length >= MAX_ARRAY_LEN) store.failedAttempts.shift();
  const record = { attemptId, actorId, kind, targetId, nodeRole, failedAt: now, rerolled: false };
  store.failedAttempts.push(record);
  return { ...record };
}

// profession-86 Comedian
function onScareInRoom(rt, nodeRole, opts = {}) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') {
    return { triggered: false, sanityRecovered: 0, healedPlayerIds: [], tauntBlockedMonsterId: null };
  }
  assertRole(nodeRole, 'scare nodeRole');
  const players = Object.values(rt.state.players || {});
  let bestComedian = null;
  for (const p of players) {
    if (!p || !p.connected || p.health <= 0 || p.nodeRole !== nodeRole) continue;
    const spec = getTierSpec(p);
    if (!spec || spec.prof.id !== 'profession-86') continue;
    if (!bestComedian || spec.tier > bestComedian.spec.tier) {
      bestComedian = { actor: p, spec };
    }
  }
  if (!bestComedian) {
    return { triggered: false, sanityRecovered: 0, healedPlayerIds: [], tauntBlockedMonsterId: null };
  }
  const sanityRecovered = bestComedian.spec.effects.postScareRoomSanity || 0;
  const healedPlayerIds = [];
  for (const p of players) {
    if (!p || !p.connected || p.health <= 0 || p.nodeRole !== nodeRole) continue;
    p.sanity = Math.min(100, Math.max(0, p.sanity) + sanityRecovered);
    healedPlayerIds.push(p.id);
  }
  healedPlayerIds.sort();

  let tauntBlockedMonsterId = null;
  if (bestComedian.spec.effects.nextTauntFails === true) {
    const store = ensure(rt);
    const candidateMonsterId = opts.monsterId !== undefined && opts.monsterId !== null
      ? opts.monsterId
      : (Object.keys(rt.state.monsters || {})[0] || null);
    if (candidateMonsterId !== null) {
      assertId(candidateMonsterId, 'monsterId');
      if (!rt.state.monsters?.[candidateMonsterId]) fail('Unknown monster');
    }
    if (store.tauntBlocks.length >= MAX_ARRAY_LEN) store.tauntBlocks.shift();
    store.tauntBlocks.push({
      actorId: bestComedian.actor.id,
      monsterId: candidateMonsterId,
      armedAt: now
    });
    tauntBlockedMonsterId = candidateMonsterId;
  }

  emitEvent(rt, 'wave6b-comedian-punchline', bestComedian.actor.id, {
    nodeRole,
    sanityRecovered,
    healedPlayerIds,
    tauntBlockedMonsterId
  });
  return {
    triggered: true,
    actorId: bestComedian.actor.id,
    sanityRecovered,
    healedPlayerIds,
    tauntBlockedMonsterId
  };
}

function consumeMonsterTauntFailure(rt, monsterId = null) {
  requireRuntime(rt);
  const store = rt.state[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return false;
  const idx = store.tauntBlocks.findIndex(b => b.monsterId === null || monsterId === null || b.monsterId === monsterId);
  if (idx < 0) return false;
  const [block] = store.tauntBlocks.splice(idx, 1);
  emitEvent(rt, 'wave6b-comedian-taunt-failed', block.actorId, {
    monsterId: monsterId || block.monsterId
  });
  return true;
}

// profession-88 DJ
function modifyCooldownMs(rt, actorId, baseCooldownMs, context = {}) {
  if (!Number.isFinite(baseCooldownMs) || baseCooldownMs < 0) {
    fail('Cooldown must be a finite non-negative number');
  }
  requireRuntime(rt);
  const roundedBase = Math.round(baseCooldownMs);
  if (rt.state.lifecycle !== 'RUNNING') {
    return { baseMs: roundedBase, reductionMs: 0, totalMs: roundedBase };
  }
  const actor = rt.state.players?.[actorId];
  const spec = getTierSpec(actor);
  if (!spec || spec.prof.id !== 'profession-88' || !actor.connected || actor.health <= 0) {
    return { baseMs: roundedBase, reductionMs: 0, totalMs: roundedBase };
  }
  const category = context?.category || null;
  const eligible = (typeof category === 'string' && COOLDOWN_CATEGORIES.has(category)) || isSoundInstrument(context);
  if (!eligible) {
    return { baseMs: roundedBase, reductionMs: 0, totalMs: roundedBase };
  }
  const floorMs = (spec.effects.cooldownFloorSeconds || 10) * 1000;
  if (roundedBase <= floorMs) {
    return { baseMs: roundedBase, reductionMs: 0, totalMs: roundedBase };
  }
  const maxReduction = (spec.effects.cooldownReductionSeconds || 0) * 1000;
  const totalMs = Math.max(floorMs, roundedBase - maxReduction);
  return { baseMs: roundedBase, reductionMs: roundedBase - totalMs, totalMs };
}

// profession-89 Teacher
function onRitualOrProofStepCompleted(rt, actorId, context = {}) {
  requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') {
    return { triggered: false, sanityDelta: 0, healthDelta: 0, affectedPlayerIds: [] };
  }
  const actor = rt.state.players?.[actorId];
  if (!actor || !actor.connected || actor.health <= 0) {
    return { triggered: false, sanityDelta: 0, healthDelta: 0, affectedPlayerIds: [] };
  }
  const spec = getTierSpec(actor);
  if (!spec || spec.prof.id !== 'profession-89') {
    return { triggered: false, sanityDelta: 0, healthDelta: 0, affectedPlayerIds: [] };
  }
  const stepKind = context?.stepKind || 'ritual';
  if (!STEP_KINDS.has(stepKind)) fail('stepKind must be "ritual" or "proof"');
  const sanityDelta = spec.effects.stepRoomSanity || 0;
  const healthDelta = spec.effects.stepRoomHealth || 0;
  const affectedPlayerIds = [];
  for (const p of Object.values(rt.state.players || {})) {
    if (!p || p.id === actorId || !p.connected || p.health <= 0) continue;
    if (p.nodeRole !== actor.nodeRole) continue;
    p.sanity = Math.min(100, Math.max(0, p.sanity) + sanityDelta);
    if (healthDelta > 0) {
      p.health = Math.min(100, Math.max(0, p.health) + healthDelta);
    }
    affectedPlayerIds.push(p.id);
  }
  affectedPlayerIds.sort();
  emitEvent(rt, 'wave6b-teacher-class-in-session', actorId, {
    nodeRole: actor.nodeRole,
    stepKind,
    sanityDelta,
    healthDelta,
    affectedPlayerIds
  });
  return { triggered: true, stepKind, sanityDelta, healthDelta, affectedPlayerIds };
}

// profession-92 Social Worker
function getSafetyNetWakeSanity(rt, targetId) {
  requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return 0;
  const target = rt.state.players?.[targetId];
  if (!target || !target.connected) return 0;
  const store = rt.state[STORE_KEY];
  if (store) {
    const tracker = store.safetyNetTrackers.find(t => t.targetId === targetId && t.tier === 3);
    if (tracker) {
      const actor = rt.state.players?.[tracker.actorId];
      if (actor && actor.connected && actor.health > 0 && actor.nodeRole === target.nodeRole) {
        return 10;
      }
    }
  }
  for (const p of Object.values(rt.state.players || {})) {
    if (!p || p.id === targetId || !p.connected || p.health <= 0 || p.nodeRole !== target.nodeRole) continue;
    const spec = getTierSpec(p);
    if (spec && spec.prof.id === 'profession-92' && spec.effects.wakeSanity) {
      return spec.effects.wakeSanity;
    }
  }
  return 0;
}

function onTeammateRevived(rt, targetId) {
  requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return { wakeSanityBonus: 0 };
  const target = rt.state.players?.[targetId];
  if (!target || !target.connected) return { wakeSanityBonus: 0 };
  const wakeSanityBonus = getSafetyNetWakeSanity(rt, targetId);
  if (wakeSanityBonus > 0) {
    target.sanity = Math.min(100, Math.max(0, target.sanity) + wakeSanityBonus);
  }
  const store = rt.state[STORE_KEY];
  if (store) {
    store.safetyNetTrackers = store.safetyNetTrackers.filter(t => t.targetId !== targetId);
  }
  if (wakeSanityBonus > 0) {
    emitEvent(rt, 'wave6b-social-worker-wake-sanity', null, {
      targetId,
      wakeSanityBonus,
      sanity: target.sanity
    });
  }
  return { wakeSanityBonus, sanity: target.sanity };
}

// profession-96 Gamer
function modifyDodgeChance(rt, actorId, baseDodge, context = {}) {
  if (!Number.isFinite(baseDodge) || baseDodge < 0) {
    fail('Base dodge chance must be a finite non-negative number');
  }
  requireRuntime(rt);
  const isUnit = context?.unit === true;
  const cap = isUnit ? 1 : 100;
  if (rt.state.lifecycle !== 'RUNNING') {
    return { base: baseDodge, bonus: 0, total: Math.min(cap, baseDodge) };
  }
  const actor = rt.state.players?.[actorId];
  const spec = getTierSpec(actor);
  if (!spec || spec.prof.id !== 'profession-96' || !actor.connected || actor.health <= 0) {
    return { base: baseDodge, bonus: 0, total: Math.min(cap, baseDodge) };
  }
  const bonus = isUnit ? (spec.effects.dodgeChanceBonus || 0) : (spec.effects.dodgeChancePoints || 0);
  const total = Math.min(cap, Number((baseDodge + bonus).toFixed(4)));
  return { base: baseDodge, bonus, total };
}

function consumeFirstMonsterAttackMiss(rt, actorId) {
  requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return { missedOutright: false, remainingAutoMisses: 0 };
  const actor = rt.state.players?.[actorId];
  const spec = getTierSpec(actor);
  if (!spec || spec.prof.id !== 'profession-96' || !spec.effects.firstMonsterAttackMisses || !actor.connected || actor.health <= 0) {
    return { missedOutright: false, remainingAutoMisses: 0 };
  }
  const store = ensure(rt);
  const key = `${actorId}:quickTimeAutoMiss`;
  const used = store.usesByHaunt[key] || 0;
  if (used >= 1) {
    return { missedOutright: false, remainingAutoMisses: 0 };
  }
  store.usesByHaunt[key] = 1;
  emitEvent(rt, 'wave6b-gamer-quick-time-miss', actorId, { uses: 1 });
  return { missedOutright: true, remainingAutoMisses: 0 };
}

// profession-101 Exterminator helpers
function registerRoomNest(rt, nest = {}) {
  requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  if (!isPlainObject(nest)) fail('Room nest must be a plain object');
  assertId(nest.nestId, 'nestId');
  assertRole(nest.nodeRole, 'nest.nodeRole');
  const store = ensure(rt);
  if (store.roomNests.some(n => n.nestId === nest.nestId)) fail('Duplicate nestId');
  if (store.roomNests.length >= MAX_ARRAY_LEN) fail('Room nests storage capacity reached');
  const record = { nestId: nest.nestId, nodeRole: nest.nodeRole, destroyed: false, destroyedBy: null, destroyedAt: null };
  store.roomNests.push(record);
  return { ...record };
}

function getActiveNests(rt, nodeRole = null) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return [];
  return store.roomNests
    .filter(n => !n.destroyed && (nodeRole === null || n.nodeRole === nodeRole))
    .map(n => ({ nestId: n.nestId, nodeRole: n.nodeRole }));
}

function isSwarmClearedFromRoom(rt, nodeRole) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return false;
  const now = rt.now();
  return store.swarmClears.some(sc => sc.nodeRole === nodeRole && now < sc.expiresAt);
}

// profession-102 Lifeguard helper
function getForcedMonsterTarget(rt, monsterId) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return null;
  const now = rt.now();
  const active = store.whistleRetargets.find(w => w.monsterId === monsterId && now < w.expiresAt);
  if (!active) return null;
  const lifeguard = rt.state.players?.[active.actorId];
  if (!lifeguard || !lifeguard.connected || lifeguard.health <= 0) return null;
  return active.actorId;
}

// profession-103 Zookeeper helpers
function isSupportingMonsterContained(rt, monsterId) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return false;
  const now = rt.now();
  return store.enclosures.some(enc => enc.monsterId === monsterId && now < enc.expiresAt);
}

function canMonsterLeaveNode(rt, monsterId, fromNodeRole, toNodeRole) {
  if (fromNodeRole === toNodeRole) return true;
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return true;
  const now = rt.now();
  return !store.enclosures.some(enc => enc.monsterId === monsterId && enc.nodeRole === fromNodeRole && now < enc.expiresAt);
}

function isMonsterSilenced(rt, monsterId) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return false;
  const now = rt.now();
  return store.enclosures.some(enc => enc.monsterId === monsterId && enc.silenced === true && now < enc.expiresAt);
}

// profession-104 Park Ranger helper
function getTrailEarlyWarnings(rt, viewerId) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING' || !viewerId) return [];
  const viewer = rt.state.players?.[viewerId];
  const spec = getTierSpec(viewer);
  if (!spec || spec.prof.id !== 'profession-104' || !spec.effects.warningSeconds || !viewer.connected || viewer.health <= 0) {
    return [];
  }
  const now = rt.now();
  const windowMs = spec.effects.warningSeconds * 1000;
  return store.patrolSchedules
    .filter(p => now < p.movesAt && (p.movesAt - now) <= windowMs)
    .map(p => ({
      monsterId: p.monsterId,
      fromNodeRole: p.fromNodeRole,
      nextNodeRole: p.nextNodeRole,
      pace: p.pace,
      movesAt: p.movesAt
    }));
}

// profession-105 Pawn Shop Owner helpers
function hasInRoundMerchantAccess(rt, actorId) {
  requireRuntime(rt);
  const actor = rt.state.players?.[actorId];
  const spec = getTierSpec(actor);
  if (spec?.prof.id === 'profession-105') return false;
  return false;
}

function modifyPawnSaleCoins(rt, actorId, basePawnCoins, context = {}) {
  if (!Number.isFinite(basePawnCoins) || basePawnCoins < 0) {
    fail('Base pawn coins must be a finite non-negative number');
  }
  requireRuntime(rt);
  const base = Math.round(basePawnCoins);
  const actor = rt.state.players?.[actorId];
  const spec = getTierSpec(actor);
  if (!spec || spec.prof.id !== 'profession-105' || !actor.connected) {
    return { total: base, bonus: 0, inRoundAccess: false };
  }
  // Source rule (Build-Plan-Professions-Bodycam-Filter-20261111.md L153/L222):
  // Pawn Shop Owner operates at the TV shop between rounds ONLY, never during a round.
  if (context?.inRound === true) {
    return { total: base, bonus: 0, inRoundAccess: false, blockedReason: 'TV shop pawning is between rounds only' };
  }
  const bonus = spec.effects.pawnBonusCoins || 0;
  return { total: base + bonus, bonus, inRoundAccess: false };
}

function pawnSpentItem(rt, actorId, itemId, context = {}) {
  requireRuntime(rt);
  const actor = rt.state.players?.[actorId];
  if (!actor || !actor.connected) fail('Connected participant required');
  const spec = getTierSpec(actor);
  if (!spec || spec.prof.id !== 'profession-105') fail('Participant does not hold Pawn Shop Owner');
  if (spec.tier < 3) fail('Pawning a spent item requires Pawn Shop Owner Tier 3');
  if (context?.inRound === true) fail('Pawn Shop Owner cannot access the TV merchant during a round');
  assertId(itemId, 'itemId');
  const item = rt.state.items?.[itemId];
  if (!item) fail('Unknown item');
  if (item.owner !== actorId) fail('Item must be owned by the Pawn Shop Owner');
  if (!item.spent) fail('Item must be spent to use the Tier 3 spent-item pawn bonus');

  const store = ensure(rt);
  const roundKey = resolveRoundKey(rt);
  const key = `${roundKey}:${actorId}:pawnSpentItem`;
  const used = store.usesByRound[key] || 0;
  if (used >= 1) fail('Spent-item pawn already used for this intermission');
  store.usesByRound[key] = used + 1;

  const coins = spec.effects.spentItemPawnCoins || 10;
  emitEvent(rt, 'wave6b-pawn-shop-spent-item', actorId, { itemId, coins });
  return {
    itemId,
    coins,
    status: 'PENDING_DEPENDENCY',
    requires: [
      'TV shop pawning transaction is absent.',
      'rider interaction with locked spent-item pawn formula needs source reconciliation.'
    ]
  };
}

// ---------- Active Abilities (Transactional In-Place Rollback) ----------

function activateAbility(rt, actorId, opts = {}) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  if (opts !== undefined && !isPlainObject(opts)) fail('Ability options must be a plain object');
  const actor = rt.state.players?.[actorId];
  if (!actor || !actor.connected) fail('Connected participant required');
  if (actor.health <= 0) fail('Downed participants cannot act');
  const spec = getTierSpec(actor);
  if (!spec) fail('Participant does not hold a Wave 6C profession');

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

    if (id === 'profession-79') {
      const monsterId = opts.monsterId || Object.keys(rt.state.monsters || {})[0];
      assertId(monsterId, 'monsterId');
      const monster = rt.state.monsters?.[monsterId];
      if (!monster) fail('Unknown monster');
      if (monster.nodeRole !== actor.nodeRole) {
        fail('Monster must be in your room (in frame) to Capture');
      }
      const real = !isMonsterFake(monster);
      const durationMs = (e.captureRealFakeSeconds || 10) * 1000;
      const expiresAt = now + durationMs;
      const proofCredit = e.captureCountsAsProof || 0;
      const verdict = {
        viewerId: actorId,
        monsterId,
        nodeRole: monster.nodeRole,
        real,
        expiresAt,
        proofCredit,
        tier
      };
      if (store.captureVerdicts.length >= MAX_ARRAY_LEN) store.captureVerdicts.shift();
      store.captureVerdicts.push(verdict);

      const healedPlayerIds = [];
      const roomSanity = e.captureRoomSanity || 0;
      if (roomSanity > 0) {
        for (const p of Object.values(rt.state.players || {})) {
          if (!p || !p.connected || p.health <= 0 || p.nodeRole !== actor.nodeRole) continue;
          p.sanity = Math.min(100, Math.max(0, p.sanity) + roomSanity);
          healedPlayerIds.push(p.id);
        }
        healedPlayerIds.sort();
      }

      if (proofCredit > 0) {
        const curProof = store.captureProofCredits[actorId] || 0;
        store.captureProofCredits[actorId] = Math.min(MAX_USE_COUNT, curProof + proofCredit);
      }

      const summary = `Capture of ${monsterId}: ${real ? 'REAL' : 'FAKE'} monster.`;
      pushPrivateIntel(store, {
        viewerId: actorId,
        kind: 'captureRealFake',
        at: now,
        summary,
        data: { monsterId, nodeRole: monster.nodeRole, real, expiresAt, proofCredit }
      });
      emitEvent(rt, 'wave6b-photographer-capture', actorId, {
        monsterId,
        nodeRole: monster.nodeRole,
        real,
        expiresAt,
        roomSanity,
        proofCredit
      });
      result = {
        action: 'framedCapture',
        monsterId,
        nodeRole: monster.nodeRole,
        real,
        durationMs,
        expiresAt,
        roomSanity,
        healedPlayerIds,
        proofCredit,
        proofCount: store.captureProofCredits[actorId] || 0,
        ...(proofCredit > 0 ? { proofConsumerStatus: 'PENDING_DEPENDENCY' } : {})
      };
    } else if (id === 'profession-83') {
      const subAction = opts.action || 'spotDraft';
      if (subAction === 'trueClue') {
        if (tier < 3) fail('True clue reveal requires Writer Tier 3');
        const uses = consumeRoundUse('plotTwistTrueClue', e.trueCluesPerRound || 1);
        const realCue = [...store.directorCues].reverse().find(c => !c.fake) || null;
        const firstMonster = Object.values(rt.state.monsters || {})[0] || null;
        const clueText = realCue
          ? realCue.text
          : (firstMonster
            ? `True clue: ${firstMonster.species || firstMonster.kind || 'monster'} is at ${firstMonster.nodeRole}.`
            : `True clue: scenario ${rt.state.scenarioId} is active.`);
        pushPrivateIntel(store, {
          viewerId: actorId,
          kind: 'plotTwistTrueClue',
          at: now,
          summary: clueText,
          data: { cueId: realCue ? realCue.cueId : null, text: clueText }
        });
        emitEvent(rt, 'wave6b-writer-true-clue', actorId, { clueText, uses });
        result = { action: 'plotTwistTrueClue', clueId: realCue ? realCue.cueId : null, clueText, uses };
      } else {
        let cue = null;
        if (opts.cueId !== undefined && opts.cueId !== null) {
          assertId(opts.cueId, 'cueId');
          cue = store.directorCues.find(c => c.cueId === opts.cueId);
          if (!cue) fail('Unknown director cue');
        } else {
          for (let i = store.directorCues.length - 1; i >= 0; i--) {
            const c = store.directorCues[i];
            if (c.fake && !c.spottedBy.includes(actorId)) {
              cue = c;
              break;
            }
          }
          if (!cue) fail('No unspotted fake view, noise, or clue available');
        }
        const uses = consumeRoundUse('plotTwist', e.falseSpotsPerRound);
        if (!cue.spottedBy.includes(actorId)) cue.spottedBy.push(actorId);
        const marked = cue.fake ? 'draft' : 'real';
        const summary = cue.fake
          ? `Director marks ${cue.cueKind} "${cue.cueId}" at ${cue.nodeRole} as "draft" (fake).`
          : `${cue.cueKind} "${cue.cueId}" at ${cue.nodeRole} is real.`;
        pushPrivateIntel(store, {
          viewerId: actorId,
          kind: 'plotTwistDraft',
          at: now,
          summary,
          data: { cueId: cue.cueId, cueKind: cue.cueKind, fake: cue.fake, marked, nodeRole: cue.nodeRole }
        });
        emitEvent(rt, 'wave6b-writer-draft-spotted', actorId, {
          cueId: cue.cueId,
          cueKind: cue.cueKind,
          fake: cue.fake,
          marked,
          uses
        });
        result = {
          action: 'plotTwist',
          cueId: cue.cueId,
          cueKind: cue.cueKind,
          fake: cue.fake,
          marked,
          nodeRole: cue.nodeRole,
          summary,
          uses
        };
      }
    } else if (id === 'profession-85') {
      let attempt = null;
      if (opts.attemptId !== undefined && opts.attemptId !== null) {
        assertId(opts.attemptId, 'attemptId');
        attempt = store.failedAttempts.find(a => a.attemptId === opts.attemptId && a.actorId === actorId);
        if (!attempt) fail('Unknown failed attempt for this actor');
      } else {
        for (let i = store.failedAttempts.length - 1; i >= 0; i--) {
          const a = store.failedAttempts[i];
          if (a.actorId === actorId && !a.rerolled) {
            attempt = a;
            break;
          }
        }
      }
      if (!attempt) fail('No failed attack or hold available to re-roll');
      if (attempt.rerolled) fail('Failed attempt has already been re-rolled');
      const uses = consumeHauntUse('clientRevision', e.rerollsPerHaunt);
      attempt.rerolled = true;
      const remainingUses = e.rerollsPerHaunt - uses;
      emitEvent(rt, 'wave6b-graphic-designer-reroll', actorId, {
        attemptId: attempt.attemptId,
        kind: attempt.kind,
        targetId: attempt.targetId,
        uses,
        remainingUses
      });
      result = {
        action: 'clientRevision',
        attemptId: attempt.attemptId,
        kind: attempt.kind,
        targetId: attempt.targetId,
        rerollGranted: true,
        sameTargetRequired: true,
        uses,
        remainingUses
      };
    } else if (id === 'profession-87') {
      const targetNodeRole = opts.targetNodeRole || opts.toNodeRole;
      assertRole(targetNodeRole, 'misdirection targetNodeRole');
      if (targetNodeRole === actor.nodeRole) {
        fail('Misdirection fake noise ping must target a distant node, not your current room');
      }
      const uses = consumeRoundUse('misdirectionPing', e.fakeNoisePingsPerRound);
      let targetMonster = null;
      if (opts.monsterId !== undefined && opts.monsterId !== null) {
        assertId(opts.monsterId, 'monsterId');
        targetMonster = rt.state.monsters?.[opts.monsterId];
        if (!targetMonster) fail('Unknown monster');
      } else {
        targetMonster = Object.values(rt.state.monsters || {}).find(m => !isSupportingMonster(m))
          || Object.values(rt.state.monsters || {})[0]
          || null;
      }
      let monsterRedirected = false;
      if (targetMonster && canMonsterLeaveNode(rt, targetMonster.id, targetMonster.nodeRole, targetNodeRole)) {
        targetMonster.nextNode = targetNodeRole;
        monsterRedirected = true;
      }
      const record = {
        actorId,
        targetNodeRole,
        monsterId: targetMonster ? targetMonster.id : null,
        at: now,
        tier
      };
      if (store.misdirectionPings.length >= MAX_ARRAY_LEN) store.misdirectionPings.shift();
      store.misdirectionPings.push(record);
      emitEvent(rt, 'wave6b-magician-misdirection', actorId, {
        ...record,
        monsterRedirected,
        uses
      });
      result = {
        action: 'misdirectionPing',
        ...record,
        monsterRedirected,
        uses
      };
    } else if (id === 'profession-101') {
      const nodeRole = opts.nodeRole || actor.nodeRole;
      assertRole(nodeRole, 'bugSpray nodeRole');
      if (nodeRole !== actor.nodeRole) {
        fail('Bug Spray only affects your current room');
      }
      const uses = consumeHauntUse('bugSpray', e.usesPerHaunt);
      const durationMs = e.swarmFleeSeconds * 1000;
      const expiresAt = now + durationMs;
      store.swarmClears = store.swarmClears.filter(sc => sc.nodeRole !== nodeRole);
      if (store.swarmClears.length >= MAX_ARRAY_LEN) store.swarmClears.shift();
      store.swarmClears.push({ actorId, nodeRole, expiresAt, tier });

      const neighbors = getNeighbors(rt, nodeRole);
      const fleeNode = neighbors[0] || null;
      const fledMonsterIds = [];
      for (const m of Object.values(rt.state.monsters || {})) {
        if (!m || m.nodeRole !== nodeRole || !isSwarmMonster(m)) continue;
        if (fleeNode && canMonsterLeaveNode(rt, m.id, nodeRole, fleeNode)) {
          m.nodeRole = fleeNode;
          m.nextNode = fleeNode;
          m.targetId = null;
        }
        fledMonsterIds.push(m.id);
      }
      fledMonsterIds.sort();

      let destroyedNestId = null;
      if (e.destroysNestInRoom === true) {
        const nest = store.roomNests.find(n => n.nodeRole === nodeRole && !n.destroyed);
        if (nest) {
          nest.destroyed = true;
          nest.destroyedBy = actorId;
          nest.destroyedAt = now;
          destroyedNestId = nest.nestId;
        }
      }

      emitEvent(rt, 'wave6b-exterminator-bug-spray', actorId, {
        nodeRole,
        durationMs,
        expiresAt,
        fledMonsterIds,
        destroyedNestId,
        uses
      });
      result = {
        action: 'bugSpray',
        nodeRole,
        durationMs,
        expiresAt,
        fledMonsterIds,
        destroyedNestId,
        uses
      };
    } else if (id === 'profession-102') {
      const monsterId = opts.monsterId || Object.keys(rt.state.monsters || {})[0];
      assertId(monsterId, 'monsterId');
      const monster = rt.state.monsters?.[monsterId];
      if (!monster) fail('Unknown monster');
      const rescuedId = monster.targetId;
      if (!rescuedId || rescuedId === actorId) {
        fail('Whistle Stop requires a monster actively chasing another teammate');
      }
      const rescued = rt.state.players?.[rescuedId];
      if (!rescued || !rescued.connected) {
        fail('Monster is not chasing a connected teammate');
      }
      const uses = consumeHauntUse('whistleStop', e.usesPerHaunt);
      const durationMs = e.retargetSeconds * 1000;
      const expiresAt = now + durationMs;
      store.whistleRetargets = store.whistleRetargets.filter(w => w.monsterId !== monsterId);
      if (store.whistleRetargets.length >= MAX_ARRAY_LEN) store.whistleRetargets.shift();
      store.whistleRetargets.push({
        actorId,
        monsterId,
        rescuedTeammateId: rescued.id,
        expiresAt,
        tier
      });

      monster.targetId = actorId;
      monster.nextNode = actor.nodeRole;

      let rescuedSanityBonus = 0;
      if (e.rescuedTeammateSanity && rescued.health > 0) {
        rescuedSanityBonus = e.rescuedTeammateSanity;
        rescued.sanity = Math.min(100, Math.max(0, rescued.sanity) + rescuedSanityBonus);
      }

      emitEvent(rt, 'wave6b-lifeguard-whistle-stop', actorId, {
        monsterId,
        rescuedTeammateId: rescued.id,
        durationMs,
        expiresAt,
        rescuedSanityBonus,
        uses
      });
      result = {
        action: 'whistleStop',
        monsterId,
        rescuedTeammateId: rescued.id,
        durationMs,
        expiresAt,
        rescuedSanityBonus,
        uses
      };
    } else if (id === 'profession-103') {
      const monsterId = opts.monsterId || opts.supportingMonsterId;
      assertId(monsterId, 'monsterId');
      const monster = rt.state.monsters?.[monsterId];
      if (!monster) fail('Unknown supporting monster');
      if (!isSupportingMonster(monster)) {
        fail('Zookeeper Enclosure only works on supporting monsters');
      }
      const atDoor = actor.nodeRole === monster.nodeRole || isAdjacent(rt, actor.nodeRole, monster.nodeRole);
      if (!atDoor) {
        fail("Must be at or adjacent to the supporting monster's room door to shut it in");
      }
      const uses = consumeHauntUse('enclosureContain', e.usesPerHaunt);
      const durationMs = e.containSeconds * 1000;
      const expiresAt = now + durationMs;
      const silenced = e.silencesMonster === true;
      store.enclosures = store.enclosures.filter(enc => enc.monsterId !== monsterId);
      if (store.enclosures.length >= MAX_ARRAY_LEN) store.enclosures.shift();
      const record = {
        actorId,
        monsterId,
        nodeRole: monster.nodeRole,
        expiresAt,
        silenced,
        tier
      };
      store.enclosures.push(record);
      monster.nextNode = monster.nodeRole;

      emitEvent(rt, 'wave6b-zookeeper-enclosure', actorId, {
        ...record,
        durationMs,
        uses
      });
      result = {
        action: 'enclosureContain',
        ...record,
        durationMs,
        uses
      };
    } else if (id === 'profession-104') {
      const monsterId = opts.monsterId || Object.keys(rt.state.monsters || {})[0];
      assertId(monsterId, 'monsterId');
      const monster = rt.state.monsters?.[monsterId];
      if (!monster) fail('Unknown monster');
      const uses = consumeRoundUse('trailSigns', e.predictionsPerRound);

      const patrol = store.patrolSchedules.find(p => p.monsterId === monsterId && now < p.movesAt) || null;
      const predictedNextNode = patrol?.nextNodeRole
        || (C.roles.includes(monster.nextNode) ? monster.nextNode : getNeighbors(rt, monster.nodeRole)[0] || monster.nodeRole);
      const rawPace = patrol?.pace || monster.pace || monster.speed || 'walking';
      const pace = e.paceBonus === true ? (PACE_VALUES.has(rawPace) ? rawPace : 'walking') : null;
      const warningSeconds = e.warningSeconds || null;
      const earlyWarningUntil = warningSeconds ? now + warningSeconds * 1000 : null;
      const summary = `${monsterId} will enter ${predictedNextNode} next${pace ? ` (${pace})` : ''}${warningSeconds ? ` [${warningSeconds}s early warning]` : ''}.`;

      pushPrivateIntel(store, {
        viewerId: actorId,
        kind: 'trailSigns',
        at: now,
        summary,
        data: {
          monsterId,
          currentNodeRole: monster.nodeRole,
          predictedNextNode,
          pace,
          warningSeconds,
          earlyWarningUntil
        }
      });
      emitEvent(rt, 'wave6b-park-ranger-trail-signs', actorId, {
        monsterId,
        predictedNextNode,
        pace,
        warningSeconds,
        uses
      });
      result = {
        action: 'trailSigns',
        monsterId,
        currentNodeRole: monster.nodeRole,
        predictedNextNode,
        pace,
        warningSeconds,
        earlyWarningUntil,
        summary,
        uses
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
  if (!spec) fail('Participant does not hold a Wave 6C profession');
  const id = spec.prof.id;
  const opts = { onCommitted };

  if (id === 'profession-79') {
    if (typeof target === 'string' && target.startsWith('monster:')) {
      opts.monsterId = target.slice(8);
    } else if (typeof target === 'string' && target.length > 0 && target !== 'self') {
      opts.monsterId = target;
    }
  } else if (id === 'profession-83') {
    if (target === 'trueClue') {
      opts.action = 'trueClue';
    } else if (typeof target === 'string' && target.startsWith('cue:')) {
      opts.cueId = target.slice(4);
    }
  } else if (id === 'profession-85') {
    if (typeof target === 'string' && target.startsWith('attempt:')) {
      opts.attemptId = target.slice(8);
    }
  } else if (id === 'profession-87') {
    if (typeof target !== 'string') fail('Magician misdirection requires anchor:<nodeRole>');
    const parts = target.startsWith('anchor:') ? target.slice(7).split(':') : target.split(':');
    opts.targetNodeRole = parts[0];
    if (parts[1]) opts.monsterId = parts[1];
  } else if (id === 'profession-101') {
    if (typeof target === 'string' && target.startsWith('anchor:')) {
      const requested = target.slice(7);
      if (requested !== 'self') opts.nodeRole = requested;
    } else if (typeof target === 'string' && target.length > 0 && target !== 'self') {
      opts.nodeRole = target;
    }
  } else if (id === 'profession-102') {
    if (typeof target === 'string' && target.startsWith('monster:')) {
      opts.monsterId = target.slice(8);
    } else if (typeof target === 'string' && target.length > 0 && target !== 'self') {
      opts.monsterId = target;
    }
  } else if (id === 'profession-103') {
    if (typeof target !== 'string' || !target.startsWith('monster:')) {
      fail('Zookeeper Enclosure requires monster:<id>');
    }
    opts.monsterId = target.slice(8);
  } else if (id === 'profession-104') {
    if (typeof target === 'string' && target.startsWith('monster:')) {
      opts.monsterId = target.slice(8);
    } else if (typeof target === 'string' && target.length > 0 && target !== 'self') {
      opts.monsterId = target;
    }
  } else {
    fail('This profession has no active ability');
  }

  return activateAbility(rt, actorId, opts);
}

// ---------- Checkpoint Validation / Pack / Unpack ----------

function validateState(data, ctx = null) {
  assertSafeTree(data);
  assertExactKeys(data, STORE_KEYS, 'professionWave6b store');
  if (data.version !== 1) fail('Unsupported professionWave6b store version');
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
        if (sep <= 0 || !Object.hasOwn(knownPlayers, k.slice(0, sep))) {
          fail(`Unknown usesByHaunt actor: ${sep > 0 ? k.slice(0, sep) : k}`);
        }
      }
      if (mapKey === 'usesByRound' && knownPlayers) {
        const last = k.lastIndexOf(':');
        const prev = last > 0 ? k.lastIndexOf(':', last - 1) : -1;
        if (prev <= 0 || last <= prev + 1) fail(`Invalid usesByRound key format: ${k}`);
        const actorId = k.slice(prev + 1, last);
        if (!Object.hasOwn(knownPlayers, actorId)) fail(`Unknown usesByRound actor: ${actorId}`);
      }
      assertSafeInt(v, 0, MAX_USE_COUNT, `${mapKey}[${k}]`);
    }
  }

  if (!isPlainObject(data.captureProofCredits)) fail('Invalid captureProofCredits');
  const proofEntries = Object.entries(data.captureProofCredits);
  if (proofEntries.length > 32) fail('captureProofCredits exceeds participant limit');
  for (const [actorId, count] of proofEntries) {
    assertKnownActor(actorId, 'captureProofCredits actorId');
    assertSafeInt(count, 0, MAX_USE_COUNT, `captureProofCredits[${actorId}]`);
  }

  if (!isPlainObject(data.storyboards)) fail('Invalid storyboards');
  const boardEntries = Object.entries(data.storyboards);
  if (boardEntries.length > 32) fail('storyboards exceeds participant limit');
  for (const [actorId, board] of boardEntries) {
    assertKnownActor(actorId, 'storyboards actorId');
    assertExactKeys(board, ['actorId', 'shotList', 'winSteps', 'createdAt', 'tier'], 'storyboard');
    if (board.actorId !== actorId) fail('storyboard.actorId mismatch');
    if (!Array.isArray(board.shotList) || board.shotList.length > 3) fail('Invalid storyboard.shotList');
    for (const roomEntry of board.shotList) {
      assertExactKeys(roomEntry, ['room', 'anchors'], 'storyboard room');
      assertId(roomEntry.room, 'storyboard room name', 60);
      if (!Array.isArray(roomEntry.anchors) || roomEntry.anchors.length > 12) fail('Invalid storyboard room anchors');
      for (const a of roomEntry.anchors) assertId(a, 'storyboard anchor', 60);
    }
    if (board.winSteps !== null) {
      if (board.tier !== 3) fail('Invalid storyboard.winSteps for tier < 3');
      if (!Array.isArray(board.winSteps) || board.winSteps.length > 8) fail('Invalid storyboard.winSteps');
      for (const s of board.winSteps) assertId(s, 'storyboard winStep', 160);
    }
    assertSafeInt(board.createdAt, 0, Number.MAX_SAFE_INTEGER, 'storyboard.createdAt');
    assertTier(board.tier, 'storyboard.tier');
  }

  const checkArray = (arr, label, maxLen, itemFn) => {
    if (!Array.isArray(arr) || arr.length > maxLen) fail(`Invalid ${label} list`);
    for (const entry of arr) itemFn(entry);
  };

  checkArray(data.captureVerdicts, 'captureVerdicts', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['viewerId', 'monsterId', 'nodeRole', 'real', 'expiresAt', 'proofCredit', 'tier'], 'captureVerdict');
    assertKnownActor(x.viewerId, 'captureVerdict.viewerId');
    assertKnownMonster(x.monsterId, 'captureVerdict.monsterId');
    assertRole(x.nodeRole, 'captureVerdict.nodeRole');
    if (typeof x.real !== 'boolean') fail('Invalid captureVerdict.real');
    assertSafeInt(x.expiresAt, 0, Number.MAX_SAFE_INTEGER, 'captureVerdict.expiresAt');
    assertSafeInt(x.proofCredit, 0, 1, 'captureVerdict.proofCredit');
    assertTier(x.tier, 'captureVerdict.tier');
    if (x.proofCredit > 0 && x.tier !== 3) fail('Invalid captureVerdict.proofCredit for tier < 3');
  });

  checkArray(data.patrolSchedules, 'patrolSchedules', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['monsterId', 'fromNodeRole', 'nextNodeRole', 'movesAt', 'pace'], 'patrolSchedule');
    assertKnownMonster(x.monsterId, 'patrolSchedule.monsterId');
    assertRole(x.fromNodeRole, 'patrolSchedule.fromNodeRole');
    assertRole(x.nextNodeRole, 'patrolSchedule.nextNodeRole');
    assertSafeInt(x.movesAt, 0, Number.MAX_SAFE_INTEGER, 'patrolSchedule.movesAt');
    if (!PACE_VALUES.has(x.pace)) fail('Invalid patrolSchedule.pace');
  });

  checkArray(data.directorCues, 'directorCues', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['cueId', 'cueKind', 'fake', 'nodeRole', 'text', 'at', 'spottedBy'], 'directorCue');
    assertId(x.cueId, 'directorCue.cueId');
    if (!DIRECTOR_CUE_KINDS.has(x.cueKind)) fail('Invalid directorCue.cueKind');
    if (typeof x.fake !== 'boolean') fail('Invalid directorCue.fake');
    assertRole(x.nodeRole, 'directorCue.nodeRole');
    assertId(x.text, 'directorCue.text', 160);
    assertSafeInt(x.at, 0, Number.MAX_SAFE_INTEGER, 'directorCue.at');
    if (!Array.isArray(x.spottedBy) || x.spottedBy.length > 32) fail('Invalid directorCue.spottedBy');
    const seen = new Set();
    for (const id of x.spottedBy) {
      assertKnownActor(id, 'directorCue.spottedBy actorId');
      if (seen.has(id)) fail('Duplicate actorId in directorCue.spottedBy');
      seen.add(id);
    }
  });

  checkArray(data.fakeAnchors, 'fakeAnchors', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['anchorId', 'anchorKind', 'nodeRole'], 'fakeAnchor');
    assertId(x.anchorId, 'fakeAnchor.anchorId');
    if (!FAKE_ANCHOR_KINDS.has(x.anchorKind)) fail('Invalid fakeAnchor.anchorKind');
    assertRole(x.nodeRole, 'fakeAnchor.nodeRole');
  });

  checkArray(data.itemGlows, 'itemGlows', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['viewerId', 'nodeRole', 'expiresAt'], 'itemGlow');
    assertKnownActor(x.viewerId, 'itemGlow.viewerId');
    assertRole(x.nodeRole, 'itemGlow.nodeRole');
    assertSafeInt(x.expiresAt, 0, Number.MAX_SAFE_INTEGER, 'itemGlow.expiresAt');
  });

  checkArray(data.failedAttempts, 'failedAttempts', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['attemptId', 'actorId', 'kind', 'targetId', 'nodeRole', 'failedAt', 'rerolled'], 'failedAttempt');
    assertId(x.attemptId, 'failedAttempt.attemptId');
    assertKnownActor(x.actorId, 'failedAttempt.actorId');
    if (!ATTEMPT_KINDS.has(x.kind)) fail('Invalid failedAttempt.kind');
    assertId(x.targetId, 'failedAttempt.targetId');
    assertRole(x.nodeRole, 'failedAttempt.nodeRole');
    assertSafeInt(x.failedAt, 0, Number.MAX_SAFE_INTEGER, 'failedAttempt.failedAt');
    if (typeof x.rerolled !== 'boolean') fail('Invalid failedAttempt.rerolled');
  });

  checkArray(data.tauntBlocks, 'tauntBlocks', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['actorId', 'monsterId', 'armedAt'], 'tauntBlock');
    assertKnownActor(x.actorId, 'tauntBlock.actorId');
    if (x.monsterId !== null) assertKnownMonster(x.monsterId, 'tauntBlock.monsterId');
    assertSafeInt(x.armedAt, 0, Number.MAX_SAFE_INTEGER, 'tauntBlock.armedAt');
  });

  checkArray(data.misdirectionPings, 'misdirectionPings', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['actorId', 'targetNodeRole', 'monsterId', 'at', 'tier'], 'misdirectionPing');
    assertKnownActor(x.actorId, 'misdirectionPing.actorId');
    assertRole(x.targetNodeRole, 'misdirectionPing.targetNodeRole');
    if (x.monsterId !== null) assertKnownMonster(x.monsterId, 'misdirectionPing.monsterId');
    assertSafeInt(x.at, 0, Number.MAX_SAFE_INTEGER, 'misdirectionPing.at');
    assertTier(x.tier, 'misdirectionPing.tier');
  });

  checkArray(data.safetyNetTrackers, 'safetyNetTrackers', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['actorId', 'targetId', 'nodeRole', 'lastTickAt', 'recoveredHealth', 'tier'], 'safetyNetTracker');
    assertKnownActor(x.actorId, 'safetyNetTracker.actorId');
    assertKnownActor(x.targetId, 'safetyNetTracker.targetId');
    if (x.actorId === x.targetId) fail('safetyNetTracker cannot target self');
    assertRole(x.nodeRole, 'safetyNetTracker.nodeRole');
    assertSafeInt(x.lastTickAt, 0, Number.MAX_SAFE_INTEGER, 'safetyNetTracker.lastTickAt');
    assertSafeInt(x.recoveredHealth, 0, 100, 'safetyNetTracker.recoveredHealth');
    assertTier(x.tier, 'safetyNetTracker.tier');
  });

  checkArray(data.swarmClears, 'swarmClears', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['actorId', 'nodeRole', 'expiresAt', 'tier'], 'swarmClear');
    assertKnownActor(x.actorId, 'swarmClear.actorId');
    assertRole(x.nodeRole, 'swarmClear.nodeRole');
    assertSafeInt(x.expiresAt, 0, Number.MAX_SAFE_INTEGER, 'swarmClear.expiresAt');
    assertTier(x.tier, 'swarmClear.tier');
  });

  checkArray(data.roomNests, 'roomNests', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['nestId', 'nodeRole', 'destroyed', 'destroyedBy', 'destroyedAt'], 'roomNest');
    assertId(x.nestId, 'roomNest.nestId');
    assertRole(x.nodeRole, 'roomNest.nodeRole');
    if (typeof x.destroyed !== 'boolean') fail('Invalid roomNest.destroyed');
    if (x.destroyedBy !== null) assertKnownActor(x.destroyedBy, 'roomNest.destroyedBy');
    if (x.destroyedAt !== null) assertSafeInt(x.destroyedAt, 0, Number.MAX_SAFE_INTEGER, 'roomNest.destroyedAt');
    if (!x.destroyed && (x.destroyedBy !== null || x.destroyedAt !== null)) {
      fail('Active roomNest cannot have destroyedBy/destroyedAt');
    }
  });

  checkArray(data.whistleRetargets, 'whistleRetargets', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['actorId', 'monsterId', 'rescuedTeammateId', 'expiresAt', 'tier'], 'whistleRetarget');
    assertKnownActor(x.actorId, 'whistleRetarget.actorId');
    assertKnownMonster(x.monsterId, 'whistleRetarget.monsterId');
    assertKnownActor(x.rescuedTeammateId, 'whistleRetarget.rescuedTeammateId');
    if (x.actorId === x.rescuedTeammateId) fail('whistleRetarget cannot rescue self');
    assertSafeInt(x.expiresAt, 0, Number.MAX_SAFE_INTEGER, 'whistleRetarget.expiresAt');
    assertTier(x.tier, 'whistleRetarget.tier');
  });

  checkArray(data.enclosures, 'enclosures', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['actorId', 'monsterId', 'nodeRole', 'expiresAt', 'silenced', 'tier'], 'enclosure');
    assertKnownActor(x.actorId, 'enclosure.actorId');
    assertKnownMonster(x.monsterId, 'enclosure.monsterId');
    assertRole(x.nodeRole, 'enclosure.nodeRole');
    assertSafeInt(x.expiresAt, 0, Number.MAX_SAFE_INTEGER, 'enclosure.expiresAt');
    if (typeof x.silenced !== 'boolean') fail('Invalid enclosure.silenced');
    assertTier(x.tier, 'enclosure.tier');
    if (x.silenced && x.tier !== 3) fail('Invalid enclosure.silenced for tier < 3');
  });

  checkArray(data.privateIntel, 'privateIntel', MAX_LOG_LEN, x => {
    assertExactKeys(x, ['viewerId', 'kind', 'at', 'summary', 'data'], 'privateIntel');
    assertKnownActor(x.viewerId, 'privateIntel.viewerId');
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
  validateState(data, opts.ctx || null);
  const restored = clone(data);
  rt.state[STORE_KEY] = restored;
  const suppressConsequences = opts.suppressConsequences === true;
  if (suppressConsequences) {
    pruneExpired(rt, restored, now, true);
  } else {
    emitEvent(rt, 'wave6b-state-unpacked', null, { version: restored.version });
    if (rt.state.lifecycle === 'RUNNING') {
      pruneExpired(rt, restored, now, false);
    }
  }
  return rt.state[STORE_KEY];
}

// ---------- Per-Viewer Snapshot Redaction & Event Redaction ----------

function snapshot(rt, viewerId) {
  const empty = {
    activeSwarmClears: [],
    activeRoomNests: [],
    activeWhistleRetargets: [],
    activeEnclosures: [],
    partyGoldWeakPoints: false,
    captureVerdicts: [],
    captureProofCount: 0,
    storyboard: null,
    fakeAnchorOutlines: [],
    glowingItems: [],
    failedAttempts: [],
    trailEarlyWarnings: [],
    privateIntel: []
  };
  if (!rt?.state || rt.state.lifecycle !== 'RUNNING') return empty;
  const now = rt.now();
  const store = rt.state[STORE_KEY];
  const partyGoldWeakPoints = isMonsterWeakPointMarkedGold(rt);
  if (!store) {
    return { ...empty, partyGoldWeakPoints };
  }

  return {
    activeSwarmClears: store.swarmClears
      .filter(sc => now < sc.expiresAt)
      .map(sc => ({ nodeRole: sc.nodeRole, expiresAt: sc.expiresAt })),
    activeRoomNests: store.roomNests
      .filter(n => !n.destroyed)
      .map(n => ({ nestId: n.nestId, nodeRole: n.nodeRole })),
    activeWhistleRetargets: store.whistleRetargets
      .filter(w => now < w.expiresAt)
      .map(w => ({ actorId: w.actorId, monsterId: w.monsterId, expiresAt: w.expiresAt })),
    activeEnclosures: store.enclosures
      .filter(enc => now < enc.expiresAt)
      .map(enc => ({ monsterId: enc.monsterId, nodeRole: enc.nodeRole, expiresAt: enc.expiresAt, silenced: enc.silenced })),
    partyGoldWeakPoints,
    captureVerdicts: viewerId ? getActiveCaptureVerdicts(rt, viewerId) : [],
    captureProofCount: viewerId ? getCaptureProofCount(rt, viewerId) : 0,
    storyboard: viewerId ? getFilmmakerStoryboard(rt, viewerId) : null,
    fakeAnchorOutlines: viewerId ? getVisibleFakeAnchors(rt, viewerId) : [],
    glowingItems: viewerId ? getGlowingItems(rt, viewerId) : [],
    failedAttempts: viewerId
      ? store.failedAttempts
        .filter(a => a.actorId === viewerId && !a.rerolled)
        .map(a => ({ attemptId: a.attemptId, kind: a.kind, targetId: a.targetId, nodeRole: a.nodeRole }))
      : [],
    trailEarlyWarnings: viewerId ? getTrailEarlyWarnings(rt, viewerId) : [],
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
  restoreInPlace,
  assertCanRelocate,
  // Passive & query hooks
  onCapture,
  getActiveCaptureVerdicts,
  getCaptureProofCount,
  onHauntStart,
  recordMonsterPatrol,
  getFilmmakerStoryboard,
  isSoundInstrument,
  modifySoundInstrumentDurationMs,
  onSoundInstrumentPlayed,
  recordDirectorCue,
  registerFakeAnchor,
  onRoomEntered,
  getVisibleFakeAnchors,
  getGlowingItems,
  isMonsterWeakPointMarkedGold,
  recordFailedAttempt,
  onScareInRoom,
  consumeMonsterTauntFailure,
  modifyCooldownMs,
  onRitualOrProofStepCompleted,
  getSafetyNetWakeSanity,
  onTeammateRevived,
  modifyDodgeChance,
  consumeFirstMonsterAttackMiss,
  registerRoomNest,
  getActiveNests,
  isSwarmClearedFromRoom,
  getForcedMonsterTarget,
  isSupportingMonsterContained,
  canMonsterLeaveNode,
  isMonsterSilenced,
  getTrailEarlyWarnings,
  hasInRoundMerchantAccess,
  modifyPawnSaleCoins,
  pawnSpentItem
};
