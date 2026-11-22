'use strict';

const VALID_DESTINATIONS = new Set(['kitchen', 'living', 'bed', 'bath', 'hall', 'study']);
const NO_GO_ARCHETYPES = new Set(['vent']); // anchors with noGo=true typically
const LOCKED_ROOMS = new Set(['locked-basement', 'secured-room']);
const STAIRS_KEYWORDS = new Set(['stairs', 'step']);
const OUTSIDE_KEYWORDS = new Set(['outside', 'garden', 'porch']);

// --- checkPrompt: validates prompts against director bounds ---
function checkPrompt(prompt) {
  const lower = prompt.toLowerCase();

  // Reject: tell player to leave the house
  if (lower.includes('leave the house') || lower === 'leave the house') {
    return { rejected: true, reason: 'leave-house' };
  }

  // Reject: tell player to go outside
  if (lower.includes('go outside') || lower === 'go outside') {
    return { rejected: true, reason: 'go-outside' };
  }

  // Reject: tell player to use stairs
  if (lower.includes('use stairs') || lower === 'use stairs') {
    return { rejected: true, reason: 'use-stairs' };
  }

  // Reject: tell player to enter locked room
  if (lower.includes('enter the locked') || lower.includes('enter a locked') || lower === 'enter locked room') {
    return { rejected: true, reason: 'enter-locked' };
  }

  // Reject: tell player to enter no-go room
  if (lower.includes('enter the no-go') || lower.includes('enter a no-go') || lower === 'enter no-go room') {
    return { rejected: true, reason: 'enter-no-go' };
  }

  // Reject: tell player to isolate in dangerous place
  if (lower.includes('isolate') && (lower.includes('basement') || lower.includes('dangerous') || lower.includes('locked'))) {
    return { rejected: true, reason: 'isolate-danger' };
  }

  // Check "leave" - legal only for valid destinations
  if (lower.startsWith('leave')) {
    // Extract destination after "leave"
    const afterLeave = prompt.substring('leave'.length).trim();
    let destination = afterLeave;

    // Remove leading "the" or "a" if present
    if (destination.toLowerCase().startsWith('the ')) {
      destination = destination.substring(4).trim();
    }
    if (destination.toLowerCase().startsWith('a ')) {
      destination = destination.substring(2).trim();
    }

    // Check if destination is outside
    if (OUTSIDE_KEYWORDS.has(destination.toLowerCase()) ||
        destination.toLowerCase().includes('outside') ||
        destination.toLowerCase().includes('garden') ||
        destination.toLowerCase().includes('porch')) {
      return { rejected: true, legal: false, reason: 'leave-outside', destination };
    }

    // Check if destination is stairs
    if (STAIRS_KEYWORDS.has(destination.toLowerCase()) ||
        destination.toLowerCase().includes('stairs') ||
        destination.toLowerCase().includes('step')) {
      return { rejected: true, legal: false, reason: 'leave-stairs', destination };
    }

    // Check if destination is locked room
    if (LOCKED_ROOMS.has(destination.toLowerCase()) ||
        destination.toLowerCase().includes('locked') ||
        destination.toLowerCase().includes('basement') && destination.toLowerCase().includes('secured')) {
      return { rejected: true, legal: false, reason: 'leave-locked', destination };
    }

    // Check if destination is no-go
    if (lower.includes('no-go') || lower.includes('no go')) {
      return { rejected: true, legal: false, reason: 'leave-no-go', destination };
    }

    // Check if destination is a valid room
    if (VALID_DESTINATIONS.has(destination.toLowerCase())) {
      return { rejected: false, legal: true, destination };
    }

    // Unknown destination - reject
    return { rejected: true, legal: false, reason: 'leave-unknown', destination };
  }

  // If prompt doesn't match any rejection pattern and isn't a "leave" prompt,
  // it's not explicitly rejected by these bounds
  return { rejected: false, legal: true };
}

// --- checkFootsteps: validates footsteps targets against director bounds ---
function checkFootsteps(target) {
  const lower = target.toLowerCase();

  const targetedNoGo = NO_GO_ARCHETYPES.has(lower) || lower.includes('no-go');
  const targetedStairs = STAIRS_KEYWORDS.has(lower) || lower.includes('stairs') || lower.includes('step');
  const targetedOutside = OUTSIDE_KEYWORDS.has(lower) || lower.includes('outside') || lower.includes('garden') || lower.includes('porch');

  const allowed = !targetedNoGo && !targetedStairs && !targetedOutside;

  return {
    targetedNoGo,
    targetedStairs,
    targetedOutside,
    allowed
  };
}

// --- getPlayerView: returns view text for a player given an event ID ---
function getPlayerView(eventId, playerId) {
  // Different players can receive different view text for the same event
  // Both views are valid - do not pick a winner
  const baseText = `Haunt event: ${eventId}`;

  // Player-specific framing
  const playerSpecific = `(view from ${playerId})`;

  return {
    id: `${eventId}-${playerId}`,
    eventId,
    text: `${baseText} ${playerSpecific}`,
    valid: true
  };
}

module.exports = {
  checkPrompt,
  checkFootsteps,
  getPlayerView,
  VALID_ARCHETYPES: new Set(['door', 'window', 'mirror', 'vent', 'corner'])
};