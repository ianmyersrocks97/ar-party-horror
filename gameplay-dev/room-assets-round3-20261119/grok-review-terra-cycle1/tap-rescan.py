"""Summarize focused and gate logs by their own pass/fail trailer."""
import json
import pathlib
import re

home = pathlib.Path(r"D:/AR-Party-Horror/gameplay-dev/room-assets-round3-20261119")
out = home / "grok-review-terra-cycle1"


def text_of(path):
    raw = path.read_bytes()
    if raw.startswith(b"\xff\xfe") or raw.startswith(b"\xfe\xff"):
        return raw.decode("utf-16"), "utf-16"
    if b"\x00" in raw[:100]:
        return raw.decode("utf-16-le"), "utf-16-le"
    return raw.decode("utf-8-sig", errors="replace"), "utf-8"


def summarize(path):
    text, encoding = text_of(path)
    def grab(label):
        values = [int(match) for match in re.findall(rf"# {label} (\d+)", text)]
        if not values:
            values = [int(match) for match in re.findall(rf"ℹ {label} (\d+)", text)]
        return values[-1] if values else None
    fails = re.findall(r"^not ok .+$", text, re.M)
    return {
        "file": path.name,
        "bytes": path.stat().st_size,
        "encoding": encoding,
        "tests": grab("tests"),
        "pass": grab("pass"),
        "fail": grab("fail"),
        "skipped": grab("skipped"),
        "notOk": len(fails),
        "failNames": [line[:180] for line in fails[:6]],
    }


focused = []
for path in sorted((home / "evidence" / "terra-cycle1").glob("*.tap")):
    focused.append(summarize(path))
gate = [summarize(path) for path in sorted((home / "terra-cycle1-isolated-gate").glob("*.tap"))]
seal = [summarize(path) for path in sorted((home / "terra-cycle1" / "tests").glob("*.tap"))]
report = {
    "focused": focused,
    "focusedPass": sum(row["pass"] or 0 for row in focused),
    "focusedFail": sum(row["fail"] or 0 for row in focused),
    "focusedMissingTrailer": [row["file"] for row in focused if row["pass"] is None],
    "focusedFailedFiles": [row for row in focused if (row["fail"] or 0) > 0 or row["notOk"]],
    "gate": gate,
    "gatePass": sum(row["pass"] or 0 for row in gate),
    "gateFail": sum(row["fail"] or 0 for row in gate),
    "seal": seal,
    "sealPass": sum(row["pass"] or 0 for row in seal),
}
(out / "tap-rescan.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
print("focused", len(focused), "pass", report["focusedPass"], "fail", report["focusedFail"], "missing", report["focusedMissingTrailer"])
print("failed files", [(row["file"], row["fail"], row["notOk"]) for row in report["focusedFailedFiles"]])
print("gate", [(row["file"], row["tests"], row["pass"], row["fail"], row["skipped"]) for row in gate])
print("seal", [(row["file"], row["tests"], row["pass"], row["fail"], row["skipped"]) for row in seal])
