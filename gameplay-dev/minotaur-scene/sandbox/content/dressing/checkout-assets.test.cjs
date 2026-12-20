'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const crypto = require('node:crypto');
const { createSceneServer } = require('../../../server.cjs');
const storage = require('./storage.cjs');

test('each bundled room model streams from this checkout with its original catalog identity', async (t) => {
  const server = createSceneServer({ port: 0 });
  t.after(() => server.close());
  const { port } = await server.whenReady;
  const base = 'http://127.0.0.1:' + port + '/sandbox/content/api/dressing/asset/';
  const pins = storage.manifest.assets;
  assert.equal(pins.length, 8);
  for (const pin of pins) {
    const row = storage.assets.get(pin.id);
    const response = await fetch(base + encodeURIComponent(pin.id));
    assert.equal(response.status, 200, pin.file);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), pin.sourceSha256);
    assert.equal(row.approvedRoot, path.resolve(__dirname, '../../../../asset-lab/assets'));
    assert.equal(row.sourcePath, path.join(row.approvedRoot, pin.file));
    assert.equal(row.credit, pin.credit);
  }
  for (const row of storage.registry.entries.filter((a) => a.scope !== 'approved-polyfork')) {
    assert.deepEqual(storage.assets.get(row.id), row);
  }
});
