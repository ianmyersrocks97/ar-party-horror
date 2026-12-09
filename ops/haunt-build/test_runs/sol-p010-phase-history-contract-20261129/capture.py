import os, json, hashlib, subprocess, pathlib, datetime, sqlite3, sys
ROOT=pathlib.Path('C:/AR-Party-Horror')
OUT=ROOT/'ops/haunt-build/test_runs/sol-p010-phase-history-contract-20261129'
CONTENT='gameplay-dev/minotaur-scene/sandbox/content/'
FILES=[CONTENT+x for x in ['profession-faith-leader.cjs','profession-faith-leader-runtime.cjs','profession-faith-leader.json','profession-faith-leader.test.cjs','profession-faith-leader-runtime.test.cjs','profession-faith-leader-controls.mjs','profession-faith-leader-controls.test.cjs','profession-faith-leader.browser.test.cjs','runtime.cjs','session-checkpoints.cjs','routes.cjs','world-runtime.cjs','catalog.cjs','progression.cjs','profession-registry.cjs','profession-tiers.json','tier-runtime.cjs','campaign-lifecycle.cjs','campaign-lifecycle.test.cjs','campaign-integration.test.cjs','campaign-controls.mjs','campaign-definitions.json','profession-therapist.cjs','profession-therapist.test.cjs','full-roster.json']]
FILES += ['gameplay-dev/minotaur-scene/sandbox/contract.cjs','gameplay-dev/minotaur-scene/server.cjs','gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md','sim/part2/hidden_files/gap-lane-01-roguelite-fleshed-20261110.md','sim/part2/hidden_files/gap-lane-07-haunt-recipe-minotaur-fleshed-20261110.md','ops/haunt-build/reviews/sol-p010-native-client-review-20261129.json','ops/haunt-build/reviews/root-p010-native-client-20261129.json','ops/haunt-build/test_runs/hi-followup-20261128/p010-phase-contract-routing.json','ops/haunt-build/continuation.json','ops/haunt-build/work_queue.jsonl']
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def write(name,data): (OUT/name).write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
def run(label,argv):
    env=os.environ.copy();env['TEMP']=env['TMP']=str(OUT/'tmp');(OUT/'tmp').mkdir(exist_ok=True)
    start=datetime.datetime.now(datetime.timezone.utc).isoformat()
    p=subprocess.run(argv,cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
    log=OUT/(label+'.log');log.write_bytes(p.stdout)
    row=dict(argv=argv,cwd=str(ROOT),startedAt=start,finishedAt=datetime.datetime.now(datetime.timezone.utc).isoformat(),exitCode=p.returncode,log=str(log.relative_to(ROOT)).replace('\\','/'),sha256=sha(log),TEMP=env['TEMP'],TMP=env['TMP'])
    write(label+'.command.json',row);print(json.dumps(row));return p
def snapshot(label):
    files={x:sha(ROOT/x) for x in FILES if (ROOT/x).is_file()}
    p=run('identity.'+label,['git','status','--short','--branch']);head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
    con=sqlite3.connect('file:C:/AR-Party-Horror/ops/haunt-build/queue.sqlite3?mode=ro',uri=True)
    con.row_factory=sqlite3.Row
    tables=[x[0] for x in con.execute("select name from sqlite_master where type='table'")]
    queue={}
    for t in tables:
        cols=[x[1] for x in con.execute('pragma table_info("'+t+'")')]
        if 'id' in cols:
            rows=con.execute('select * from "'+t+'" where id=?',('AUTO-f9f9c385780dbe31e2d3',)).fetchall()
            if rows:queue[t]=[dict(x) for x in rows]
    con.close();write(label+'.json',dict(head=head,files=files,queueReadOnly=queue))
    if label=='before':
        for x in FILES:
            if (ROOT/x).is_file() and x.startswith(CONTENT):
                dest=OUT/'source-before'/pathlib.Path(x).name;dest.parent.mkdir(exist_ok=True);dest.write_bytes((ROOT/x).read_bytes())
        master=ROOT/FILES[-8] if False else ROOT/'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md'
        lines=master.read_bytes().decode('utf-8-sig').splitlines();write('exact-source-rows.json',[dict(line=n,text=lines[n-1],sha256=hashlib.sha256(lines[n-1].encode()).hexdigest()) for n in [1081,1194,1197,1198]])
if __name__=='__main__':
    if sys.argv[1] in ['before','after']:snapshot(sys.argv[1])
    else:run(sys.argv[1],sys.argv[2:])
