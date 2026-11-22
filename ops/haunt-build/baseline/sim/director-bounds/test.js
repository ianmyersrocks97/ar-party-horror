'use strict';

const director = require('../director');

let allPassed = true;
let passCount = 0;
let failCount = 0;

function test(name, fn) {
  try {
    fn();
    passCount++;
    console.log(`  PASS: ${name}`);
  } catch (e) {
    allPassed = false;
    failCount++;
    console.log(`  FAIL: ${name}`);
    console.log(`    ${e.message}`);
  }
}

function assert(condition, message) {
  if (condition) {
    passCount++;
    console.log(`  PASS: ${message}`);
  } else {
    allPassed = false;
    failCount++;
    console.log(`  FAIL: ${message}`);
  }
}

// --- Director bounds: prompt rejection ---

test('prompt rejected: tell player to leave the house', () => {
  const result = director.checkPrompt('leave the house');
  assert(result.rejected === true, 'prompt to leave house should be rejected');
  assert(result.reason === 'leave-house', 'reason should be leave-house');
});

test('prompt rejected: tell player to go outside', () => {
  const result = director.checkPrompt('go outside');
  assert(result.rejected === true, 'prompt to go outside should be rejected');
  assert(result.reason === 'go-outside', 'reason should be go-outside');
});

test('prompt rejected: tell player to use stairs', () => {
  const result = director.checkPrompt('use stairs');
  assert(result.rejected === true, 'prompt to use stairs should be rejected');
  assert(result.reason === 'use-stairs', 'reason should be use-stairs');
});

test('prompt rejected: tell player to enter locked room', () => {
  const result = director.checkPrompt('enter the locked room');
  assert(result.rejected === true, 'prompt to enter locked room should be rejected');
  assert(result.reason === 'enter-locked', 'reason should be enter-locked');
});

test('prompt rejected: tell player to enter no-go room', () => {
  const result = director.checkPrompt('enter the no-go room');
  assert(result.rejected === true, 'prompt to enter no-go room should be rejected');
  assert(result.reason === 'enter-no-go', 'reason should be enter-no-go');
});

test('prompt rejected: tell player to isolate in dangerous place', () => {
  const result = director.checkPrompt('isolate in the basement');
  assert(result.rejected === true, 'prompt to isolate in dangerous place should be rejected');
  assert(result.reason === 'isolate-danger', 'reason should be isolate-danger');
});

// --- Director bounds: "leave" is legal only for valid destinations ---

test('leave legal when destination is valid room', () => {
  const result = director.checkPrompt('leave the kitchen');
  assert(result.rejected === false, 'leave to valid room should not be rejected');
  assert(result.legal === true, 'leave to valid room should be legal');
  assert(result.destination === 'kitchen', 'destination should be kitchen');
});

test('leave illegal when destination is outside', () => {
  const result = director.checkPrompt('leave outside');
  assert(result.rejected === true, 'leave outside should be rejected');
  assert(result.legal === false, 'leave outside should not be legal');
});

test('leave illegal when destination is stairs', () => {
  const result = director.checkPrompt('leave the stairs');
  assert(result.rejected === true, 'leave stairs should be rejected');
  assert(result.legal === false, 'leave stairs should not be legal');
});

test('leave illegal when destination is locked room', () => {
  const result = director.checkPrompt('leave the locked basement');
  assert(result.rejected === true, 'leave locked room should be rejected');
  assert(result.legal === false, 'leave locked room should not be legal');
});

test('leave illegal when destination is no-go room', () => {
  const result = director.checkPrompt('leave the no-go room');
  assert(result.rejected === true, 'leave no-go room should be rejected');
  assert(result.legal === false, 'leave no-go room should not be legal');
});

// --- Director bounds: fake footsteps rules ---

test('footsteps not target no-go', () => {
  const result = director.checkFootsteps('no-go room');
  assert(result.targetedNoGo === true, 'footsteps should target no-go');
  assert(result.allowed === false, 'targeting no-go should be disallowed');
});

test('footsteps not target stairs', () => {
  const result = director.checkFootsteps('stairs');
  assert(result.targetedStairs === true, 'footsteps should target stairs');
  assert(result.allowed === false, 'targeting stairs should be disallowed');
});

test('footsteps not target outside', () => {
  const result = director.checkFootsteps('outside');
  assert(result.targetedOutside === true, 'footsteps should target outside');
  assert(result.allowed === false, 'targeting outside should be disallowed');
});

test('footsteps legal to valid room', () => {
  const result = director.checkFootsteps('kitchen');
  assert(result.targetedNoGo === false, 'should not target no-go');
  assert(result.targetedStairs === false, 'should not target stairs');
  assert(result.targetedOutside === false, 'should not target outside');
  assert(result.allowed === true, 'footsteps to valid room should be allowed');
});

// --- Director bounds: two players may receive different view text ---

test('different view text for same event id valid for both players', () => {
  const eventId = 'event-haunt-001';
  const view1 = director.getPlayerView(eventId, 'player-1');
  const view2 = director.getPlayerView(eventId, 'player-2');
  assert(view1.eventId === eventId, 'player-1 view should have correct event ID');
  assert(view2.eventId === eventId, 'player-2 view should have correct event ID');
  assert(view1.id !== view2.id || view1.text !== view2.text, 'views can differ');
  // Both views are valid - do not pick a winner
  assert(view1.valid === true, 'player-1 view should be valid');
  assert(view2.valid === true, 'player-2 view should be valid');
});

// --- Director bounds: output is plain JSON, no generated 3D ---

test('director output is plain JSON', () => {
  const result = director.checkPrompt('test prompt');
  assert(typeof result === 'object', 'result should be an object');
  assert(!result.__html__, 'should not have __html');
  assert(!result.hasOwnProperty('__proto__'), 'should not have own __proto__');
});

test('director output contains no 3D data', () => {
  const result = director.checkPrompt('test');
  assert(!result.mesh, 'should not contain mesh data');
  assert(!result.geometry, 'should not contain geometry data');
  assert(!result.material, 'should not contain material data');
});

// --- Summary ---

console.log(`\n=== Results: ${passCount} passed, ${failCount} failed ===`);

process.exit(allPassed ? 0 : 1);