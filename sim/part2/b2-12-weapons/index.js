'use strict';

// Weapon-Gap Items (B2-12) — status and fold plan for D261–D294.
// This branch does NOT fold items into the masters; B2-15 performs the fold.
// All export values reflect the L10 verified state (2026-11-10).

module.exports = {
  // Fold gate: x/z values must remain unset for D261–D294
  xzAssigned: false,

  // Fold state: D294 is already folded; the rest are not folded into masters
  folded: false,

  // D287 and D288 are SUPERSEDED history, never reused as live items
  d287Live: false,
  d288Live: false,

  // Item statuses per the L10 verified state
  items: {
    // SUPERSEDED — kept as history, never reused
    d287: {
      status: 'SUPERSEDED',
      name: 'Offering Plate',
      belief: null,
      role: null,
      damage: null,
      uses: null,
      tier: null,
      gesture: null,
      secondary: null,
      learningCurve: 'SUPERSEDED: Offering Plate / Green Jell-O Mold replaced by D290/D291'
    },

    d288: {
      status: 'SUPERSEDED',
      name: 'Green Jell-O Mold',
      belief: null,
      role: null,
      damage: null,
      uses: null,
      tier: null,
      gesture: null,
      secondary: null,
      learningCurve: 'SUPERSEDED: Offering Plate / Green Jell-O Mold replaced by D290/D291'
    },

    // STANDS as complete draft spec but appears nowhere in masters
    d289: {
      status: 'STANDS',
      name: 'Maccabee Hammer',
      belief: 'Jewish',
      role: 'melee',
      damage: 10,
      uses: 3,  // base 1–3 +1/level (standard 3 +1/level); durability 10/20/30 in weapons-master
      tier: 'L3 Belief 150% (180% on religious match)',
      gesture: '07M',
      secondary: 'melee swing',
      learningCurve: 'Jewish melee, 07M — stands as complete draft spec'
    },

    // Damage-only stubs in crafting spec (§5.1/§5.2)
    d290: {
      status: 'STUB',
      name: 'Communion Wafers',
      belief: 'Mega Church',
      role: 'projectile',
      damage: 10,
      uses: 3,
      tier: 'L3 Belief 150%',
      gesture: null,
      secondary: 'thrown projectile',
      learningCurve: 'damage-only stub in crafting spec (§5.1); five cells PROPOSED from thrown-item pattern'
    },

    d291: {
      status: 'STUB',
      name: 'Golden Tablets',
      belief: 'Mormon',
      role: 'projectile',
      damage: 10,
      uses: 3,
      tier: 'L3 Belief 150%',
      gesture: null,
      secondary: 'thrown projectile',
      learningCurve: 'damage-only stub in crafting spec (§5.2); "really not gold and they\'re hollow"'
    },

    // Belief 22 weapons, USER-LOCKED, missing from weapons master and buff table
    d292: {
      status: 'USER-LOCKED',
      name: 'Pocket Fentanyl',
      belief: '22',
      role: 'weapon',
      damage: null,
      uses: null,
      tier: null,
      gesture: null,
      secondary: null,
      learningCurve: 'Belief 22 weapon; art is user-made; DoT pile-on BLOCKED (merge C16)'
    },

    d293: {
      status: 'USER-LOCKED',
      name: 'Used Needle',
      belief: '22',
      role: 'weapon',
      damage: null,
      uses: null,
      tier: null,
      gesture: null,
      secondary: null,
      learningCurve: 'Belief 22 weapon; art is user-made'
    },

    // Already folded — weapons-master 04P row, buff-table row, class-file Belief 4 item 11
    d294: {
      status: 'FOLDED',
      name: 'Spicy Pocket Sand',
      belief: '4',
      role: 'projectile',
      damage: 80,  // same-sect; 68 other-sect (PROPOSED locked)
      uses: 3,     // base 1–3 +1/level; durability carried in Part B (uses ≠ durability)
      tier: 'L1 Belief 100%',
      gesture: 'sand throw',
      secondary: '+DoT +30s silence',
      learningCurve: 'Sikh mirror of Unnoticed Dose; Spiced Steel locked; fractional-damage rounding (other-sect L1 → 18.7) is open question (L19-OQ)'
    }
  },

  // 6-step fold plan (L10 order), gated on x/z unset for D261–D294
  foldPlan: [
    'locks',
    'buff table',
    'weapons master',
    'class/new-beliefs',
    'catalogue/multi-use',
    'mapping via generator',
    'shop/box/TV'
  ],

  // Gate: x/z values unset for all of D261–D294
  gate: 'x/z unset for all of D261–D294',

  // Blockers
  blockers: {
    dotPileOn: 'D292/D294 DoT tier-scaling / pile-on is BLOCKED (merge C16)'
  }
};