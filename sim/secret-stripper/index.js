'use strict';

function strip(players, viewerId) {
  return players.map((player) => {
    const { id, downed, ...privateFields } = player;
    if (player.id === viewerId) {
      return player;
    }
    const filtered = {};
    for (const key of Object.keys(privateFields)) {
      if (!['sanity', 'inventory', 'belief', 'profession', 'card', 'heldMoney'].includes(key)) {
        filtered[key] = privateFields[key];
      }
    }
    return { id, downed, ...filtered };
  });
}

module.exports = { strip };