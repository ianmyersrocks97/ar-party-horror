'use strict';

// Runtime/HTTP boundary for private information. Source producers remain separate
// from the lab's explicit one-finale identity; neither grants campaign progress.
const Information = require('./profession-information.cjs');

function setup(rt) {
  const campaign = rt.state.extensions?.campaign || rt.state.campaign;
  rt.state.roundKey = campaign ? campaign.roundKey : `${rt.state.id}:DEV_FINALE`;
  rt.state.roundMode = campaign?.mode || 'DEV_FINALE';
  Information.setup(rt);
}
function hauntKey(rt) { return rt.state.extensions?.campaign?.runId || rt.state.campaign?.runId || rt.state.id; }
function roundKey(rt) { const c=rt.state.extensions?.campaign || rt.state.campaign; return c ? c.roundKey : rt.state.roundKey; }
function abilitySpec(player) {
  if (player.classId === 'profession-25' && player.professionTier === 3) return {
    action: 'silence', targets: ['self', 'unfound-item'], uses: 3,
    effect: 'Silence your room for 30 seconds, three times this haunt; separately, ask once for the nearest unfound item.'
  };
  if (player.classId === 'profession-26') return {
    action: 'retailHint', targets: ['unclaimed-item'], uses: 1,
    effect: 'Once per round, learn which room contains the nearest unclaimed item.'
  };
  return null;
}
function handles(player, target) {
  return player.classId === 'profession-26' || player.classId === 'profession-25' && player.professionTier === 3 && target === 'unfound-item';
}
function ability(rt, actorId, target) {
  const actor = rt.actionPlayer(actorId);
  if (rt.state.lifecycle !== 'RUNNING') throw Error('Scenario is not running');
  if (actor.classId === 'profession-25' && actor.professionTier === 3 && target === 'unfound-item') {
    Information.nearestUnfoundItem(rt, actorId, hauntKey(rt));
  } else if (actor.classId === 'profession-26' && target === 'unclaimed-item' && actor.professionTier === 1) {
    Information.retailHint(rt, actorId, 1, { roundKey: roundKey(rt) });
  } else throw Error('Information ability has pending gameplay dependencies or an invalid target');
  // The result belongs only in the authenticated viewer's snapshot.
  rt.event('profession-information-used', actorId, { action: target });
  return rt.snapshot();
}
function acquired(rt, actorId, itemId) { Information.recordItemFound(rt, actorId, itemId); }
function publicSnapshot(rt, state, viewerId) {
  delete state.professionInformation;
  for (const player of Object.values(state.players || {})) delete player.information;
  if (viewerId && state.players?.[viewerId]) state.players[viewerId].information = Information.snapshot(rt, viewerId);
  return state;
}
module.exports = { setup, hauntKey, roundKey, abilitySpec, handles, ability, acquired, publicSnapshot };
