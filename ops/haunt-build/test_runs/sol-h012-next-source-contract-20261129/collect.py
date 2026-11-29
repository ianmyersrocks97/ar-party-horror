import pathlib,json,hashlib,sqlite3,subprocess,datetime,re,sys
sys.stdout.reconfigure(encoding='utf-8')
ROOT=pathlib.Path('C:/AR-Party-Horror'); OUT=ROOT/'ops/haunt-build/test_runs/sol-h012-next-source-contract-20261129'
assert pathlib.Path.cwd().resolve()==ROOT.resolve()
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def write(n,v): (OUT/n).write_text(json.dumps(v,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
def git(*a): return subprocess.check_output(['git',*a],cwd=ROOT,text=True).strip()
pre={'cwd':str(pathlib.Path.cwd()),'branch':git('branch','--show-current'),'head':git('rev-parse','HEAD'),'at':datetime.datetime.now(datetime.timezone.utc).isoformat()}
assert pre['branch']=='build/haunt-full-roster-20261121'
write('preflight.json',pre)
source_rows={
 'sim/part2/hidden_files/gap-lane-02-boss-fights-fleshed-20261110.md':[3,21,68,87,171,234,269,270,271,272,275,276,280,281,282,286,287,335,336,338,341,342,346,347,348,349,352,353,357,358,359,360,362,363,364,380,381,382,383,386,387,398,412,415,418,421,422],
 'sim/part2/hidden_files/gap-lane-11-animation-authoring-fleshed-20261110.md':[3,13,41,57,232],
 'sim/part2/hidden_files/decisions-20261110-user-locks.md':[305,317],
 'sim/part2/hidden_files/gap-lane-17-small-locks-bundle-20261110.md':[396,397,401,402,403,404],
 'gameplay-dev/full-roster-20261121/Horror Assets Full List.md':[196,204],
 'sim/part2/hidden_files/gap-lane-07-haunt-recipe-minotaur-fleshed-20261110.md':[145,146,147,148,151,477,479,484],
 'sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md':[62,210]
}
evidence=[]
for name,nums in source_rows.items():
 p=ROOT/name;lines=p.read_text(encoding='utf-8-sig').splitlines(); evidence.append({'path':name,'sha256':sha(p),'bytes':p.stat().st_size,'rows':[{'line':n,'text':lines[n-1],'utf8RowSha256':hashlib.sha256(lines[n-1].encode('utf-8')).hexdigest()} for n in nums]})
write('source-rows.json',evidence)
manifest=json.loads((ROOT/'ops/haunt-build/catalog_manifest.json').read_text(encoding='utf-8-sig'))
ids={'H0-01','H6-01','H6-02','H8-02','H8-03','H10-02','H10-03','H1-02','H7-03','H8-01','COM-84'}
write('manifest-candidates.json',{'sourceManifest':{'path':'gameplay-dev/full-roster-20261121/source-manifest.json','sha256':sha(ROOT/'gameplay-dev/full-roster-20261121/source-manifest.json'),'expected':'1fbc989e1530fcd260d5e60dcb0dcc45d5756cdfd03de2fa1da165e6f9e21b27'},'catalogManifest':{'path':'ops/haunt-build/catalog_manifest.json','sha256':sha(ROOT/'ops/haunt-build/catalog_manifest.json'),'metadata':{k:v for k,v in manifest.items() if k!='entries'}},'entries':[e for e in manifest['entries'] if e['id'] in ids and e['kind'] in ['haunt','finale','item']]})
con=sqlite3.connect('file:C:/AR-Party-Horror/ops/haunt-build/queue.sqlite3?mode=ro',uri=True);con.row_factory=sqlite3.Row;con.execute('BEGIN')
rows=[dict(x) for x in con.execute("select id,revision,stream,entries,deps,owned_paths,state,owner,reason from jobs where stream='H' or entries like '%H8-03%' or entries like '%H8-02%' or id like 'C-006%' order by id")]
locks=[dict(x) for x in con.execute("select * from entry_locks where entry_key like '%H8-03%' or entry_key like '%H8-02%'")];con.rollback();con.close()
write('queue-snapshot.json',{'readOnly':True,'at':pre['at'],'rows':rows,'selectedLocks':locks,'warning':'Queue READY/REVIEW and registry presence are not source-entry proofs.'})
content=ROOT/'gameplay-dev/minotaur-scene/sandbox/content'
paths=[*content.glob('*.cjs'),*content.glob('*.json'),*list((ROOT/'gameplay-dev/minotaur').glob('*.js'))]
paths+=[ROOT/s for s in source_rows]
paths += [ROOT/s for s in ['gameplay-dev/full-roster-20261121/source-manifest.json','ops/haunt-build/catalog_manifest.json','ops/haunt-build/reviews/sol-h011-resume-source-contract-20261128.json','ops/haunt-build/reviews/sol-h011-fire-recheck-20261128.json','ops/haunt-build/test_runs/hi-followup-20261128/next-h-source-routing.json']]
def hashes(): return {p.relative_to(ROOT).as_posix():sha(p) for p in paths}
before=hashes();write('input-hashes-before.json',before)
commands=[['C:/Program Files/nodejs/node.exe','--test','--test-reporter=tap',*['gameplay-dev/minotaur-scene/sandbox/content/'+s for s in ['extra-haunts.test.cjs','robot-haunts.test.cjs','profession-event-hooks.test.cjs','pharaoh-fire-contact.test.cjs']],'gameplay-dev/minotaur/haunt-p1.test.js'],['C:/Program Files/nodejs/node.exe','--test','--test-reporter=tap','--test-name-pattern=^(?!prior 107)','gameplay-dev/minotaur-scene/sandbox/content/dracula-mirror-runtime.test.cjs'],['C:/Program Files/nodejs/node.exe',str(OUT/'reconciliation-probe.cjs')]]
results=[]
for i,cmd in enumerate(commands):
 b=hashes();start=datetime.datetime.now(datetime.timezone.utc).isoformat();r=subprocess.run(cmd,cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=90);log=OUT/f'check-{i+1}.tap';log.write_bytes(r.stdout);a=hashes();txt=r.stdout.decode('utf-8',errors='replace');counts={k:int(v) for k,v in re.findall(r'^# (tests|pass|fail|cancelled|skipped) (\d+)',txt,re.M)}
 result={'argv':cmd,'cwd':str(ROOT),'start':start,'end':datetime.datetime.now(datetime.timezone.utc).isoformat(),'exitCode':r.returncode,'counts':counts,'log':log.relative_to(ROOT).as_posix(),'logSha256':sha(log),'changedInputs':[{'path':s,'before':b[s],'after':a[s]} for s in b if a[s]!=b[s]]};results.append(result);write('checks.json',results);print(json.dumps(result))
after=hashes();write('input-hashes-after.json',after);write('stability.json',{'beforeHead':pre['head'],'afterHead':git('rev-parse','HEAD'),'changedInputs':[{'path':s,'before':before[s],'after':after[s]} for s in before if before[s]!=after[s]],'scope':'Observed hashes are evidence of each snapshot only; no dependency on mutable root/Terra hashes, no gameplay writes.'})
