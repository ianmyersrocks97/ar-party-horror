import pathlib,json,hashlib,subprocess,datetime
R=pathlib.Path.cwd(); E=R/'ops/haunt-build/test_runs/sol-p010-native-client-review-20261129'
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest() if p.is_file() else None
def git(*args): return subprocess.check_output(['git',*args],cwd=R,text=True).strip()
def save(n,x): (E/n).write_text(json.dumps(x,indent=2),encoding='utf-8')
m=json.loads((R/'ops/haunt-build/reviews/root-p010-native-client-20261129.json').read_text(encoding='utf-8-sig'))
assert sha(R/'ops/haunt-build/reviews/root-p010-native-client-20261129.json')=='1c164f0a6ed0f8e61ac41f33272869727fc9b055b4da31846be2fb961d30ca4b'
assert len(m['candidateHashes'])==12
assert all(sha(R/p)==h for p,h in m['candidateHashes'].items())
paths=set(git('ls-files').splitlines())|set(m['candidateHashes'])
paths.update(str(p.relative_to(R)).replace('\\','/') for d in ['host/src','phone/Assets/Scripts','ops/haunt-build/baseline'] for p in (R/d).rglob('*') if p.is_file())
save('before.json',{'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'cwd':str(R),'root':git('rev-parse','--show-toplevel'),'branch':git('branch','--show-current'),'head':git('rev-parse','HEAD'),'status':git('status','--short'),'candidateHashes':m['candidateHashes'],'hashes':{p:sha(R/p) for p in sorted(paths)}})
save('manifest-input.json',m)
prior=json.loads((R/'ops/haunt-build/reviews/sol-p010-runtime-recheck-v2-20261128.json').read_text(encoding='utf-8-sig'))
print('prior keys',list(prior)); print(json.dumps({k:v for k,v in prior.items() if k not in ['artifacts','verification','preservation','candidateHashes']},indent=2)[:15000])
for v in m['verification']:
 print('verification',v['label'],v.keys()); print(json.dumps(v,indent=2)[-1800:])
print('manifest remaining',json.dumps({k:v for k,v in m.items() if k not in ['verification','candidateHashes','sourceBinding']},indent=2))
src=R/m['sourceBinding']['file']; assert sha(src)==m['sourceBinding']['sha256']
rows=src.read_text(encoding='utf-8-sig').splitlines(); save('source-rows.json',{'file':m['sourceBinding']['file'],'sha256':sha(src),'rows':[{ 'line':n,'sha256':hashlib.sha256(rows[n-1].encode()).hexdigest(),'text':rows[n-1]} for n in [1081,1194,1197,1198]]})
print('snapshot',len(paths),'12/12 matched')
