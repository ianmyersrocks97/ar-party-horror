"""Source-backed Haunt inventory and transactional, restart-safe build queue.

The queue stores work, not claims of a running model. T3/native workers must be
bound explicitly; this CLI never substitutes a provider or restarts the preview.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import subprocess
import time

ROOT = Path(__file__).resolve().parents[2]
OPS = Path(__file__).resolve().parent
CONTRACT = "haunt-build/1"
PROOF_SCHEMA = "haunt-promotion/2"
PROMOTED = {"SECTION_ACCEPTED", "INTEGRATING", "INTEGRATED", "SYSTEM_VERIFIED"}
CONTENT = "gameplay-dev/minotaur-scene/sandbox/content/"
ROSTER = CONTENT + "full-roster.json"
BOSSES = "sim/part2/hidden_files/gap-lane-02-boss-fights-fleshed-20261110.md"
EXPANSION = "sim/part2/Build-Plan-Professions-Bodycam-Filter-20261111.md"
TERMINAL = {"INTEGRATED", "SYSTEM_VERIFIED"}
STATES = {"DISCOVERED", "READY", "CLAIMED", "IMPLEMENTING", "TESTING", "REVIEW",
          "SECTION_ACCEPTED", "INTEGRATING", "INTEGRATED", "SYSTEM_VERIFIED",
          "REPAIR", "RETEST", "SPEC_BLOCKED", "ASSET_BLOCKED", "ENV_BLOCKED",
          "APPROVAL_BLOCKED", "ESCALATED"}


def read(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8-sig"))


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def stable(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def write(path, data):
    path = Path(path)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()


def connect(path=None):
    db = sqlite3.connect(path or OPS / "queue.sqlite3", timeout=10, isolation_level=None)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("PRAGMA foreign_keys=ON")
    db.executescript("""
      CREATE TABLE IF NOT EXISTS jobs (
        id TEXT PRIMARY KEY, revision TEXT NOT NULL, contract TEXT NOT NULL,
        stream TEXT NOT NULL, entries TEXT NOT NULL, deps TEXT NOT NULL,
        owned_paths TEXT NOT NULL, state TEXT NOT NULL, reason TEXT,
        owner TEXT, lease_until REAL, attempts INTEGER NOT NULL DEFAULT 0,
        evidence TEXT NOT NULL DEFAULT '[]', updated REAL NOT NULL);
      CREATE TABLE IF NOT EXISTS journal (
        seq INTEGER PRIMARY KEY, at REAL NOT NULL, job_id TEXT NOT NULL,
        previous_state TEXT, state TEXT NOT NULL, owner TEXT, detail TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS findings (
        job_id TEXT NOT NULL, fingerprint TEXT NOT NULL, cycles INTEGER NOT NULL,
        PRIMARY KEY(job_id, fingerprint));
    """)
    db.executescript("""
      CREATE TABLE IF NOT EXISTS job_versions (
        seq INTEGER PRIMARY KEY, job_id TEXT NOT NULL, at REAL NOT NULL, snapshot TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS job_entries (
        job_id TEXT NOT NULL REFERENCES jobs(id), entry_key TEXT NOT NULL,
        source_hash TEXT NOT NULL, contract TEXT NOT NULL, PRIMARY KEY(job_id,entry_key));
      CREATE TABLE IF NOT EXISTS entry_locks (
        entry_key TEXT NOT NULL, source_hash TEXT NOT NULL, contract TEXT NOT NULL,
        job_id TEXT NOT NULL REFERENCES jobs(id), owner TEXT NOT NULL,
        PRIMARY KEY(entry_key,source_hash,contract));
      CREATE TABLE IF NOT EXISTS proofs (
        job_id TEXT NOT NULL, revision TEXT NOT NULL, stage TEXT NOT NULL,
        path TEXT NOT NULL, sha256 TEXT NOT NULL, at REAL NOT NULL,
        PRIMARY KEY(job_id,revision,stage));
      CREATE TABLE IF NOT EXISTS entry_proofs (
        entry_key TEXT NOT NULL, source_hash TEXT NOT NULL, contract TEXT NOT NULL,
        job_id TEXT NOT NULL, revision TEXT NOT NULL, path TEXT NOT NULL, sha256 TEXT NOT NULL,
        PRIMARY KEY(entry_key,source_hash,contract));
      CREATE TABLE IF NOT EXISTS worker_results (
        result_ref TEXT PRIMARY KEY, job_id TEXT NOT NULL, revision TEXT NOT NULL,
        role TEXT NOT NULL, identity TEXT NOT NULL, model TEXT NOT NULL,
        candidate_commit TEXT NOT NULL, path TEXT NOT NULL, sha256 TEXT NOT NULL,
        observed_ref TEXT NOT NULL, reconciled_by TEXT NOT NULL, at REAL NOT NULL);
    """)
    return db


def record(db, job, old, state, owner, detail):
    db.execute("INSERT INTO journal(at,job_id,previous_state,state,owner,detail) VALUES(?,?,?,?,?,?)",
               (time.time(), job, old, state, owner, stable(detail)))


def safe_file(path):
    """Resolve before containment checks, including symlinks and Windows drives."""
    if not isinstance(path, str) or not path or Path(path).is_absolute() or re.match(r"^[A-Za-z]:", path):
        raise ValueError("Evidence/source path must be repository-relative")
    root = ROOT.resolve()
    file = (root / path).resolve()
    if not file.is_relative_to(root) or not file.is_file():
        raise ValueError("Evidence/source must be a file inside repository")
    return file


def artifact(value):
    if not isinstance(value, dict) or set(value) != {"path", "sha256"}:
        raise ValueError("Hashed artifact requires path and sha256")
    file = safe_file(value["path"])
    if not re.fullmatch(r"[0-9a-f]{64}", str(value["sha256"])) or digest(file) != value["sha256"]:
        raise ValueError("Artifact digest mismatch")
    return file


def manifest_index(manifest=None):
    manifest = read("ops/haunt-build/catalog_manifest.json") if manifest is None else manifest
    entries = manifest["entries"] if isinstance(manifest, dict) else manifest
    result = {}
    for entry in entries:
        key = entry["kind"] + ":" + entry["id"]
        if key in result:
            raise ValueError("Duplicate canonical key")
        result[key] = entry
    return result


def canonical_key(key, index):
    # Explicit legacy aliases only. H IDs are ambiguous between haunt and finale.
    if key in index:
        return key
    if re.fullmatch(r"(?:D\d+|E\d+|S\d+|COM-\d+)", key) and "item:" + key in index:
        return "item:" + key
    if re.fullmatch(r"profession-\d+", key) and "profession:" + key in index:
        return "profession:" + key
    match = re.fullmatch(r"(profession-\d+):T([123])", key)
    if match and (candidate := "tier:" + match[1] + ":" + match[2]) in index:
        return candidate
    raise ValueError("Unknown or ambiguous canonical entry: " + str(key))


def runtime_id(key):
    match = re.fullmatch(r"tier:(profession-\d+):([123])", key)
    return f"{match[1]}:T{match[2]}" if match else key.split(":", 1)[1]


def current_binding(key, index):
    entry = index[key]
    refs = entry.get("source_refs") or []
    if not refs:
        raise ValueError("Canonical entry has no source references")
    for ref in refs:
        if not ref.get("sha256") or digest(safe_file(ref["path"])) != ref["sha256"]:
            raise ValueError("Canonical source changed; audit before enqueue/claim/promotion")
    actual = hashlib.sha256(stable(refs).encode()).hexdigest()
    if actual != entry["source_hash"]:
        raise ValueError("Canonical source fingerprint mismatch")
    return {"key": key, "source_hash": actual, "contract": entry["contract_version"], "runtime_id": runtime_id(key)}


def bindings_for(entries, index):
    keys = sorted({canonical_key(key, index) for key in entries})
    return [current_binding(key, index) for key in keys]


def job_revision(bindings, contract, deps, owned_paths, task_revision=None):
    return hashlib.sha256(stable({"entries": bindings, "contract": contract,
        "deps": sorted(deps), "owned_paths": sorted(owned_paths), "task_revision": task_revision}).encode()).hexdigest()


def archived_job(db, row):
    db.execute("INSERT INTO job_versions(job_id,at,snapshot) VALUES(?,?,?)",
               (row["id"], time.time(), stable(dict(row))))


def put_bindings(db, job_id, bindings):
    db.execute("DELETE FROM job_entries WHERE job_id=?", (job_id,))
    db.executemany("INSERT INTO job_entries VALUES(?,?,?,?)",
                   [(job_id,b["key"],b["source_hash"],b["contract"]) for b in bindings])


def enqueue(db, job, manifest=None):
    """Revisions bind canonical IDs, actual source hashes and the contract."""
    index = manifest_index(manifest)
    bindings = bindings_for(job["entries"], index)
    contract = job.get("contract", CONTRACT)
    if any(b["contract"] != contract for b in bindings):
        raise ValueError("Job contract differs from canonical entry contract")
    deps, paths = job.get("deps", []), job.get("owned_paths", [])
    if not isinstance(deps,list) or not all(isinstance(x,str) and x for x in deps) or job["id"] in deps:
        raise ValueError("Job dependencies must be named, non-self job IDs")
    if not isinstance(paths,list) or not all(isinstance(x,str) and x for x in paths):
        raise ValueError("Owned paths must be repository-relative paths")
    normalized = []
    for path in paths:
        if Path(path).is_absolute() or re.match(r"^[A-Za-z]:",path):
            raise ValueError("Owned paths must stay inside repository")
        resolved = (ROOT/path).resolve()
        if not resolved.is_relative_to(ROOT.resolve()):
            raise ValueError("Owned paths must stay inside repository")
        normalized.append(resolved.relative_to(ROOT.resolve()).as_posix())
    paths = sorted(set(normalized))
    revision = job_revision(bindings, contract, deps, paths, job.get("revision"))
    state = job.get("state", "READY")
    if state not in STATES or state in PROMOTED or state in {"CLAIMED", "IMPLEMENTING", "TESTING"}:
        raise ValueError("Enqueue cannot mint a claim or promotion")
    db.execute("BEGIN IMMEDIATE")
    try:
        prior = db.execute("SELECT * FROM jobs WHERE id=?", (job["id"],)).fetchone()
        if prior and prior["revision"] == revision and prior["contract"] == contract:
            db.execute("COMMIT")
            return False
        if prior and prior["owner"]:
            raise ValueError("Cannot replace a job with an unreconciled worker")
        if prior:
            archived_job(db, prior)
            db.execute("DELETE FROM entry_locks WHERE job_id=?", (job["id"],))
            db.execute("DELETE FROM entry_proofs WHERE job_id=?", (job["id"],))
            db.execute("UPDATE jobs SET revision=?,contract=?,stream=?,entries=?,deps=?,owned_paths=?,state=?,reason=?,owner=NULL,lease_until=NULL,evidence='[]',updated=? WHERE id=?",
                (revision,contract,job["stream"],stable([b["key"] for b in bindings]),stable(deps),stable(paths),state,job.get("reason"),time.time(),job["id"]))
        else:
            db.execute("INSERT INTO jobs(id,revision,contract,stream,entries,deps,owned_paths,state,reason,updated) VALUES(?,?,?,?,?,?,?,?,?,?)",
                (job["id"],revision,contract,job["stream"],stable([b["key"] for b in bindings]),stable(deps),stable(paths),state,job.get("reason"),time.time()))
        put_bindings(db, job["id"], bindings)
        record(db,job["id"],prior["state"] if prior else None,state,None,{"revision":revision,"invalidated_prior_evidence":bool(prior)})
        db.execute("COMMIT")
        return True
    except Exception:
        db.execute("ROLLBACK")
        raise


def row_bindings(db, row, index):
    current = bindings_for(json.loads(row["entries"]), index)
    stored = [{"key": x["entry_key"], "source_hash": x["source_hash"], "contract": x["contract"], "runtime_id": runtime_id(x["entry_key"])}
              for x in db.execute("SELECT * FROM job_entries WHERE job_id=? ORDER BY entry_key", (row["id"],))]
    if current != stored:
        raise ValueError("Job source/contract snapshot changed; reconcile audit before work")
    if any(b["contract"] != row["contract"] for b in current):
        raise ValueError("Job contract changed; reconcile before work")
    return current



def overlap(a, b):
    a, b = a.replace("\\", "/").rstrip("/").lower(), b.replace("\\", "/").rstrip("/").lower()
    return a == b or a.startswith(b + "/") or b.startswith(a + "/")


def claim(db, owner, seconds=900, stream=None, now=None):
    if not owner or seconds < 1 or seconds > 1800:
        raise ValueError("Owner and a lease of 1..1800 seconds required")
    now = time.time() if now is None else now
    index = manifest_index()
    db.execute("BEGIN IMMEDIATE")
    try:
        # An expired worker is NOT assumed dead. Recovery requires reconciliation
        # of its task/process identity before a new worker may edit those paths.
        for old in db.execute("SELECT * FROM jobs WHERE lease_until IS NOT NULL AND lease_until<=?", (now,)).fetchall():
            db.execute("UPDATE jobs SET state='ENV_BLOCKED',reason=?,lease_until=NULL,updated=? WHERE id=?",
                       ("Expired worker lease; reconcile worker identity and changes before recovery", now, old["id"]))
            record(db, old["id"], old["state"], "ENV_BLOCKED", old["owner"], {"lease_expired": True})
        active = db.execute("SELECT * FROM jobs WHERE owner IS NOT NULL").fetchall()
        for row in db.execute("SELECT * FROM jobs WHERE state IN ('READY','REPAIR','RETEST') ORDER BY id").fetchall():
            if row["owner"]:
                continue
            if stream and row["stream"] != stream:
                continue
            if any((dep := db.execute("SELECT state FROM jobs WHERE id=?", (dep_id,)).fetchone()) is None or dep["state"] not in TERMINAL for dep_id in json.loads(row["deps"])):
                continue
            try:
                bindings = row_bindings(db, row, index)
            except ValueError:
                continue
            if any(db.execute("SELECT 1 FROM entry_locks WHERE entry_key=? AND job_id!=?",
                (b["key"],row["id"])).fetchone() for b in bindings):
                continue
            if any(db.execute("SELECT 1 FROM entry_proofs WHERE entry_key=? AND source_hash=? AND contract=?",
                (b["key"],b["source_hash"],b["contract"])).fetchone() for b in bindings):
                continue
            paths = json.loads(row["owned_paths"])
            if any(overlap(a, b) for live in active for a in paths for b in json.loads(live["owned_paths"])):
                continue
            for b in bindings:
                db.execute("INSERT INTO entry_locks VALUES(?,?,?,?,?) ON CONFLICT(entry_key,source_hash,contract) DO UPDATE SET job_id=excluded.job_id,owner=excluded.owner",
                    (b["key"],b["source_hash"],b["contract"],row["id"],owner))
            db.execute("UPDATE jobs SET state='CLAIMED',owner=?,lease_until=?,attempts=attempts+1,updated=? WHERE id=?",
                       (owner, now + seconds, now, row["id"]))
            record(db, row["id"], row["state"], "CLAIMED", owner, {"lease_until": now + seconds})
            result = dict(db.execute("SELECT * FROM jobs WHERE id=?", (row["id"],)).fetchone())
            db.execute("COMMIT")
            return result
        db.execute("COMMIT")
        return None
    except Exception:
        db.execute("ROLLBACK")
        raise


def heartbeat(db, job_id, owner, seconds=900):
    if seconds < 1 or seconds > 1800:
        raise ValueError("Lease must be 1..1800 seconds")
    now = time.time()
    changed = db.execute("UPDATE jobs SET lease_until=?,updated=? WHERE id=? AND owner=? AND lease_until>?",
                         (now + seconds, now, job_id, owner, now)).rowcount
    if changed != 1:
        raise ValueError("No current lease owned by this worker")


def recover(db, job_id, reason):
    if not reason:
        raise ValueError("Recovery must document inspected task/process identity and files")
    db.execute("BEGIN IMMEDIATE")
    try:
        row = db.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
        if not row or row["state"] != "ENV_BLOCKED" or row["lease_until"] is not None:
            raise ValueError("Only a reconciled expired lease can be recovered")
        db.execute("UPDATE jobs SET state='READY',owner=NULL,reason=?,updated=? WHERE id=?", (reason, time.time(), job_id))
        db.execute("DELETE FROM entry_locks WHERE job_id=?", (job_id,))
        record(db, job_id, row["state"], "READY", row["owner"], {"recovery": reason})
        db.execute("COMMIT")
    except Exception:
        db.execute("ROLLBACK")
        raise


def finding(db, job_id, fingerprint, reason):
    if not fingerprint or not reason:
        raise ValueError("Failure fingerprint and reproduced finding required")
    db.execute("BEGIN IMMEDIATE")
    try:
        row = db.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
        if not row or row["owner"]:
            raise ValueError("Release the candidate to review before recording findings")
        db.execute("""INSERT INTO findings VALUES(?,?,1) ON CONFLICT(job_id,fingerprint)
          DO UPDATE SET cycles=cycles+1""", (job_id, fingerprint))
        cycles = db.execute("SELECT cycles FROM findings WHERE job_id=? AND fingerprint=?", (job_id, fingerprint)).fetchone()[0]
        state = "ESCALATED" if cycles >= 3 else "REPAIR"
        db.execute("UPDATE jobs SET state=?,reason=?,updated=? WHERE id=?", (state, reason, time.time(), job_id))
        record(db, job_id, row["state"], state, None, {"fingerprint": fingerprint, "cycles": cycles, "reason": reason})
        db.execute("COMMIT")
        return state
    except Exception:
        db.execute("ROLLBACK")
        raise


def commit_exists(commit):
    if not isinstance(commit, str) or not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError("Actual full Git commit ID required")
    try:
        if subprocess.check_output(["git","cat-file","-t",commit],cwd=ROOT,text=True,stderr=subprocess.DEVNULL).strip() != "commit":
            raise ValueError("Git object is not a commit")
    except subprocess.CalledProcessError as error:
        raise ValueError("Git commit is unavailable") from error


def commit_matches_file(commit, path):
    """Compare Git's clean-filtered blob while retaining separate raw byte hashes.

    Windows CRLF checkouts may have different bytes from Git's LF blob. Git owns
    that normalization; never loosen the raw artifact hash check to work around it.
    """
    file = safe_file(path)
    clean = subprocess.run(["git","hash-object","--path="+path,"--stdin"],input=file.read_bytes(),cwd=ROOT,capture_output=True,check=True).stdout.decode().strip()
    try:
        blob = subprocess.check_output(["git","rev-parse",f"{commit}:{path}"],cwd=ROOT,stderr=subprocess.DEVNULL,text=True).strip()
    except subprocess.CalledProcessError as error:
        raise ValueError("Candidate source file is absent from Git commit") from error
    return clean == blob



def load_object(path):
    try:
        value = json.loads(safe_file(path).read_text(encoding="utf-8-sig"))
    except (UnicodeError, json.JSONDecodeError) as error:
        raise ValueError("Evidence must be a structured JSON object") from error
    if not isinstance(value, dict):
        raise ValueError("Evidence must be a structured JSON object")
    return value


def worker_document(path):
    value = load_object(path)
    required = {"schema","result_ref","provider","job_id","job_revision","role","identity","model",
                "candidate_commit","verdict","entries","raw_result"}
    if not required.issubset(value) or value["schema"] != "haunt-worker-result/1":
        raise ValueError("Worker result schema missing")
    if value["provider"] not in {"native","t3","local"} or not str(value["result_ref"]).startswith(value["provider"] + ":"):
        raise ValueError("Exact provider result reference required")
    if value["role"] not in {"builder","reviewer","sol"} or not value["identity"] or not value["model"]:
        raise ValueError("Worker role, identity and actual model required")
    if value["verdict"] != ("READY_FOR_REVIEW" if value["role"] == "builder" else "PASS"):
        raise ValueError("Worker result does not pass its role gate")
    if not isinstance(value["entries"], list) or len(set(value["entries"])) != len(value["entries"]):
        raise ValueError("Worker result entries invalid")
    if value["role"] == "sol" and sorted(value.get("requirements_accepted", [])) != sorted(value["entries"]):
        raise ValueError("Sol must explicitly accept requirements for every entry")
    commit_exists(value["candidate_commit"])
    artifact(value["raw_result"])
    return value


def register_result(db, path, observed_ref, reconciled_by):
    """Supervisor reconciles an ACTUALLY observed native/T3 result. Not an author signature."""
    if not observed_ref or not reconciled_by:
        raise ValueError("Observed external result reference and reconciler required")
    value = worker_document(path)
    if observed_ref != value["result_ref"]:
        raise ValueError("Recorded result differs from observed provider reference")
    row = db.execute("SELECT * FROM jobs WHERE id=?", (value["job_id"],)).fetchone()
    if not row or row["revision"] != value["job_revision"]:
        raise ValueError("Worker result is stale for this job revision")
    keys = [b["key"] for b in row_bindings(db,row,manifest_index())]
    if sorted(value["entries"]) != keys:
        raise ValueError("Worker result entry set differs from job")
    sha = digest(safe_file(path))
    prior = db.execute("SELECT * FROM worker_results WHERE result_ref=?", (observed_ref,)).fetchone()
    if prior:
        if prior["sha256"] != sha or prior["path"] != path or prior["reconciled_by"] != reconciled_by:
            raise ValueError("External result reference cannot be overwritten")
        return False
    db.execute("INSERT INTO worker_results VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
        (observed_ref,row["id"],row["revision"],value["role"],value["identity"],value["model"],value["candidate_commit"],path,sha,observed_ref,reconciled_by,time.time()))
    return True


def checked_worker(db, reference, role, row, commit, keys):
    if not isinstance(reference, dict) or set(reference) != {"result_ref","identity","model","path","sha256"}:
        raise ValueError("Promotion needs reconciled identity/model/result hash")
    artifact({"path":reference["path"],"sha256":reference["sha256"]})
    recorded = db.execute("SELECT * FROM worker_results WHERE result_ref=?", (reference["result_ref"],)).fetchone()
    if not recorded or recorded["observed_ref"] != reference["result_ref"]:
        raise ValueError("Worker result has not been externally reconciled")
    for field in ["identity","model","path","sha256"]:
        if recorded[field] != reference[field]:
            raise ValueError("Worker result identity/model/hash mismatch")
    if recorded["job_id"] != row["id"] or recorded["revision"] != row["revision"] or recorded["role"] != role or recorded["candidate_commit"] != commit:
        raise ValueError("Worker result belongs to another job/revision/candidate/role")
    value = worker_document(reference["path"])
    if sorted(value["entries"]) != keys:
        raise ValueError("Worker result omits required entries")
    return value


def validate_proof(db, row, path, stage, index=None, expected_sha=None):
    file = safe_file(path)
    if expected_sha and digest(file) != expected_sha:
        raise ValueError("Previously accepted proof was tampered")
    proof = load_object(path)
    if proof.get("schema") != PROOF_SCHEMA or proof.get("stage") != stage:
        raise ValueError("Promotion evidence schema/stage mismatch")
    if (proof.get("job_id"),proof.get("job_revision"),proof.get("contract_version")) != (row["id"],row["revision"],row["contract"]):
        raise ValueError("Promotion evidence stale or mismatched job revision/contract")
    bindings = row_bindings(db,row,index or manifest_index())
    if proof.get("entries") != bindings:
        raise ValueError("Promotion evidence source hashes or runtime IDs differ")
    candidate = proof.get("candidate_commit")
    commit_exists(candidate)
    for binding in bindings:
        for ref in (index or manifest_index())[binding["key"]]["source_refs"]:
            if not commit_matches_file(candidate,ref["path"]):
                raise ValueError("Candidate commit uses stale design source")
    merged = proof.get("merged_commit")
    if stage in {"INTEGRATED","SYSTEM_VERIFIED"}:
        commit_exists(merged)
        if subprocess.run(["git","merge-base","--is-ancestor",candidate,merged],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode != 0:
            raise ValueError("Candidate is not contained in merged commit")
    files = proof.get("source_files")
    if not isinstance(files,list) or not files or len({f.get("path") for f in files}) != len(files):
        raise ValueError("Candidate source digests required without duplicates")
    paths = {f["path"] for f in files}
    for f in files:
        artifact(f)
        if not commit_matches_file(candidate,f["path"]) or (merged and not commit_matches_file(merged,f["path"])):
            raise ValueError("Working source differs from candidate/merged Git source")
    # All tracked files in the claimed ownership area must be sealed, not a cherry-picked subset.
    for owned in json.loads(row["owned_paths"]):
        actual = git("ls-tree","-r","--name-only",candidate,"--",owned).splitlines()
        if not actual or not set(actual).issubset(paths):
            raise ValueError("Candidate source digests omit owned files")
    keys = [b["key"] for b in bindings]
    workers = {role:checked_worker(db,proof.get(role),role,row,candidate,keys) for role in ["builder","reviewer","sol"]}
    identities = [v["identity"].casefold() for v in workers.values()]
    if len(set(identities)) != 3:
        raise ValueError("Builder, reviewer and Sol must have independent identities")
    tests = proof.get("tests")
    if not isinstance(tests,list) or not tests:
        raise ValueError("Actual test result and log required")
    tested = set()
    for test in tests:
        result_file = artifact(test)
        result = load_object(test["path"])
        if result.get("schema") != "haunt-test-result/1" or result.get("job_revision") != row["revision"] or result.get("job_id") != row["id"]:
            raise ValueError("Test result schema/job/revision mismatch")
        if result.get("contract_version") != row["contract"] or result.get("source_files") != files or sorted(result.get("entries",[])) != keys:
            raise ValueError("Test result source/entry/contract mismatch")
        if result.get("exit_code") != 0 or type(result.get("exit_code")) is not int or result.get("failures") != 0 or type(result.get("failures")) is not int or type(result.get("tests_run")) is not int or result["tests_run"] < 1:
            raise ValueError("Test result is failing or empty")
        if not isinstance(result.get("command"),list) or not result["command"] or not all(isinstance(x,str) and x for x in result["command"]):
            raise ValueError("Executed test command required")
        if not isinstance(result.get("completed_at"),(int,float)) or not 0 < result["completed_at"] <= time.time()+60:
            raise ValueError("Test completion time invalid")
        artifact(result.get("log"))
        if result.get("commit") not in {candidate,merged}:
            raise ValueError("Tests ran against another commit")
        tested.add(result["commit"])
    if (merged if stage == "SYSTEM_VERIFIED" else candidate) not in tested:
        raise ValueError("Required candidate/merged commit has no passing test result")
    return proof, digest(file)


def transition(db, job_id, state, evidence=None, reason=None, owner=None):
    if state not in STATES:
        raise ValueError("Unknown job state")
    evidence = evidence or []
    db.execute("BEGIN IMMEDIATE")
    try:
        row = db.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
        if not row:
            raise ValueError("Unknown job")
        if row["owner"] and row["owner"] != owner:
            raise ValueError("Only the lease owner can transition; reconcile before recovery")
        gates = {"SECTION_ACCEPTED":{"REVIEW"},"INTEGRATING":{"SECTION_ACCEPTED"},"INTEGRATED":{"INTEGRATING"},"SYSTEM_VERIFIED":{"INTEGRATED"}}
        if state in gates and row["state"] not in gates[state]:
            raise ValueError("Cannot skip review, section acceptance or integration gate")
        if state in {"IMPLEMENTING","TESTING","CLAIMED"} and (not row["owner"] or not row["lease_until"] or row["lease_until"] <= time.time()):
            raise ValueError("Active states require a current claimed lease")
        if state == "INTEGRATING":
            prior = db.execute("SELECT * FROM proofs WHERE job_id=? AND revision=? AND stage='SECTION_ACCEPTED'",(job_id,row["revision"])).fetchone()
            if not prior:
                raise ValueError("Validated section proof required")
            validate_proof(db,row,prior["path"],"SECTION_ACCEPTED",expected_sha=prior["sha256"])
            evidence = [prior["path"]]
        elif state in PROMOTED:
            if len(evidence) != 1:
                raise ValueError("Promotion requires exactly one structured proof bundle")
            proof, sha = validate_proof(db,row,evidence[0],state)
            db.execute("INSERT OR REPLACE INTO proofs VALUES(?,?,?,?,?,?)",(job_id,row["revision"],state,evidence[0],sha,time.time()))
            if state == "SYSTEM_VERIFIED":
                for binding in proof["entries"]:
                    prior = db.execute("SELECT * FROM entry_proofs WHERE entry_key=? AND source_hash=? AND contract=?",(binding["key"],binding["source_hash"],binding["contract"])).fetchone()
                    if prior and prior["job_id"] != job_id:
                        raise ValueError("Canonical entry already proved by another batch")
                    db.execute("INSERT OR REPLACE INTO entry_proofs VALUES(?,?,?,?,?,?,?)",(binding["key"],binding["source_hash"],binding["contract"],job_id,row["revision"],evidence[0],sha))
        if (state.endswith("BLOCKED") or state == "ESCALATED") and not reason:
            raise ValueError("A blocker must name its reason and next action")
        keep = state in {"CLAIMED","IMPLEMENTING","TESTING","REPAIR","RETEST"} and bool(row["owner"])
        # Reservations survive REVIEW/repair/integration until verification or explicit recovery.
        # A yielded builder cannot permit a second batch to implement the same canonical entry.
        if state == "SYSTEM_VERIFIED":
            db.execute("DELETE FROM entry_locks WHERE job_id=?",(job_id,))
        if state not in PROMOTED:
            db.execute("DELETE FROM entry_proofs WHERE job_id=?",(job_id,))
        db.execute("UPDATE jobs SET state=?,evidence=?,reason=?,owner=?,lease_until=?,updated=? WHERE id=?",
            (state,stable(evidence),reason,owner if keep else None,row["lease_until"] if keep else None,time.time(),job_id))
        record(db,job_id,row["state"],state,owner,{"evidence":evidence,"reason":reason})
        db.execute("COMMIT")
    except Exception:
        db.execute("ROLLBACK")
        raise


def reconcile(db, manifest, bootstrap=True):
    """Additive migration; archive old rows, quarantine active changes, validate proof."""
    index = manifest_index(manifest)
    db.execute("BEGIN IMMEDIATE")
    try:
        for row in db.execute("SELECT * FROM jobs ORDER BY id").fetchall():
            try:
                bindings = bindings_for(json.loads(row["entries"]),index)
                stored = list(db.execute("SELECT * FROM job_entries WHERE job_id=?",(row["id"],)))
                stale = sorted((x["entry_key"],x["source_hash"],x["contract"]) for x in stored) != sorted((b["key"],b["source_hash"],b["contract"]) for b in bindings)
                legacy = not stored and bool(bindings)
                if stale or legacy:
                    archived_job(db,row)
                    contracts = {b["contract"] for b in bindings}
                    if len(contracts) > 1:
                        raise ValueError("Mixed canonical contract versions")
                    contract = next(iter(contracts), row["contract"])
                    revision = job_revision(bindings,contract,json.loads(row["deps"]),json.loads(row["owned_paths"]))
                    state = "ENV_BLOCKED" if row["owner"] and stale and not legacy else ("DISCOVERED" if stored else row["state"])
                    if state in PROMOTED:
                        state = "REVIEW"
                    reason = "Source/contract binding migrated or changed; prior proof archived; revalidate before promotion"
                    db.execute("UPDATE jobs SET revision=?,contract=?,entries=?,state=?,reason=?,evidence='[]',updated=? WHERE id=?",(revision,contract,stable([b["key"] for b in bindings]),state,reason,time.time(),row["id"]))
                    put_bindings(db,row["id"],bindings)
                    db.execute("DELETE FROM entry_proofs WHERE job_id=?",(row["id"],))
                    if not row["owner"]:
                        db.execute("DELETE FROM entry_locks WHERE job_id=?",(row["id"],))
                    record(db,row["id"],row["state"],state,row["owner"],{"binding_migrated":True})
                fresh = db.execute("SELECT * FROM jobs WHERE id=?",(row["id"],)).fetchone()
                if fresh["state"] in PROMOTED:
                    stage = "SECTION_ACCEPTED" if fresh["state"] == "INTEGRATING" else fresh["state"]
                    accepted = db.execute("SELECT * FROM proofs WHERE job_id=? AND revision=? AND stage=?",(fresh["id"],fresh["revision"],stage)).fetchone()
                    if not accepted:
                        raise ValueError("Legacy promotion lacks structured validated proof")
                    validate_proof(db,fresh,accepted["path"],stage,index,accepted["sha256"])
                if fresh["owner"]:
                    for b in bindings:
                        lock = db.execute("SELECT * FROM entry_locks WHERE entry_key=? AND source_hash=? AND contract=?",(b["key"],b["source_hash"],b["contract"])).fetchone()
                        if lock and lock["job_id"] != fresh["id"]:
                            raise ValueError("Conflicting legacy active entry reservation; reconcile both workers")
                        db.execute("INSERT OR IGNORE INTO entry_locks VALUES(?,?,?,?,?)",(b["key"],b["source_hash"],b["contract"],fresh["id"],fresh["owner"]))
            except (ValueError, OSError, KeyError, TypeError) as error:
                archived_job(db,row)
                state = "ENV_BLOCKED" if row["owner"] else "REVIEW"
                db.execute("UPDATE jobs SET state=?,reason=?,evidence='[]',updated=? WHERE id=?",(state,str(error),time.time(),row["id"]))
                db.execute("DELETE FROM entry_proofs WHERE job_id=?",(row["id"],))
                record(db,row["id"],row["state"],state,row["owner"],{"invalidated":str(error)})
        db.execute("COMMIT")
    except Exception:
        db.execute("ROLLBACK")
        raise
    represented = {r[0] for r in db.execute("SELECT DISTINCT entry_key FROM job_entries")}
    if bootstrap:
        for key,entry in index.items():
            if entry.get("scope") in {"dropped","superseded"} or key in represented:
                continue
            state = entry["status"] if entry.get("status") in {"SPEC_BLOCKED","ASSET_BLOCKED"} and entry.get("blocked_reason") else "DISCOVERED"
            if any(not ref.get("sha256") for ref in entry.get("source_refs",[])):
                continue
            enqueue(db,{"id":"AUTO-"+hashlib.sha256(key.encode()).hexdigest()[:20],"stream":entry["assigned_stream"],"entries":[key],"state":state,
                "reason":entry.get("blocked_reason") or "Bootstrap source entry; dependencies/ownership must be assigned before READY", "owned_paths":[]},manifest)
    return index


def verified_entries(db, index, include_intermediate=False):
    accepted = {}
    states = tuple(PROMOTED) if include_intermediate else ("SYSTEM_VERIFIED",)
    for row in db.execute("SELECT * FROM jobs WHERE state IN (" + ",".join("?" for _ in states) + ")",states).fetchall():
        stage = "SECTION_ACCEPTED" if row["state"] == "INTEGRATING" else row["state"]
        saved = db.execute("SELECT * FROM proofs WHERE job_id=? AND revision=? AND stage=?",(row["id"],row["revision"],stage)).fetchone()
        if not saved:
            continue
        try:
            proof,_ = validate_proof(db,row,saved["path"],stage,index,saved["sha256"])
            for binding in proof["entries"]:
                if stage == "SYSTEM_VERIFIED":
                    entry = db.execute("SELECT * FROM entry_proofs WHERE entry_key=? AND source_hash=? AND contract=?",(binding["key"],binding["source_hash"],binding["contract"])).fetchone()
                    if not entry or entry["job_id"] != row["id"] or entry["revision"] != row["revision"] or entry["sha256"] != saved["sha256"]:
                        continue
                key = binding["key"]
                if accepted.get(key,{}).get("status") == "SYSTEM_VERIFIED":
                    continue
                accepted[key] = {"status":row["state"],"evidence_refs":[saved["path"]],"requirement_tests":[t["path"] for t in proof["tests"]],"job_id":row["id"],"job_revision":row["revision"]}
        except (ValueError,KeyError,OSError,TypeError):
            continue
    return accepted



def audit(db=None):
    roster = read(ROSTER)
    inventory, missing = {}, set()

    def ref(source):
        name = source.get("file", source.get("path"))
        if not name:
            raise ValueError("Source path missing")
        file = ROOT / name
        if file.is_file() and name not in inventory:
            inventory[name] = {"path": name, "sha256": digest(file), "bytes": file.stat().st_size}
        elif not file.is_file():
            missing.add(name)
        return {"path": name, "locator": source.get("line", source.get("recordId", "file")),
                "sha256": inventory.get(name, {}).get("sha256")}

    manifest = []

    def add(kind, id_, name, sources, stream, design, requirement, depends=None, scope="active", impl=None):
        refs = [ref(s) for s in sources]
        fingerprint = hashlib.sha256(stable(refs).encode()).hexdigest()
        manifest.append({"id": id_, "kind": kind, "name": name, "source_refs": refs,
                         "source_hash": fingerprint, "depends_on": depends or [],
                         "contract_version": CONTRACT, "assigned_stream": stream,
                         "design_status": design, "scope": scope, "requirements": requirement,
                         "implementation_ref": impl, "runtime_id": runtime_id(kind + ":" + id_), "status": "DISCOVERED",
                         "requirement_tests": [], "evidence_refs": [], "blocked_reason": None})

    node = "const c=require('./" + CONTENT + "catalog.cjs');console.log(JSON.stringify({items:c.itemTypes,professions:c.professions,scenarios:c.scenarios}));"
    runtime = json.loads(subprocess.check_output(["node", "-e", node], cwd=ROOT, text=True, encoding="utf-8"))
    item_ids = {x["id"] for x in runtime["items"]}
    profession_ids = {x["id"] for x in runtime["professions"]}
    finale_ids = {x.get("sourceHauntId") or x["id"].removeprefix("finale:").split(".")[0]: x["id"] for x in runtime["scenarios"]}
    for item in roster["items"]:
        scope = item.get("scope", "active")
        add("item", item["id"], item["name"], item["sources"], "I", item["designStatus"],
            item.get("rules", {}), ["item_rule:" + item["id"]] if item.get("rules") else [], scope,
            CONTENT + "catalog.cjs#" + item["id"] if item["id"] in item_ids else None)
        if not item.get("rules") and scope not in {"dropped", "superseded"}:
            manifest[-1].update(status="SPEC_BLOCKED", blocked_reason="Detailed effect/uses/targets absent from available source index; locate the referenced master. Name alone cannot define behavior.")
        if item.get("rules"):
            rule = item["rules"]
            add("item_rule", item["id"], item["name"], [rule["source"]], "I", rule["status"], rule, scope=scope)
    for p in roster["professions"]:
        add("profession", p["id"], p["name"], p["sources"], "P", p["designStatus"], {},
            ["tier:" + p["id"] + ":" + str(t["tier"]) for t in p.get("tiers", [])], p.get("scope", "active"),
            CONTENT + "professions.cjs#" + p["id"] if p["id"] in profession_ids else None)
        for tier in p.get("tiers", []):
            add("tier", p["id"] + ":" + str(tier["tier"]), tier["name"], [tier["source"]], "P",
                p.get("passiveStatus", p["designStatus"]), tier,
                ["tier:" + p["id"] + ":" + str(tier["tier"] - 1)] if tier["tier"] > 1 else [])

    # The earlier roster intentionally omitted the five PROPOSED expansions.
    # Keep their literal source tier clauses in the denominator without upgrading status.
    lines = (ROOT / EXPANSION).read_text(encoding="utf-8-sig").splitlines()
    for n, line in enumerate(lines):
        match = re.match(r"#### (10[1-5])\. (.+)", line)
        if not match:
            continue
        passive = lines[n + 1]
        expansion_name = next(p["name"] for p in roster["professions"] if p["id"] == "profession-" + match[1])
        for tier in (1, 2, 3):
            add("tier", f"profession-{match[1]}:{tier}", expansion_name + f" T{tier}",
                [{"file": EXPANSION, "line": n + 2}], "P", "PROPOSED EXPANSION",
                {"tier": tier, "source_text": passive},
                [f"tier:profession-{match[1]}:{tier-1}"] if tier > 1 else [], scope="expansion")

    boss_lines = (ROOT / BOSSES).read_text(encoding="utf-8-sig").splitlines()
    found = {}
    for n, line in enumerate(boss_lines, 1):
        for id_ in re.findall(r"\bH\d{1,2}-\d{2}\b", line):
            found.setdefault(id_, []).append({"file": BOSSES, "line": n})
    for id_, sources in sorted(found.items(), key=lambda pair: tuple(map(int, pair[0][1:].split("-")))):
        text = "\n".join(boss_lines[s["line"] - 1] for s in sources)
        add("haunt", id_, id_, sources, "H", "DRAFT; LOCKED subrules retain their source labels",
            {"source_text": text, "required_rounds": ["R1", "R2", "R3"]}, ["finale:" + id_])
        add("finale", id_, id_, sources, "H", "DRAFT; LOCKED subrules retain their source labels",
            {"source_text": text}, impl=CONTENT + "catalog.cjs#" + finale_ids[id_] if id_ in finale_ids else None)
    dressing = read(CONTENT + "dressing/catalog.private.json")
    for asset in dressing.get("entries", []):
        add("asset", asset["id"], asset.get("name"), [{"file": CONTENT + "dressing/catalog.private.json", "recordId": asset["id"]}], "Q",
            asset.get("rightsStatus", "UNVERIFIED"), {k: asset.get(k) for k in ("sha256", "bytes", "readiness", "sourcePath", "reason")})

    # Hash all in-repository design specifications, engine contracts, and input indexes.
    paths = list((ROOT / "sim").rglob("*.md")) + list((ROOT / "shared").glob("*"))
    paths += [ROOT / ROSTER, ROOT / "HAUNT-DEVELOPMENT.md"]
    for file in paths:
        if file.is_file():
            ref({"file": file.relative_to(ROOT).as_posix()})
    # Expansion tiers are imported after profession identities: wire their parent
    # dependencies too, rather than silently leaving the five parents tierless.
    for profession in (e for e in manifest if e["kind"] == "profession"):
        profession["depends_on"] = ["tier:" + e["id"] for e in manifest if e["kind"] == "tier" and e["id"].startswith(profession["id"] + ":")]
    keys = [e["kind"] + ":" + e["id"] for e in manifest]
    if len(keys) != len(set(keys)):
        raise ValueError("Duplicate canonical kind/id")
    by_key = dict(zip(keys, manifest))
    orphans = [{"id": key, "dependency": dep} for key, entry in by_key.items() for dep in entry["depends_on"] if dep not in by_key]
    for entry in manifest:
        if any(not ref.get("sha256") for ref in entry["source_refs"]):
            entry.update(status="SPEC_BLOCKED", blocked_reason="Missing exact source file: " + ", ".join(ref["path"] for ref in entry["source_refs"] if not ref.get("sha256")))
    own_db = db is None
    db = connect() if own_db else db
    reconcile(db,{"entries":manifest},bootstrap=True)
    verified = verified_entries(db,by_key,include_intermediate=True)
    for key,proof in verified.items():
        by_key[key].update(blocked_reason=None,**proof)
    represented = {r[0] for r in db.execute("SELECT DISTINCT entry_key FROM job_entries")}
    uncovered = [key for key,entry in by_key.items() if entry["scope"] not in {"dropped","superseded"} and key not in represented and not entry.get("blocked_reason")]
    if own_db:
        db.close()
    report = {"schema": CONTRACT, "at": time.time(), "root": str(ROOT), "branch": git("branch", "--show-current"),
              "commit": git("rev-parse", "HEAD"), "entries": manifest,
              "reconciliation": {"duplicate_ids": [], "orphan_references": orphans, "missing_sources": sorted(missing), "active_entries_without_job_or_blocker": uncovered,
                                 "scope": "All explicit available source IDs; referenced missing masters remain blockers, no inferred lore."}}
    write(OPS / "catalog_manifest.json", report)
    write(OPS / "source_inventory.json", sorted(inventory.values(), key=lambda x: x["path"]))
    (OPS / "source_inventory.md").write_text("# Source inventory\n\n" + "\n".join(
        f"- `{e['path']}` â€” SHA256 `{e['sha256']}` ({e['bytes']} bytes)" for e in sorted(inventory.values(), key=lambda x: x["path"])) +
        "\n\nMissing references: " + (", ".join(sorted(missing)) or "none in parsed citations") + "\n", encoding="utf-8")
    write(OPS / "dependency_graph.json", {key: entry["depends_on"] for key, entry in by_key.items()})
    coverage = {}
    for kind in sorted({e["kind"] for e in manifest}):
        entries = [e for e in manifest if e["kind"] == kind]
        excluded = [e for e in entries if e["scope"] in {"dropped", "superseded"}]
        active = [e for e in entries if e not in excluded]
        coverage[kind] = {"source_records": len(entries), "expected_active": len(active), "explicitly_dropped_or_superseded": len(excluded),
                          "implementation_present_unverified": sum(bool(e["implementation_ref"]) for e in active),
                          "system_verified": len({e["id"] for e in active if e["status"] == "SYSTEM_VERIFIED"}), "spec_blocked": sum(e["status"] == "SPEC_BLOCKED" for e in active)}
    write(OPS / "coverage.json", {"commit": report["commit"], "coverage": coverage,
                                  "note": "Presence and old green checks are not per-entry proof. No entry promoted without reviewed evidence."})
    return coverage


def export(db):
    jobs = [dict(row) for row in db.execute("SELECT * FROM jobs ORDER BY id")]
    (OPS / "work_queue.jsonl").write_text("".join(stable(row) + "\n" for row in jobs), encoding="utf-8")
    return jobs


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["audit", "status", "enqueue", "claim", "heartbeat", "transition", "recover", "finding", "register-result"])
    parser.add_argument("--file")
    parser.add_argument("--job")
    parser.add_argument("--owner")
    parser.add_argument("--stream")
    parser.add_argument("--state")
    parser.add_argument("--reason")
    parser.add_argument("--fingerprint")
    parser.add_argument("--observed-ref")
    parser.add_argument("--reconciled-by")
    parser.add_argument("--evidence", nargs="*", default=[])
    args = parser.parse_args()
    db = connect()
    if args.command == "audit":
        result = audit(db)
    elif args.command == "enqueue":
        result = enqueue(db, json.loads(Path(args.file).read_text(encoding="utf-8")))
    elif args.command == "register-result":
        result = register_result(db,args.file,args.observed_ref,args.reconciled_by)
    elif args.command == "claim":
        result = claim(db, args.owner, stream=args.stream)
    elif args.command == "heartbeat":
        result = heartbeat(db, args.job, args.owner)
    elif args.command == "transition":
        result = transition(db, args.job, args.state, args.evidence, args.reason, args.owner)
    elif args.command == "recover":
        result = recover(db, args.job, args.reason)
    elif args.command == "finding":
        result = finding(db, args.job, args.fingerprint, args.reason)
    else:
        result = export(db)
    export(db)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
