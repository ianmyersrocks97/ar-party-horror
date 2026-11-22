# Durable queue acceptance contract v2

The catalog contract stays `haunt-build/1`; proof schema is `haunt-promotion/2`. These are different version namespaces. Sol owns this queue repair; it does not certify any gameplay batch or provide the missing Grok verdict.

## Trust boundary

A JSON document cannot authenticate who authored it or prove that a command really ran. The local coordinator is trusted to capture real native/T3 tool outputs, inspect the exact task/result reference, and register the result only after reconciling that observed reference. The database binds that supervisor observation to immutable file digests, role, identity, actual model, job revision and candidate. It cannot defend against the trusted coordinator fabricating all those inputs or editing SQLite directly. Git object checks and SHA256 detect mismatch/tampering; they are not author signatures. Do not register absent, canceled, stalled or hypothetical reviews. Current Grok availability remains a review blocker until a real verdict exists.

Builder, independent reviewer and Sol need three distinct identities. Models are recorded exactly; separate identities may run the same model, but the builder cannot certify their own work. Each registered result captures the actual provider result in a hashed repository file. Result references use `native:...`, `t3:...` or `local:...`; a registration explicitly supplies the observed reference and coordinator identity. Registering an embedded self-assertion alone is rejected at promotion.

Tests use clearly marked synthetic receipts inside temporary Git repositories to verify validator behavior. Their passing fixture reviews are not real Grok reviews and never enter the real queue.

## Root handoff and migration

All commands run with working directory `D:/AR-Party-Horror` on `build/haunt-full-roster-20261121`. Sol has not run the repaired audit against the actual database. Preserve the current database through SQLite's backup API before migration, so committed WAL contents are included; do not copy only the main SQLite file while writers may be active.

1. Verify Git root/branch/HEAD and finish/free workers that root intends to replace. Do not assume an expired lease means the worker died.
2. Run the bounded test suite: `python -B -m unittest discover -s ops/haunt-build -p test_campaign.py -v`.
3. Root creates an owned SQLite backup with `sqlite3.Connection.backup` (example below).
4. Run `python -B ops/haunt-build/campaign.py audit`. The additive schema migration archives legacy jobs in `job_versions`, keeps journal/findings, binds IDs to current source+contract, invalidates unsupported old promotions, quarantines active changed-source jobs, and bootstraps omitted active IDs as DISCOVERED or exact source blockers. Bootstrap creates no gameplay or passing evidence.
5. Run `python -B ops/haunt-build/campaign.py status`; inspect `catalog_manifest.json` reconciliation and `coverage.json`. `active_entries_without_job_or_blocker` must be empty. Valid proof is revalidated against files and Git, so an old generic INTEGRATED claim may become REVIEW. Existing workers retain reservations until exact recovery.
6. Root refines DISCOVERED jobs into real dependency/ownership batches with enqueue. Do not simply mark bootstrap jobs READY without checking their dependencies and files. Bare D/E/S/COM IDs map explicitly to item keys; bare profession IDs map to profession identities, not all their tiers. Runtime `profession-21:T2` maps explicitly to canonical `tier:profession-21:2`.

SQLite backup example (run by root with a unique destination):

```python
import sqlite3
from pathlib import Path
source = Path('ops/haunt-build/queue.sqlite3').resolve()
backup = Path('ops/haunt-build/queue-before-v2-UNIQUE.sqlite3').resolve()
if backup.exists():
    raise RuntimeError('Choose a new backup destination')
src = sqlite3.connect(source.as_uri() + '?mode=ro', uri=True)
dst = sqlite3.connect(backup)
try:
    src.backup(dst)
finally:
    dst.close()
    src.close()
```

## Identity, revisions and reservation

Each job's revision is a SHA256 of sorted canonical entry keys, source fingerprints, contract, explicit runtime mappings, dependencies, owned paths and optional task revision. Source fingerprints include current source-file hashes and locators. A caller-supplied arbitrary revision is only an additional task revision input; it does not replace source identity.

`job_entries` persists the source snapshot. `entry_locks` prevents two batch IDs from claiming the same canonical entry, even if their owned files differ; an unreconciled old-source worker also blocks a new-source batch for that ID. File-overlap checks remain. Yielding a builder to REVIEW retains the canonical reservation. Expiry quarantines the worker without freeing the reservation. Recovery requires the coordinator's exact reconciliation reason. A verified entry's proof ledger prevents implementing the same source/contract again merely by choosing a new batch name.

`job_versions`, journal, worker result records and proof history are retained. No old evidence bytes are deleted. Changed sources/contracts invalidate current proof and status. Unchanged valid SECTION_ACCEPTED/INTEGRATING/INTEGRATED/SYSTEM_VERIFIED proof survives repeated audits, including test/evidence references. SYSTEM_VERIFIED coverage counts unique active canonical IDs per kind only after revalidating the proof, test artifacts, actual Git source and independent result registry. Metadata presence never counts.

## Worker result schema and registration

Store normalized result JSON inside the repository. Its `raw_result` points to the captured actual native/T3 result. `entries` uses canonical keys. Example shape (replace every placeholder with actual values, never use this example as evidence):

```json
{
  "schema": "haunt-worker-result/1",
  "provider": "native",
  "result_ref": "native:ACTUAL_TASK:ACTUAL_RESULT",
  "job_id": "I-001",
  "job_revision": "ACTUAL_COMPUTED_JOB_SHA256",
  "role": "reviewer",
  "identity": "ACTUAL_INDEPENDENT_REVIEWER",
  "model": "ACTUAL_MODEL",
  "candidate_commit": "ACTUAL_40_CHARACTER_GIT_COMMIT",
  "verdict": "PASS",
  "entries": ["item:D100"],
  "raw_result": {"path": "ops/haunt-build/reviews/actual-provider-output.json", "sha256": "ACTUAL_FILE_SHA256"}
}
```

Builder uses role `builder` and verdict `READY_FOR_REVIEW`. Sol uses role `sol`, verdict `PASS`, and `requirements_accepted` equal to every job entry. A result with findings is not a PASS and must not be registered through this acceptance API. Preserve findings separately and use `finding` to queue repairs.

After observing and reconciling the real result, root runs:

```text
python -B ops/haunt-build/campaign.py register-result --file ops/haunt-build/reviews/ACTUAL-result.json --observed-ref native:ACTUAL_TASK:ACTUAL_RESULT --reconciled-by root
```

The same external result reference cannot be overwritten with different bytes. Promoting a proof verifies the current normalized result file, its raw result hash, its exact registered identity/model/reference, candidate, job revision and covered entries again.

## Test and proof schemas

A test result is JSON with schema `haunt-test-result/1`, job_id, job_revision, contract_version, actual candidate or merged commit, canonical entries, exact source_files list, command array, numeric exit_code0, failures0, tests_run>0, completed_at timestamp and hashed `log:{path,sha256}`. Record the actual process exit code and raw output. A changed result or raw log invalidates acceptance.

A promotion bundle contains:

```json
{
  "schema": "haunt-promotion/2",
  "stage": "SECTION_ACCEPTED",
  "job_id": "I-001",
  "job_revision": "ACTUAL_JOB_REVISION",
  "contract_version": "haunt-build/1",
  "candidate_commit": "ACTUAL_CANDIDATE_COMMIT",
  "entries": [{"key":"tier:profession-21:2", "source_hash":"ACTUAL_CANONICAL_FINGERPRINT", "contract":"haunt-build/1", "runtime_id":"profession-21:T2"}],
  "source_files": [{"path":"ACTUAL_OWNED_SOURCE_PATH", "sha256":"ACTUAL_RAW_BYTE_SHA256"}],
  "builder": {"result_ref":"native:ACTUAL_BUILDER_RESULT", "identity":"ACTUAL_BUILDER", "model":"ACTUAL_MODEL", "path":"ACTUAL_REGISTERED_RESULT_PATH", "sha256":"ACTUAL_REGISTERED_RESULT_HASH"},
  "reviewer": {"result_ref":"native:ACTUAL_REVIEW_RESULT", "identity":"ACTUAL_REVIEWER", "model":"ACTUAL_MODEL", "path":"ACTUAL_REGISTERED_RESULT_PATH", "sha256":"ACTUAL_REGISTERED_RESULT_HASH"},
  "sol": {"result_ref":"native:ACTUAL_SOL_RESULT", "identity":"ACTUAL_SOL", "model":"ACTUAL_MODEL", "path":"ACTUAL_REGISTERED_RESULT_PATH", "sha256":"ACTUAL_REGISTERED_RESULT_HASH"},
  "tests": [{"path":"ACTUAL_TEST_RESULT_PATH", "sha256":"ACTUAL_TEST_RESULT_HASH"}]
}
```

The example entry is illustrative; it must exactly equal the job's sorted bindings (use `row_bindings`), not an unrelated ID. Every file in each claimed tracked ownership area must appear in source_files. Each raw byte hash must match the current file; Git clean-filtered blobs must match actual candidate and merged commits. This handles Windows CRLF/LF without weakening raw artifact checks. Original design source files must also match the candidate tree. Repository-relative paths resolve before containment checks; absolute, outside-root and escaping symlink evidence is rejected.

Use separate bundles with matching stages for SECTION_ACCEPTED, INTEGRATED and SYSTEM_VERIFIED. INTEGRATED/SYSTEM_VERIFIED require an actual merged_commit containing the candidate. SECTION_ACCEPTED needs candidate test results; SYSTEM_VERIFIED needs passing tests against the actual merged commit. INTEGRATING revalidates the prior SECTION_ACCEPTED proof. Do not edit an already accepted proof file in place; its accepted SHA256 is stored.

## Exact promotion sequence

After the builder yields REVIEW and actual reviewer/Sol receipts are registered:

```text
python -B ops/haunt-build/campaign.py transition --job ACTUAL_JOB --state SECTION_ACCEPTED --evidence ops/haunt-build/reviews/ACTUAL-section-proof.json
python -B ops/haunt-build/campaign.py transition --job ACTUAL_JOB --state INTEGRATING
python -B ops/haunt-build/campaign.py transition --job ACTUAL_JOB --state INTEGRATED --evidence ops/haunt-build/reviews/ACTUAL-integrated-proof.json
python -B ops/haunt-build/campaign.py transition --job ACTUAL_JOB --state SYSTEM_VERIFIED --evidence ops/haunt-build/reviews/ACTUAL-system-proof.json
python -B ops/haunt-build/campaign.py audit
```

A reason string or existing Markdown file never substitutes for these artifacts. If review is unavailable, the job stays REVIEW/ENV_BLOCKED with the concrete provider blocker while implementation on unrelated ready entries proceeds. The repaired queue does not launch workers, authenticate authors cryptographically, run the user's gameplay tests itself or restart the preview.
