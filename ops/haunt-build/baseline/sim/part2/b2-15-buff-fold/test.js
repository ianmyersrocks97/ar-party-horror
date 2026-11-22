'use strict';

const { fold } = require('./index');

const result = fold();

// Test: fold().ok is false when masters are absent
if (result.ok !== false) {
  throw new Error(`FAIL: expected fold().ok to be false, got ${result.ok}`);
}

// Test: rowsWritten is 0
if (result.rowsWritten !== 0) {
  throw new Error(`FAIL: expected rowsWritten to be 0, got ${result.rowsWritten}`);
}

// Test: reason is MISSING_MASTERS
if (result.reason !== 'MISSING_MASTERS') {
  throw new Error(`FAIL: expected reason to be "MISSING_MASTERS", got "${result.reason}"`);
}

console.log('PASS: all tests passed');