'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto'),A=require('node:assert/strict');
const root=path.resolve(__dirname,'../../../..'),lane='ops/haunt-build/test_runs/sol-i011-lifecycle-recheck-20261128',reportPath='ops/haunt-build/reviews/sol-i011-lifecycle-recheck-20261128.json';
A.equal(process.cwd().toLowerCase(),root.toLowerCase());
const read=p=>JSON.parse(fs.readFileSync(path.join(__dirname,p),'utf8'));
const before=read('inputs-before.json'),after=read('inputs-after.json'),source=read('source-evidence.json'),commands=read('commands.json'),ancestry=read('ancestry-control.json');
const git=(...args)=>cp.execFileSync('git',args,{cwd:root,encoding:'utf8'});
A.equal(git('branch','--show-current').trim(),'build/haunt-full-roster-20261121');
const inspectCommands=[['rev-parse','--show-toplevel'],['branch','--show-current'],['rev-parse','HEAD'],['show','--format=fuller','--stat','a97617b83bb8e047a471da130291f6566e9c9750'],['diff','a97617b^','a97617b','--','gameplay-dev/minotaur-scene/sandbox/content/monster-control-items.cjs','gameplay-dev/minotaur-scene/sandbox/content/monster-control-items.test.cjs']];
fs.writeFileSync(path.join(__dirname,'inspection.raw.txt'),inspectCommands.map(args=>'$ git '+args.join(' ')+'\n'+git(...args)).join('\n'));
const changed=Object.keys(before.hashes).filter(p=>before.hashes[p]!==after.hashes[p]);A.deepEqual(changed,[]);
const c='gameplay-dev/minotaur-scene/sandbox/content/monster-control-items.cjs';
const probeCommand=commands.find(x=>x.label==='independent').command;
const evidence={command:probeCommand,cwd:root,rawLog:lane+'/independent.tap',rawObservations:lane+'/independent-observations.json'};
const report={
 schema:'haunt-build/sol-i011-lifecycle-recheck/1',at:new Date().toISOString(),reviewer:'User-assigned independent Codex gpt-6.1-sol subscription reviewer; no delegates or paid API',
 verdict:'NEEDS_CORRECTION_ISOLATED_CONTRACT',
 summary:'All six original defect reproductions pass. One newly introduced mutation regression and two separately verified inherited residual API/structural-contract defects remain. No consumer acceptance.',
 workspace:{actualCwd:root,branch:before.branch,requestedCandidate:'a97617b83bb8e047a471da130291f6566e9c9750',headBefore:before.head,headAfter:after.head,staleParentDUsed:false,unrelatedHeadChangesAreNotCandidateChanges:true},
 integrity:{frozenManifest:'ops/haunt-build/test_runs/i011-root-lifecycle-20261128/candidate.json',allThreeWorkingFilesMatchManifestAndCandidateCommit:true,beforeManifest:lane+'/inputs-before.json',afterManifest:lane+'/inputs-after.json',protectedFileCount:Object.keys(before.hashes).length,changedInputs:changed,allProtectedOriginalSolRootTerraArtifactsUnchanged:true,copiedProbeIdenticalToOriginal:true,probeSource:'ops/haunt-build/test_runs/sol-i011-review-20261128/contract-probes.cjs',probeExecutedOnlyFromOwnedSameDepthCopy:lane+'/contract-probes.cjs',candidateHashes:Object.fromEntries(Object.entries(after.hashes).filter(([p])=>p.startsWith('gameplay-dev/minotaur-scene/sandbox/content/monster-control-items.')))},
 sourceContract:{path:'ops/haunt-build/reviews/sol-i011-monster-control-source-contract.json',sha256:after.hashes['ops/haunt-build/reviews/sol-i011-monster-control-source-contract.json'],requirements:source,masterPath:'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md',masterSha256:after.hashes['gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md'],masterLine14DefersToL14:true,status:'L14 DRAFT proposal, NOT user-locked; available=false',parameters:{D213:{line:81,baseUsesPreAffinity:3,sanityCost:10,durationMs:10000,cooldownMs:20000,behavior:'Clear only selected current using-actor lock and matching chasing pointer; lose only this pair node knowledge for 10s.'},D227:{line:108,baseUsesPreAffinity:2,sanityCost:10,durationMs:10000,cooldownMs:30000,behavior:'Pin one same-instance monster actual node for 10s; targeting remains permitted.'}},sourceRestrictionsNotInvented:'No species/positive HP/active flag/LOS/range/same-node requirement, attack suppression, resource refill, additional CD, or duration stacking rule added.'},
 priorFindings:[
  {id:'I011-SOL-01',status:'PASS_ORIGINAL_REPRODUCTION',evidence:'Copied probes 32-34 and independent 1-5: absent/copied-marker live replacement is unaffected, unrelated pairs/movement remain usable, tick retires old effect at40000 with no refund, detached mismatch remains strict. Fresh subsequent payment residual is separately recorded.'},
  {id:'I011-SOL-02',status:'PASS_ORIGINAL_LIVE_REPRODUCTION_WITH_REMAINING_CONTRACT_DEFECTS',evidence:'Copied probe50 and independent6-8: cleanup before/after advancement, exact historical retry, absolute CD/stock retained, archived phases unique, pending plans revoked. New invalid-operation mutation and restored next-use problems recorded separately.'},
  {id:'I011-SOL-03',status:'PASS_ORIGINAL_REPRODUCTION',evidence:'Copied probes37/48 and independent10: current refill, clearedCD, spent/zero stock mismatches rejected; later consumption, transfer and changed current Sanity accepted. Cross-receipt history contradiction is separately recorded.'},
  {id:'I011-SOL-04',status:'PASS_ORIGINAL_REPRODUCTION',evidence:'Copied probes38/47 and independent5/10: unknown receipt monster, identity map mismatch/duplicate, physical descriptor/canonical node mismatch rejected; explicit retired historical identity accepted.'},
  {id:'I011-SOL-05',status:'PASS',evidence:'Copied probes22/45, independent11/12: reset before/during prepare clock callback including throws prevents token/payment.'},
  {id:'I011-SOL-06',status:'PASS',evidence:'Copied probe30 and independent13: repeatedly commit token that recognized original receipt; immutable exact result, no debit; conflict/reset rejection preserved.'}
 ],
 findings:[{
  id:'I011-RECHECK-01',priority:'P2',title:'Keep prepare atomic when an implicit phase transition later fails admission',location:{path:c,lineStart:277,lineEnd:280},introducedByCandidate:true,
  reproduction:'Pay D227 at0; reset; set campaign.phaseId=two; call prepare with unknown actor (or invalid target, unexpired CD, negative clock, or ENDED lifecycle).',
  expected:'prepare rejects without mutating the store. Source narrowIsolatedAuthorAPI explicitly specifies prepare: No mutations, and invalid admission must be0mutation.',
  actual:'collect calls transition before validating runtime, actor, target or clock. prepare throws, but store phaseId changes one->two, phaseClosed true->false and archivedPhases []->[one]; transition also increments RESET. No additional resource debit.',
  cause:'The new collect first line performs a real transition before any admission or clock validation and before prepare captures its rollback/authority state.',
  minimalCorrectionContract:'Keep explicit transitionPhase as the mutating lifecycle API. Make prepare pure, or stage the closed-prior-phase namespace view without publishing it or changing RESET, then publish only inside a successful atomic commit after all source/admission/time/writability validation. Invalid actor/target/CD/clock/lifecycle and throwing callbacks must preserve phaseClosed, archives, store identity/content and pending-authority epoch. Preserve successful explicit before/after-cleanup transitions and paid history.',
  evidence:{...evidence,probes:[16,17,18,19,20],ancestry:lane+'/ancestry-control.json',parentControl:'a97617b^ rejects unknown actor without mutation; a97617b mutates to phase two before the same rejection.'}
 }],
 residualContractDefects:[{
  id:'I011-RECHECK-02',priority:'P2',title:'Permit a fresh paid effect after a validated restore with only retired marker history',location:{path:c,lineStart:508,lineEnd:514},introducedByCandidate:false,classification:'INHERITED_RESIDUAL_CONTRACT_DEFECT; not a new Terra regression',
  reproduction:'Pay D227 at0; at30000 tick removes expired effects (or reset closes the phase, optionally transitionPhase to two). JSON-copy state into a new runtime; validateState=true and bindRestored=true. Use remaining stock with a new command at30000. Also reproduce on live same-ID replacement with a copied old marker.',
  expected:'A current valid monster with remaining owned stock and completed absolute CD can receive a new paid effect without inheriting retired authority.',
  actual:'New use rejects Monster-control transaction destination is not writable despite all fields being writable. No debit occurs. bindRestored loops only effects, so a store with effects=[] never populates MONSTER_INSTANCES; commit creates instance:2 while current marker still says instance:1, and staged validStore rejects the mismatch. A marker-less fresh replacement succeeds and unchanged in-process entity succeeds; copied-marker replacement fails.',
  minimalCorrectionContract:'Define the trusted restored/current entity identity path for effects=[] and historical markers. Either explicitly validate and rebind a current identity when legitimate, or transactionally mint a fresh identity for a real current unbound/replaced entity and stage its marker consistently. A copied JSON marker must never grant old active authority. Keep detached malicious active-state validation strict, preserve old historical receipt/identity bytes and all resources, and prove both restored expired/reset stores and copied-marker live replacement can receive a fresh source-valid use.',
  evidence:{...evidence,probes:[21,22,23,24],passingCauseControls:[27,28],ancestry:lane+'/ancestry-control.json',relatedSourceLines:[174,175,406,429]}
 },{
  id:'I011-RECHECK-03',priority:'P2',title:'Reject internally contradictory paid stock history',location:{path:c,lineStart:225,lineEnd:228},introducedByCandidate:false,classification:'INHERITED_RESIDUAL_STRUCTURAL_CONTRACT_DEFECT; not a new Terra regression or proven refund exploit',
  reproduction:'Pay both D227 uses at0 and30000 and reset. Keep genuine receipt1 usesAfter=1; alter only receipt2 usesAfter from0 to2. Present item remains uses0, spent=true, readyAt60000. validateState(candidate,30000) returns true.',
  expected:'For the same stable item, a later paid use must have usesAfter strictly below an earlier proven post-payment stock bound. Existing contract forbids restore/refill; legitimate intervening consumption can lower the value further. No new resource timing restriction is needed.',
  actual:'Validation compares present stock separately against each receipt, but never reconciles receipts with each other. Thus contradictory history1->2 after a further debit is accepted. Control confirms present stock refill still rejects, so this is an internal ledger consistency defect, not a claim that arbitrary forged data is authentic or that this alone refunds stock.',
  minimalCorrectionContract:'Validate per-item receipt progression using authenticated structural commit order (for example the canonical effect sequence), allowing gaps from other item consumption while requiring strictly decreasing paid post-use bounds. Preserve transfer, arbitrary legitimate current Sanity and source-defined CD arithmetic. Do not treat missing history or cryptographic authorship as solved.',
  evidence:{...evidence,probes:[25],passingBoundaryControl:29,ancestry:lane+'/ancestry-control.json'}
 }],
 verification:{commands,independent:{tests:29,pass:19,fail:10,failuresMap:{'16-20':'I011-RECHECK-01','21-24':'I011-RECHECK-02','25':'I011-RECHECK-03'},qualification:'Assertions test required behavior and intentionally fail on demonstrated defects; no harness failures.'},ancestryControl:ancestry,rawInspection:lane+'/inspection.raw.txt'},
 boundedPasses:[
  'Exact source hashes/row hashes and gated metadata; both-room original probes verify exact3/2 uses,10Sanity,10s duration,20/30s CD and expiry at10000.',
  'D213 selected user/monster pair masking, current lock/chasing clear, unrelated pointer preservation; D227 node gate and unchanged target/attack semantics at isolated helper level.',
  'Live marker-less/copied-marker replacement and unrelated behavior through expiry, exact absolute timing, no queued movement/no refund; detached malformed data does not use live filtering.',
  'Reset before/after advancement; pending token revocation; archived phase uniqueness; no returning to archived namespace; exact historical retry survives depleted/transferred item and changed/disconnected/dead current actor with valid structural identity.',
  'Required phaseClosed,archivedPhases,identities are enforced. Missing older fields fail closed without silent promotion. Valid retired historical monster identity survives; unknown/mismatched identities fail.',
  'Detached validation/binding malformed candidates are atomic; unknown source/entity, node/physical descriptor/provenance/future times, refund/clearedCD/spent mismatch reject without state mutation.',
  'Reset epoch and throwing callback checks, repeated duplicate-recognized token retries, reentrant nested different-token valid payment and outer stale rejection remain correct.'
 ],
 integrationGaps:[
  'World.canTarget/trackNode and actual knowledge through glow/distraction/last-known fallbacks remain unwired and untested here.',
  'World movement, direct profession pushback, same-instance placement and alternate monster representations need all real producer gates; helper success is not consumer acceptance.',
  'Authenticated runtime command ledger ordering, checkpoint loader atomic resource/state validation and trusted binding, privacy projections, UI/catalog and physical phone integration remain pending.',
  'Older schema fails closed; trusted legacy migration/discard policy remains future integration. No silent promotion or migration acceptance.',
  'Grok ENV_BLOCKED is a separate gate; no Grok, whole-I011, whole-HAUNT, deployment, phone or real consumer claim.'
 ],
 acceptance:{available:false,isolatedModuleAccepted:false,runtimeConsumers:false,checkpointLoader:false,sourceIdPromotion:false,wholeI011:false,wholeHaunt:false,phone:false,grok:false,grokStatus:'ENV_BLOCKED_SEPARATE',serverRestart:false,deployed:false},
 routing:{path:'ops/haunt-build/test_runs/hi-followup-20261128/recheck-routing.json',sha256:after.hashes['ops/haunt-build/test_runs/hi-followup-20261128/recheck-routing.json'],actual:'Preconsulted weak coder/opus heuristic mapped to available user-assigned independent Codex gpt-6.1-sol subscription; no reroute, delegates or added paid API'},
 ownership:{onlyWritten:[reportPath,lane+'/**'],gameplaySourceQueueContinuationOriginalEvidenceReadOnly:true,noCommitWorktreeBranchSwitchServerRestartDeployDelegates:true,brainContextReadOnlyConsulted:true,noBrainWritebackBecauseOutsideAllowedWriteScope:true},
 disposition:'Keep D213/D227 unavailable. Correct the new prepare mutation regression and the explicitly separated residual API/structural-contract defects, then rerun targeted independent probes. Consumer/phone/Grok gates remain separate. Bounded report complete; no root task polling.'
};
A.equal(fs.existsSync(path.join(root,reportPath)),false,'new report only');
fs.writeFileSync(path.join(root,reportPath),JSON.stringify(report,null,2)+'\n');
const artifacts=[reportPath,...fs.readdirSync(__dirname).filter(p=>fs.statSync(path.join(__dirname,p)).isFile()).map(p=>lane+'/'+p)];
const hashes=Object.fromEntries(artifacts.map(p=>[p,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex')]));
fs.writeFileSync(path.join(__dirname,'artifact-hashes.json'),JSON.stringify(hashes,null,2)+'\n');
console.log(JSON.stringify({report:reportPath,verdict:report.verdict,newRegressions:report.findings.length,inheritedResiduals:report.residualContractDefects.length,protectedInputsUnchanged:changed.length===0,focused:commands[0].counts,copiedOriginal:commands[1].counts,independent:commands[2].counts}));
