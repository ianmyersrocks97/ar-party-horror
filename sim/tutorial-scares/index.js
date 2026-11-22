'use strict';
const LESSONS = [
  { id: 'T-01', teaches: 'look-at-anchor' },
  { id: 'T-02', teaches: 'check-vents' },
  { id: 'T-03', teaches: 'door-choke' },
  { id: 'T-04', teaches: 'noise-radii' },
  { id: 'T-05', teaches: 'freeze' },
  { id: 'T-06', teaches: 'walk-dont-run' },
  { id: 'T-07', teaches: 'fake-footsteps' },
  { id: 'T-08', teaches: 'card-opt-in' },
  { id: 'T-09', teaches: 'search-anchor' },
  { id: 'T-10', teaches: 'hide-corner' },
  { id: 'T-11', teaches: 'all-stop-tv' },
  { id: 'T-12', teaches: 'badge' }
];

function schedule({ gapSeconds, previousMaxVolume, thisMaxVolume }) {
  let legal = true;
  if (gapSeconds < 30) legal = false;
  if (gapSeconds > 45) legal = false;
  if (previousMaxVolume && thisMaxVolume) legal = false;
  return { legal, status: 'DRAFT' };
}

function preHauntScream() {
  return { attracts: false };
}

module.exports = { LESSONS, schedule, preHauntScream }
