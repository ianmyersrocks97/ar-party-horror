'use strict';

/*
 * The two seams every haunt engine gives the bag (haunt-bag.js). Both do nothing when there is no bag.
 *   guard(p, amount)  where Health is about to be subtracted: what is left of the hit after wards, shields and splits
 *   force(S, base)    where a strike lands: the damage of the thing in the player's hand
 */
const guard = (p, amount) => (p && p.bag && amount > 0 ? p.bag.guard(amount) : amount);
const force = (S, base) => (S.blow ? Math.round((S.blow.set ?? base) * (S.blow.times || 1) + (S.blow.plus || 0)) : base);

module.exports = { guard, force };
