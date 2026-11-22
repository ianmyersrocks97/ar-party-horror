const { test } = require('node:test')
const assert = require('node:assert/strict')

const { windowFor, windowForOther, POLICY } = require('./index')

test('trigger 10 => start 7 end 15 DRAFT', () => {
  const result = windowFor(10)
  assert.strictEqual(result.start, 7)
  assert.strictEqual(result.end, 15)
  assert.strictEqual(result.status, 'DRAFT')
})

test('kind "debrief" is OPEN with no numbers', () => {
  const result = windowForOther('debrief')
  assert.strictEqual(result.status, 'OPEN')
  assert.ok(!('start' in result))
  assert.ok(!('end' in result))
})

test('four policy flags', () => {
  assert.strictEqual(POLICY.localOnly, true)
  assert.strictEqual(POLICY.deletedAfterPartyNight, true)
  assert.strictEqual(POLICY.frontCameraOptInRequired, true)
  assert.strictEqual(POLICY.publicUploadDefault, false)
})
