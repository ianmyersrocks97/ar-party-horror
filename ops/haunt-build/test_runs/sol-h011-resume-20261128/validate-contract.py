import pathlib,json,hashlib,subprocess,datetime
R=pathlib.Path('C:/AR-Party-Horror');O=R/'ops/haunt-build/test_runs/sol-h011-resume-20261128';P=R/'ops/haunt-build/reviews/sol-h011-resume-source-contract-20261128.json'
h=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();d=json.loads(P.read_text(encoding='utf-8'))
validation=[]
for source in d['sourceEvidence']:
 p=R/source['path'];assert h(p)==source['sha256'],source['path'];lines=p.read_text(encoding='utf-8-sig').splitlines()
 for row in source['rows']:
  assert lines[row['line']-1]==row['text'];assert hashlib.sha256(row['text'].encode()).hexdigest()==row['utf8RowSha256']
 validation.append({'path':source['path'],'rowsChecked':len(source['rows']),'sha256':source['sha256']})
for p in d['ownership']['proposedFutureAuthorPaths']:assert not (R/p).exists(),p
assert d['sourceReadiness'][1]['commit']==subprocess.check_output(['git','rev-parse','c0f88b3'],cwd=R,text=True).strip()
assert sum(c.get('counts',{}).get('pass',0)for c in d['existingChecksRunNow'])==140
before=json.loads((O/'input-hashes-before.json').read_text());after={p:h(R/p)for p in before};changes=[{'path':p,'before':before[p],'after':after[p]}for p in before if before[p]!=after[p]]
(O/'input-hashes-after.json').write_text(json.dumps(after,indent=2),encoding='utf-8')
# This is a shared checkout: differences outside this review are reported, never reverted.
d['inputStability']={'changedSinceProbeBaseline':changes,'interpretation':'No input differences observed since pre-check hash snapshot.' if not changes else 'Concurrent owner changes observed. Tests prove the recorded snapshot only; rerun affected tests after owner integration before acceptance.'}
d['workspace']['verifiedHead']=subprocess.check_output(['git','rev-parse','HEAD'],cwd=R,text=True).strip()
P.write_text(json.dumps(d,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
result={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sourceRowsValidated':validation,'futureAuthorPathsCurrentlyAbsent':True,'inputChanges':changes,'head':d['workspace']['verifiedHead'],'reviewSha256':h(P),'reviewBytes':P.stat().st_size,'scope':'Only review JSON and owned test-run directory were written by this agent; no source changes or public acceptance.'}
(O/'final-validation.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
p=subprocess.run(['git','status','--porcelain=v1'],cwd=R,capture_output=True,text=True);(O/'status-after.log').write_text(p.stdout+p.stderr,encoding='utf-8');(O/'status-after.command.json').write_text(json.dumps({'argv':['git','status','--porcelain=v1'],'cwd':str(R),'exitCode':p.returncode,'logSha256':h(O/'status-after.log')},indent=2))
outputs=[P]+[p for p in O.rglob('*')if p.is_file() and p.name!='artifact-hashes.json'];(O/'artifact-hashes.json').write_text(json.dumps({p.relative_to(R).as_posix():h(p)for p in outputs},indent=2),encoding='utf-8')
print(json.dumps({'sourceFilesValidated':len(validation),'sourceRowsValidated':sum(x['rowsChecked']for x in validation),'inputChanges':changes,'head':result['head'],'reportSha256':result['reviewSha256'],'outputFiles':len(outputs)},indent=2))
