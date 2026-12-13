'use strict';

/*
 * DEV / DRAFT fixture for the Minotaur R1 "LEARN" slice.
 *
 * PROVENANCE: the two-delivery R1 target is the existing B2-09 build target
 * (sim/part2/b2-09-minotaur/index.js, rounds.r1.deliveries === 2; also
 * gap-lane-07 section 4.3 "Deliveries in R1 (PROPOSED pacing): 2 of 10").
 * It is marked DEV/DRAFT here, NOT newly user-locked, because the two source
 * labels conflict and the primary reconciliation is still open.
 *
 * Node names, offering names and graph shape are development fixtures, not
 * shipped content. Labels are deliberately plain.
 */

const NODES = [
  {
    id: 'hall',
    label: 'Starting Hall (DEV)',
    tags: ['safe', 'standard'],
    connections: ['hall-fork', 'corner-a'],
  },
  {
    id: 'hall-fork',
    label: 'Hall Fork (DEV)',
    tags: ['standard'],
    connections: ['hall', 'tribute-door', 'spine'],
  },
  {
    id: 'tribute-door',
    label: 'Tribute Door (DEV anchor)',
    tags: ['tribute-door'],
    connections: ['hall-fork', 'spine'],
  },
  {
    id: 'spine',
    label: 'Central Spine (DEV)',
    tags: ['standard'],
    connections: ['hall-fork', 'tribute-door', 'corner-b', 'mouth', 'stairwell', 'sealed'],
  },
  {
    id: 'corner-a',
    label: 'Corner Anchor A (DEV)',
    tags: ['standard'],
    connections: ['hall', 'corner-b'],
  },
  {
    id: 'corner-b',
    label: 'Corner Anchor B (DEV)',
    tags: ['standard'],
    connections: ['corner-a', 'spine', 'yard'],
  },
  {
    id: 'mouth',
    label: 'Dead-End Mouth (DEV)',
    tags: ['standard'],
    connections: ['spine', 'cellar-mouth'],
  },
  {
    id: 'cellar-mouth',
    label: 'Cellar Mouth (DEV no-go)',
    tags: ['no-go'],
    connections: ['mouth'],
  },
  {
    id: 'stairwell',
    label: 'Stairwell (DEV stairs)',
    tags: ['stairs'],
    connections: ['spine'],
  },
  {
    id: 'yard',
    label: 'Back Yard (DEV outside)',
    tags: ['outside'],
    connections: ['corner-b'],
  },
  {
    id: 'sealed',
    label: 'Sealed Room (DEV locked)',
    tags: ['locked'],
    connections: ['spine'],
  },
];

const OFFERINGS = [
  { id: 'off-01', label: 'DEV offering 1', nodeId: 'hall' },
  { id: 'off-02', label: 'DEV offering 2', nodeId: 'hall' },
  { id: 'off-03', label: 'DEV offering 3', nodeId: 'hall-fork' },
  { id: 'off-04', label: 'DEV offering 4', nodeId: 'corner-a' },
  { id: 'off-05', label: 'DEV offering 5', nodeId: 'corner-a' },
  { id: 'off-06', label: 'DEV offering 6', nodeId: 'corner-b' },
  { id: 'off-07', label: 'DEV offering 7', nodeId: 'corner-b' },
  { id: 'off-08', label: 'DEV offering 8', nodeId: 'spine' },
  { id: 'off-09', label: 'DEV offering 9', nodeId: 'spine' },
  { id: 'off-10', label: 'DEV offering 10', nodeId: 'mouth' },
];

const ROUND = {
  id: 'R1_LEARN',
  deliveriesTarget: 2,
  channelMs: 3000,
  doorNodeId: 'tribute-door',
  requireWitness: true,
  provenance: 'DEV/DRAFT - B2-09 target, primary reconciliation open',
};

const CREATURE = {
  startNodeId: 'mouth',
  // DRAFT timings carried from sim/monster-graph/index.js; not user-locked.
  investigateMs: 4000,
  loseMs: 5000,
  searchMaxNodes: 2,
  searchMaxMs: 15000,
  stepMs: 1200,
  noiseTtlMs: 8000,
};

function config(overrides) {
  const extra = overrides || {};
  return {
    graph: NODES.map((node) => Object.assign({}, node, {
      tags: node.tags.slice(),
      connections: node.connections.slice(),
    })),
    offerings: OFFERINGS.map((offering) => Object.assign({}, offering)),
    round: Object.assign({}, ROUND, extra.round || {}),
    creature: Object.assign({}, CREATURE, extra.creature || {}),
    devLabel: 'SIMULATED DEVELOPMENT INPUT',
    provenance: ROUND.provenance,
  };
}

module.exports = {
  config,
  NODES,
  OFFERINGS,
  ROUND,
  CREATURE,
  PROVENANCE: ROUND.provenance,
};
