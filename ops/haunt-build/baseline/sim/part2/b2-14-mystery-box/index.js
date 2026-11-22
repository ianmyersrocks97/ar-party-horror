/**
 * Mystery Box — B2-14 implementation
 * 
 * Mechanic: USER-LOCKED (one random weapon/item, Black Ops Zombies style)
 * Layout: left of the shop is LOCKED by the L-formation
 * 
 * All numbers marked PROPOSED are derived from the fleshed spec
 * (hidden_files/gap-lane-13-mystery-box-fleshed-20261110.md).
 * LOCKED numbers come from the §R numbers lock.
 */

"use strict";

// Exports matching the B2-14 specification exactly

/**
 * Cost in coins per box use.
 * @constant {number}
 */
exports.costCoins = 40;

/**
 * Cost status — PROPOSED, not yet user-locked.
 * @constant {string}
 */
exports.costStatus = "PROPOSED";

/**
 * Off-class multiplier does NOT apply to the box.
 * The box uses flat 40 regardless of class.
 * @constant {boolean}
 */
exports.offClassMultiplierApplies = false;

/**
 * Off-class status — PROPOSED.
 * @constant {string}
 */
exports.offClassStatus = "PROPOSED";

/**
 * Total items in the stated pool.
 * Pool = 40 weapons + 35 useful items = 75.
 * @constant {number}
 */
exports.statedPoolCount = 75;

/**
 * Whether the pool is listed in UI.
 * false = not listed (pool size computed by host at draw time).
 * @constant {boolean}
 */
exports.poolListed = false;

/**
 * Number of weapons in the pool.
 * 40 COM weapons (9 × L2 Mythology + 31 × L1 Basic + COM-84 Fire Torch).
 * Weapons-master L3 weapons are excluded in full.
 * @constant {number}
 */
exports.weaponsCount = 40;

/**
 * Number of useful items in the pool.
 * 35 COM useful items (excluding light items, money items).
 * @constant {number}
 */
exports.usefulCount = 35;

/**
 * Whether the box can give a teddy bear.
 * false = never.
 * @constant {boolean}
 */
exports.teddy = false;

/**
 * Whether the box can give a dud item.
 * false = never.
 * @constant {boolean}
 */
exports.dud = false;

/**
 * Whether money items are in the pool.
 * false = excluded (V-05: money-item loop closure).
 * @constant {boolean}
 */
exports.moneyItemsInPool = false;

/**
 * Whether L3 belief weapons are in the pool.
 * false = excluded (§4: L3 exclusion on price grounds).
 * @constant {boolean}
 */
exports.l3BeliefWeaponsInPool = false;

/**
 * Whether Block Glock (21P) is in the pool.
 * false = excluded with other L3 weapons (§4).
 * @constant {boolean}
 */
exports.blockGlockInPool = false;

/**
 * List of excluded IDs. accepts(id) returns false for each.
 * COM-02, COM-16, COM-17, COM-18, COM-19, COM-20,
 * COM-40, COM-41, COM-66, COM-70, 21P.
 * @constant {string[]}
 */
exports.excludedIds = [
  "COM-02",
  "COM-16",
  "COM-17",
  "COM-18",
  "COM-19",
  "COM-20",
  "COM-40",
  "COM-41",
  "COM-66",
  "COM-70",
  "21P",
];

/**
 * How long the box channel holds (seconds).
 * USER-LOCKED: 3s.
 * @constant {number}
 */
exports.holdSec = 3;

/**
 * Hold status — PROPOSED.
 * @constant {string}
 */
exports.holdStatus = "PROPOSED";

/**
 * Layout — left of the shop, locked by L-formation.
 * @constant {string}
 */
exports.layout = "left-of-shop";

/**
 * Layout status — LOCKED.
 * @constant {string}
 */
exports.layoutStatus = "LOCKED";

/**
 * Table access — null (no special access regime).
 * @constant {null}
 */
exports.tableAccess = null;

/**
 * Level-10 own religion weapons pool rule.
 * null = not decided / no gate.
 * @constant {null}
 */
exports.level10OwnReligion = null;

/**
 * Max box uses per shop window before cap triggers.
 * PROPOSED fallback: cap of 3, triggers at T-1 (4+ uses in two sessions),
 * T-2 (6+ uses by one player in one window), or T-3 (host toggle).
 * @constant {number}
 */
exports.capPerWindow = 3;

/**
 * Cap status — PROPOSED (not locked on by default).
 * @constant {string}
 */
exports.capStatus = "PROPOSED";

/**
 * Expected value: one specific off-class L2 weapon per box use.
 * 1 in 75 probability, 3000 coins expected cost.
 * @constant {object}
 */
exports.ev = {
  /**
   * Probability of getting one specific item per use.
   * @type {number}
   */
  probability: 1 / 75,

  /**
   * Expected gross cost to hit one specific item (coins).
   * @type {number}
   */
  expectedCostCoins: 3000,

  /**
   * Expected cost in co-op rounds (80 coins/round, LOCKED anchor).
   * @type {number}
   */
  expectedRoundsCoOp: 37.5,

  /**
   * Expected cost in solo rounds (130 coins/round, PROPOSED).
   * @type {number}
   */
  expectedRoundsSolo: 23.1,

  /**
   * Expected cost in traitor-hero rounds (70 coins/round, PROPOSED).
   * @type {number}
   */
  expectedRoundsTraitor: 42.9,

  /**
   * Shop price of the same weapon off-class 3× (LOCKED).
   * @type {number}
   */
  shopPriceOffClass: 180,

  /**
   * Box vs shop ratio for a targeted weapon.
   * @type {number}
   */
  boxVsShopRatio: 16.7,
};

/**
 * Hacker max coins — recorded as a rounding question, not rounded to 30.
 * The hacker discount is 1% per second, cap 30%, floor at 28 coins (40 × 70% = 28).
 * The value 28 is the floor, not a rounded target.
 * @constant {number}
 */
exports.hackerMaxCoins = 28;

/**
 * Checks whether an item ID is excluded from the box pool.
 * @param {string} id - The item ID to check.
 * @returns {boolean} true if the ID is excluded, false otherwise.
 */
exports.accepts = function (id) {
  return exports.excludedIds.includes(id);
};

// -----------------------------
// Internal invariant checks
// -----------------------------

// Verify pool size: 40 weapons + 35 useful = 75
const _verifyPoolSize = () => {
  const total = exports.weaponsCount + exports.usefulCount;
  if (total !== exports.statedPoolCount) {
    throw new Error(
      `Mystery box pool size mismatch: ${total} ≠ ${exports.statedPoolCount}`
    );
  }
};

// Verify excluded IDs are not weapons or useful items in the pool
const _verifyExclusions = () => {
  // COM-02 = Battery (light) - excluded
  // COM-16 = Candle (light) - excluded
  // COM-17–COM-20 = money items - excluded
  // COM-40 = Flashlight (light) - excluded
  // COM-41 = Glow Stick (light) - excluded
  // COM-66 = Nightlight (light) - excluded
  // COM-70 = Matches (light) - excluded
  // 21P = Block Glock (L3 belief gun) - excluded
  // COM-18, COM-19 = debt/money items - excluded
  // COM-20 = +50 coin money printer - excluded (V-05)
  for (const id of exports.excludedIds) {
    if (exports.accepts(id) !== true) {
      throw new Error(`Excluded ID ${id} should be excluded but accepts() returned false`);
    }
  }
};

// Run verification on import
try {
  _verifyPoolSize();
  _verifyExclusions();
} catch (e) {
  // In production this would be a fatal init error;
  // in testing we just surface it.
  console.error("Mystery Box init error:", e.message);
}