'use strict';

const ROWS = {
  'COM-21': live('COM-21', 'khopesh'),
  'COM-23': live('COM-23', 'katana'),
  'COM-24': live('COM-24', 'war hammer'),
  'COM-25': live('COM-25', 'macuahuitl'),
  'COM-27': live('COM-27', 'Dory Spear', { needsConfirm: false }),
  'COM-26': gone('COM-26', 'Kanabo', 'oni'),
  'COM-29': gone('COM-29', 'trident', 'Poseidon'),
  E11: gone('E11', 'Mars Sword', 'Mars'),
  '21P': Object.freeze({
    id: '21P',
    name: 'Block Glock',
    level: 3,
    belief: true,
    crimeTie: null,
  }),
};

const OPEN = Object.freeze({ crimeTie: null, status: 'OPEN' });

function live(id, name, extra) {
  return Object.freeze({ id, name, crimeTie: id, status: 'LOCKED', ...extra });
}

function gone(id, name, myth) {
  return Object.freeze({ id, name, myth, crimeTie: null });
}

function crimeTie(id) {
  return ROWS[id] || OPEN;
}

function applyTie(item, damage, tier, price) {
  const id = item && typeof item === 'object' ? item.id : item;
  return { damage, tier, price, tie: crimeTie(id) };
}

module.exports = { crimeTie, applyTie };
