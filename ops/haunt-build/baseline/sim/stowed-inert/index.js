const EQUIP_SECONDS = { value: 1, status: 'DRAFT' }

function holdState({ location, kind, equipElapsed }) {
  const equipSeconds = EQUIP_SECONDS
  if (location === 'bag' && kind === 'weapon') {
    return { protects: false, blocks: false, canAttack: false, equipSeconds }
  }
  if (location === 'bag' && kind === 'shield') {
    return { protects: false, blocks: false, equipSeconds }
  }
  if (location === 'hand' && kind === 'weapon') {
    return { canAttack: equipElapsed >= 1, equipSeconds }
  }
  if (location === 'hand' && kind === 'shield') {
    return { blocks: true, equipSeconds }
  }
  return { protects: false, blocks: false, canAttack: false, equipSeconds }
}

module.exports = { holdState }
