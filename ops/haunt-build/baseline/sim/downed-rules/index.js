'use strict';

function evaluateParty(players, { phase, hauntLose }) {
  const dead = phase === 'haunt' && (players.every(p => p.health === 0) || hauntLose);

  const resultPlayers = players.map(p => {
    const downed = p.health === 0;
    const panicked = p.sanity === 0;
    const canMove = !downed;
    const canAttack = !downed;
    const canUseItems = !downed;
    const hitPenalty = panicked ? { value: 20, status: 'DRAFT' } : null;
    const side = dead ? 'haunt' : 'player';

    return {
      id: p.id,
      health: p.health,
      sanity: p.sanity,
      downed,
      panicked,
      canMove,
      canAttack,
      canUseItems,
      hitPenalty,
      side
    };
  });

  return { dead, players: resultPlayers };
}

function revive(player) {
  if (player.health === 0) {
    return {
      changed: true,
      id: player.id,
      health: 50,
      sanity: player.sanity,
      status: 'DRAFT'
    };
  }
  return { changed: false };
}

module.exports = { evaluateParty, revive };
