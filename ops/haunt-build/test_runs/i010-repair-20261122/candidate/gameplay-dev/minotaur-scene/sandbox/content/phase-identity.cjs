'use strict';

// Campaign state lives in extensions; standalone finale fixtures use the session ID.
function currentPhaseId(state) {
  return state.extensions?.campaign?.phaseId || state.phaseId || state.campaign?.phaseId || state.id;
}
module.exports = { currentPhaseId };
