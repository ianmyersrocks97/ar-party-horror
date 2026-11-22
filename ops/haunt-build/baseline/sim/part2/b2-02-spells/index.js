const spells = [
  {
    id: "S-01",
    name: "Ward",
    primaryEffect: "protects the party from the next haunt effect",
  },
  {
    id: "S-02",
    name: "Banish",
    primaryEffect: "banishes a monster to the shadow realm",
  },
  {
    id: "S-03",
    name: "Reveal",
    primaryEffect: "reveals all fake teammates in the room",
  },
  {
    id: "S-04",
    name: "Heal/Cleanse",
    primaryEffect: "+30 Health / +20 Sanity, clear one curse, 20s cooldown",
  },
  {
    id: "S-05",
    name: "Lure/Decoy",
    primaryEffect: "lures monster to a far anchor",
  },
  {
    id: "S-06",
    name: "Freeze/Hold",
    primaryEffect: "freezes monster",
    freezeSec: 3,
    bossBreakFreeSec: 1,
    soundStunSec: 3,
    affinityScalesBossBreak: false,
    affinityScalesTwist: false,
  },
  {
    id: "S-07",
    name: "Bless/Buff",
    primaryEffect: "+1 stat or +20 Sanity",
  },
  {
    id: "S-08",
    name: "Bargain/Trickster",
    primaryEffect: "safe passage or twist",
    status: "PROPOSED",
    safePassageSec: 10,
    twistedSec: 5,
  },
];

function usesAtLevel(level) {
  return 3 + level;
}

const STATUS = {
  sanityMeter: 100,
  allEightOnceSanity: 110,
  usesAtLevel,
  heal: {
    status: "PROPOSED",
    health: 30,
    sanityGain: 20,
    sanityCost: 10,
    cooldownSec: 20,
    clearsOneCurse: true,
  },
  dianeticsCasts: null,
  roundLengthSec: null,
  prayersWritten: 0,
  prayerPlaceholderCount: 208,
  skinsWritten: 0,
  bargain: {
    status: "PROPOSED",
    safePassageSec: 10,
    twistedSec: 5,
  },
};

module.exports = { spells, usesAtLevel, STATUS };