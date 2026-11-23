from pathlib import Path
import json,hashlib,shutil,importlib.util
ROOT=Path('D:/AR-Party-Horror');OPS=ROOT/'ops/haunt-build';OUT=Path(__file__).resolve().parent
review=OPS/'reviews/sol-faith-leader-retest.json';assert review.exists()
spec=importlib.util.spec_from_file_location('campaign',OPS/'campaign.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);db=m.connect()
j=dict(db.execute('SELECT * FROM jobs WHERE id=?',('AUTO-f9f9c385780dbe31e2d3',)).fetchone());assert j['owner'] is None and j['state']=='REVIEW'
m.finding(db,j['id'],'P010-HOLD-AUTHORITY-PHASE-PROVENANCE','Second complete Sol review: native observation can bridge expired renewal; failed begin/observe/confirm clock boundaries leave old attempt reusable; begin accepts reset callback across epoch. Root repairs the same existing mechanisms, source values unchanged.')
claimed=m.claim(db,'root:P010-continuity-repair',1800,stream=j['stream']);assert claimed and claimed['id']==j['id'];m.audit(db);m.export(db)
before={}
for name in ['profession-faith-leader.cjs','profession-faith-leader.test.cjs','profession-faith-leader.json']:
 p=ROOT/'gameplay-dev/minotaur-scene/sandbox/content'/name;backup=OUT/'before'/name;backup.parent.mkdir(parents=True,exist_ok=True);assert not backup.exists();shutil.copy2(p,backup);before[name]=hashlib.sha256(p.read_bytes()).hexdigest()
assert before['profession-faith-leader.cjs']=='69c08ed23abf6d2ab5a06fe854f4e5f135884a4f6ed7344625dec927f2eddd18'
(OUT/'before.json').write_text(json.dumps({'sourceHashes':before,'reviewSha256':hashlib.sha256(review.read_bytes()).hexdigest(),'queueBefore':j},indent=2)+'\n')
p=ROOT/'gameplay-dev/minotaur-scene/sandbox/content/profession-faith-leader.cjs';data=p.read_bytes();nl=b'\r\n' if b'\r\n' in data else b'\n'
def change(old,new):
 global data
 old=old.encode().replace(b'\n',nl);new=new.encode().replace(b'\n',nl);assert data.count(old)==1,old[:100];data=data.replace(old,new,1)
change("|| !safeTime(hold.lastAt) || hold.lastAt > now || hold.lastAt < auth.lastAt\n    || now - hold.lastAt >= LEASE_MS)","|| !safeTime(hold.lastAt) || hold.lastAt > now || hold.lastAt < auth.lastAt\n    || hold.lastAt - auth.lastAt >= LEASE_MS || now - hold.lastAt >= LEASE_MS)")
change("function begin(rt, { actorId, targetId, holdId, seq } = {}) {\n  const stateRef", "function begin(rt, { actorId, targetId, holdId, seq } = {}) {\n  try {\n  const store = attempts(rt), resetVersion = store.resetVersion;\n  const stateRef")
change("  try { startedNow = finiteNow(rt); }\n  catch (error) { authorityMatches(beforeClock, rt); throw error; }\n  if (startedNow === null || !authorityMatches(beforeClock, rt)) fail('Invalid Pastoral Care start clock/context');", "  startedNow = finiteNow(rt);\n  if (startedNow === null || store.resetVersion !== resetVersion || !authorityMatches(beforeClock, rt)) fail('Invalid Pastoral Care start clock/context');")
change("  const store = attempts(rt), existing = store.byCommand.get(id);", "  const existing = store.byCommand.get(id);")
change("  store.all.add(auth);\n  return token;\n}", "  store.all.add(auth);\n  return token;\n  } catch (error) {\n    // A failed start is an input interruption, including clock callbacks that\n    // throw or change the live namespace before returning. Never revive it.\n    interrupt(rt, actorId, 'invalid-start');\n    throw error;\n  }\n}")
old="    if (!authorityMatches(auth.authority, rt, { requireHold: true })) { invalidate(auth); clearAttempt(auth); }\n    throw error;"
assert data.count(old.encode().replace(b'\n',nl))==2
data=data.replace(old.encode().replace(b'\n',nl),"    invalidate(auth); clearAttempt(auth);\n    throw error;".encode().replace(b'\n',nl))
change("function reset(rt) {\n  const store = RUNTIMES.get(rt);", "function reset(rt) {\n  // Even the first begin must notice a reset during its external clock call.\n  const store = attempts(rt);")
p.write_bytes(data)
print('P010 continuity repair applied; source data unchanged; independent probes untouched.')
