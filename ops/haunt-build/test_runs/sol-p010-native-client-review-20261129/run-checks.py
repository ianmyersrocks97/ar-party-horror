import pathlib,json,hashlib,subprocess,datetime,os,re
R=pathlib.Path.cwd(); E=R/'ops/haunt-build/test_runs/sol-p010-native-client-review-20261129'
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest() if p.is_file() else None
def load(p): return json.loads((R/p).read_text(encoding='utf-8-sig'))
def save(n,x): (E/n).write_text(json.dumps(x,indent=2),encoding='utf-8')
m=load('ops/haunt-build/reviews/root-p010-native-client-20261129.json')
a=load('ops/haunt-build/test_runs/p010-native-client-20261128/artifact-manifest.json'); print('artifact keys',list(a))
files=a.get('files',a.get('artifacts',{})); assert len(files)==158
bad=[p for p,v in files.items() if sha(R/p)!=(v['sha256'] if isinstance(v,dict) else v)]; assert not bad,bad
source=load('ops/haunt-build/test_runs/p010-native-client-20261128/server-source-hashes.json'); print('source keys',list(source)[:8])
source=source.get('hashes',source.get('files',source)); changed=[]
for p,v in source.items():
 if isinstance(v,str) and re.fullmatch('[0-9a-f]{64}',v) and sha(R/p)!=v: changed.append(p)
print('source hash mismatches',changed)
adopt=[]
for v in m['verification']:
 assert sha(R/v['result'])==v['resultSha256']; assert sha(R/v['log'])==v['logSha256']
 result=load(v['result']); print(v['label'],result)
 adopt.append({**v,'resultAndLogHashesMatched':True})
save('adopted-verification.json',{'artifactManifest':{'path':'ops/haunt-build/test_runs/p010-native-client-20261128/artifact-manifest.json','sha256':sha(R/'ops/haunt-build/test_runs/p010-native-client-20261128/artifact-manifest.json'),'matched':158,'localRawTraces':sum(1 for v in files.values() if v.get('gitRetention')=='local-raw-trace')},'sourceManifest':{'path':'ops/haunt-build/test_runs/p010-native-client-20261128/server-source-hashes.json','sha256':sha(R/'ops/haunt-build/test_runs/p010-native-client-20261128/server-source-hashes.json'),'count':len(source),'currentMismatches':changed},'verification':adopt})
# Compile browser source at its original filename to preserve all original imports.
p='gameplay-dev/minotaur-scene/sandbox/content/profession-faith-leader.browser.test.cjs'
s=(R/p).read_text(encoding='utf-8'); old="../../../../ops/haunt-build/test_runs/p010-native-client-20261128"; new="../../../../ops/haunt-build/test_runs/sol-p010-native-client-review-20261129/browser"
assert s.count(old)==1
adapted=s.replace(old,new); (E/'browser-executed.cjs').write_text(adapted,encoding='utf-8')
(E/'browser-loader.cjs').write_text("const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');const filename=path.resolve("+json.dumps(p)+");const m=new Module(filename,module);m.filename=filename;m.paths=Module._nodeModulePaths(path.dirname(filename));m._compile(fs.readFileSync(path.join(__dirname,'browser-executed.cjs'),'utf8'),filename);",encoding='utf-8')
save('browser-adaptation.json',{'source':p,'sourceSha256':sha(R/p),'executedSource':'ops/haunt-build/test_runs/sol-p010-native-client-review-20261129/browser-executed.cjs','executedSha256':sha(E/'browser-executed.cjs'),'onlyReplacement':{'from':old,'to':new},'importsAssertionsUnchanged':adapted.replace(new,old)==s,'framework':'existing node:test + Playwright; e2e skill/running guidance read; no framework or model added'})
env=dict(os.environ,TEMP=str(E/'tmp'),TMP=str(E/'tmp')); commands=[]
for label,args in [('focused',['--test','--test-reporter=tap','--test-concurrency=1',*[f'gameplay-dev/minotaur-scene/sandbox/content/{p}' for p in ['profession-faith-leader.test.cjs','profession-faith-leader-runtime.test.cjs','profession-faith-leader-controls.test.cjs','status-cleanse-runtime.test.cjs']]]),('browser',['--test','--test-reporter=tap','--test-concurrency=1',str(E/'browser-loader.cjs')])]:
 cmd=['C:/Program Files/nodejs/node.exe',*args]; start=datetime.datetime.now(datetime.timezone.utc).isoformat()
 with (E/(label+'.tap')).open('w',encoding='utf-8') as f: result=subprocess.run(cmd,cwd=R,env=env,stdout=f,stderr=subprocess.STDOUT)
 log=(E/(label+'.tap')).read_text(encoding='utf-8'); counts=dict((k,int(v)) for k,v in re.findall(r'^# (tests|pass|fail|cancelled|skipped) (\d+)',log,re.M))
 row={'label':label,'command':cmd,'cwd':str(R),'startedAt':start,'finishedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'exitCode':result.returncode,'counts':counts,'log':str((E/(label+'.tap')).relative_to(R)).replace('\\','/'),'sha256':sha(E/(label+'.tap'))}; commands.append(row); save('commands.json',commands); print(json.dumps(row),flush=True)
