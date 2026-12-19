'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {layouts,clone}=require('../contract.cjs'),S=require('./storage.cjs');
test('separate per-room item layouts Save/Reload, revision pinning, frame and fixture validation are atomic',()=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'content-layout-'));try{for(const room of layouts){let doc=S.readLayout(root,room.roomId,room);assert.equal(doc.instances.length,110);const base=clone(doc);base.instances[0].nodeRole='hall-fork';base.instances[0].offsetMeters=[.02,.15,.25];doc=S.saveLayout(root,room.roomId,base,room);assert.equal(doc.revision,1);assert.equal(S.readLayout(root,room.roomId,room).instances[0].nodeRole,'hall-fork');const file=path.join(root,'content',room.roomId+'.json'),saved=fs.readFileSync(file,'utf8');const invalid=[{...clone(doc),frameId:'bad'},{...clone(doc),instances:doc.instances.slice(1)},{...clone(doc),instances:[...doc.instances,doc.instances[0]]},{...clone(doc),instances:doc.instances.map((x,i)=>i?x:{...x,offsetMeters:[NaN,0,0]})},{...clone(doc),instances:doc.instances.map((x,i)=>i?x:{...x,offsetMeters:[2,0,0]})},{...clone(doc),instances:doc.instances.map((x,i)=>i?x:{...x,nodeRole:'stairwell'})}];for(const bad of invalid){assert.throws(()=>S.saveLayout(root,room.roomId,bad,room));assert.equal(fs.readFileSync(file,'utf8'),saved);}const collision=clone(doc);collision.instances[0].nodeRole=room.roomId==='minotaur-room-a'?'spine':'tribute-door';collision.instances[0].offsetMeters=room.roomId==='minotaur-room-a'?[-.3,0,-.3]:[.5,0,-1];assert.throws(()=>S.saveLayout(root,room.roomId,collision,room),/collides/);assert.equal(fs.readFileSync(file,'utf8'),saved);assert.throws(()=>S.saveLayout(root,room.roomId,{...doc,revision:0},room),/conflict/);assert.throws(()=>S.validate({...doc,roomRevision:doc.roomRevision+1},room),/revision changed/);}assert.ok(fs.existsSync(path.join(root,'content','minotaur-room-a.json')));assert.ok(fs.existsSync(path.join(root,'content','minotaur-room-b.json')));}finally{fs.rmSync(root,{recursive:true,force:true})}});
test('malformed persisted item data is not silently replaced with defaults',()=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'content-corrupt-'));try{const file=path.join(root,'content','minotaur-room-a.json');fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,'{corrupt');assert.throws(()=>S.readLayout(root,'minotaur-room-a',layouts[0]));}finally{fs.rmSync(root,{recursive:true,force:true})}});

for(const previousCount of [46,66])test(`${previousCount}-instance saved layouts migrate without changing saved bytes, revision, or existing placements`,()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'content-second-roster-'));
  try{for(const room of layouts){
    const legacy=S.fixture(room);legacy.instances=legacy.instances.slice(0,previousCount);legacy.revision=7;
    legacy.instances[0].nodeRole='hall-fork';legacy.instances[0].offsetMeters=[.02,.15,.25];
    const file=path.join(root,'content',room.roomId+'.json');fs.mkdirSync(path.dirname(file),{recursive:true});
    const bytes=JSON.stringify(legacy,null,2);fs.writeFileSync(file,bytes);
    const migrated=S.readLayout(root,room.roomId,room);
    assert.equal(migrated.instances.length,110);assert.equal(migrated.revision,7);
    assert.deepEqual(migrated.instances.slice(0,previousCount),legacy.instances);assert.equal(fs.readFileSync(file,'utf8'),bytes);
    const saved=S.saveLayout(root,room.roomId,migrated,room);assert.equal(saved.revision,8);
    assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).instances.length,110);
  }}finally{fs.rmSync(root,{recursive:true,force:true});}
});
