import datetime, hashlib, json, subprocess
from pathlib import Path

ROOT=Path('C:/AR-Party-Horror')
OUT=ROOT/'ops/haunt-build/test_runs/sol-p010-runtime-recheck-20261128'
REVIEW=ROOT/'ops/haunt-build/reviews/sol-p010-runtime-recheck-20261128.json'
def read(p): return json.loads((ROOT/p).read_text(encoding='utf-8-sig'))
def sha(p): return hashlib.sha256((ROOT/p).read_bytes()).hexdigest()
def git(*args): return subprocess.check_output(['git',*args],cwd=ROOT,text=True).strip()
candidate='ops/haunt-build/test_runs/p010-root-repair-20261128/recheck-candidate.json'
prior='ops/haunt-build/reviews/sol-p010-runtime-review-20261128.json'
plan='ops/haunt-build/test_runs/p010-root-repair-20261128/privacy-compatibility-plan.json'
frozen=read(candidate)['files']
hashes={p:sha(p) for p in frozen}
assert hashes==frozen
assert git('rev-parse','--show-toplevel').replace('\\','/')=='C:/AR-Party-Horror'
assert git('branch','--show-current')=='build/haunt-full-roster-20261121'
master='gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md'
row=(ROOT/master).read_text(encoding='utf-8').splitlines()[1080]
assert sha(master)=='ad0e29d731ca8b7eadb8a050351fac6bfb5cf0ad81a107a8741e22d8085de779'
assert hashlib.sha256(row.encode()).hexdigest()=='73bf77df239d2fbfea5aff8e7aacf4df99920006356dd4f676f34efb941bb7ae'
run='ops/haunt-build/test_runs/p010-root-repair-20261128/'
broader=read(run+'server-regression-result.json')
root_before=read(run+'candidate-before.json')
changed=[p for p,v in root_before.items() if sha(p)!=v]
assert not changed
assert sha(run+'server-regression.tap')==broader['logSha256']
probes=read('ops/haunt-build/test_runs/sol-p010-runtime-recheck-20261128/recheck-results.json')
errors=[r['name'] for r in probes['results'] if r['status']=='probe-error']
assert errors==['R2/R4 consumed input before first module setup survives checkpoint']
observations=read('ops/haunt-build/test_runs/sol-p010-runtime-recheck-20261128/first-setup-watermark-observations.json')
source_module='gameplay-dev/minotaur-scene/sandbox/content/profession-faith-leader.cjs'
assert hashes[source_module]==read(prior)['seal']['candidateHashes'][source_module]
log_names=['original-probes.log','focused.tap','adjacent.tap','status-cleanse.tap','recheck-probes.log']
logs={n:{'path':str((OUT/n).relative_to(ROOT)).replace('\\','/'),'sha256':sha(str((OUT/n).relative_to(ROOT)))} for n in log_names}
report={
 'schema':'haunt-build/sol-p010-runtime-recheck/1',
 'reviewer':{'provider':'codex','model':'gpt-6.1-sol','role':'fresh independent bounded review sub-agent','grokSubstitute':False},
 'verdict':'CHANGES_REQUESTED',
 'workspace':{'root':'C:/AR-Party-Horror','branch':git('branch','--show-current'),'headAtEntry':'1f13b903d912b698f173365ef4f6685bcb8cbc7c','headAtSeal':git('rev-parse','HEAD'),'identityVerifiedBeforeWrites':True,'candidateIdentity':'exact seven-file SHA256 manifest; root may advance HEAD'},
 'findings':[
  {'id':'P010-SOL-RECHECK-R1','originalFinding':'P010-SOL-R1','priority':'P2','title':'Preserve shared curse/panic teammate item eligibility while redacting private status details','location':'gameplay-dev/minotaur-scene/sandbox/content/world-runtime.cjs:480',
   'problem':'The new blanket filter removes every other player status, including deliberately shared curse and panic. The existing app cleanseItemRule reads subjectType/subjectId/type to offer teammate targets. On the actual current projection, D08, D72 and D92 all lose player:b despite authoritative active curse/panic; native item command functionality alone does not keep the client journey usable.',
   'evidence':['status-cleanse-runtime.test.cjs:82 shared effects projection fails','status-cleanse-runtime.test.cjs:100 current-epoch HTTP shared panic fails','status-cleanse-runtime.test.cjs:119 actual app target rule fails for D08','Root sealed full server regression:988 passed/991,3 failed,unchanged source hashes','Independent same-file test rerun:14 passed/17,3 failed; recheck-probes reproduces all three unavailable item targets without a browser'],
   'assessment':'Original private fear leakage and private care receipt/result leakage are fixed on this frozen candidate, but R1 is CHANGES_REQUESTED because the fix regresses existing item targeting.',
   'minimalFixContract':'Use the proposed explicit visibility policy: recipient-own full record; unrelated viewers including existing anonymous projection receive only intentionally shared curse/panic markers with exactly subjectType,subjectId,type; other player statuses including fear remain absent. Keep source/expiry/record identity/metadata and private care receipts/results private, anchor/room effects public, and authoritative arrays unchanged. Do not claim concealment of intentionally public curse/panic eligibility or its disappearance.',
   'requiredRegression':'The three unchanged committed tests pass; actual client D08/D72/D92 target rules retain eligible teammates; marker keys are exactly the three allowed fields; recipient full status survives; private fear is absent before/after native T3 clear; care result metadata remains participant-only.'},
  {'id':'P010-SOL-RECHECK-R2','originalFindings':['P010-SOL-R2','P010-SOL-R4'],'priority':'P2','title':'Persist the private input floor when the first begin fails before module initialization','location':'gameplay-dev/minotaur-scene/sandbox/content/profession-faith-leader-runtime.cjs:60','relatedLocations':['gameplay-dev/minotaur-scene/sandbox/content/profession-faith-leader-runtime.cjs:224','gameplay-dev/minotaur-scene/sandbox/content/session-checkpoints.cjs:12','gameplay-dev/minotaur-scene/sandbox/content/runtime.cjs:43'],
   'problem':'inputCommitted consumes seq1 and records the new private floor before the provisional hold clock and F.setup. If that first construction clock throws, or setup throws before creating state.professionFaithLeader, cleanup removes the hold correctly but the module ledger is absent. Checkpoint.pack omits faithLeader entirely and unpack resets inputWatermarks to {}. Rejoined native begin accepts seq1 under a fresh commandId/holdId and can complete 40->50 Sanity. This loses the monotonic consumed input authority that the repair deliberately added.',
   'reproduction':['Fresh explicit gated fixture with no prior Pastoral Care module ledger.','Native authenticated begin consumes seq1; inject setup failure or a clock failure conditional on inputWatermarks.a===1.','Restore normal callbacks. No hold,receipt or heal exists; live retry seq1 is stale.','Checkpoint.pack/validate then unpack and rejoin all actors. The saved faithLeader field is absent and restored native watermark is undefined.','Real native begin with fresh commandId/holdId and consumed seq1 succeeds; native renew at2000/3000/4000 and confirm complete a valid payment.'],
   'observations':observations,
   'attribution':'New bounded repair gap: failed-first-input consumption predates no accepted begin. Not a duplicate paid heal or remotely supplied arbitrary clock claim. Trusted callback/fault injection uses the same setup/clock failure boundary as the new R4 tests.',
   'minimalFixContract':'Preserve consumed input floor across checkpoint even when no source ledger was initialized. Either establish a valid empty module/checkpoint context before consuming input or support separately validated watermark-only adapter persistence; do not fabricate a completed receipt, revive a rejected hold, lower the floor, or modify the accepted source module.',
   'requiredRegression':'Both first-setup and pre-installation construction-clock failures remain cleaned up; Save/restore retains seq1 floor, same/older sequence rejects with fresh commandId/holdId, seq2 works normally, other leaders/recipient holds remain intact.'}
 ],
 'originalFourRecheck':{
  'P010-SOL-R1':'Private fear and raw status metadata hidden, own and anchor visibility retained; CHANGES_REQUESTED due to confirmed shared item target regression.',
  'P010-SOL-R2':'Original ledger identity replacement, exact begin signature deletion/change, watermark value/container replacement reject prepayment with zero heal/clear/receipt. Private floor survives rollback/save once source ledger exists. Outer throwing Map.set produces a fully bound saveable payment and no duplicate. CHANGES_REQUESTED for failed-first-setup floor persistence.',
  'P010-SOL-R3':'PASS bounded native consumer: approved canonical alias mappings complete through actual begin/renew/confirm in both room fixtures. Distinct position/foreign room/frame/invalid actor/disconnect rejects. Existing fixed-role routing remains covered by adjacent tests.',
  'P010-SOL-R4':'PASS ghost-hold cleanup and rejection scope: semantic rejection preserves previous actor/recipient holds and other leader completion; setup/begin/clock failures remove provisional actor hold; fresh input works, no unaccepted token pays. Related watermark persistence residual listed separately.'},
 'privacyCompatibilityPlan':{'path':plan,'sha256':sha(plan),'assessment':'SUPPORTED_MINIMAL_POLICY; not implemented or candidate acceptance','evidence':'Projection-only simulation on cloned snapshots with the actual app.mjs cleanseItemRule changes D08/D72/D92 target eligibility false->true; markers exact keys; private fear absent; own full records retained; authoritative status array unchanged. Explicit user steering authorizes public curse/panic eligibility visibility.','noConcealmentClaimForPublicEligibility':True,'needsImplementationAndUnchangedTests':True},
 'sourceContract':{'priorReview':prior,'sourceContract':'ops/haunt-build/reviews/sol-p010-faith-leader-source-contract.json','consumerContract':'ops/haunt-build/reviews/terra-faith-leader-consumer-contract.json','master':master,'masterSha256':sha(master),'mechanicRow':1081,'rowSha256':hashlib.sha256(row.encode()).hexdigest(),'mechanic':'Distinct teammate; continuous3000ms; T1/T2/T3 +10/+20/+30 Sanity; T3 clears exactly one current fear OR curse. Connected downed recipient allowed; no source-invented HP/cost/cooldown/budget.','sourceModuleReadAndUnchanged':True,'canonicalAnchorAndWorldFirstOrdering':'Documented implementation policies, not new source facts or physical AR claims.'},
 'validation':{
  'originalExactProbes':{'command':'node ops/haunt-build/test_runs/sol-p010-runtime-recheck-20261128/original-probes.cjs','exitCode':1,'probeCount':14,'adaptation':'Only frozen manifest path changed; behavior and original assertions retained. Exact copy is under owned directory.','interpretation':'Two expected obsolete probe assumptions fail: disclosure assertion expects now-hidden private fear; alias probe replaces the now-accepted native hold with a synthetic direct-module hold and lapses. All observations retained. This exit code is not itself a new runtime failure.'},
  'focused':{'command':'node --test gameplay-dev/minotaur-scene/sandbox/content/profession-faith-leader-runtime.test.cjs gameplay-dev/minotaur-scene/sandbox/content/profession-faith-leader.test.cjs','tests':75,'passed':75,'failed':0},
  'adjacent':{'command':'node --test gameplay-dev/minotaur-scene/sandbox/content/runtime.test.cjs gameplay-dev/minotaur-scene/sandbox/content/world-runtime.test.cjs gameplay-dev/minotaur-scene/sandbox/content/web-haunts.test.cjs gameplay-dev/minotaur-scene/sandbox/content/progression.test.cjs','tests':54,'passed':54,'failed':0},
  'statusCleanse':{'command':'node --test --test-reporter=tap gameplay-dev/minotaur-scene/sandbox/content/status-cleanse-runtime.test.cjs','tests':17,'passed':14,'failed':3,'exitCode':1,'note':'Existing test runner creates/closes its own ephemeral fixture HTTP servers; no standalone application/server launch or browser session.'},
  'independentNativeProbes':{'command':'node ops/haunt-build/test_runs/sol-p010-runtime-recheck-20261128/recheck-probes.cjs','exitCode':1,'probeCount':len(probes['results']),'passedProbeCount':len(probes['results'])-len(errors),'failedAssertions':errors,'results':'ops/haunt-build/test_runs/sol-p010-runtime-recheck-20261128/recheck-results.json','meaning':'One expected-contract failure reproduces the consumed first-input floor persistence finding; remaining assertions pass. Plan simulation is explicitly not implemented behavior.'},
  'rootBroaderRegression':{'result':run+'server-regression-result.json','log':run+'server-regression.tap','logSha256':broader['logSha256'],'tests':991,'passed':988,'failed':3,'rootReportedSourceChanges':broader['changedDuringRun'],'independentlyVerifiedSourceHashCount':len(root_before),'independentChangesAtSeal':changed,'interpretation':'Adopted only as frozen source-stable regression evidence. All three failures independently reproduced in status-cleanse file.'},
  'logs':logs},
 'phaseArchive':{'status':'REMAINING_FUTURE_CAMPAIGN_WORK','observed':'After manually changing phase following first incomplete begin or paid completion, fresh phase checkpoint rejects; paid receipt history remains. Current DEV_FINALE STOP/current-phase save is supported.','requiredFutureContract':'Archive completed per-phase receipts/provenance while preserving run retry and monotonic input authority, revoke gestures, and support current phase setup/checkpoint. Never silently delete committed history.','noCampaignIntegrationClaim':True},
 'scope':{'P91ProductionCatalogPresent':False,'fixture':'Explicit temporary in-process C.professions row; genuine profile/progression primitives; unpublished selected tier fixture; actual native runtime.command for behavior. Fixture restored in finally.','writes':['ops/haunt-build/reviews/sol-p010-runtime-recheck-20261128.json','ops/haunt-build/test_runs/sol-p010-runtime-recheck-20261128/'],'noGameplayQueueCommitDeploySubagentEdits':True,'excludedClaims':['whole P91 acceptance','P91 tier publication','UI/390px native journey','physical phone/AR','campaign phase integration','whole roster','Grok acceptance','live deployment']},
 'seal':{'manifest':candidate,'manifestSha256':sha(candidate),'frozenCandidateHashes':hashes,'hashesMatchedBeforeAndAfterNativeProbes':True,'acceptedSourceModuleUnchanged':True,'protectedSourceManifest':'gameplay-dev/full-roster-20261121/source-manifest.json','protectedSourceManifestSha256':sha('gameplay-dev/full-roster-20261121/source-manifest.json'),'sharedActiveH011I011Paths':'No source/shared-path edits by reviewer; root broader tracked source snapshot remains unchanged at this seal.','routing':'ops/haunt-build/test_runs/p010-root-repair-20261128/recheck-routing.json'},
 'at':datetime.datetime.now(datetime.timezone.utc).isoformat()
}
REVIEW.write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8')
(OUT/'seal.json').write_text(json.dumps({'verdict':report['verdict'],'head':git('rev-parse','HEAD'),'candidateHashes':hashes,'reviewSha256':sha(str(REVIEW.relative_to(ROOT))),'rootTrackedSourcesStable':not changed,'failedProbeAssertions':errors,'logs':logs},indent=2)+'\n',encoding='utf-8')
print(json.dumps({'verdict':report['verdict'],'findings':len(report['findings']),'probes':len(probes['results']),'failedAssertions':errors,'candidateHashesStable':True,'rootTrackedSourceCount':len(root_before),'report':str(REVIEW)}))
