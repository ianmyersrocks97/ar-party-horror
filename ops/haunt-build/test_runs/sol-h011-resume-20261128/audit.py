import json,pathlib,subprocess,datetime,hashlib
ROOT=pathlib.Path('C:/AR-Party-Horror'); OUT=ROOT/'ops/haunt-build/test_runs/sol-h011-resume-20261128'
def run(label,args):
 p=subprocess.run(args,cwd=ROOT,capture_output=True,text=True,encoding='utf-8',errors='replace'); s=p.stdout+p.stderr
 (OUT/(label+'.log')).write_text(s,encoding='utf-8');meta={'argv':args,'cwd':str(ROOT),'exitCode':p.returncode,'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'logSha256':hashlib.sha256(s.encode()).hexdigest()};(OUT/(label+'.command.json')).write_text(json.dumps(meta,indent=2)); print(label,p.returncode,s[:14000]);return p
if __name__=='__main__':
 run('preflight',['git','rev-parse','--show-toplevel','--abbrev-ref','HEAD']);run('head',['git','rev-parse','HEAD']);run('status-before',['git','status','--porcelain=v1']);run('recent-commits',['git','log','-15','--oneline']);run('reconcile-commits',['git','show','--stat','--oneline','c0f88b3','bb8eda7'])
 for name in ['terra-h011-source-selection','sol-next-haunt-source-selection']:
  p=ROOT/('ops/haunt-build/reviews/'+name+'.json');d=json.loads(p.read_text(encoding='utf-8-sig'));print('REVIEW',name, 'KEYS',list(d));
  for k,v in d.items():
   if k not in ['observedFileHashes','sourceMasterHashes','currentPublicDefinitions','allHauntAudit','sourceAudit','audit']: print(k,json.dumps(v,ensure_ascii=True)[:14000])
 q=json.loads((ROOT/'ops/haunt-build/test_runs/roster-resume-20261128/queue-before.json').read_text(encoding='utf-8-sig'));print('QUEUE TYPE',type(q).__name__)
 rows=q if isinstance(q,list) else q.get('entries',q.get('tasks',[]));print('QUEUE',json.dumps([x for x in rows if 'H011' in json.dumps(x) or 'H010' in json.dumps(x) or 'C006' in json.dumps(x) or 'H0Thread' in json.dumps(x)],ensure_ascii=True)[:12000])
