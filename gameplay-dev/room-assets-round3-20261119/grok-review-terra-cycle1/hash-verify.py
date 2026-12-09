"""Read-only seal check. Writes only hash-verify.json beside this script."""
import datetime
import hashlib
import json
import pathlib

home = pathlib.Path(r"D:/AR-Party-Horror/gameplay-dev/room-assets-round3-20261119")
root = pathlib.Path(r"D:/AR-Party-Horror")
out = home / "grok-review-terra-cycle1"
seal = home / "terra-cycle1"


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load(path):
    return json.loads(path.read_text("utf-8-sig"))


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
    source_rows.append(
        {
            "path": item["path"],
            "manifest": item["sha256"],
            "bytes": item["bytes"],
            "live": live_sha,
            "snap": snap_sha,
            "liveBytes": live_bytes,
            "snapBytes": snap_bytes,
            "ok": ok,
        }
    )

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
        input_drift.append(
            {"path": item["path"], "expected": item["sha256"], "actual": got, "exists": path.exists()}
        )

luna = home / "luna-sealed" / "source-manifest.json"
luna_note = None
if luna.exists():
    luna_manifest = load(luna)
    luna_map = {item["path"]: item["sha256"] for item in luna_manifest["files"]}
    luna_note = {
        "lunaFiles": len(luna_manifest["files"]),
        "terraFiles": len(manifest["files"]),
        "hashDiffer": [item["path"] for item in manifest["files"] if luna_map.get(item["path"]) != item["sha256"]],
        "onlyTerra": sorted(owned - set(luna_map)),
        "onlyLuna": sorted(set(luna_map) - owned),
    }

report = home / "evidence" / "terra-cycle1" / "report.md"
report_bytes = report.read_bytes()
catalog_path = seal / "source" / "gameplay-dev/minotaur-scene/sandbox/content/dressing/catalog.private.json"
catalog = load(catalog_path)


def summarize(obj):
    if isinstance(obj, dict):
        return {"type": "object", "keys": sorted(obj.keys()), "nkeys": len(obj)}
    if isinstance(obj, list):
        return {"type": "array", "len": len(obj), "sample": summarize(obj[0]) if obj else None}
    return {"type": type(obj).__name__}


assets = None
if isinstance(catalog, dict):
    for key in ("assets", "entries", "models", "items"):
        if isinstance(catalog.get(key), list):
            assets = {"key": key, "count": len(catalog[key])}
            ids = []
            for entry in catalog[key][:12]:
                if isinstance(entry, dict):
                    ids.append({k: entry.get(k) for k in ("id", "name", "bytes", "sourceBytes", "role") if k in entry})
            assets["sample"] = ids
            break

def tap_counts(directory):
    rows = []
    if not directory.exists():
        return {"missing": str(directory), "taps": [], "exits": {}, "ok": 0, "notOk": 0, "skip": 0}
    for path in sorted(directory.glob("*.tap")):
        ok = not_ok = skip = 0
        for line in path.read_text("utf-8", errors="replace").splitlines():
            if line.startswith("ok ") and "# SKIP" in line:
                skip += 1
            elif line.startswith("ok "):
                ok += 1
            elif line.startswith("not ok "):
                not_ok += 1
        rows.append({"file": path.name, "bytes": path.stat().st_size, "ok": ok, "notOk": not_ok, "skip": skip})
    exits = {path.name: path.read_text("utf-8", errors="replace").strip() for path in sorted(directory.glob("*.exit"))}
    return {
        "taps": rows,
        "exits": exits,
        "ok": sum(row["ok"] for row in rows),
        "notOk": sum(row["notOk"] for row in rows),
        "skip": sum(row["skip"] for row in rows),
    }


evidence = tap_counts(home / "evidence" / "terra-cycle1")
diffs = {}
for rel in (
    "terra-cycle1/source-diff.patch",
    "evidence/terra-cycle1/handwritten-diff-final.patch",
    "evidence/terra-cycle1/handwritten-diff.patch",
    "evidence/terra-cycle1/restart-assertion-diff.patch",
):
    path = home / rel
    if not path.exists():
        diffs[rel] = None
        continue
    diffs[rel] = {
        "bytes": path.stat().st_size,
        "sha256": sha(path),
        "lines": sum(1 for _ in path.open("r", encoding="utf-8", errors="replace")),
    }

lines = {}
for item in manifest["files"]:
    path = seal / "source" / item["path"]
    if path.name == "catalog.private.json":
        lines[item["path"]] = "generated"
        continue
    lines[item["path"]] = sum(1 for _ in path.open("r", encoding="utf-8", errors="replace"))

logs = {}
for rel in (
    "evidence/terra-cycle1/isolated-gate-command.log",
    "evidence/terra-cycle1/final-command.log",
    "evidence/terra-cycle1/integration-command.log",
):
    path = home / rel
    if not path.exists():
        continue
    text = path.read_text("utf-8", errors="replace")
    logs[rel] = {"bytes": path.stat().st_size, "sha256": sha(path), "head": text[:1200], "tail": text[-1200:]}

# evidence-manifest entry count
eman = load(seal / "evidence-manifest.json")
eman_count = len(eman) if isinstance(eman, list) else (len(eman.get("files", eman.get("entries", []))) if isinstance(eman, dict) else None)

result = {
    "at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    "sourceFiles": len(manifest["files"]),
    "sourceRows": source_rows,
    "sourceDrift": drift,
    "protectedBaselineFiles": len(baseline["files"]),
    "protectedFiles": len(protected),
    "protectedDriftCount": len(protected_drift),
    "protectedDrift": protected_drift[:30],
    "intakeInputs": len(inputs),
    "inputPaths": [item["path"] for item in inputs],
    "inputDrift": input_drift,
    "passed": (
        not drift
        and not protected_drift
        and not input_drift
        and len(manifest["files"]) == 16
        and len(protected) == 107
        and len(inputs) == 7
    ),
    "luna": luna_note,
    "report": {
        "bytes": len(report_bytes),
        "sha256": hashlib.sha256(report_bytes).hexdigest(),
        "expectedBytes": 10684,
        "expectedSha": "f50fad94223cc9984cc08676b8a6f39eb2080795a3c42596f81ce8812e71f824",
    },
    "catalog": {
        "bytes": catalog_path.stat().st_size,
        "sha256": sha(catalog_path),
        "summary": summarize(catalog),
        "assets": assets,
    },
    "sourceLines": lines,
    "diffs": diffs,
    "isolatedGate": tap_counts(home / "terra-cycle1-isolated-gate"),
    "sealTests": tap_counts(seal / "tests"),
    "evidenceTapSummary": {
        "ok": evidence["ok"],
        "notOk": evidence["notOk"],
        "skip": evidence["skip"],
        "files": len(evidence["taps"]),
        "notOkFiles": [row for row in evidence["taps"] if row["notOk"]],
        "filesDetail": evidence["taps"],
    },
    "logs": logs,
    "evidenceManifestShape": summarize(eman) if not isinstance(eman, list) else {"type": "array", "len": len(eman)},
    "evidenceManifestCount": eman_count if not isinstance(eman, list) else len(eman),
}
(out / "hash-verify.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
print("PASSED", result["passed"])
print("source", result["sourceFiles"], "protected", result["protectedFiles"], "inputs", result["intakeInputs"])
print("drift", drift, "protectedDrift", len(protected_drift), "inputDrift", input_drift)
print("report", result["report"])
print("isolated", result["isolatedGate"]["ok"], result["isolatedGate"]["notOk"], result["isolatedGate"]["skip"], result["isolatedGate"]["exits"])
print("sealTests", result["sealTests"]["ok"], result["sealTests"]["notOk"], result["sealTests"]["skip"], result["sealTests"]["exits"])
print("lines", json.dumps(lines, indent=2))
print("diffs", json.dumps({k: None if v is None else [v["bytes"], v["lines"]] for k, v in diffs.items()}))
print("catalog", result["catalog"]["sha256"], result["catalog"]["bytes"], result["catalog"]["summary"], assets)
print("luna", json.dumps(luna_note))
print("evidenceManifest", result["evidenceManifestCount"], result["evidenceManifestShape"])
