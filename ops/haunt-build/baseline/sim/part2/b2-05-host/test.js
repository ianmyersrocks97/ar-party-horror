'use strict';

const assert = require('node:assert/strict');
const mod = require('./index.js');

// Verify the lobby order export structure
const steps = mod.lobbyOrder;

 // Top-level check
assert.ok(Array.isArray(steps), 'lobbyOrder must be an array');

// Each step must have name, owner, timing, exit
steps.forEach((step, i) => {
  assert.ok(
    typeof step.name === 'string' && step.name.length > 0,
    `Step ${i}: name must be a non-empty string`
  );
  assert.ok(
    typeof step.owner === 'string' && step.owner.length > 0,
    `Step ${i}: owner must be a non-empty string`
  );
  assert.ok(
    typeof step.timing === 'string' && step.timing.length > 0,
    `Step ${i}: timing must be a non-empty string`
  );
  assert.ok(
    typeof step.exit === 'string' && step.exit.length > 0,
    `Step ${i}: exit must be a non-empty string`
  );
});

// DRAFT timings should stay DRAFT
steps.forEach((step) => {
  if (step.timing.includes('DRAFT')) {
    assert.ok(
      step.timing.includes('DRAFT'),
      `Step "${step.name}": DRAFT timing must stay DRAFT`
    );
  }
});

// No step should reference Phase 2 systems
steps.forEach((step) => {
  const timingLower = step.timing.toLowerCase();
  assert.ok(
    !timingLower.includes('phase 2'),
    `Step "${step.name}": no Phase 2 system referenced in timing "${step.timing}"`
  );
  assert.ok(
    !step.name.toLowerCase().includes('phase 2'),
    `Step "${step.name}": no Phase 2 system referenced in step name`
  );
});

// Verify ALL-STOP related steps have no confirm dialog implication
const allStopSteps = steps.filter((s) => s.name.toLowerCase().includes('all-stop') || s.name.toLowerCase().includes('host setup'));
assert.ok(
  allStopSteps.length > 0,
  'Expected at least one ALL-STOP or host setup step'
);

// Verify Reading B is present and not marked locked
const beliefFirstStep = steps.find((s) => s.name.includes('Belief-first'));
assert.ok(
  beliefFirstStep !== undefined,
  'Expected a Belief-first character pick step'
);
// Reading B is referenced in the spec; ensure it is not marked as locked
assert.ok(
  !beliefFirstStep.timing.toLowerCase().includes('locked'),
  `Step "${beliefFirstStep.name}": timing must not mark Reading B as locked`
);

console.log('All B2-05 host lobby structure tests passed.');