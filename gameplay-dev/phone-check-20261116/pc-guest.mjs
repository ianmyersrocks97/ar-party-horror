import { writeFileSync, appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const room = process.argv[2];
if (!/^[A-Z0-9]{6}$/.test(room ?? '')) throw new Error('Pass the six-character test room code');
const directory = dirname(fileURLToPath(import.meta.url));
const statePath = join(directory, `pc-guest-${room}.json`);
const eventPath = join(directory, `pc-guest-${room}.jsonl`);
const state = { pid: process.pid, room, name: 'PC Test Guest', url: 'http://192.168.0.7:3000', connected: false, joined: false, ready: false, phase: null, physicalGuest: false, startedAtUtc: new Date().toISOString() };
let identity;
let sentJoin = false;
let finishing = false;
function record(event, details = {}) {
  state.updatedAtUtc = new Date().toISOString();
  writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n');
  const row = JSON.stringify({ utc: state.updatedAtUtc, event, ...details });
  appendFileSync(eventPath, row + '\n');
  console.log(row);
}
const socket = new WebSocket('ws://192.168.0.7:3000/socket.io/?EIO=4&transport=websocket');
const setupTimeout = setTimeout(() => finish('setup_timeout', 1), 12000);
// A bounded manual test session, with no reconnect or autonomous gameplay.
const sessionTimeout = setTimeout(() => finish('session_expired'), 2 * 60 * 60 * 1000);
function send(name, payload) { socket.send('42' + JSON.stringify([name, payload])); }
function finish(reason, code = 0) {
  if (finishing) return;
  finishing = true;
  clearTimeout(setupTimeout);
  clearTimeout(sessionTimeout);
  state.status = reason;
  process.exitCode = code;
  record(reason);
  socket.close();
}
socket.addEventListener('message', ({ data }) => {
  try {
    const packet = String(data);
    if (packet.startsWith('0')) { socket.send('40'); return; }
    if (packet === '2') { socket.send('3'); return; }
    if (packet.startsWith('40') && !sentJoin) {
      sentJoin = true;
      state.connected = true;
      record('connected');
      send('join', { partyId: room, playerName: state.name, frontCameraOptIn: false });
      return;
    }
    if (!packet.startsWith('42')) return;
    const [name, payload] = JSON.parse(packet.slice(2));
    if (name === 'joined') {
      if (!payload.ok) { state.error = payload.error; finish('join_failed', 1); return; }
      identity = { playerId: payload.playerId, token: payload.token };
      state.joined = true;
      state.phase = payload.room?.phase ?? null;
      state.playerCount = payload.room?.players?.length;
      record('joined', { phase: state.phase, playerCount: state.playerCount });
      send('ready', { ...identity, ready: true });
    } else if (name === 'readyUpdate' && payload.playerId === identity?.playerId) {
      if (payload.error) { state.error = payload.error; finish('ready_failed', 1); return; }
      state.ready = payload.ready;
      state.allReady = payload.allReady;
      clearTimeout(setupTimeout);
      record('ready_acknowledged', { ready: state.ready, allReady: state.allReady });
    } else if (name === 'phaseChanged') {
      state.phase = payload.to;
      record('phase_changed', { phase: state.phase });
      if (state.phase === 'ended') finish('room_ended');
    } else if (name === 'roomState') {
      state.phase = payload.phase;
      state.playerCount = payload.players?.length;
      record('room_state', { phase: state.phase, playerCount: state.playerCount });
      if (state.phase === 'ended') finish('room_ended');
    } else if (name === 'allStop') {
      finish('all_stop_received');
    } else if (name === 'error') {
      state.error = payload?.code ?? 'server_error';
      finish('server_error', 1);
    }
  } catch (error) {
    state.error = error.message;
    finish('protocol_error', 1);
  }
});
socket.addEventListener('error', () => { state.error = 'WebSocket connection error'; finish('connection_error', 1); });
socket.addEventListener('close', () => {
  clearTimeout(setupTimeout);
  clearTimeout(sessionTimeout);
  state.connected = false;
  if (!finishing) { state.status = 'disconnected'; process.exitCode = 1; }
  record('disconnected');
});
process.on('SIGINT', () => finish('test_guest_closed'));
process.on('SIGTERM', () => finish('test_guest_closed'));
record('starting');
