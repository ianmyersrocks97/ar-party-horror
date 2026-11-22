const LANES = [
  { id: 'grain', genreIndependent: true },
  { id: 'fog', genreIndependent: true },
  { id: 'light', genreIndependent: true },
  { id: 'footsteps', genreIndependent: true },
  { id: 'whispers', genreIndependent: true },
  { id: 'rumble', genreIndependent: true },
  { id: 'silence', genreIndependent: true },
  { id: 'mirrors', genreIndependent: true },
  { id: 'house', genreIndependent: true },
  { id: 'haptics', genreIndependent: true },
  { id: 'tv', genreIndependent: false },
  { id: 'front-camera', genreIndependent: true }
];
const SAFETY = {
  realFog: false,
  infrasound: false,
  rapidStrobe: false,
  liveGps: false,
  secretRecording: false
};
const KID = {
  grain: 'light',
  dimming: 'slow-soft',
  haptics: 'gentle',
  screamPunishment: false,
  nameCalling: false
};
module.exports = { LANES, SAFETY, KID };
