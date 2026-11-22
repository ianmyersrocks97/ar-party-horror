'use strict'

/**
 * Validates that a phase's duration (done - start) is within the locked 2-second bound.
 * 
 * A within({ phase, start, done }) call is legal when:
 *   - done >= start
 *   - done - start <= 2 (the locked 2-second bound)
 * 
 * Phases lobby, scan, play, and ended all use the same 2-second bound.
 * A done time of start + 2.01 is illegal. start + 2 is legal.
 * 
 * @param {Object} obj - The object with phase, start, and done properties
 * @param {string} obj.phase - The phase name (lobby, scan, play, ended)
 * @param {number} obj.start - The start time
 * @param {number} obj.done - The done time
 * @returns {boolean} - true if within the bound, false otherwise
 */
function within({ phase, start, done }) {
  const duration = done - start
  return done >= start && duration <= 2
}

module.exports = { within }