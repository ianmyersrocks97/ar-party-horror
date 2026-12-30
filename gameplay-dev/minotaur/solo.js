'use strict';

// Solo practice haunt on this PC: `node solo.js`, then open the printed address.
// Loopback only, one seat, in memory. Not AR, not the live party, and separate from the production host.
const { createDevServer } = require('./server.js');

const ROOMS = ['minotaur-room-a', 'minotaur-room-b'];

function createSoloServer(options = {}) {
  const roomId = options.roomId || ROOMS[Math.floor(Math.random() * ROOMS.length)];
  const seed = Number.isInteger(options.seed) ? options.seed : 1 + Math.floor(Math.random() * 100000);
  return createDevServer({
    port: options.port, tickMs: options.tickMs, haunt: { roomId, seed },
    localOnly: true, soloDrop: true, maxClients: 1, rejoinTtlMs: 0, indexFile: 'public/solo.html',
  });
}

if (require.main === module) {
  const port = Number.parseInt(process.env.PORT || '3220', 10);
  const seed = Number.parseInt(process.env.SOLO_SEED || '', 10);
  const solo = createSoloServer({ port, seed, roomId: ROOMS.includes(process.env.SOLO_ROOM) ? process.env.SOLO_ROOM : undefined });
  solo.whenReady.then(() => {
    process.stdout.write(`Haunt solo practice: open http://127.0.0.1:${solo.port}  (Ctrl+C to stop)\n`);
  }).catch((error) => {
    process.stderr.write(`could not start on port ${port}: ${error.message}\n`);
    process.exitCode = 1;
  });
  process.on('SIGINT', () => { solo.close().then(() => process.exit(0)); });
}

module.exports = { createSoloServer, ROOMS };
