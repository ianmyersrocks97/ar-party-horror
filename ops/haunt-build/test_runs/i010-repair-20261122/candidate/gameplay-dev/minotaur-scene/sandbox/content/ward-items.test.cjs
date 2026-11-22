'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const C = require('./catalog.cjs');
const W = require('./world-effects.cjs');
const I = require('./ward-items.cjs');

function rig(roomId='minotaur-room-a') {
  let now=1000; const events=[];
  const players={
    a:{id:'a',connected:true,health:100,sanity:50,nodeRole:'hall',classId:'profession-1',professionTier:1},
    b:{id:'b',connected:true,health:100,sanity:50,nodeRole:'corner-a',classId:'profession-1',professionTier:1},
    c:{id:'c',connected:true,health:100,sanity:90,nodeRole:'tribute-door',classId:'profession-1',professionTier:1}
  };
  const items=Object.fromEntries(I.DATA.items.map(row=>[`i-${row.id}`,{id:`i-${row.id}`,typeId:row.id,owner:'a',uses:row.uses,spent:false,readyAt:0}]));
  const state={id:'session-a',phaseId:'phase-1',generation:1,lifecycle:'RUNNING',scenarioId:'haunt-a',hauntId:'haunt-a',roomId,anchorIds:C.roles.slice(),players,items,monsters:{demon:{id:'demon',species:'demon',nodeRole:'tribute-door'},ghost:{id:'ghost',species:'ghost',nodeRole:'hall'},other:{id:'other',species:'minotaur',nodeRole:'spine'}},worldEffects:{statuses:[],reveals:[],wards:[],alarms:[],lastKnownNodes:{}}};
  const rt={state,room:{id:roomId,roomId,graph:{edges:[]}},now:()=>now,event:(type,actor,data={})=>events.push({type,actor,...data})};
  I.setup(rt);
  return {rt,events,setTime:n=>now=n};
}
function itemId(id){return `i-${id}`;}
function use(rt,id,target='anchor:hall'){return I.use(rt,'a',itemId(id),target);}
function curse(rt,subjectType,subjectId,extra={}){rt.state.worldEffects.statuses.push({subjectType,subjectId,type:'curse',sourceId:'D242',...extra});}
function sourceCheck(){
  const root=path.resolve(__dirname,'../../../..'), source=path.join(root,I.DATA.sourceDocument), bytes=fs.readFileSync(source);
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex').toUpperCase(),I.DATA.sourceHash);
  const rows=bytes.toString('utf8').split(/\r?\n/);
  for(const row of I.DATA.items){assert.ok(rows[row.sourceLine-1].includes(`| ${row.id} |`),`${row.id} original row line`);assert.equal(I.validateDefinition(row),true);}
  const l14=fs.readFileSync(path.join(root,I.DATA.l14OverrideDocument));
  assert.equal(crypto.createHash('sha256').update(l14).digest('hex').toUpperCase(),I.DATA.l14OverrideHash);
}

test('all 18 source rows preserve exact provenance/status and operation registry is explicit',()=>{
  sourceCheck(); assert.equal(I.DATA.items.length,18); assert.equal(I.OPS.size,14);
  assert.throws(()=>I.validateDefinition({...I.ITEMS.get('D70'),operation:'match-description'}),/Invalid ward item definition/);
  assert.equal(I.ITEMS.get('D19').reskinOf,'D02');assert.equal(I.ITEMS.get('D23').reskinOf,'D02');
  assert.match(I.DATA.sourceNotes.join(' '),/steady the room/);assert.match(I.DATA.sourceNotes.join(' '),/affliction/);assert.match(I.DATA.sourceNotes.join(' '),/mirror\/window/);
});

for(const room of ['minotaur-room-a','minotaur-room-b']) {
  test(`cleanse items remove exactly one source curse and reject wrong or empty targets in ${room}`,()=>{
    for(const id of ['D02','D19','D23']){
      const {rt}=rig(room);curse(rt,'anchor','hall');curse(rt,'anchor','hall');
      use(rt,id,'anchor:hall');assert.equal(rt.state.worldEffects.statuses.filter(x=>x.subjectType==='anchor'&&x.subjectId==='hall'&&x.type==='curse').length,1);
      assert.equal(rt.state.items[itemId(id)].uses,I.ITEMS.get(id).uses-1);assert.equal(rt.state.players.a.sanity,40);
      rt.state.items[itemId(id)].readyAt=0;
      assert.throws(()=>I.use(rt,'a',itemId(id),'anchor:corner-a'),/current allowed anchor/);
      assert.equal(rt.state.items[itemId(id)].uses,I.ITEMS.get(id).uses-1);assert.equal(rt.state.players.a.sanity,40);
      const empty=rig(room);const before=empty.rt.state.items[itemId(id)].uses;assert.throws(()=>I.use(empty.rt,'a',itemId(id),'anchor:hall'),/no active curse/);assert.equal(empty.rt.state.items[itemId(id)].uses,before);
    }
    const {rt}=rig(room);curse(rt,'anchor','hall');I.use(rt,'a',itemId('D02'),'anchor:hall');assert.throws(()=>I.use(rt,'a',itemId('D02'),'anchor:hall'),/cooling down/);
  });
  test(`D46 and D93 cleanse one cursed anchor or co-located player only in ${room}`,()=>{
    for(const id of ['D46','D93']){
      const a=rig(room);curse(a.rt,'anchor','hall');use(a.rt,id,'anchor:hall');assert.equal(a.rt.state.worldEffects.statuses.some(x=>x.subjectType==='anchor'&&x.type==='curse'),false);
      const p=rig(room);p.rt.state.players.b.nodeRole='hall';curse(p.rt,'player','b');I.use(p.rt,'a',itemId(id),'player:b');assert.equal(p.rt.state.worldEffects.statuses.some(x=>x.subjectType==='player'&&x.subjectId==='b'&&x.type==='curse'),false);
      const far=rig(room);far.rt.state.players.b.nodeRole='mouth';curse(far.rt,'player','b');assert.throws(()=>I.use(far.rt,'a',itemId(id),'player:b'),/standing at your anchor/);assert.equal(far.rt.state.players.a.sanity,50);assert.equal(far.rt.state.items[itemId(id)].uses,I.ITEMS.get(id).uses);
    }
  });
  test(`D77 clears one active self curse at an anchor and does not guess affliction meanings in ${room}`,()=>{
    const {rt}=rig(room);curse(rt,'player','a');use(rt,'D77','self');assert.equal(rt.state.worldEffects.statuses.filter(x=>x.subjectType==='player'&&x.subjectId==='a'&&x.type==='curse').length,0);
    rt.state.items[itemId('D77')].readyAt=0;assert.throws(()=>I.use(rt,'a',itemId('D77'),'self'),/no active curse/i);
  });
  test(`D18 silences fake whispers room-wide for 20s, not ordinary fake audio, in ${room}`,()=>{
    const {rt,setTime}=rig(room);use(rt,'D18','room');
    assert.equal(I.blocksFakeNoise(rt,{anchorId:'corner-b',kind:'fake-whisper'}),true);
    assert.equal(I.blocksFakeNoise(rt,{anchorId:'corner-b',kind:'fake-noise'}),false);
    assert.equal(I.blocksFakeNoise(rt,{anchorId:'corner-b',kind:'taunt'}),false);
    setTime(20999);I.tick(rt);assert.equal(I.blocksFakeNoise(rt,{anchorId:'mouth',kind:'fake-whisper'}),true);
    setTime(21000);I.tick(rt);assert.equal(I.blocksFakeNoise(rt,{anchorId:'mouth',kind:'fake-whisper'}),false);
    assert.equal(rt.state.players.a.sanity,40);
  });
  test(`D25 blocks demon entry only at the current door for one phase in ${room}`,()=>{
    const {rt}=rig(room);rt.state.players.a.nodeRole='tribute-door';use(rt,'D25','anchor:tribute-door');
    assert.equal(I.canCross(rt,'demon','tribute-door'),false);assert.equal(I.canCross(rt,'ghost','tribute-door'),true);assert.equal(I.canCross(rt,'demon','spine'),true);
    const uses=rt.state.items[itemId('D25')].uses;rt.state.players.a.nodeRole='hall';rt.state.items[itemId('D25')].readyAt=0;assert.throws(()=>I.use(rt,'a',itemId('D25'),'anchor:tribute-door'),/tribute-door anchor/);assert.equal(rt.state.items[itemId('D25')].uses,uses);
    rt.state.phaseId='phase-2';I.tick(rt);assert.equal(rt.state.id,'session-a');assert.equal(I.canCross(rt,'demon','tribute-door'),true);
  });
  test(`D70 candle circle grants +10 per full 10s only at its anchor and expires with phase in ${room}`,()=>{
    const {rt,setTime}=rig(room);rt.state.players.a.nodeRole='hall';rt.state.players.a.sanity=20;rt.state.players.b.sanity=20;use(rt,'D70','anchor:hall');
    assert.equal(I.lightAt(rt,'hall'),true);assert.equal(I.lightAt(rt,'corner-a'),false);
    setTime(10999);I.tick(rt);assert.equal(rt.state.players.a.sanity,10);assert.equal(rt.state.players.b.sanity,20);
    setTime(11000);I.tick(rt);assert.equal(rt.state.players.a.sanity,20);assert.equal(rt.state.players.b.sanity,20);
    rt.state.phaseId='phase-2';I.tick(rt);assert.equal(rt.state.id,'session-a');assert.equal(I.lightAt(rt,'hall'),false);setTime(21000);I.tick(rt);assert.equal(rt.state.players.a.sanity,20);
  });
  test(`D78 blocks ghost room entry without blocking internal anchor travel and heals with giver bonuses in ${room}`,()=>{
    const {rt,setTime}=rig(room);rt.state.players.a.sanity=20;rt.state.players.a.classId='profession-47';rt.state.players.b.sanity=20;rt.state.players.c.sanity=98;rt.state.players.c.health=0;use(rt,'D78','room');
    assert.equal(I.canCross(rt,'ghost','corner-b'),true);assert.equal(I.canCross(rt,'ghost','corner-b',{fromRoomId:'outside',toRoomId:room}),false);assert.equal(I.canCross(rt,'ghost','corner-b',{fromRoomId:room,toRoomId:room}),true);assert.equal(I.canCross(rt,'demon','corner-b',{fromRoomId:'outside',toRoomId:room}),true);
    setTime(11000);I.tick(rt);assert.equal(rt.state.players.a.sanity,30);assert.equal(rt.state.players.b.sanity,40);assert.equal(rt.state.players.c.sanity,100);assert.equal(rt.state.players.c.health,0);
    rt.state.phaseId='phase-2';I.tick(rt);assert.equal(rt.state.id,'session-a');assert.equal(I.canCross(rt,'ghost','corner-b',{fromRoomId:'outside',toRoomId:room}),true);
  });
  test(`D95 and D110 block only sourced fake events at their watched anchor in ${room}`,()=>{
    for(const [id,viewBlocked] of [['D95',false],['D110',true]]){
      const {rt}=rig(room);rt.state.players.a.nodeRole='corner-a';use(rt,id,'anchor:corner-a');
      assert.equal(I.blocksFakeNoise(rt,{anchorId:'corner-a'}),true);assert.equal(I.blocksFakeNoise(rt,{anchorId:'hall'}),false);
      assert.equal(I.blocksFakeView(rt,'corner-a'),viewBlocked);assert.equal(I.blocksFakeView(rt,'hall'),false);
      rt.state.phaseId='phase-2';I.tick(rt);assert.equal(rt.state.id,'session-a');assert.equal(I.blocksFakeNoise(rt,{anchorId:'corner-a'}),false);
      if(id==='D110')assert.equal(I.anchorChecked(rt,'corner-a'),false);
    }
  });
  test(`D163 and D175 block monster crossing at the source-supported door only in ${room}`,()=>{
    for(const id of ['D163','D175']){
      const {rt}=rig(room);rt.state.players.a.nodeRole='tribute-door';use(rt,id,'anchor:tribute-door');
      assert.equal(I.canCross(rt,'other','tribute-door'),false);assert.equal(I.canCross(rt,'other','spine'),true);
      rt.state.phaseId='phase-2';I.tick(rt);assert.equal(rt.state.id,'session-a');assert.equal(I.canCross(rt,'other','tribute-door'),true);
    }
    const {rt}=rig(room);rt.state.players.a.nodeRole='spine';assert.throws(()=>I.use(rt,'a',itemId('D163'),'anchor:spine'),/mapped tribute-door/);
  });
  test(`D129 wards one anchor for 30s, while D181 prevents targeting throughout the room for one phase in ${room}`,()=>{
    const {rt,setTime}=rig(room);use(rt,'D129','anchor:hall');
    assert.equal(I.canCross(rt,'other','hall'),false);assert.equal(I.canCross(rt,'other','corner-a'),true);
    setTime(30999);I.tick(rt);assert.equal(I.canCross(rt,'other','hall'),false);setTime(31000);I.tick(rt);assert.equal(I.canCross(rt,'other','hall'),true);
    rt.state.players.a.nodeRole='hall';use(rt,'D181','anchor:hall');assert.equal(I.canTarget(rt,'a'),false);assert.equal(I.canTarget(rt,'c'),false);
    rt.state.phaseId='phase-2';I.tick(rt);assert.equal(rt.state.id,'session-a');assert.equal(I.canTarget(rt,'a'),true);
  });
  test(`D187 gives +2 Sanity per 10s to everyone in the room without inventing a monster ward in ${room}`,()=>{
    const {rt,setTime}=rig(room);rt.state.players.a.nodeRole='tribute-door';rt.state.players.a.sanity=20;rt.state.players.b.sanity=20;rt.state.players.c.health=0;rt.state.players.c.sanity=98;use(rt,'D187','anchor:tribute-door');
    assert.equal(I.canCross(rt,'other','tribute-door'),true);
    setTime(11000);I.tick(rt);assert.equal(rt.state.players.a.sanity,12);assert.equal(rt.state.players.b.sanity,22);assert.equal(rt.state.players.c.sanity,100);assert.equal(rt.state.players.c.health,0);
    rt.state.phaseId='phase-2';I.tick(rt);assert.equal(rt.state.id,'session-a');setTime(21000);I.tick(rt);assert.equal(rt.state.players.a.sanity,12);
  });
  test(`D05 halves only the first positive dread or curse Sanity hit each haunt in ${room}`,()=>{
    const {rt}=rig(room);assert.deepEqual(I.modifySanityDamage(rt,'a',21,'panic'),{amount:21,applied:[]});
    rt.state.items['d05-copy']={id:'d05-copy',typeId:'D05',owner:'a',uses:1,spent:false,readyAt:0};
    assert.deepEqual(I.modifySanityDamage(rt,'a',21,'dread','haunt-a'),{amount:10.5,applied:['D05']});
    assert.deepEqual(I.modifySanityDamage(rt,'a',21,'curse','haunt-a'),{amount:21,applied:[]});
    assert.equal(rt.state.items[itemId('D05')].spent,true);
    assert.equal(rt.state.items['d05-copy'].uses,1);
    I.startHaunt(rt,'haunt-b');assert.deepEqual(I.modifySanityDamage(rt,'a',21,'curse','haunt-b'),{amount:10.5,applied:['D05']});
  });
}

test('plans reject forgery, mutation, replay, stale state, STOP, and invalid targets before charging',()=>{
  const {rt}=rig(), item=rt.state.items[itemId('D25')];rt.state.players.a.nodeRole='tribute-door';
  const before={sanity:rt.state.players.a.sanity,uses:item.uses,effects:JSON.stringify(rt.state.wardItemsI004.effects)};
  assert.throws(()=>I.prepare(rt,{actorId:'a',itemId:item.id,target:'anchor:spine'}),/tribute-door/);
  assert.equal(rt.state.players.a.sanity,before.sanity);assert.equal(item.uses,before.uses);
  const plan=I.prepare(rt,{actorId:'a',itemId:item.id,target:'anchor:tribute-door'});
  assert.throws(()=>I.commit(rt,{...plan}),/Invalid, forged, stale, or reused/);
  rt.state.players.a.sanity--;
  assert.throws(()=>I.commit(rt,plan),/state changed after preparation/);
  assert.equal(item.uses,before.uses);assert.equal(rt.state.wardItemsI004.effects.length,0);
  rt.state.players.a.sanity=before.sanity;
  const valid=I.prepare(rt,{actorId:'a',itemId:item.id,target:'anchor:tribute-door'});I.commit(rt,valid);
  assert.throws(()=>I.commit(rt,valid),/Invalid, forged, stale, or reused/);
  assert.equal(rt.state.items[item.id].uses,before.uses-1);
  const effectCount=rt.state.wardItemsI004.effects.length;rt.state.items[item.id].owner=null;assert.equal(I.canCross(rt,'demon','tribute-door'),false);assert.equal(rt.state.wardItemsI004.effects.length,effectCount);
  rt.state.lifecycle='STOPPED';assert.equal(I.tick(rt),0);assert.throws(()=>I.canCross(rt,'demon','tribute-door'),/Scenario is not running/);
  I.reset(rt);assert.equal(rt.state.wardItemsI004.effects.length,0);assert.doesNotThrow(()=>JSON.stringify(rt.state));
});
test('every active source row spends its listed cost/use and sets the listed cooldown exactly once',()=>{
  const targets={D02:'anchor:hall',D19:'anchor:hall',D23:'anchor:hall',D46:'anchor:hall',D77:'self',D93:'anchor:hall',D18:'room',D25:'anchor:tribute-door',D70:'anchor:hall',D78:'room',D95:'anchor:hall',D110:'anchor:hall',D163:'anchor:tribute-door',D175:'anchor:tribute-door',D129:'anchor:hall',D181:'anchor:hall',D187:'anchor:tribute-door'};
  for(const [id,target] of Object.entries(targets)){
    const {rt}=rig();if(id==='D25'||id==='D163'||id==='D175'||id==='D187')rt.state.players.a.nodeRole='tribute-door';
    if(['D02','D19','D23','D46','D93'].includes(id))curse(rt,'anchor',rt.state.players.a.nodeRole);
    if(id==='D77')curse(rt,'player','a');
    const beforeSanity=rt.state.players.a.sanity,beforeUses=rt.state.items[itemId(id)].uses,row=I.ITEMS.get(id);
    I.use(rt,'a',itemId(id),target);
    assert.equal(rt.state.players.a.sanity,beforeSanity-row.sanityCost,`${id} cost`);
    assert.equal(rt.state.items[itemId(id)].uses,beforeUses-1,`${id} use`);
    assert.equal(rt.state.items[itemId(id)].readyAt,1000+(row.cooldownMs||0),`${id} cooldown`);
  }
});
test('plans allow advancing synchronous clocks and reject a curse that expires before commit',()=>{
  const base=rig();let now=1000;const advancing={...base.rt,now:()=>now++};
  advancing.state.items[itemId('D25')].readyAt=0;advancing.state.players.a.nodeRole='tribute-door';
  assert.doesNotThrow(()=>I.use(advancing,'a',itemId('D25'),'anchor:tribute-door'));
  const stale=rig();curse(stale.rt,'anchor','hall',{expiresAt:1500});
  const plan=I.prepare(stale.rt,{actorId:'a',itemId:itemId('D02'),target:'anchor:hall'});
  stale.setTime(1500);
  assert.throws(()=>I.commit(stale.rt,plan),/no active curse|state changed after preparation/i);
  assert.equal(stale.rt.state.players.a.sanity,50);assert.equal(stale.rt.state.items[itemId('D02')].uses,I.ITEMS.get('D02').uses);assert.equal(stale.rt.state.worldEffects.statuses.length,1);
});
test('phase-scoped wards follow campaign phaseId while session id remains stable',()=>{
  const {rt}=rig();rt.state.players.a.nodeRole='tribute-door';use(rt,'D25','anchor:tribute-door');
  assert.equal(I.canCross(rt,'demon','tribute-door'),false);
  rt.state.phaseId='campaign:phase-2';I.tick(rt);
  assert.equal(rt.state.id,'session-a');assert.equal(I.canCross(rt,'demon','tribute-door'),true);
});
