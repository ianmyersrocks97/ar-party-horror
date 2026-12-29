import campaign from '../../gameplay-dev/minotaur-scene/sandbox/content/campaign-lifecycle.cjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { AVAILABLE_HAUNTS } from '../dist/unified-haunt.js';
import { themes } from '../dist/haunt-themes.js';
import { echoes, permitted, offerEchoes } from '../dist/echoes.js';
import { openRoom } from './support/wave13-room.mjs';
import { walk } from './support/wave14-room.mjs';
import { aim, AWAY } from './support/wave15d-room.mjs';

Object.assign(process.env, { HAUNT_DIRECTOR:'1', HAUNT_GENERATE:'1', HAUNT_ECHOES:'1',
  HAUNT_ECHO_ID:'', HAUNT_DIRECTOR_MODEL:'', HAUNT_INVESTIGATION:'1' });

test('Case File without AI keeps the authored investigation, standard launch leaves new haunts unchanged', async t => {
  const previous = { ...process.env };
  t.after(() => {
    for (const key of ['HAUNT_DIRECTOR', 'HAUNT_CASE_FILE']) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });
  process.env.HAUNT_DIRECTOR = '0';
  for (const enabled of [false, true]) {
    process.env.HAUNT_CASE_FILE = enabled ? '1' : '0';
    const room = await openRoom(t, 'guardian');
    const host = await room.join('Host');
    await room.join('Guest');
    await host.phase('begin','PREP');
    await host.phase('start','R1');
    const cp = room.engine.checkpoint();
    const reporter = campaign.createPhaseReporter(cp.camp.definitionId, cp.camp.phase, () => true);
    cp.camp = campaign.reportPhaseOutcome(cp.camp, reporter, {}, room.now);
    room.engine.restore(cp, room.now);
    room.now += 10;
    await host.wait('break', () => host.last.haunt.phase === 'BREATHER_1');
    assert.equal(!!host.last.investigation, enabled);
    assert.equal(host.last.caseDirector, undefined);
    assert.equal(host.last.caseEcho, undefined);
  }
});

test('all scenes offer valid signatures and protect gameplay signals', () => {
  assert.deepEqual(Object.keys(themes).sort(), [...AVAILABLE_HAUNTS].sort());
  assert.equal(AVAILABLE_HAUNTS.length, 34);
  for (const key of AVAILABLE_HAUNTS) {
    const {room, sound} = themes[key];
    assert.equal(echoes.get(room).playback,'room');
    assert.equal(echoes.get(sound).playback,'sound');
    const slate = offerEchoes(new Set(), undefined, key);
    assert.ok(slate.length <= 8 && slate.every(id => permitted(id,key)));
    if (!['werewolf','scarecrow'].includes(key)) assert.equal(slate[0],room);
    if (key === 'camazotz') assert.ok(slate.every(id => echoes.get(id).budget === 2));
  }
  for (const key of ['guardian','golem','scarecrow']) assert.equal(permitted('A040',key),false);
  for (const key of ['llorona','demon','hanged'])
    for (const id of ['R032','R033']) assert.equal(permitted(id,key),false);
  for (const id of ['R041','R045']) assert.equal(permitted(id,'spitter'),false);
  for (const id of ['R009','R010','R110','R111','R123','R142','R143','R151','R152','R172','R194']) {
    assert.equal(permitted(id,'golem'),false);
    assert.ok(!offerEchoes(new Set(),id,'golem').includes(id));
  }
});

for (const haunt of AVAILABLE_HAUNTS) test(haunt + ' prepares, commits and stops the director on real sockets', async t => {
  const room = await openRoom(t, haunt);
  const host = await room.join('Host'), phones = [host];
  while (phones.length < (haunt === 'mech' ? 4 : 3)) phones.push(await room.join('Guest'+phones.length));
  await host.phase('begin','PREP');
  for (const p of phones) await p.wait('prep', () => p.last.haunt.phase === 'PREP');
  const {caseEcho, caseDirector} = host.last;
  assert.equal(caseDirector.state, 'prepare');
  assert.equal(caseEcho.cues.length, 3);
  assert.ok(caseEcho.cues.every(c => permitted(c.id, haunt)));
  if (haunt === 'scarecrow') for (const p of phones) await aim(room,p,AWAY);
  if (host.last.haunt.prep?.need) {
    const {need} = host.last.haunt.prep;
    for (const [index, item] of (host.last.offerings ?? host.last.items).filter(item => item.id !== 'drowned-relic').slice(0, need).entries()) {
      const p = phones[index];
      await walk(p, item.nodeId);
      const offering = haunt === 'minotaur';
      await p.command(offering ? 'pickup' : 'pickupItem', offering ? {offeringId:item.id} : {itemId:item.id},
        f => f.haunt.prep.found === index+1);
    }
  }
  for (const p of phones) {
    assert.deepEqual(p.last.caseEcho,caseEcho);
    const ack = once(room.server.io.sockets.sockets.get(p.sid),'directorReady',{signal:AbortSignal.timeout(5000)});
    p.ws.send('42'+JSON.stringify(['directorReady',{revision:caseDirector.revision,
      stopGeneration:p.last.stop.generation,budget:3,echo:true}]));
    await ack;
  }
  const s = await host.phase('start','R1');
  assert.equal(s.caseDirector.state,'live');
  assert.deepEqual(s.caseEcho,caseEcho);
  assert.equal((await host.phase('allStop','STOPPED')).caseEcho,undefined);
  assert.deepEqual((await host.phase('resume','R1')).caseEcho,caseEcho);

  // Seed a successful round only. All answers, skips and confirmations use
  // public socket messages. Individual combat mechanics have separate suites.
  for (const round of [1,2]) {
    const cp = room.engine.checkpoint();
    const reporter = campaign.createPhaseReporter(cp.camp.definitionId, cp.camp.phase, () => true);
    cp.camp = campaign.reportPhaseOutcome(cp.camp, reporter, {}, room.now);
    room.engine.restore(cp, room.now);
    room.now += 10;
    for (const p of phones) {
      await p.wait('break', () => p.last.haunt.phase === 'BREATHER_'+round);
      assert.equal(p.last.caseDirector.state, 'prepare');
      const ack = once(room.server.io.sockets.sockets.get(p.sid),'directorReady',{signal:AbortSignal.timeout(5000)});
      p.ws.send('42'+JSON.stringify(['directorReady',{revision:p.last.caseDirector.revision,
        stopGeneration:p.last.stop.generation,budget:3,echo:true}]));
      await ack;
    }
    const question = host.last.investigation;
    assert.notEqual(question.caseId,phones[1].last.investigation.caseId);
    await host.command('caseAnswer',{caseId:question.caseId,choice:question.options[0].id},f=>f.investigation?.mode==='result');
    const after = await host.phase('skipBreather','R'+(round+1));
    assert.equal(after.investigation.mode,'recap');
    assert.equal(after.caseDirector.state,'live');
    assert.ok(after.caseEcho.cues.length);
  }
});
