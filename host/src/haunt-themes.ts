import type { HauntType } from './unified-haunt.js';

// An acoustic lead, a visual signature and a sound-only alternative. These
// describe the fiction, never the location of a real enemy or a secret role.
type Lead = 'knock' | 'whisper' | 'footsteps';
function setting(name: string, lead: Lead, room: string, sound: string) {
  return { name, lead, room, sound };
}
export const themes = {
  minotaur: setting('blind-corner', 'footsteps', 'R193', 'R027'),
  dracula: setting('shuttered-castle', 'whisper', 'R009', 'R041'),
  queen: setting('brood-duct', 'knock', 'R111', 'R038'),
  talos: setting('bronze-hinge', 'footsteps', 'R113', 'R040'),
  golem: setting('unfired-clay', 'knock', 'R106', 'R027'),
  drowned: setting('salt-stain', 'whisper', 'R133', 'R038'),
  clown: setting('empty-midway', 'footsteps', 'R165', 'R045'),
  werewolf: setting('wolf-trail', 'footsteps', 'R102', 'R050'),
  cerberus: setting('third-gate', 'knock', 'R110', 'R038'),
  fairy: setting('moth-ring', 'whisper', 'R107', 'R044'),
  demon: setting('broken-bargain', 'footsteps', 'R110', 'R050'),
  troll: setting('underbridge', 'footsteps', 'R193', 'R027'),
  guardian: setting('stone-web', 'knock', 'R107', 'R040'),
  flood: setting('tide-line', 'knock', 'R133', 'R038'),
  brute: setting('fallen-masonry', 'footsteps', 'R106', 'R046'),
  sage: setting('oak-hollow', 'whisper', 'R109', 'R032'),
  llorona: setting('weeping-bank', 'footsteps', 'R133', 'R038'),
  leviathan: setting('coiled-deep', 'knock', 'R114', 'R038'),
  hunter: setting('shed-camouflage', 'footsteps', 'R147', 'R026'),
  darkness: setting('spent-wick', 'knock', 'R120', 'R026'),
  pharaoh: setting('river-passage', 'footsteps', 'R106', 'R027'),
  mech: setting('stalled-core', 'knock', 'R113', 'R042'),
  hanged: setting('loose-fibre', 'footsteps', 'R102', 'R027'),
  kraken: setting('undertow', 'knock', 'R123', 'R038'),
  shoggoth: setting('thawing-ice', 'whisper', 'R103', 'R046'),
  camazotz: setting('cave-vault', 'whisper', 'R107', 'R026'),
  moult: setting('shed-shell', 'footsteps', 'R111', 'R049'),
  'star-spawn': setting('broken-orbit', 'knock', 'R142', 'R040'),
  lamp: setting('brass-smoke', 'whisper', 'R109', 'R044'),
  'deep-one': setting('tidal-script', 'whisper', 'R133', 'R038'),
  mimic: setting('second-voice', 'knock', 'R136', 'R042'),
  spitter: setting('caustic-mist', 'footsteps', 'R010', 'R049'),
  'crimson-jack': setting('thorn-bed', 'footsteps', 'R009', 'R027'),
  scarecrow: setting('field-watch', 'knock', 'R106', 'R027'),
} satisfies Record<HauntType, ReturnType<typeof setting>>;

export function privateVoices(haunt: HauntType) {
  return haunt === 'llorona' || haunt === 'hanged' || haunt === 'demon';
}

export function isHaunt(value: unknown): value is HauntType {
  return typeof value === 'string' && Object.hasOwn(themes, value);
}
