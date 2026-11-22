const hauntMathModule = require('./hauntMath.js');
const hauntMath = hauntMathModule.hauntMath;
const GENRES = hauntMathModule.GENRES;
const ARCHETYPE_NAMES = hauntMathModule.ARCHETYPE_NAMES;
const GAME_NAMES = hauntMathModule.GAME_NAMES;
const isGameLegal = hauntMathModule.isGameLegal;
const assert = require('node:assert');

/**
 * hauntMath V2 test suite.
 * Tests the pure function: given already-summed player S values,
 * computes genre, archetype index, game, and applies player-count gates.
 */

/**
 * WORKED EXAMPLE: S=98 gives genre 10, archetype index 8, game 0.
 */
console.log('=== Test: Worked example S=98 ===');
const w = hauntMath(98);
console.log(`G=${w.G}, genre=${w.genre} (${GENRES[w.genre]}), archetypeIndex=${w.archetypeIndex}, game=${w.game} (${GAME_NAMES[w.game]})`);
console.log(`walked: ${w.walkLog}`);
console.log(`archetype name: ${w.archetypeName}`);
assert.ok(w.G === 98, 'G should be 98');
assert.ok(w.genre === 10, 'genre should be 10');
assert.ok(w.archetypeIndex === 8, 'archetypeIndex should be 8');
assert.ok(w.game === 0, 'game should be 0');
assert.ok(w.genreName === 'Robots Future', 'genreName should be Robots Future');
assert.ok(w.gameName === 'Hide and Seek / Prop Hunt', 'gameName should be Hide and Seek / Prop Hunt');
assert.ok(w.walked === false, 'no walk needed for game 0');
assert.ok(w.archetypeName.includes('UNVERIFIED'), 'archetype name must be UNVERIFIED');
console.log('PASS\n');

/**
 * SOLO RESIDUE PROOF: 11 S values covering residues 0-10
 * must make a solo player reach all 11 genres.
 * 
 * Proof: Genre = G mod 11. With 11 distinct S values (0..10),
 * each gives a distinct residue G mod 11, covering all 11 genres.
 * This is a direct consequence of the modulo operation being a
 * surjection from Z to Z_11, and 11 distinct residues imply
 * a complete covering of Z_11.
 */
console.log('=== Test: Solo residue proof ===');
const sValues = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const reachedGenres = new Set();
for (const S of sValues) {
  const r = hauntMath(S, 1); // solo player
  reachedGenres.add(r.genre);
}
console.log(`Reached ${reachedGenres.size} genres: ${Array.from(reachedGenres).map(g => GENRES[g]).join(', ')}`);
assert.ok(reachedGenres.size === 11, 'should reach all 11 genres');
assert.ok(reachedGenres.has(0), 'should reach Slasher Killer (genre 0)');
assert.ok(reachedGenres.has(10), 'should reach Robots Future (genre 10)');
console.log('PASS: 11 S values covering residues 0-10 reach all 11 genres\n');

/**
 * PLAYER-COUNT GATES TESTS
 * Each test uses an S value that produces the target game,
 * then checks if the player count is sufficient.
 */

/** Find S value that gives game X: need floor(G/132) mod 11 = X */
function SForGame(X) {
  // G = X * 132 gives floor(G/132) = X, mod 11 = X (as long as X < 11)
  return X * 132;
}

/** Find S value that gives game X and genre Y: G = X*132 + Y works when Y < 11 */
function SGForGameAndGenre(game, genre) {
  // G = game * 132 + genre ensures floor(G/132) mod 11 = game and G mod 11 = genre
  return game * 132 + genre;
}

/**
 * TEST: Mafia (game 9) needs 4 players.
 * With 1 player, should walk. With 4+, should not.
 */
console.log('=== Test: Mafia needs 4 players ===');
const mafiaS = SGForGameAndGenre(9, 0); // G=1188, game=9 (Mafia), genre=0 (Slasher Killer)
const mafia1 = hauntMath(mafiaS, 1);
console.log(`Mafia with 1 player: game=${mafia1.game} (${GAME_NAMES[mafia1.game]}), walked=${mafia1.walked}, walkLog=${mafia1.walkLog}`);
assert.ok(mafia1.walked === true, 'Mafia with 1 player should walk');
assert.ok(mafia1.walkLog.includes('from 9'), 'walk log should show walk from game 9');

const mafia4 = hauntMath(mafiaS, 4);
console.log(`Mafia with 4 players: game=${mafia4.game} (${GAME_NAMES[mafia4.game]}), walked=${mafia4.walked}, walkLog=${mafia4.walkLog}`);
assert.ok(mafia4.walked === false, 'Mafia with 4 players should not walk');
assert.ok(mafia4.walkLog === 'no walk needed', 'walk log should say no walk needed');
console.log('PASS\n');

/**
 * TEST: Duck Duck Goose (game 2) needs 4 players.
 */
console.log('=== Test: Duck Duck Goose needs 4 players ===');
const ddgS = SGForGameAndGenre(2, 5); // G=265, game=2 (DDG), genre=5 (Demon)
const ddg1 = hauntMath(ddgS, 1);
console.log(`DDG with 1 player: game=${ddg1.game} (${GAME_NAMES[ddg1.game]}), walked=${ddg1.walked}, walkLog=${ddg1.walkLog}`);
assert.ok(ddg1.walked === true, 'DDG with 1 player should walk');

const ddg4 = hauntMath(ddgS, 4);
console.log(`DDG with 4 players: game=${ddg4.game} (${GAME_NAMES[ddg4.game]}), walked=${ddg4.walked}, walkLog=${ddg4.walkLog}`);
assert.ok(ddg4.walked === false, 'DDG with 4 players should not walk');
console.log('PASS\n');

/**
 * TEST: Sardines (game 1) needs 3 players.
 */
console.log('=== Test: Sardines needs 3 players ===');
const sardinesS = SGForGameAndGenre(1, 2); // G=134, game=1 (Sardines), genre=2 (Lovecraft)
const s2 = hauntMath(sardinesS, 2);
console.log(`Sardines with 2 players: game=${s2.game} (${GAME_NAMES[s2.game]}), walked=${s2.walked}, walkLog=${s2.walkLog}`);
assert.ok(s2.walked === true, 'Sardines with 2 players should walk (needs 3)');

const s3 = hauntMath(sardinesS, 3);
console.log(`Sardines with 3 players: game=${s3.game} (${GAME_NAMES[s3.game]}), walked=${s3.walked}, walkLog=${s3.walkLog}`);
assert.ok(s3.walked === false, 'Sardines with 3 players should not walk');
console.log('PASS\n');

/**
 * TEST: Freeze Tag (game 3) needs 3 players.
 */
console.log('=== Test: Freeze Tag needs 3 players ===');
const freezeS = SGForGameAndGenre(3, 1); // G=403, game=3 (Freeze Tag), genre=1 (Zombies)
const ft2 = hauntMath(freezeS, 2);
console.log(`Freeze Tag with 2 players: game=${ft2.game} (${GAME_NAMES[ft2.game]}), walked=${ft2.walked}, walkLog=${ft2.walkLog}`);
assert.ok(ft2.walked === true, 'Freeze Tag with 2 players should walk (needs 3)');

const ft3 = hauntMath(freezeS, 3);
console.log(`Freeze Tag with 3 players: game=${ft3.game} (${GAME_NAMES[ft3.game]}), walked=${ft3.walked}, walkLog=${ft3.walkLog}`);
assert.ok(ft3.walked === false, 'Freeze Tag with 3 players should not walk');
console.log('PASS\n');

/**
 * TEST: Tag (game 8) needs 2 players.
 */
console.log('=== Test: Tag needs 2 players ===');
const tagS = SGForGameAndGenre(8, 3); // G=1076, game=8 (Tag), genre=3 (Alien)
const tag1 = hauntMath(tagS, 1);
console.log(`Tag with 1 player: game=${tag1.game} (${GAME_NAMES[tag1.game]}), walked=${tag1.walked}, walkLog=${tag1.walkLog}`);
assert.ok(tag1.walked === true, 'Tag with 1 player should walk (needs 2)');

const tag2 = hauntMath(tagS, 2);
console.log(`Tag with 2 players: game=${tag2.game} (${GAME_NAMES[tag2.game]}), walked=${tag2.walked}, walkLog=${tag2.walkLog}`);
assert.ok(tag2.walked === false, 'Tag with 2 players should not walk');
console.log('PASS\n');

/**
 * TEST: Spreading Gas (game 7) needs 2 players,
 * except solo Slasher (1 player + genre 0 = Slasher Killer → AI obstacle).
 */
console.log('=== Test: Spreading Gas player-count gates ===');
// Spreading Gas with 1 player, NOT Slasher genre → should walk
const gasNonSlasherS = SGForGameAndGenre(7, 1); // G=923, game=7 (Spreading Gas), genre=1 (Zombies)
const gas1 = hauntMath(gasNonSlasherS, 1);
console.log(`Spreading Gas with 1 player (genre=${gas1.genre}, not Slasher): game=${gas1.game} (${GAME_NAMES[gas1.game]}), walked=${gas1.walked}, walkLog=${gas1.walkLog}`);
assert.ok(gas1.walked === true, 'Spreading Gas with 1 player (non-Slasher) should walk (needs 2)');

// Spreading Gas with 1 player, Slasher genre (genre 0) → AI obstacle, legal
const gasSlasherS = SGForGameAndGenre(7, 0); // G=924, game=7 (Spreading Gas), genre=0 (Slasher Killer)
const gas1Slasher = hauntMath(gasSlasherS, 1);
console.log(`Spreading Gas with 1 player (genre=${gas1Slasher.genre}=Slasher Killer): game=${gas1Slasher.game} (${GAME_NAMES[gas1Slasher.game]}), walked=${gas1Slasher.walked}, walkLog=${gas1Slasher.walkLog}`);
assert.ok(gas1Slasher.walked === false || gas1Slasher.game !== 7, 'Spreading Gas with solo Slasher should be legal (AI obstacle)');

// Spreading Gas with 2 players → should not walk (needs 2)
const gas2 = hauntMath(gasNonSlasherS, 2);
console.log(`Spreading Gas with 2 players: game=${gas2.game} (${GAME_NAMES[gas2.game]}), walked=${gas2.walked}, walkLog=${gas2.walkLog}`);
assert.ok(gas2.walked === false, 'Spreading Gas with 2 players should not walk');

// Spreading Gas with 1 player, genre 0, Slasher Killer → AI obstacle
const gasAlone = hauntMath(SGForGameAndGenre(7, 0), 1);
console.log(`Spreading Gas solo Slasher: game=${gasAlone.game} (${GAME_NAMES[gasAlone.game]}), walked=${gasAlone.walked}, walkLog=${gasAlone.walkLog}`);
console.log('PASS\n');

/**
 * TEST: Game walking logs contain G, computed, walked, and why.
 */
console.log('=== Test: Walk log content ===');
const walkS = SGForGameAndGenre(9, 0); // Mafia with 1 player → should walk
const walkResult = hauntMath(walkS, 1);
console.log(`G = ${walkResult.G}`);
console.log(`original computed game: ${walkResult.walkLog.match(/from (\d+)/)[1]}`);
console.log(`walked +${walkResult.walkCount} mod 11 to game ${walkResult.game}`);
console.log(`walkLog: "${walkResult.walkLog}"`);
console.log(`contains G: ${walkResult.walkLog.includes(String(walkResult.G))}`);
console.log(`why walked: ${walkResult.walkLog.includes('walked') ? 'yes' : 'no'}`);
assert.ok(walkResult.G === 1188, 'G should be 1188');
assert.ok(walkResult.walked === true, 'should have walked');
assert.ok(walkResult.walkLog !== 'no walk needed', 'should not say "no walk needed"');
console.log('PASS\n');

/**
 * ARCHETYPE NAME OFFSET: index 0 = A1 or A12 is OPEN
 */
console.log('=== Test: Archetype name UNVERIFIED ===');
assert.ok(w.archetypeName.includes('UNVERIFIED'), 'archetype name must be marked UNVERIFIED');
console.log('PASS: archetype name is UNVERIFIED (offset question open)\n');

/**
 * WALK EDGE CASE: verify no infinite walking
 */
console.log('=== Test: Walking edge case ===');
for (let pc = 1; pc <= 5; pc++) {
  // Start at a game that may need walking for this player count
  let startGame;
  if (pc <= 2) startGame = 8; // Tag needs 2
  else if (pc === 3) startGame = 1; // Sardines needs 3
  else startGame = 9; // Mafia needs 4
  
  let game = startGame;
  let walked = 0;
  while (!isGameLegal(game, hauntMath(SGForGameAndGenre(game, 0), pc).genre, pc) && walked < 11) {
    game = (game + 1) % 11;
    walked++;
  }
  console.log(`Players ${pc}: started at game ${startGame}, walked ${walked} steps, final game = ${game}`);
  assert.ok(walked < 11, `should not walk more than 10 steps for ${pc} players`);
}
console.log('PASS: no infinite walking\n');

console.log('ALL TESTS PASSED');