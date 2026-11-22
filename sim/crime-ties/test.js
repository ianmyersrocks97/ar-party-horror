'use strict';

const { describe, it } = require('node:test');
const { strictEqual, deepStrictEqual, ok } = require('node:assert/strict');
const { crimeTie, applyTie } = require('./index.js');

describe('surviving crime ties', () => {
  it('locks COM-21 khopesh, COM-23 katana, COM-24 war hammer, COM-25 macuahuitl', () => {
    const names = {
      'COM-21': 'khopesh',
      'COM-23': 'katana',
      'COM-24': 'war hammer',
      'COM-25': 'macuahuitl',
    };
    for (const [id, name] of Object.entries(names)) {
      const row = crimeTie(id);
      strictEqual(row.id, id);
      strictEqual(row.name, name);
      strictEqual(row.crimeTie, id);
      strictEqual(row.status, 'LOCKED');
    }
  });

  it('locks COM-27 Dory Spear with needsConfirm false', () => {
    const spear = crimeTie('COM-27');
    strictEqual(spear.id, 'COM-27');
    strictEqual(spear.name, 'Dory Spear');
    strictEqual(spear.crimeTie, 'COM-27');
    strictEqual(spear.status, 'LOCKED');
    strictEqual(spear.needsConfirm, false);
  });
});

describe('ties removed', () => {
  it('COM-26 is Kanabo, myth oni, crimeTie null, not the spear', () => {
    const row = crimeTie('COM-26');
    strictEqual(row.name, 'Kanabo');
    strictEqual(row.myth, 'oni');
    strictEqual(row.crimeTie, null);
    strictEqual(row.needsConfirm, undefined);
    strictEqual(row.caseName, undefined);
    ok(row.crimeTie !== 'COM-27');
  });

  it('COM-29 trident is myth Poseidon with no poison tie', () => {
    const row = crimeTie('COM-29');
    strictEqual(row.name, 'trident');
    strictEqual(row.myth, 'Poseidon');
    strictEqual(row.crimeTie, null);
    strictEqual(row.poison, undefined);
  });

  it('E11 Mars Sword is myth Mars, crimeTie null', () => {
    const row = crimeTie('E11');
    strictEqual(row.name, 'Mars Sword');
    strictEqual(row.myth, 'Mars');
    strictEqual(row.crimeTie, null);
  });

  it('21P Block Glock is level 3 belief and never crime-tied', () => {
    const row = crimeTie('21P');
    strictEqual(row.name, 'Block Glock');
    strictEqual(row.level, 3);
    strictEqual(row.belief, true);
    strictEqual(row.crimeTie, null);
  });
});

describe('unknown and applyTie', () => {
  it('unknown id is crimeTie null and status OPEN', () => {
    deepStrictEqual(crimeTie('COM-22'), { crimeTie: null, status: 'OPEN' });
    deepStrictEqual(crimeTie('NO-SUCH'), { crimeTie: null, status: 'OPEN' });
  });

  it('applyTie on COM-23 keeps damage 20, tier mythology, price 60', () => {
    const out = applyTie('COM-23', 20, 'mythology', 60);
    strictEqual(out.damage, 20);
    strictEqual(out.tier, 'mythology');
    strictEqual(out.price, 60);
    strictEqual(out.tie.crimeTie, 'COM-23');
    strictEqual(out.tie.status, 'LOCKED');
    strictEqual(out.tie.name, 'katana');
  });

  it('a tie does not change the given damage, tier, or price', () => {
    const gone = applyTie('COM-26', 4, 'basic', 1);
    strictEqual(gone.damage, 4);
    strictEqual(gone.tier, 'basic');
    strictEqual(gone.price, 1);
    strictEqual(gone.tie.crimeTie, null);
    const gun = applyTie({ id: '21P' }, 9, 'belief', 40);
    strictEqual(gun.damage, 9);
    strictEqual(gun.tier, 'belief');
    strictEqual(gun.price, 40);
    strictEqual(gun.tie.crimeTie, null);
    strictEqual(gun.tie.level, 3);
  });
});
