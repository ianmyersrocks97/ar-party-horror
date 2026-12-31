// Unified Haunt Operator Console (desktop). DOM-safe: server data only ever reaches textContent.
// Secrets: controller token is read via getToken() per request and sent only in Authorization headers;
// the host secret lives in a password input, is sent only in X-Haunt-Host-Secret on host-only actions/resume, and is always cleared.
const SAFE_ROOM_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
const SVG_NS = 'http://www.w3.org/2000/svg';
const MAP_WIDTH = 420;
const MAP_HEIGHT = 260;
const MAP_PAD = 24;
const DEFAULT_AVAILABLE_HAUNTS = [
  'minotaur',
  'dracula',
  'queen',
  'talos',
  'golem',
  'drowned',
  'clown',
  'werewolf',
  'cerberus',
  'fairy',
  'demon',
  'troll',
  'guardian',
  'flood',
  'brute',
  'sage',
  'llorona',
  'leviathan',
  'hunter',
  'darkness',
  'pharaoh',
  'mech',
  'hanged',
  'kraken',
  'shoggoth',
  'camazotz',
  'moult',
  'star-spawn',
  'lamp',
  'deep-one',
  'mimic',
  'spitter',
  'crimson-jack',
  'scarecrow',
];
const HAUNT_LABELS = {
  minotaur: 'Minotaur',
  dracula: 'Dracula',
  queen: 'Queen',
  talos: 'Talos',
  golem: 'Golem',
  drowned: 'Drowned',
  clown: 'Clown',
  werewolf: 'Werewolf',
  cerberus: 'Cerberus',
  fairy: 'Fairy Queen',
  demon: 'Demon Lord',
  troll: 'Jotunn Troll',
  guardian: 'Guardian Wakes',
  flood: 'The Flood',
  brute: 'Hulking Brute',
  sage: 'Speak the Name',
  llorona: 'La Llorona',
  leviathan: 'Leviathan',
  hunter: 'Reptilian Hunter',
  darkness: 'The Darkness',
  pharaoh: 'Pharaoh',
  mech: 'Mech',
  hanged: 'The Hanged',
  kraken: 'Kraken',
  shoggoth: 'Shoggoth',
  camazotz: 'Camazotz',
  moult: 'The Moult',
  'star-spawn': 'Star-spawn',
  lamp: 'Smoke in the Lamp',
  'deep-one': 'Deep One',
  mimic: 'Android Mimic',
  spitter: 'The Spitter',
  'crimson-jack': 'Crimson Jack',
  scarecrow: 'Scarecrow',
};
const DEFAULT_GAME_TYPES = [
  { index: 0, id: 'hide_and_seek', name: 'Hide and Seek / Prop Hunt', minPlayers: 1 },
  { index: 1, id: 'sardines', name: 'Sardines', minPlayers: 3 },
  { index: 2, id: 'duck_duck_goose', name: 'Duck Duck Goose', minPlayers: 4 },
  { index: 3, id: 'freeze_tag', name: 'Freeze Tag', minPlayers: 3 },
  { index: 4, id: 'zombie_lava', name: 'Zombie Tag / Floor is Lava', minPlayers: 1 },
  { index: 5, id: 'scavenger_hunt', name: 'Scavenger Hunt', minPlayers: 1 },
  { index: 6, id: 'obstacle_trap', name: 'Obstacle Trap', minPlayers: 1 },
  { index: 7, id: 'spreading_gas', name: 'Spreading Gas', minPlayers: 2 },
  { index: 8, id: 'tag', name: 'Tag', minPlayers: 2 },
  { index: 9, id: 'mafia', name: 'Mafia / Among Us', minPlayers: 4 },
  { index: 10, id: 'red_light_green_light', name: 'Red Light Green Light', minPlayers: 1 },
];

function isSafeRoomId(id) {
  return typeof id === 'string' && SAFE_ROOM_ID_RE.test(id);
}

function finiteOr(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clampFinite(value, min, max, fallback) {
  const n = finiteOr(value, fallback);
  return Math.min(max, Math.max(min, n));
}

function fmtNum(value, fallback = 0) {
  const n = finiteOr(value, fallback);
  return String(Number(n.toFixed(2)));
}

function fmtSeconds(ms) {
  return String(Math.max(0, Math.ceil(ms / 1000)));
}

function formatEventLine(ev) {
  if (!ev || typeof ev !== 'object') return String(ev ?? '');
  const parts = [];
  if (typeof ev.t === 'number' && Number.isFinite(ev.t)) {
    parts.push('[' + fmtNum(ev.t / 1000) + 's]');
  }
  if (typeof ev.phase === 'string' && ev.phase) {
    parts.push(ev.phase);
  }
  const typeText = typeof ev.type === 'string' && ev.type ? ev.type : 'event';
  parts.push(typeText);
  const extras = [];
  for (const [k, v] of Object.entries(ev)) {
    if (k === 't' || k === 'phase' || k === 'type') continue;
    if (v === undefined || v === null) continue;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      extras.push(k + '=' + String(v));
    } else if (typeof v === 'object') {
      try {
        extras.push(k + '=' + JSON.stringify(v));
      } catch (_) {
        // Ignore unserializable extra event fields.
      }
    }
  }
  return extras.length > 0 ? parts.join(' ') + ' — ' + extras.join(', ') : parts.join(' ');
}

function extractXZ(pos) {
  if (!Array.isArray(pos) || pos.length < 3) return null;
  const x = pos[0];
  const z = pos[2];
  if (typeof x !== 'number' || typeof z !== 'number' || !Number.isFinite(x) || !Number.isFinite(z)) {
    return null;
  }
  return [x, z];
}

function resolveHauntType(s) {
  if (s && typeof s.hauntType === 'string' && s.hauntType.trim().length > 0) {
    return s.hauntType.trim();
  }
  return 'minotaur';
}

const WAVE13_SCENARIOS = new Map([
  ['guardian', 'H7-03.guardian-wakes'],
  ['flood', 'H8-03.high-water'],
  ['brute', 'H1-02.lay-them-to-rest'],
  ['sage', 'H9-01.name-and-wards'],
  ['llorona', 'H4-01.seance-banish'],
  ['leviathan', 'H7-01.three-seals'],
  ['hunter', 'H3-02.no-more-hiding'],
  ['darkness', 'H1-01.burn-the-darkness'],
  ['pharaoh', 'H8-02.pharaoh-burn'],
  ['mech', 'finale:H10-03'],
  ['hanged', 'H4-02.noose-cut'],
  ['kraken', 'H7-02.kraken-head'],
  ['shoggoth', 'H2-02.shoggoth-banish'],
  ['camazotz', 'H6-02.light-ritual'],
  ['moult', 'H3-03.the-moult'],
  ['star-spawn', 'H2-03.star-spawn-clock'],
  ['lamp', 'H5-02.lamp-wish'],
  ['deep-one', 'H2-01.deep-one-name'],
  ['mimic', 'H10-02.third-call'],
  ['spitter', 'H1-03.own-mess'],
  ['crimson-jack', 'H0-02.lay-him-right'],
  ['scarecrow', 'H0-04.dont-look-away'],
]);

const WAVE13_OUTCOMES = new Map([
  ['GUARDIAN_UNMADE', 'Guardian unmade'],
  ['GUARDIAN_RECOVERED_X3', 'Guardian recovered three times'],
  ['FLOOD_HIGH_ROOM_SEALED', 'High room sealed and party gathered'],
  ['FLOOD_TIME_UP', 'Flood deadline expired'],
  ['BRUTE_LAID_TO_REST', 'Brute laid to rest'],
  ['BRUTE_RECOVERED_X3', 'Brute recovered three times'],
  ['SAGE_BANISHED', 'Sage banished'],
  ['SAGE_ALL_TRANSFORMED', 'All survivors turned to stone'],
  ['LLORONA_BANISHED', 'La Llorona laid to rest'],
  ['LLORONA_RECOVERED_X3', 'La Llorona recovered three times'],
  ['LEVIATHAN_THREE_SEALS', 'The coil is held open: three seals closed'],
  ['LEVIATHAN_RECOVERED_X3', 'Leviathan recovered three times'],
  ['COIL_CLOSED', 'The coil closed on the party'],
  ['HUNTER_EXPOSED', 'The hunter is exposed: three tags landed'],
  ['HUNTER_RECOVERED_X3', 'The hunter recovered three times'],
  ['PARTY_FROZEN', 'Every living hero is frozen'],
  ['DARKNESS_BURNED_OUT', 'The Darkness is burned out: all five anchors'],
  ['DARKNESS_THREE_TAGS', 'The Darkness tagged the lone hero three times'],
  ['PHARAOH_BURNED', 'The Pharaoh is burned'],
  ['PHARAOH_RECOVERED_X3', 'The Pharaoh recovered three times'],
  ['MECH_DEFUSED', 'The mech is defused'],
  ['MECH_RECOVERED_X3', 'The mech recovered three times'],
  ['HANGED_CUT_DOWN', 'She is cut down'],
  ['HANGED_RECOVERED_X3', 'The Hanged recovered three times'],
  ['HANGED_RETURNED', 'The rope rose too high'],
  ['KRAKEN_BANISHED', 'The Kraken is banished'],
  ['KRAKEN_TIME_UP', 'The Kraken deadline expired'],
  ['KRAKEN_RECOVERED_X3', 'The Kraken recovered three times'],
  ['SHOGGOTH_BANISHED', 'The Shoggoth is banished'],
  ['SHOGGOTH_RECOVERED_X3', 'The Shoggoth recovered three times'],
  ['CAMAZOTZ_DRIVEN_OFF', 'Camazotz is driven off'],
  ['CAMAZOTZ_RECOVERED_X3', 'Camazotz recovered three times'],
  ['MOULT_NAMED', 'The true name is spoken'],
  ['MOULT_COMPLETE', 'The moult completed'],
  ['MOULT_RECOVERED_X3', 'The beast recovered three times'],
  ['MOULT_ALL_FROZEN', 'The whole party is frozen'],
  ['STAR_SPAWN_BANISHED', 'The Star-spawn is banished'],
  ['STARS_CAME_RIGHT', 'The stars came right'],
  ['STAR_SPAWN_RECOVERED_X3', 'The Star-spawn recovered three times'],
  ['LAMP_SEALED', 'The Smoke rests sealed'],
  ['LAMP_FREED', 'The Smoke goes free, owing nothing'],
  ['LAMP_WISH_TWISTED_X3', 'Three wishes were twisted'],
  ['DEEP_ONE_BANISHED', 'The Deep One is banished'],
  ['DEEP_ONE_NAME_SPENT', 'Two wrong names were spoken'],
  ['DEEP_ONE_RECOVERED_X3', 'The Deep One recovered three times'],
  ['MIMIC_SHUT_DOWN', 'The android is shut down'],
  ['THIRD_CALL_FAILED_X3', 'The third call failed three times'],
  ['ANDROID_RECOVERED_X3', 'The android recovered three times'],
  ['SPITTER_DISSOLVED', 'The Spitter dissolves in its own mess'],
  ['HOUSE_CUT', 'The puddles cut the house in two'],
  ['JACK_LAID_TO_REST', 'Crimson Jack is laid to rest'],
  ['JACK_RISEN_X3', 'Jack walked home three times'],
  ['SCARECROW_UNSTUFFED', 'The scarecrow is unstuffed'],
  ['SCARECROW_AT_GATE_X3', 'The scarecrow reached the field gate three times'],
  ['ROUND_TIME_UP', 'Round deadline expired'],
  ['PARTY_WIPED', 'Party wiped out'],
  ['INSUFFICIENT_ROSTER', 'Too few players remain'],
]);

const WAVE13_EVENTS = new Map([
  ['round-started', 'Round started'],
  ['round-cleared', 'Round cleared'],
  ['wave-started', 'New wave started'],
  ['complete', 'Haunt complete'],
  ['failed', 'Haunt failed'],
  ['web-cut', 'Web cut'],
  ['name-spoken', 'Guardian name spoken'],
  ['guardian-fell', 'Guardian fallen'],
  ['guardian-unmade', 'Guardian unmade'],
  ['watchman-announced', 'Watchman assigned'],
  ['rise', 'Water rose'],
  ['seal-restored', 'Seal restored'],
  ['barricade-broken', 'Barricade broken'],
  ['barricade-repaired', 'Barricade repaired'],
  ['wipe-started', 'Wipe started'],
  ['brute-laid-to-rest', 'Brute laid to rest'],
  ['name-complete', 'Name ritual completed'],
  ['FRAGMENT_OUT_OF_ORDER', 'Naming order reset'],
  ['WARD_PREPLACED', 'Ward placed'],
  ['SAGE_CAST', 'Transformation announced'],
  ['SAGE_BANISHED', 'Sage banished'],
  ['KEEPSAKE_PRESENTED', 'Keepsake presented'],
  ['TRUE_NAME_SPOKEN', 'True name spoken'],
  ['light-started', 'Light hold started'],
  ['VERSE_DONE', 'Verse finished'],
  ['llorona-grasp-skipped', 'Grasp skipped while suppressed'],
  ['STAGE_RESET', 'Seance stage reset'],
  ['RITE_ABANDONED', 'Rite abandoned'],
  ['GHOST_WHISPERS', 'Ghost whispers'],
  ['llorona-suppressed', 'La Llorona suppressed'],
  ['llorona-recovered', 'La Llorona recovered'],
  ['LLORONA_BANISHED', 'La Llorona laid to rest'],
  ['roar', 'The coil roars'],
  ['node-crushed', 'Door crushed'],
  ['node-cleared', 'Door cleared'],
  ['seal-started', 'Seal hold started'],
  ['seal-set', 'Seal set'],
  ['clear-started', 'Door clear started'],
  ['leviathan-withdrew', 'Leviathan withdrew'],
  ['leviathan-recovered', 'Leviathan recovered'],
  ['hunter-arrived', 'The hunter arrives'],
  ['hunter-revealed', 'Mirror held: the hunter is revealed'],
  ['hunter-hidden', 'The hunter hides again'],
  ['hunter-pinned', 'The hunter is pinned'],
  ['hunter-recovered', 'The hunter recovered'],
  ['hunter-tagged', 'Hunter tagged'],
  ['hunter-exposed', 'The hunter is exposed'],
  ['frozen', 'Hero frozen'],
  ['thaw-started', 'Thaw started'],
  ['thawed', 'Hero thawed'],
  ['darkness-arrived', 'The Darkness arrives'],
  ['burn-started', 'Burn started'],
  ['anchor-dimmed', 'Anchor dimmed'],
  ['anchor-relit', 'Anchor relit'],
  ['anchor-burned', 'Anchor burned out'],
  ['tagged', 'Hero tagged'],
  ['tag-forgiven', 'Tag forgiven'],
  ['torch-lit', 'Torch lit'],
  ['torch-out', 'Torch out'],
  ['pharaoh-struck', 'Pharaoh struck'],
  ['pharaoh-staggered', 'The Pharaoh is staggered'],
  ['pharaoh-recovered', 'The Pharaoh recovered'],
  ['mech-online', 'The mech powers up'],
  ['mech-fell', 'The mech is down'],
  ['mech-recovered', 'The mech stands back up'],
  ['watch-started', 'Watch started'],
  ['word-removed', 'Core word pulled'],
  ['core-removed', 'Core removed'],
  ['core-sabotaged', 'Core hold sabotaged'],
  ['anchor-sabotaged', 'Anchor hold sabotaged'],
  ['traitor-exposed', 'The traitor is exposed'],
  ['traitor-fled', 'The traitor fled'],
  ['mech-defused', 'Mech defused'],
  ['POSSESSED', 'A player is possessed'],
  ['CURED', 'Possession cured'],
  ['CURE_TAPPED', 'Cure touched'],
  ['NOOSE_LOWERED', 'The rope is within reach'],
  ['NOOSE_TAPPED', 'The noose is armed'],
  ['NOOSE_DISARMED', 'The noose is disarmed'],
  ['cut-started', 'Cut started'],
  ['CUT_ABANDONED', 'Cut abandoned'],
  ['NOOSE_SLIPS', 'The rope slips away'],
  ['NOOSE_BREAKS', 'The attempt breaks'],
  ['hanged-struck', 'The Hanged struck'],
  ['hanged-suppressed', 'The Hanged is stunned'],
  ['hanged-recovered', 'The Hanged recovered'],
  ['roar', 'A roar shakes the house'],
  ['node-crushed', 'A door is crushed shut'],
  ['water-thrown', 'Blessed water lands'],
  ['water-restocked', 'Another flask at hall'],
  ['light-guttered', 'A light gutters'],
  ['light-rekindled', 'The light returns'],
  ['kraken-struck', 'The head is struck'],
  ['kraken-withdrew', 'The head sinks'],
  ['kraken-recovered', 'The head recovers'],
  ['kraken-burned', 'The head burns back'],
  ['kraken-rose', 'The head rises again'],
  ['STATIC_MIND', 'Static Mind whispers'],
  ['CHOSEN_CURED', 'The Chosen is cured'],
  ['touch-started', 'Gentle touch started'],
  ['yield-started', 'The Chosen is letting go'],
  ['circle-hold-started', 'Circle hold started'],
  ['mirror-started', 'Mirror hold started'],
  ['shoggoth-struck', 'The Shoggoth is struck'],
  ['shoggoth-suppressed', 'The Shoggoth is stunned'],
  ['shoggoth-recovered', 'The Shoggoth recovered'],
  ['SCREAM_HEARD', 'A scream was heard'],
  ['CAMAZOTZ_SCREECH', 'Camazotz screeches'],
  ['LIGHT_KINDLED', 'A light is kindled'],
  ['VENT_OPEN', 'The vent is open'],
  ['VENT_RECLOSED', 'The vent closes'],
  ['camazotz-finale-ready', 'Camazotz arrives'],
  ['camazotz-suppressed', 'Camazotz is stunned'],
  ['camazotz-recovered', 'Camazotz recovered'],
  ['MOULT_BEAM', 'A freeze beam charges'],
  ['player-frozen', 'Hero frozen'],
  ['player-thawed', 'Hero thawed'],
  ['EVIDENCE_COLLECTED', 'Proof collected'],
  ['evidence-appeared', 'Another proof appears'],
  ['VOTE_CAST', 'A ballot is cast'],
  ['VOTE_SPLIT', 'The vote split'],
  ['VOTE_CALLED', 'A new vote is called'],
  ['TAKEN_NAMED', 'The Taken is named'],
  ['NAME_WRONG', 'Wrong name'],
  ['TAKEN_LOST', 'The beast took the Taken'],
  ['beast-suppressed', 'The beast is held off'],
  ['beast-recovered', 'The beast recovered'],
  ['MOULT_NAMED', 'The true name is spoken'],
  ['CAMAZOTZ_DRIVEN_OFF', 'Camazotz is driven off'],
  ['SHOGGOTH_BANISHED', 'The Shoggoth is banished'],
  ['HANGED_CUT_DOWN', 'She is cut down'],
  ['stars-countdown', 'The stars are moving'],
  ['lamp-lit', 'A star-lamp is lit'],
  ['lamp-out', 'A star-lamp goes out'],
  ['stars-aligned', 'The stars align'],
  ['card-struck', 'A false name falls away'],
  ['mirror-started', 'A name is being spoken'],
  ['wrong-name', 'That name was false'],
  ['grace-started', 'The circle wavers'],
  ['CIRCLE_BROKEN', 'The circle breaks'],
  ['star-spawn-struck', 'The Star-spawn is struck'],
  ['star-spawn-suppressed', 'The Star-spawn is stunned'],
  ['star-spawn-recovered', 'The Star-spawn recovered'],
  ['STAR_SPAWN_BANISHED', 'The Star-spawn is banished'],
  ['lamp-finale-ready', 'The Smoke rises'],
  ['page-surfaced', 'A page surfaces'],
  ['lamp-opened', 'The lamp is held open'],
  ['wish-started', 'A wish is being read'],
  ['practice-wish-granted', 'The practice wish is granted'],
  ['practice-wish-twisted', 'The practice wish twisted'],
  ['wish-twisted', 'The wish was twisted'],
  ['sweet-word-taken', 'A sweet word was taken'],
  ['LAMP_SEALED', 'The Smoke rests sealed'],
  ['LAMP_FREED', 'The Smoke goes free'],
  // Deep One
  ['DEEP_ONE_SURFACED', 'The elder surfaces'],
  ['DEEP_ONE_DIVED', 'The elder dives'],
  ['shadow-spawned', 'A husk appears'],
  ['READER', 'A Reader takes the glyphs'],
  ['READER_LEFT', 'The Reader role is free'],
  ['practice-read', 'The practice glyph is read'],
  ['READING', 'A glyph is read'],
  ['RITE_GRACE', 'The rite wavers'],
  ['deep-one:STAGE_RESET', 'The rite breaks and the name changes'],
  ['WRONG_NAME', 'That name was false'],
  ['DEEP_ONE_BANISHED', 'The Deep One is banished'],
  ['deep-one-struck', 'The elder is struck'],
  ['deep-one-suppressed', 'The elder is stunned'],
  ['deep-one-recovered', 'The elder recovered'],
  ['TIDE_WARNING', 'The tide is rising'],
  ['TIDE_FLOOD', 'A room floods'],
  ['deep-one-finale-ready', 'Something old surfaces'],
  // Android mimic
  ['spark-spawned', 'A spark crawls out'],
  ['practice-call', 'The practice call is heard'],
  ['call-made', 'A call is made'],
  ['call-voided', 'The third call is taken back'],
  ['third-call-failed', 'The third call failed'],
  ['android-walking', 'The android starts walking'],
  ['android-moved', 'The android moves'],
  ['android-searching', 'The android searches the room'],
  ['android-returned', 'The android climbs out of the vents'],
  ['android-down', 'The breaker drops the android'],
  ['android-struck', 'The android is struck'],
  ['android-suppressed', 'The android is stunned'],
  ['android-recovered', 'The android recovered'],
  ['mimic:hold-started', 'A hold started'],
  ['captured', 'The android is captured on screen'],
  ['core-pulled', 'The core is out'],
  ['shut-down', 'The android is shut down'],
  ['mimic-finale-ready', 'It is listening'],
  // Spitter
  ['spitter-arrived', 'The Spitter arrives'],
  ['spitter-moved', 'The Spitter moves'],
  ['spitter:enemy-spawned', 'A zombie appears'],
  ['bait', 'A hero takes the bait'],
  ['marked', 'A hero is marked'],
  ['puddle', 'A puddle lands'],
  ['puddle-renewed', 'A puddle is renewed'],
  ['puddle-dried', 'A puddle dries'],
  ['house-cut', 'The puddles cut the house'],
  ['bell', 'The bell rings'],
  ['bell-armed', 'A timed bell is armed'],
  ['stepped', 'The Spitter steps in its own mess'],
  ['practice-step', 'Practice step landed'],
  ['no-score', 'A fresh puddle did not count'],
  ['no-score:hardened', 'No score: its hide is still hard'],
  ['no-score:same-seat', 'No score: another hero must ring it in'],
  ['spitter:damage', 'A hero is burned'],
  // Crimson Jack
  ['crimson-jack-finale-ready', 'The burial begins'],
  ['husk-spawned', 'A husk appears'],
  ['jack-rose', 'Crimson Jack rises'],
  ['jack-moved', 'Jack moves'],
  ['jack-struck', 'Jack is struck'],
  ['jack-down', 'Jack is down'],
  ['jack-up', 'Jack is up again'],
  ['gift-taken', 'The Heir picks up a gift'],
  ['gift-dropped', 'A gift is set down'],
  ['stone-read', 'A mourning stone is read'],
  ['door-hold-started', 'The door is held'],
  ['door-barred', 'The door is barred'],
  ['rite-started', 'The rite begins'],
  ['wrong-rest', 'That was not the way to lay him. He is worse'],
  ['heir-changed', 'The Heir role passed'],
  ['heir-changed:idle', 'The Heir role passed: the Heir sat idle'],
  ['heir-changed:left', 'The Heir role passed: the Heir left'],
  // Scarecrow
  ['watch-taken', 'A new pair of eyes takes the watch'],
  ['creak', 'The scarecrow creaks: look at it'],
  ['lash', 'Too many eyes: it lashes out'],
  ['scarecrow-hopped', 'The scarecrow hops'],
  ['scarecrow-at-gate', 'The scarecrow reaches the field gate'],
  ['crow-spawned', 'A crow appears'],
  ['scarecrow:cut-started', 'A knot is being cut'],
  ['scarecrow:pull-started', 'The straw heart is being pulled'],
  ['knot-cut', 'A knot is cut'],
  ['shriek', 'It shrieks: every eye shuts'],
]);

function isWave13Status(s) {
  return WAVE13_SCENARIOS.has(resolveHauntType(s));
}

function wave13View(s) {
  const type = resolveHauntType(s);
  const grouped = s[type];
  const scenario = WAVE13_SCENARIOS.get(type);
  // A lone Moult runs under its own scenario id.
  const same = (id) => id === scenario || id === scenario + '.solo-no-traitor';
  if (same(s.haunt?.scenarioId)) return { ...s, ...s.haunt };
  return grouped && typeof grouped === 'object' && (!grouped.scenarioId || same(grouped.scenarioId))
    ? { ...s, ...grouped }
    : s;
}

function describeWave13(s) {
  const type = resolveHauntType(s);
  const view = wave13View(s);
  const lines = [];
  const count = (n) => Math.max(0, finiteOr(n, 0));
  const time = (ms) => fmtSeconds(count(ms)) + 's';
  const progress = (label, ms, duration) => label + ': ' + time(ms) + ' / ' + time(duration);
  const node = (id, fallback) => typeof id === 'string' && id ? id : fallback;
  const publicPlayer = (id) => typeof id === 'string' && s.players.some((p) => p?.id === id) ? id : '';
  const deadline = view.roundRemainingMs ?? view.roundDeadlineInMs ?? view.round?.remainingMs;

  if (view.soloHard === true) lines.push('Solo: hard');
  if (type === 'hunter' && view.soloNotice === 'solo: impossible') lines.push('Solo: impossible. Two players needed: one holds the mirror, one tags.');
  if (type === 'darkness' && view.soloHard === true && typeof view.soloRule === 'string' && ['LOBBY', 'PREP'].includes(s.phase)) {
    lines.push('Solo rule: ' + view.soloRule);
  }
  if (type === 'pharaoh' && ['LOBBY', 'PREP'].includes(s.phase)) {
    lines.push('Needs three or more players: solo and duo are impossible, three burners must hold together.');
  }
  if (type === 'mech' && ['LOBBY', 'PREP'].includes(s.phase)) {
    lines.push('Needs four or more players: solo is impossible. One player is secretly a traitor.');
  }
  if (type === 'hanged' && ['LOBBY', 'PREP'].includes(s.phase)) {
    lines.push('Solo is hard: one hand holds the light, the other the cut. In a party the ghost possesses a player, who cannot cut.');
  }
  if (type === 'kraken' && ['LOBBY', 'PREP'].includes(s.phase)) {
    lines.push('Needs three or more players: two hold lights and a third throws the water. With four or more, one is secretly a traitor.');
  }
  if (type === 'shoggoth' && ['LOBBY', 'PREP'].includes(s.phase)) {
    lines.push('Needs two or more players: solo is impossible, one speaks at the mirror while the rest hold the circle. With four or more, one player may stay free.');
  }
  if (type === 'camazotz' && ['LOBBY', 'PREP'].includes(s.phase)) {
    lines.push('Every phone needs its microphone: any scream or silent phone breaks the light. In a party one holds it and another keeps the bats off.');
  }
  if (type === 'moult' && ['LOBBY', 'PREP'].includes(s.phase)) {
    lines.push(view.soloHard === true
      ? 'Solo is hard: nobody is taken and there is no vote. Gather the proof, then hold the beast off and speak the name.'
      : 'One player is secretly taken. Gather the proof, name them, then hold the beast off while one speaks the name.');
  }
  if (type === 'star-spawn' && ['LOBBY', 'PREP'].includes(s.phase)) {
    const holders = count(view.ritual?.circle?.required);
    lines.push(view.soloHard === true
      ? 'Solo is hard: a longer countdown, and one 5s hold at the mirror speaks the name.'
      : 'Beat the countdown: keep three star-lamps lit to strike false names, then one speaks at the mirror.' +
        (holders > 0 ? ' Circle holders needed: ' + holders + '.' : ''));
  }
  if (type === 'lamp' && ['LOBBY', 'PREP'].includes(s.phase)) {
    lines.push(view.soloHard === true
      ? 'Solo is hard: find your trap words on three pages, then read the wish alone.'
      : 'Every phone holds words that would go wrong. Pool them out loud; one holds the lamp while another reads the wish.');
  }
  if (type === 'deep-one' && ['LOBBY', 'PREP'].includes(s.phase)) {
    const holders = count(view.ritual?.circle?.required);
    lines.push(view.soloHard === true
      ? 'Solo is hard: read three glyphs by light, then one 5s hold at the mirror speaks the name.'
      : 'One reads the glyphs by light and calls them out; a different player says the name at the mirror.' +
        (holders > 0 ? ' Circle holders needed: ' + holders + '.' : ''));
  }
  if (type === 'mimic' && ['LOBBY', 'PREP'].includes(s.phase)) {
    lines.push(view.soloHard === true
      ? 'Solo is hard: your third call sounds 12s after you make it, so you can reach the breaker.'
      : 'Two calls pull it close; the third must drag it across the vent. Whoever makes that call cannot cut the breaker.');
  }
  if (type === 'spitter' && ['LOBBY', 'PREP'].includes(s.phase)) {
    lines.push(view.soloHard === true
      ? 'Solo is hard: ' + (typeof view.soloRule === 'string' ? view.soloRule : 'drop a timed bell, then bait.')
      : 'One hero baits the spit; a different hero rings it in. Three fresh puddles dissolve it.');
  }
  if (type === 'crimson-jack' && ['LOBBY', 'PREP'].includes(s.phase)) {
    lines.push(view.soloHard === true
      ? 'Solo is hard: read the three mourning stones, bar the door, then hold the rite alone.'
      : 'Every phone holds burial clues. One Heir carries a gift to a grave and holds the rite while a friend holds the door.');
  }
  if (type === 'scarecrow' && ['LOBBY', 'PREP'].includes(s.phase)) {
    lines.push(view.soloHard === true
      ? 'Solo is hard: watch it for 4s, then dash and cut while it stays rooted.'
      : 'One phone watches it so it cannot move; others cut the knots. Eyes give out, so pass the watch on.');
    const ready = (Array.isArray(view.gazeReadyIds) ? view.gazeReadyIds : []).filter((id) => publicPlayer(id));
    lines.push('Phones ready to watch: ' + ready.length + ' (needed: ' + count(view.gazeNeeded) + ')' +
      (ready.length ? ': ' + ready.join(', ') : ''));
  }
  if (s.stopped || s.phase === 'STOPPED') return [...lines, 'Play stopped. Wait for the host to resume.'];
  if (s.hostPaused) return [...lines, 'Play paused. Wait for the host to reconnect.'];
  if (s.phase === 'LOBBY') return [...lines, 'Assemble the party, then begin the haunt.'];
  if (s.phase === 'PREP') {
    const prep = {
      guardian: 'Gather at hall. A web-cutting item is available there.',
      flood: 'Locate the high room at ' + node((view.flood ?? view).highRoom, 'the marked refuge') + '.',
      brute: 'Gather at hall and ready the throwables.',
      sage: 'Gather at hall. Ward requirements depend on party size.',
      llorona: 'Gather at hall. One player carries the keepsake to the mirror while the others hold the circle.',
      leviathan: 'Gather at hall. Seal the coil open at the three anchors while the party clears crushed doors.',
      hunter: 'Gather at hall. One player holds the mirror at spine while another tags the hunter from mouth.',
      darkness: 'Gather at hall. Burn out the anchors. In a party, a second hero watches whoever burns.',
      pharaoh: 'Gather at hall. Torches light at the brazier; three lit torches together burn the Pharaoh.',
      mech: 'Gather at hall. Stun the mech together, watch each other, pull the core words, then hold the anchor.',
      hanged: 'Gather at hall. Hold a steady light on the noose, cut it, and touch the possessed player in the same moment.',
      kraken: 'Gather at hall. Pick up blessed water; two hold lights at the window while a third throws it.',
      shoggoth: 'Gather at hall. Cure the Chosen with a gentle touch, then one speaks the name at the mirror while the others hold the circle.',
      camazotz: 'Gather at hall. Stay quiet, hold the light under the vent and keep the bats off it.',
      moult: 'Gather at hall. Thaw anyone the beam freezes by holding on their spot.',
      'star-spawn': 'Gather at hall. Light the star-lamps, then speak the true name at the mirror.',
      lamp: 'Gather at hall. The Smoke cannot be fought, only out-worded.',
      'deep-one': 'Gather at hall. Read the elder by light, then say its name at the mirror.',
      mimic: 'Gather at hall. It walks to what it hears. Pull it across the vent and cut the breaker.',
      spitter: 'Gather at hall. Make it step in its own mess.',
      'crimson-jack': 'Gather at hall. He has been buried badly before. Lay him right.',
      scarecrow: 'Gather at hall. It only moves when nobody is looking. Aim each phone at the room with tracking on.',
    };
    return [...lines, prep[type], 'Start the round when everyone is ready.'];
  }
  if (s.phase === 'BREATHER_1' || s.phase === 'BREATHER_2') {
    return [...lines, 'Regroup at hall for the next round.'];
  }
  if (s.phase === 'COMPLETE' || s.phase === 'FAILED') {
    const outcome = view.outcome ?? view.boss?.outcome ?? view.brute?.outcome ?? view.sage?.outcome ?? view.llorona?.outcome ?? view.leviathan?.outcome ?? view.hunter?.outcome;
    return [...lines, WAVE13_OUTCOMES.get(outcome) ?? (s.phase === 'COMPLETE' ? 'Haunt complete' : 'Haunt failed')];
  }
  if (!['R1', 'R2', 'R3'].includes(s.phase)) return lines;

  const finale = s.phase === 'R3';
  if (Number.isFinite(deadline)) lines.push('Round time left: ' + time(deadline));
  if (Number.isFinite(view.wave?.index) && Number.isFinite(view.wave?.total)) {
    lines.push('Wave ' + count(view.wave.index) + ' / ' + count(view.wave.total));
  }
  if (Array.isArray(view.enemies)) {
    const enemyLabel = type === 'hunter' ? 'Hatchlings' : type === 'darkness' ? 'Shamblers' : type === 'pharaoh' ? 'Mummies' : type === 'mech' ? 'Drones' : type === 'hanged' || type === 'shoggoth' ? 'Shadows' : type === 'kraken' ? 'Tentacles' : type === 'camazotz' ? 'Bats' : type === 'moult' ? 'Greylings' : type === 'star-spawn' ? 'Husks' : type === 'lamp' ? 'Wisps' : type === 'deep-one' ? 'Husks' : type === 'mimic' ? 'Sparks' : type === 'spitter' ? 'Zombies' : type === 'crimson-jack' ? 'Husks' : type === 'scarecrow' ? 'Crows' : 'Enemies';
    lines.push(enemyLabel + ' standing: ' + view.enemies.filter((enemy) => enemy?.alive === true).length);
  }
  if (type === 'guardian') {
    const boss = view.boss;
    const wipe = view.wipe;
    if (Array.isArray(view.webs)) {
      for (const web of view.webs) {
        if (web?.state === 'cut') lines.push('Web cut at ' + node(web.nodeId, 'the marked passage'));
        if (web?.state === 'intact') {
          lines.push((web.reserved === true ? 'Web cut in progress at ' : 'Cut the web at ') + node(web.nodeId, 'the marked passage'));
        }
      }
    }
    if (boss?.present === true) {
      lines.push('Guardian at ' + node(boss.nodeId, 'the marked position') + (boss.invulnerable === true ? ' (invulnerable)' : ''));
      if (boss.tell?.code === 'STONE_GRIND') lines.push('Stone Grind in ' + time(boss.tell.hitInMs));
      if (boss.tell?.code === 'GUARDIAN_STEP') lines.push('Guardian steps in ' + time(boss.tell.hitInMs));
    }
    if (finale) {
      lines.push('Recoveries: ' + count(boss?.recoveries) + ' / ' + count(boss?.maxRecoveries ?? 3));
      if (view.nameSpoken === true) lines.push('NAME SPOKEN');
      if (boss?.fallen === true) {
        lines.push('Guardian fallen. Window: ' + time(boss.suppressionRemainingMs));
        if (publicPlayer(boss.strikerId)) lines.push('Striker: ' + boss.strikerId);
        lines.push(wipe?.active === true
          ? progress('Wipe at ' + node(wipe.nodeId, 'mouth'), wipe.progressMs, wipe.durationMs)
          : 'Hold the wipe at ' + node(wipe?.nodeId, 'mouth') + '.');
      } else if (view.nameSpoken === true) {
        lines.push('Strike the Guardian to bring it down.');
      } else {
        lines.push('After cutting all webs, speak the name at spine.');
      }
    } else {
      lines.push('Clear the enemies and cut the active web to advance.');
    }
  } else if (type === 'flood') {
    const water = view.flood ?? view;
    const flooded = Array.isArray(water.floodedNodes)
      ? water.floodedNodes.map((entry) => typeof entry === 'string' ? entry : entry?.nodeId).filter((id) => typeof id === 'string' && id)
      : [];
    if (flooded.length) lines.push('Flooded: ' + flooded.join(', '));
    if (s.phase !== 'R1' && publicPlayer(water.watchman)) lines.push('Watchman: ' + water.watchman);
    if (s.phase === 'R1') lines.push('Clear the swarm.');
    if (s.phase === 'R2') lines.push('Clear both waves and get through the rehearsal rise.');
    if (finale) {
      lines.push('Gather all living players at ' + node(water.highRoom, 'the high room') + '.');
      if (Number.isFinite(water.deadlineRemainingMs)) lines.push('Flood time left: ' + time(water.deadlineRemainingMs));
      lines.push('Rises resolved: ' + count(water.risesResolved) + ' / ' + count(water.risesTotal));
      if (water.arrivals) {
        lines.push('High room: ' + count(water.arrivals.inside) + ' / ' + count(water.arrivals.living) +
          ' living players inside (minimum ' + count(water.arrivals.required) + ')');
      }
      lines.push('Seal: ' + count(water.sealHp) + ' / ' + count(water.sealMaxHp ?? 50) + ' HP');
      if (water.repair) {
        lines.push('Seal repair: ' + time(water.repair.remainingMs) + ' left on the hold');
      } else if (water.sealOpen !== true) {
        lines.push('Sealing opens after the first rise.');
      } else if (water.sealHp < (water.sealMaxHp ?? 50)) {
        lines.push(water.sealHp > 0 ? 'Repair the seal as needed.' : 'Hold to restore the seal.');
      }
    }
  } else if (type === 'brute') {
    const brute = view.brute ?? view;
    const board = view.barricade;
    if (s.phase === 'R1') lines.push('Clear the shamblers.');
    if (board && s.phase !== 'R1') {
      lines.push('Barricade: ' + count(board.hp) + ' / ' + count(board.maxHp) + ' HP' + (board.broken === true ? ' (broken)' : ''));
      if (board.repair) lines.push(progress('Repair at spine', board.repair.progressMs, board.repair.durationMs));
      else if (board.hp < board.maxHp) lines.push('Repair the boards from spine.');
    }
    if (Array.isArray(view.tags) && view.tags.length > 0) lines.push('Active Chain Tags: ' + view.tags.length);
    if (brute.present === true) {
      lines.push('Brute at ' + node(brute.nodeId, 'the marked position') + (brute.invulnerable === true ? ' (invulnerable)' : ''));
      if (brute.windup?.kind === 'brute-board') lines.push('Swing at the barricade in ' + time(brute.windup.hitInMs));
      if (brute.windup?.kind === 'brute-hero') {
        const target = publicPlayer(brute.windup.targetId);
        lines.push((target ? 'Swing at ' + target : 'Swing at a hero') + ' in ' + time(brute.windup.hitInMs));
      }
    }
    if (s.phase === 'R2') {
      lines.push(board?.repairedThisRound === true ? 'Manual repair complete. Clear both waves.' : 'Clear both waves and complete one manual repair.');
    }
    if (finale) {
      lines.push('Failed falls: ' + count(brute.failedFalls) + ' / ' + count(brute.maxFalls ?? 3));
      if (brute.fall) {
        lines.push('Brute fallen. Window: ' + time(brute.fall.remainingMs));
        if (publicPlayer(brute.fall.strikerId)) lines.push('Striker: ' + brute.fall.strikerId);
        const wipe = brute.fall.wipe;
        if (board?.broken === true) lines.push('Restore the barricade to open the wipe.');
        else lines.push(wipe ? progress('Wipe at mouth', wipe.progressMs, wipe.durationMs) : 'Hold the wipe at mouth while the boards stand.');
      } else {
        lines.push('Bring down the Brute and keep the barricade standing for the wipe.');
      }
    }
  } else if (type === 'sage') {
    if (s.phase === 'R1') lines.push('Clear the imps and wait for the tutorial cast to resolve.');
    if (s.phase === 'R2') {
      lines.push('Clear both waves and rescue anyone turned to stone.');
      const required = view.placements?.required;
      const placed = view.placements?.placed;
      if (Array.isArray(required) && Array.isArray(placed)) {
        for (const id of required) {
          if (typeof id === 'string') lines.push((placed.includes(id) ? 'Ward placed at ' : 'Place a ward at ') + id);
        }
      }
    }
    if (s.phase !== 'R1') {
      const label = s.phase === 'R2' ? 'Practice name' : 'Name ritual';
      lines.push(label + ': ' + (view.name?.complete === true ? 'complete' : Math.min(3, count(view.name?.progress)) + ' / 3'));
      if (view.name?.cooldownRemainingMs > 0) lines.push('Naming retry in ' + time(view.name.cooldownRemainingMs));
    }
    if (view.cast) lines.push('Transformation resolves in ' + time(view.cast.resolveInMs));
    if (Array.isArray(view.stoned) && view.stoned.length > 0) lines.push('Turned to stone: ' + view.stoned.length + '. Rescue at the same node.');
    if (finale) {
      lines.push('Tier ' + count(view.tier) + ' ? Dread radius ' + count(view.dreadRadius) + ' hops ? Imps ' + count(view.impCount));
      const wards = [view.wards?.door, view.wards?.mirror];
      for (const [index, ward] of wards.entries()) {
        const where = node(ward?.nodeId, index === 0 ? 'tribute-door' : 'spine');
        const state = ward?.state;
        lines.push(state === 'placed' ? 'Ward placed at ' + where : state === 'held' ? 'Ward held at ' + where : 'Hold the ward at ' + where + '.');
      }
      const banish = view.banish;
      if (banish?.holderId) {
        const label = banish.paused === true ? 'Banish paused. Restore both wards' : 'Banish at mouth';
        lines.push(progress(label, banish.creditMs, banish.durationMs));
      } else if (view.name?.complete === true) {
        lines.push('With both wards active, hold Banish at mouth.');
      } else {
        lines.push('Complete the name ritual, then hold both wards and Banish.');
      }
    }
  } else if (type === 'llorona') {
    const circle = view.circle ?? {};
    const holders = Array.isArray(circle.holderIds) ? circle.holderIds.length : 0;
    const required = count(circle.required);
    const ghost = view.llorona ?? {};
    if (s.phase === 'R1') lines.push('Clear the shadows. The first one down teaches what a lie looks like.');
    if (s.phase === 'R2') lines.push('Clear both waves. Holding the circle at hall is free practice.');
    if (s.phase !== 'R1') {
      lines.push(required === 0 && view.soloHard === true
        ? 'Circle: the mirror hold stands as the circle'
        : 'Circle at ' + node(circle.nodeId, 'hall') + ': ' + holders + ' / ' + required + (circle.complete === true ? ' (complete)' : '') + (count(circle.readyInMs) > 0 ? ', circle forming, ' + time(circle.readyInMs) : ''));
    }
    if (finale) {
      lines.push('Intensity: ' + count(view.intensity) + ' / 2');
      const keepsake = view.keepsake;
      if (keepsake?.carried === true) lines.push('Keepsake carried' + (publicPlayer(view.callerId) ? ' by ' + view.callerId : ''));
      else lines.push('Keepsake at ' + node(keepsake?.nodeId, 'the marked position'));
      const rite = {
        idle: 'Bring the keepsake to ' + node(view.mirrorNodeId, 'spine') + ' and present it.',
        present: 'Keepsake presented. The caller speaks the true name.',
        named: 'True name spoken. Hold the circle, then the light.',
      };
      if (view.step === 'light') lines.push(progress('Light at ' + node(view.mirrorNodeId, 'spine'), view.creditMs, view.durationMs));
      else lines.push(rite[view.step] ?? rite.idle);
      if (Number.isFinite(view.verse) && Number.isFinite(view.stages)) lines.push('Verse ' + count(view.verse) + ' / ' + count(view.stages));
      if (count(view.surge) > 0) lines.push('Shadow surge: ' + count(view.surge) + ' standing. Put them down before the light.');
      lines.push('Recoveries: ' + count(ghost.recoveries) + ' / 3');
      if (ghost.suppressed === true) lines.push('La Llorona suppressed: ' + time(ghost.suppressedRemainingMs));
      lines.push(view.soloHard === true
        ? 'Sanity drain: 60 per minute through the whole verse'
        : 'Sanity drain: 20 per minute for each circle holder');
    }
    if (view.whispers && count(view.whispers.beats) > 0) {
      lines.push('Whispers: ' + count(view.whispers.count) + ' over ' + count(view.whispers.beats) + ' beats');
    }
  } else if (type === 'leviathan') {
    const boss = view.boss ?? {};
    const seals = view.seals ?? {};
    const anchors = Array.isArray(view.anchors) ? view.anchors : [];
    if (s.phase === 'R1') lines.push('Clear the flood-spawn. Strike and sidestep on the tells.');
    if (s.phase === 'R2') lines.push('Clear both waves, then clear the rehearsal crush from an adjacent node.');
    if (finale) {
      lines.push('Coil closes in ' + time(view.coilRemainingMs));
      lines.push('Seals set: ' + count(seals.sealedCount) + ' / ' + count(view.sealsRequired) +
        (seals.mode === 'sequential' ? ' (one at a time)' : ' (held together)'));
      for (const anchor of anchors) {
        if (anchor?.active !== true) continue;
        const where = node(anchor.nodeId, 'the marked anchor');
        const holder = publicPlayer(anchor.holderId);
        lines.push(anchor.sealed === true ? 'Sealed at ' + where
          : anchor.denied === true ? 'Crushed (denied) at ' + where
          : (holder ? 'Seal held at ' + where + ' by ' + holder : 'Seal at ' + where) +
            (Number.isFinite(anchor.crushInMs) ? '. Crush lands in ' + time(anchor.crushInMs) : ''));
      }
      lines.push('Doors cleared: ' + count(view.clearsDone) + ' / ' + count(view.clearsNeeded) +
        (view.sealsOpen === true ? ' (seals open)' : ' (seals locked)'));
      if (typeof view.deniedNode === 'string' && view.deniedNode) {
        lines.push('Denied node: ' + view.deniedNode + '. Clear it from next door (' + time(view.clearDurationMs) + ').');
      }
      if (seals.mode === 'simultaneous' && seals.overlapActive === true) {
        lines.push(progress('Seal overlap', seals.overlapMs, seals.durationMs));
      }
      if (boss.present === true) {
        lines.push('Serpent at ' + node(boss.nodeId, 'spine') + ': ' + count(boss.hp) + ' / ' + count(boss.maxHp) + ' HP (' + String(boss.state ?? '').toLowerCase() + ')');
        if (boss.withdrawn === true) {
          lines.push('Leviathan withdrawn: ' + time(boss.suppressionRemainingMs));
          if (publicPlayer(boss.strikerId)) lines.push('Striker: ' + boss.strikerId);
        }
        lines.push('Recoveries: ' + count(boss.recoveries) + ' / ' + count(boss.maxRecoveries ?? 3));
      }
    }
  } else if (type === 'hunter') {
    const hunter = view.hunter ?? {};
    const holder = publicPlayer(view.mirror?.holderId);
    if (s.phase === 'R1') lines.push('Clear the hatchlings. Strike and sidestep on the tells.');
    if (s.phase === 'R2') {
      lines.push('Clear both waves, then hold the mirror at spine while another hero tags from mouth.');
      lines.push('Practice tag: ' + (hunter.practiceTagged === true ? 'landed' : 'not yet'));
    }
    if (hunter.present === true) {
      lines.push('Hunter ' + (hunter.revealed === true ? 'revealed at ' + node(hunter.nodeId, 'the marked position') : 'hidden') +
        (hunter.invulnerable === true ? ' (invulnerable)' : ''));
      lines.push('Mirror: ' + (holder ? 'held by ' + holder : 'not held'));
    }
    if (finale) {
      lines.push(count(view.mirrorOpensInMs) > 0 ? 'Mirror cold: opens in ' + time(view.mirrorOpensInMs) : 'Mirror ready');
      lines.push('Hunter HP: ' + count(hunter.hp) + ' / ' + count(hunter.maxHp));
      if (hunter.fall) {
        lines.push('Hunter pinned: ' + time(hunter.fall.remainingMs) + ' left');
        if (publicPlayer(hunter.fall.strikerId)) lines.push('Striker: ' + hunter.fall.strikerId);
        lines.push('Tags: ' + count(hunter.fall.tags) + ' / ' + count(hunter.fall.tagsRequired ?? 3));
      } else {
        lines.push('Tags: 0 / 3 (pin the hunter first)');
      }
      lines.push('Recoveries: ' + count(hunter.recoveries) + ' / ' + count(hunter.maxRecoveries ?? 3));
    }
    for (const attack of Array.isArray(view.attacks) ? view.attacks : []) {
      if (attack?.sourceId !== 'hunter') continue;
      const target = publicPlayer(attack.targetId) || 'a hero';
      lines.push(attack.kind === 'hunter-beam' ? 'Freeze beam on ' + target + ' in ' + time(attack.hitInMs)
        : 'Hunter melee on ' + target + ' in ' + time(attack.hitInMs));
    }
    const frozen = (Array.isArray(s.players) ? s.players : []).filter((p) => p?.frozen && typeof p.id === 'string').map((p) => p.id);
    if (frozen.length > 0) lines.push('Frozen: ' + frozen.join(', ') + '. Thaw from the same node.');
    for (const thaw of Array.isArray(view.thaws) ? view.thaws : []) {
      if (publicPlayer(thaw?.targetId)) lines.push(progress('Thaw of ' + thaw.targetId, thaw.progressMs, thaw.durationMs));
    }
  } else if (type === 'darkness') {
    const dark = view.darkness ?? {};
    if (s.phase === 'R1') lines.push('Clear the shamblers. Strike and sidestep on the tells.');
    if (s.phase === 'R2') {
      lines.push('Clear both waves and burn any one anchor as a rehearsal.');
      lines.push('Rehearsal burn: ' + (view.rehearsalDone === true ? 'done' : 'not yet'));
    }
    if (view.anchorsActive === true) {
      lines.push('Anchors burned: ' + count(view.burnedCount) + ' / ' + count(view.anchorsRequired ?? 5));
      for (const anchor of Array.isArray(view.anchors) ? view.anchors : []) {
        const at = 'Anchor at ' + node(anchor?.nodeId, 'unknown');
        if (anchor?.burned === true) { lines.push(at + ': burned out'); continue; }
        let line = at + ': stage ' + count(anchor?.stage) + ' / ' + count(anchor?.stages);
        const burn = anchor?.burn;
        if (burn) {
          const burner = publicPlayer(burn.burnerId) || 'a hero';
          line += '. ' + progress('Burn by ' + burner, burn.progressMs, burn.durationMs) + (burn.paused === true ? ' (paused: strike the shambler)' : '');
        }
        lines.push(line);
      }
    }
    if (dark.present === true) {
      lines.push('Darkness at ' + node(dark.nodeId, 'unknown') + ' (cannot be struck): ' + count(dark.hp) + ' / ' + count(dark.maxHp));
      lines.push('Darkness moves in ' + time(dark.nextStepInMs) + ', checks in ' + time(dark.nextCheckInMs));
      if (dark.windup) lines.push('Darkness tag on ' + (publicPlayer(dark.windup.targetId) || 'a hero') + ' in ' + time(dark.windup.hitInMs));
    }
    if (finale && typeof view.nextRefillInMs === 'number') lines.push('Next shamblers in ' + time(view.nextRefillInMs));
    if (typeof view.watcherHint === 'string' && view.watcherHint) lines.push('Watcher: ' + view.watcherHint);
    const tagged = (Array.isArray(s.players) ? s.players : []).filter((p) => count(p?.tags) > 0 && typeof p.id === 'string');
    if (tagged.length > 0) lines.push('Tags: ' + tagged.map((p) => p.id + ' ' + count(p.tags) + ' / ' + count(view.tagLimit ?? 3)).join(', '));
  } else if (type === 'pharaoh') {
    const boss = view.boss ?? {};
    const burn = view.burn ?? {};
    if (s.phase === 'R1') lines.push('Clear the mummies. Strike and sidestep on the tells.');
    if (s.phase === 'R2') {
      lines.push('Clear both waves and light a torch at ' + node(view.brazierNode, 'hall') + '.');
      lines.push('Torch lit this round: ' + (view.wave?.torchLit === true ? 'yes' : 'not yet'));
    }
    for (const row of Array.isArray(view.floorTorches) ? view.floorTorches : []) {
      lines.push('Torches at ' + node(row?.nodeId, 'unknown') + ': ' + count(row?.count) + ' (' + count(row?.lit) + ' lit)');
    }
    const flames = (Array.isArray(s.players) ? s.players : []).filter((p) => p?.lit === true && typeof p.id === 'string');
    if (flames.length > 0) lines.push('Carrying fire: ' + flames.map((p) => p.id).join(', '));
    if (finale) {
      lines.push('Recoveries: ' + count(boss.recoveries) + ' / ' + count(boss.maxRecoveries ?? 3));
      if (boss.shrouded === true) {
        lines.push('The Pharaoh is shrouded. Mummies down: ' + count(view.procession?.slain) + ' / ' + count(view.procession?.needed));
      } else if (boss.staggered === true) {
        lines.push('Pharaoh staggered. Burn window: ' + time(boss.suppressionRemainingMs));
        lines.push(progress('Three burners at ' + node(view.pharaohNode, 'mouth') + ' (' +
          (Array.isArray(burn.burners) ? burn.burners.length : 0) + ' / ' + count(burn.required ?? 3) + ')', burn.overlapMs, burn.durationMs));
      } else {
        lines.push('Strike the Pharaoh with fire to stagger him.');
      }
    }
  } else if (type === 'hanged') {
    const rite = view.ritual ?? {};
    const noose = rite.noose ?? {};
    const ghost = view.ghost ?? {};
    const possessed = publicPlayer(rite.possessedId);
    if (s.phase === 'R1') lines.push('Clear the shadows. Strike and sidestep on the tells.');
    if (s.phase === 'R2') lines.push('Clear both waves and cure whoever she takes.');
    if (possessed) lines.push('Possessed: ' + possessed + '. Stand with them and touch them.');
    if (finale) {
      lines.push('Tier: ' + (rite.tierName ?? 'HANGING') + ' (' + count(rite.tier) + ' / ' + count(rite.tierMax ?? 2) + ')');
      if (rite.door?.blocked === true) lines.push('The Hall door is blocked. Go the long way.');
      if (noose.lowered !== true) lines.push('The rope comes within reach in ' + time(noose.descentRemainingMs));
      else if (publicPlayer(rite.lightBy)) {
        lines.push(progress('Light on the noose (' + rite.lightBy + ')', rite.lightCreditMs, rite.lightMs));
        if (rite.cutLive === true) lines.push(progress('Cut (' + publicPlayer(rite.cutBy) + ')', rite.cutCreditMs, rite.cutMs));
        else if (publicPlayer(rite.armedBy)) lines.push('Noose armed by ' + rite.armedBy);
      } else lines.push('Hold a steady light on the noose at ' + node(noose.nodeId, 'hall-fork') + '.');
      lines.push('Recoveries: ' + count(ghost.recoveries) + ' / 3');
      if (ghost.suppressed === true) lines.push('The Hanged is stunned: ' + time(ghost.suppressedRemainingMs));
    }
  } else if (type === 'shoggoth') {
    const rite = view.ritual ?? {};
    const ghost = view.shoggoth ?? {};
    const circle = rite.circle ?? {};
    const holding = Array.isArray(circle.holderIds) ? circle.holderIds.length : 0;
    if (s.phase === 'R1') lines.push('Clear the shadows. Strike and sidestep on the tells.');
    if (s.phase === 'R2') lines.push('Clear both waves and practise the circle at ' + node(circle.nodeId, 'hall') + '.');
    if (finale) {
      const chosen = publicPlayer(rite.chosenId);
      if (rite.stage === 'through') lines.push('It comes through: ' + time(rite.throughRemainingMs) + '. Put the shadows down.');
      else if (rite.stage === 'possession') {
        const cure = rite.cure ?? {};
        lines.push(chosen ? 'The Chosen: ' + chosen + '. Cure them at ' + node(cure.nodeId, 'hall') + '.' : 'Nobody is taken yet. Revive the fallen.');
        lines.push(progress('Cure (' + (Array.isArray(cure.toucherIds) ? cure.toucherIds.length : 0) + ' / ' + count(cure.required) + ' touching)', cure.creditMs, cure.durationMs));
        if (cure.calm === false) lines.push('A shadow is at ' + node(cure.nodeId, 'hall') + ': the cure is paused.');
      } else if (rite.stage === 'banish') {
        lines.push('Circle at ' + node(circle.nodeId, 'hall') + ': ' + holding + ' / ' + count(circle.required));
        if (rite.step === 'mirror') lines.push(progress('Mirror at ' + node(rite.mirrorNodeId, 'spine'), rite.creditMs, rite.durationMs));
        else if (rite.step === 'named') lines.push('Name spoken by ' + publicPlayer(rite.callerId) + '. Complete the circle, then hold the mirror.');
        else lines.push('One player says the name at ' + node(rite.mirrorNodeId, 'spine') + '.');
      }
      lines.push('Intensity: ' + count(rite.intensity) + ' / 2');
      lines.push('Recoveries: ' + count(ghost.recoveries) + ' / 3');
      if (ghost.suppressed === true) lines.push('The Shoggoth is stunned: ' + time(ghost.suppressedRemainingMs));
    }
  } else if (type === 'moult') {
    const proof = view.evidence ?? {};
    const vote = view.vote ?? {};
    const beast = view.beast ?? {};
    const names = (ids) => (Array.isArray(ids) ? ids : []).filter((id) => publicPlayer(id)).join(', ');
    if (s.phase === 'R1') lines.push('Clear the greylings. Watch for the first freeze beam.');
    if (s.phase === 'R2') lines.push('Clear both waves and thaw whoever the beam freezes.');
    if (view.beam && names(view.beam.targetIds)) lines.push('Freeze beam on ' + names(view.beam.targetIds) + ' in ' + time(view.beam.resolveInMs));
    if (names(view.frozen)) lines.push('Frozen: ' + names(view.frozen) + '. Stand with them and hold to thaw.');
    if (finale) {
      lines.push('Proof: ' + count(proof.collected) + ' / ' + count(proof.required));
      for (const piece of Array.isArray(proof.pieces) ? proof.pieces : []) {
        if (piece?.state === 'STAGED') lines.push('Proof waits at ' + node(piece.nodeId, 'the marked spot'));
      }
      if (publicPlayer(vote.namedTakenId)) lines.push('The Taken was ' + vote.namedTakenId + '. They are free.');
      else if (vote.takenLost === true) lines.push('The beast took the Taken. No vote.');
      else if (vote.open === true) {
        const ballots = Array.isArray(vote.ballots) ? vote.ballots : [];
        lines.push('Name the Taken: ' + ballots.length + ' ballots, ' + time(vote.resolvesInMs) + ' left');
        for (const b of ballots) if (publicPlayer(b?.voterId) && publicPlayer(b?.targetId)) lines.push(b.voterId + ' names ' + b.targetId);
      }
      if (names(vote.cleared)) lines.push('Cleared: ' + names(vote.cleared));
      if (count(vote.tier) > 0) lines.push('Wrong names: ' + count(vote.tier) + ' / ' + count(vote.tierCap));
      lines.push('Recoveries: ' + count(beast.recoveries) + ' / 3');
      if (beast.suppressed === true) lines.push('The beast is held off: ' + time(beast.suppressedRemainingMs));
      const callers = names(view.finale?.holderIds);
      if (callers) lines.push('Speaking the true name: ' + callers);
    }
  } else if (type === 'star-spawn') {
    const rite = view.ritual ?? {};
    const boss = view.starSpawn ?? {};
    const circle = rite.circle ?? {};
    const lamps = Array.isArray(view.lamps) ? view.lamps : [];
    const sky = view.sky ?? {};
    const names = (ids) => (Array.isArray(ids) ? ids : []).filter((id) => publicPlayer(id)).join(', ');
    if (s.phase === 'R1') lines.push('Clear the husks. Strike and sidestep on the tells.');
    if (s.phase === 'R2') lines.push('Clear both waves and light each star-lamp once. Husks put lit lamps out.');
    if (finale) lines.push('Stars come right in ' + time(view.countdownRemainingMs));
    if (s.phase !== 'R1') {
      if (sky.state === 'dark') lines.push('The sky is dark for ' + time(sky.darkRemainingMs));
      for (const lamp of lamps) {
        lines.push('Star-lamp at ' + node(lamp?.nodeId, 'unknown') + ': ' +
          (lamp?.lit === true ? 'lit, ' + time(lamp.burnRemainingMs) : lamp?.litOnce === true ? 'out (lit once)' : 'out'));
      }
    }
    if (finale) {
      const left = (Array.isArray(view.cards) ? view.cards : []).filter((card) => card?.struck !== true).map((card) => card?.name);
      lines.push('Names left: ' + left.join(', '));
      lines.push('Alignments: ' + count(rite.alignments) + ' / ' + count(rite.alignmentTarget ?? 3));
      if (count(rite.holdOutMs) > 0) lines.push(progress('Holding the sky', rite.holdOutMs, rite.holdOutTargetMs));
      if (count(circle.required) > 0) {
        lines.push('Circle holders at ' + node(circle.nodeId, 'hall') + ': ' +
          (Array.isArray(circle.holderIds) ? circle.holderIds.length : 0) + ' / ' + count(circle.required) + ' needed');
      }
      if (rite.step === 'mirror') {
        lines.push(progress('Name spoken at ' + node(rite.mirrorNodeId, 'spine') + ' by ' + publicPlayer(rite.callerId), rite.creditMs, rite.durationMs));
        if (rite.graceRemainingMs !== null && rite.graceRemainingMs !== undefined) lines.push('The circle wavers: ' + time(rite.graceRemainingMs));
      }
      if (names(rite.sitOutIds)) lines.push('Cannot speak the next name: ' + names(rite.sitOutIds));
      lines.push('Intensity: ' + count(rite.tier) + ' / 2');
      lines.push('Stun needs ' + (boss.suppressionStrikers === 2 ? 'two strikers' : 'one striker'));
      lines.push('Recoveries: ' + count(boss.recoveries) + ' / 3');
      if (boss.suppressed === true) lines.push('The Star-spawn is stunned: ' + time(boss.suppressedRemainingMs));
    }
  } else if (type === 'lamp') {
    const wish = view.wish ?? {};
    if (s.phase === 'R1') lines.push('Clear the wisps. Strike and sidestep on the tells.');
    if (s.phase === 'R2') lines.push('Clear both waves and complete one practice wish.');
    for (const attack of Array.isArray(view.attacks) ? view.attacks : []) {
      if (Array.isArray(attack?.nodeIds)) lines.push('The Smoke lunges at ' + attack.nodeIds.join(' and ') + ' in ' + time(attack.hitInMs));
    }
    if (s.phase !== 'R1') {
      lines.push('Lamp at ' + node(wish.lampNodeId, 'hall') + ': ' + (wish.lampOpen === true ? 'held open' : 'closed'));
      lines.push(progress('Wish at ' + node(wish.deskNodeId, 'spine'), wish.progressMs, wish.durationMs));
      (Array.isArray(wish.slots) ? wish.slots : []).forEach((words, i) => lines.push('Words ' + (i + 1) + ': ' + words.join(' | ')));
    }
    if (finale) {
      const endings = (Array.isArray(wish.endings) ? wish.endings : []).map((e) => e?.text);
      if (endings.length > 0) lines.push('Endings: ' + endings.join(' | '));
      for (const page of Array.isArray(wish.pages) ? wish.pages : []) {
        lines.push('Page ' + count(page?.page) + ' at ' + node(page?.nodeId, 'unknown') + ': ' +
          (page?.read === true ? 'read' : count(page?.surfacesInMs) > 0 ? 'surfaces in ' + time(page.surfacesInMs) : 'waiting'));
      }
      lines.push('Twisted wishes: ' + count(wish.twisted) + ' / 3');
      for (const twist of Array.isArray(wish.twists) ? wish.twists : []) lines.push('"' + twist?.word + '": ' + twist?.line);
      lines.push('Intensity: ' + count(wish.tier) + ' / 2');
    }
  } else if (type === 'deep-one') {
    const rite = view.ritual ?? {};
    const boss = view.deepOne ?? {};
    const circle = rite.circle ?? {};
    const tide = view.tide ?? {};
    const names = (ids) => (Array.isArray(ids) ? ids : []).filter((id) => publicPlayer(id)).join(', ');
    const cards = Array.isArray(rite.cards) ? rite.cards : [];
    const card = (id) => {
      const found = cards.find((c) => c?.id === id);
      return found ? id + ' (' + (found.glyphs ?? []).join(', ') + ')' : '';
    };
    if (s.phase === 'R1') lines.push('Clear the husks. Strike and sidestep on the tells.');
    if (s.phase === 'R2') lines.push('Clear both waves and make one practice reading' + (rite.practiceDone === true ? ' (done).' : '.'));
    if (s.phase !== 'R1') {
      lines.push(rite.surfaced === true ? 'The elder is up at ' + node(rite.poolNodeId, 'unknown')
        : count(rite.surfaceInMs) > 0 ? 'The elder surfaces in ' + time(rite.surfaceInMs) : 'The elder is under.');
      if (count(circle.required) > 0) {
        lines.push('Circle holders at ' + node(circle.nodeId, 'hall') + ': ' +
          (Array.isArray(circle.holderIds) ? circle.holderIds.length : 0) + ' / ' + count(circle.required) + ' needed');
      }
    }
    if (finale) {
      lines.push('Glyphs read: ' + count(rite.readings) + ' / ' + count(rite.readingsNeeded ?? 3) +
        (publicPlayer(rite.readerId) ? ' (Reader: ' + rite.readerId + ')' : ''));
      if (cards.length > 0) {
        lines.push('Names left: ' + cards.filter((c) => c?.struck !== true).map((c) => card(c?.id)).join(' | '));
      }
      if (rite.step === 'mirror') {
        lines.push(progress('Name spoken at ' + node(rite.mirrorNodeId, 'spine') + ' by ' + publicPlayer(rite.speakerId), rite.creditMs, rite.durationMs));
        if (card(rite.spokenCardId)) lines.push('Saying: ' + card(rite.spokenCardId));
        if (count(rite.creditMs) >= count(rite.durationMs)) lines.push(publicPlayer(rite.speakerId) + ': finish now!');
        if (rite.graceRemainingMs !== null && rite.graceRemainingMs !== undefined) lines.push('The rite wavers: ' + time(rite.graceRemainingMs));
      }
      if (names(rite.readByIds)) lines.push('Has read this name: ' + names(rite.readByIds));
      if (publicPlayer(rite.spentSpeakerId)) lines.push('Said a wrong name: ' + rite.spentSpeakerId);
      if (publicPlayer(rite.brokeSpeakerId)) lines.push('Last broke the rite: ' + rite.brokeSpeakerId);
      lines.push('Wrong names: ' + count(rite.wrongNames) + ' / 2');
      if (tide.floodedNodeId) lines.push('Flooded: ' + tide.floodedNodeId + ' (' + time(tide.floodRemainingMs) + ')');
      else if (tide.warningNodeId) lines.push('Tide at ' + tide.warningNodeId + ' in ' + time(tide.warningRemainingMs));
      else if (tide.nextNodeId) lines.push('Next tide warning: ' + tide.nextNodeId + ' in ' + time(tide.nextWarningInMs));
      lines.push('Intensity: ' + count(rite.tier) + ' / 2');
      lines.push('Recoveries: ' + count(boss.recoveries) + ' / 3');
      if (boss.suppressed === true) lines.push('The elder is stunned: ' + time(boss.suppressedRemainingMs));
    }
  } else if (type === 'mimic') {
    const android = view.android ?? {};
    const calls = view.calls ?? {};
    const breaker = view.breaker ?? {};
    const down = view.down;
    const shutdown = view.shutdown;
    const vent = node(calls.ventNodeId, 'spine');
    if (s.phase === 'R1') lines.push('Clear the sparks. Strike and sidestep on the tells.');
    if (s.phase === 'R2') lines.push('Clear both waves and make one practice call.');
    if (Array.isArray(calls.practice?.path)) lines.push('Practice path: ' + calls.practice.path.join(' > '));
    if (s.phase !== 'R1') {
      lines.push('Breaker at ' + vent + ': ' + (breaker.jammed === true ? 'jammed by a spark' :
        publicPlayer(breaker.heldBy) ? 'held by ' + breaker.heldBy : 'free'));
    }
    if (finale) {
      lines.push('Android ' + String(android.state ?? '').toLowerCase().replace('_', ' ') +
        (android.nodeId ? ' at ' + android.nodeId : ''));
      if (Array.isArray(android.path)) lines.push('Walking: ' + android.path.join(' > '));
      if (count(calls.soundsInMs) > 0) lines.push('The call sounds in ' + time(calls.soundsInMs));
      lines.push('Next call: ' + count(calls.next) + (count(calls.try) > 0 ? ' (try ' + count(calls.try) + ' / 3)' : ''));
      if (Array.isArray(calls.usedRooms) && calls.usedRooms.length > 0) lines.push('Rooms used: ' + calls.usedRooms.join(', '));
      lines.push('Failed third calls: ' + count(calls.failed) + ' / 3');
      lines.push('Recoveries: ' + count(android.recoveries) + ' / 3');
      if (count(android.suppressedRemainingMs) > 0) lines.push('The android is stunned: ' + time(android.suppressedRemainingMs));
      if (down && down.coreOut !== true) {
        lines.push('Down at ' + vent + '. Window: ' + time(down.windowRemainingMs));
        lines.push(down.captured === true ? 'Captured by ' + publicPlayer(down.captorId) + '. Pull the core.' : 'Capture it: hold still for 1.5s.');
      }
      if (shutdown) {
        lines.push('Shutdown hold at ' + vent + ': ' + count(shutdown.holders) + ' holding, ' + count(shutdown.required) + ' holders needed');
        lines.push(progress('Shutdown', shutdown.creditMs, shutdown.durationMs));
      }
    }
    if (Array.isArray(view.echo) && view.echo.length > 0) lines.push('Echo: ' + view.echo.join(' > '));
  } else if (type === 'spitter') {
    const spitter = view.spitter ?? {};
    if (s.phase === 'R1') lines.push('Clear the zombies. Strike and sidestep on the tells.');
    if (s.phase === 'R2') lines.push('Clear both waves and land one practice step' + (view.practiced === true ? ' (done).' : '.'));
    if (spitter.present === true) {
      lines.push('Spitter at ' + node(spitter.nodeId, 'mouth') +
        (spitter.nextHopNodeId ? ', moving to ' + spitter.nextHopNodeId + ' in ' + time(spitter.nextHopInMs) : ''));
      if (count(spitter.hardenedInMs) > 0) lines.push('Its hide is hard for ' + time(spitter.hardenedInMs));
      if (publicPlayer(view.mark?.playerId)) lines.push('Marked: ' + view.mark.playerId + ', spits in ' + time(view.mark.tellInMs));
      if (view.spit) lines.push('Spit coming' + (view.spit.roomId ? ' at ' + view.spit.roomId : '') + ' in ' + time(view.spit.impactInMs));
      if (view.cutWarning === true) lines.push('WARNING: the coming puddle cuts the house. Move!');
      if (view.bell) lines.push('Bell armed at ' + node(view.bell.nodeId, 'unknown') + ': rings in ' + time(view.bell.ringsInMs));
      else if (view.noise) lines.push('Bell heard from ' + node(view.noise.nodeId, 'unknown'));
      for (const puddle of Array.isArray(view.puddles) ? view.puddles : []) {
        lines.push('Puddle at ' + node(puddle?.nodeId, 'unknown') + ': ' + String(puddle?.state ?? '') + ', ' + time(puddle?.goneInMs));
      }
      lines.push('Fouled rooms: ' + count(view.fouledCount) + ' / ' + count(view.fouledLimit));
    }
    if (finale) lines.push('Steps in its own mess: ' + count(view.score) + ' / ' + count(view.scoreNeeded ?? 3));
  } else if (type === 'crimson-jack') {
    const jack = view.jack ?? {};
    const rite = view.rite ?? {};
    const door = view.door ?? {};
    if (s.phase === 'R1') lines.push('Clear the husks. Strike and sidestep on the tells.');
    if (s.phase === 'R2') lines.push('Clear both waves of husks.');
    if (publicPlayer(view.heirId)) lines.push('Heir: ' + view.heirId);
    if (Number.isFinite(view.heirPassInMs)) lines.push('Role passes in ' + time(view.heirPassInMs));
    if (finale) {
      if (jack.risen !== true) lines.push('Jack rises in ' + time(jack.riseInMs));
      else {
        lines.push(jack.down === true
          ? 'Jack is down at ' + node(jack.nodeId, 'mouth') + ': ' + time(jack.downRemainingMs)
          : 'Jack is up at ' + node(jack.nodeId, 'mouth') + (jack.braced === true ? ' (HE IS BRACED)' : ''));
      }
      lines.push('Jack health: ' + count(jack.hp) + ' / ' + count(jack.maxHp) + ' (he cannot be killed)');
      const holders = (Array.isArray(door.holderIds) ? door.holderIds : []).filter((id) => publicPlayer(id));
      lines.push('Door at ' + node(door.nodeId, 'hall-fork') + ': ' + (door.barred === true ? 'barred for ' + time(door.barRemainingMs)
        : holders.length ? 'held by ' + holders.join(', ') : 'open'));
      if (publicPlayer(rite.playerId)) lines.push(progress('Rite held by ' + rite.playerId, rite.creditMs, rite.durationMs));
      const carried = (Array.isArray(view.gifts) ? view.gifts : []).filter((g) => publicPlayer(g?.carriedBy));
      for (const gift of carried) lines.push(gift.carriedBy + ' carries the ' + gift.name);
      lines.push('Wrong rests: ' + count(rite.wrongRests) + ' / 3');
    }
  } else if (type === 'scarecrow') {
    const straw = view.scarecrow ?? {};
    if (s.phase === 'R1') lines.push('Clear the crows. Strike and sidestep on the tells.');
    if (s.phase === 'R2') lines.push('Clear both waves of crows and cut the practice knot.');
    for (const attack of Array.isArray(view.attacks) ? view.attacks : []) {
      const rooms = Array.isArray(attack?.nodeIds) ? attack.nodeIds : [];
      if (attack?.kind === 'scythe') lines.push('CREAK: it moves to ' + node(rooms[1], 'the next room') + ' in ' + time(attack.hitInMs) + ' unless watched');
      if (attack?.kind === 'lash') lines.push('LASH in ' + time(attack.hitInMs) + ' at ' + rooms.join(', ') + ': sidestep');
      if (attack?.kind === 'dive' && publicPlayer(attack.targetId)) lines.push('A crow dives at ' + attack.targetId + ' in ' + time(attack.hitInMs));
    }
    if (straw.present === true) {
      lines.push('Scarecrow at ' + node(straw.nodeId, 'mouth'));
      lines.push(publicPlayer(straw.watcherId)
        ? 'Watched by ' + straw.watcherId + ': eyes give out in ' + time(straw.eyeLeftMs)
        : 'NOBODY IS WATCHING');
      if (count(straw.rootedMs) > 0) lines.push('Rooted for ' + time(straw.rootedMs));
      if (count(straw.shriekMs) > 0) lines.push('It shrieks: eyes shut for ' + time(straw.shriekMs));
      if (straw.crowded === true) lines.push('TOO MANY EYES: spares look away, or it lashes in ' + time(straw.lashInMs));
      lines.push('Knots cut: ' + count(straw.knots) + ' / ' + count(straw.knotsNeeded));
      if (count(straw.knotLockMs) > 0) {
        lines.push((count(straw.knots) >= count(straw.knotsNeeded) ? 'Straw heart' : 'Next knot') + ' locked for ' + time(straw.knotLockMs));
      }
      for (const held of Array.isArray(view.holds) ? view.holds : []) {
        if (!publicPlayer(held?.playerId)) continue;
        lines.push(progress(held.playerId + (held.kind === 'scarecrow-pull' ? ' is pulling the heart' : ' is cutting'), held.creditMs, held.durationMs));
      }
      if (finale) {
        lines.push('Gate reached: ' + count(straw.gates) + ' / ' + count(straw.gateLimit));
        lines.push('Straw health: ' + count(straw.hp) + ' / ' + count(straw.maxHp) + ' (only the knots and heart lower it)');
      }
    }
  } else if (type === 'camazotz') {
    const rite = view.ritual ?? {};
    const boss = view.camazotz ?? {};
    if (s.phase === 'R1') lines.push('Clear the bats. Strike and sidestep on the tells.');
    if (s.phase !== 'R1') {
      if (s.phase === 'R2') lines.push('Clear both waves and practise one quiet vigil.');
      lines.push('Lights kindled: ' + count(rite.banked) + ' / ' + count(rite.needed));
      if (rite.ventOpen !== true && count(rite.ventOpensInMs) > 0) lines.push('The vent opens in ' + time(rite.ventOpensInMs));
      else if (publicPlayer(rite.holderId)) {
        lines.push(progress('Light (' + rite.holderId + ')', rite.creditMs, rite.durationMs));
        const silence = rite.silence ?? {};
        if (silence.ok === false) lines.push('Silence not proven: ' + count(silence.missing) + ' of ' + count(silence.required) + ' phones');
        if (rite.wardenPresent === false) lines.push('No warden near the vent: the light is paused.');
      } else lines.push('Hold the light at ' + node(rite.ventNodeId, 'mouth') + '.');
    }
    if (finale) {
      lines.push('Recoveries: ' + count(boss.recoveries) + ' / 3');
      if (boss.suppressed === true) lines.push('Camazotz is stunned: ' + time(boss.suppressedRemainingMs));
    }
  } else if (type === 'kraken') {
    const boss = view.boss ?? {};
    const win = view.window ?? {};
    if (s.phase === 'R1') lines.push('Clear the tentacle tips. Strike and sidestep on the tells.');
    if (s.phase === 'R2') lines.push('Clear both waves and reopen any crushed door.');
    if (view.crush?.state === 'tell') lines.push('Crush at ' + node(view.crush.nodeId, 'hall-fork') + ' in ' + time(view.crush.landsInMs));
    if (view.deniedNode) lines.push('Crushed shut: ' + view.deniedNode + '. Clear it from next door.');
    if (finale) {
      lines.push('Burns: ' + count(boss.burns) + ' / ' + count(boss.burnsRequired ?? 5));
      lines.push('Recoveries: ' + count(boss.recoveries) + ' / ' + count(boss.maxRecoveries ?? 3));
      if (boss.withdrawn === true) lines.push('The head has sunk: ' + time(boss.suppressionRemainingMs));
      else if (count(boss.burnRemainingMs) > 0) lines.push('The head is burned back: ' + time(boss.burnRemainingMs));
      else {
        lines.push(progress('Lights at ' + node(win.nodeId, 'mouth') + ' (' +
          (Array.isArray(win.lights) ? win.lights.filter((l) => l?.counted === true).length : 0) + ' / ' + count(win.lightsRequired ?? 2) + ')', win.overlapMs, win.needMs));
        lines.push('Water landed: ' + count(view.water?.hits) + ' / ' + count(view.water?.needed ?? 3));
      }
      const resting = (Array.isArray(view.water?.resting) ? view.water.resting : []).filter((id) => publicPlayer(id));
      if (resting.length > 0) lines.push('Resting this burn (someone else throws): ' + resting.join(', '));
    }
    if (typeof view.hint?.text === 'string') lines.push('Hint: ' + view.hint.text);
  } else if (type === 'mech') {
    const mech = view.mech ?? {};
    const core = view.core ?? {};
    if (s.phase === 'R1') lines.push('Clear the drones. Strike and sidestep on the tells.');
    if (s.phase === 'R2') lines.push('Clear both waves. The mech cannot be hurt yet; stay out of its slam.');
    if (view.traitor?.exposed === true) {
      lines.push(view.traitor.fled === true ? 'The traitor fled.' : 'Traitor exposed: ' + (publicPlayer(view.traitor.exposedId) || 'a player'));
    }
    if (mech.present === true) {
      lines.push('Mech at ' + node(mech.nodeId, 'the marked position') + ': ' + count(mech.hp) + ' / ' + count(mech.maxHp));
      if (mech.tell?.code === 'MECH_SLAM') lines.push('Mech slam in ' + time(mech.tell.hitInMs));
    }
    for (const watch of Array.isArray(view.watches) ? view.watches : []) {
      if (publicPlayer(watch?.watcherId) && publicPlayer(watch?.targetId)) lines.push(watch.watcherId + ' is watching ' + watch.targetId);
    }
    if (finale) {
      lines.push('Core words: ' + count(mech.wordsRemoved) + ' / ' + count(mech.wordsTotal ?? 3));
      lines.push('Recoveries: ' + count(mech.recoveries) + ' / ' + count(mech.maxRecoveries ?? 3));
      if (core.removed === true) {
        const holders = (Array.isArray(view.defuse?.holders) ? view.defuse.holders : []).filter((h) => publicPlayer(h?.id));
        lines.push('Hold the anchor together at ' + node(view.defuse?.nodeId, 'spine') + ': ' + holders.length + ' holding');
      } else if (mech.fallen === true) {
        lines.push('Mech down. Window: ' + time(mech.suppressionRemainingMs));
        if (publicPlayer(mech.strikerId)) lines.push('Striker: ' + mech.strikerId);
        lines.push(core.active === true
          ? progress('Core pull at ' + node(core.nodeId, 'mouth'), core.progressMs, core.durationMs)
          : 'Watch first, then pull the core at ' + node(core.nodeId, 'mouth') + '.');
      } else {
        lines.push(mech.armored === true ? 'Plating closed. It vents in ' + time(mech.ventInMs) : 'Plating open: two players strike now (' + time(mech.ventRemainingMs) + ')');
      }
    }
  }
  return lines;
}

function isDraculaStatus(s) {
  if (!s || typeof s !== 'object' || isWave13Status(s)) return false;
  return resolveHauntType(s) === 'dracula' || Boolean(s.mirror || (s.wards && !s.wards.door && !s.wards.mirror));
}

function isQueenStatus(s) {
  if (!s || typeof s !== 'object' || isWave13Status(s)) return false;
  return resolveHauntType(s) === 'queen' || Boolean(s.seals);
}

function toStringArray(arr) {
  return Array.isArray(arr)
    ? arr.filter((x) => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim())
    : [];
}

function isGolemStatus(s) {
  if (!s || typeof s !== 'object' || isWave13Status(s)) return false;
  return resolveHauntType(s) === 'golem' || Boolean(s.golem);
}

function isDrownedStatus(s) {
  if (!s || typeof s !== 'object' || isWave13Status(s)) return false;
  return resolveHauntType(s) === 'drowned' || Boolean(
    s.flood && s.flood.scenarioId !== WAVE13_SCENARIOS.get('flood') && !Object.hasOwn(s.flood, 'highRoom')
  );
}

function isClownStatus(s) {
  if (!s || typeof s !== 'object' || isWave13Status(s)) return false;
  return resolveHauntType(s) === 'clown' || Boolean(s.clown);
}

function isWerewolfStatus(s) {
  if (!s || typeof s !== 'object' || isWave13Status(s)) return false;
  return resolveHauntType(s) === 'werewolf' || Boolean(s.werewolf);
}

function isCerberusStatus(s) {
  if (!s || typeof s !== 'object' || isWave13Status(s)) return false;
  return resolveHauntType(s) === 'cerberus' || Boolean(s.cerberus);
}

function isFairyStatus(s) {
  if (!s || typeof s !== 'object' || isWave13Status(s)) return false;
  return resolveHauntType(s) === 'fairy' || Boolean(s.fairy);
}

function isDemonStatus(s) {
  if (!s || typeof s !== 'object' || isWave13Status(s)) return false;
  return resolveHauntType(s) === 'demon' || Boolean(s.demon);
}

function isTrollStatus(s) {
  if (!s || typeof s !== 'object' || isWave13Status(s)) return false;
  return resolveHauntType(s) === 'troll' || Boolean(s.troll);
}

function isTalosStatus(s) {
  if (!s || typeof s !== 'object' || isWave13Status(s)) return false;
  if (
    isGolemStatus(s) ||
    isDrownedStatus(s) ||
    isClownStatus(s) ||
    isWerewolfStatus(s) ||
    isCerberusStatus(s) ||
    isFairyStatus(s) ||
    isDemonStatus(s) ||
    isTrollStatus(s)
  ) {
    return false;
  }
  return resolveHauntType(s) === 'talos' || Boolean(s.boss && s.boss.species !== 'stone-guardian');
}

function describeGolem(golem) {
  if (!golem || typeof golem !== 'object') return null;
  const maxHp = Math.max(0, finiteOr(golem.maxHp, 200));
  const hp = Math.max(0, finiteOr(golem.hp, maxHp));
  const suppressed = Boolean(golem.suppressed);
  const suppressedRemainingMs = Math.max(0, finiteOr(golem.suppressedRemainingMs, 0));
  const suppressionWindowDamage = Math.max(0, finiteOr(golem.suppressionWindowDamage, 0));
  const suppressionThreshold = Math.max(0, finiteOr(golem.suppressionThreshold, 0));
  const recoveries = Math.max(0, Math.floor(finiteOr(golem.recoveries, 0)));
  const maxRecoveries = Math.max(0, Math.floor(finiteOr(golem.maxRecoveries, 3)));
  const wipeAvailable = Boolean(golem.wipeAvailable);
  const wipeNodeId =
    typeof golem.wipeNodeId === 'string' && golem.wipeNodeId.trim().length > 0 ? golem.wipeNodeId.trim() : 'mouth';
  const rawLight =
    typeof golem.lightState === 'string' && golem.lightState.trim().length > 0
      ? golem.lightState.trim().toUpperCase()
      : '';
  const lightState = rawLight === 'GREEN' || rawLight === 'YELLOW' || rawLight === 'RED' ? rawLight : '';
  const lightRemainingMs =
    typeof golem.lightRemainingMs === 'number' && Number.isFinite(golem.lightRemainingMs)
      ? Math.max(0, golem.lightRemainingMs)
      : null;
  const outcome = typeof golem.outcome === 'string' && golem.outcome.trim().length > 0 ? golem.outcome.trim() : '';
  const wiped = outcome === 'GOLEM_WIPED' || outcome === 'wiped';
  const wipeState = wiped ? 'wiped' : wipeAvailable ? 'ready' : 'locked';
  return {
    hp,
    maxHp,
    suppressed,
    suppressedRemainingMs,
    suppressionWindowDamage,
    suppressionThreshold,
    recoveries,
    maxRecoveries,
    wipeAvailable,
    wipeNodeId,
    lightState,
    lightRemainingMs,
    outcome,
    wiped,
    wipeState,
  };
}

function describeFlood(flood) {
  if (!flood || typeof flood !== 'object') return null;
  const maxWaterLevel = Math.max(0, finiteOr(flood.maxWaterLevel, 5));
  const waterLevel = Math.max(0, finiteOr(flood.waterLevel, 0));
  const floodedNodes = toStringArray(flood.floodedNodes);
  const timerRemainingMs =
    typeof flood.timerRemainingMs === 'number' && Number.isFinite(flood.timerRemainingMs)
      ? Math.max(0, flood.timerRemainingMs)
      : null;
  const salted = Boolean(flood.salted);
  const saltedBy = typeof flood.saltedBy === 'string' && flood.saltedBy.trim().length > 0 ? flood.saltedBy.trim() : null;
  const poured = Boolean(flood.poured);
  const pouredBy = typeof flood.pouredBy === 'string' && flood.pouredBy.trim().length > 0 ? flood.pouredBy.trim() : null;
  const relicCarriedBy =
    typeof flood.relicCarriedBy === 'string' && flood.relicCarriedBy.trim().length > 0
      ? flood.relicCarriedBy.trim()
      : null;
  const relicNodeId =
    typeof flood.relicNodeId === 'string' && flood.relicNodeId.trim().length > 0 ? flood.relicNodeId.trim() : null;
  const placed = Boolean(flood.placed);
  const saltNodeId =
    typeof flood.saltNodeId === 'string' && flood.saltNodeId.trim().length > 0
      ? flood.saltNodeId.trim()
      : 'tribute-door';
  const pourNodeId =
    typeof flood.pourNodeId === 'string' && flood.pourNodeId.trim().length > 0 ? flood.pourNodeId.trim() : 'mouth';
  const placeNodeId =
    typeof flood.placeNodeId === 'string' && flood.placeNodeId.trim().length > 0
      ? flood.placeNodeId.trim()
      : 'corner-b';
  const outcome = typeof flood.outcome === 'string' && flood.outcome.trim().length > 0 ? flood.outcome.trim() : '';
  return {
    waterLevel,
    maxWaterLevel,
    floodedNodes,
    timerRemainingMs,
    salted,
    saltedBy,
    poured,
    pouredBy,
    relicCarriedBy,
    relicNodeId,
    placed,
    saltNodeId,
    pourNodeId,
    placeNodeId,
    outcome,
  };
}

function describeClown(clown) {
  if (!clown || typeof clown !== 'object') return null;
  const maxHp = Math.max(0, finiteOr(clown.maxHp, 200));
  const hp = Math.max(0, finiteOr(clown.hp, maxHp));
  const suppressed = Boolean(clown.suppressed);
  const suppressedRemainingMs = Math.max(0, finiteOr(clown.suppressedRemainingMs, 0));
  const suppressionWindowDamage = Math.max(0, finiteOr(clown.suppressionWindowDamage, 0));
  const suppressionThreshold = Math.max(0, finiteOr(clown.suppressionThreshold, 50));
  const hitsLanded = Math.max(0, Math.floor(finiteOr(clown.hitsLanded, 0)));
  const hitsRequired = Math.max(1, Math.floor(finiteOr(clown.hitsRequired, 3)));
  const strikeAvailable = Boolean(clown.strikeAvailable);
  const strikeNodeId =
    typeof clown.strikeNodeId === 'string' && clown.strikeNodeId.trim().length > 0
      ? clown.strikeNodeId.trim()
      : 'mouth';
  const rawThrow = clown.activeThrow && typeof clown.activeThrow === 'object' ? clown.activeThrow : null;
  const activeThrow = rawThrow
    ? {
        id: typeof rawThrow.id === 'string' ? rawThrow.id : '',
        targetId:
          typeof rawThrow.targetId === 'string' && rawThrow.targetId.trim().length > 0
            ? rawThrow.targetId.trim()
            : '?',
        remainingMs: Math.max(0, finiteOr(rawThrow.remainingMs, finiteOr(rawThrow.hitInMs, 0))),
      }
    : null;
  const outcome = typeof clown.outcome === 'string' && clown.outcome.trim().length > 0 ? clown.outcome.trim() : '';
  const banished = outcome === 'CLOWN_BANISHED' || outcome === 'banished';
  const strikeState = banished ? 'banished' : strikeAvailable ? 'ready' : 'locked';
  return {
    hp,
    maxHp,
    suppressed,
    suppressedRemainingMs,
    suppressionWindowDamage,
    suppressionThreshold,
    hitsLanded,
    hitsRequired,
    strikeAvailable,
    strikeNodeId,
    activeThrow,
    outcome,
    banished,
    strikeState,
  };
}

function describeWerewolf(werewolf) {
  if (!werewolf || typeof werewolf !== 'object') return null;
  const maxHp = Math.max(0, finiteOr(werewolf.maxHp, 200));
  const hp = Math.max(0, finiteOr(werewolf.hp, maxHp));
  const silverStunned = Boolean(werewolf.silverStunned);
  const silverStunRemainingMs = Math.max(0, finiteOr(werewolf.silverStunRemainingMs, 0));
  const stunWindowDamage = Math.max(0, finiteOr(werewolf.stunWindowDamage, 0));
  const stunThreshold = Math.max(0, finiteOr(werewolf.stunThreshold, 50));
  const calmed = Boolean(werewolf.calmed);
  const calmRemainingMs = Math.max(0, finiteOr(werewolf.calmRemainingMs, 0));
  const silverHitsLanded = Math.max(0, Math.floor(finiteOr(werewolf.silverHitsLanded, 0)));
  const silverHitsRequired = Math.max(1, Math.floor(finiteOr(werewolf.silverHitsRequired, 3)));
  const restraintAvailable = Boolean(werewolf.restraintAvailable);
  const restraintNodeId =
    typeof werewolf.restraintNodeId === 'string' && werewolf.restraintNodeId.trim().length > 0
      ? werewolf.restraintNodeId.trim()
      : 'mouth';
  const holdAPlayerId =
    typeof werewolf.holdAPlayerId === 'string' && werewolf.holdAPlayerId.trim().length > 0
      ? werewolf.holdAPlayerId.trim()
      : null;
  const holdBPlayerId =
    typeof werewolf.holdBPlayerId === 'string' && werewolf.holdBPlayerId.trim().length > 0
      ? werewolf.holdBPlayerId.trim()
      : null;
  const dualHoldOverlapMs = Math.max(0, finiteOr(werewolf.dualHoldOverlapMs, 0));
  const totalRestraintMs = Math.max(1000, finiteOr(werewolf.totalRestraintMs, 4000));
  const outcome =
    typeof werewolf.outcome === 'string' && werewolf.outcome.trim().length > 0 ? werewolf.outcome.trim() : '';
  const restrained = outcome === 'WEREWOLF_RESTRAINED' || outcome === 'restrained';
  const silverFelled = outcome === 'WEREWOLF_SILVER_FELLED' || outcome === 'silver_felled';
  const won = restrained || silverFelled;
  const restraintState = won
    ? 'won'
    : calmed && restraintAvailable
      ? 'ready'
      : silverStunned
        ? 'stunned'
        : restraintAvailable
          ? 'ready'
          : 'locked';
  return {
    hp,
    maxHp,
    silverStunned,
    silverStunRemainingMs,
    stunWindowDamage,
    stunThreshold,
    calmed,
    calmRemainingMs,
    silverHitsLanded,
    silverHitsRequired,
    restraintAvailable,
    restraintNodeId,
    holdAPlayerId,
    holdBPlayerId,
    dualHoldOverlapMs,
    totalRestraintMs,
    outcome,
    restrained,
    silverFelled,
    won,
    restraintState,
  };
}

function describeCerberus(cerberus) {
  if (!cerberus || typeof cerberus !== 'object') return null;
  const maxHp = Math.max(0, finiteOr(cerberus.maxHp, 200));
  const hp = Math.max(0, finiteOr(cerberus.hp, maxHp));
  const suppressed = Boolean(cerberus.suppressed);
  const suppressedRemainingMs = Math.max(0, finiteOr(cerberus.suppressedRemainingMs, 0));
  const suppressionWindowDamage = Math.max(0, finiteOr(cerberus.suppressionWindowDamage, 0));
  const suppressionThreshold = Math.max(0, finiteOr(cerberus.suppressionThreshold, 50));
  const tributesDelivered = Math.max(0, Math.floor(finiteOr(cerberus.tributesDelivered, 0)));
  const tributesRequired = Math.max(1, Math.floor(finiteOr(cerberus.tributesRequired, 3)));
  const markTags = Math.max(0, Math.floor(finiteOr(cerberus.markTags, 0)));
  const maxMarkTags = Math.max(1, Math.floor(finiteOr(cerberus.maxMarkTags, 3)));
  const trueNameSpoken = Boolean(cerberus.trueNameSpoken);
  const gateReady = Boolean(cerberus.gateReady);
  const allLivingAtGate = Boolean(cerberus.allLivingAtGate);
  const mirrorAvailable = Boolean(cerberus.mirrorAvailable);
  const tributeNodeId =
    typeof cerberus.tributeNodeId === 'string' && cerberus.tributeNodeId.trim().length > 0
      ? cerberus.tributeNodeId.trim()
      : 'tribute-door';
  const mirrorNodeId =
    typeof cerberus.mirrorNodeId === 'string' && cerberus.mirrorNodeId.trim().length > 0
      ? cerberus.mirrorNodeId.trim()
      : 'spine';
  const outcome =
    typeof cerberus.outcome === 'string' && cerberus.outcome.trim().length > 0 ? cerberus.outcome.trim() : '';
  const passed = outcome === 'CERBERUS_GATE_PASSED' || outcome === 'passed';
  const banished = outcome === 'CERBERUS_BANISHED' || outcome === 'banished';
  const failed = outcome === 'CERBERUS_TRIBUTE_TAKEN' || outcome === 'failed';
  const gateState = passed
    ? 'passed'
    : banished
      ? 'banished'
      : failed
        ? 'failed'
        : gateReady && allLivingAtGate
          ? 'ready'
          : gateReady
            ? 'gather'
            : 'locked';
  const mirrorState = banished
    ? 'banished'
    : mirrorAvailable
      ? 'ready'
      : trueNameSpoken
        ? 'named'
        : 'locked';
  return {
    hp,
    maxHp,
    suppressed,
    suppressedRemainingMs,
    suppressionWindowDamage,
    suppressionThreshold,
    tributesDelivered,
    tributesRequired,
    markTags,
    maxMarkTags,
    trueNameSpoken,
    gateReady,
    allLivingAtGate,
    mirrorAvailable,
    tributeNodeId,
    mirrorNodeId,
    outcome,
    passed,
    banished,
    failed,
    gateState,
    mirrorState,
  };
}

function nodeIdOr(value, fallback) {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : fallback;
}

// Public holds (kind/playerId/nodeId/remainingMs only; never a channel id) as published by /api/unified/status for demon + troll.
function normalizeHolds(holds) {
  if (!Array.isArray(holds)) return [];
  return holds
    .filter((h) => h && typeof h === 'object' && typeof h.kind === 'string')
    .map((h) => ({
      kind: h.kind,
      playerId: nodeIdOr(h.playerId, null),
      nodeId: nodeIdOr(h.nodeId, null),
      remainingMs: Math.max(0, finiteOr(h.remainingMs, 0)),
    }));
}

// Demon Lord (H5-01). PRIVACY: this describes ONLY the public status. The Demon's private per-player offer (who got it,
// what it says, who accepted) is never in /api/unified/status, so it can never reach this public console; do not add it here.
function describeDemon(demon, holds) {
  if (!demon || typeof demon !== 'object') return null;
  const hs = normalizeHolds(holds);
  const maxHp = Math.max(0, finiteOr(demon.maxHp, 200));
  const hp = Math.max(0, finiteOr(demon.hp, maxHp));
  const suppressed = Boolean(demon.suppressed);
  const suppressedRemainingMs = Math.max(0, finiteOr(demon.suppressedRemainingMs, 0));
  const noisePings = Math.max(0, Math.floor(finiteOr(demon.noisePings, 0)));
  const noisePingsToDash = Math.max(1, Math.floor(finiteOr(demon.noisePingsToDash, 3)));
  const dashArmed = Boolean(demon.dashArmed);
  const trueNameSpoken = Boolean(demon.trueNameSpoken);
  const soloHard = Boolean(demon.soloHard);
  const loopholeNodeId = nodeIdOr(demon.loopholeNodeId, 'spine');
  const circleNodeId = nodeIdOr(demon.circleNodeId, 'hall');
  const banishNodeId = nodeIdOr(demon.banishNodeId, 'spine');
  const ritual = demon.ritual && typeof demon.ritual === 'object' ? demon.ritual : null;
  const banishDurationMs = Math.max(1, finiteOr(ritual && ritual.durationMs, 2000));
  const banishProgressMs = Math.min(banishDurationMs, Math.max(0, finiteOr(ritual && ritual.progressMs, 0)));
  const callerId = nodeIdOr(ritual && ritual.callerId, null);
  const circleFormed = Boolean(ritual && ritual.circleFormed);
  const ritualPaused = Boolean(ritual && ritual.paused);
  const ritualBreaks = Math.max(0, Math.floor(finiteOr(ritual && ritual.breaks, 0)));
  const reaper = demon.reaper && typeof demon.reaper === 'object' ? demon.reaper : {};
  const reaperMarkedId = nodeIdOr(reaper.markedId, null);
  const reaperTags = Math.max(0, Math.floor(finiteOr(reaper.tags, 0)));
  const reaperMaxTags = Math.max(1, Math.floor(finiteOr(reaper.maxTags, 3)));
  const outcome = typeof demon.outcome === 'string' && demon.outcome.trim().length > 0 ? demon.outcome.trim() : '';
  const banished = outcome === 'DEMON_BANISHED';
  const reaperTaken = outcome === 'DEMON_REAPER_TAKEN';
  const failed = Boolean(outcome) && !banished;
  const loopholeHold = hs.find((h) => h.kind === 'demon-loophole') || null;
  // HELD means a banish hold is live right now. After ALL-STOP the engine keeps callerId + progress but cancels the hold.
  const banishHold = hs.find((h) => h.kind === 'demon-banish') || null;
  const circleHolderIds = hs.filter((h) => h.kind === 'demon-circle' && h.playerId).map((h) => h.playerId);
  const circleState = banished
    ? 'banished'
    : failed
      ? 'failed'
      : circleFormed && !ritualPaused
        ? 'formed'
        : circleHolderIds.length > 0
          ? 'forming'
          : trueNameSpoken
            ? 'ready'
            : 'locked';
  const banishState = banished
    ? 'banished'
    : failed
      ? 'failed'
      : banishHold
        ? 'held'
        : callerId && banishProgressMs > 0
          ? 'paused'
          : trueNameSpoken
          ? 'ready'
          : 'locked';
  const loopholeState = banished ? 'banished' : failed ? 'failed' : loopholeHold ? 'held' : 'idle';
  return {
    hp,
    maxHp,
    suppressed,
    suppressedRemainingMs,
    noisePings,
    noisePingsToDash,
    dashArmed,
    trueNameSpoken,
    soloHard,
    loopholeNodeId,
    circleNodeId,
    banishNodeId,
    callerId,
    banishDurationMs,
    banishProgressMs,
    circleFormed,
    ritualPaused,
    ritualBreaks,
    reaperMarkedId,
    reaperTags,
    reaperMaxTags,
    outcome,
    banished,
    reaperTaken,
    failed,
    loopholeHolderId: loopholeHold ? loopholeHold.playerId : null,
    loopholeRemainingMs: loopholeHold ? loopholeHold.remainingMs : 0,
    circleHolderIds,
    circleState,
    banishState,
    loopholeState,
  };
}

// Jotunn Troll (H9-03). PRIVACY: only SOLVED riddle parts are surfaced (status already redacts the rest); the answer key and
// unanswered options never reach the console, so this deliberately ignores `prompt`/`options` on any non-SOLVED part.
function describeTroll(troll, phase) {
  if (!troll || typeof troll !== 'object') return null;
  const maxHp = Math.max(0, finiteOr(troll.maxHp, 200));
  const hp = Math.max(0, finiteOr(troll.hp, maxHp));
  const suppressed = Boolean(troll.suppressed);
  const suppressedRemainingMs = Math.max(0, finiteOr(troll.suppressedRemainingMs, 0));
  const soloMode = Boolean(troll.soloMode);
  const riddle = troll.riddle && typeof troll.riddle === 'object' ? troll.riddle : {};
  const totalParts = Math.max(1, Math.floor(finiteOr(riddle.totalParts, 3)));
  const solvedParts = (Array.isArray(riddle.parts) ? riddle.parts : [])
    .filter((p) => p && typeof p === 'object' && p.status === 'SOLVED')
    .sort((a, b) => finiteOr(a.part, 0) - finiteOr(b.part, 0))
    .map((p) => ({
      part: Math.max(1, Math.floor(finiteOr(p.part, 1))),
      solvedBy: nodeIdOr(p.solvedBy, null),
      prompt: typeof p.prompt === 'string' ? p.prompt.slice(0, 80) : '',
    }));
  const riddleComplete = Boolean(riddle.complete);
  const circuit = troll.circuit && typeof troll.circuit === 'object' ? troll.circuit : {};
  const circuitsRequired = Math.max(1, Math.floor(finiteOr(circuit.circuitsRequired, 5)));
  const circuitsPowered = Math.min(circuitsRequired, Math.max(0, Math.floor(finiteOr(circuit.circuitsPowered, 4))));
  const circuitHolderId = nodeIdOr(circuit.holderId, null);
  const toll = troll.toll && typeof troll.toll === 'object' ? troll.toll : {};
  const wardRequired = toll.wardRequired !== false;
  const wardHolderId = nodeIdOr(toll.wardHolderId, null);
  const crossingHolderId = nodeIdOr(toll.crossingHolderId, null);
  const crossingMs = Math.max(0, finiteOr(toll.crossingMs, 0));
  const bridgeDurationMs = Math.max(1, finiteOr(toll.bridgeDurationMs, 2000));
  const tollPaid = Boolean(toll.paid);
  const tollPaused = Boolean(toll.paused);
  const stoneIds = toStringArray(troll.stoneIds);
  const outcome = typeof troll.outcome === 'string' && troll.outcome.trim().length > 0 ? troll.outcome.trim() : '';
  const paidOut = tollPaid || outcome === 'TROLL_TOLL_PAID';
  const failed = Boolean(outcome) && !paidOut;
  const circuitNodeId = nodeIdOr(troll.circuitNodeId, 'corner-a');
  const riddleNodeId = nodeIdOr(troll.riddleNodeId, 'hall');
  const wardNodeId = nodeIdOr(troll.wardNodeId, 'spine');
  const bridgeNodeId = nodeIdOr(troll.bridgeNodeId, 'tribute-door');
  const circuitState = paidOut
    ? 'paid'
    : circuitsPowered >= circuitsRequired
      ? 'powered'
      : circuitHolderId
        ? 'held'
        : phase === 'R3'
          ? 'ready' // the 5th circuit runs in parallel with the riddle for all of R3; only the crossing needs both
          : 'locked';
  const wardState = paidOut
    ? 'paid'
    : failed
      ? 'failed'
      : wardHolderId
        ? 'held'
        : crossingHolderId && wardRequired
          ? 'needed'
          : 'idle';
  const crossingState = paidOut
    ? 'paid'
    : failed
      ? 'failed'
      : tollPaused
        ? 'paused'
        : crossingHolderId
          ? 'held'
          : riddleComplete && circuitsPowered >= circuitsRequired
            ? 'ready'
            : 'locked';
  return {
    hp,
    maxHp,
    suppressed,
    suppressedRemainingMs,
    soloMode,
    totalParts,
    solvedParts,
    riddleComplete,
    circuitsRequired,
    circuitsPowered,
    circuitHolderId,
    wardRequired,
    wardHolderId,
    crossingHolderId,
    crossingMs,
    bridgeDurationMs,
    tollPaid: paidOut,
    tollPaused,
    stoneIds,
    outcome,
    failed,
    circuitNodeId,
    riddleNodeId,
    wardNodeId,
    bridgeNodeId,
    circuitState,
    wardState,
    crossingState,
  };
}

// Shared by the map rings and the legend so locked/idle colours match.
const demonStroke = (state) =>
  state === 'banished'
    ? '#eab308'
    : state === 'failed'
      ? '#ef4444'
      : state === 'formed' || state === 'held'
        ? '#10b981'
        : state === 'forming' || state === 'ready'
          ? '#06b6d4'
          : state === 'paused'
            ? '#f59e0b'
            : '#be123c';

// Shared by the map rings and the legend so locked/idle colours match.
const trollStroke = (state) =>
  state === 'paid' || state === 'powered'
    ? '#eab308'
    : state === 'failed'
      ? '#ef4444'
      : state === 'held'
        ? '#10b981'
        : state === 'ready' || state === 'needed'
          ? '#06b6d4'
          : state === 'paused'
            ? '#f59e0b'
            : '#15803d';

function describeFairy(fairy) {
  if (!fairy || typeof fairy !== 'object') return null;
  const maxHp = Math.max(0, finiteOr(fairy.maxHp, 200));
  const hp = Math.max(0, finiteOr(fairy.hp, maxHp));
  const changelingExposed = Boolean(fairy.changelingExposed);
  const exposedChangelingId =
    changelingExposed && typeof fairy.exposedChangelingId === 'string' && fairy.exposedChangelingId.trim().length > 0
      ? fairy.exposedChangelingId.trim()
      : null;
  const removedVoterIds = toStringArray(fairy.removedVoterIds);
  const eligibleVoterCount = Math.max(0, Math.floor(finiteOr(fairy.eligibleVoterCount, 0)));
  const trueNameSpoken = Boolean(fairy.trueNameSpoken);
  const wardAvailable = Boolean(fairy.wardAvailable);
  const banishAvailable = Boolean(fairy.banishAvailable);
  const wardHolderId =
    typeof fairy.wardHolderId === 'string' && fairy.wardHolderId.trim().length > 0 ? fairy.wardHolderId.trim() : null;
  const banishHolderId =
    typeof fairy.banishHolderId === 'string' && fairy.banishHolderId.trim().length > 0
      ? fairy.banishHolderId.trim()
      : null;
  const dualWardBanishMs = Math.max(0, finiteOr(fairy.dualWardBanishMs, 0));
  const banishDurationMs = Math.max(1000, finiteOr(fairy.banishDurationMs, 2000));
  const wardNodeId =
    typeof fairy.wardNodeId === 'string' && fairy.wardNodeId.trim().length > 0 ? fairy.wardNodeId.trim() : 'spine';
  const banishNodeId =
    typeof fairy.banishNodeId === 'string' && fairy.banishNodeId.trim().length > 0 ? fairy.banishNodeId.trim() : 'mouth';
  const soloMode = Boolean(fairy.soloMode);
  const decoyNodeId =
    typeof fairy.decoyNodeId === 'string' && fairy.decoyNodeId.trim().length > 0 ? fairy.decoyNodeId.trim() : null;
  const outcome = typeof fairy.outcome === 'string' && fairy.outcome.trim().length > 0 ? fairy.outcome.trim() : '';
  const banished = outcome === 'FAIRY_QUEEN_BANISHED' || outcome === 'banished';
  const circleBroken = outcome === 'FAIRY_CIRCLE_BROKEN' || outcome === 'circle_broken';
  const wardState = banished
    ? 'banished'
    : circleBroken
      ? 'broken'
      : wardHolderId
        ? 'held'
        : wardAvailable
          ? 'ready'
          : 'locked';
  const banishState = banished
    ? 'banished'
    : circleBroken
      ? 'broken'
      : banishHolderId
        ? 'held'
        : banishAvailable
          ? 'ready'
          : 'locked';
  return {
    hp,
    maxHp,
    changelingExposed,
    exposedChangelingId,
    removedVoterIds,
    eligibleVoterCount,
    trueNameSpoken,
    wardAvailable,
    banishAvailable,
    wardHolderId,
    banishHolderId,
    dualWardBanishMs,
    banishDurationMs,
    wardNodeId,
    banishNodeId,
    soloMode,
    decoyNodeId,
    outcome,
    banished,
    circleBroken,
    wardState,
    banishState,
  };
}

function describeGameType(s) {
  if (!s || typeof s !== 'object') return null;
  const gts = s.gameTypeState && typeof s.gameTypeState === 'object' ? s.gameTypeState : null;
  const id =
    (typeof s.gameType === 'string' && s.gameType.trim()) ||
    (gts && typeof gts.gameType === 'string' && gts.gameType.trim()) ||
    '';
  const catalogMatch = id ? DEFAULT_GAME_TYPES.find((gt) => gt.id === id) : null;
  const name =
    (typeof s.gameTypeName === 'string' && s.gameTypeName.trim()) ||
    (gts && typeof gts.gameName === 'string' && gts.gameName.trim()) ||
    (catalogMatch ? catalogMatch.name : '') ||
    id;
  if (!id && !name && !gts) return null;

  const rawWalk =
    (typeof s.gameTypeWalkLog === 'string' && s.gameTypeWalkLog.trim()) ||
    (gts && typeof gts.walkLog === 'string' && gts.walkLog.trim()) ||
    '';
  const walked = Boolean(rawWalk && !/^no walk needed$/i.test(rawWalk));

  const lightRaw =
    gts && typeof gts.lightState === 'string' && gts.lightState.trim().length > 0
      ? gts.lightState.trim().toUpperCase()
      : '';
  const lightState = lightRaw === 'GREEN' || lightRaw === 'YELLOW' || lightRaw === 'RED' ? lightRaw : '';
  const lightRemainingMs =
    gts && typeof gts.lightRemainingMs === 'number' && Number.isFinite(gts.lightRemainingMs)
      ? Math.max(0, gts.lightRemainingMs)
      : null;

  const hazardNodes = toStringArray(gts && gts.hazardNodes);
  const safeNodes = toStringArray(gts && gts.safeNodes);
  const trapNodes = toStringArray(gts && gts.trapNodes);
  const gasNodes = toStringArray(gts && gts.gasNodes);
  const lavaNodes = toStringArray(gts && gts.lavaNodes);
  const relicNodes = toStringArray(gts && gts.relicNodes);
  const hazardUnion = new Set([...hazardNodes, ...trapNodes, ...gasNodes, ...lavaNodes]);
  const hazardCount = Math.max(hazardNodes.length, hazardUnion.size);

  const concealedIds = new Set(toStringArray(gts && gts.concealedPlayerIds));
  const frozenIds = new Set(toStringArray(gts && gts.frozenPlayerIds));
  const zombieIds = new Set(toStringArray(gts && gts.zombiePlayerIds));
  const itPlayerId = gts && typeof gts.itPlayerId === 'string' && gts.itPlayerId.trim() ? gts.itPlayerId.trim() : null;
  const gooseTargetId =
    gts && typeof gts.gooseTargetId === 'string' && gts.gooseTargetId.trim() ? gts.gooseTargetId.trim() : null;
  const gooseSafeNodeId =
    gts && typeof gts.gooseSafeNodeId === 'string' && gts.gooseSafeNodeId.trim() ? gts.gooseSafeNodeId.trim() : null;
  const sardinesAnchorId =
    gts && typeof gts.sardinesAnchorId === 'string' && gts.sardinesAnchorId.trim()
      ? gts.sardinesAnchorId.trim()
      : null;
  const meetingActive = Boolean(gts && gts.meetingActive);
  const sabotageCount =
    gts && typeof gts.sabotageCount === 'number' && Number.isFinite(gts.sabotageCount) ? gts.sabotageCount : 0;

  return {
    id,
    name,
    walkLog: rawWalk,
    walked,
    active: Boolean(gts && gts.active),
    lightState,
    lightRemainingMs,
    hazardNodes,
    safeNodes,
    trapNodes,
    gasNodes,
    lavaNodes,
    relicNodes,
    hazardCount,
    concealedIds,
    frozenIds,
    zombieIds,
    itPlayerId,
    gooseTargetId,
    gooseSafeNodeId,
    sardinesAnchorId,
    meetingActive,
    sabotageCount,
  };
}

function describeBoss(boss) {
  if (!boss || typeof boss !== 'object') return null;
  const maxHp = Math.max(0, finiteOr(boss.maxHp, 200));
  const hp = Math.max(0, finiteOr(boss.hp, maxHp));
  const empShutdown = Boolean(boss.empShutdown);
  const empRemainingMs = Math.max(0, finiteOr(boss.empRemainingMs, 0));
  const suppressed = Boolean(boss.suppressed);
  const suppressedRemainingMs = Math.max(0, finiteOr(boss.suppressedRemainingMs, 0));
  const defuseAvailable = Boolean(boss.defuseAvailable);
  const defuseNodeId =
    typeof boss.defuseNodeId === 'string' && boss.defuseNodeId.trim().length > 0 ? boss.defuseNodeId.trim() : 'spine';
  const ankleNodeId =
    typeof boss.ankleNodeId === 'string' && boss.ankleNodeId.trim().length > 0
      ? boss.ankleNodeId.trim()
      : 'tribute-door';
  const outcome = typeof boss.outcome === 'string' && boss.outcome.trim().length > 0 ? boss.outcome.trim() : '';
  const defused = outcome === 'TALOS_DEFUSED';
  const defuseState = defused ? 'defused' : defuseAvailable ? 'ready' : 'locked';
  return {
    hp,
    maxHp,
    empShutdown,
    empRemainingMs,
    suppressed,
    suppressedRemainingMs,
    defuseAvailable,
    defuseNodeId,
    ankleNodeId,
    outcome,
    defused,
    defuseState,
  };
}

function normalizeSealEntry(entry, defaultNodeId) {
  if (!entry || typeof entry !== 'object') {
    return { nodeId: defaultNodeId, sealed: false, sealedBy: null, sealedAt: null };
  }
  const nodeId = typeof entry.nodeId === 'string' && entry.nodeId.trim().length > 0 ? entry.nodeId.trim() : defaultNodeId;
  const sealed = Boolean(entry.sealed);
  const sealedBy = typeof entry.sealedBy === 'string' && entry.sealedBy.trim().length > 0 ? entry.sealedBy.trim() : null;
  const sealedAt = typeof entry.sealedAt === 'number' && Number.isFinite(entry.sealedAt) ? entry.sealedAt : null;
  return { nodeId, sealed, sealedBy, sealedAt };
}

function describeSeals(seals) {
  if (!seals || typeof seals !== 'object') return null;
  const vent = normalizeSealEntry(seals.vent, 'mouth');
  const door = normalizeSealEntry(seals.door, 'tribute-door');
  const outcome = typeof seals.outcome === 'string' && seals.outcome.trim().length > 0 ? seals.outcome.trim() : '';
  return { vent, door, outcome };
}

function normalizeWards(wards) {
  if (!wards || typeof wards !== 'object') return null;
  const toStrings = (arr) => (Array.isArray(arr) ? arr.filter((x) => typeof x === 'string' && x.length > 0) : []);
  const requiredNodes = toStrings(wards.requiredNodes);
  const placedNodes = toStrings(wards.placedNodes);
  const remainingNodes = toStrings(wards.remainingNodes);
  return { requiredNodes, placedNodes, remainingNodes };
}

function describeMirror(mirror) {
  if (!mirror || typeof mirror !== 'object') return null;
  const nodeId = typeof mirror.nodeId === 'string' && mirror.nodeId.trim().length > 0 ? mirror.nodeId.trim() : '';
  const banished = Boolean(mirror.crucifixConfirmed || mirror.banishedAt != null);
  const holyWater = !banished && Boolean(mirror.holyWaterApplied);
  const state = banished ? 'banished' : holyWater ? 'holy-water' : 'unpurified';
  const baseLabel = banished ? 'BANISHED' : holyWater ? 'Holy Water Applied' : 'Unpurified';
  const outcome = typeof mirror.outcome === 'string' && mirror.outcome.trim().length > 0 ? mirror.outcome.trim() : '';
  const label = outcome ? baseLabel + ' [' + outcome + ']' : baseLabel;
  return { nodeId, state, baseLabel, label, outcome, banished, holyWater };
}

function buildProjector(points) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of points) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minZ)) {
    return {
      scale: 24,
      project: () => [MAP_WIDTH / 2, MAP_HEIGHT / 2],
    };
  }
  const rawSpanX = maxX - minX;
  const rawSpanZ = maxZ - minZ;
  const usableW = MAP_WIDTH - MAP_PAD * 2;
  const usableH = MAP_HEIGHT - MAP_PAD * 2;
  const spanX = rawSpanX > 1e-4 ? rawSpanX : Math.max(rawSpanZ, 2);
  const spanZ = rawSpanZ > 1e-4 ? rawSpanZ : Math.max(rawSpanX, 2);
  const scale = finiteOr(Math.min(usableW / spanX, usableH / spanZ), 24);
  const midX = (minX + maxX) / 2;
  const midZ = (minZ + maxZ) / 2;
  return {
    scale,
    project(x, z) {
      const px = MAP_WIDTH / 2 + (x - midX) * scale;
      const py = MAP_HEIGHT / 2 + (z - midZ) * scale;
      return [
        clampFinite(px, MAP_PAD * 0.5, MAP_WIDTH - MAP_PAD * 0.5, MAP_WIDTH / 2),
        clampFinite(py, MAP_PAD * 0.5, MAP_HEIGHT - MAP_PAD * 0.5, MAP_HEIGHT / 2),
      ];
    },
  };
}

export function mountUnifiedPanel(
  container,
  { getToken, fetchImpl, pollMs = 2000, roomId, doc, nowFn = () => Date.now() } = {},
) {
  const documentRef = doc || globalThis.document;
  const doFetch = fetchImpl || ((...a) => fetch(...a));
  const el = (tag, text, cls) => {
    const n = documentRef.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
  const badge = (text, kind) => el('span', text, 'ub ub-' + kind);
  // The player's card: one picture out of the sheet of all heads in these clothes, with the accessory laid over it; neckwear hangs from each head's own collar.
  let cardFit = null;
  const playerCard = (look, photo) => {
    if (!look || !Number.isInteger(look.head) || !/^belief-\d+$/.test(look.belief) || !/^profession-\d+$/.test(look.profession)) return null;
    if (!cardFit) {
      cardFit = {};
      if (typeof fetch === 'function') fetch('/assets/cards/cards.json').then((r) => r.json()).then((f) => { cardFit = f; }, () => { cardFit = null; });
    }
    const box = el('div');
    box.setAttribute('data-role', 'player-card');
    box.style.cssText = 'position:relative;display:inline-block;width:96px;height:96px;overflow:hidden;vertical-align:middle;margin-right:8px';
    if (typeof photo === 'string' && /^[0-9a-f]{24}$/.test(photo)) { // the phone's own picture; the flat sheets below serve older phones
      const img = el('img');
      img.setAttribute('src', '/api/unified/look-photo/' + photo);
      img.setAttribute('alt', '');
      img.style.cssText = 'width:100%;height:100%;display:block';
      box.appendChild(img);
      return box;
    }
    const n = look.head - 1, hangs = cardFit.hangs?.[Number(look.profession.slice(11)) - 1] === 1;
    for (const [name, style] of [
      [look.belief, 'width:1000%;height:700%;left:' + -100 * (n % 10) + '%;top:' + -100 * Math.floor(n / 10) + '%'],
      [look.profession, 'width:100%;height:100%;left:0;top:' + (hangs ? -100 * (cardFit.rise?.[n] ?? 0) : 0).toFixed(1) + '%'],
    ]) {
      const img = el('img');
      img.setAttribute('src', '/assets/cards/' + name + '.webp');
      img.setAttribute('alt', '');
      img.style.cssText = 'position:absolute;max-width:none;' + style;
      box.appendChild(img);
    }
    return box;
  };
  const hasSvgNs = typeof documentRef.createElementNS === 'function';
  const svgEl = (tag, attrs, text) => {
    const n = hasSvgNs ? documentRef.createElementNS(SVG_NS, tag) : documentRef.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== undefined && v !== null) n.setAttribute(k, String(v));
      }
    }
    if (text !== undefined) n.textContent = String(text);
    return n;
  };
  const inputStyle = 'padding:8px 12px;background:#222;border:1px solid #444;border-radius:4px;color:#eee;';

  let latest = null;
  let lastGoodAt = null;
  let loadedPackage = null;
  let loadedEtag = null;
  let cachedPkg = null;
  let cachedPkgKey = null;
  let inFlightPkgKey = null;
  let inFlightPkgPromise = null;
  let pkgFetchSeq = 0;
  let timer = null;
  let disposed = false;
  let refreshSeq = 0;
  let switchRefreshFloor = 0;
  let lastRenderedSeq = 0;
  let lastHauntsKey = null;
  let prevActiveHaunt = null;
  let lastGameTypesKey = null;

  const banner = el('div', '', 'status err');
  banner.dataset.unifiedBanner = '';
  banner.hidden = true;
  const summary = el('div');
  summary.dataset.unifiedSummary = '';
  const playersBox = el('div');
  playersBox.dataset.unifiedPlayers = '';
  // The evening: who is not ready, the merchant between rounds, the recap at the end.
  const nightBox = el('div');
  nightBox.setAttribute('data-role', 'unified-night');

  // Live 2D SVG floorplan & telemetry overlay
  const mapWrap = el('div', undefined, 'ub-map-wrap');
  mapWrap.dataset.unifiedMap = '';
  const mapSvg = svgEl('svg', {
    'data-role': 'unified-map-svg',
    viewBox: '0 0 ' + fmtNum(MAP_WIDTH) + ' ' + fmtNum(MAP_HEIGHT),
    width: fmtNum(MAP_WIDTH),
    height: fmtNum(MAP_HEIGHT),
    role: 'img',
    'aria-label': 'Live 2D room floorplan and telemetry overlay',
  });
  if (mapSvg.style) {
    mapSvg.style.cssText = 'display:block;width:100%;max-width:460px;height:auto;border-radius:6px;background:#0f172a;';
  }
  const mapLegend = el('div', '', 'ub-map-legend');
  mapLegend.setAttribute('data-role', 'unified-map-legend');
  mapLegend.dataset.unifiedMapLegend = '';
  mapWrap.appendChild(mapSvg);
  mapWrap.appendChild(mapLegend);
  const msg = el('div', '', 'status info');
  msg.dataset.unifiedMessage = '';
  msg.hidden = true;
  const say = (text, type, kind) => {
    msg.textContent = text;
    msg.className = 'status ' + (type || 'info');
    if (kind !== undefined) msg.dataset.kind = kind;
    msg.hidden = !text;
  };

  // ALL-STOP
  const stopBtn = el('button', 'ALL-STOP (unified)', 'danger');
  stopBtn.type = 'button';
  stopBtn.dataset.unifiedAllStop = '';

  // Host-only resume & live match controls
  const secret = el('input');
  secret.type = 'password';
  secret.autocomplete = 'new-password';
  secret.placeholder = 'Host secret (never stored)';
  secret.setAttribute('aria-label', 'Host secret');
  secret.style.cssText = inputStyle;
  secret.dataset.unifiedHostSecret = '';
  const resumeBtn = el('button', 'Host-only resume');
  resumeBtn.type = 'button';
  resumeBtn.disabled = true;
  resumeBtn.dataset.unifiedResume = '';
  const beginBtn = el('button', 'Begin Haunt');
  beginBtn.type = 'button';
  beginBtn.disabled = true;
  beginBtn.setAttribute('data-role', 'btn-begin');
  const startBtn = el('button', 'Start Round 1');
  startBtn.type = 'button';
  startBtn.disabled = true;
  startBtn.setAttribute('data-role', 'btn-start');
  // Light scares: every phone darkens or flickers together. Only while a round runs.
  const lightBtns = [['flicker', 'Flicker lights'], ['blackout', 'Blackout'], ['surge', 'Power surge']].map(([effect, label]) => {
    const b = el('button', label);
    b.type = 'button';
    b.disabled = true;
    b.setAttribute('data-role', 'btn-light-' + effect);
    b.onclick = async () => {
      try {
        await call('POST', '/api/unified/atmosphere', { effect });
        say(label + ' sent to every phone', 'ok', 'action');
      } catch (e) {
        say(label + ' failed: ' + e.message, 'err', 'action');
      }
    };
    return b;
  });
  // Camazotz only: shown after a Start press finds a seat whose microphone is not ready. Start is never locked.
  const startAnywayBtn = el('button', 'Start anyway');
  startAnywayBtn.type = 'button';
  startAnywayBtn.hidden = true;
  startAnywayBtn.setAttribute('data-role', 'btn-start-anyway');
  const micLabel = (word) => word === 'ok' ? 'mic ready' : word === 'blocked' || word === 'none' ? 'mic blocked' : 'mic not tested';
  const micUnready = () => latest && latest.phase === 'PREP' && Array.isArray(latest.players)
    ? latest.players.filter((p) => p && p.connected && typeof p.micStatus === 'string' && p.micStatus !== 'ok')
      .map((p) => String(p.name || p.id) + ' (' + micLabel(p.micStatus) + ')')
    : [];
  // Once somebody has marked ready, Start names the others first. Phones without the button never hold anyone up.
  const notReady = () => {
    const n = latest && latest.phase === 'PREP' ? latest.night : null;
    return n && Array.isArray(n.waiting) && Array.isArray(n.players) && n.players.some((p) => p.ready) ? n.waiting.map(String) : [];
  };
  const nightBtn = (label, role) => {
    const b = el('button', label);
    b.type = 'button';
    b.disabled = true;
    b.setAttribute('data-role', role);
    return b;
  };
  const nextBtn = nightBtn('Next haunt', 'btn-next-haunt');
  const skipLessonBtn = nightBtn("Skip Mom's lessons", 'btn-skip-tutorial');
  const kidBtn = nightBtn('Kid mode: off', 'btn-kid');
  const pickBtn = nightBtn('Let the items choose', 'btn-pick-math');
  const skipBreatherBtn = el('button', 'Skip Breather');
  skipBreatherBtn.type = 'button';
  skipBreatherBtn.disabled = true;
  skipBreatherBtn.setAttribute('data-role', 'btn-skip-breather');

  // Host-only live haunt & game-type switcher (LOBBY only)
  const hauntLabel = el('span', 'Haunt:', 'ub ub-meta');
  hauntLabel.setAttribute('data-role', 'haunt-label');
  const hauntSelect = el('select');
  hauntSelect.disabled = true;
  hauntSelect.setAttribute('aria-label', 'Select haunt');
  hauntSelect.setAttribute('data-role', 'haunt-select');
  hauntSelect.setAttribute('title', 'Switch Haunt (LOBBY only)');
  hauntSelect.style.cssText = inputStyle;
  hauntSelect.dataset.unifiedHauntSelect = '';
  const gameTypeLabel = el('span', 'Game Type:', 'ub ub-meta');
  gameTypeLabel.setAttribute('data-role', 'game-type-label');
  const gameTypeSelect = el('select');
  gameTypeSelect.disabled = true;
  gameTypeSelect.setAttribute('aria-label', 'Select game type');
  gameTypeSelect.setAttribute('data-role', 'game-type-select');
  gameTypeSelect.setAttribute('title', 'Select Game Type (LOBBY only)');
  gameTypeSelect.style.cssText = inputStyle;
  gameTypeSelect.dataset.unifiedGameTypeSelect = '';
  const switchHauntBtn = el('button', 'Switch Haunt (LOBBY only)');
  switchHauntBtn.type = 'button';
  switchHauntBtn.disabled = true;
  switchHauntBtn.setAttribute('data-role', 'btn-switch-haunt');
  switchHauntBtn.setAttribute('title', 'Switch Haunt (LOBBY only)');
  switchHauntBtn.dataset.unifiedSwitchHaunt = '';

  // Recent Events timeline
  const eventsBox = el('div', undefined, 'ub-events');
  eventsBox.setAttribute('data-role', 'unified-events');
  eventsBox.dataset.unifiedEvents = '';

  // RoomPackage v2
  const pkgInfo = el('pre', 'Room package: not loaded');
  pkgInfo.dataset.unifiedPackage = '';
  pkgInfo.style.cssText =
    'white-space:pre-wrap;overflow-wrap:anywhere;max-height:220px;overflow:auto;background:#161b25;padding:8px;border-radius:4px;font-size:12px;';
  const loadPkgBtn = el('button', 'Load package');
  loadPkgBtn.type = 'button';
  loadPkgBtn.dataset.unifiedLoadPackage = '';
  const copyPkgBtn = el('button', 'Copy current into editor (rev+1)');
  copyPkgBtn.type = 'button';
  copyPkgBtn.disabled = true;
  copyPkgBtn.dataset.unifiedCopyPackage = '';
  const upload = el('textarea');
  upload.rows = 6;
  upload.placeholder = 'RoomPackage v2 JSON (mapRevision must exceed current; Load package first for If-Match ETag)';
  upload.setAttribute('aria-label', 'RoomPackage v2 JSON');
  upload.style.cssText = inputStyle + 'width:100%;font-family:monospace;font-size:12px;';
  upload.dataset.unifiedUpload = '';
  const putBtn = el('button', 'Upload / update package', 'primary');
  putBtn.type = 'button';
  putBtn.disabled = true;
  putBtn.dataset.unifiedPutPackage = '';

  // Whole House & HIVE v4 Mind (DOM-safe: textContent only)
  const hiveSummary = el('div', 'HIVE Mind: waiting for status...');
  hiveSummary.dataset.hiveSummary = '';
  hiveSummary.style.cssText = 'font-size:12px;line-height:1.5;margin-bottom:6px;color:#e2e8f0;';
  const hiveMastery = el('div', undefined, 'ub-events');
  hiveMastery.dataset.hiveMastery = '';
  const hiveActivePatch = el('div', '');
  hiveActivePatch.dataset.hiveActivePatch = '';
  hiveActivePatch.style.cssText = 'font-size:12px;color:#cbd5e1;margin-bottom:6px;white-space:pre-wrap;';
  const hiveStyleSelect = el('select');
  hiveStyleSelect.setAttribute('aria-label', 'Vote wall style');
  hiveStyleSelect.style.cssText = inputStyle;
  hiveStyleSelect.dataset.hiveStyleSelect = '';
  const hiveVoteBtn = el('button', 'Vote Style');
  hiveVoteBtn.type = 'button';
  hiveVoteBtn.dataset.hiveVoteStyle = '';
  const hiveAdvanceBtn = el('button', 'Mutate House (Next Round)', 'primary');
  hiveAdvanceBtn.type = 'button';
  hiveAdvanceBtn.dataset.hiveAdvance = '';
  const hiveSvgLink = el('a', 'Open house.svg');
  hiveSvgLink.href = '#';
  hiveSvgLink.rel = 'noopener noreferrer';
  hiveSvgLink.style.cssText = 'font-size:12px;color:#38bdf8;align-self:center;cursor:pointer;';
  hiveSvgLink.onclick = async (e) => {
    e.preventDefault();
    const rid = latest && latest.roomId;
    const tok = getToken && getToken();
    if (!rid || !tok || typeof doFetch !== 'function') return;
    try {
      const res = await doFetch('/api/rooms/' + encodeURIComponent(rid) + '/house.svg', {
        headers: { Authorization: 'Bearer ' + tok },
        cache: 'no-store',
      });
      if (!res.ok) {
        say('Could not open house.svg: HTTP ' + res.status, 'err', 'action');
        return;
      }
      const svgText = await res.text();
      const blob = new Blob([svgText], { type: 'image/svg+xml' });
      const blobUrl = URL.createObjectURL(blob);
      window.open(blobUrl, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    } catch (err) {
      say('Could not open house.svg: ' + err.message, 'err', 'action');
    }
  };
  let hiveStylesLoaded = false;

  const row = (...kids) => {
    const r = el('div', undefined, 'row');
    kids.forEach((k) => r.appendChild(k));
    return r;
  };
  const style = el(
    'style',
    '.ub{display:inline-block;padding:2px 8px;margin:0 6px 4px 0;border-radius:10px;font-size:12px;background:#333}.ub-bad{background:#7f1d1d}.ub-ok{background:#064e3b}.ub-warn{background:#78350f}.ub-meta{background:#1e293b;color:#e2e8f0}.ub-map-wrap{margin:8px 0 10px 0}.ub-map-legend{margin-top:6px;font-size:11px;color:#cbd5e1;line-height:1.45}.ub-map-key{display:inline-flex;align-items:center;gap:4px;margin-right:10px}.ub-dot{display:inline-block;width:8px;height:8px;border-radius:50%}@keyframes ubPulse{0%,100%{opacity:1}50%{opacity:.3}}.ub-pulse{animation:ubPulse 1.2s ease-in-out infinite}.ub-events{max-height:160px;overflow:auto;background:#111827;border:1px solid #334155;border-radius:4px;padding:6px 8px;font-family:monospace;font-size:11px;line-height:1.45;margin-bottom:8px}.ub-event{padding:2px 0;border-bottom:1px solid #1e293b;color:#e2e8f0;overflow-wrap:anywhere}.ub-event:last-child{border-bottom:none}.ub-event-empty{color:#94a3b8}',
  );
  container.replaceChildren(
    style,
    banner,
    summary,
    playersBox,
    nightBox,
    el('h3', 'Live Floorplan & Telemetry'),
    mapWrap,
    msg,
    row(stopBtn),
    row(secret, resumeBtn, beginBtn, startBtn, startAnywayBtn, skipBreatherBtn),
    row(...lightBtns),
    row(nextBtn, skipLessonBtn, kidBtn, pickBtn),
    row(hauntLabel, hauntSelect, gameTypeLabel, gameTypeSelect, switchHauntBtn),
    el('h3', 'Whole House & HIVE v4 Mind'),
    hiveSummary,
    hiveActivePatch,
    hiveMastery,
    row(hiveStyleSelect, hiveVoteBtn, hiveAdvanceBtn, hiveSvgLink),
    el('h3', 'Recent Events'),
    eventsBox,
    el('h3', 'RoomPackage v2'),
    pkgInfo,
    row(loadPkgBtn, copyPkgBtn),
    upload,
    row(putBtn),
  );

  function getHeaderValue(res, name) {
    if (!res || !res.headers) return null;
    if (typeof res.headers.get === 'function') return res.headers.get(name);
    const lower = name.toLowerCase();
    for (const [k, v] of Object.entries(res.headers)) {
      if (k.toLowerCase() === lower) return v;
    }
    return null;
  }

  function buildHeaders(extra, hasBody) {
    const h = { ...extra };
    if (hasBody) h['Content-Type'] = 'application/json';
    const t = getToken && getToken();
    if (t) h.Authorization = 'Bearer ' + t;
    return h;
  }

  async function call(method, path, body, extra) {
    const tok = getToken && getToken();
    if (!tok) {
      const e = new Error('No controller session: create a room session first');
      e.status = 0;
      throw e;
    }
    const hasBody = body !== undefined;
    const res = await doFetch(path, {
      method,
      headers: buildHeaders(extra, hasBody),
      body: hasBody ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const e = new Error((data && (data.detail || data.error)) || res.statusText || 'Request failed');
      e.status = res.status;
      e.data = data;
      e.etag = getHeaderValue(res, 'etag');
      throw e;
    }
    return { data, etag: getHeaderValue(res, 'etag'), status: res.status };
  }

  function syncHauntOptions(s) {
    const raw = s && Array.isArray(s.availableHaunts) ? s.availableHaunts : null;
    const list = raw
      ? raw.filter((h) => typeof h === 'string' && h.trim().length > 0).map((h) => h.trim())
      : [];
    const haunts = list.length > 0 ? [...list] : [...DEFAULT_AVAILABLE_HAUNTS];
    const active = resolveHauntType(s);
    if (!haunts.includes(active)) haunts.push(active);
    const key = haunts.join('|');
    const prevVal = hauntSelect.value;
    if (key !== lastHauntsKey) {
      lastHauntsKey = key;
      hauntSelect.replaceChildren(
        ...haunts.map((h) => {
          const opt = el('option', HAUNT_LABELS[h] || h);
          opt.value = h;
          return opt;
        }),
      );
    }
    if (prevActiveHaunt !== active || !prevVal || !haunts.includes(prevVal)) {
      hauntSelect.value = active;
    }
    prevActiveHaunt = active;
  }

  function syncGameTypeOptions(s) {
    const raw = s && Array.isArray(s.availableGameTypes) ? s.availableGameTypes : null;
    const parsed = raw
      ? raw
          .filter((gt) => gt && typeof gt === 'object' && typeof gt.id === 'string' && gt.id.trim().length > 0)
          .map((gt, idx) => ({
            index: typeof gt.index === 'number' && Number.isFinite(gt.index) ? gt.index : idx,
            id: gt.id.trim(),
            name: typeof gt.name === 'string' && gt.name.trim().length > 0 ? gt.name.trim() : gt.id.trim(),
          }))
      : [];
    const gameTypes = parsed.length > 0 ? parsed : DEFAULT_GAME_TYPES;
    const key = gameTypes.map((gt) => gt.index + ':' + gt.id + ':' + gt.name).join('|');
    const validValues = new Set(['default', 'auto', ...gameTypes.map((gt) => gt.id)]);
    const prevVal = gameTypeSelect.value;
    if (key !== lastGameTypesKey) {
      lastGameTypesKey = key;
      const defaultOpt = el('option', 'Default (Haunt Canonical)');
      defaultOpt.value = 'default';
      const autoOpt = el('option', 'Auto (Haunt Math V2)');
      autoOpt.value = 'auto';
      const gtOpts = gameTypes.map((gt) => {
        const opt = el('option', 'B' + String(gt.index) + ': ' + gt.name);
        opt.value = gt.id;
        return opt;
      });
      gameTypeSelect.replaceChildren(defaultOpt, autoOpt, ...gtOpts);
    }
    if (!prevVal || !validValues.has(prevVal)) {
      gameTypeSelect.value = 'default';
    }
  }

  function syncButtonStates() {
    const hasSecret = secret.value.trim().length > 0;
    const liveReady = Boolean(latest && !latest.stopped && hasSecret);
    const inLobby = Boolean(latest && !latest.stopped && latest.phase === 'LOBBY');
    resumeBtn.disabled = !(latest && latest.stopped === true);
    beginBtn.disabled = !(liveReady && latest.phase === 'LOBBY');
    startBtn.disabled = !(liveReady && latest.phase === 'PREP');
    startAnywayBtn.disabled = startBtn.disabled;
    if (!micUnready().length && !notReady().length) startAnywayBtn.hidden = true;
    const night = latest && latest.night;
    nextBtn.disabled = !(liveReady && night && (latest.phase === 'COMPLETE' || latest.phase === 'FAILED'));
    skipLessonBtn.disabled = !(liveReady && night && night.tutorial);
    kidBtn.disabled = !(hasSecret && night);
    kidBtn.textContent = 'Kid mode: ' + (night && night.kid ? 'on' : 'off');
    pickBtn.disabled = !(liveReady && night && night.pickMode === 'host' && latest.phase === 'LOBBY');
    for (const b of lightBtns) b.disabled = !(latest && /^R[123]$/.test(latest.phase) && !latest.hostPaused);
    skipBreatherBtn.disabled = !(liveReady && (latest.phase === 'BREATHER_1' || latest.phase === 'BREATHER_2'));
    hauntSelect.disabled = !inLobby;
    gameTypeSelect.disabled = !inLobby;
    switchHauntBtn.disabled = !inLobby;
    switchHauntBtn.textContent = inLobby ? 'Switch Haunt' : 'Switch Haunt (LOBBY only)';
    switchHauntBtn.setAttribute(
      'title',
      inLobby ? 'Switch active haunt & game type (host-only, LOBBY only)' : 'Switch Haunt (LOBBY only)',
    );
    hauntSelect.setAttribute('title', inLobby ? 'Select haunt (LOBBY only)' : 'Switch Haunt (LOBBY only)');
    gameTypeSelect.setAttribute('title', inLobby ? 'Select game type (LOBBY only)' : 'Select Game Type (LOBBY only)');
    putBtn.disabled = !(latest && latest.phase === 'LOBBY');
    copyPkgBtn.disabled = !loadedPackage;
  }
  syncHauntOptions(null);
  syncGameTypeOptions(null);
  secret.oninput = syncButtonStates;
  secret.onchange = syncButtonStates;

  function legendKey(label, color) {
    const wrap = el('span', undefined, 'ub-map-key');
    const dot = el('span', '', 'ub-dot');
    if (dot.style) dot.style.cssText = 'background:' + color + ';';
    wrap.appendChild(dot);
    wrap.appendChild(el('span', label));
    return wrap;
  }

  function renderMap() {
    const kids = [
      svgEl('rect', {
        x: '0',
        y: '0',
        width: fmtNum(MAP_WIDTH),
        height: fmtNum(MAP_HEIGHT),
        rx: '6',
        fill: '#0f172a',
        stroke: '#334155',
        'stroke-width': '1',
      }),
    ];

    const gridLayer = svgEl('g', { stroke: '#1e293b', 'stroke-width': '1', 'data-role': 'map-grid' });
    for (let gx = 60; gx < MAP_WIDTH; gx += 60) {
      gridLayer.appendChild(
        svgEl('line', { x1: fmtNum(gx), y1: '0', x2: fmtNum(gx), y2: fmtNum(MAP_HEIGHT) }),
      );
    }
    for (let gy = 52; gy < MAP_HEIGHT; gy += 52) {
      gridLayer.appendChild(
        svgEl('line', { x1: '0', y1: fmtNum(gy), x2: fmtNum(MAP_WIDTH), y2: fmtNum(gy) }),
      );
    }
    kids.push(gridLayer);

    const rawBindings = cachedPkg && Array.isArray(cachedPkg.nodeBindings) ? cachedPkg.nodeBindings : [];
    const rawLandmarks = cachedPkg && Array.isArray(cachedPkg.landmarks) ? cachedPkg.landmarks : [];
    const validBindings = [];
    const validLandmarks = [];
    const allPoints = [];

    for (const nb of rawBindings) {
      if (!nb || typeof nb.nodeId !== 'string' || !nb.nodeId) continue;
      const xz = extractXZ(nb.position);
      if (!xz) continue;
      validBindings.push({ nb, xz });
      allPoints.push(xz);
    }
    for (const lm of rawLandmarks) {
      if (!lm || typeof lm.id !== 'string' || !lm.id) continue;
      const xz = extractXZ(lm.position);
      if (!xz) continue;
      validLandmarks.push({ lm, xz });
      allPoints.push(xz);
    }

    if (allPoints.length === 0) {
      const placeholder = !latest
        ? 'Start a desktop room session to view live 2D floorplan'
        : !cachedPkg
          ? 'Loading room floorplan (mapRevision ' + String(latest.mapRevision ?? '—') + ')...'
          : 'No positioned nodes or landmarks in room package';
      kids.push(
        svgEl(
          'text',
          {
            x: fmtNum(MAP_WIDTH / 2),
            y: fmtNum(MAP_HEIGHT / 2),
            fill: '#94a3b8',
            'font-size': '12',
            'text-anchor': 'middle',
            'data-role': 'map-placeholder',
          },
          placeholder,
        ),
      );
      mapSvg.replaceChildren(...kids);
      mapLegend.replaceChildren(el('div', placeholder));
      return;
    }

    const { project, scale } = buildProjector(allPoints);
    const nodePosMap = new Map();
    const isDracula = isDraculaStatus(latest);
    const isQueen = isQueenStatus(latest);
    const isGolem = isGolemStatus(latest);
    const isDrowned = isDrownedStatus(latest);
    const isClown = isClownStatus(latest);
    const isWerewolf = isWerewolfStatus(latest);
    const isCerberus = isCerberusStatus(latest);
    const isFairy = isFairyStatus(latest);
    const isDemon = isDemonStatus(latest);
    const isTroll = isTrollStatus(latest);
    const isTalos = isTalosStatus(latest);
    const wards = isDracula ? normalizeWards(latest && latest.wards) : null;
    const mirror = isDracula ? describeMirror(latest && latest.mirror) : null;
    const seals = isQueen ? describeSeals(latest && latest.seals) : null;
    const boss = isTalos ? describeBoss(latest && latest.boss) || describeBoss({}) : null;
    const golem = isGolem ? describeGolem(latest && latest.golem) || describeGolem({}) : null;
    const flood = isDrowned ? describeFlood(latest && latest.flood) || describeFlood({}) : null;
    const clown = isClown ? describeClown(latest && latest.clown) || describeClown({}) : null;
    const werewolf = isWerewolf ? describeWerewolf(latest && latest.werewolf) || describeWerewolf({}) : null;
    const cerberus = isCerberus ? describeCerberus(latest && latest.cerberus) || describeCerberus({}) : null;
    const fairy = isFairy ? describeFairy(latest && latest.fairy) || describeFairy({}) : null;
    const demon = isDemon ? describeDemon(latest && latest.demon, latest && latest.holds) || describeDemon({}) : null;
    const troll = isTroll ? describeTroll(latest && latest.troll, latest && latest.phase) || describeTroll({}, latest && latest.phase) : null;
    const gt = describeGameType(latest);
    const forbiddenLayer = svgEl('g', { 'data-layer': 'forbidden' });
    const playableLayer = svgEl('g', { 'data-layer': 'playable' });
    const wardLayer = svgEl('g', { 'data-layer': 'wards' });
    const mirrorLayer = svgEl('g', { 'data-layer': 'mirror' });
    const sealLayer = svgEl('g', { 'data-layer': 'seals' });
    const talosLayer = svgEl('g', { 'data-layer': 'talos' });
    const golemLayer = svgEl('g', { 'data-layer': 'golem' });
    const drownedLayer = svgEl('g', { 'data-layer': 'drowned' });
    const clownLayer = svgEl('g', { 'data-layer': 'clown' });
    const werewolfLayer = svgEl('g', { 'data-layer': 'werewolf' });
    const cerberusLayer = svgEl('g', { 'data-layer': 'cerberus' });
    const fairyLayer = svgEl('g', { 'data-layer': 'fairy' });
    const demonLayer = svgEl('g', { 'data-layer': 'demon' });
    const trollLayer = svgEl('g', { 'data-layer': 'troll' });
    const gameTypeLayer = svgEl('g', { 'data-layer': 'game-type' });
    const landmarkLayer = svgEl('g', { 'data-layer': 'landmarks' });
    const attackLayer = svgEl('g', { 'data-layer': 'attacks' });
    const creatureLayer = svgEl('g', { 'data-layer': 'creatures' });
    const minotaurLayer = svgEl('g', { 'data-layer': 'minotaur' });
    const playerLayer = svgEl('g', { 'data-layer': 'players' });
    let hasWardMarkers = false;
    let hasMirrorMarkers = false;
    let hasSealMarkers = false;
    let hasDefuseMarker = false;
    let hasAnkleMarker = false;
    let hasGolemWipeMarker = false;
    let hasDrownedMarkers = false;
    let hasFloodMarkers = false;
    let hasClownStrikeMarker = false;
    let hasWerewolfRestraintMarker = false;
    let hasCerberusGateMarker = false;
    let hasCerberusMirrorMarker = false;
    let hasFairyWardMarker = false;
    let hasFairyBanishMarker = false;
    let hasDemonCircleMarker = false;
    let hasDemonBanishMarker = false;
    let hasDemonLoopholeMarker = false;
    let hasTrollCircuitMarker = false;
    let hasTrollWardMarker = false;
    let hasTrollCrossingMarker = false;
    let hasGameTypeOverlays = false;
    let hasGtLava = false;
    let hasGtGas = false;
    let hasGtTrap = false;
    let hasGtRelic = false;

    let forbiddenCount = 0;
    let playableCount = 0;

    for (const { nb, xz } of validBindings) {
      const [px, py] = project(xz[0], xz[1]);
      nodePosMap.set(nb.nodeId, { x: px, y: py, nb });
      if (nb.forbidden) {
        forbiddenCount += 1;
        const rMeters = finiteOr(nb.enterRadiusMeters, finiteOr(nb.radius, 1.0));
        const rPx = clampFinite(rMeters * scale, 10, 56, 18);
        forbiddenLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(px),
            cy: fmtNum(py),
            r: fmtNum(rPx),
            fill: 'rgba(239,68,68,0.14)',
            stroke: '#ef4444',
            'stroke-width': '1.5',
            'stroke-dasharray': '4 3',
            'data-node-kind': 'forbidden',
            'data-node-id': nb.nodeId,
          }),
        );
        forbiddenLayer.appendChild(
          svgEl(
            'text',
            {
              x: fmtNum(px),
              y: fmtNum(py + 3),
              fill: '#fca5a5',
              'font-size': '9',
              'text-anchor': 'middle',
              'data-node-label': nb.nodeId,
            },
            nb.nodeId,
          ),
        );
      } else {
        playableCount += 1;
        playableLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(px),
            cy: fmtNum(py),
            r: '7',
            fill: '#1e3a5f',
            stroke: '#60a5fa',
            'stroke-width': '1.5',
            'data-node-kind': 'playable',
            'data-node-id': nb.nodeId,
          }),
        );
        playableLayer.appendChild(
          svgEl(
            'text',
            {
              x: fmtNum(px),
              y: fmtNum(py + 16),
              fill: '#cbd5e1',
              'font-size': '9',
              'text-anchor': 'middle',
              'data-node-label': nb.nodeId,
            },
            nb.nodeId,
          ),
        );
      }
    }

    // Dracula Garlic Ward ring markers (green ring when placed, amber dashed ring when remaining)
    if (wards) {
      const placedSet = new Set(wards.placedNodes);
      const wardNodes = [];
      const seenWard = new Set();
      for (const nid of [...wards.requiredNodes, ...wards.placedNodes, ...wards.remainingNodes]) {
        if (!seenWard.has(nid)) {
          seenWard.add(nid);
          wardNodes.push(nid);
        }
      }
      for (const nodeId of wardNodes) {
        const pos = nodePosMap.get(nodeId);
        if (!pos) continue;
        const placed = placedSet.has(nodeId);
        hasWardMarkers = true;
        wardLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: '11.5',
            fill: placed ? 'rgba(34,197,94,0.14)' : 'none',
            stroke: placed ? '#22c55e' : '#f59e0b',
            'stroke-width': '2',
            'stroke-dasharray': placed ? undefined : '4 2',
            'data-role': 'ward-marker',
            'data-ward-node': nodeId,
            'data-ward-state': placed ? 'placed' : 'remaining',
          }),
        );
      }
    }

    // Dracula Mirror diamond/frame marker (slate unpurified, cyan holyWaterApplied, gold banished)
    if (mirror && mirror.nodeId && nodePosMap.has(mirror.nodeId)) {
      const pos = nodePosMap.get(mirror.nodeId);
      const d = 11;
      const pts = [
        fmtNum(pos.x) + ',' + fmtNum(pos.y - d),
        fmtNum(pos.x + d) + ',' + fmtNum(pos.y),
        fmtNum(pos.x) + ',' + fmtNum(pos.y + d),
        fmtNum(pos.x - d) + ',' + fmtNum(pos.y),
      ].join(' ');
      const mirrorFill = mirror.banished ? '#eab308' : mirror.holyWater ? '#06b6d4' : '#475569';
      const mirrorStroke = mirror.banished ? '#fef9c3' : mirror.holyWater ? '#cffafe' : '#cbd5e1';
      const mirrorTextFill = mirror.banished ? '#fef08a' : mirror.holyWater ? '#67e8f9' : '#cbd5e1';
      hasMirrorMarkers = true;
      mirrorLayer.appendChild(
        svgEl('polygon', {
          points: pts,
          fill: mirrorFill,
          stroke: mirrorStroke,
          'stroke-width': '2',
          'data-role': 'mirror-marker',
          'data-mirror-node': mirror.nodeId,
          'data-mirror-state': mirror.state,
        }),
      );
      mirrorLayer.appendChild(
        svgEl(
          'text',
          {
            x: fmtNum(pos.x),
            y: fmtNum(clampFinite(pos.y - 14, 10, MAP_HEIGHT - 6, pos.y)),
            fill: mirrorTextFill,
            'font-size': '8.5',
            'font-weight': 'bold',
            'text-anchor': 'middle',
            'data-role': 'mirror-label',
            'data-mirror-node': mirror.nodeId,
          },
          mirror.banished ? 'MIRROR: BANISHED' : mirror.holyWater ? 'MIRROR: HOLY WATER' : 'MIRROR',
        ),
      );
    }

    // Queen H3-01 Vent & Door Seal ring markers (emerald solid ring when sealed, amber dashed ring when open)
    if (seals) {
      for (const [kind, seal] of [
        ['vent', seals.vent],
        ['door', seals.door],
      ]) {
        if (!seal || !seal.nodeId) continue;
        const pos = nodePosMap.get(seal.nodeId);
        if (!pos) continue;
        const sealed = Boolean(seal.sealed);
        hasSealMarkers = true;
        sealLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: '11.5',
            fill: sealed ? 'rgba(34,197,94,0.14)' : 'none',
            stroke: sealed ? '#22c55e' : '#f59e0b',
            'stroke-width': '2',
            'stroke-dasharray': sealed ? undefined : '4 2',
            'data-role': 'seal-marker',
            'data-seal-kind': kind,
            'data-seal-node': seal.nodeId,
            'data-seal-state': sealed ? 'sealed' : 'open',
          }),
        );
      }
    }

    // Talos H10-01 Defuse Core & Ankle Strike target ring markers
    if (boss) {
      if (boss.defuseNodeId && nodePosMap.has(boss.defuseNodeId)) {
        const pos = nodePosMap.get(boss.defuseNodeId);
        const defuseStroke =
          boss.defuseState === 'defused' ? '#22c55e' : boss.defuseState === 'ready' ? '#06b6d4' : '#475569';
        const defuseFill =
          boss.defuseState === 'defused'
            ? 'rgba(34,197,94,0.16)'
            : boss.defuseState === 'ready'
              ? 'rgba(6,182,212,0.16)'
              : 'none';
        hasDefuseMarker = true;
        talosLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: '11.5',
            fill: defuseFill,
            stroke: defuseStroke,
            'stroke-width': '2',
            'stroke-dasharray': boss.defuseState === 'locked' ? '4 2' : undefined,
            'data-role': 'defuse-marker',
            'data-defuse-node': boss.defuseNodeId,
            'data-defuse-state': boss.defuseState,
          }),
        );
      }
      if (boss.ankleNodeId && nodePosMap.has(boss.ankleNodeId)) {
        const pos = nodePosMap.get(boss.ankleNodeId);
        hasAnkleMarker = true;
        talosLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: boss.defuseNodeId === boss.ankleNodeId ? '14.5' : '11.5',
            fill: 'rgba(245,158,11,0.12)',
            stroke: '#f59e0b',
            'stroke-width': '2',
            'stroke-dasharray': '3 2',
            'data-role': 'ankle-marker',
            'data-ankle-node': boss.ankleNodeId,
          }),
        );
      }
    }

    // Golem H8-01 Wipe target ring marker
    if (golem && golem.wipeNodeId && nodePosMap.has(golem.wipeNodeId)) {
      const pos = nodePosMap.get(golem.wipeNodeId);
      const wipeStroke =
        golem.wipeState === 'wiped' ? '#22c55e' : golem.wipeState === 'ready' ? '#f59e0b' : '#a855f7';
      const wipeFill =
        golem.wipeState === 'wiped'
          ? 'rgba(34,197,94,0.18)'
          : golem.wipeState === 'ready'
            ? 'rgba(245,158,11,0.18)'
            : 'rgba(168,85,247,0.12)';
      hasGolemWipeMarker = true;
      golemLayer.appendChild(
        svgEl('circle', {
          cx: fmtNum(pos.x),
          cy: fmtNum(pos.y),
          r: '12',
          fill: wipeFill,
          stroke: wipeStroke,
          'stroke-width': '2',
          'stroke-dasharray': golem.wipeState === 'locked' ? '4 2' : undefined,
          'data-role': 'golem-wipe-marker',
          'data-overlay': 'golem-wipe',
          'data-wipe-node': golem.wipeNodeId,
          'data-wipe-state': golem.wipeState,
        }),
      );
    }

    // Drowned H4-03 Flooded nodes & Salt / Pour / Place target rings
    if (flood) {
      for (const nodeId of flood.floodedNodes) {
        const pos = nodePosMap.get(nodeId);
        if (!pos) continue;
        hasDrownedMarkers = true;
        hasFloodMarkers = true;
        drownedLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: '15',
            fill: 'rgba(56,189,248,0.22)',
            stroke: '#38bdf8',
            'stroke-width': '1.5',
            'data-role': 'flood-node-marker',
            'data-overlay': 'flood-node',
            'data-node-id': nodeId,
          }),
        );
      }
      if (flood.saltNodeId && nodePosMap.has(flood.saltNodeId)) {
        const pos = nodePosMap.get(flood.saltNodeId);
        hasDrownedMarkers = true;
        drownedLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: '11.5',
            fill: flood.salted ? 'rgba(34,197,94,0.16)' : 'rgba(226,232,240,0.12)',
            stroke: flood.salted ? '#22c55e' : '#e2e8f0',
            'stroke-width': '2',
            'stroke-dasharray': flood.salted ? undefined : '4 2',
            'data-role': 'drowned-salt-marker',
            'data-overlay': 'drowned-salt',
            'data-node-id': flood.saltNodeId,
            'data-state': flood.salted ? 'salted' : 'open',
          }),
        );
      }
      if (flood.pourNodeId && nodePosMap.has(flood.pourNodeId)) {
        const pos = nodePosMap.get(flood.pourNodeId);
        hasDrownedMarkers = true;
        drownedLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: flood.pourNodeId === flood.saltNodeId ? '13.5' : '11.5',
            fill: flood.poured ? 'rgba(34,197,94,0.16)' : 'rgba(6,182,212,0.14)',
            stroke: flood.poured ? '#22c55e' : '#06b6d4',
            'stroke-width': '2',
            'stroke-dasharray': flood.poured ? undefined : '4 2',
            'data-role': 'drowned-pour-marker',
            'data-overlay': 'drowned-pour',
            'data-node-id': flood.pourNodeId,
            'data-state': flood.poured ? 'poured' : 'open',
          }),
        );
      }
      if (flood.placeNodeId && nodePosMap.has(flood.placeNodeId)) {
        const pos = nodePosMap.get(flood.placeNodeId);
        hasDrownedMarkers = true;
        drownedLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: flood.placeNodeId === flood.saltNodeId || flood.placeNodeId === flood.pourNodeId ? '14.5' : '11.5',
            fill: flood.placed ? 'rgba(34,197,94,0.16)' : 'rgba(234,179,8,0.14)',
            stroke: flood.placed ? '#22c55e' : '#eab308',
            'stroke-width': '2',
            'stroke-dasharray': flood.placed ? undefined : '4 2',
            'data-role': 'drowned-place-marker',
            'data-overlay': 'drowned-place',
            'data-node-id': flood.placeNodeId,
            'data-state': flood.placed ? 'placed' : 'open',
          }),
        );
      }
    }

    // Humming Clown H0-03 Strike target ring marker (amber locked, emerald pulsing ready, gold banished)
    if (clown && clown.strikeNodeId && nodePosMap.has(clown.strikeNodeId)) {
      const pos = nodePosMap.get(clown.strikeNodeId);
      const strikeStroke =
        clown.strikeState === 'banished' ? '#eab308' : clown.strikeState === 'ready' ? '#10b981' : '#f59e0b';
      const strikeFill =
        clown.strikeState === 'banished'
          ? 'rgba(234,179,8,0.18)'
          : clown.strikeState === 'ready'
            ? 'rgba(16,185,129,0.18)'
            : 'rgba(245,158,11,0.12)';
      hasClownStrikeMarker = true;
      clownLayer.appendChild(
        svgEl('circle', {
          cx: fmtNum(pos.x),
          cy: fmtNum(pos.y),
          r: '12',
          fill: strikeFill,
          stroke: strikeStroke,
          'stroke-width': '2',
          'stroke-dasharray': clown.strikeState === 'locked' ? '4 2' : undefined,
          class: clown.strikeState === 'ready' ? 'ub-pulse' : undefined,
          'data-role': 'clown-strike-marker',
          'data-overlay': 'clown-strike',
          'data-strike-node': clown.strikeNodeId,
          'data-node-id': clown.strikeNodeId,
          'data-strike-state': clown.strikeState,
        }),
      );
    }

    // Werewolf H6-03 Dual Restraint target ring marker (amber locked, cyan stunned, emerald pulsing ready, gold won)
    if (werewolf && werewolf.restraintNodeId && nodePosMap.has(werewolf.restraintNodeId)) {
      const pos = nodePosMap.get(werewolf.restraintNodeId);
      const restraintStroke =
        werewolf.restraintState === 'won'
          ? '#eab308'
          : werewolf.restraintState === 'ready'
            ? '#10b981'
            : werewolf.restraintState === 'stunned'
              ? '#06b6d4'
              : '#f59e0b';
      const restraintFill =
        werewolf.restraintState === 'won'
          ? 'rgba(234,179,8,0.18)'
          : werewolf.restraintState === 'ready'
            ? 'rgba(16,185,129,0.18)'
            : werewolf.restraintState === 'stunned'
              ? 'rgba(6,182,212,0.16)'
              : 'rgba(245,158,11,0.12)';
      hasWerewolfRestraintMarker = true;
      werewolfLayer.appendChild(
        svgEl('circle', {
          cx: fmtNum(pos.x),
          cy: fmtNum(pos.y),
          r: '12.5',
          fill: restraintFill,
          stroke: restraintStroke,
          'stroke-width': '2',
          'stroke-dasharray': werewolf.restraintState === 'locked' ? '4 2' : undefined,
          class: werewolf.restraintState === 'ready' ? 'ub-pulse' : undefined,
          'data-role': 'werewolf-restraint-marker',
          'data-overlay': 'werewolf-restraint',
          'data-restraint-node': werewolf.restraintNodeId,
          'data-node-id': werewolf.restraintNodeId,
          'data-restraint-state': werewolf.restraintState,
        }),
      );
    }

    // Cerberus H5-03 Gate/Tribute & Obsidian Mirror ring markers
    if (cerberus) {
      if (cerberus.tributeNodeId && nodePosMap.has(cerberus.tributeNodeId)) {
        const pos = nodePosMap.get(cerberus.tributeNodeId);
        const gateStroke =
          cerberus.gateState === 'passed' || cerberus.gateState === 'banished'
            ? '#eab308'
            : cerberus.gateState === 'failed'
              ? '#ef4444'
              : cerberus.gateState === 'ready'
                ? '#10b981'
                : cerberus.gateState === 'gather'
                  ? '#06b6d4'
                  : '#f59e0b';
        const gateFill =
          cerberus.gateState === 'passed' || cerberus.gateState === 'banished'
            ? 'rgba(234,179,8,0.18)'
            : cerberus.gateState === 'failed'
              ? 'rgba(239,68,68,0.18)'
              : cerberus.gateState === 'ready'
                ? 'rgba(16,185,129,0.18)'
                : cerberus.gateState === 'gather'
                  ? 'rgba(6,182,212,0.16)'
                  : 'rgba(245,158,11,0.12)';
        hasCerberusGateMarker = true;
        cerberusLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: '12.5',
            fill: gateFill,
            stroke: gateStroke,
            'stroke-width': '2',
            'stroke-dasharray': cerberus.gateState === 'locked' ? '4 2' : undefined,
            class: cerberus.gateState === 'ready' ? 'ub-pulse' : undefined,
            'data-role': 'cerberus-gate-marker',
            'data-overlay': 'cerberus-gate',
            'data-gate-node': cerberus.tributeNodeId,
            'data-node-id': cerberus.tributeNodeId,
            'data-gate-state': cerberus.gateState,
          }),
        );
      }
      if (cerberus.mirrorNodeId && nodePosMap.has(cerberus.mirrorNodeId)) {
        const pos = nodePosMap.get(cerberus.mirrorNodeId);
        const mirrorStroke =
          cerberus.mirrorState === 'banished'
            ? '#eab308'
            : cerberus.mirrorState === 'ready'
              ? '#10b981'
              : cerberus.mirrorState === 'named'
                ? '#06b6d4'
                : '#8b5cf6';
        const mirrorFill =
          cerberus.mirrorState === 'banished'
            ? 'rgba(234,179,8,0.18)'
            : cerberus.mirrorState === 'ready'
              ? 'rgba(16,185,129,0.18)'
              : cerberus.mirrorState === 'named'
                ? 'rgba(6,182,212,0.16)'
                : 'rgba(139,92,246,0.12)';
        hasCerberusMirrorMarker = true;
        cerberusLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: cerberus.mirrorNodeId === cerberus.tributeNodeId ? '15.5' : '12',
            fill: mirrorFill,
            stroke: mirrorStroke,
            'stroke-width': '2',
            'stroke-dasharray': cerberus.mirrorState === 'locked' ? '4 2' : undefined,
            class: cerberus.mirrorState === 'ready' ? 'ub-pulse' : undefined,
            'data-role': 'cerberus-mirror-marker',
            'data-overlay': 'cerberus-mirror',
            'data-mirror-node': cerberus.mirrorNodeId,
            'data-node-id': cerberus.mirrorNodeId,
            'data-mirror-state': cerberus.mirrorState,
          }),
        );
      }
    }

    // Sidhe Fairy Queen H9-02 Ward & Banish ring markers
    if (fairy) {
      if (fairy.wardNodeId && nodePosMap.has(fairy.wardNodeId)) {
        const pos = nodePosMap.get(fairy.wardNodeId);
        const wardStroke =
          fairy.wardState === 'banished'
            ? '#eab308'
            : fairy.wardState === 'broken'
              ? '#ef4444'
              : fairy.wardState === 'held'
                ? '#10b981'
                : fairy.wardState === 'ready'
                  ? '#06b6d4'
                  : '#d946ef';
        const wardFill =
          fairy.wardState === 'banished'
            ? 'rgba(234,179,8,0.18)'
            : fairy.wardState === 'broken'
              ? 'rgba(239,68,68,0.18)'
              : fairy.wardState === 'held'
                ? 'rgba(16,185,129,0.2)'
                : fairy.wardState === 'ready'
                  ? 'rgba(6,182,212,0.16)'
                  : 'rgba(217,70,239,0.12)';
        hasFairyWardMarker = true;
        fairyLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: '12',
            fill: wardFill,
            stroke: wardStroke,
            'stroke-width': '2',
            'stroke-dasharray': fairy.wardState === 'locked' ? '4 2' : undefined,
            class: fairy.wardState === 'held' ? 'ub-pulse' : undefined,
            'data-role': 'fairy-ward-marker',
            'data-overlay': 'fairy-ward',
            'data-ward-node': fairy.wardNodeId,
            'data-node-id': fairy.wardNodeId,
            'data-ward-state': fairy.wardState,
          }),
        );
      }
      if (fairy.banishNodeId && nodePosMap.has(fairy.banishNodeId)) {
        const pos = nodePosMap.get(fairy.banishNodeId);
        const banishStroke =
          fairy.banishState === 'banished'
            ? '#eab308'
            : fairy.banishState === 'broken'
              ? '#ef4444'
              : fairy.banishState === 'held' || fairy.banishState === 'ready'
                ? '#10b981'
                : '#f59e0b';
        const banishFill =
          fairy.banishState === 'banished'
            ? 'rgba(234,179,8,0.18)'
            : fairy.banishState === 'broken'
              ? 'rgba(239,68,68,0.18)'
              : fairy.banishState === 'held' || fairy.banishState === 'ready'
                ? 'rgba(16,185,129,0.18)'
                : 'rgba(245,158,11,0.12)';
        hasFairyBanishMarker = true;
        fairyLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: fairy.banishNodeId === fairy.wardNodeId ? '15.5' : '12.5',
            fill: banishFill,
            stroke: banishStroke,
            'stroke-width': '2',
            'stroke-dasharray': fairy.banishState === 'locked' ? '4 2' : undefined,
            class: fairy.banishState === 'ready' || fairy.banishState === 'held' ? 'ub-pulse' : undefined,
            'data-role': 'fairy-banish-marker',
            'data-overlay': 'fairy-banish',
            'data-banish-node': fairy.banishNodeId,
            'data-node-id': fairy.banishNodeId,
            'data-banish-state': fairy.banishState,
          }),
        );
      }
    }

    // Demon Lord H5-01: circle state at hall, caller/banish progress at spine, loophole hold. Public status only; nothing private.
    if (demon) {
      if (demon.circleNodeId && nodePosMap.has(demon.circleNodeId)) {
        const pos = nodePosMap.get(demon.circleNodeId);
        hasDemonCircleMarker = true;
        demonLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: '15.5',
            fill: 'rgba(190,18,60,0.10)',
            stroke: demonStroke(demon.circleState),
            'stroke-width': '2',
            'stroke-dasharray': demon.circleState === 'locked' ? '4 2' : undefined,
            class: demon.circleState === 'forming' ? 'ub-pulse' : undefined,
            'data-role': 'demon-circle-marker',
            'data-overlay': 'demon-circle',
            'data-node-id': demon.circleNodeId,
            'data-circle-state': demon.circleState,
            'data-circle-holders': String(demon.circleHolderIds.length),
          }),
        );
      }
      if (demon.banishNodeId && nodePosMap.has(demon.banishNodeId)) {
        const pos = nodePosMap.get(demon.banishNodeId);
        const r = 12;
        const circ = 2 * Math.PI * (r + 3); // the progress arc sits at r + 3
        const frac = demon.banishDurationMs > 0 ? Math.min(1, demon.banishProgressMs / demon.banishDurationMs) : 0;
        hasDemonBanishMarker = true;
        demonLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: String(r),
            fill: 'rgba(190,18,60,0.10)',
            stroke: demonStroke(demon.banishState),
            'stroke-width': '2',
            'stroke-dasharray': demon.banishState === 'locked' ? '4 2' : undefined,
            class: demon.banishState === 'held' ? 'ub-pulse' : undefined,
            'data-role': 'demon-banish-marker',
            'data-overlay': 'demon-banish',
            'data-node-id': demon.banishNodeId,
            'data-banish-state': demon.banishState,
            'data-caller-id': demon.callerId || '',
          }),
        );
        // Caller progress arc: dasharray length = progress share of the circumference.
        demonLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: String(r + 3),
            fill: 'none',
            stroke: '#f43f5e',
            'stroke-width': '3',
            'stroke-dasharray': fmtNum(circ * frac) + ' ' + fmtNum(circ + 10),
            transform: 'rotate(-90 ' + fmtNum(pos.x) + ' ' + fmtNum(pos.y) + ')',
            'data-role': 'demon-banish-progress',
            'data-progress-ms': fmtNum(demon.banishProgressMs),
            'data-duration-ms': fmtNum(demon.banishDurationMs),
            'data-node-id': demon.banishNodeId,
          }),
        );
      }
      if (demon.loopholeNodeId && nodePosMap.has(demon.loopholeNodeId)) {
        const pos = nodePosMap.get(demon.loopholeNodeId);
        hasDemonLoopholeMarker = true;
        demonLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: demon.loopholeNodeId === demon.banishNodeId ? '20' : '12',
            fill: 'none',
            stroke: demon.loopholeState === 'held' ? '#a855f7' : '#6b7280',
            'stroke-width': '1.5',
            'stroke-dasharray': '2 3',
            class: demon.loopholeState === 'held' ? 'ub-pulse' : undefined,
            'data-role': 'demon-loophole-marker',
            'data-overlay': 'demon-loophole',
            'data-node-id': demon.loopholeNodeId,
            'data-loophole-state': demon.loopholeState,
            'data-holder-id': demon.loopholeHolderId || '',
          }),
        );
      }
    }

    // Jotunn Troll H9-03: 5 circuits (powered count) at corner-a, ward at spine, bridge crossing at tribute-door.
    if (troll) {
      if (troll.circuitNodeId && nodePosMap.has(troll.circuitNodeId)) {
        const pos = nodePosMap.get(troll.circuitNodeId);
        hasTrollCircuitMarker = true;
        trollLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: '12.5',
            fill: 'rgba(21,128,61,0.12)',
            stroke: trollStroke(troll.circuitState),
            'stroke-width': '2',
            'stroke-dasharray': troll.circuitState === 'locked' ? '4 2' : undefined,
            class: troll.circuitState === 'held' ? 'ub-pulse' : undefined,
            'data-role': 'troll-circuit-marker',
            'data-overlay': 'troll-circuit',
            'data-node-id': troll.circuitNodeId,
            'data-circuit-state': troll.circuitState,
            'data-circuits-powered': String(troll.circuitsPowered),
            'data-circuits-required': String(troll.circuitsRequired),
          }),
        );
        for (let i = 0; i < troll.circuitsRequired; i += 1) {
          const angle = (2 * Math.PI * i) / troll.circuitsRequired - Math.PI / 2;
          const powered = i < troll.circuitsPowered;
          trollLayer.appendChild(
            svgEl('circle', {
              cx: fmtNum(clampFinite(pos.x + Math.cos(angle) * 19, 4, MAP_WIDTH - 4, pos.x)),
              cy: fmtNum(clampFinite(pos.y + Math.sin(angle) * 19, 4, MAP_HEIGHT - 4, pos.y)),
              r: '2.8',
              fill: powered ? '#facc15' : '#1f2937',
              stroke: powered ? '#fef9c3' : '#6b7280',
              'stroke-width': '1',
              'data-role': 'troll-circuit-pip',
              'data-circuit-index': String(i + 1),
              'data-powered': powered ? 'true' : 'false',
            }),
          );
        }
      }
      if (troll.wardNodeId && nodePosMap.has(troll.wardNodeId)) {
        const pos = nodePosMap.get(troll.wardNodeId);
        hasTrollWardMarker = true;
        trollLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: '12',
            fill: 'rgba(21,128,61,0.10)',
            stroke: trollStroke(troll.wardState),
            'stroke-width': '2',
            'stroke-dasharray': troll.wardState === 'idle' ? '4 2' : undefined,
            class: troll.wardState === 'held' || troll.wardState === 'needed' ? 'ub-pulse' : undefined,
            'data-role': 'troll-ward-marker',
            'data-overlay': 'troll-ward',
            'data-node-id': troll.wardNodeId,
            'data-ward-state': troll.wardState,
            'data-holder-id': troll.wardHolderId || '',
          }),
        );
      }
      if (troll.bridgeNodeId && nodePosMap.has(troll.bridgeNodeId)) {
        const pos = nodePosMap.get(troll.bridgeNodeId);
        hasTrollCrossingMarker = true;
        trollLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: troll.bridgeNodeId === troll.wardNodeId ? '16' : '12.5',
            fill: 'rgba(21,128,61,0.10)',
            stroke: trollStroke(troll.crossingState),
            'stroke-width': '2',
            'stroke-dasharray': troll.crossingState === 'locked' ? '4 2' : undefined,
            class: troll.crossingState === 'held' || troll.crossingState === 'ready' ? 'ub-pulse' : undefined,
            'data-role': 'troll-crossing-marker',
            'data-overlay': 'troll-crossing',
            'data-node-id': troll.bridgeNodeId,
            'data-crossing-state': troll.crossingState,
            'data-holder-id': troll.crossingHolderId || '',
          }),
        );
      }
    }

    // Universal Game-Type SVG Floor Overlays (lava, gas, trap, relic)
    if (gt) {
      for (const nodeId of gt.lavaNodes) {
        const pos = nodePosMap.get(nodeId);
        if (!pos) continue;
        hasGameTypeOverlays = true;
        hasGtLava = true;
        gameTypeLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: '13.5',
            fill: 'rgba(239,68,68,0.22)',
            stroke: '#f97316',
            'stroke-width': '2',
            'data-role': 'gt-overlay-marker',
            'data-overlay': 'gt-lava',
            'data-node-id': nodeId,
          }),
        );
      }
      for (const nodeId of gt.gasNodes) {
        const pos = nodePosMap.get(nodeId);
        if (!pos) continue;
        hasGameTypeOverlays = true;
        hasGtGas = true;
        gameTypeLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: '14',
            fill: 'rgba(132,204,22,0.2)',
            stroke: '#84cc16',
            'stroke-width': '1.8',
            'stroke-dasharray': '3 2',
            'data-role': 'gt-overlay-marker',
            'data-overlay': 'gt-gas',
            'data-node-id': nodeId,
          }),
        );
      }
      for (const nodeId of gt.trapNodes) {
        const pos = nodePosMap.get(nodeId);
        if (!pos) continue;
        hasGameTypeOverlays = true;
        hasGtTrap = true;
        gameTypeLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: '12.5',
            fill: 'rgba(245,158,11,0.18)',
            stroke: '#f59e0b',
            'stroke-width': '2',
            'stroke-dasharray': '4 2',
            'data-role': 'gt-overlay-marker',
            'data-overlay': 'gt-trap',
            'data-node-id': nodeId,
          }),
        );
      }
      for (const nodeId of gt.relicNodes) {
        const pos = nodePosMap.get(nodeId);
        if (!pos) continue;
        hasGameTypeOverlays = true;
        hasGtRelic = true;
        gameTypeLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(pos.x),
            cy: fmtNum(pos.y),
            r: '10.5',
            fill: 'rgba(250,204,21,0.2)',
            stroke: '#facc15',
            'stroke-width': '2',
            'data-role': 'gt-overlay-marker',
            'data-overlay': 'gt-relic',
            'data-node-id': nodeId,
          }),
        );
      }
    }

    for (const { lm, xz } of validLandmarks) {
      const [px, py] = project(xz[0], xz[1]);
      const d = 5;
      const pts = [
        fmtNum(px) + ',' + fmtNum(py - d),
        fmtNum(px + d) + ',' + fmtNum(py),
        fmtNum(px) + ',' + fmtNum(py + d),
        fmtNum(px - d) + ',' + fmtNum(py),
      ].join(' ');
      landmarkLayer.appendChild(
        svgEl('polygon', {
          points: pts,
          fill: '#f59e0b',
          stroke: '#fef3c7',
          'stroke-width': '1',
          'data-landmark-id': lm.id,
          'data-landmark-kind': typeof lm.kind === 'string' ? lm.kind : '',
        }),
      );
      landmarkLayer.appendChild(
        svgEl(
          'text',
          {
            x: fmtNum(px),
            y: fmtNum(py - 8),
            fill: '#fcd34d',
            'font-size': '8.5',
            'text-anchor': 'middle',
            'data-landmark-label': lm.id,
          },
          String(lm.label || lm.id),
        ),
      );
    }

    const players = latest && Array.isArray(latest.players) ? latest.players : [];
    const playerNodeMap = new Map();
    for (const p of players) {
      if (p && typeof p.id === 'string' && typeof p.nodeId === 'string') {
        playerNodeMap.set(p.id, p.nodeId);
      }
    }

    const allCreatures = latest && Array.isArray(latest.creatures) ? latest.creatures : [];
    const aliveCreatures = allCreatures.filter((c) => c && c.alive);
    const creatureNodeMap = new Map();
    const creaturesByNode = new Map();
    for (const c of aliveCreatures) {
      if (typeof c.nodeId !== 'string' || !nodePosMap.has(c.nodeId)) continue;
      if (typeof c.id === 'string') creatureNodeMap.set(c.id, c.nodeId);
      const list = creaturesByNode.get(c.nodeId) || [];
      list.push(c);
      creaturesByNode.set(c.nodeId, list);
    }

    const minotaur =
      latest && latest.creature && typeof latest.creature.nodeId === 'string' && nodePosMap.has(latest.creature.nodeId)
        ? latest.creature
        : null;

    // Active charge lanes (when status.attacks targets a player or node with a known binding)
    const attacks = latest && Array.isArray(latest.attacks) ? latest.attacks : [];
    let activeChargeCount = 0;
    for (const atk of attacks) {
      if (!atk || typeof atk !== 'object') continue;
      const targetNodeId =
        (typeof atk.targetNodeId === 'string' && atk.targetNodeId) ||
        (typeof atk.toNodeId === 'string' && atk.toNodeId) ||
        (typeof atk.targetId === 'string' ? playerNodeMap.get(atk.targetId) : null) ||
        null;
      const sourceNodeId =
        (typeof atk.sourceNodeId === 'string' && atk.sourceNodeId) ||
        (typeof atk.fromNodeId === 'string' && atk.fromNodeId) ||
        (atk.kind !== 'minotaur' &&
        atk.kind !== 'dracula' &&
        atk.kind !== 'queen' &&
        atk.kind !== 'talos' &&
        atk.kind !== 'golem' &&
        atk.kind !== 'drowned' &&
        atk.kind !== 'clown' &&
        atk.kind !== 'werewolf' &&
        atk.kind !== 'cerberus' &&
        atk.kind !== 'fairy' &&
        typeof atk.creatureId === 'string'
          ? creatureNodeMap.get(atk.creatureId)
          : null) ||
        (minotaur ? minotaur.nodeId : null) ||
        null;
      const src = sourceNodeId ? nodePosMap.get(sourceNodeId) : null;
      const dst = targetNodeId ? nodePosMap.get(targetNodeId) : null;
      if (!src || !dst) continue;
      activeChargeCount += 1;
      attackLayer.appendChild(
        svgEl('line', {
          x1: fmtNum(src.x),
          y1: fmtNum(src.y),
          x2: fmtNum(dst.x),
          y2: fmtNum(dst.y),
          stroke: '#dc2626',
          'stroke-width': '2.5',
          'stroke-dasharray': '6 3',
          'data-role': 'charge-lane',
          'data-attack-id': typeof atk.id === 'string' ? atk.id : '',
          'data-target-id': typeof atk.targetId === 'string' ? atk.targetId : '',
          'data-source-node': sourceNodeId,
          'data-target-node': targetNodeId,
        }),
      );
    }

    // Live support creatures
    for (const [nodeId, group] of creaturesByNode.entries()) {
      const base = nodePosMap.get(nodeId);
      for (let i = 0; i < group.length; i += 1) {
        const c = group[i];
        const angle = (2 * Math.PI * i) / group.length + Math.PI / 4;
        const spread = group.length === 1 ? 11 : 14;
        const cx = clampFinite(base.x + Math.cos(angle) * spread, 8, MAP_WIDTH - 8, base.x);
        const cy = clampFinite(base.y + Math.sin(angle) * spread, 8, MAP_HEIGHT - 8, base.y);
        creatureLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(cx),
            cy: fmtNum(cy),
            r: '4.5',
            fill: '#f97316',
            stroke: '#ffedd5',
            'stroke-width': '1',
            'data-role': 'support-creature',
            'data-creature-id': typeof c.id === 'string' ? c.id : '',
            'data-node-id': nodeId,
          }),
        );
      }
    }

    // Live Boss marker (Minotaur "M", Dracula "D", Queen "Q", Talos "T", Golem "G", Drowned "D", Clown "C", Werewolf "W", Cerberus "H", or Fairy Queen "F")
    if (minotaur) {
      const mPos = nodePosMap.get(minotaur.nodeId);
      const mState = typeof minotaur.state === 'string' ? minotaur.state : '';
      const bossKind = isDemon
        ? 'demon'
        : isTroll
        ? 'troll'
        : isCerberus
        ? 'cerberus'
        : isFairy
          ? 'fairy'
          : isClown
            ? 'clown'
            : isWerewolf
              ? 'werewolf'
              : isGolem
                ? 'golem'
                : isDrowned
                  ? 'drowned'
                  : isTalos
                    ? 'talos'
                    : isQueen
                      ? 'queen'
                      : isDracula
                        ? 'dracula'
                        : 'minotaur';
      const bossGlyph = isDemon
        ? 'L'
        : isTroll
        ? 'J'
        : isCerberus
        ? 'H'
        : isFairy
          ? 'F'
          : isClown
            ? 'C'
            : isWerewolf
              ? 'W'
              : isGolem
                ? 'G'
                : isDrowned
                  ? 'D'
                  : isTalos
                    ? 'T'
                    : isQueen
                      ? 'Q'
                      : isDracula
                        ? 'D'
                        : 'M';
      const bossName = isDemon
        ? 'DEMON LORD'
        : isTroll
        ? 'TROLL'
        : isCerberus
        ? 'CERBERUS'
        : isFairy
          ? 'FAIRY QUEEN'
          : isClown
            ? 'CLOWN'
            : isWerewolf
              ? 'WEREWOLF'
              : isGolem
                ? 'GOLEM'
                : isDrowned
                  ? 'DROWNED'
                  : isTalos
                    ? 'TALOS'
                    : isQueen
                      ? 'QUEEN'
                      : isDracula
                        ? 'DRACULA'
                        : 'MINOTAUR';
      const bossFill = isDemon
        ? '#be123c'
        : isTroll
        ? '#15803d'
        : isCerberus
        ? '#ea580c'
        : isFairy
          ? '#a21caf'
          : isClown
            ? '#db2777'
            : isWerewolf
              ? '#4f46e5'
              : isGolem
                ? '#b45309'
                : isDrowned
                  ? '#0369a1'
                  : isTalos
                    ? '#0284c7'
                    : isQueen
                      ? '#7e22ce'
                      : isDracula
                        ? '#991b1b'
                        : '#dc2626';
      const bossStroke = isDemon
        ? '#fecdd3'
        : isTroll
        ? '#bbf7d0'
        : isCerberus
        ? '#fed7aa'
        : isFairy
          ? '#f5d0fe'
          : isClown
            ? '#fbcfe8'
            : isWerewolf
              ? '#c7d2fe'
              : isGolem
                ? '#fde68a'
                : isDrowned
                  ? '#bae6fd'
                  : isTalos
                    ? '#bae6fd'
                    : isQueen
                      ? '#e9d5ff'
                      : isDracula
                        ? '#f5d0fe'
                        : '#fecaca';
      const bossLabelFill = isDemon
        ? '#fda4af'
        : isTroll
        ? '#86efac'
        : isCerberus
        ? '#fdba74'
        : isFairy
          ? '#f0abfc'
          : isClown
            ? '#f9a8d4'
            : isWerewolf
              ? '#a5b4fc'
              : isGolem
                ? '#fcd34d'
                : isDrowned
                  ? '#38bdf8'
                  : isTalos
                    ? '#7dd3fc'
                    : isQueen
                      ? '#e9d5ff'
                      : isDracula
                        ? '#f5d0fe'
                        : '#fca5a5';
      minotaurLayer.appendChild(
        svgEl('circle', {
          cx: fmtNum(mPos.x),
          cy: fmtNum(mPos.y),
          r: '8.5',
          fill: bossFill,
          stroke: bossStroke,
          'stroke-width': '2',
          'data-role': 'minotaur-marker',
          'data-boss': bossKind,
          'data-boss-kind': bossKind,
          'data-node-id': minotaur.nodeId,
          'data-creature-state': mState,
        }),
      );
      minotaurLayer.appendChild(
        svgEl(
          'text',
          {
            x: fmtNum(mPos.x),
            y: fmtNum(mPos.y + 3),
            fill: '#ffffff',
            'font-size': '9',
            'font-weight': 'bold',
            'text-anchor': 'middle',
            'data-role': 'boss-glyph',
            'data-boss': bossKind,
            'data-boss-kind': bossKind,
          },
          bossGlyph,
        ),
      );
      minotaurLayer.appendChild(
        svgEl(
          'text',
          {
            x: fmtNum(mPos.x),
            y: fmtNum(clampFinite(mPos.y - 12, 10, MAP_HEIGHT - 6, mPos.y)),
            fill: bossLabelFill,
            'font-size': '9',
            'font-weight': 'bold',
            'text-anchor': 'middle',
            'data-role': 'minotaur-label',
            'data-boss': bossKind,
            'data-boss-kind': bossKind,
          },
          mState ? bossName + ' (' + mState + ')' : bossName,
        ),
      );
    }

    // Live Players (grouped per node with radial offset when multiple share a node)
    const playersByNode = new Map();
    for (const p of players) {
      if (!p || typeof p.nodeId !== 'string' || !nodePosMap.has(p.nodeId)) continue;
      const list = playersByNode.get(p.nodeId) || [];
      list.push(p);
      playersByNode.set(p.nodeId, list);
    }
    let placedPlayers = 0;
    for (const [nodeId, group] of playersByNode.entries()) {
      const base = nodePosMap.get(nodeId);
      for (let i = 0; i < group.length; i += 1) {
        const p = group[i];
        placedPlayers += 1;
        let dx = 0;
        let dy = 0;
        if (group.length > 1) {
          const angle = (2 * Math.PI * i) / group.length - Math.PI / 2;
          const spread = 13;
          dx = Math.cos(angle) * spread;
          dy = Math.sin(angle) * spread;
        }
        const px = clampFinite(base.x + dx, 10, MAP_WIDTH - 10, base.x);
        const py = clampFinite(base.y + dy, 12, MAP_HEIGHT - 10, base.y);
        const trackingState = typeof p.trackingState === 'string' ? p.trackingState : 'tracking';
        let stateKey = 'tracking';
        let fill = '#10b981';
        let stroke = '#d1fae5';
        if (p.downed) {
          stateKey = 'downed';
          fill = '#64748b';
          stroke = '#cbd5e1';
        } else if (trackingState === 'lost') {
          stateKey = 'lost';
          fill = '#ef4444';
          stroke = '#fecaca';
        } else if (trackingState === 'limited') {
          stateKey = 'limited';
          fill = '#f59e0b';
          stroke = '#fef3c7';
        }

        if (p.trackingImmune) {
          playerLayer.appendChild(
            svgEl('circle', {
              cx: fmtNum(px),
              cy: fmtNum(py),
              r: '10',
              fill: 'none',
              stroke: '#f87171',
              'stroke-width': '1.5',
              'stroke-dasharray': '3 2',
              class: 'ub-pulse',
              'data-role': 'player-immunity-ring',
              'data-player-id': String(p.id || ''),
            }),
          );
        }

        if (demon && demon.reaperMarkedId && p.id === demon.reaperMarkedId) {
          playerLayer.appendChild(
            svgEl('circle', {
              cx: fmtNum(px),
              cy: fmtNum(py),
              r: '11',
              fill: 'none',
              stroke: '#a855f7',
              'stroke-width': '2',
              class: 'ub-pulse',
              'data-role': 'player-reaper-mark',
              'data-player-id': String(p.id || ''),
              'data-mark-tags': String(demon.reaperTags),
            }),
          );
        }
        if (troll && p.id && troll.stoneIds.includes(p.id)) {
          playerLayer.appendChild(
            svgEl('circle', {
              cx: fmtNum(px),
              cy: fmtNum(py),
              r: '9.5',
              fill: 'rgba(163,163,163,0.45)',
              stroke: '#a3a3a3',
              'stroke-width': '2',
              'data-role': 'player-stone-ring',
              'data-player-id': String(p.id || ''),
            }),
          );
        }

        playerLayer.appendChild(
          svgEl('circle', {
            cx: fmtNum(px),
            cy: fmtNum(py),
            r: '6',
            fill,
            stroke,
            'stroke-width': '1.5',
            'data-role': 'player-marker',
            'data-player-id': String(p.id || ''),
            'data-node-id': nodeId,
            'data-player-state': stateKey,
            'data-tracking-state': trackingState,
            'data-tracking-immune': p.trackingImmune ? 'true' : 'false',
            'data-downed': p.downed ? 'true' : 'false',
            'data-webbed': p.webbed === true ? 'true' : 'false',
          }),
        );

        if (p.downed) {
          const xHalf = 3.2;
          playerLayer.appendChild(
            svgEl('line', {
              x1: fmtNum(px - xHalf),
              y1: fmtNum(py - xHalf),
              x2: fmtNum(px + xHalf),
              y2: fmtNum(py + xHalf),
              stroke: '#f8fafc',
              'stroke-width': '1.5',
              'data-role': 'player-downed-x',
              'data-player-id': String(p.id || ''),
            }),
          );
          playerLayer.appendChild(
            svgEl('line', {
              x1: fmtNum(px + xHalf),
              y1: fmtNum(py - xHalf),
              x2: fmtNum(px - xHalf),
              y2: fmtNum(py + xHalf),
              stroke: '#f8fafc',
              'stroke-width': '1.5',
              'data-role': 'player-downed-x',
              'data-player-id': String(p.id || ''),
            }),
          );
        }

        playerLayer.appendChild(
          svgEl(
            'text',
            {
              x: fmtNum(px),
              y: fmtNum(clampFinite(py - 9, 10, MAP_HEIGHT - 6, py)),
              fill: '#f8fafc',
              'font-size': '9',
              'text-anchor': 'middle',
              'data-role': 'player-label',
              'data-player-id': String(p.id || ''),
            },
            String(p.name || p.id || 'player'),
          ),
        );
      }
    }

    kids.push(forbiddenLayer, playableLayer);
    if (hasWardMarkers) kids.push(wardLayer);
    if (hasMirrorMarkers) kids.push(mirrorLayer);
    if (hasSealMarkers) kids.push(sealLayer);
    if (hasDefuseMarker || hasAnkleMarker) kids.push(talosLayer);
    if (hasGolemWipeMarker) kids.push(golemLayer);
    if (hasDrownedMarkers) kids.push(drownedLayer);
    if (hasClownStrikeMarker) kids.push(clownLayer);
    if (hasWerewolfRestraintMarker) kids.push(werewolfLayer);
    if (hasCerberusGateMarker || hasCerberusMirrorMarker) kids.push(cerberusLayer);
    if (hasFairyWardMarker || hasFairyBanishMarker) kids.push(fairyLayer);
    if (hasDemonCircleMarker || hasDemonBanishMarker || hasDemonLoopholeMarker) kids.push(demonLayer);
    if (hasTrollCircuitMarker || hasTrollWardMarker || hasTrollCrossingMarker) kids.push(trollLayer);
    if (hasGameTypeOverlays) kids.push(gameTypeLayer);
    kids.push(landmarkLayer, attackLayer, creatureLayer, minotaurLayer, playerLayer);
    mapSvg.replaceChildren(...kids);

    // Concise legend & live telemetry counters
    const statsParts = [
      'Map rev ' + String(cachedPkg ? cachedPkg.mapRevision : '—'),
      'Nodes: ' + playableCount + ' playable / ' + forbiddenCount + ' forbidden',
      'Landmarks: ' + validLandmarks.length,
      'Players: ' + placedPlayers + '/' + players.length,
    ];
    if (minotaur) {
      const bossLabel = isDemon
        ? 'Demon Lord (L): '
        : isTroll
        ? 'Troll (J): '
        : isCerberus
        ? 'Cerberus (H): '
        : isFairy
          ? 'Fairy Queen (F): '
          : isClown
            ? 'Clown (C): '
            : isWerewolf
              ? 'Werewolf (W): '
              : isGolem
                ? 'Golem (G): '
                : isDrowned
                  ? 'Drowned (D): '
                  : isTalos
                    ? 'Talos (T): '
                    : isQueen
                      ? 'Queen (Q): '
                      : isDracula
                        ? 'Dracula: '
                        : 'Minotaur: ';
      statsParts.push(bossLabel + minotaur.nodeId + (minotaur.state ? ' [' + minotaur.state + ']' : ''));
    }
    if (allCreatures.length > 0) {
      const creaturesLabel = isDemon
        ? 'Imps & Hounds: '
        : isTroll
        ? 'Gnomes: '
        : isCerberus
        ? 'Hellhounds: '
        : isFairy
          ? 'Fae: '
          : isClown
            ? 'Carnival: '
            : isWerewolf
              ? 'Pack: '
              : isGolem
                ? 'Constructs: '
                : isDrowned
                  ? 'Drowned Spawn: '
                  : isTalos
                    ? 'Drones: '
                    : isQueen
                      ? 'Brood: '
                      : isDracula
                        ? 'Enemies: '
                        : 'Support creatures: ';
      statsParts.push(creaturesLabel + aliveCreatures.length + '/' + allCreatures.length + ' alive');
    }
    if (wards) {
      const wardTotal = Math.max(wards.requiredNodes.length, wards.placedNodes.length + wards.remainingNodes.length);
      statsParts.push('Garlic Wards: ' + wards.placedNodes.length + '/' + wardTotal);
    }
    if (mirror) {
      statsParts.push('Mirror: ' + mirror.baseLabel);
    }
    if (seals) {
      const sealedCount = (seals.vent.sealed ? 1 : 0) + (seals.door.sealed ? 1 : 0);
      statsParts.push('Vent/Door Seals: ' + sealedCount + '/2');
    }
    if (boss) {
      const defuseText = boss.defused ? 'DEFUSED' : boss.defuseAvailable ? 'READY' : 'LOCKED';
      statsParts.push('Defuse Core (@' + boss.defuseNodeId + '): ' + defuseText);
      statsParts.push('Ankle Node: @' + boss.ankleNodeId);
    }
    if (golem) {
      const wipeText = golem.wiped ? 'WIPED' : golem.wipeAvailable ? 'READY' : 'LOCKED';
      statsParts.push('Golem Wipe (@' + golem.wipeNodeId + '): ' + wipeText);
      statsParts.push('Recoveries: ' + golem.recoveries + '/' + golem.maxRecoveries);
    }
    if (flood) {
      statsParts.push('Water: ' + fmtNum(flood.waterLevel) + '/' + fmtNum(flood.maxWaterLevel));
      statsParts.push('Flooded: ' + flood.floodedNodes.length);
    }
    if (clown) {
      const strikeText = clown.banished ? 'BANISHED' : clown.strikeAvailable ? 'READY' : 'LOCKED';
      statsParts.push('Clown Strike (@' + clown.strikeNodeId + '): ' + strikeText);
      statsParts.push('Strikes: ' + clown.hitsLanded + '/' + clown.hitsRequired);
    }
    if (werewolf) {
      const restraintText = werewolf.restrained
        ? 'RESTRAINED'
        : werewolf.silverFelled
          ? 'SILVER FELLED'
          : werewolf.restraintAvailable
            ? 'READY'
            : werewolf.silverStunned
              ? 'STUNNED'
              : 'LOCKED';
      statsParts.push('Werewolf Restraint (@' + werewolf.restraintNodeId + '): ' + restraintText);
      statsParts.push('Silver Stakes: ' + werewolf.silverHitsLanded + '/' + werewolf.silverHitsRequired);
    }
    if (cerberus) {
      const gateText = cerberus.passed
        ? 'PASSED'
        : cerberus.banished
          ? 'BANISHED'
          : cerberus.failed
            ? 'TRIBUTE TAKEN'
            : cerberus.gateReady && cerberus.allLivingAtGate
              ? 'GATE READY'
              : cerberus.gateReady
                ? 'GATHER AT GATE'
                : 'LOCKED';
      statsParts.push('Cerberus Gate (@' + cerberus.tributeNodeId + '): ' + gateText);
      statsParts.push('Obol Tributes: ' + cerberus.tributesDelivered + '/' + cerberus.tributesRequired);
      statsParts.push('Mark Tags: ' + cerberus.markTags + '/' + cerberus.maxMarkTags);
    }
    if (fairy) {
      const banishText = fairy.banished
        ? 'BANISHED'
        : fairy.circleBroken
          ? 'CIRCLE BROKEN'
          : fairy.banishAvailable
            ? 'READY'
            : 'LOCKED';
      statsParts.push(
        'Fairy Ward (@' + fairy.wardNodeId + ') / Banish (@' + fairy.banishNodeId + '): ' + banishText,
      );
      statsParts.push('Eligible Voters: ' + fairy.eligibleVoterCount);
    }
    if (demon) {
      statsParts.push(
        'Demon Circle (@' + demon.circleNodeId + '): ' + demon.circleState.toUpperCase() +
          ' · Banish (@' + demon.banishNodeId + '): ' + demon.banishState.toUpperCase() +
          ' ' + fmtNum(demon.banishProgressMs / 1000) + 's/' + fmtNum(demon.banishDurationMs / 1000) + 's',
      );
      statsParts.push('Noise Pings: ' + demon.noisePings + '/' + demon.noisePingsToDash);
      if (demon.soloHard) statsParts.push('solo: hard');
    }
    if (troll) {
      statsParts.push('Troll Circuits: ' + troll.circuitsPowered + '/' + troll.circuitsRequired + ' powered');
      statsParts.push('Riddle: ' + troll.solvedParts.length + '/' + troll.totalParts + ' solved');
      statsParts.push('Stone: ' + troll.stoneIds.length);
    }
    if (activeChargeCount > 0) {
      statsParts.push('Charge lanes: ' + activeChargeCount);
    }
    const keyRow = el('div');
    keyRow.appendChild(legendKey('Playable', '#60a5fa'));
    keyRow.appendChild(legendKey('Forbidden', '#ef4444'));
    keyRow.appendChild(legendKey('Landmark', '#f59e0b'));
    keyRow.appendChild(legendKey('Tracking', '#10b981'));
    keyRow.appendChild(legendKey('Limited', '#f59e0b'));
    keyRow.appendChild(legendKey('Lost', '#ef4444'));
    keyRow.appendChild(legendKey('Downed', '#64748b'));
    if (hasWardMarkers) {
      keyRow.appendChild(legendKey('Ward placed', '#22c55e'));
      keyRow.appendChild(legendKey('Ward open', '#f59e0b'));
    }
    if (hasMirrorMarkers && mirror) {
      keyRow.appendChild(
        legendKey('Mirror', mirror.banished ? '#eab308' : mirror.holyWater ? '#06b6d4' : '#475569'),
      );
    }
    if (hasSealMarkers) {
      keyRow.appendChild(legendKey('Vent/Door Seals (sealed)', '#22c55e'));
      keyRow.appendChild(legendKey('Vent/Door Seals (open)', '#f59e0b'));
    }
    if (hasDefuseMarker && boss) {
      keyRow.appendChild(
        legendKey('Defuse Core', boss.defused ? '#22c55e' : boss.defuseAvailable ? '#06b6d4' : '#475569'),
      );
    }
    if (hasAnkleMarker) {
      keyRow.appendChild(legendKey('Ankle Node', '#f59e0b'));
    }
    if (hasGolemWipeMarker && golem) {
      keyRow.appendChild(
        legendKey('Golem Wipe', golem.wiped ? '#22c55e' : golem.wipeAvailable ? '#f59e0b' : '#a855f7'),
      );
    }
    if (hasFloodMarkers) {
      keyRow.appendChild(legendKey('Flooded', '#38bdf8'));
    }
    if (hasDrownedMarkers && flood) {
      keyRow.appendChild(legendKey('Salt', flood.salted ? '#22c55e' : '#e2e8f0'));
      keyRow.appendChild(legendKey('Pour', flood.poured ? '#22c55e' : '#06b6d4'));
      keyRow.appendChild(legendKey('Place', flood.placed ? '#22c55e' : '#eab308'));
    }
    if (hasClownStrikeMarker && clown) {
      keyRow.appendChild(
        legendKey(
          'Clown Strike',
          clown.banished ? '#eab308' : clown.strikeAvailable ? '#10b981' : '#f59e0b',
        ),
      );
    }
    if (hasWerewolfRestraintMarker && werewolf) {
      keyRow.appendChild(
        legendKey(
          'Werewolf Restraint',
          werewolf.won
            ? '#eab308'
            : werewolf.restraintState === 'ready'
              ? '#10b981'
              : werewolf.restraintState === 'stunned'
                ? '#06b6d4'
                : '#f59e0b',
        ),
      );
    }
    if (hasCerberusGateMarker && cerberus) {
      keyRow.appendChild(
        legendKey(
          'Cerberus Gate',
          cerberus.passed || cerberus.banished
            ? '#eab308'
            : cerberus.failed
              ? '#ef4444'
              : cerberus.gateState === 'ready'
                ? '#10b981'
                : cerberus.gateState === 'gather'
                  ? '#06b6d4'
                  : '#f59e0b',
        ),
      );
    }
    if (hasCerberusMirrorMarker && cerberus) {
      keyRow.appendChild(
        legendKey(
          'Obsidian Mirror',
          cerberus.banished
            ? '#eab308'
            : cerberus.mirrorState === 'ready'
              ? '#10b981'
              : cerberus.mirrorState === 'named'
                ? '#06b6d4'
                : '#8b5cf6',
        ),
      );
    }
    if (hasFairyWardMarker && fairy) {
      keyRow.appendChild(
        legendKey(
          'Fairy Ward',
          fairy.banished
            ? '#eab308'
            : fairy.circleBroken
              ? '#ef4444'
              : fairy.wardState === 'held'
                ? '#10b981'
                : fairy.wardState === 'ready'
                  ? '#06b6d4'
                  : '#d946ef',
        ),
      );
    }
    if (hasFairyBanishMarker && fairy) {
      keyRow.appendChild(
        legendKey(
          'Fairy Banish',
          fairy.banished
            ? '#eab308'
            : fairy.circleBroken
              ? '#ef4444'
              : fairy.banishState === 'held' || fairy.banishState === 'ready'
                ? '#10b981'
                : '#f59e0b',
        ),
      );
    }
    if (hasDemonCircleMarker && demon) keyRow.appendChild(legendKey('Demon Circle', demonStroke(demon.circleState)));
    if (hasDemonBanishMarker && demon) keyRow.appendChild(legendKey('Demon Banish', demonStroke(demon.banishState)));
    if (hasDemonLoopholeMarker && demon) {
      keyRow.appendChild(legendKey('Loophole', demon.loopholeState === 'held' ? '#a855f7' : '#6b7280'));
    }
    if (hasTrollCircuitMarker && troll) keyRow.appendChild(legendKey('Troll Circuits', trollStroke(troll.circuitState)));
    if (hasTrollWardMarker && troll) keyRow.appendChild(legendKey('Troll Ward', trollStroke(troll.wardState)));
    if (hasTrollCrossingMarker && troll) keyRow.appendChild(legendKey('Bridge Toll', trollStroke(troll.crossingState)));
    if (hasGtLava) keyRow.appendChild(legendKey('Lava', '#f97316'));
    if (hasGtGas) keyRow.appendChild(legendKey('Gas', '#84cc16'));
    if (hasGtTrap) keyRow.appendChild(legendKey('Trap', '#f59e0b'));
    if (hasGtRelic) keyRow.appendChild(legendKey('Relic', '#facc15'));
    if (minotaur) {
      keyRow.appendChild(
        legendKey(
          isDemon
            ? 'Demon Lord (L)'
            : isTroll
            ? 'Troll (J)'
            : isCerberus
            ? 'Cerberus (H)'
            : isFairy
              ? 'Fairy Queen (F)'
              : isClown
                ? 'Clown (C)'
                : isWerewolf
                  ? 'Werewolf (W)'
                  : isGolem
                    ? 'Golem (G)'
                    : isDrowned
                      ? 'Drowned (D)'
                      : isTalos
                        ? 'Talos (T)'
                        : isQueen
                          ? 'Queen (Q)'
                          : isDracula
                            ? 'Dracula'
                            : 'Minotaur',
          isDemon
            ? '#be123c'
            : isTroll
            ? '#15803d'
            : isCerberus
            ? '#ea580c'
            : isFairy
              ? '#a21caf'
              : isClown
                ? '#db2777'
                : isWerewolf
                  ? '#4f46e5'
                  : isGolem
                    ? '#b45309'
                    : isDrowned
                      ? '#0369a1'
                      : isTalos
                        ? '#0284c7'
                        : isQueen
                          ? '#7e22ce'
                          : isDracula
                            ? '#991b1b'
                            : '#dc2626',
        ),
      );
    }
    if (aliveCreatures.length > 0) {
      keyRow.appendChild(
        legendKey(
          isDemon
            ? 'Imps & Hounds'
            : isTroll
            ? 'Gnomes'
            : isCerberus
            ? 'Hellhounds'
            : isFairy
              ? 'Fae'
              : isClown
                ? 'Carnival'
                : isWerewolf
                  ? 'Pack'
                  : isGolem
                    ? 'Constructs'
                    : isDrowned
                      ? 'Drowned Spawn'
                      : isTalos
                        ? 'Drones'
                        : isQueen
                          ? 'Brood'
                          : isDracula
                            ? 'Enemies'
                            : 'Support',
          '#f97316',
        ),
      );
    }
    mapLegend.replaceChildren(el('div', statsParts.join(' · ')), keyRow);
  }

  async function syncMapPackage(s) {
    if (disposed || !s) return;
    const rid = roomId || s.roomId;
    if (!rid || !isSafeRoomId(rid)) return;
    const key = rid + ':' + String(s.mapRevision);
    if (cachedPkg && cachedPkgKey === key) return;
    if (inFlightPkgKey === key && inFlightPkgPromise) {
      await inFlightPkgPromise;
      return;
    }
    const reqSeq = ++pkgFetchSeq;
    inFlightPkgKey = key;
    const promise = (async () => {
      try {
        const { data: p } = await call('GET', '/api/rooms/' + encodeURIComponent(rid) + '/package');
        if (disposed || reqSeq < pkgFetchSeq) return;
        cachedPkg = p;
        cachedPkgKey = rid + ':' + String(p.mapRevision ?? s.mapRevision);
        renderMap();
      } catch (_) {
        // Silent fallback so map package errors never disturb status polling or action notices.
      } finally {
        if (inFlightPkgKey === key) {
          inFlightPkgKey = null;
          inFlightPkgPromise = null;
        }
      }
    })();
    inFlightPkgPromise = promise;
    await promise;
  }

  function renderEvents(s) {
    const wave13 = isWave13Status(s);
    const source = wave13 ? wave13View(s).recentEvents ?? s.recentEvents : s?.recentEvents;
    const raw = Array.isArray(source) ? source : [];
    const events = wave13 ? raw.map((event) => WAVE13_EVENTS.get(resolveHauntType(s) + ':' + event?.type)
      ?? WAVE13_EVENTS.get(event?.type + ':' + event?.reason) ?? WAVE13_EVENTS.get(event?.type)).filter(Boolean) : raw;
    if (events.length === 0) {
      eventsBox.replaceChildren(el('div', 'No recent events.', 'ub-event-empty'));
      return;
    }
    const entries = events.slice(-12).reverse();
    eventsBox.replaceChildren(...entries.map((ev) => el('div', wave13 ? ev : formatEventLine(ev), 'ub-event')));
  }

  // MyR5, the alien merchant. Drawn here, so there is no picture to load.
  function merchantFace() {
    const svg = svgEl('svg', { viewBox: '0 0 64 64', width: '72', height: '72', role: 'img', 'aria-label': 'MyR5 the merchant' });
    svg.appendChild(svgEl('ellipse', { cx: '32', cy: '30', rx: '20', ry: '25', fill: '#86efac' }));
    svg.appendChild(svgEl('ellipse', { cx: '23', cy: '31', rx: '5', ry: '9', fill: '#052e16', transform: 'rotate(-24 23 31)' }));
    svg.appendChild(svgEl('ellipse', { cx: '41', cy: '31', rx: '5', ry: '9', fill: '#052e16', transform: 'rotate(24 41 31)' }));
    svg.appendChild(svgEl('path', { d: 'M27 46q5 4 10 0', stroke: '#052e16', 'stroke-width': '2', fill: 'none' }));
    return svg;
  }
  function renderNight(s) {
    const n = s.night;
    if (!n || typeof n !== 'object') return nightBox.replaceChildren();
    const kids = [];
    const line = (text, role) => { const d = el('div', text); if (role) d.setAttribute('data-role', role); kids.push(d); return d; };
    if ((s.phase === 'LOBBY' || s.phase === 'PREP') && Array.isArray(n.waiting)) {
      line(n.waiting.length ? 'Not ready yet: ' + n.waiting.join(', ') : 'Everyone is ready.', 'night-waiting');
    }
    if (s.phase === 'LOBBY') line(n.pickMode === 'math' ? "The party's items choose the haunt." : 'The haunt was chosen here.', 'night-pick');
    if (n.tutorial) line('Mom is teaching. ' + n.tutorial.cues.length + ' lessons.', 'night-tutorial');
    if (n.reveal && nowFn() >= n.reveal.atMs) line(n.reveal.line + ' ' + n.reveal.genre + '.', 'night-reveal');
    if (n.merchant) {
      const box = line(undefined, 'night-merchant');
      box.appendChild(merchantFace());
      box.appendChild(el('strong', n.merchant.name + ': "' + n.merchant.line + '"'));
      for (const g of Array.isArray(n.shop) ? n.shop : []) box.appendChild(badge(g.name + ' ' + g.cost + 'c', 'meta'));
    }
    const r = n.recap;
    if (r) {
      kids.push(el('h3', (r.won ? 'You beat ' : 'You lost to ') + r.name));
      line('Best moment: ' + r.best, 'night-best');
      for (const p of r.players) {
        const d = line(undefined, 'night-recap');
        d.appendChild(el('strong', p.name + ' '));
        d.appendChild(badge(p.title, 'ok'));
        for (const [count, one, many] of [[p.objectives, 'task', 'tasks'], [p.revives, 'revive', 'revives'], [p.downs, 'time down', 'times down'], [p.ghostActs, 'haunting', 'hauntings']]) {
          if (count) d.appendChild(badge(count + ' ' + (count === 1 ? one : many), 'meta'));
        }
        if (p.items.length) d.appendChild(badge('used ' + p.items.map((i) => i.name + (i.uses > 1 ? ' x' + i.uses : '')).join(', '), 'meta'));
        d.appendChild(badge('+' + p.coins + 'c', 'meta'));
        d.appendChild(badge('+' + p.xp + ' XP', 'meta'));
        if (p.rankUp) d.appendChild(badge('Level ' + p.rank + '!', 'ok'));
      }
      for (const lie of r.falseWhispers) line('A lie told to ' + lie.name + ': "' + lie.text + '"', 'night-lie');
    }
    nightBox.replaceChildren(...kids);
  }

  function render(s) {
    latest = s;
    lastGoodAt = nowFn();
    banner.hidden = !s.stopped;
    banner.textContent = s.stopped
      ? 'ALL-STOP LATCHED — stopGeneration ' + s.stopGeneration + ' (host must resume)'
      : '';
    const counts = s.players.reduce(
      (a, p) => {
        a[p.connected ? 0 : 1] += 1;
        return a;
      },
      [0, 0],
    );
    const roundText = s.round != null ? 'R' + s.round : '—';
    const hauntType = resolveHauntType(s);
    const wave13 = isWave13Status(s);
    const scenarioId = WAVE13_SCENARIOS.get(hauntType) ??
      (typeof s.scenarioId === 'string' ? s.scenarioId.trim() : '');
    const hauntLine =
      scenarioId && scenarioId !== hauntType ? 'Haunt: ' + hauntType + ' (' + scenarioId + ')' : 'Haunt: ' + hauntType;
    const isDracula = isDraculaStatus(s);
    const isQueen = isQueenStatus(s);
    const isGolem = isGolemStatus(s);
    const isDrowned = isDrownedStatus(s);
    const isClown = isClownStatus(s);
    const isWerewolf = isWerewolfStatus(s);
    const isCerberus = isCerberusStatus(s);
    const isFairy = isFairyStatus(s);
    const isDemon = isDemonStatus(s);
    const isTroll = isTrollStatus(s);
    const isTalos = isTalosStatus(s);
    const wards = isDracula ? normalizeWards(s.wards) : null;
    const mirror = isDracula ? describeMirror(s.mirror) : null;
    const seals = isQueen ? describeSeals(s.seals) : null;
    const boss = isTalos ? describeBoss(s.boss) || describeBoss({}) : null;
    const golem = isGolem ? describeGolem(s.golem) || describeGolem({}) : null;
    const flood = isDrowned ? describeFlood(s.flood) || describeFlood({}) : null;
    const clown = isClown ? describeClown(s.clown) || describeClown({}) : null;
    const werewolf = isWerewolf ? describeWerewolf(s.werewolf) || describeWerewolf({}) : null;
    const cerberus = isCerberus ? describeCerberus(s.cerberus) || describeCerberus({}) : null;
    const fairy = isFairy ? describeFairy(s.fairy) || describeFairy({}) : null;
    const demon = isDemon ? describeDemon(s.demon, s.holds) || describeDemon({}) : null;
    const troll = isTroll ? describeTroll(s.troll) || describeTroll({}) : null;
    const gt = describeGameType(s);
    const thaws = Array.isArray(s.thaws) ? s.thaws.filter((t) => t && typeof t === 'object') : [];
    const tributesText =
      s.tributes && typeof s.tributes === 'object'
        ? (s.tributes.delivered ?? 0) + '/' + (s.tributes.target ?? 10)
        : (s.tributes ?? '—');
    const summaryNodes = [
      el('div', hauntLine),
      el('div', 'Phase: ' + s.phase + (s.hostPaused ? ' (host paused)' : '')),
      el('div', 'Round: ' + roundText),
    ];
    if (gt) {
      const gtEl = el('div');
      gtEl.setAttribute('data-role', 'game-type-telemetry');
      const nameBadge = badge('Game: ' + gt.name, 'meta');
      nameBadge.setAttribute('data-role', 'game-type-badge');
      gtEl.appendChild(nameBadge);
      if (gt.lightState) {
        const lightKind = gt.lightState === 'RED' ? 'bad' : gt.lightState === 'YELLOW' ? 'warn' : 'ok';
        const lightLabel =
          gt.lightState + (gt.lightRemainingMs != null ? ' (' + fmtSeconds(gt.lightRemainingMs) + 's)' : '');
        const lb = badge(lightLabel, lightKind);
        lb.setAttribute('data-role', 'game-light-badge');
        lb.setAttribute('data-light-state', gt.lightState);
        gtEl.appendChild(lb);
      }
      if (gt.hazardCount > 0) {
        const hb = badge('Hazards: ' + gt.hazardCount, 'warn');
        hb.setAttribute('data-role', 'game-hazard-badge');
        gtEl.appendChild(hb);
      }
      if (gt.relicNodes.length > 0) {
        const rb = badge('Relics: ' + gt.relicNodes.length, 'meta');
        rb.setAttribute('data-role', 'game-relic-badge');
        gtEl.appendChild(rb);
      }
      if (gt.meetingActive) {
        gtEl.appendChild(badge('MEETING ACTIVE', 'warn'));
      }
      if (gt.sabotageCount > 0) {
        gtEl.appendChild(badge('Sabotages: ' + gt.sabotageCount, 'bad'));
      }
      if (gt.walked) {
        const wb = badge('Walk: ' + gt.walkLog, 'meta');
        wb.setAttribute('data-role', 'game-walk-badge');
        gtEl.appendChild(wb);
      }
      summaryNodes.push(gtEl);
    }
    if (wave13) {
      const telemetry = el('div');
      telemetry.setAttribute('data-role', hauntType + '-telemetry');
      telemetry.style.cssText = 'overflow-wrap:anywhere;';
      telemetry.replaceChildren(...describeWave13(s).map((line) => el('div', line)));
      summaryNodes.push(telemetry);
    }
    if (
      !wave13 && (s.tributes != null ||
      (!isDracula &&
        !isQueen &&
        !isTalos &&
        !isGolem &&
        !isDrowned &&
        !isClown &&
        !isWerewolf &&
        !isCerberus &&
        !isFairy &&
        !isDemon &&
        !isTroll &&
        s.tributes !== null))
    ) {
      summaryNodes.push(el('div', 'Tributes: ' + tributesText));
    }
    if (isDracula) {
      const draculaParts = [];
      if (wards) {
        const wardTotal = Math.max(wards.requiredNodes.length, wards.placedNodes.length + wards.remainingNodes.length);
        let wardText = 'Garlic Wards: ' + wards.placedNodes.length + '/' + wardTotal + ' placed';
        if (wards.remainingNodes.length > 0) {
          wardText += ' (open: ' + wards.remainingNodes.join(', ') + ')';
        } else if (wards.requiredNodes.length > 0) {
          wardText += ' (sealed: ' + wards.requiredNodes.join(', ') + ')';
        }
        draculaParts.push(wardText);
      } else {
        draculaParts.push('Garlic Wards: 0/0 placed');
      }
      if (mirror) {
        draculaParts.push('Mirror' + (mirror.nodeId ? ' (@' + mirror.nodeId + ')' : '') + ': ' + mirror.label);
      } else {
        draculaParts.push('Mirror: Unpurified');
      }
      const draculaEl = el('div', draculaParts.join(' · '));
      draculaEl.setAttribute('data-role', 'dracula-telemetry');
      summaryNodes.push(draculaEl);
    }
    if (isQueen) {
      const vent = seals ? seals.vent : normalizeSealEntry(null, 'mouth');
      const door = seals ? seals.door : normalizeSealEntry(null, 'tribute-door');
      const queenParts = [
        'Vent (@' + vent.nodeId + '): ' + (vent.sealed ? 'SEALED' : 'Open'),
        'Door (@' + door.nodeId + '): ' + (door.sealed ? 'SEALED' : 'Open'),
      ];
      if (thaws.length > 0) {
        queenParts.push('Thaws: ' + thaws.length);
      }
      if (seals && seals.outcome) {
        queenParts.push('[' + seals.outcome + ']');
      }
      const queenEl = el('div', queenParts.join(' · '));
      queenEl.setAttribute('data-role', 'queen-telemetry');
      summaryNodes.push(queenEl);
    }
    if (isTalos) {
      const bossStateText = boss.empShutdown
        ? 'EMP SHUTDOWN (' + fmtSeconds(boss.empRemainingMs) + 's)'
        : boss.suppressed
          ? 'SUPPRESSED (' + fmtSeconds(boss.suppressedRemainingMs) + 's)'
          : 'ACTIVE';
      const defuseLabel = boss.defused ? 'DEFUSED' : boss.defuseAvailable ? 'READY' : 'LOCKED';
      const talosParts = [
        'Talos HP: ' + fmtNum(boss.hp) + '/' + fmtNum(boss.maxHp),
        'State: ' + bossStateText,
        'Defuse (@' + boss.defuseNodeId + '): ' + defuseLabel,
      ];
      if (boss.ankleNodeId) {
        talosParts.push('Ankle (@' + boss.ankleNodeId + ')');
      }
      if (boss.outcome) {
        talosParts.push('[' + boss.outcome + ']');
      }
      const talosEl = el('div', talosParts.join(' · '));
      talosEl.setAttribute('data-role', 'talos-telemetry');
      summaryNodes.push(talosEl);
    }
    if (isGolem) {
      const golemStateText = golem.suppressed
        ? 'SUPPRESSED (' + fmtSeconds(golem.suppressedRemainingMs) + 's)'
        : 'ACTIVE';
      const wipeLabel = golem.wiped ? 'WIPED' : golem.wipeAvailable ? 'READY' : 'LOCKED';
      const golemParts = [
        'Golem HP: ' + fmtNum(golem.hp) + '/' + fmtNum(golem.maxHp),
        'State: ' + golemStateText,
        'Recoveries: ' + golem.recoveries + '/' + golem.maxRecoveries,
        'Wipe (@' + golem.wipeNodeId + '): ' + wipeLabel,
      ];
      if (golem.outcome) {
        golemParts.push('[' + golem.outcome + ']');
      }
      const golemEl = el('div', golemParts.join(' · ') + ' ');
      golemEl.setAttribute('data-role', 'golem-telemetry');
      const golemLight = golem.lightState || (gt && gt.lightState) || '';
      const golemLightMs = golem.lightState ? golem.lightRemainingMs : gt ? gt.lightRemainingMs : null;
      if (golemLight) {
        const glKind = golemLight === 'RED' ? 'bad' : golemLight === 'YELLOW' ? 'warn' : 'ok';
        const glText =
          'LIGHT: ' + golemLight + (golemLightMs != null ? ' (' + fmtSeconds(golemLightMs) + 's)' : '');
        const glBadge = badge(glText, glKind);
        glBadge.setAttribute('data-role', 'golem-light-badge');
        glBadge.setAttribute('data-light-state', golemLight);
        golemEl.appendChild(glBadge);
      }
      summaryNodes.push(golemEl);
    }
    if (isDrowned) {
      const drownedParts = [
        'Water Level: ' + fmtNum(flood.waterLevel) + '/' + fmtNum(flood.maxWaterLevel),
      ];
      if (flood.timerRemainingMs != null) {
        drownedParts.push('Finale Timer: ' + fmtSeconds(flood.timerRemainingMs) + 's');
      }
      if (flood.floodedNodes.length > 0) {
        drownedParts.push('Flooded: ' + flood.floodedNodes.length);
      }
      if (flood.outcome) {
        drownedParts.push('[' + flood.outcome + ']');
      }
      const drownedEl = el('div', drownedParts.join(' · ') + ' ');
      drownedEl.setAttribute('data-role', 'drowned-telemetry');
      const saltBadge = badge(
        flood.salted ? 'SALTED' : 'SALT (@' + flood.saltNodeId + ')',
        flood.salted ? 'ok' : 'meta',
      );
      saltBadge.setAttribute('data-role', 'drowned-salt-badge');
      drownedEl.appendChild(saltBadge);
      const pourBadge = badge(
        flood.poured ? 'POURED' : 'POUR (@' + flood.pourNodeId + ')',
        flood.poured ? 'ok' : 'meta',
      );
      pourBadge.setAttribute('data-role', 'drowned-pour-badge');
      drownedEl.appendChild(pourBadge);
      const relicText = flood.placed
        ? 'RELIC: PLACED'
        : flood.relicCarriedBy
          ? 'RELIC: ' + flood.relicCarriedBy
          : flood.relicNodeId
            ? 'RELIC (@' + flood.relicNodeId + ')'
            : 'RELIC';
      const relicBadge = badge(relicText, flood.placed || flood.relicCarriedBy ? 'ok' : 'warn');
      relicBadge.setAttribute('data-role', 'drowned-relic-badge');
      drownedEl.appendChild(relicBadge);
      const placeBadge = badge(
        flood.placed ? 'PLACED' : 'PLACE (@' + flood.placeNodeId + ')',
        flood.placed ? 'ok' : 'meta',
      );
      placeBadge.setAttribute('data-role', 'drowned-place-badge');
      drownedEl.appendChild(placeBadge);
      summaryNodes.push(drownedEl);
    }
    if (isClown) {
      const clownStateText = clown.suppressed
        ? 'SUPPRESSED (' + fmtSeconds(clown.suppressedRemainingMs) + 's)'
        : 'ACTIVE';
      const strikeLabel = clown.banished ? 'BANISHED' : clown.strikeAvailable ? 'READY' : 'LOCKED';
      const clownParts = [
        'Clown HP: ' + fmtNum(clown.hp) + '/' + fmtNum(clown.maxHp),
        'State: ' + clownStateText,
        'Strikes: ' + clown.hitsLanded + '/' + clown.hitsRequired,
        'Strike (@' + clown.strikeNodeId + '): ' + strikeLabel,
      ];
      if (clown.outcome) {
        clownParts.push('[' + clown.outcome + ']');
      }
      const clownEl = el('div', clownParts.join(' · ') + ' ');
      clownEl.setAttribute('data-role', 'clown-telemetry');
      const throwText = clown.activeThrow
        ? 'HUMMING THROW -> ' + clown.activeThrow.targetId + ' (' + fmtSeconds(clown.activeThrow.remainingMs) + 's)'
        : 'NO THROW';
      const throwBadge = badge(throwText, clown.activeThrow ? 'bad' : 'meta');
      throwBadge.setAttribute('data-role', 'clown-throw-badge');
      throwBadge.setAttribute('data-throw-active', clown.activeThrow ? 'true' : 'false');
      clownEl.appendChild(throwBadge);
      summaryNodes.push(clownEl);
    }
    if (isWerewolf) {
      const restraintLabel = werewolf.restrained
        ? 'RESTRAINED'
        : werewolf.silverFelled
          ? 'SILVER FELLED'
          : werewolf.restraintAvailable
            ? 'READY'
            : 'LOCKED';
      const wolfParts = [
        'Werewolf HP: ' + fmtNum(werewolf.hp) + '/' + fmtNum(werewolf.maxHp),
        'Restraint (@' + werewolf.restraintNodeId + '): ' + restraintLabel,
      ];
      if (werewolf.outcome) {
        wolfParts.push('[' + werewolf.outcome + ']');
      }
      const wolfEl = el('div', wolfParts.join(' · ') + ' ');
      wolfEl.setAttribute('data-role', 'werewolf-telemetry');
      if (werewolf.silverStunned) {
        const stunBadge = badge('SILVER STUNNED ' + fmtSeconds(werewolf.silverStunRemainingMs) + 's', 'warn');
        stunBadge.setAttribute('data-role', 'werewolf-stun-badge');
        wolfEl.appendChild(stunBadge);
      }
      if (werewolf.calmed) {
        const calmBadge = badge('CALMED ' + fmtSeconds(werewolf.calmRemainingMs) + 's', 'ok');
        calmBadge.setAttribute('data-role', 'werewolf-calm-badge');
        wolfEl.appendChild(calmBadge);
      }
      if (!werewolf.silverStunned && !werewolf.calmed) {
        const prowlBadge = badge('PROWLING', 'bad');
        prowlBadge.setAttribute('data-role', 'werewolf-state-badge');
        wolfEl.appendChild(prowlBadge);
      }
      const silverBadge = badge(
        'Silver Stakes: ' + werewolf.silverHitsLanded + '/' + werewolf.silverHitsRequired,
        werewolf.silverHitsLanded >= werewolf.silverHitsRequired ? 'ok' : 'meta',
      );
      silverBadge.setAttribute('data-role', 'werewolf-silver-badge');
      wolfEl.appendChild(silverBadge);
      const holdAText = werewolf.holdAPlayerId || '—';
      const holdBText = werewolf.holdBPlayerId || '—';
      const overlapText =
        fmtNum(werewolf.dualHoldOverlapMs / 1000) + 's/' + fmtNum(werewolf.totalRestraintMs / 1000) + 's';
      const holdBadgeKind = werewolf.won || werewolf.restraintAvailable ? 'ok' : 'meta';
      const holdBadge = badge(
        'Holds: ' + holdAText + ' + ' + holdBText + ' (' + overlapText + ') ' + restraintLabel,
        holdBadgeKind,
      );
      holdBadge.setAttribute('data-role', 'werewolf-restraint-badge');
      holdBadge.setAttribute('data-restraint-state', werewolf.restraintState);
      wolfEl.appendChild(holdBadge);
      summaryNodes.push(wolfEl);
    }
    if (isCerberus) {
      const cerbStateText = cerberus.suppressed
        ? 'SUPPRESSED (' + fmtSeconds(cerberus.suppressedRemainingMs) + 's)'
        : 'ACTIVE';
      const gateLabel = cerberus.passed
        ? 'PASSED'
        : cerberus.banished
          ? 'BANISHED'
          : cerberus.failed
            ? 'TRIBUTE TAKEN'
            : cerberus.gateReady && cerberus.allLivingAtGate
              ? 'GATE READY'
              : cerberus.gateReady
                ? 'GATHER AT GATE'
                : 'LOCKED';
      const cerbParts = [
        'Cerberus HP: ' + fmtNum(cerberus.hp) + '/' + fmtNum(cerberus.maxHp),
        'State: ' + cerbStateText,
        'Obol Tributes: ' + cerberus.tributesDelivered + '/' + cerberus.tributesRequired,
        'Gate (@' + cerberus.tributeNodeId + '): ' + gateLabel,
      ];
      if (cerberus.outcome) {
        cerbParts.push('[' + cerberus.outcome + ']');
      }
      const cerbEl = el('div', cerbParts.join(' · ') + ' ');
      cerbEl.setAttribute('data-role', 'cerberus-telemetry');
      const marksKind =
        cerberus.markTags >= cerberus.maxMarkTags ? 'bad' : cerberus.markTags > 0 ? 'warn' : 'meta';
      const marksBadge = badge('Mark Tags: ' + cerberus.markTags + '/' + cerberus.maxMarkTags, marksKind);
      marksBadge.setAttribute('data-role', 'cerberus-marks-badge');
      cerbEl.appendChild(marksBadge);
      const gateBadgeKind =
        cerberus.passed || cerberus.banished || (cerberus.gateReady && cerberus.allLivingAtGate)
          ? 'ok'
          : cerberus.failed
            ? 'bad'
            : cerberus.gateReady
              ? 'warn'
              : 'meta';
      const gateBadge = badge('Gate: ' + gateLabel, gateBadgeKind);
      gateBadge.setAttribute('data-role', 'cerberus-gate-badge');
      gateBadge.setAttribute('data-gate-state', cerberus.gateState);
      cerbEl.appendChild(gateBadge);
      const nameBadge = badge(
        cerberus.trueNameSpoken ? 'TRUE NAME SPOKEN' : 'AWAITING TRUE NAME',
        cerberus.trueNameSpoken ? 'ok' : 'meta',
      );
      nameBadge.setAttribute('data-role', 'cerberus-truename-badge');
      cerbEl.appendChild(nameBadge);
      const mirrorLabel = cerberus.banished
        ? 'BANISHED'
        : cerberus.mirrorAvailable
          ? 'MIRROR READY'
          : 'MIRROR LOCKED';
      const mirrorBadge = badge(
        'Mirror (@' + cerberus.mirrorNodeId + '): ' + mirrorLabel,
        cerberus.banished || cerberus.mirrorAvailable ? 'ok' : 'meta',
      );
      mirrorBadge.setAttribute('data-role', 'cerberus-mirror-badge');
      mirrorBadge.setAttribute('data-mirror-state', cerberus.mirrorState);
      cerbEl.appendChild(mirrorBadge);
      summaryNodes.push(cerbEl);
    }
    if (isFairy) {
      const fairyStatusLabel = fairy.banished
        ? 'BANISHED'
        : fairy.circleBroken
          ? 'CIRCLE BROKEN'
          : fairy.banishAvailable
            ? 'READY'
            : 'LOCKED';
      const fairyParts = [
        'Fairy Queen HP: ' + fmtNum(fairy.hp) + '/' + fmtNum(fairy.maxHp),
        'Eligible Voters: ' + fairy.eligibleVoterCount,
      ];
      if (fairy.removedVoterIds.length > 0) {
        fairyParts.push('Removed: ' + fairy.removedVoterIds.length);
      }
      if (fairy.soloMode) {
        fairyParts.push(fairy.decoyNodeId ? 'Solo Decoy (@' + fairy.decoyNodeId + ')' : 'Solo Mode');
      }
      if (fairy.outcome) {
        fairyParts.push('[' + fairy.outcome + ']');
      }
      const fairyEl = el('div', fairyParts.join(' · ') + ' ');
      fairyEl.setAttribute('data-role', 'fairy-telemetry');
      const circleText = fairy.changelingExposed
        ? 'CHANGELING EXPOSED: ' + (fairy.exposedChangelingId || 'revealed')
        : 'CHANGELING HIDDEN';
      const circleBadge = badge(circleText, fairy.changelingExposed ? 'ok' : 'warn');
      circleBadge.setAttribute('data-role', 'fairy-circle-badge');
      circleBadge.setAttribute('data-changeling-exposed', fairy.changelingExposed ? 'true' : 'false');
      fairyEl.appendChild(circleBadge);
      const nameBadge = badge(
        fairy.trueNameSpoken ? 'TRUE NAME SPOKEN' : 'AWAITING NAME',
        fairy.trueNameSpoken ? 'ok' : 'meta',
      );
      nameBadge.setAttribute('data-role', 'fairy-truename-badge');
      fairyEl.appendChild(nameBadge);
      const wardHolderText = fairy.wardHolderId || '—';
      const banishHolderText = fairy.banishHolderId || '—';
      const overlapText =
        fmtNum(fairy.dualWardBanishMs / 1000) + 's/' + fmtNum(fairy.banishDurationMs / 1000) + 's';
      const holdsKind = fairy.banished
        ? 'ok'
        : fairy.circleBroken
          ? 'bad'
          : fairy.banishAvailable || fairy.wardAvailable
            ? 'ok'
            : 'meta';
      const holdsBadge = badge(
        'Ward: ' +
          wardHolderText +
          ' + Banish: ' +
          banishHolderText +
          ' (' +
          overlapText +
          ') ' +
          fairyStatusLabel,
        holdsKind,
      );
      holdsBadge.setAttribute('data-role', 'fairy-holds-badge');
      holdsBadge.setAttribute('data-banish-state', fairy.banishState);
      fairyEl.appendChild(holdsBadge);
      summaryNodes.push(fairyEl);
    }
    if (isDemon) {
      const demonStateText = demon.suppressed ? 'SUPPRESSED (' + fmtSeconds(demon.suppressedRemainingMs) + 's)' : 'ACTIVE';
      const demonParts = [
        'Demon Lord HP: ' + fmtNum(demon.hp) + '/' + fmtNum(demon.maxHp),
        'State: ' + demonStateText,
        'Caller: ' + (demon.callerId || '—'),
      ];
      if (demon.outcome) demonParts.push('[' + demon.outcome + ']');
      const demonEl = el('div', demonParts.join(' · ') + ' ');
      demonEl.setAttribute('data-role', 'demon-telemetry');
      // Solo hard notice: only the notice itself.
      if (demon.soloHard) {
        const soloBadge = badge('solo: hard', 'warn');
        soloBadge.setAttribute('data-role', 'demon-solo-badge');
        demonEl.appendChild(soloBadge);
      }
      const pingBadge = badge(
        'Noise Pings: ' + demon.noisePings + '/' + demon.noisePingsToDash + (demon.dashArmed ? ' DASH ARMED' : ''),
        demon.dashArmed ? 'bad' : demon.noisePings > 0 ? 'warn' : 'meta',
      );
      pingBadge.setAttribute('data-role', 'demon-noise-badge');
      pingBadge.setAttribute('data-noise-pings', String(demon.noisePings));
      demonEl.appendChild(pingBadge);
      const demonNameBadge = badge(
        demon.trueNameSpoken ? 'TRUE NAME SPOKEN' : 'AWAITING TRUE NAME',
        demon.trueNameSpoken ? 'ok' : 'meta',
      );
      demonNameBadge.setAttribute('data-role', 'demon-truename-badge');
      demonEl.appendChild(demonNameBadge);
      const circleBadge = badge(
        'Circle (@' + demon.circleNodeId + '): ' + demon.circleState.toUpperCase(),
        demon.circleState === 'formed' || demon.circleState === 'banished' ? 'ok' : demon.circleState === 'failed' ? 'bad' : 'meta',
      );
      circleBadge.setAttribute('data-role', 'demon-circle-badge');
      circleBadge.setAttribute('data-circle-state', demon.circleState);
      demonEl.appendChild(circleBadge);
      const banishBadge = badge(
        'Banish (@' + demon.banishNodeId + '): ' + demon.banishState.toUpperCase() + ' ' +
          fmtNum(demon.banishProgressMs / 1000) + 's/' + fmtNum(demon.banishDurationMs / 1000) + 's',
        demon.banishState === 'banished' ? 'ok' : demon.banishState === 'failed' ? 'bad' : demon.banishState === 'held' ? 'warn' : 'meta',
      );
      banishBadge.setAttribute('data-role', 'demon-banish-badge');
      banishBadge.setAttribute('data-banish-state', demon.banishState);
      demonEl.appendChild(banishBadge);
      const loopholeBadge = badge(
        demon.loopholeState === 'held'
          ? 'Loophole: HELD by ' + (demon.loopholeHolderId || '?') + ' (' + fmtSeconds(demon.loopholeRemainingMs) + 's)'
          : 'Loophole (@' + demon.loopholeNodeId + '): ' + demon.loopholeState.toUpperCase(),
        demon.loopholeState === 'held' ? 'warn' : 'meta',
      );
      loopholeBadge.setAttribute('data-role', 'demon-loophole-badge');
      loopholeBadge.setAttribute('data-loophole-state', demon.loopholeState);
      demonEl.appendChild(loopholeBadge);
      if (demon.reaperMarkedId) {
        const reaperBadge = badge(
          'REAPER MARK: ' + demon.reaperMarkedId + ' (' + demon.reaperTags + '/' + demon.reaperMaxTags + ')',
          demon.reaperTags >= demon.reaperMaxTags ? 'bad' : 'warn',
        );
        reaperBadge.setAttribute('data-role', 'demon-reaper-badge');
        reaperBadge.setAttribute('data-marked-id', demon.reaperMarkedId);
        demonEl.appendChild(reaperBadge);
      }
      summaryNodes.push(demonEl);
    }
    if (isTroll) {
      const trollStateText = troll.suppressed ? 'SUPPRESSED (' + fmtSeconds(troll.suppressedRemainingMs) + 's)' : 'ACTIVE';
      const trollParts = ['Troll HP: ' + fmtNum(troll.hp) + '/' + fmtNum(troll.maxHp), 'State: ' + trollStateText];
      if (troll.soloMode) trollParts.push('Solo Mode');
      if (troll.outcome) trollParts.push('[' + troll.outcome + ']');
      const trollEl = el('div', trollParts.join(' · ') + ' ');
      trollEl.setAttribute('data-role', 'troll-telemetry');
      const circuitBadge = badge(
        'Circuits: ' + troll.circuitsPowered + '/' + troll.circuitsRequired + ' powered',
        troll.circuitsPowered >= troll.circuitsRequired ? 'ok' : troll.circuitState === 'held' ? 'warn' : 'meta',
      );
      circuitBadge.setAttribute('data-role', 'troll-circuits-badge');
      circuitBadge.setAttribute('data-circuits-powered', String(troll.circuitsPowered));
      trollEl.appendChild(circuitBadge);
      const riddleBadge = badge(
        'Riddle: ' + troll.solvedParts.length + '/' + troll.totalParts + ' solved',
        troll.riddleComplete ? 'ok' : troll.solvedParts.length > 0 ? 'warn' : 'meta',
      );
      riddleBadge.setAttribute('data-role', 'troll-riddle-badge');
      riddleBadge.setAttribute('data-solved-parts', String(troll.solvedParts.length));
      trollEl.appendChild(riddleBadge);
      // Solved parts only, in order; unanswered parts are never shown.
      for (const sp of troll.solvedParts) {
        const partBadge = badge(
          'Part ' + sp.part + ' solved' + (sp.solvedBy ? ' by ' + sp.solvedBy : '') + (sp.prompt ? ': ' + sp.prompt : ''),
          'ok',
        );
        partBadge.setAttribute('data-role', 'troll-riddle-part');
        partBadge.setAttribute('data-part', String(sp.part));
        trollEl.appendChild(partBadge);
      }
      const stoneBadge = badge(
        'Stone: ' + troll.stoneIds.length + (troll.stoneIds.length > 0 ? ' (' + troll.stoneIds.join(', ') + ')' : ''),
        troll.stoneIds.length > 0 ? 'bad' : 'meta',
      );
      stoneBadge.setAttribute('data-role', 'troll-stone-badge');
      stoneBadge.setAttribute('data-stone-count', String(troll.stoneIds.length));
      trollEl.appendChild(stoneBadge);
      const wardBadge = badge(
        'Ward (@' + troll.wardNodeId + '): ' + troll.wardState.toUpperCase() + (troll.wardHolderId ? ' ' + troll.wardHolderId : '') +
          (troll.wardRequired ? '' : ' (waived)'),
        troll.wardState === 'held' || troll.wardState === 'paid' ? 'ok' : troll.wardState === 'needed' ? 'warn' : 'meta',
      );
      wardBadge.setAttribute('data-role', 'troll-ward-badge');
      wardBadge.setAttribute('data-ward-state', troll.wardState);
      trollEl.appendChild(wardBadge);
      const crossBadge = badge(
        'Crossing (@' + troll.bridgeNodeId + '): ' + troll.crossingState.toUpperCase() + ' ' +
          fmtNum(troll.crossingMs / 1000) + 's/' + fmtNum(troll.bridgeDurationMs / 1000) + 's',
        troll.crossingState === 'paid' ? 'ok' : troll.crossingState === 'failed' ? 'bad' : troll.crossingState === 'held' ? 'warn' : 'meta',
      );
      crossBadge.setAttribute('data-role', 'troll-crossing-badge');
      crossBadge.setAttribute('data-crossing-state', troll.crossingState);
      trollEl.appendChild(crossBadge);
      summaryNodes.push(trollEl);
    }
    summaryNodes.push(
      el('div', 'Players: ' + counts[0] + ' active / ' + counts[1] + ' disconnected (' + s.connectedClients + ' sockets)'),
      el('div', 'stopGeneration: ' + s.stopGeneration),
      el(
        'div',
        'Room: ' +
          s.roomId +
          ' · mapRevision ' +
          s.mapRevision +
          ' · landmarks ' +
          s.landmarkCount +
          ' · nodeBindings ' +
          s.nodeBindingCount,
      ),
    );
    if (s.breather && typeof s.breather === 'object' && typeof s.breather.remainingMs === 'number' && Number.isFinite(s.breather.remainingMs)) {
      summaryNodes.push(el('div', 'Breather: ' + fmtSeconds(s.breather.remainingMs) + 's remaining'));
    }
    if (Array.isArray(s.revives) && s.revives.length > 0) {
      for (const rv of s.revives) {
        if (!rv || typeof rv !== 'object') continue;
        const reviver = String(rv.reviverId || '?');
        const target = String(rv.targetId || '?');
        const remText =
          typeof rv.remainingMs === 'number' && Number.isFinite(rv.remainingMs)
            ? ' (' + fmtSeconds(rv.remainingMs) + 's)'
            : '';
        summaryNodes.push(el('div', 'Reviving: ' + reviver + ' -> ' + target + remText));
      }
    }
    if (s.caseDirector) {
      const d = s.caseDirector;
      const source = d.planning && d.round !== 'R1' ? 'planning locally' : d.source === 'model' ? 'local AI'
        : d.source === 'fallback' ? 'safe fallback' : 'authored';
      const tier = ['quiet', 'sound only', 'standard', 'full'][d.weakest];
      const line = el('div', 'Director · ' + d.round + ' ' + (d.state === 'prepare' ? 'preview' : 'live') +
        ' · ' + source + ' · ' + d.scene + ' · ' + d.effects + ' cues');
      line.appendChild(el('div', 'Phones · ' + d.ready + '/' + s.connectedClients + ' ready · ' + tier +
        (d.swarmLimit ? ' · swarm cap ' + d.swarmLimit : '')));
      line.title = d.inventory + ' interactions · device performance estimates';
      if (d.echoes?.length) line.appendChild(el('div', 'Echoes · ' +
        d.echoes.map(c => c.id + ' at ' + (c.atMs / 1000).toFixed(1) + 's').join(' · ')));
      if (d.puzzle) line.appendChild(el('div', 'Puzzle · ' +
        (d.puzzle === 'warming' ? 'loading local AI' : d.puzzle === 'planning' ? 'generating locally'
          : d.puzzle === 'model' ? 'AI verified' : 'authored') +
        (d.round === 'R1' || !d.effects ? '' : d.interaction === 'model' ? ' · AI reactions' : ' · authored reactions')));
      summaryNodes.push(line);
    }
    summary.replaceChildren(...summaryNodes);
    syncHauntOptions(s);
    syncGameTypeOptions(s);
    playersBox.replaceChildren(
      ...s.players.map((p) => {
        const d = el('div');
        const pid = typeof p.id === 'string' ? p.id : '';
        const card = playerCard(p.look, p.lookPhoto);
        if (card) d.appendChild(card);
        d.appendChild(el('strong', String(p.name || p.id) + ' '));
        if (p.isHost === true) {
          const hb = badge('[HOST]', 'meta');
          hb.setAttribute('data-role', 'host-badge');
          d.appendChild(hb);
        }
        d.appendChild(badge(p.connected ? 'connected' : 'disconnected', p.connected ? 'ok' : 'bad'));
        if (p.downed) d.appendChild(badge('downed', 'bad'));
        if (p.webbed === true) {
          const wb = badge('[WEBBED]', 'warn');
          wb.setAttribute('data-role', 'webbed-badge');
          d.appendChild(wb);
        }
        if (demon && pid && demon.reaperMarkedId === pid) {
          const rb = badge('[REAPER MARK]', 'bad');
          rb.setAttribute('data-role', 'reaper-mark-badge');
          d.appendChild(rb);
        }
        if (troll && pid && troll.stoneIds.includes(pid)) {
          const sb = badge('[STONE]', 'bad');
          sb.setAttribute('data-role', 'stone-badge');
          d.appendChild(sb);
        }
        if (gt && pid) {
          if (gt.concealedIds.has(pid)) {
            const cb = badge('[CONCEALED]', 'ok');
            cb.setAttribute('data-role', 'concealed-badge');
            d.appendChild(cb);
          }
          if (gt.frozenIds.has(pid)) {
            const fb = badge('[FROZEN]', 'warn');
            fb.setAttribute('data-role', 'frozen-badge');
            d.appendChild(fb);
          }
          if (gt.itPlayerId && gt.itPlayerId === pid) {
            const ib = badge('[IT]', 'bad');
            ib.setAttribute('data-role', 'it-badge');
            d.appendChild(ib);
          }
          if (gt.zombieIds.has(pid)) {
            const zb = badge('[ZOMBIE]', 'bad');
            zb.setAttribute('data-role', 'zombie-badge');
            d.appendChild(zb);
          }
          if (gt.gooseTargetId && gt.gooseTargetId === pid) {
            const gb = badge('[GOOSE]', 'warn');
            gb.setAttribute('data-role', 'goose-badge');
            d.appendChild(gb);
          }
        }
        if (p.trackingState && p.trackingState !== 'tracking') {
          d.appendChild(badge('tracking ' + p.trackingState, p.trackingState === 'lost' ? 'bad' : 'warn'));
        }
        if (p.trackingImmune) d.appendChild(badge('immunity armed', 'warn'));
        if (typeof p.micStatus === 'string') {
          const label = micLabel(p.micStatus);
          const mb = badge(label, label === 'mic ready' ? 'ok' : label === 'mic blocked' ? 'bad' : 'warn');
          mb.setAttribute('data-role', 'mic-badge');
          d.appendChild(mb);
        }
        if (typeof p.professionId === 'string' && p.professionId.trim().length > 0) {
          d.appendChild(badge(p.professionId, 'meta'));
        }
        const mine = s.night && Array.isArray(s.night.players) ? s.night.players.find((q) => q.id === p.id) : null;
        const coins = mine ? mine.coins : p.coins;
        if (typeof coins === 'number' && Number.isFinite(coins)) {
          d.appendChild(badge(String(coins) + 'c', 'meta'));
        }
        if (typeof p.itemCount === 'number' && Number.isFinite(p.itemCount)) {
          d.appendChild(badge(String(p.itemCount) + (p.itemCount === 1 ? ' item' : ' items'), 'meta'));
        }
        if (mine) {
          if (s.phase === 'LOBBY' || s.phase === 'PREP') d.appendChild(badge(mine.ready ? 'ready' : 'not ready', mine.ready ? 'ok' : 'warn'));
          d.appendChild(badge('level ' + mine.rank, 'meta'));
          if (mine.held) d.appendChild(badge('holds ' + mine.held, 'meta'));
          if (mine.ghost) d.appendChild(badge('ghost', 'bad'));
          if (mine.hacking) d.appendChild(badge('hacking the shop', 'warn'));
        }
        return d;
      }),
    );
    renderNight(s);
    renderEvents(s);
    syncButtonStates();
    renderMap();
  }

  async function refreshHive(s) {
    if (disposed) return;
    try {
      const [{ data: hs }, { data: houseData }] = await Promise.all([
        call('GET', '/api/hive/status'),
        s && s.roomId ? call('GET', '/api/rooms/' + encodeURIComponent(s.roomId) + '/house').catch(() => ({ data: null })) : Promise.resolve({ data: null }),
      ]);
      if (disposed || !hs) return;
      if (s && s.roomId) {
        hiveSvgLink.dataset.roomId = s.roomId;
      }
      const hw = hs.hardware || {};
      const slmLabel = hw.ollamaOnline ? ('SLM online (' + (hw.directorModel || 'none') + ')') : 'SLM deterministic fallback';
      const roomInfo = houseData && houseData.plan
        ? houseData.plan.rooms.length + ' room(s), ' + houseData.plan.walls.length + ' wall(s), ' + houseData.plan.portals.length + ' portal(s), ' + (Array.isArray(houseData.placements) ? houseData.placements.length : 0) + ' placement(s)'
        : (hs.roomCount + ' room(s), ' + hs.wallCount + ' wall(s), ' + hs.portalCount + ' portal(s), ' + (hs.placementsCount || 0) + ' placement(s)');
      const line1 = el('div');
      line1.append(
        badge('R' + (hs.runRound || 1), 'meta'),
        badge(String(hs.activeStyleId || 'FP_01_CLEAN_DRYWALL'), 'meta'),
        badge('intensity ' + Number(hs.hauntIntensity || 0).toFixed(2), hs.hauntIntensity >= 0.7 ? 'bad' : 'warn'),
        badge('scars ' + (hs.scarCount || 0), 'meta'),
        badge('grimoire ' + (Array.isArray(hs.grimoire) ? hs.grimoire.length : 0), 'ok'),
        badge('tier ' + (hw.tier || 'low'), 'meta'),
      );
      const line2 = el('div', roomInfo + ' | ' + slmLabel + (hs.votedStyleId ? ' | voted: ' + hs.votedStyleId : ''));
      hiveSummary.replaceChildren(line1, line2);

      const patch = hs.activePatch;
      if (patch) {
        const parts = ['Mutation: ' + String(patch.mutation_summary || '')];
        if (patch.wall_mutation && patch.wall_mutation.triggered_rule_id) parts.push('Rule: ' + patch.wall_mutation.triggered_rule_id);
        if (patch.fairness_contract) {
          parts.push('Tell: ' + patch.fairness_contract.discoverable_tell);
          parts.push('Counter: ' + patch.fairness_contract.counter_play);
        }
        hiveActivePatch.textContent = parts.join('\n');
      } else {
        hiveActivePatch.textContent = 'No mutation patch emitted yet.';
      }

      const mastery = hs.mastery || {};
      const rows = Object.keys(mastery).map((k) => {
        const m = mastery[k] || {};
        const d = el('div', k + ': ' + Number(m.score || 0).toFixed(2) + ' (imprint ' + Number(m.imprint || 0).toFixed(2) + ', n=' + (m.samples || 0) + ')', 'ub-event');
        return d;
      });
      hiveMastery.replaceChildren(...(rows.length ? rows : [el('div', 'No mastery samples yet.', 'ub-event-empty')]));

      if (!hiveStylesLoaded && typeof doFetch === 'function') {
        const catRes = await doFetch('/api/styles/catalog', { cache: 'no-store' }).catch(() => null);
        if (catRes && catRes.ok) {
          const cat = await catRes.json().catch(() => null);
          if (cat && Array.isArray(cat.styles)) {
            hiveStyleSelect.replaceChildren(
              ...cat.styles.map((st) => {
                const opt = el('option', 'T' + st.tier + ' ' + st.style_id + ' — ' + st.name);
                opt.value = st.style_id;
                return opt;
              }),
            );
            hiveStylesLoaded = true;
          }
        }
      }
    } catch {
      // HIVE Mind panel is advisory; never disrupt main status polling.
    }
  }

  hiveVoteBtn.onclick = async () => {
    const rid = latest && latest.roomId;
    const styleId = hiveStyleSelect.value;
    if (!rid || !styleId) return;
    try {
      await call('POST', '/api/rooms/' + encodeURIComponent(rid) + '/house/vote-style', { styleId });
      say('Voted wall style: ' + styleId, 'ok', 'action');
      await refreshHive(latest);
    } catch (e) {
      say('Style vote failed: ' + e.message, 'err', 'action');
    }
  };

  hiveAdvanceBtn.onclick = async () => {
    hiveAdvanceBtn.disabled = true;
    try {
      const { data: r } = await call('POST', '/api/hive/endless/advance', {});
      say('House mutated to Round ' + r.roundNumber + ' (' + (r.patch && r.patch.wall_mutation ? r.patch.wall_mutation.active_style_id : '') + ')', 'ok', 'action');
      await refreshHive(latest);
    } catch (e) {
      say('Mutate House failed: ' + e.message, 'err', 'action');
    } finally {
      hiveAdvanceBtn.disabled = false;
    }
  };

  async function refresh() {
    if (disposed) return;
    const tok = getToken && getToken();
    if (!tok) {
      if (!latest) {
        summary.replaceChildren(el('div', 'Start a desktop room session to inspect live unified haunt status.'));
        playersBox.replaceChildren();
        renderEvents(null);
        syncButtonStates();
        renderMap();
      }
      if (msg.dataset.kind === 'poll') say('', 'info', 'poll');
      return;
    }
    const seq = ++refreshSeq;
    try {
      const { data: s } = await call('GET', '/api/unified/status');
      if (disposed || seq <= switchRefreshFloor || seq < lastRenderedSeq) return;
      lastRenderedSeq = seq;
      if (!Array.isArray(s.players)) s.players = [];
      render(s);
      if (msg.dataset.kind === 'poll') say('', 'info', 'poll');
      await syncMapPackage(s);
      await refreshHive(s);
    } catch (e) {
      if (disposed || seq <= switchRefreshFloor || seq < lastRenderedSeq) return;
      lastRenderedSeq = seq;
      // Never hide a latched ALL-STOP safety banner on poll failure.
      const staleSuffix = lastGoodAt != null ? ' (stale since ' + new Date(lastGoodAt).toISOString() + ')' : '';
      const text =
        e.status === 401
          ? 'Status unauthorized: controller token rejected' + staleSuffix
          : 'Status unknown' + staleSuffix + ': ' + e.message;
      say(text, 'err', 'poll');
    }
  }

  stopBtn.onclick = async () => {
    stopBtn.disabled = true;
    try {
      const { data: r } = await call('POST', '/api/unified/all-stop', { reason: 'desktop-all-stop' });
      if (r && r.ok === false) {
        say('ALL-STOP already active or declined (stopGeneration ' + r.stopGeneration + ')', 'info', 'action');
      } else {
        say('ALL-STOP sent (stopGeneration ' + r.stopGeneration + ')', 'ok', 'action');
      }
    } catch (e) {
      say('ALL-STOP failed: ' + e.message, 'err', 'action');
    }
    stopBtn.disabled = false;
    await refresh();
  };

  resumeBtn.onclick = async () => {
    const hostSecret = secret.value.trim();
    if (!hostSecret) return say('Enter the host secret to resume', 'err', 'action');
    if (!latest || !Number.isInteger(latest.stopGeneration)) {
      secret.value = '';
      return say('No status yet; wait for the next refresh', 'err', 'action');
    }
    resumeBtn.disabled = true;
    try {
      const { data: r } = await call(
        'POST',
        '/api/unified/resume',
        { stopGeneration: latest.stopGeneration },
        { 'X-Haunt-Host-Secret': hostSecret },
      );
      say('Resumed (phase ' + r.phase + ')', 'ok', 'action');
    } catch (e) {
      if (e.status === 403) {
        say('Forbidden: resume is host-only; the controller token cannot resume', 'err', 'action');
      } else if (e.status === 409) {
        say('Stale or rejected resume (' + e.message + '); status refreshed, try again', 'err', 'action');
      } else {
        say('Resume failed: ' + e.message, 'err', 'action');
      }
    } finally {
      secret.value = '';
      syncButtonStates();
    }
    await refresh();
  };

  async function runHostAction(action, label, path = '/api/unified/action', body = undefined) {
    const hostSecret = secret.value.trim();
    if (!hostSecret) {
      secret.value = '';
      syncButtonStates();
      return say('Enter the host secret to run ' + label, 'err', 'action');
    }
    if (!latest || !Number.isInteger(latest.stopGeneration)) {
      secret.value = '';
      syncButtonStates();
      return say('No status yet; wait for the next refresh', 'err', 'action');
    }
    beginBtn.disabled = true;
    startBtn.disabled = true;
    skipBreatherBtn.disabled = true;
    try {
      const { data: r } = await call(
        'POST',
        path,
        body || { action, stopGeneration: latest.stopGeneration },
        { 'X-Haunt-Host-Secret': hostSecret },
      );
      say(label + ' succeeded (phase ' + (r && r.phase ? r.phase : 'updated') + ')', 'ok', 'action');
    } catch (e) {
      if (e.status === 403) {
        say('Forbidden: ' + label + ' is host-only; the controller token cannot run host actions', 'err', 'action');
      } else if (e.status === 409) {
        say(label + ': stale or rejected; status refreshed (' + e.message + ')', 'err', 'action');
      } else {
        say(label + ' failed: ' + e.message, 'err', 'action');
      }
    } finally {
      secret.value = '';
      syncButtonStates();
    }
    await refresh();
  }

  beginBtn.onclick = () => runHostAction('begin', 'Begin Haunt');
  const startRound = () => {
    startAnywayBtn.hidden = true;
    return runHostAction('start', 'Start Round 1');
  };
  startBtn.onclick = () => {
    const unready = micUnready();
    const waiting = notReady();
    if (!unready.length && !waiting.length) return startRound();
    startAnywayBtn.hidden = false;
    startAnywayBtn.disabled = false;
    if (!unready.length) return say('Not ready: ' + waiting.join(', ') + '. Wait for them, or press Start anyway.', 'err', 'action');
    say('Not ready: ' + unready.join(', ') + '. Ask them to tap Test microphone, or press Start anyway.', 'err', 'action');
  };
  startAnywayBtn.onclick = startRound;
  skipBreatherBtn.onclick = () => runHostAction('skipBreather', 'Skip Breather');
  const nightAction = (body, label) => runHostAction(body.action, label, '/api/unified/night', body);
  nextBtn.onclick = () => nightAction({ action: 'next' }, 'Next haunt');
  skipLessonBtn.onclick = () => nightAction({ action: 'skipTutorial' }, 'Skip lessons');
  kidBtn.onclick = () => nightAction({ action: 'kid', on: !(latest && latest.night && latest.night.kid) }, 'Kid mode');
  pickBtn.onclick = () => nightAction({ action: 'pick', mode: 'math' }, 'Let the items choose');

  switchHauntBtn.onclick = async () => {
    const hostSecret = secret.value.trim();
    if (!hostSecret) {
      secret.value = '';
      syncButtonStates();
      return say('Enter host secret to switch haunt', 'err', 'action');
    }
    const hauntType = hauntSelect.value || 'minotaur';
    const selectedGameType = gameTypeSelect.value || 'default';
    const switchPayload =
      selectedGameType && selectedGameType !== 'default'
        ? { hauntType, gameType: selectedGameType }
        : { hauntType };
    hauntSelect.disabled = true;
    gameTypeSelect.disabled = true;
    switchHauntBtn.disabled = true;
    try {
      const { data: r } = await call(
        'POST',
        '/api/unified/switch-haunt',
        switchPayload,
        { 'X-Haunt-Host-Secret': hostSecret },
      );
      switchRefreshFloor = refreshSeq;
      const nextHaunt = (r && typeof r.hauntType === 'string' && r.hauntType) || hauntType;
      const scen =
        r && typeof r.scenarioId === 'string' && r.scenarioId && r.scenarioId !== nextHaunt
          ? ' (' + r.scenarioId + ')'
          : '';
      const nextGameType =
        (r && typeof r.gameTypeName === 'string' && r.gameTypeName) ||
        (r && typeof r.gameType === 'string' && r.gameType) ||
        (selectedGameType !== 'default' ? selectedGameType : '');
      const gtSuffix = nextGameType ? ' [' + nextGameType + ']' : '';
      if (resolveHauntType(latest) !== nextHaunt) {
        summary.replaceChildren(el('div', 'Loading ' + (HAUNT_LABELS[nextHaunt] || nextHaunt) + ' status?'));
        renderEvents(null);
      }
      say('Switched haunt to ' + nextHaunt + scen + gtSuffix, 'ok', 'action');
    } catch (e) {
      if (e.status === 403) {
        say('Forbidden: switch haunt is host-only; the controller token cannot switch haunts', 'err', 'action');
      } else if (e.status === 409) {
        say('Switch haunt rejected (409): LOBBY only (' + e.message + ')', 'err', 'action');
      } else if (e.status === 400) {
        say('Invalid haunt type: ' + e.message, 'err', 'action');
      } else {
        say('Switch haunt failed: ' + e.message, 'err', 'action');
      }
    } finally {
      secret.value = '';
      syncButtonStates();
    }
    await refresh();
  };

  async function loadPackage({ quiet = false } = {}) {
    const rid = roomId || (latest && latest.roomId);
    if (!rid) return say('Room id unknown until status loads', 'err', 'action');
    if (!isSafeRoomId(rid)) return say('Invalid room id format: ' + rid, 'err', 'action');
    const reqSeq = ++pkgFetchSeq;
    try {
      const { data: p, etag } = await call('GET', '/api/rooms/' + encodeURIComponent(rid) + '/package');
      if (disposed || reqSeq < pkgFetchSeq) return;
      loadedPackage = p;
      loadedEtag = etag;
      cachedPkg = p;
      cachedPkgKey = rid + ':' + String(p.mapRevision);
      const fc = (p.nodeBindings || []).filter((n) => n.forbidden).length;
      pkgInfo.textContent = [
        'roomId: ' + p.roomId,
        'mapRevision: ' + p.mapRevision,
        'etag: ' + (etag || 'none'),
        'frameId: ' + p.frameId,
        'landmarks: ' + (p.landmarks || []).length,
        'nodeBindings: ' + (p.nodeBindings || []).length,
        'forbidden nodes: ' + fc,
      ].join('\n');
      syncButtonStates();
      renderMap();
      if (!quiet) say('Package loaded', 'ok', 'action');
    } catch (e) {
      say('Package load failed: ' + e.message, 'err', 'action');
    }
  }
  loadPkgBtn.onclick = () => loadPackage();

  copyPkgBtn.onclick = () => {
    if (!loadedPackage) return say('Load the current package first', 'err', 'action');
    const nextRev = Number.isSafeInteger(loadedPackage.mapRevision) ? loadedPackage.mapRevision + 1 : 1;
    upload.value = JSON.stringify({ ...loadedPackage, mapRevision: nextRev }, null, 2);
    say('Copied current package into editor with mapRevision ' + nextRev, 'info', 'action');
  };

  putBtn.onclick = async () => {
    const rid = roomId || (latest && latest.roomId);
    if (!rid) return say('Room id unknown until status loads', 'err', 'action');
    if (!isSafeRoomId(rid)) return say('Invalid room id format: ' + rid, 'err', 'action');
    if (!loadedEtag) return say('Load the current package first so If-Match ETag is verified', 'err', 'action');
    let body;
    try {
      body = JSON.parse(upload.value);
    } catch (e) {
      return say('Invalid JSON: ' + e.message, 'err', 'action');
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return say('Package must be a JSON object', 'err', 'action');
    }
    if (latest && (!Number.isSafeInteger(body.mapRevision) || body.mapRevision <= latest.mapRevision)) {
      return say('mapRevision in the JSON must be greater than current ' + latest.mapRevision, 'err', 'action');
    }
    putBtn.disabled = true;
    try {
      const { data: p, etag } = await call('PUT', '/api/rooms/' + encodeURIComponent(rid) + '/package', body, {
        'If-Match': loadedEtag,
      });
      loadedPackage = p;
      loadedEtag = etag;
      await loadPackage({ quiet: true });
      say('Package updated to mapRevision ' + p.mapRevision, 'ok', 'action');
    } catch (e) {
      if (e.status === 412) {
        say('Upload rejected (412): package changed on server; reload package before saving', 'err', 'action');
      } else {
        say('Upload rejected (' + e.status + '): ' + e.message, 'err', 'action');
      }
    } finally {
      syncButtonStates();
    }
    await refresh();
  };

  function schedule() {
    if (disposed) return;
    timer = setTimeout(async () => {
      if (!disposed && !documentRef.hidden) {
        await refresh();
      }
      schedule();
    }, pollMs);
  }

  refresh().then(schedule);
  return {
    refresh,
    loadPackage,
    getState: () => ({ latest, loadedEtag, loadedPackage, cachedPkg }),
    dispose() {
      disposed = true;
      clearTimeout(timer);
      timer = null;
      cachedPkg = null;
      cachedPkgKey = null;
      inFlightPkgKey = null;
      inFlightPkgPromise = null;
      container.replaceChildren();
    },
  };
}
