import datetime,hashlib,json,pathlib,subprocess
ROOT=pathlib.Path('C:/AR-Party-Horror')
REL='ops/haunt-build/test_runs/sol-i011-residual-recheck-20261129'
OWN=ROOT/REL
REPORT='ops/haunt-build/reviews/sol-i011-residual-recheck-20261129.json'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def load(p):return json.loads((OWN/p).read_text())
def write(p,v):p.write_text(json.dumps(v,indent=2)+'\n',encoding='utf-8')
now=lambda:datetime.datetime.now(datetime.timezone.utc).isoformat()
before=load('inputs-before.json')
final={p:{'sha256':sha(ROOT/p),'size':(ROOT/p).stat().st_size} for p in before}
changed=[p for p in before if before[p]!=final[p]]
write(OWN/'inputs-final.json',final)
assert changed==[],changed
pre=load('preflight.json');commands=load('commands.json');preservation=load('preservation.json')
expected=[(18,18,0),(50,50,0),(29,27,2),(29,29,0),(34,34,0)]
assert [(x['counts']['tests'],x['counts']['pass'],x['counts']['fail']) for x in commands]==expected
raw=(OWN/'raw-old-diagnostics.tap').read_text()
assert [line.split(' - ')[0] for line in raw.splitlines() if line.startswith('not ok')]==['not ok 27','not ok 29']
candidate=json.loads((ROOT/'ops/haunt-build/test_runs/i011-root-residual-20261129/candidate.json').read_text(encoding='utf-8-sig'))
artifacts={p.relative_to(ROOT).as_posix():{'sha256':sha(p),'size':p.stat().st_size} for p in sorted(OWN.rglob('*')) if p.is_file() and p.name not in ['artifact-manifest.json','final-verification.json']}
write(OWN/'artifact-manifest.json',artifacts)
report={
 'schema':'haunt-build/sol-i011-residual-recheck/1',
 'atUtc':now(),
 'reviewer':'Fresh user-assigned independent bounded Codex gpt-6.1-sol/high source-contract reviewer; no subdelegation or other-lane polling',
 'verdict':'PASS_BOUNDED_ISOLATED_RESIDUAL_CONTRACT',
 'summary':'No findings. RECHECK01/02/03 satisfy their correction contracts on exact frozen candidate files. No new validation/staging/identity/phase/callback regression demonstrated. Runtime and full acceptance remain outside scope.',
 'findings':[],
 'minimalCorrectionsRequired':[],
 'workspace':{
  'actualCwd':'C:/AR-Party-Horror',
  'branch':'build/haunt-full-roster-20261121',
  'requestedCandidate':'52dff31c5649b2c5401c0e6a8468336e0439bbd4',
  'firstToolPreflight':{'command':'Get-Location; git branch --show-current; git rev-parse HEAD; git status --short','cwd':'C:/AR-Party-Horror','observedBranch':'build/haunt-full-roster-20261121','observedHead':'52dff31c5649b2c5401c0e6a8468336e0439bbd4','timestampQualification':'Executed first actual workdir command in this review. No separate UTC start/end timestamp captured for this preliminary read; not fabricated.'},
  'testExecutionPreflight':pre,
  'headAfterTests':preservation['headAfter'],
  'headMovementQualification':'Concurrent shared campaign advanced HEAD from initially observed candidate to 9a1c959e1737f7fdb38a550e3f07575467e66b63 before probe execution. All three I011 files match frozen manifest and git-show candidate blobs exactly; protected sources/evidence unchanged during tests and final verification. No commit/branch switch performed by reviewer.',
  'staleParentDUsed':False,'url':'Not applicable: bounded local source/API review; no live release requested'},
 'integrity':{
  'frozenManifest':'ops/haunt-build/test_runs/i011-root-residual-20261129/candidate.json',
  'frozenManifestSha256':final['ops/haunt-build/test_runs/i011-root-residual-20261129/candidate.json']['sha256'],
  'candidateHashes':candidate['sourceFiles'],
  'allThreeMatchWorkingFilesAndCandidateCommit':True,
  'protectedFileCount':len(before),'changedInputs':changed,
  'protectedOriginalSolTerraRootReportsScriptsAndLogsUnchanged':True,
  'beforeManifest':REL+'/inputs-before.json','afterManifest':REL+'/inputs-after.json','finalManifest':REL+'/inputs-final.json',
  'artifactManifest':REL+'/artifact-manifest.json',
  'copyAudit':REL+'/copy-audit.json',
  'originalInPlaceExecution':False},
 'reviewedContracts':[
  {'path':p,'sha256':final[p]['sha256']} for p in [
   'ops/haunt-build/reviews/terra-i011-residual-repair-20261129.json',
   'ops/haunt-build/reviews/sol-i011-lifecycle-recheck-20261128.json',
   'ops/haunt-build/reviews/sol-i011-monster-control-source-contract.json']
 ],
 'rechecks':[
  {'id':'I011-RECHECK-01','status':'PASS',
   'source':'monster-control-items.cjs: phaseView/collect/prepare/commit; full candidate parent diff inspected',
   'evidence':['module tests 17 and original phase-cleanup controls','adapted rechecks 6-8,11-15,16-20,26','fresh residual probes 1-16'],
   'conclusion':'prepare stages a cloned phase view without publishing store/archive/closed-state or changing RESET authority. Successful and rejected prepare preserve ledger bytes, store reference and nested arrays. Invalid actor/target/CD/clock/lifecycle and throwing clock callbacks leave ledger unchanged; existing peer token still commits after restored admission context. Writability failures and throwing commit clock publish no payment, phase or marker; peer token remains valid. Successful payment publishes phase once, revokes peer pending authority, retains exact completed-token retry and retryPaid. Explicit transitionPhase and reset before/after phase advancement pass. Callback-owned lifecycle mutations are retained while outer stale payment rejects.'},
  {'id':'I011-RECHECK-02','status':'PASS',
   'source':'monster-control-items.cjs: stagedMonster/stagedContext validation followed by atomic write and private binding',
   'evidence':['original probes 32-34,38,39','adapted rechecks 1-5,21-24,27-28','fresh residual probes 17-25'],
   'conclusion':'D213 and D227 fresh paid use succeeds after validated restored expiry/reset/reset-transition with effects=[], preserving old receipt and minting fresh identity. Copied old marker replacements receive new identity. During old active interval, copied replacement cannot inherit old pair/position authority; separate valid source item can pay for a new effect with old effect retired and old receipt/entity preserved. Read-only marker failure stages no binding/payment; later valid use succeeds. Detached malformed active state still rejects validateState/bindRestored atomically. Trusted bindRestored remains loader-only; no untrusted JSON authority claim.'},
  {'id':'I011-RECHECK-03','status':'PASS',
   'source':'monster-control-items.cjs: canonical positive effect ID regex and per-item sorted stock map',
   'evidence':['module test18','adapted rechecks25 and29','fresh residual probes26-34'],
   'conclusion':'Per-item usesAfter strictly decreases in canonical numeric effect-sequence order; equal/increasing stock rejects. Receipt array reorder and sequence/stock gaps remain valid. Zero, padded, signed, decimal, exponential and unsafe effect sequences reject. Cross-receipt time or Sanity continuity constraints were not invented; exact per-row time/cost arithmetic and present-resource bounds remain enforced. This is structural validation, not cryptographic provenance or a missing-history solution.'}
 ],
 'sourceParameters':{
  'sourcePath':'sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md',
  'sourceSha256':final['sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md']['sha256'],
  'status':'DRAFT proposal, not user-locked; available=false',
  'D213':{'line':81,'baseUsesPreAffinity':3,'sanityCost':10,'durationMs':10000,'cooldownMs':20000,'rowSha256':'b797ba46664c1f884a8186ea837b05bb322388a65cec5a4b9d1f91c3b31ef3e8'},
  'D227':{'line':108,'baseUsesPreAffinity':2,'sanityCost':10,'durationMs':10000,'cooldownMs':30000,'rowSha256':'99278d2f8c019b111ab90fdea015139fa5333a3a8a0287650054d617ce4fbf38'},
  'exactSourceBytesRowsAndBothRoomParametersVerifiedByCopiedModuleAndOriginalProbes':True,
  'newSpeciesHpLosRangeAttackOrResourceTimeConstraintsInvented':False},
 'verification':{
  'driverCommand':['C:/Users/ianmy/AppData/Local/Programs/Python/Python311/python.exe',REL+'/run-review.py'],
  'driverCwd':'C:/AR-Party-Horror',
  'commands':commands,
  'freshFocusedProbeCount':34,
  'probeCopying':'Every probe executed from reviewer-owned same-depth folder. Original module test preserved byte-exact then copied with only three require-path adjustments; original 50 and raw29 copies byte-exact. All prior sealed evidence read-only.',
  'writePathInspection':'contract and independent scripts write only observations under their own __dirname; module tests only read source. Supplemental script has no file writes. Drivers write only owned evidence and this assigned report.',
  'rawOldDiagnostics':{'tests':29,'pass':27,'fail':2,'exitCode':1,'failedProbeNumbers':[27,29],
   'classification':'Expected old-bug assertions, not new gameplay defects. #27 asserts restored fresh payment must fail; candidate succeeds. #29 asserts contradictory stock must validate; candidate correctly rejects.',
   'rawLog':REL+'/raw-old-diagnostics.tap','rawObservationCopy':REL+'/raw-old-observations.json'},
  'adaptedDiagnostics':{'tests':29,'pass':29,'fail':0,'exitCode':0,
   'changes':'Only diagnostic27 now requires restored success/fresh identity, removing obsolete marker-deletion workaround; diagnostic29 now requires contradictory history rejection. Observation booleans/titles updated honestly. All other tests unchanged.',
   'diff':REL+'/diagnostic-expectations.diff',
   'qualification':'The second rejection in diagnostic29 is not independently attributed to current-resource bounds because its candidate also contains contradictory history. Separate untouched original resource-tamper tests verify current refill/CD/spent rejection.'},
  'inspection':REL+'/inspection.json',
  'testScope':'Useful focused isolated module/contract probes only. No broad unrelated suite or root broad-server run claimed.'},
 'routing':{'path':'ops/haunt-build/test_runs/i011-root-residual-20261129/routing.json','sha256':final['ops/haunt-build/test_runs/i011-root-residual-20261129/routing.json']['sha256'],'actual':'Root consulted no-match coder/opus heuristic, mapped explicitly authorized available Codex gpt-6.1-sol/high. No new route, model switch, delegate or added API spend.'},
 'acceptance':{
  'boundedResidualSourceContract':True,'isolatedCandidateWithinReviewedScope':True,
  'available':False,'sourceIdPromotion':False,'runtimeConsumers':False,'worldIntegration':False,'checkpointLoader':False,'ui':False,'catalog':False,'native':False,'physicalPhone':False,'grok':False,'grokStatus':'ENV_BLOCKED_SEPARATE_GATE','fullI011':False,'fullHaunt':False,'restart':False,'deployed':False},
 'limits':[
  'Review covers exact I011 candidate module/test/metadata and stated residual contracts; API fixture behavior does not prove actual runtime or World consumers.',
  'Checkpoint loader atomic resource/state validation and trusted binding remain root integration responsibilities. No checkpoint-loader acceptance.',
  'D213/D227 remain unavailable DRAFT. Alternate entity providers, real knowledge/movement producer gates, authenticated runtime retry ordering and public privacy projections require separate integration review.',
  'No global shared-workspace preservation claim: other lanes may change unrelated files/HEAD. 65 listed protected source/evidence inputs remained byte-identical.',
  'No runtime/World/UI/catalog/native/phone/Grok/full-I011 or deployment acceptance.'
 ],
 'ownership':{'onlyWritten':[REPORT,REL+'/**'],'sourceCodeQueueContinuationReadOnly':True,'noOriginalEvidenceOverwrite':True,'noCommitBranchSwitchWorktreeRestartDeploySubdelegation':True,'noOtherLanePolling':True,'studioBrainContextReadOnlyConsulted':True,'noBrainWritebackBecauseOutsideAuthorizedWriteScope':True},
 'disposition':'Bounded review complete. No source correction requested. Root may use this as isolated residual-contract evidence only; retain all separate consumer/release gates.'
}
write(ROOT/REPORT,report)
write(OWN/'final-verification.json',{'atUtc':now(),'report':REPORT,'reportSha256':sha(ROOT/REPORT),'reportParses':True,'protectedFileCount':len(before),'changedInputs':changed,'candidateHashesVerified':candidate['sourceFiles'],'artifactManifestSha256':sha(OWN/'artifact-manifest.json'),'headObserved':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()})
print(json.dumps({'report':REPORT,'verdict':report['verdict'],'protectedFiles':len(before),'changedInputs':changed,'reportSha256':sha(ROOT/REPORT)}))
