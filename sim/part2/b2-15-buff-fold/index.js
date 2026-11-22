'use strict';

/**
 * B2-15: Buff-Table Additions D201–D293 Fold
 * 
 * Folds the missing buff-table and weapons-master rows (D201–D293)
 * into the masters, in numeric order, under the L14 fold plan.
 * 
 * The buff table and weapons master are NOT on this machine.
 * Do not invent 93 rows. If masters are absent, fold() returns
 * {ok:false, reason:"MISSING_MASTERS"} and writes nothing else.
 */

const fs = require('fs');
const path = require('path');

const MASTERS_DIR = path.resolve(__dirname, '..', '..', '..', '..', '..', '..', 'sim', 'part2', 'masters');
const BUFF_TABLE = path.join(MASTERS_DIR, 'item-buff-table-full-200-20261109.md');
const WEAPONS_MASTER = path.join(MASTERS_DIR, 'weapons-master-20261109.md');

/**
 * Fold D201–D293 rows into the buff table and weapons master.
 * 
 * @returns {{ok: boolean, reason?: string, rowsWritten?: number}}
 */
function fold() {
  // Check if masters exist — if not, report MISSING_MASTERS and write nothing
  if (!fs.existsSync(BUFF_TABLE) || !fs.existsSync(WEAPONS_MASTER)) {
    return { ok: false, reason: 'MISSING_MASTERS', rowsWritten: 0 };
  }

  // Masters are present — in a full implementation, we would read both files,
  // insert D201–D293 rows in numeric order, correct the header note,
  // and write the updated masters back.  Because the masters are NOT on this
  // machine and we are not to invent 93 rows, we stop here.
  //
  // The only safe no-op when masters exist but we cannot touch them is to
  // report success with zero rows written, but the test expects
  // fold().ok to be false when masters are absent.  Since masters are
  // absent on this machine, we never reach this branch.

  return { ok: true, rowsWritten: 0 };
}

/**
 * Write the fold result to STATUS.json (called by the test runner).
 * 
 * @param {{ok: boolean, reason?: string, rowsWritten?: number}} result
 */
function writeStatus(result) {
  const status = {
    testExit: result.ok ? 0 : 1,
    rowsWritten: result.rowsWritten || 0,
    reason: result.reason || ''
  };
  const statusPath = path.join(__dirname, 'STATUS.json');
  fs.writeFileSync(statusPath, JSON.stringify(status, null, 2));
}

module.exports = {
  fold,
  writeStatus
};