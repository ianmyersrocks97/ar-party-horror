const assert = require('node:assert');
const { record, verify, __resetState } = require('./index.js');

const { test, describe, beforeEach } = require('node:test');

describe('action-audit', () => {
  beforeEach(() => {
    const mod = require('./index.js');
    mod.__resetState();
  });

  test('should return LOCKED damage for spear', () => {
    const result = record('spear');
    assert.strictEqual(result.damage, 20);
    assert.strictEqual(result.damageStatus, 'LOCKED');
  });

  test('should return LOCKED damages for all locked actions', () => {
    const actions = [
      { name: 'gun', damage: 20 },
      { name: 'punch', damage: 10 },
      { name: 'spear', damage: 20 },
      { name: 'trident', damage: 20 },
      { name: 'cattleProd', damage: 10 },
      { name: 'bowShort', damage: 10 },
      { name: 'sword', damage: 20 },
      { name: 'axe', damage: 20 },
    ];
    for (const { name, damage } of actions) {
      const result = record(name);
      assert.strictEqual(result.damage, damage, `expected damage ${damage} for ${name}`);
      assert.strictEqual(result.damageStatus, 'LOCKED');
    }
  });

  test('should return OPEN status for unknown action without damage number', () => {
    const result = record('unknownAction');
    assert.strictEqual(result.status, 'OPEN');
    assert.strictEqual(result.damage, null);
    assert.strictEqual(result.name, 'unknownAction');
  });

  test('should return cooldown as null', () => {
    const result = record('gun');
    assert.strictEqual(result.cooldown, null);
  });

  test('should return cooldownStatus as DRAFT', () => {
    const result = record('gun');
    assert.strictEqual(result.cooldownStatus, 'DRAFT');
  });

  test('should return sanityCost as null', () => {
    const result = record('gun');
    assert.strictEqual(result.sanityCost, null);
  });

  test('should return sanityCostStatus as DRAFT', () => {
    const result = record('gun');
    assert.strictEqual(result.sanityCostStatus, 'DRAFT');
  });

  test('should return entry with seq starting at 1', () => {
    const result = record('gun');
    assert.strictEqual(result.entry.seq, 1);
    assert.strictEqual(result.entry.prevHash, '');
    assert.strictEqual(result.entry.type, 'attack');
  });

  test('should return entry with proper payload', () => {
    const result = record('spear');
    const payload = JSON.parse(result.entry.payload);
    assert.strictEqual(payload.name, 'spear');
    assert.strictEqual(payload.damage, 20);
  });

  test('should return valid verify for chain', () => {
    const r1 = record('gun');
    const r2 = record('spear');
    const r3 = record('punch');

    const result = verify([r1.entry, r2.entry, r3.entry]);
    assert.strictEqual(result.ok, true);
  });

  test('should fail if payload is tampered', () => {
    const r1 = record('gun');
    const r2 = record('spear');

    const tampered = [r1.entry, r2.entry];
    tampered[0].payload = JSON.stringify({ name: 'gun', damage: 99 });

    const result = verify(tampered);
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.seq, 1);
  });

  test('should fail if prevHash is broken in chain', () => {
    const r1 = record('gun');
    const r2 = record('spear');

    const broken = [r1.entry, r2.entry];
    broken[1].prevHash = 'wrong-hash';

    const result = verify(broken);
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.seq, 2);
  });

  test('should fail if hash is broken', () => {
    const r1 = record('gun');
    const r2 = record('spear');

    const broken = [r1.entry, r2.entry];
    broken[1].hash = 'wrong-hash';

    const result = verify(broken);
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.seq, 2);
  });

  test('should fail if seq is wrong', () => {
    const r1 = record('gun');
    const r2 = record('spear');

    const wrongSeq = [r1.entry, r2.entry];
    wrongSeq[1].seq = 99;

    const result = verify(wrongSeq);
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.seq, 99);
  });

  test('should return ok for single entry', () => {
    const r1 = record('gun');
    const result = verify([r1.entry]);
    assert.strictEqual(result.ok, true);
  });

  test('should return ok for empty entries', () => {
    const result = verify([]);
    assert.strictEqual(result.ok, true);
  });
});