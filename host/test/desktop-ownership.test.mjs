import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
const dist=process.env.HAUNT_TEST_DIST || fileURLToPath(new URL('../dist/',import.meta.url));
const moduleURL=name=>pathToFileURL(resolve(dist,name+'.js')).href;
function child(cwd,body,setup='') {
  const source=`
    import assert from 'node:assert/strict';
    import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
    import {createHash} from 'node:crypto';
    import {createRequire} from 'node:module';
    const Database=createRequire(${JSON.stringify(moduleURL('database'))})('better-sqlite3');
    ${setup}
    const db=await import(${JSON.stringify(moduleURL('database'))});
    const rooms=await import(${JSON.stringify(moduleURL('rooms'))});
    const views=await import(${JSON.stringify(moduleURL('views'))});
    try { ${body} } finally { db.closeDatabase(); }
    console.log('CHILD_OK');
  `;
  assert.match(execFileSync(process.execPath,['--input-type=module','-e',source],{cwd,encoding:'utf8',timeout:10000}),/CHILD_OK/);
}
function scratch(run) {
  const directory=mkdtempSync(join(tmpdir(),'haunt-desktop-test-'));
  try {run(directory);} finally {
    assert(directory.startsWith(join(tmpdir(),'haunt-desktop-test-')));
    rmSync(directory,{recursive:true,force:true});
  }
}
test('PC controller is private and survives every guest leaving',()=>scratch(cwd=>child(cwd,`
  const r=rooms.createDesktopParty('PC host');
  assert(r.ok);
  assert.match(r.controllerId,/^[0-9a-f]{8}-[0-9a-f-]{27}$/i);
  assert.equal(r.room.hostKind,'desktop');
  assert.equal(r.room.hostId,r.controllerId);
  assert.deepEqual(r.room.players,[]);
  assert.equal(rooms.authenticateDesktopController(r.partyId,r.controllerToken),r.controllerId);
  assert.equal(rooms.authenticateDesktopController(r.partyId,'wrong'),null);
  const controller=db.getDesktopController(r.partyId);
  assert.equal(controller.tokenHash,createHash('sha256').update(r.controllerToken).digest('hex'));
  const snapshot=JSON.stringify(views.createRoomStateSnapshot(r.room));
  assert(!snapshot.includes(r.controllerToken));assert(!snapshot.includes(controller.tokenHash));
  const a=rooms.joinParty({partyId:r.partyId,playerName:'Phone',frontCameraOptIn:false});
  const b=rooms.joinParty({partyId:r.partyId,playerName:'PC player',frontCameraOptIn:false});
  assert(a.ok && b.ok);
  assert(rooms.leaveParty(r.partyId,a.playerId,a.token));
  assert.equal(rooms.getParty(r.partyId).hostId,r.controllerId);
  assert(rooms.getParty(r.partyId).players.every(p=>!p.isHost));
  assert(rooms.leaveParty(r.partyId,b.playerId,b.token));
  assert.equal(rooms.getParty(r.partyId).hostId,r.controllerId);
  assert.equal(rooms.getParty(r.partyId).players.length,0);
`)));
test('fresh process restores PC owner, phase and map and clears stale guests',()=>scratch(cwd=>{
  child(cwd,`
    const r=rooms.createDesktopParty('Restart test');
    assert(rooms.joinParty({partyId:r.partyId,playerName:'Stale phone',frontCameraOptIn:false}).ok);
    rooms.setPartyAnchorMap(r.partyId,{version:7,anchors:[]});rooms.setPartyPhase(r.partyId,'ended');
    writeFileSync('session.json',JSON.stringify({partyId:r.partyId,controllerId:r.controllerId,controllerToken:r.controllerToken,createdAt:r.room.createdAt}));
  `);
  child(cwd,`
    const s=JSON.parse(readFileSync('session.json','utf8')),r=rooms.getParty(s.partyId);
    assert(r);assert.equal(r.hostId,s.controllerId);assert.equal(r.hostKind,'desktop');
    assert.equal(r.createdAt,s.createdAt);assert.equal(r.phase,'ended');assert.equal(r.anchorMapVersion,7);
    assert.deepEqual(r.anchorMap,{version:7,anchors:[]});assert.deepEqual(r.players,[]);
    assert.deepEqual(db.getPlayers(s.partyId),[]);
    assert.equal(rooms.authenticateDesktopController(s.partyId,s.controllerToken),s.controllerId);
  `);
}));
test('legacy schema gains desktop ownership without losing stored room data',()=>scratch(cwd=>child(cwd,`
  const raw=new Database(db.getDatabasePath());
  try {
    assert(raw.prepare('PRAGMA table_info(rooms)').all().some(c=>c.name==='host_kind'));
    assert.equal(raw.prepare("SELECT host_kind FROM rooms WHERE id='MIGR01'").get().host_kind,'desktop');
  } finally {raw.close();}
  assert.equal(rooms.getParty('MIGR01').hostId,'00000000-0000-4000-8000-000000000001');
  assert.equal(rooms.getParty('MIGR01').createdAt,1234);
  assert.equal(rooms.authenticateDesktopController('MIGR01','test-token'),'00000000-0000-4000-8000-000000000001');
`, `
  mkdirSync('data',{recursive:true});const raw=new Database('data/ar-party-horror.db');
  raw.exec("CREATE TABLE rooms(id TEXT PRIMARY KEY,host_id TEXT NOT NULL,phase TEXT NOT NULL,anchor_map_version INTEGER NOT NULL,anchor_map_json TEXT,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL); CREATE TABLE desktop_controllers(controller_id TEXT PRIMARY KEY,party_id TEXT NOT NULL,token_hash TEXT NOT NULL,created_at INTEGER NOT NULL)");
  raw.prepare("INSERT INTO rooms VALUES ('MIGR01','00000000-0000-4000-8000-000000000001','lobby',0,NULL,1234,1234)").run();
  raw.prepare("INSERT INTO desktop_controllers VALUES ('00000000-0000-4000-8000-000000000001','MIGR01',?,1234)").run(createHash('sha256').update('test-token').digest('hex'));
  raw.close();
`)));
