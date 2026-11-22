function carry({ currency, xp, memories, stats, samePartyNight }) {
  if (samePartyNight) {
    return { currency, xp, memories, stats }
  }
  return { currency: 0, xp, memories, stats: null }
}

function price() {
  return { status: "LOCKED", necklace: 50, blessingWater: 30, sound: 40, weapon: 60, healing: 20 }
}

module.exports = { carry, price }
