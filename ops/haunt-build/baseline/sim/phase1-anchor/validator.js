const VALID_ARCHETYPES = new Set(['door', 'window', 'mirror', 'vent', 'corner']);
const MAX_ANCHORS = 5;

function validateAnchors(data) {
  const errors = [];

  if (!data.partyId) errors.push('missing partyId');
  if (!data.roomId) errors.push('missing roomId');
  if (typeof data.version !== 'string') errors.push('missing or invalid version');
  if (!data.anchors) errors.push('missing anchors array');
  else if (!Array.isArray(data.anchors)) errors.push('anchors must be an array');
  else {
    if (data.anchors.length > MAX_ANCHORS) errors.push(`maximum ${MAX_ANCHORS} anchors allowed`);
    if (new Set(data.anchors.map(a => a.archetype)).size < data.anchors.length) errors.push('duplicate archetype detected');

    const requiredAnchorFields = ['id', 'room', 'archetype', 'pose', 'size', 'confidence', 'allowedHaunts', 'noGo'];
    for (const anchor of data.anchors) {
      for (const field of requiredAnchorFields) {
        if (!(field in anchor)) errors.push(`anchor missing required field: ${field}`);
      }
      if (anchor.archetype && !VALID_ARCHETYPES.has(anchor.archetype)) {
        errors.push(`invalid archetype: ${anchor.archetype}`);
      }
      if (anchor.pose) {
        if (!anchor.pose.position || !Array.isArray(anchor.pose.position)) errors.push('anchor pose.position must be an array');
        if (!anchor.pose.rotation || !Array.isArray(anchor.pose.rotation)) errors.push('anchor pose.rotation must be an array');
      }
    }
  }

  return errors;
}

function willAcceptOverlay(anchor) {
  return !anchor.noGo;
}

module.exports = { validateAnchors, VALID_ARCHETYPES, MAX_ANCHORS, willAcceptOverlay };