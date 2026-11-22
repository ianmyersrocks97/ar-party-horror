/**
 * weapon-tier V1 - tier multiplier function.
 * 
 * Computes the damage multiplier based on weapon tier and religious match status.
 * Applied to a caller-supplied base damage at hit time.
 * 
 * Inputs: level - weapon tier (1=Basic, 2=Mythology, 3=Belief),
 *         religiousMatch - boolean indicating religious alignment match
 * Outputs: multiplier number
 */

// Tier multiplier lookup
function tierMultiplier(level, religiousMatch) {
  if (level === 1) {
    return 1;
  }
  if (level === 2) {
    return 1.3;
  }
  if (level === 3) {
    if (religiousMatch) {
      return 1.8;
    }
    return 1.5;
  }
  return 1;
}

module.exports = { tierMultiplier };