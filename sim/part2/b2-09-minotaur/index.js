'use strict';

const haunt = {
  title: 'The Tribute Is Due',
  genre: {
    index: 7,
    name: 'Monster/Leviathan',
  },
  archetype: {
    index: 'A8',
    name: 'Race/Treasure',
  },
  game: 'Scavenger Hunt',
  traitor: false,

  minotaur: {
    name: 'Minotaur',
  },

  recipe: {
    stepCount: 7,
    proposed: true,
  },

  mechanics: {
    tributeCircuit: {
      source: 'M-02',
      description: 'vibration-ping tribute circuit, Leviathan low hearing',
    },
    labyrinthMemory: {
      source: 'M-23',
      description: 'thread-route memory, sourced 2-nodes/15s search budget kept as written',
    },
    tributeDoors: {
      source: 'M-40',
      description: 'Prep door draft, Steps-only cost PROPOSED',
    },
  },

  win: {
    title: 'Deliver 10 tribute offerings to the door anchor, each with a witness, plus Ariadne\'s Thread at the exit door.',
    type: 'delivery',
    not: 'kill the boss',
  },

  rounds: {
    r1: {
      deliveries: 2,
      description: 'solo-survivable',
    },
    r2: {
      deliveries: '5 to 7',
      description: 'under waves, teamwork, one Minotaur charge pass per wave',
    },
    r3: {
      deliveries: 'the rest inside a delivery window',
      description: '',
    },
  },

  tributeOfferings: {
    count: 10,
    description: 'AR overlays on scanned real objects (2 of 10 false, per mythology T10\'s "wrong delivery wakes the monster"), each with a 3s hold-tap plus a same-node witness',
  },

  ariadneThread: {
    description: 'laid node-to-node from the tribute door to a Starting Hall exit door',
    proposed: true,
  },

  felling: {
    description: 'buys a delivery window',
    blocked: true,
    note: 'Whether that window is 10s or capped at 1s is BLOCKED',
  },

  counters: [
    'D11', 'D61', 'D01/D02/D23', 'D04', 'D15', 'D13', 'D31', 'D32',
    'D190', 'D50', 'D76', 'D94', 'D107', 'D116', 'D177', 'D196', 'E07',
  ],
  counterNotes: {
    d107: 'D107 is the Airline Route Chart (Flat Earther), NOT the Pentagram (D117)',
  },

  multiUse: {
    items: ['D11 Ganesh Statue', 'and the rest'],
  },

  tvRoom: {
    used: 'between rounds only for shop (LOCKED prices) and the 40-coin mystery box (PROPOSED); crafting table usable in any phase per LOCKED C23 with the 19s channel as throttle; tribute door PROPOSED NOT in the TV room',
  },

  status: {
    title: 'The Tribute Is Due',
    genreIndex: 7,
    archetypeIndex: 'A8',
    game: 'Scavenger Hunt',
    noTraitor: true,
    minotaur: true,
    recipeSteps: 7,
    proposedSteps: true,
    winType: 'delivery',
    tributeCount: 10,
    fellingBuysWindow: true,
    fellingWindowBlocked: true,
    fellingWindowDecision: null,
    counters: 18,
  },
};

module.exports = haunt;