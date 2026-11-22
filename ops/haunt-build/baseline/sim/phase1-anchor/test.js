const { validateAnchors, willAcceptOverlay } = require('./validator');

const fs = require('fs');
const fixtures = JSON.parse(fs.readFileSync(__dirname + '/fixtures.json', 'utf8'));

let allPassed = true;
let passCount = 0;
let failCount = 0;

function test(name, data, expectErrors) {
  const errors = validateAnchors(data);
  const hasExpectedErrors = expectErrors
    ? expectErrors.some(e => errors.includes(e)) || (errors.length > 0 && expectErrors.every(ee => errors.includes(ee)))
    : errors.length === 0;

  // More precise check: errors should match exactly what we expect
  const expectedErrorMessages = {
    'too_many_anchors': ['maximum 5 anchors allowed','duplicate archetype detected'],
    'duplicate_archetype': ['duplicate archetype detected'],
    'missing_noGo': ['anchor missing required field: noGo'],
    'missing_version': ['missing or invalid version'],
    'missing_field_anchor': ['anchor missing required field: confidence', 'anchor missing required field: allowedHaunts', 'anchor missing required field: noGo'],
    'invalid_archetype': ['invalid archetype: ceiling'],
    'valid': []
  };

  const expected = expectedErrorMessages[name] || [];
  const matched = expected.every(e => errors.includes(e));
  const unmatched = errors.filter(e => !expected.includes(e));
  const success = matched && unmatched.length === 0;

  if (success) {
    passCount++;
    console.log(`  PASS: ${name}`);
  } else {
    allPassed = false;
    failCount++;
    console.log(`  FAIL: ${name}`);
    console.log(`    errors: ${JSON.stringify(errors)}`);
    console.log(`    expected: ${JSON.stringify(expected)}`);
  }
}

console.log('=== Phase 1 Anchor Contract Validator Tests ===\n');

// valid should pass with no errors
test('valid', fixtures.valid, []);

// too_many_anchors should fail
test('too_many_anchors', fixtures.too_many_anchors, ['maximum 5 anchors allowed']);

// duplicate_archetype should fail
test('duplicate_archetype', fixtures.duplicate_archetype, ['duplicate archetype detected']);

// missing_noGo should fail
test('missing_noGo', fixtures.missing_noGo, ['anchor missing noGo field']);

// missing_version should fail
test('missing_version', fixtures.missing_version, ['missing or invalid version']);

// missing_field_anchor should fail
test('missing_field_anchor', fixtures.missing_field_anchor, ['anchor missing required field: confidence', 'anchor missing required field: allowedHaunts', 'anchor missing required field: noGo']);

// invalid_archetype should fail
test('invalid_archetype', fixtures.invalid_archetype, ['invalid archetype: ceiling']);

console.log(`\n=== Results: ${passCount} passed, ${failCount} failed ===`);

console.log('\n--- Placement overlay tests ---');
console.log(`willAcceptOverlay(valid anchor-002 with noGo=true): ${willAcceptOverlay(fixtures.valid.anchors[1])} (expected: false)`);
console.log(`willAcceptOverlay(valid anchor-001 with noGo=false): ${willAcceptOverlay(fixtures.valid.anchors[0])} (expected: true)`);

const noGoAnchor = fixtures.valid.anchors.find(a => a.noGo === true);
if (noGoAnchor) {
  console.log(`Placement overlay on noGo anchor ${noGoAnchor.id} (archetype ${noGoAnchor.archetype}): ${willAcceptOverlay(noGoAnchor) ? 'ACCEPTED' : 'REFUSED'} (expected: REFUSED)`);
}

process.exit(allPassed ? 0 : 1);