"use strict";

const bloodAltar = {
  name: "Blood Altar",
  cost: { sanity: 10 },
  holdDuration: 10,
  holdDescription: "ritual-class hold (real fist, weapon in view)",
  effect: "+10 damage × next 3 hits, added AFTER tier × affinity product",
  charges: 3,
  shared: true,
  noise: "10m — monster Investigates the node",
  stemBonus: "+1 stem, Director's choice",
};

const altarOfSacrifice = {
  name: "Altar of Sacrifice",
  cost: { item: "1 spent item (gone for the night)", coins: 30 },
  costProposed: { sanity: 10, item: "or 30 coins (0.375 of 80/round anchor)" },
  threadBody: "T10",
  doorAnchor: true,
  standingTribute: "door opens 1 phase / 30s",
  directorDemands: { maxPerRound: 1, range: "R2–R3 only", neverBreather: true },
  witnessRule: "room player or TV; TV as solo witness",
  wrongTribute: "refused, unconsumed, monster hunts sacrificer first for 10s",
  noise: "0m (silent)",
};

const intensityStems = {
  name: "Intensity Stems",
  faders: 12,
  faderDescriptions: "1:1 with the 12 ambient lanes",
  levels: "0–10 in single steps",
  ramp: "R1→R3: 2–4 / 4–7 / 6–10, breather drop to 1–2",
  tierCaps: { kid: 3, standard: 7, max: 10, draft: true },
  presentation: "bands PROPOSED: 1/2/3 lane-events per round per stem at levels 1–3/4–7/8–10",
  neverChanges: ["damage", "Health", "move speed", "V2 math"],
  s12Flip: "keeps its locked safe→attracting flip, announced on TV",
};

module.exports = { bloodAltar, altarOfSacrifice, intensityStems };