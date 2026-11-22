"use strict";

const data = {
  G01: { id: "G01", name: "overhead-slash" },
  G02: { id: "G02", name: "poke", shakeIsAttack: false },
  G03: { id: "G03", name: "punch" },
  G04: { id: "G04", name: "gun-fire" },
  G05: { id: "G05", name: "gun-reload", seconds: { value: 2, status: "DRAFT" } },
  G06: { id: "G06", name: "gun-draw", seconds: { value: 1, status: "DRAFT" } },
  G07: { id: "G07", name: "bow" },
  G08: { id: "G08", name: "throw" },
  G09: { id: "G09", name: "drink" },
  G10: { id: "G10", name: "eat" },
  G11: { id: "G11", name: "apply" },
  G12: { id: "G12", name: "light" },
  G13: { id: "G13", name: "ward", screenTapCounts: false },
  G14: { id: "G14", name: "reveal" },
  G15: {
    id: "G15",
    name: "channel",
    reviveSeconds: { value: 3, status: "LOCKED" },
    bagOpenSeconds: { value: 3, status: "LOCKED" },
    ritualSeconds: { status: "OPEN" },
    barricadeSeconds: { status: "OPEN" }
  },
  G16: { id: "G16", name: "shield", palm: { value: "right-palm-up", status: "LOCKED" } },
  G17: { id: "G17", name: "equip" },
  G18: { id: "G18", name: "pickup", seconds: { value: 3, status: "DRAFT" } },
  G19: { id: "G19", name: "inspect" },
  G20: { id: "G20", name: "cast", spells: { status: "OPEN" } },
  G21: { id: "G21", name: "barricade" },
  G22: { id: "G22", name: "revive", reviveSeconds: { value: 3, status: "LOCKED" } },
  G23: { id: "G23", name: "capture", button: { value: "volume-down", status: "LOCKED" } },
  G24: { id: "G24", name: "battery", button: { value: "volume-up", status: "LOCKED" } },
  G25: {
    id: "G25",
    name: "idle",
    clips: 0,
    renderHands: false,
    quickDraw: false
  },
  G26: { id: "G26", name: "hurt" }
};

function gesture(id) {
  const row = data[id];
  if (!row) return { status: "OPEN" };
  return { ...row };
}

const ids = [
  "G01", "G02", "G03", "G04", "G05", "G06", "G07", "G08",
  "G09", "G10", "G11", "G12", "G13", "G14", "G15", "G16",
  "G17", "G18", "G19", "G20", "G21", "G22", "G23", "G24",
  "G25", "G26"
];

module.exports = { gesture, ids };
