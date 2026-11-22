'use strict';
const definitions = require('./robot-haunt-definitions.json');
const scenarios = definitions.scenarios.filter(s => s.id !== 'finale:H10-02').map(s => ({
  id: s.id, sourceHauntId: s.sourceHauntId, title: s.name + ' (DEV)',
  source: 'S-BOSS ' + s.sourceHauntId, status: 'DESIGN DRAFT',
  minPlayers: s.minimumPlayers, roles: s.roles, durationMs: 5000,
  instructions: s.id === 'finale:H10-01'
    ? 'Solo: hard. Deal 50 damage in five seconds to fell Talos, then every living participant holds defuse at spine for five seconds. Released holds pause progress.'
    : 'Impossible solo: four or more players required. Two players deal a combined 50 damage in five seconds. A different player uses the optional Golem Emet Scroll at mouth while a fourth holds watcher at spine. Then every living participant holds defuse for five seconds.',
  limits: 'Named anchors and targets are simulated. Full haunt phases and physical AR are pending.' + (s.id === 'finale:H10-03' ? ' The generic three-second core hold conflicts with the two-second stun and remains unavailable. The scroll is an optional source shortcut.' : '')
}));
const itemTypes = [{
  id: 'D261', name: 'Golem Emet Scroll', status: 'DRAFT; optional H10-03 lab shortcut only',
  uses: 3, cooldownMs: 20000, cost: 10, targets: ['robot-core'], eligibleScenarios: ['finale:H10-03'],
  source: 'sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md:210',
  effect: 'Wipe the word from the currently stunned simulated mech core. Disables that mech for ten seconds; then the party still must defuse.',
  blockedClauses: ['Other drone/mech and H7-03 targets, physical target view, and complete haunt progression remain pending.'],
  robotEffect: true
}];
module.exports = { scenarios, itemTypes };
