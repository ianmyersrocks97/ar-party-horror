export const PILE_TABLE = {
  "COM-18": 3,
  "COM-17": 6,
  "COM-20": 9
};

export function tickCeo(players, ceoId, minute) {
  if (minute < 1) {
    return { stolen: 0, interest: 0 };
  }

  let totalStolen = 0;

  // Steal phase: only on positive minutes that are multiples of 2
  // Minute 1 steals nothing. Minute 2 steals. Odd minutes do not steal.
  if (minute > 0 && minute % 2 === 0) {
    for (const player of players) {
      if (player.id === ceoId) continue;

      // Players with playing === false are untouched
      if (player.playing === false) continue;

      // COM-19 Credit Card is debt, not a pile. Skip.
      // A player with no money item is not stolen from.
      if (!player.moneyItem || player.moneyItem === "COM-19") continue;

      const pile = PILE_TABLE[player.moneyItem];
      if (pile === undefined) continue;

      // Never go below 0, never a partial pile
      if (player.heldMoney < pile) continue;

      player.heldMoney -= pile;
      totalStolen += pile;
    }
  }

  // Add stolen money to CEO
  const ceo = players.find((p) => p.id === ceoId);
  if (ceo) {
    ceo.heldMoney = (ceo.heldMoney || 0) + totalStolen;
  }

  // Interest phase: on positive minutes that are multiples of 5
  // Minute 5 pays interest and does not steal. Minute 10 does both.
  // Add 20 percent of the playing players' heldMoney, including the CEO, after the steal.
  // Add that interest to the CEO only. Do not skim it from the others.
  let interest = 0;
  if (minute > 0 && minute % 5 === 0) {
    // Sum of heldMoney of players with playing !== false, including CEO, after the steal
    let totalMoney = 0;
    for (const player of players) {
      if (player.playing === false) continue;
      totalMoney += player.heldMoney || 0;
    }
    interest = 0.2 * totalMoney;
    // Add interest to CEO only; do not remove from others
    if (ceo) {
      ceo.heldMoney += interest;
    }
  }

  return { stolen: totalStolen, interest };
}