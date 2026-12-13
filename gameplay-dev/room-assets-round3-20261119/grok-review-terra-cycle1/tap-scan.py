"""Decode evidence TAP logs without modifying them. Writes tap-scan.json here."""
import json
import pathlib

home = pathlib.Path(r"D:/AR-Party-Horror/gameplay-dev/room-assets-round3-20261119")
out = home / "grok-review-terra-cycle1"


def decode(path):
    raw = path.read_bytes()
    if raw.startswith(b"\xff\xfe") or raw.startswith(b"\xfe\xff"):
        text = raw.decode("utf-16")
        encoding = "utf-16-bom"
    elif raw.startswith(b"\xef\xbb\xbf"):
        text = raw.decode("utf-8-sig")
        encoding = "utf-8-bom"
    else:
        # UTF-16 without BOM: NUL in the first 80 bytes
        sample = raw[:80]
        if sample.count(b"\x00") > 8:
            text = raw.decode("utf-16-le")
            encoding = "utf-16-le"
        else:
            text = raw.decode("utf-8", errors="replace")
            encoding = "utf-8"
    ok = not_ok = skip = 0
    names_fail = []
    plans = []
    for line in text.splitlines():
        stripped = line.strip()
        if stripped.startswith("ok ") and "# SKIP" in stripped:
            skip += 1
        elif stripped.startswith("ok "):
            ok += 1
        elif stripped.startswith("not ok "):
            not_ok += 1
            names_fail.append(stripped[:240])
        elif stripped.startswith("1..") or stripped.startswith("# tests") or stripped.startswith("# pass") or stripped.startswith("# fail") or stripped.startswith("# skipped"):
            plans.append(stripped[:200])
    tail = [line.strip()[:220] for line in text.splitlines() if line.strip()][-8:]
    head = [line.strip()[:220] for line in text.splitlines() if line.strip()][:6]
    return {
        "file": str(path.relative_to(home)).replace("\\", "/"),
        "bytes": path.stat().st_size,
        "encoding": encoding,
        "ok": ok,
        "notOk": not_ok,
        "skip": skip,
        "plans": plans[-6:],
        "fails": names_fail[:8],
        "head": head,
        "tail": tail,
    }


rows = []
for directory in (
    home / "evidence" / "terra-cycle1",
    home / "terra-cycle1-isolated-gate",
    home / "terra-cycle1" / "tests",
):
    for path in sorted(directory.glob("*.tap")):
        rows.append(decode(path))

summary = {
    "evidence": [row for row in rows if row["file"].startswith("evidence/")],
    "isolated": [row for row in rows if "isolated-gate" in row["file"]],
    "seal": [row for row in rows if row["file"].startswith("terra-cycle1/tests/")],
}
evidence = summary["evidence"]
(out / "tap-scan.json").write_text(json.dumps({
    "evidenceCount": len(evidence),
    "evidenceOk": sum(row["ok"] for row in evidence),
    "evidenceNotOk": sum(row["notOk"] for row in evidence),
    "evidenceSkip": sum(row["skip"] for row in evidence),
    "evidenceFails": [row for row in evidence if row["notOk"]],
    "finalTransform": next(row for row in evidence if row["file"].endswith("two-room-transform-final.tap")),
    "protected": [row for row in evidence if "protected-room-b" in row["file"]],
    "isolated": summary["isolated"],
    "seal": summary["seal"],
    "zeroOkEvidence": [row["file"] for row in evidence if row["ok"] == 0 and row["notOk"] == 0],
}, indent=2), encoding="utf-8")
print("evidence", len(evidence), "ok", sum(row["ok"] for row in evidence), "notOk", sum(row["notOk"] for row in evidence), "skip", sum(row["skip"] for row in evidence))
print("zero", [row["file"] for row in evidence if row["ok"] == 0 and row["notOk"] == 0])
final = next(row for row in evidence if row["file"].endswith("two-room-transform-final.tap"))
print("FINAL", final["encoding"], final["ok"], final["notOk"], final["plans"], final["tail"])
print("FAILS")
for row in evidence:
    if row["notOk"]:
        print(row["file"], row["notOk"], row["fails"][:2])
