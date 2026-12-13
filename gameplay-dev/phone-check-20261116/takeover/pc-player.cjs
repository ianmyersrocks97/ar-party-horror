const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const Database = require('D:/AR-Party-Horror/host/node_modules/better-sqlite3');

const HOST = 'http://192.168.0.7:3000';
const PORT = 3220;
const db = new Database('C:/Users/ianmy/AppData/Local/Temp/haunt-phone-test-v4-20261115/data/ar-party-horror.db', { readonly: true, fileMustExist: true });
const started = Date.now();
const events = [];
const state = {
  name: 'PC Test Guest', host: HOST, connected: false, joined: false, ready: false,
  room: null, phase: null, players: [], anchorTypes: [], anchorVersion: 0,
  autoJoin: true, expectedPhoneName: 'ian', status: 'Connecting to house host',
  startedAt: new Date(started).toISOString(), lastHeartbeat: null, allStop: null,
  physicalARPlayer: false,
};
let socket, identity, joining = false, connectionTimeout, armedAt = started;
let shuttingDown = false;
const attempted = new Set();
function record(event, details = {}) {
  events.unshift({ at: new Date().toISOString(), event, ...details });
  events.length = Math.min(events.length, 150);
  fs.appendFileSync(path.join(__dirname, 'events.jsonl'), JSON.stringify(events[0]) + '\n');
  save();
}
function save() {
  fs.writeFileSync(path.join(__dirname, 'state.json'), JSON.stringify({ ...state, events }, null, 2) + '\n');
}
function send(event, data) {
  if (!socket || socket.readyState !== WebSocket.OPEN || !state.connected) throw new Error('House host is disconnected');
  socket.send('42' + JSON.stringify([event, data]));
}
function roomState(room) {
  if (!room) return;
  state.room = room.id || state.room;
  state.phase = room.phase;
  state.players = (room.players || []).map(p => ({ id: p.id, name: p.name, isHost: p.isHost }));
  if (room.anchorMap) anchors(room.anchorMap);
}
function anchors(map) {
  state.anchorTypes = (map.anchors || []).map(a => a.type);
  state.anchorVersion = map.version;
}
function connect() {
  clearTimeout(connectionTimeout);
  state.connected = false;
  state.status = 'Connecting to house host';
  socket = new WebSocket(HOST.replace('http:', 'ws:') + '/socket.io/?EIO=4&transport=websocket');
  connectionTimeout = setTimeout(() => {
    if (!state.connected) { state.status = 'House host connection timed out'; state.autoJoin = false; record('connection_timeout'); socket.close(); }
  }, 12000);
  socket.addEventListener('message', ({ data }) => {
    try {
      const packet = String(data);
      if (packet.startsWith('0')) { socket.send('40'); return; }
      if (packet === '2') { socket.send('3'); state.lastHeartbeat = new Date().toISOString(); save(); return; }
      if (packet.startsWith('40')) {
        clearTimeout(connectionTimeout);
        state.connected = true;
        state.status = 'Waiting for Ian to CREATE ROOM on the phone';
        record('connected');
        return;
      }
      if (!packet.startsWith('42')) return;
      const [event, p] = JSON.parse(packet.slice(2));
      if (event === 'joined') {
        joining = false;
        if (!p.ok) { state.status = 'Join failed: ' + p.error; record('join_failed', { error: p.error }); return; }
        identity = { playerId: p.playerId, token: p.token };
        state.joined = true;
        state.autoJoin = false;
        roomState(p.room);
        state.status = 'Joined; sending READY';
        record('joined', { room: state.room, players: state.players.length });
        send('ready', { ...identity, ready: true });
      } else if (event === 'readyUpdate') {
        if (p.playerId === identity?.playerId) state.ready = !p.error && p.ready;
        state.status = p.error ? 'Ready failed: ' + p.error : (state.ready ? 'PC guest READY; phone should enter SCAN' : state.status);
        record('ready_update', { ready: state.ready, allReady: p.allReady, error: p.error });
      } else if (event === 'roomState') {
        roomState(p);
        record('room_state', { phase: state.phase, players: state.players.length });
      } else if (event === 'phaseChanged') {
        state.phase = p.to;
        state.status = p.to === 'ended' ? 'Room ENDED' : 'Room phase: ' + p.to.toUpperCase();
        record('phase_changed', { from: p.from, to: p.to });
      } else if (event === 'anchorMapUpdate') {
        anchors(p);
        record('anchor_map', { types: state.anchorTypes, version: state.anchorVersion });
      } else if (event === 'allStop') {
        state.phase = 'ended';
        state.autoJoin = false;
        state.allStop = { receivedAt: new Date().toISOString(), reason: p.reason, triggeredBy: p.triggeredBy };
        state.status = 'ALL STOP received; room ended';
        record('all_stop', state.allStop);
      } else if (event === 'error') {
        joining = false;
        state.status = 'Server error: ' + (p.code || p.message);
        record('server_error', { code: p.code, message: p.message });
      }
    } catch (e) { state.status = e.message; record('protocol_error', { message: e.message }); }
  });
  socket.addEventListener('close', () => {
    clearTimeout(connectionTimeout);
    state.connected = false;
    state.joined = false;
    state.ready = false;
    joining = false;
    identity = null;
    state.autoJoin = false;
    state.status = shuttingDown ? 'PC guest closed' : 'Disconnected; re-arm the guest to reconnect';
    record('disconnected');
  });
  socket.addEventListener('error', () => { state.status = 'WebSocket connection error'; record('connection_error'); });
}
function join(code) {
  if (!/^[A-Z0-9]{6}$/.test(code)) throw new Error('Use the six-character room code');
  if (state.joined || joining) throw new Error('PC guest already joined or joining');
  joining = true;
  attempted.add(code);
  state.status = 'Joining room ' + code;
  send('join', { partyId: code, playerName: state.name, frontCameraOptIn: false });
  record('join_sent', { room: code });
}
// Discover only Ian's room in the known house-test database. No game DB writes.
// The guest uses the same join and ready messages as the APK; it never supplies anchors.
const discover = setInterval(() => {
  if (!state.autoJoin || !state.connected || state.joined || joining) return;
  if (Date.now() - armedAt > 30 * 60 * 1000) {
    state.autoJoin = false; state.status = 'Auto-join expired; re-arm when ready'; record('auto_join_expired'); return;
  }
  try {
    const candidates = db.prepare("SELECT r.id FROM rooms r JOIN players p ON p.id=r.host_id AND p.room_id=r.id WHERE r.phase='lobby' AND p.is_host=1 AND lower(p.name)=? ORDER BY r.created_at DESC LIMIT 5").all(state.expectedPhoneName.toLowerCase());
    const candidate = candidates.find(r => !attempted.has(r.id));
    if (candidate) join(candidate.id);
  } catch (e) { state.status = 'Room discovery error: ' + e.message; record('discovery_error', { message: e.message }); }
}, 1000);

const html = fs.readFileSync(path.join(__dirname, 'pc-player.html'));
const server = http.createServer(async (req, res) => {
  const localOrigin = 'http://127.0.0.1:' + PORT;
  if (req.headers.host !== '127.0.0.1:' + PORT || (req.headers.origin && req.headers.origin !== localOrigin)) { res.writeHead(403); res.end('Local player only'); return; }
  res.setHeader('Cache-Control', 'no-store');
  if (req.url === '/' && req.method === 'GET') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(html); return; }
  if (req.url === '/state' && req.method === 'GET') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ ...state, events })); return; }
  if (req.method !== 'POST' || !['/ready', '/stop', '/leave', '/arm', '/join'].includes(req.url)) { res.writeHead(404); res.end(); return; }
  try {
    let body = '';
    for await (const chunk of req) { body += chunk; if (body.length > 1000) throw new Error('Request too large'); }
    const input = JSON.parse(body || '{}');
    if (req.url === '/arm') {
      if (state.joined || joining) throw new Error('Leave the current room before arming again');
      if (!state.connected) { connect(); }
      attempted.clear(); armedAt = Date.now(); state.autoJoin = true; state.status = 'Waiting for Ian to CREATE ROOM on the phone'; record('armed');
    } else if (req.url === '/join') { join(String(input.room || '').trim().toUpperCase());
    } else if (req.url === '/ready') {
      if (!identity || state.phase !== 'lobby') throw new Error('READY requires a joined lobby');
      send('ready', { ...identity, ready: true });
    } else if (req.url === '/stop') {
      if (!identity || !state.joined || state.phase === 'ended') throw new Error('Join an active room first');
      send('allStop', { reason: 'PC test player ALL STOP', triggeredBy: identity.playerId, timestamp: Date.now() });
      record('all_stop_sent');
    } else if (req.url === '/leave') {
      state.autoJoin = false;
      if (state.joined && identity) send('leave', identity);
      identity = null; joining = false; state.joined = false; state.ready = false; state.room = null; state.phase = null;
      state.players = []; state.anchorTypes = []; state.anchorVersion = 0; state.allStop = null;
      state.status = 'PC guest left. Re-arm for a new room.'; record('left');
    }
    res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ ok: true }));
  } catch (e) { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: e.message })); }
});
server.listen(PORT, '127.0.0.1', () => { record('pc_player_opened', { url: 'http://127.0.0.1:' + PORT }); connect(); });
function close() { shuttingDown = true; state.autoJoin = false; clearInterval(discover); clearTimeout(connectionTimeout); socket?.close(); server.close(); db.close(); setTimeout(() => process.exit(), 200).unref(); }
process.on('SIGINT', close); process.on('SIGTERM', close);
setTimeout(close, 2 * 60 * 60 * 1000).unref();
