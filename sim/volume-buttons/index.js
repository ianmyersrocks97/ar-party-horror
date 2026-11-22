export function volumeUp({ battery }) {
  if (!battery) {
    return { type: "click", line: "No batteries." };
  }
  return batterySwap();
}

export function volumeDown() {
  return capture();
}

function batterySwap() {
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve({
        type: "swap",
        noiseRadius: 3,
        approximate: true,
        canAttack: false,
      });
    }, 2000);
  });
}

function capture() {
  return {
    type: "capture",
    noiseRadius: 5,
    approximate: true,
    flashPing: true,
    isAttack: false,
  };
}