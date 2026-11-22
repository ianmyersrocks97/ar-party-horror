function hitChance(input) {
  const { style, might, agility, knowledge, monsterClass, weaponKind, weaponTier, affinity } = input;

  if (weaponTier !== undefined || affinity !== undefined) {
    return { status: "OPEN" };
  }

  if (monsterClass === "phase" && weaponKind === "normal") {
    return { value: 5, status: "DRAFT" };
  }

  let dodge;
  if (monsterClass === "slow") {
    dodge = 10;
  } else if (monsterClass === "fast") {
    dodge = 25;
  } else if (monsterClass === "phase") {
    dodge = 40;
  }

  let base;
  if (style === "melee") {
    base = 70 + might * 2 - dodge;
  } else if (style === "ranged") {
    base = 70 + agility * 2 - dodge;
  }

  let value = base;
  if (value < 5) value = 5;
  if (value > 95) value = 95;

  return { value, status: "DRAFT" };
}

function critChance(knowledge) {
  let value = 10 + knowledge * 1;
  if (value < 5) value = 5;
  if (value > 95) value = 95;
  return { value, status: "DRAFT" };
}

const critMultiplier = { value: 2, status: "DRAFT" };

module.exports = { hitChance, critChance, critMultiplier };
