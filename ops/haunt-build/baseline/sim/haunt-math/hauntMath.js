/**
 * hauntMath V2 - pure function that computes game genre, archetype,
 * and game mode based on already-summed player S values.
 * 
 * V1 is not a selectable live option.
 * 
 * Inputs: S = already-summed player values (number)
 * Outputs: {G, genre, archetypeIndex, game, genreName, archetypeName, gameName, walked, walkLog, archetypeVerified}
 */

// Genre names 0-10
const GENRES = [
  'Slasher Killer',
  'Zombies',
  'Lovecraft',
  'Alien',
  'Ghost Curse',
  'Demon',
  'Vampire / Werewolves',
  'Monster / Leviathan',
  'Historical / Real Events',
  'Fantasy Magic',
  'Robots Future'
];

// Archetype names A1-A12 in order.
// The offset question (index 0 = A1 or A12) is OPEN: return the index and mark the name UNVERIFIED.
const ARCHETYPE_NAMES = [
  'Powerful Roamer',    // A1
  'Returning Killer',   // A2
  'Swarm',              // A3
  'Possessor/Body Swap',// A4
  'Curse/Environment',  // A5
  'Ritual/Banish/Proof',// A6
  'Hidden Traitor/Vote',// A7
  'Race/Treasure',      // A8
  'Timer Bomb',         // A9
  'Transformation',     // A10
  'Living House',       // A11
  'Hive Mind'           // A12
];

// Game names 0-10
const GAME_NAMES = [
  'Hide and Seek / Prop Hunt',
  'Sardines',
  'Duck Duck Goose',
  'Freeze Tag',
  'Zombie Tag / Floor is Lava',
  'Scavenger Hunt',
  'Obstacle Trap',
  'Spreading Gas',
  'Tag',
  'Mafia / Among Us',
  'Red Light Green Light'
];

/**
 * Player-count gates for walking illegal games.
 * If the computed game is illegal for the given player count,
 * walk +1 mod 11 and log why.
 *
 * @param {number} game - computed game index (0-11, before walking)
 * @param {number} genre - computed genre index (0-10)
 * @param {number} playerCount - number of players
 * @returns {boolean} - true if the game is legal for this player count
 */
function isGameLegal(game, genre, playerCount) {
  // Mafia (9) and Duck Duck Goose (2) need 4 players
  if (game === 9 || game === 2) return playerCount >= 4;
  // Sardines (1) and Freeze Tag (3) need 3 players
  if (game === 1 || game === 3) return playerCount >= 3;
  // Tag (8) needs 2 players
  if (game === 8) return playerCount >= 2;
  // Spreading Gas (7) needs 2 players except solo Slasher,
  // where gas is an AI obstacle (1 player + Slasher Killer genre)
  if (game === 7) {
    if (playerCount === 1 && genre === 0) return true; // solo Slasher → AI obstacle
    return playerCount >= 2;
  }
  // All other games: no player minimum, always legal
  return true;
}

/**
 * Core hauntMath V2 computation.
 * 
 * @param {number} S - already-summed player S values
 * @param {number} [playerCount=1] - number of players (default: 1 for solo)
 * @returns {object} - result object with all computed values
 */
function hauntMath(S, playerCount = 1) {
  // G = sum of S (S is already summed, so G = S)
  const G = S;

  // Genre = G mod 11
  const genre = ((G % 11) + 11) % 11; // ensure non-negative

  // ArchetypeIndex = (Math.floor(G / 11)) mod 12
  const archetypeIndex = ((Math.floor(G / 11) % 12) + 12) % 12;

  // Game = (Math.floor(G / 132)) mod 11
  let game = ((Math.floor(G / 132) % 11) + 11) % 11;

  // Remember original game before walking
  const originalGame = game;

  // Walk +1 mod 11 until game is legal for the given player count
  let walkCount = 0;
  const maxWalks = 11;

  while (!isGameLegal(game, genre, playerCount) && walkCount < maxWalks) {
    game = (game + 1) % 11;
    walkCount++;
  }

  const walked = walkCount > 0;

  const walkLog = walked
    ? `walked +${walkCount} mod 11 from ${originalGame} to ${game}`
    : 'no walk needed';

  // Archetype name: offset question (index 0 = A1 or A12) is OPEN
  // Return the index and mark the name UNVERIFIED
  const archetypeName = ARCHETYPE_NAMES[archetypeIndex] + ' UNVERIFIED';

  return {
    G,
    genre,
    archetypeIndex,
    game,
    genreName: GENRES[genre],
    archetypeName,
    gameName: GAME_NAMES[game],
    walked,
    walkCount,
    walkLog,
    archetypeVerified: false, // offset question is OPEN; name deliberately UNVERIFIED
    note: 'Archetype name offset (index 0 = A1 or A12) is OPEN; name marked UNVERIFIED per spec'
  };
}

module.exports = { hauntMath, GENRES, ARCHETYPE_NAMES, GAME_NAMES, isGameLegal };

// Worked example: S=98 gives genre 10, archetype index 8, game 0
if (require.main === module) {
  const result = hauntMath(98);
  console.log('Worked example: S=98');
  console.log(`G = ${result.G}`);
  console.log(`genre = G mod 11 = ${result.G} mod 11 = ${result.genre} (=${GENRES[result.genre]})`);
  console.log(`archetypeIndex = floor(G/11) mod 12 = floor(${result.G}/11) mod 12 = ${result.archetypeIndex} (=${ARCHETYPE_NAMES[result.archetypeIndex]})`);
  console.log(`game = floor(G/132) mod 11 = floor(${result.G}/132) mod 11 = ${result.game} (=${GAME_NAMES[result.game]})`);
  console.log(`walked: ${result.walkLog}`);
  console.log(`archetype name: UNVERIFIED (offset question open)`);
}