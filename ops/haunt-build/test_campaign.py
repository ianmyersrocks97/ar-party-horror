import concurrent.futures
import copy
import hashlib
import json
import subprocess
import tempfile
import time
import unittest
from pathlib import Path

import campaign as c


class QueueProofTests(unittest.TestCase):
    """All provider receipts below are SYNTHETIC FIXTURES, never real reviews."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='haunt-queue-v2-')
        self.root = Path(self.tmp.name)
        self.old_root, self.old_ops = c.ROOT, c.OPS
        c.ROOT, c.OPS = self.root, self.root / 'ops/haunt-build'
        c.OPS.mkdir(parents=True)
        self.put('design.md', 'Source effect: restore 20 Sanity.\n')
        self.put('src/item.cjs', 'module.exports = 20;\n')
        self.put('src/other.cjs', 'module.exports = 30;\n')
        self.put(c.CONTENT+'catalog.cjs', 'module.exports={itemTypes:[{id:"D01"}],professions:[{id:"profession-1"}],scenarios:[{id:"H0-01.fixture"}]};')
        self.put('HAUNT-DEVELOPMENT.md','Fixture source\n')
        self.put(c.BOSSES,'H0-01 fixture haunt source\n')
        self.put(c.EXPANSION,'No expansion fixture\n')
        roster = {'items':[{'id':'D01','name':'Fixture','designStatus':'DRAFT','sources':[{'file':'design.md','line':1}],
                   'rules':{'source':{'file':'design.md','line':1},'status':'DRAFT','primaryEffect':'Restore20 Sanity'}}],
                  'professions':[{'id':'profession-1','name':'Fixture','designStatus':'DRAFT','sources':[{'file':'design.md','line':1}],
                      'tiers':[{'tier':1,'name':'Fixture T1','effect':'20','source':{'file':'design.md','line':1}}]}]}
        self.put(c.ROSTER,roster)
        self.put(c.CONTENT+'dressing/catalog.private.json',{'entries':[{'id':'asset1','name':'Fixture asset','rightsStatus':'UNVERIFIED'}]})
        (self.root/'shared').mkdir()
        subprocess.run(['git','init','-q'],cwd=self.root,check=True)
        subprocess.run(['git','-c','user.name=Fixture','-c','user.email=fixture@example.invalid','add','.'],cwd=self.root,check=True)
        subprocess.run(['git','-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','Synthetic test fixture'],cwd=self.root,check=True)
        self.commit = c.git('rev-parse','HEAD')
        self.db = c.connect(c.OPS/'queue.sqlite3')
        c.audit(self.db)

    def tearDown(self):
        self.db.close()
        c.ROOT, c.OPS = self.old_root, self.old_ops
        self.tmp.cleanup()

    def put(self,path,value):
        p=self.root/path;p.parent.mkdir(parents=True,exist_ok=True)
        p.write_text(json.dumps(value,sort_keys=True) if isinstance(value,(dict,list)) else value,encoding='utf-8')
        return path

    def hashed(self,path):
        return {'path':path,'sha256':c.digest(self.root/path)}

    def add(self,id_='I-001',**extra):
        c.enqueue(self.db,{'id':id_,'stream':'I','entries':['item:D01'],'owned_paths':['src/item.cjs'],**extra})
        return dict(self.db.execute('SELECT * FROM jobs WHERE id=?',(id_,)).fetchone())

    def ready_for_review(self,id_='I-001'):
        self.add(id_)
        row=c.claim(self.db,'fixture-builder',stream='I')
        self.assertEqual(row['id'],id_)
        c.transition(self.db,id_,'TESTING',owner='fixture-builder')
        c.transition(self.db,id_,'REVIEW',owner='fixture-builder')
        return dict(self.db.execute('SELECT * FROM jobs WHERE id=?',(id_,)).fetchone())

    def bundle(self,row,stage='SECTION_ACCEPTED',register=True):
        bindings=c.row_bindings(self.db,row,c.manifest_index());keys=[b['key'] for b in bindings]
        sources=[self.hashed('src/item.cjs')]
        proof={'schema':c.PROOF_SCHEMA,'stage':stage,'job_id':row['id'],'job_revision':row['revision'],'contract_version':row['contract'],
               'candidate_commit':self.commit,'merged_commit':self.commit,'entries':bindings,'source_files':sources}
        for role in ['builder','reviewer','sol']:
            ref='native:synthetic-fixture-'+role+'-'+row['id']
            raw=self.put('evidence/'+role+'-raw-'+row['id']+'.json',{'synthetic_fixture':True,'result_ref':ref})
            doc={'schema':'haunt-worker-result/1','result_ref':ref,'provider':'native','job_id':row['id'],'job_revision':row['revision'],
                 'role':role,'identity':'fixture-'+role,'model':'fixture-'+role+'-model','candidate_commit':self.commit,
                 'verdict':'READY_FOR_REVIEW' if role=='builder' else 'PASS','entries':keys,'raw_result':self.hashed(raw)}
            if role=='sol':doc['requirements_accepted']=keys
            path=self.put('evidence/'+role+'-'+row['id']+'.json',doc)
            if register:c.register_result(self.db,path,ref,'fixture-supervisor')
            proof[role]={'result_ref':ref,'identity':doc['identity'],'model':doc['model'],**self.hashed(path)}
        log=self.put('evidence/log-'+row['id']+'.txt','SYNTHETIC test fixture log, one meaningful assertion\n')
        result={'schema':'haunt-test-result/1','job_id':row['id'],'job_revision':row['revision'],'contract_version':row['contract'],
                'commit':self.commit,'entries':keys,'source_files':sources,'exit_code':0,'failures':0,'tests_run':1,
                'command':['fixture-test','restore20'],'completed_at':time.time(),'log':self.hashed(log)}
        path=self.put('evidence/test-'+row['id']+'.json',result)
        proof['tests']=[self.hashed(path)]
        path=self.put('evidence/proof-'+stage+'-'+row['id']+'.json',proof)
        return path,proof

    def promote(self):
        row=self.ready_for_review()
        for stage in ['SECTION_ACCEPTED','INTEGRATED','SYSTEM_VERIFIED']:
            path,proof=self.bundle(row,stage)
            c.transition(self.db,row['id'],stage,[path])
            if stage=='SECTION_ACCEPTED':c.transition(self.db,row['id'],'INTEGRATING')
        return row,path,proof

    def test_restart_retains_claim_and_owner_heartbeat(self):
        self.add();first=c.claim(self.db,'one',stream='I');self.db.close();self.db=c.connect(c.OPS/'queue.sqlite3')
        self.assertIsNone(c.claim(self.db,'two',stream='I'))
        with self.assertRaises(ValueError):c.heartbeat(self.db,first['id'],'two')
        c.heartbeat(self.db,first['id'],'one')

    def test_concurrent_different_batch_ids_cannot_claim_same_entry(self):
        self.add('I-001');self.add('I-002',owned_paths=['src/other.cjs'])
        def run(owner):
            db=c.connect(c.OPS/'queue.sqlite3')
            try:return c.claim(db,owner,stream='I')
            finally:db.close()
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:results=list(pool.map(run,['a','b','c','d']))
        self.assertEqual(sum(r is not None for r in results),1)

    def test_yielded_review_keeps_entry_reserved_from_other_batch(self):
        self.ready_for_review();self.add('I-002',owned_paths=['src/other.cjs'])
        self.assertIsNone(c.claim(self.db,'different-builder',stream='I'))

    def test_expired_worker_requires_recovery_before_reservation_reuse(self):
        self.add();self.add('I-002',owned_paths=['src/other.cjs'])
        c.claim(self.db,'old',seconds=1,stream='I',now=100)
        self.assertIsNone(c.claim(self.db,'new',stream='I',now=102))
        row=self.db.execute('SELECT * FROM jobs WHERE id="I-001"').fetchone()
        self.assertEqual((row['state'],row['owner']),('ENV_BLOCKED','old'))
        c.recover(self.db,'I-001','Fixture: exact old worker reconciled exited; diff preserved')
        self.assertIsNotNone(c.claim(self.db,'new',stream='I',now=103))

    def test_revisions_bind_source_contract_and_task_and_noop_preserves_state(self):
        row=self.add();c.transition(self.db,row['id'],'REVIEW')
        self.assertFalse(c.enqueue(self.db,{'id':'I-001','stream':'I','entries':['D01'],'owned_paths':['src/item.cjs']}))
        self.assertEqual(self.db.execute('SELECT state FROM jobs WHERE id="I-001"').fetchone()[0],'REVIEW')
        self.put('design.md','Changed source20\n');c.audit(self.db)
        newer=self.db.execute('SELECT * FROM jobs WHERE id="I-001"').fetchone()
        self.assertNotEqual(newer['revision'],row['revision']);self.assertEqual(newer['state'],'DISCOVERED')
        self.assertGreater(self.db.execute('SELECT count(*) FROM job_versions').fetchone()[0],0)

    def test_ordinary_existing_file_and_reason_cannot_promote(self):
        self.ready_for_review()
        with self.assertRaisesRegex(ValueError,'structured JSON|schema'):c.transition(self.db,'I-001','SECTION_ACCEPTED',['HAUNT-DEVELOPMENT.md'],'pretend PASS')

    def test_gate_skipping_and_unclaimed_implementation_rejected(self):
        self.add()
        with self.assertRaisesRegex(ValueError,'skip review'):c.transition(self.db,'I-001','SYSTEM_VERIFIED',[],'pretend')
        with self.assertRaisesRegex(ValueError,'claimed lease'):c.transition(self.db,'I-001','IMPLEMENTING',owner='fake')

    def test_unregistered_native_results_do_not_authenticate_themselves(self):
        row=self.ready_for_review();path,_=self.bundle(row,register=False)
        with self.assertRaisesRegex(ValueError,'externally reconciled'):c.transition(self.db,row['id'],'SECTION_ACCEPTED',[path])

    def test_provider_reference_and_reviewer_identity_are_bound(self):
        row=self.ready_for_review();path,proof=self.bundle(row)
        with self.assertRaisesRegex(ValueError,'observed provider'):c.register_result(self.db,proof['reviewer']['path'],'native:different-result','root')
        proof['reviewer']['model']='invented-model';self.put(path,proof)
        with self.assertRaisesRegex(ValueError,'identity/model/hash'):c.transition(self.db,row['id'],'SECTION_ACCEPTED',[path])

    def test_independent_identity_and_sol_requirements_required(self):
        row=self.ready_for_review();path,proof=self.bundle(row)
        solpath=proof['sol']['path'];sol=json.loads((self.root/solpath).read_text());sol['requirements_accepted']=[];self.put(solpath,sol)
        with self.assertRaisesRegex(ValueError,'Sol must explicitly'):c.worker_document(solpath)
        # Restore then test identity independence with a separately reconciled synthetic receipt.
        sol['requirements_accepted']=['item:D01'];sol['result_ref']='native:synthetic-alternate-sol';sol['identity']='fixture-builder'
        self.put(solpath,sol);c.register_result(self.db,solpath,sol['result_ref'],'fixture-supervisor')
        proof['sol']={'result_ref':sol['result_ref'],'identity':sol['identity'],'model':sol['model'],**self.hashed(solpath)};self.put(path,proof)
        with self.assertRaisesRegex(ValueError,'independent identities'):c.transition(self.db,row['id'],'SECTION_ACCEPTED',[path])

    def test_outside_repo_evidence_and_symlink_escape_rejected(self):
        row=self.ready_for_review()
        outside=self.root.parent/(self.root.name+'.outside.json');outside.write_text('{}')
        try:
            with self.assertRaisesRegex(ValueError,'repository-relative|inside repository'):c.transition(self.db,row['id'],'SECTION_ACCEPTED',[str(outside)])
            with self.assertRaises(ValueError):c.safe_file('../'+outside.name)
            try:(self.root/'escape.json').symlink_to(outside)
            except OSError:pass
            else:
                with self.assertRaises(ValueError):c.safe_file('escape.json')
        finally:outside.unlink()

    def test_stale_job_source_runtime_mapping_and_git_digest_rejected(self):
        row=self.ready_for_review();path,proof=self.bundle(row)
        original=copy.deepcopy(proof)
        for mutate in [lambda p:p.update(job_revision='stale'),lambda p:p['entries'][0].update(source_hash='0'*64),lambda p:p['entries'][0].update(runtime_id='wrong'),lambda p:p.update(candidate_commit='0'*40)]:
            proof=copy.deepcopy(original);mutate(proof);self.put(path,proof)
            with self.assertRaises(ValueError):c.transition(self.db,row['id'],'SECTION_ACCEPTED',[path])
        self.put(path,original);self.put('src/item.cjs','tampered current code\n')
        with self.assertRaisesRegex(ValueError,'digest mismatch'):c.transition(self.db,row['id'],'SECTION_ACCEPTED',[path])

    def test_failing_empty_or_tampered_test_results_rejected(self):
        row=self.ready_for_review();path,proof=self.bundle(row)
        resultpath=proof['tests'][0]['path'];original=json.loads((self.root/resultpath).read_text())
        for fields in [{'exit_code':1},{'tests_run':0},{'failures':1},{'commit':'0'*40}]:
            result={**original,**fields};self.put(resultpath,result);proof['tests']=[self.hashed(resultpath)];self.put(path,proof)
            with self.assertRaises(ValueError):c.transition(self.db,row['id'],'SECTION_ACCEPTED',[path])
        self.put(resultpath,original);proof['tests']=[self.hashed(resultpath)];self.put(path,proof);self.put(original['log']['path'],'tampered log')
        with self.assertRaisesRegex(ValueError,'digest mismatch'):c.transition(self.db,row['id'],'SECTION_ACCEPTED',[path])

    def test_verified_coverage_survives_repeated_audit_and_restart(self):
        row,path,proof=self.promote();c.audit(self.db);first=c.read('ops/haunt-build/coverage.json')['coverage']
        self.assertEqual(first['item']['system_verified'],1)
        self.db.close();self.db=c.connect(c.OPS/'queue.sqlite3');c.audit(self.db)
        self.assertEqual(c.read('ops/haunt-build/coverage.json')['coverage'],first)
        entry=c.manifest_index()['item:D01'];self.assertEqual(entry['status'],'SYSTEM_VERIFIED');self.assertTrue(entry['requirement_tests']);self.assertEqual(entry['evidence_refs'],[path])

    def test_tampered_previously_accepted_proof_or_log_invalidates_coverage(self):
        row,path,proof=self.promote();self.put(proof['tests'][0]['path'],'{}');c.audit(self.db)
        self.assertEqual(c.read('ops/haunt-build/coverage.json')['coverage']['item']['system_verified'],0)
        self.assertEqual(self.db.execute('SELECT state FROM jobs WHERE id=?',(row['id'],)).fetchone()[0],'REVIEW')
        self.assertEqual(c.manifest_index()['item:D01']['evidence_refs'],[])

    def test_source_change_invalidates_old_proof_and_new_contract_revision(self):
        row,_,_=self.promote();self.put('design.md','Changed original source\n');c.audit(self.db)
        self.assertEqual(c.read('ops/haunt-build/coverage.json')['coverage']['item']['system_verified'],0)
        index=c.manifest_index();index['item:D01']['contract_version']='haunt-build/2';c.reconcile(self.db,{'entries':list(index.values())},bootstrap=False)
        fresh=self.db.execute('SELECT * FROM jobs WHERE id=?',(row['id'],)).fetchone();self.assertEqual(fresh['contract'],'haunt-build/2');self.assertNotEqual(fresh['revision'],row['revision'])

    def test_legacy_jobs_are_archived_and_false_old_verification_is_not_preserved(self):
        self.db.execute("INSERT INTO jobs(id,revision,contract,stream,entries,deps,owned_paths,state,evidence,updated) VALUES('legacy','old','haunt-build/1','I','[\"D01\"]','[]','[]','SYSTEM_VERIFIED','[\"design.md\"]',?)",(time.time(),))
        c.audit(self.db);row=self.db.execute('SELECT * FROM jobs WHERE id="legacy"').fetchone()
        self.assertEqual(row['state'],'REVIEW');self.assertEqual(json.loads(row['entries']),['item:D01']);self.assertNotEqual(row['revision'],'old')
        self.assertTrue(self.db.execute('SELECT 1 FROM job_versions WHERE job_id="legacy"').fetchone())

    def test_all_active_entries_have_job_or_exact_blocker_and_tiers_map_explicitly(self):
        manifest=c.read('ops/haunt-build/catalog_manifest.json');self.assertEqual(manifest['reconciliation']['active_entries_without_job_or_blocker'],[])
        keys={r[0] for r in self.db.execute('SELECT entry_key FROM job_entries')}
        self.assertTrue({'haunt:H0-01','finale:H0-01','asset:asset1','tier:profession-1:1'}.issubset(keys))
        self.assertEqual(c.runtime_id('tier:profession-1:1'),'profession-1:T1')

    def test_section_acceptance_evidence_survives_audit_without_becoming_verified(self):
        row=self.ready_for_review();path,_=self.bundle(row)
        c.transition(self.db,row['id'],'SECTION_ACCEPTED',[path]);c.audit(self.db)
        entry=c.manifest_index()['item:D01']
        self.assertEqual(entry['status'],'SECTION_ACCEPTED');self.assertEqual(entry['evidence_refs'],[path])
        self.assertEqual(c.read('ops/haunt-build/coverage.json')['coverage']['item']['system_verified'],0)

    def test_raw_external_result_tampering_invalidates_reconciled_result(self):
        row=self.ready_for_review();path,proof=self.bundle(row)
        result=json.loads((self.root/proof['reviewer']['path']).read_text())
        self.put(result['raw_result']['path'],'tampered external result')
        with self.assertRaisesRegex(ValueError,'digest mismatch'):c.transition(self.db,row['id'],'SECTION_ACCEPTED',[path])

    def test_design_source_at_candidate_commit_must_match_current_revision(self):
        self.put('design.md','New source after candidate commit\n');c.audit(self.db)
        row=self.ready_for_review();path,_=self.bundle(row)
        with self.assertRaisesRegex(ValueError,'stale design source'):c.transition(self.db,row['id'],'SECTION_ACCEPTED',[path])

    def test_system_verification_requires_actual_merged_commit_test_result(self):
        row=self.ready_for_review()
        for stage in ['SECTION_ACCEPTED','INTEGRATED']:
            path,_=self.bundle(row,stage);c.transition(self.db,row['id'],stage,[path])
            if stage=='SECTION_ACCEPTED':c.transition(self.db,row['id'],'INTEGRATING')
        self.put('unrelated.txt','A distinct merged commit\n')
        subprocess.run(['git','add','unrelated.txt'],cwd=self.root,check=True)
        subprocess.run(['git','-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','Synthetic integration commit'],cwd=self.root,check=True)
        path,proof=self.bundle(row,'SYSTEM_VERIFIED');proof['merged_commit']=c.git('rev-parse','HEAD');self.put(path,proof)
        with self.assertRaisesRegex(ValueError,'merged commit has no passing'):c.transition(self.db,row['id'],'SYSTEM_VERIFIED',[path])

    def test_source_changed_worker_reservation_blocks_other_revision_batch(self):
        self.add();c.claim(self.db,'old',stream='I')
        self.put('design.md','Source changed during active worker\n');c.audit(self.db)
        self.add('I-002',owned_paths=['src/other.cjs'])
        self.assertIsNone(c.claim(self.db,'new',stream='I'))
        self.assertEqual(self.db.execute('SELECT state FROM jobs WHERE id="I-001"').fetchone()[0],'ENV_BLOCKED')

    def test_owned_paths_normalize_and_cannot_escape_repository(self):
        row=self.add(owned_paths=['src/../src/item.cjs'])
        self.assertEqual(json.loads(row['owned_paths']),['src/item.cjs'])
        with self.assertRaisesRegex(ValueError,'inside repository'):self.add('bad',owned_paths=['../outside.cjs'])

    def test_accepted_bundle_cannot_be_edited_before_integration(self):
        row=self.ready_for_review();path,proof=self.bundle(row)
        c.transition(self.db,row['id'],'SECTION_ACCEPTED',[path])
        proof['note']='Changed after accepted SHA';self.put(path,proof)
        with self.assertRaisesRegex(ValueError,'tampered'):c.transition(self.db,row['id'],'INTEGRATING')

    def test_repeated_identical_failure_escalates(self):
        self.add()
        for expected in ['REPAIR','REPAIR','ESCALATED']:self.assertEqual(c.finding(self.db,'I-001','fixture-bug','reproduced fixture failure'),expected)
        self.assertIsNone(c.claim(self.db,'worker',stream='I'))


if __name__=='__main__':unittest.main()
