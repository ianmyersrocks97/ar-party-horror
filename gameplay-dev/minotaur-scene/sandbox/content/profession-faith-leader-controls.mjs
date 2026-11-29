const HOLD_MS = 3000;
const SANITY_BY_TIER = Object.freeze({ 1: 10, 2: 20, 3: 30 });

const emptyView = (resultText = '') => ({
  visible: resultText.length > 0,
  options: [],
  allowedRoles: [],
  progressText: '',
  resultText,
});

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validId(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function authorizedResults(projection, viewerId) {
  if (!Array.isArray(projection?.results)) return [];
  const lines = [];
  for (const result of projection.results) {
    if (!isRecord(result) || !validId(result.commandId) || !validId(result.actorId) || !validId(result.targetId)) continue;
    if (result.actorId !== viewerId && result.targetId !== viewerId) continue;
    const sanity = SANITY_BY_TIER[result.tier];
    if (sanity === undefined || !Number.isFinite(result.sanityRestored) || result.sanityRestored < 0 || result.sanityRestored > sanity) continue;
    if (!(result.clearedType === null || result.clearedType === 'fear' || result.clearedType === 'curse')) continue;
    if (typeof result.completedAt !== 'number' || !Number.isFinite(result.completedAt) || result.completedAt < 0) continue;
    lines.push(`Pastoral Care completed: +${result.sanityRestored} Sanity${result.clearedType ? `; cleared one ${result.clearedType}` : ''}.`);
  }
  return lines;
}

/** Pure presentation projection for the existing native hold chooser. */
export function pastoralCareView(state, actorId) {
  const viewerId = validId(actorId) ? actorId : '';
  const playerMap = isRecord(state?.players) ? state.players : {};
  const viewer = viewerId ? playerMap[viewerId] : null;
  if (!viewer || viewer.id !== viewerId) return emptyView();
  const projection = isRecord(viewer?.faithLeader) ? viewer.faithLeader : null;
  const resultText = authorizedResults(projection, viewerId).join(' ');
  const view = emptyView(resultText);

  const availableTiers = Array.isArray(projection?.availableTiers)
    ? projection.availableTiers.filter(tier => Number.isInteger(tier) && SANITY_BY_TIER[tier] !== undefined)
    : [];
  const tier = viewer?.professionTier;
  const eligible = state?.lifecycle === 'RUNNING'
    && viewer?.connected === true
    && typeof viewer.health === 'number' && Number.isFinite(viewer.health) && viewer.health > 0
    && viewer.classId === 'profession-91'
    && Number.isInteger(tier) && availableTiers.includes(tier)
    && projection?.available === true;

  if (!eligible) return view;

  const seen = new Set();
  const options = [];
  if (Array.isArray(projection.targets)) {
    for (const target of projection.targets) {
      if (!isRecord(target) || !validId(target.id) || target.id === viewerId || seen.has(target.id)) continue;
      const current = playerMap[target.id];
      if (!isRecord(current) || current.id !== target.id || current.connected !== true) continue;
      if (typeof target.name !== 'string' || target.name.trim().length === 0) continue;
      seen.add(target.id);
      options.push([`pastoral-care:${target.id}`, `Pastoral Care: ${target.name} (hold 3s)`]);
    }
  }

  let progressText = '';
  const active = projection.active;
  if (isRecord(active) && validId(active.targetId) && active.targetId !== viewerId
    && isRecord(playerMap[active.targetId]) && playerMap[active.targetId].id === active.targetId
    && playerMap[active.targetId].connected === true) {
    const elapsed = typeof active.elapsedMs === 'number' && Number.isFinite(active.elapsedMs)
      ? Math.min(HOLD_MS, Math.max(0, active.elapsedMs)) : 0;
    progressText = `Pastoral Care: simulated teammate care; hold 3s. ${elapsed}/${HOLD_MS} ms.`;
  }

  view.visible = true;
  view.options = options;
  view.allowedRoles = options.map(([role]) => role);
  view.progressText = progressText;
  return view;
}
