export function progress({ name, elapsedMs, durationMs, tier, cancelled }) {
  if (cancelled || durationMs <= 0) {
    return { cues: [], quickDraw: false, screenTapFallback: false };
  }

  const progressRatio = elapsedMs / durationMs;
  const cues = [];

  if (progressRatio < 0.5) {
    // elapsed before 50%: cues is empty
  } else if (progressRatio < 1.0) {
    // elapsed at or past 50% and before 100%
    cues.push({ at: 0.5, haptic: true, sound: true, light: true });
  } else {
    // elapsed at or past 100%
    cues.push({ at: 0.5, haptic: true, sound: true, light: true });
    cues.push({ at: 1, haptic: true, sound: true, light: true });
  }

  const hapticSoundLightCues = cues; // all cues have haptic, sound, light

  const result = {
    cues: hapticSoundLightCues,
    quickDraw: false,
    screenTapFallback: false,
  };

  if (tier === 'kid') {
    result.hapticStrength = 'gentle';
  } else {
    result.hapticStrength = 'standard';
  }

  return result;
}

export function lockedDuration(name) {
  if (name === 'revive' || name === 'bagOpen') {
    return { ms: 3000, status: 'LOCKED' };
  }
  return { status: 'DRAFT' };
}