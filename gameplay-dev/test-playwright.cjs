'use strict';

const path = require('node:path');

// Respect an explicit installation. Otherwise Node checks host/node_modules and the repo root.
const requested = process.env.HAUNT_PLAYWRIGHT_MODULE || 'playwright';
let entry;
try {
  entry = require.resolve(requested, { paths: [path.join(__dirname, '..', 'host')] });
} catch (cause) {
  if (cause.code !== 'MODULE_NOT_FOUND') throw cause;
  throw new Error(`Cannot resolve "${requested}". Install Playwright in the repo or set HAUNT_PLAYWRIGHT_MODULE to its path.`, { cause });
}

module.exports = require(entry);
