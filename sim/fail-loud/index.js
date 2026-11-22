"use strict";

const handTracking = (tracking) => {
  if (tracking === false) {
    return {
      mode: "A",
      warning: "Hand tracking unavailable — tap-in-real-space gestures disabled",
      silentFallback: false,
      screenTapAllowed: false,
      havingNoMotion: false,
      brokie: false
    };
  }
  return {
    warning: null,
    mode: "A",
    havingNoMotion: false,
    brokie: false
  };
};

const cardPick = () => {
  return {
    method: "center-frame-id-scan",
    handTrackingRequired: false,
    screenTapAllowed: false,
    havingNoMotion: true,
    brokie: true
  };
};

module.exports = { handTracking, cardPick };