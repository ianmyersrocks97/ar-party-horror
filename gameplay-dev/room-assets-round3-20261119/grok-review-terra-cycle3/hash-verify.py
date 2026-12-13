"""Read-only cycle3 seal check. Writes only hash-verify.json beside this script."""
import datetime
import hashlib
import json
import pathlib
import re

home = pathlib.Path(r"D:/AR-Party-Horror/gameplay-dev/room-assets-round3-20261119")
root = pathlib.Path(r"D:/AR-Party-Horror")
out = home / "grok-review-terra-cycle3"
seal = home / "terra-cycle3"


def sha(path):
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def load(path):
    raw = path.read_bytes()
    if raw.startswith(b"\xff\xfe") or raw.startswith(b"\xfe\xff"):
        text = raw.decode("utf-16")
    else:
        text = raw.decode("utf-8-sig")
    return json.loads(text)


manifest = load(seal / "source-manifest.json")
baseline = load(home / "baseline-manifest.json")
inputs = load(home / "intake-input-hashes.json")
owned = {item["path"] for item in manifest["files"]}
source_rows = []
drift = []
for item in manifest["files"]:
    live = root / item["path"]
    snap = seal / "source" / item["path"]
    live_sha = sha(live) if live.exists() else None
    snap_sha = sha(snap) if snap.exists() else None
    live_bytes = live.stat().st_size if live.exists() else None
    snap_bytes = snap.stat().st_size if snap.exists() else None
    ok = (
        live_sha == item["sha256"]
        and snap_sha == item["sha256"]
        and live_bytes == item["bytes"]
        and snap_bytes == item["bytes"]
    )
    if not ok:
        drift.append(item["path"])
    source_rows.append({
        "path": item["path"],
        "manifest": item["sha256"],
        "bytes": item["bytes"],
        "live": live_sha,
        "snap": snap_sha,
        "liveBytes": live_bytes,
        "snapBytes": snap_bytes,
        "ok": ok,
    })

protected = [item for item in baseline["files"] if item["path"] not in owned]
protected_drift = []
for item in protected:
    path = root / item["path"]
    got = sha(path) if path.exists() else None
    if got != item["sha256"]:
        protected_drift.append({"path": item["path"], "expected": item["sha256"], "actual": got})

input_drift = []
for item in inputs:
    path = home / item["path"]
    got = sha(path) if path.exists() else None
    if got != item["sha256"]:
        input_drift.append({"path": item["path"], "expected": item["sha256"], "actual": got, "exists": path.exists()})

old_seals = {}
for name in ("luna-sealed", "terra-cycle1", "root-cycle2"):
    old = home / name
    old_manifest = load(old / "source-manifest.json")
    old_drift = []
    for item in old_manifest["files"]:
        snap = old / "source" / item["path"]
        got = sha(snap) if snap.exists() else None
        if got != item["sha256"] or (snap.exists() and snap.stat().st_size != item["bytes"]):
            old_drift.append(item["path"])
    old_seals[name] = {"files": len(old_manifest["files"]), "snapshotDrift": old_drift}

cycle2 = {item["path"]: item["sha256"] for item in load(home / "root-cycle2" / "source-manifest.json")["files"]}
delta_vs_cycle2 = []
for item in manifest["files"]:
    previous = cycle2.get(item["path"])
    if previous != item["sha256"]:
        delta_vs_cycle2.append({"path": item["path"], "cycle3": item["sha256"], "rootCycle2": previous, "bytes": item["bytes"]})

def tap_counts(directory):
    rows = []
    if not directory.exists():
        return {"missing": str(directory), "taps": [], "exits": {}, "ok": 0, "notOk": 0, "skip": 0}
    for path in sorted(directory.glob("*.tap")):
        ok = not_ok = skip = 0
        eperm = 0
        for line in path.read_text("utf-8", errors="replace").splitlines():
            if "EPERM" in line:
                eperm += 1
            if line.startswith("ok ") and "# SKIP" in line:
                skip += 1
            elif line.startswith("ok "):
                ok += 1
            elif line.startswith("not ok "):
                not_ok += 1
        rows.append({"file": path.name, "bytes": path.stat().st_size, "sha256": sha(path), "ok": ok, "notOk": not_ok, "skip": skip, "epermLines": eperm})
    exits = {path.name: path.read_text("utf-8", errors="replace").strip() for path in sorted(directory.glob("*.exit"))}
    return {"taps": rows, "exits": exits, "ok": sum(row["ok"] for row in rows), "notOk": sum(row["notOk"] for row in rows), "skip": sum(row["skip"] for row in rows)}

def patch_files(path):
    files = []
    current = None
    adds = dels = 0
    for line in path.read_text("utf-8", errors="replace").splitlines():
        if line.startswith("+++ "):
            if current:
                current["adds"] = adds
                current["dels"] = dels
                files.append(current)
            name = line[4:].strip()
            if name.startswith("b/"):
                name = name[2:]
            current = {"path": name}
            adds = dels = 0
        elif current and line.startswith("+") and not line.startswith("+++"):
            adds += 1
        elif current and line.startswith("-") and not line.startswith("---"):
            dels += 1
    if current:
        current["adds"] = adds
        current["dels"] = dels
        files.append(current)
    return files

handwritten = seal / "handwritten-full-diff.patch"
cycle3_delta = seal / "cycle3-delta.patch"
catalog_path = seal / "source" / "gameplay-dev/minotaur-scene/sandbox/content/dressing/catalog.private.json"
catalog = load(catalog_path)
asset_list = catalog.get("assets") if isinstance(catalog, dict) else None
required = {"id", "name", "file", "credit", "url", "sourceSha256", "sourceBounds", "bytes", "license", "scope"}
missing_keys = []
if isinstance(asset_list, list):
    for entry in asset_list:
        if isinstance(entry, dict):
            absent = sorted(required - set(entry))
            if absent:
                missing_keys.append({"id": entry.get("id"), "absent": absent})

evidence = load(seal / "evidence-manifest.json")
evidence_rows = evidence if isinstance(evidence, list) else evidence.get("files", [])
evidence_drift = []
for item in evidence_rows:
    path = seal / item["path"]
    got = sha(path) if path.exists() else None
    size = path.stat().st_size if path.exists() else None
    if got != item["sha256"] or size != item["bytes"]:
        evidence_drift.append({"path": item["path"], "expected": item["sha256"], "actual": got, "bytes": size, "expectedBytes": item["bytes"]})

report = seal / "repair-evidence" / "report.md"
report_bytes = report.read_bytes()
gate = tap_counts(seal / "tests")
isolated = tap_counts(home / "terra-cycle3-isolated-gate")
# Unique suite: engine.tap trailer and engine-full.tap are one 52-check run.
unique = []
for row in gate["taps"]:
    if row["file"] == "engine.tap":
        continue
    unique.append(row)
unique_ok = sum(row["ok"] for row in unique)

focused = []
for path in sorted((seal / "repair-evidence").glob("focused-attempt*.tap")):
    ok = not_ok = 0
    for line in path.read_text("utf-8", errors="replace").splitlines():
        if line.startswith("ok ") and "# SKIP" not in line:
            ok += 1
        elif line.startswith("not ok "):
            not_ok += 1
    focused.append({"file": path.name, "ok": ok, "notOk": not_ok, "bytes": path.stat().st_size, "sha256": sha(path)})

lines = {}
for item in manifest["files"]:
    path = seal / "source" / item["path"]
    if path.name == "catalog.private.json":
        lines[item["path"]] = "generated"
        continue
    text = path.read_text("utf-8", errors="replace")
    lines[item["path"]] = {"lines": text.count("\n") + (0 if text.endswith("\n") else 1), "bytes": item["bytes"], "sha256": item["sha256"]}

content_tap = (seal / "tests" / "content.tap").read_text("utf-8", errors="replace")
eperm_samples = [line.strip()[:240] for line in content_tap.splitlines() if "EPERM" in line][:6]

result = {
    "at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    "sourceFiles": len(manifest["files"]),
    "sourceRows": source_rows,
    "sourceDrift": drift,
    "baselineFiles": len(baseline["files"]),
    "protectedFiles": len(protected),
    "protectedDriftCount": len(protected_drift),
    "protectedDrift": protected_drift[:20],
    "inputs": len(inputs),
    "inputDrift": input_drift,
    "oldSeals": old_seals,
    "deltaVsRootCycle2": delta_vs_cycle2,
    "passed": (
        not drift and not protected_drift and not input_drift
        and len(manifest["files"]) == 17 and len(protected) == 107 and len(inputs) == 7
        and all(not item["snapshotDrift"] for item in old_seals.values())
        and not evidence_drift
    ),
    "catalog": {
        "sha256": sha(catalog_path),
        "bytes": catalog_path.stat().st_size,
        "topKeys": sorted(catalog.keys()) if isinstance(catalog, dict) else None,
        "assetCount": len(asset_list) if isinstance(asset_list, list) else None,
        "missingRequiredKeys": missing_keys[:10],
        "manifestMatch": sha(catalog_path) == "c9c2659a0585a1cf184e34527fe3b0de492a58b9a3ec6985d047876a0337729f",
    },
    "handwrittenDiff": {
        "bytes": handwritten.stat().st_size,
        "sha256": sha(handwritten),
        "files": patch_files(handwritten),
    },
    "cycle3Delta": {
        "bytes": cycle3_delta.stat().st_size,
        "sha256": sha(cycle3_delta),
        "files": patch_files(cycle3_delta),
    },
    "sourceLines": lines,
    "sealTests": gate,
    "isolatedGate": isolated,
    "uniqueOkExcludingEngineTrailer": unique_ok,
    "uniqueFiles": [row["file"] for row in unique],
    "focused": focused,
    "epermSamples": eperm_samples,
    "terraReport": {"bytes": len(report_bytes), "sha256": hashlib.sha256(report_bytes).hexdigest()},
    "evidenceManifestCount": len(evidence_rows),
    "evidenceDriftCount": len(evidence_drift),
    "evidenceDrift": evidence_drift[:10],
    "rootHashCheck": load(seal / "root-hash-check.json"),
    "preseal": load(home / "root-cycle3-preseal-check.json"),
    "preservation": load(seal / "repair-evidence" / "preservation-vs-root-cycle2.json"),
}
(out / "hash-verify.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
print("PASSED", result["passed"])
print("source", result["sourceFiles"], "protected", result["protectedFiles"], "inputs", result["inputs"])
print("drift", drift)
print("protectedDrift", result["protectedDriftCount"], "inputDrift", input_drift)
print("delta", json.dumps(delta_vs_cycle2))
print("old", json.dumps(old_seals))
print("catalog", result["catalog"]["assetCount"], result["catalog"]["manifestMatch"], result["catalog"]["topKeys"])
print("unique", unique_ok, [(row["file"], row["ok"], row["notOk"], row["skip"]) for row in unique])
print("engine trailer", [row for row in gate["taps"] if row["file"] == "engine.tap"])
print("isolated", isolated["ok"], isolated["notOk"], isolated["exits"])
print("evidence", result["evidenceManifestCount"], result["evidenceDriftCount"])
print("report", result["terraReport"])
print("handwritten files", [item["path"] for item in result["handwrittenDiff"]["files"]])
print("eperm", len(eperm_samples))
