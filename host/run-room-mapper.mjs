// Dedicated local app: reuse Haunt's capture flow with the Apache reconstruction backend.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';

const hostDir = dirname(fileURLToPath(import.meta.url));
const appRoot = dirname(hostDir);
const runtime = join(hostDir, '.room-mapper');
const port = process.env.HAUNT_MAPPER_PORT || '61469';
const url = 'http://localhost:' + port + '/map';
if (process.env.HAUNT_RECON_BACKEND && process.env.HAUNT_RECON_BACKEND !== 'mapanything-apache') {
  throw new Error('This mapper enables only mapanything-apache. The room-splat MASt3R dependency has a noncommercial license.');
}
function openApp() {
  console.log('Room Mapper: ' + url);
  console.log('Keep this app running. Scan its upload QR with your phone on the same Wi-Fi.');
  if (!process.env.HAUNT_MAPPER_NO_OPEN) spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}
try {
  const response = await fetch('http://127.0.0.1:' + port + '/api/room-mapper', { signal: AbortSignal.timeout(1000) });
  if (response.ok && (await response.json()).app === 'haunt-room-mapper') { openApp(); process.exit(0); }
} catch { /* Start the app below. */ }

function run(script, args, cwd) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd, stdio: 'inherit', windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Room Mapper setup failed. See the error above.');
}
mkdirSync(runtime, { recursive: true });
const lock = readFileSync(join(hostDir, 'package-lock.json'));
const digest = createHash('sha256').update(lock).digest('hex');
const stamp = join(runtime, 'installed-lock.sha256');
if (!existsSync(stamp) || readFileSync(stamp, 'utf8') !== digest || !existsSync(join(runtime, 'node_modules', 'better-sqlite3', 'package.json'))) {
  copyFileSync(join(hostDir, 'package.json'), join(runtime, 'package.json'));
  copyFileSync(join(hostDir, 'package-lock.json'), join(runtime, 'package-lock.json'));
  run(join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'), ['ci', '--omit=dev', '--no-audit', '--no-fund'], runtime);
  writeFileSync(stamp, digest);
}
run(join(hostDir, 'node_modules', 'typescript', 'bin', 'tsc'), ['--outDir', join(runtime, 'dist')], hostDir);

const data = process.env.HAUNT_MAPPER_DATA || join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'Haunt', 'RoomMapper');
mkdirSync(data, { recursive: true });
process.chdir(data);
Object.assign(process.env, {
  PORT: port, HOST: '0.0.0.0', HAUNT_APP_ROOT: appRoot,
  HAUNT_RECON_PYTHON: process.env.HAUNT_RECON_PYTHON || join(appRoot, 'reconstruction', '.venv', 'Scripts', 'python.exe'),
  HAUNT_RECON_CHECKPOINT: process.env.HAUNT_RECON_CHECKPOINT || join(homedir(), '.cache', 'haunt', 'map-anything-apache'),
  HAUNT_RECON_ENCODER: process.env.HAUNT_RECON_ENCODER || join(homedir(), '.cache', 'haunt', 'dinov2-source'),
  HAUNT_RECON_BACKEND: process.env.HAUNT_RECON_BACKEND || 'mapanything-apache',
  HAUNT_RECON_PIPELINE: process.env.HAUNT_RECON_PIPELINE || 'full-pass-sfm-tsdf',
  HAUNT_MAP_OUTPUT_ROOT: process.env.HAUNT_MAP_OUTPUT_ROOT || join(appRoot, 'reconstruction', 'output'),
  HAUNT_RECON_MAX_FRAMES: process.env.HAUNT_RECON_MAX_FRAMES || '12',
});
const { httpServer } = await import(pathToFileURL(join(runtime, 'dist', 'server.js')).href);
if (!httpServer.listening) await once(httpServer, 'listening');
writeFileSync(join(runtime, 'running.json'), JSON.stringify({ pid: process.pid, port, dataDirectory: data, url, startedAt: new Date().toISOString() }, null, 2));
openApp();
