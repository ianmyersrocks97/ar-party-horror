import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const Database = createRequire(import.meta.url)('better-sqlite3');
const server = new URL('../dist/server.js', import.meta.url);
for (const haunt of ['werewolf', 'scarecrow']) {
  test(`Case File launcher: ${haunt} enters its own lobby and drains one backup on shutdown`, () => {
    const cwd = mkdtempSync(join(tmpdir(), 'haunt-case-server-'));
    try {
      const script = `
        import { once } from 'node:events';
        import assert from 'node:assert/strict';
        const { httpServer, unifiedHaunt } = await import(${JSON.stringify(server.href)});
        if (!httpServer.listening) await once(httpServer, 'listening');
        const base = 'http://127.0.0.1:' + httpServer.address().port;
        assert.equal((await fetch(base + '/host')).status, 200);
        assert.equal((await fetch(base + '/api/unified/status')).status, 401);
        const status = await fetch(base + '/api/unified/status', {
          headers: { Authorization: 'Bearer ' + unifiedHaunt.adminToken }
        });
        assert.equal((await status.json()).hauntType, process.env.HAUNT_INVESTIGATION);
        process.emit('SIGTERM');
        process.emit('SIGTERM');
      `;
      execFileSync(process.execPath, ['--input-type=module', '-e', script], {
        cwd, timeout: 15000,
        env: { ...process.env, PORT: '0', HOST: '127.0.0.1', HAUNT_DISABLE_DISCOVERY: '1',
          HAUNT_INVESTIGATION: haunt, HAUNT_MOTIONBRICKS: '0' },
      });
      const dir = join(cwd, 'data', 'backups');
      const files = readdirSync(dir);
      assert.equal(files.length, 1);
      const backup = new Database(join(dir, files[0]), { readonly: true });
      try {
        assert.equal(backup.pragma('quick_check', { simple: true }), 'ok');
        assert.equal(backup.prepare('SELECT COUNT(*) FROM rooms').pluck().get(), 0);
      } finally { backup.close(); }
    } finally { rmSync(cwd, { recursive: true, force: true }); }
  });
}
