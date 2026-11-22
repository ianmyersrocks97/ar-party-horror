module.exports = {
  bossHp: 200,
  bossHpSolo: 100,
  bossDamage: 20,
  gunDamage: 20,
  stunDamage: 50,
  stunWindowSec: 5,
  stunDurationSec: 2,
  bossBreakFreeSec: 1,
  animatedHands: false,
  reviveChannelMs: 3000,
  bagChannelMs: 3000,
  killedByDamageAlone: false,
  winSlotCanOverride: true,
  minSimultaneousRoles: 2,

  hpScalingStatus: "PROPOSED",
  hpByCount: {
    "2": 140,
    "3": 170,
    "5": 200
  },

  supportingCount: null,
  golemTrigger: null,
  fellWindowDecision: null,
  stunCountsTierOrder: null,
  silverStake: null,
  circleBreakPenalty: null,
  babaYagaRole: null,
  h902Outcome: null,
  r3ShopBreaksHold: null,
  r3TimerSec: null,

  genres: [
    {
      id: "H0",
      canonicalBoss: "Minotaur (M01, re-anchored), H0-01",
      phases: []
    },
    {
      id: "H1",
      canonicalBoss: "Hulking Brute, Golem-form (M07), H1-02 \"Lay them to rest\"",
      phases: []
    },
    {
      id: "H2",
      canonicalBoss: "Shoggoth (M11, shapeless chaos beast anchored in Sumerian chaos / Tiamat), H2-02 \"It comes through\"",
      phases: []
    },
    {
      id: "H3",
      canonicalBoss: "M14 insectoid hive queen, H3-01 \"The queen\"",
      phases: []
    },
    {
      id: "H4",
      canonicalBoss: "La Llorona / Yūrei weeping woman (M17), H4-01, seance Stage 3 Banish",
      phases: []
    },
    {
      id: "H5",
      canonicalBoss: "Demon Lord (M21, Asura / Mara), H5-01, banish ritual at the mirror",
      phases: []
    },
    {
      id: "H6",
      canonicalBoss: "M27 hulking werewolf (Lycaon / Fenrir) as the boss form, with M28 mid-transformation werewolf as the traitor player's transforming form, H6-03",
      phases: []
    },
    {
      id: "H7",
      canonicalBoss: "Leviathan serpent (M29, Jörmungandr), H7-01 \"The coil closes\"",
      phases: []
    },
    {
      id: "H8",
      canonicalBoss: "Golem (H8-01, one big guy) / Pharaoh Mummy (H8-02, boss-sends-waves) / the Flood itself (H8-03, boss-is-a-timer)",
      phases: []
    },
    {
      id: "H9",
      canonicalBoss: "Dark sage / god in disguise (M33), H9-01 \"Speak the name\"",
      phases: []
    },
    {
      id: "H10",
      canonicalBoss: "Talos, the bronze automaton (M37), H10-01",
      phases: []
    }
  ],

  simPassClaimed: false,
  livePassClaimed: false
};