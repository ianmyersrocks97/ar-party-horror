// CommonJS module for B2-17 gate pack — Build Gates + C2
// baselineCommit: 4e9c21f
// selectedC2: null
// livePassClaimed: false
// packetEdited: false

'use strict';

const baselineCommit = '4e9c21f';
const selectedC2 = null;
const livePassClaimed = false;
const packetEdited = false;

const C2_CASES = [
  { id: 'a', text: 'Keep fail-loud.', selected: null },
  { id: 'b', text: 'Logged visible degradation for the affected player only.', selected: null },
  { id: 'c', text: 'Middle path: slower deliberate screen path with a noise/light cost.', selected: null }
];

module.exports = {
  baselineCommit,
  selectedC2,
  livePassClaimed,
  packetEdited,
  C2_CASES
};