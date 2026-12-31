import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  allWallStyles,
  allowedTiersForRound,
  baseIntensityForRound,
  maxScarsForRound,
  selectStyleForRound,
} from '../dist/wall-styles.js';
import { createStyleRoutes } from '../dist/style-textures.js';

test('wall_styles_catalog defines exactly 30 styles and enforces round escalation curve', () => {
  const styles = allWallStyles();
  assert.equal(styles.length, 30);
  const ids = new Set(styles.map((s) => s.style_id));
  assert.equal(ids.size, 30);
  assert.equal(styles[0].style_id, 'FP_01_CLEAN_DRYWALL');
  assert.equal(styles[29].style_id, 'FP_30_FALSE_DOORWAYS');

  assert.deepEqual(allowedTiersForRound(1), [1, 1]);
  assert.deepEqual(allowedTiersForRound(2), [1, 2]);
  assert.deepEqual(allowedTiersForRound(3), [2, 3]);
  assert.deepEqual(allowedTiersForRound(4), [3, 4]);
  assert.deepEqual(allowedTiersForRound(5), [4, 5]);
  assert.deepEqual(allowedTiersForRound(6), [5, 6]);
  assert.deepEqual(allowedTiersForRound(9), [5, 6]);

  assert.equal(baseIntensityForRound(1), 0.15);
  assert.equal(baseIntensityForRound(6), 1.0);
  assert.equal(maxScarsForRound(1), 1);
  assert.equal(maxScarsForRound(5), 5);
  assert.equal(maxScarsForRound(7), 32);

  const kidStyle = selectStyleForRound({ roundNumber: 6, kidMode: true, seed: 3 });
  assert.ok(kidStyle.tier <= 2);
  const kidRound1 = selectStyleForRound({ roundNumber: 1, kidMode: true, seed: 9 });
  assert.equal(kidRound1.tier, 1, 'Kid Mode Round 1 must strictly stay in Tier 1');
  const kidRound1Override = selectStyleForRound({
    roundNumber: 1,
    kidMode: true,
    votedStyleId: 'FP_07_CENTURY_BRICK',
    overrideTier: true,
    seed: 9,
  });
  assert.equal(kidRound1Override.tier, 1, 'Kid Mode Round 1 must stay Tier 1 even with overrideTier');
  const organic = selectStyleForRound({ roundNumber: 6, preferTags: ['organic', 'body_horror'], seed: 1 });
  assert.equal(organic.style_id, 'FP_26_ORGANIC_FLESH');
});

test('style texture HTTP server serves 256x256 PNGs with ETag/304 and .ktx2 404 fallback', async () => {
  const cacheDir = mkdtempSync(join(tmpdir(), 'haunt-styles-test-'));
  const app = express();
  app.use(createStyleRoutes({ cacheDir }));
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const catRes = await fetch(`${base}/api/styles/catalog`);
    assert.equal(catRes.status, 200);
    const cat = await catRes.json();
    assert.equal(cat.styles.length, 30);
    assert.equal(cat.png_fallback, true);

    const pngRes = await fetch(`${base}/styles/fp07/albedo.png`);
    assert.equal(pngRes.status, 200);
    assert.equal(pngRes.headers.get('content-type'), 'image/png');
    const etag = pngRes.headers.get('etag');
    assert.ok(etag);
    const buf = Buffer.from(await pngRes.arrayBuffer());
    // PNG magic signature + IHDR dimensions 256x256
    assert.deepEqual([...buf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.equal(buf.readUInt32BE(16), 256);
    assert.equal(buf.readUInt32BE(20), 256);

    const cachedRes = await fetch(`${base}/styles/fp07/albedo.png`, { headers: { 'If-None-Match': etag } });
    assert.equal(cachedRes.status, 304);
    assert.equal(cachedRes.headers.get('etag'), etag);
    assert.ok(cachedRes.headers.get('cache-control'));

    const ktxRes = await fetch(`${base}/styles/fp07/albedo.ktx2`);
    assert.equal(ktxRes.status, 404);
    assert.equal(ktxRes.headers.get('x-fallback-png'), '/styles/fp07/albedo.png');
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    rmSync(cacheDir, { recursive: true, force: true });
  }
});
