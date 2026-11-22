const cueAllowed = (text) => {
  const lower = text.toLowerCase();
  const forbidden = ['run', 'stairs', 'no-go', 'outside', 'leave the house'];
  for (const word of forbidden) {
    if (lower.includes(word)) {
      return false;
    }
  }
  return true;
};

const skinChangeAllowed = true;
const mechanicChangeAllowed = false;
const allStopStillWorks = true;

module.exports = { cueAllowed, skinChangeAllowed, mechanicChangeAllowed, allStopStillWorks };