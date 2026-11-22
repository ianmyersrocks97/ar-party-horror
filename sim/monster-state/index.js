const STATES = ['patrol', 'investigate', 'chase', 'search', 'lose', 'ambush'];
const TIMERS = { investigateMin: 3, investigateMax: 5, loseTimer: 5, searchNodes: 2, searchSeconds: 15, status: 'DRAFT' };

function noteStun(events) {
  if (events.length === 0) return { stunSeconds: 0 };
  const sorted = events.slice().sort((a, b) => a.t - b.t);
  let maxSum = 0;
  let currentSum = 0;
  let left = 0;

  for (let right = 0; right < sorted.length; right++) {
    currentSum += sorted[right].amount;

    while (sorted[right].t - sorted[left].t > 5) {
      currentSum -= sorted[left].amount;
      left++;
    }

    if (currentSum > maxSum) {
      maxSum = currentSum;
    }
  }

  return maxSum >= 50 ? { stunSeconds: 2, status: 'DRAFT' } : { stunSeconds: 0 };
}

function canKill(haunt) {
  return haunt.winSaysKillable === true;
}

module.exports = { STATES, TIMERS, noteStun, canKill };
