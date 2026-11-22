'use strict';

const CHANNEL_DURATION = 3000; // ms, fixed duration; use-speed bonus and quick-draw flag must not shorten it

/**
 * Evaluates the bag-open gesture state.
 * The bag opens only when BOTH gestures are active simultaneously for the full channel duration.
 * - isPhoneLandscape: phone in landscape orientation
 * - isHandleDraggedUp: bag handle dragged up
 * - elapsedMs: milliseconds elapsed since both gestures became active
 * - didHit: whether a hit occurred (cancels instantly)
 * - didAllStop: whether ALL-STOP was triggered (cancels instantly)
 *
 * Returns: { canOpen, cancelled, progress }
 *   - canOpen: true when the full 3000 ms channel completes with both gestures active
 *   - cancelled: true when the channel is interrupted before completion (no cost, no effect)
 *   - progress: 0-100 percentage of the channel completed
 */
function tryOpenBag({ isPhoneLandscape, isHandleDraggedUp, elapsedMs, didHit, didAllStop }) {
  // If both gestures are active
  if (isPhoneLandscape && isHandleDraggedUp) {
    // If the full channel duration elapses with both gestures, bag opens
    if (elapsedMs >= CHANNEL_DURATION) {
      return { canOpen: true, cancelled: false, progress: 100 };
    }
    // If hit or ALL-STOP, cancel instantly
    if (didHit || didAllStop) {
      return { canOpen: false, cancelled: true, progress: 0 };
    }
    // Still in progress
    return { canOpen: false, cancelled: false, progress: (elapsedMs / CHANNEL_DURATION) * 100 };
  }

  // If either gesture stopped before 3000 ms, cancel with no cost and no effect
  return { canOpen: false, cancelled: true, progress: 0 };
}

module.exports = {
  tryOpenBag,
  CHANNEL_DURATION,
};