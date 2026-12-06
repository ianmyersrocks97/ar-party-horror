#!/usr/bin/env python3
"""Engineering inspection portal generator. Python 3.11 stdlib only. See README.md."""
import argparse, hashlib, html, json, math, os, posixpath, re, shutil, subprocess, sys, tempfile
from datetime import datetime, timezone

SCHEMA = "1.0.0"
PREVIEW_LABEL = "LOCAL PREVIEW \u2014 uncommitted inputs"
RESERVED_ROUTES = {"tests/", "changelog/", "ai/"}
BUDGET_DEFAULTS = {"index": 800, "status": 1200, "system": 2000, "page": 2500,
                   "initial_retrieval": 6000, "task_retrieval": 12000}


class Fail(Exception):
    def __init__(self, *msgs):
        super().__init__("; ".join(msgs))
        self.msgs = list(msgs)


def tokens(text):
    return math.ceil(len(text) / 4)


def sha256(data):
    return hashlib.sha256(data).hexdigest()


# ---------------------------------------------------------------- scanner
# Allowlist (minimal): the configured public_base_url text, and 40-64 char hex digests that follow a
# key named *revision / sha256 / commit (git shas and manifest hashes). Everything else fails closed.
_RULES = [
    ("private-key", r"-----BEGIN"),
    ("aws-key", r"\bAKIA[0-9A-Z]{16}\b"),
    ("github-token", r"\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})"),
    ("sk-key", r"\bsk-[A-Za-z0-9_-]{20,}"),
    ("slack-token", r"\bxox[abprs]-[A-Za-z0-9-]{10,}"),
    ("jwt", r"\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{4,}"),
    ("secret-assignment", r"(?i)\b(?:api[_-]?key|apikey|secret|token|password)\b[\"']?\s*[=:]\s*[\"']?[^\s\"'<>,;]{6,}"),
    ("windows-path", r"(?<![A-Za-z0-9])[A-Za-z]:[\\/]"),
    ("unix-home-path", r"(?<![\w:/.-])/(?:Users|home)/"),
    ("unc-path", r"\\\\[\w.-]+\\"),
    ("private-ip", r"(?<![\d.])(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(?![\d])"),
    ("email", r"[\w.+-]+@[\w-]+\.[\w.-]+"),
    ("env-file", r"(?<![\w-])\.env\b"),
    ("file-url", r"(?i)file://"),
]
_RULES = [(n, re.compile(p)) for n, p in _RULES]
_DIGEST_OK = re.compile(r"(?i)(?:sha256|revision|commit)\"?\s*[:=]\s*\"?[0-9a-f]{40,64}")


def _entropy(s):
    return -sum(s.count(c) / len(s) * math.log2(s.count(c) / len(s)) for c in set(s))


def scan_text(text, allow=()):
    """Return [(rule, line_no)]; never returns matched values."""
    for a in allow:
        if a:
            text = text.replace(a, " " * len(a))
    text = _DIGEST_OK.sub(lambda m: " " * len(m.group()), text)
    hits = []
    line_of = lambda pos: text.count("\n", 0, pos) + 1
    for name, rx in _RULES:
        hits += [(name, line_of(m.start())) for m in rx.finditer(text)]
    for m in re.finditer(r"[A-Za-z0-9+/=_-]{32,}", text):
        t = m.group()
        if re.fullmatch(r"[0-9a-fA-F]{32,}", t) or (re.search(r"\d", t) and re.search(r"[a-z]", t)
                                                    and re.search(r"[A-Z]", t) and _entropy(t) >= 4.0):
            hits.append(("high-entropy", line_of(m.start())))
    return sorted(set(hits), key=lambda h: (h[1], h[0]))


# ---------------------------------------------------------------- markdown
def inline(s):
    out = []
    for i, part in enumerate(re.split(r"(`[^`]+`)", s)):
        if i % 2:
            out.append("<code>" + html.escape(part[1:-1]) + "</code>")
            continue
        p = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", html.escape(part))

        def link(m):
            if re.match(r"(?i)\s*(javascript|data|vbscript):", html.unescape(m.group(2))):
                return m.group(1)
            return f'<a href="{m.group(2)}">{m.group(1)}</a>'
        out.append(re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", link, p))
    return "".join(out)


_LIST = re.compile(r"\s*(?:[-*]|\d+\.)\s+(.*)")


def md_to_html(md):
    lines, out, i = md.split("\n"), [], 0
    while i < len(lines):
        ln = lines[i]
        if ln.startswith("```"):
            j, buf = i + 1, []
            while j < len(lines) and not lines[j].startswith("```"):
                buf.append(lines[j])
                j += 1
            out.append("<pre><code>" + html.escape("\n".join(buf)) + "</code></pre>")
            i = j + 1
        elif re.match(r"#{1,6}\s+", ln):
            n = len(ln) - len(ln.lstrip("#"))
            out.append(f"<h{n}>{inline(ln[n:].strip())}</h{n}>")
            i += 1
        elif _LIST.match(ln):
            tag = "ol" if re.match(r"\s*\d+\.", ln) else "ul"
            items = []
            while i < len(lines) and _LIST.match(lines[i]):
                items.append("<li>" + inline(_LIST.match(lines[i]).group(1)) + "</li>")
                i += 1
            out.append(f"<{tag}>{''.join(items)}</{tag}>")
        elif ln.startswith("|") and i + 1 < len(lines) and re.match(r"\|[\s:|-]+\|?\s*$", lines[i + 1]):
            rows, j = [], i
            while j < len(lines) and lines[j].startswith("|"):
                rows.append([c.strip() for c in lines[j].strip().strip("|").split("|")])
                j += 1
            th = "".join(f"<th>{inline(c)}</th>" for c in rows[0])
            tr = "".join("<tr>" + "".join(f"<td>{inline(c)}</td>" for c in r) + "</tr>" for r in rows[2:])
            out.append(f'<div class="t"><table><tr>{th}</tr>{tr}</table></div>')
            i = j
        elif not ln.strip():
            i += 1
        else:
            buf = []
            while i < len(lines) and lines[i].strip() and not (buf and re.match(r"```|#{1,6}\s|\||\s*(?:[-*]|\d+\.)\s", lines[i])):
                buf.append(lines[i].strip())
                i += 1
            out.append("<p>" + inline(" ".join(buf)) + "</p>")
    return "\n".join(out)


# ---------------------------------------------------------------- git / config / docs
def git(root, *a, check=True):
    r = subprocess.run(["git", "-C", root, *a], capture_output=True, text=True, encoding="utf-8", errors="replace")
    if check and r.returncode:
        raise Fail(f"git {a[0]} failed: {r.stderr.strip()[:200]}")
    return r.stdout


def safe_rel(p, what):
    if (not isinstance(p, str) or not p or os.path.isabs(p) or re.match(r"^[A-Za-z]:", p)
            or p.startswith(("/", "\\")) or ".." in re.split(r"[\\/]", p)):
        raise Fail(f"{what}: unsafe path {p!r} (must be relative, no '..')")
    return p.replace("\\", "/")


def load_config(path):
    path = os.path.abspath(path)
    try:
        with open(path, encoding="utf-8") as f:
            cfg = json.load(f)
    except (OSError, ValueError) as e:
        raise Fail(f"config unreadable: {e}")
    cfg["_root"], cfg["_cfg_rel"] = os.path.dirname(path), os.path.basename(path)
    miss = [k for k in ("project_id", "display_name", "public_base_url", "docs_root", "pages", "packets") if k not in cfg]
    if miss:
        raise Fail("config missing keys: " + ", ".join(miss))
    cfg["budgets"] = {**BUDGET_DEFAULTS, **cfg.get("budgets", {})}
    cfg["public_base_url"] = cfg["public_base_url"].rstrip("/") + "/"
    safe_rel(cfg["docs_root"], "docs_root")
    ids = set()
    for pg in cfg["pages"]:
        r = pg.get("route", "")
        if r:
            safe_rel(r, "page route")
        if (r and not r.endswith("/")) or r in RESERVED_ROUTES:
            raise Fail(f"page {pg.get('id')}: route must end with '/' and not be reserved")
        safe_rel(pg.get("doc"), f"page {pg.get('id')} doc")
    for pk in cfg["packets"]:
        safe_rel(pk.get("doc"), f"packet {pk.get('id')} doc")
        if not re.fullmatch(r"[A-Za-z0-9_-]+", str(pk.get("id", ""))) or pk["id"] in ids or pk["id"] == "INDEX":
            raise Fail(f"packet id invalid or duplicate: {pk.get('id')!r}")
        ids.add(pk["id"])
    for d in cfg.get("private_docs", []):
        safe_rel(d, "private_docs")
    if cfg.get("evidence", {}).get("tests"):
        safe_rel(cfg["evidence"]["tests"], "evidence.tests")
    for s in cfg.get("test_suites", []):
        safe_rel(s.get("cwd", "."), f"suite {s.get('id')} cwd")
    return cfg


def parse_doc(text, rel):
    m = re.match(r"---\n(.*?)\n---\n?(.*)\Z", text, re.S)
    if not m:
        raise Fail(f"{rel}: missing front matter (fail closed)")
    meta = {}
    for line in m.group(1).splitlines():
        if ":" in line:
            k, v = line.split(":", 1)
            meta[k.strip()] = v.strip()
    vis, body = meta.get("visibility"), m.group(2)
    if vis not in ("public", "internal"):
        raise Fail(f"{rel}: visibility missing or unknown (fail closed)")
    ptr = re.search(r"(?im)^(#{1,6})\s*source pointers\s*$", body)
    pointers = []
    if ptr:
        if vis == "public":
            raise Fail(f"{rel}: public doc contains a 'Source pointers' section")
        for ln in body[ptr.end():].split("\n"):
            if re.match(r"#{1,6}\s", ln):
                break
            b = re.match(r"\s*[-*]\s+(.*)", ln)
            if b:
                q = re.search(r"`([^`]+)`", b.group(1))
                pointers.append(q.group(1) if q else b.group(1).split()[0])
    return {"meta": meta, "body": body, "rel": rel, "visibility": vis, "pointers": pointers}


def load_docs(cfg):
    base = os.path.join(cfg["_root"], cfg["docs_root"])
    real = os.path.realpath(base)
    docs, errs = {}, []
    for dp, dn, fn in os.walk(base):
        for f in sorted(fn):
            if not f.endswith(".md"):
                continue
            full = os.path.join(dp, f)
            rel = os.path.relpath(full, base).replace("\\", "/")
            try:
                if not os.path.realpath(full).startswith(real + os.sep):
                    raise Fail(f"{rel}: resolves outside docs_root")
                with open(full, "rb") as fh:
                    docs[rel] = parse_doc(fh.read().decode("utf-8").replace("\r\n", "\n"), rel)
            except Fail as e:
                errs += e.msgs
    cfgd = [p["doc"] for p in cfg["pages"] + cfg["packets"]]
    errs += [f"configured doc not found in docs_root: {d}" for d in cfgd if d.replace("\\", "/") not in docs]
    for d in cfg.get("private_docs", []):
        if d not in docs:
            errs.append(f"private_docs entry not found: {d}")
        elif docs[d]["visibility"] != "internal":
            errs.append(f"private_docs entry must be visibility internal: {d}")
    if errs:
        raise Fail(*errs)
    return docs


def doc_revision(cfg, rel, head):
    p = posixpath.join(cfg["docs_root"], rel)
    out = git(cfg["_root"], "log", "-1", "--format=%H%x09%cI", "--", p).strip()
    return head if not out else (out.split("\t")[0], utc(out.split("\t")[1]))


def utc(iso):
    return datetime.fromisoformat(iso).astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


# ---------------------------------------------------------------- tests evidence
def parse_counts(text):
    c = {}
    for m in re.finditer(r"^[#\u2139]\s*(tests|pass|fail|skipped|todo|cancelled)\s+(\d+)\s*$", text, re.M):
        c[m.group(1)] = int(m.group(2))
    return c if {"tests", "pass", "fail"} <= set(c) else None


def sanitize_cmd(cmd):
    return " ".join(os.path.basename(a.replace("\\", "/")) if (os.path.isabs(a) or re.match(r"^[A-Za-z]:", a)) else a for a in cmd)


def now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def cmd_record_tests(a):
    cfg = load_config(a.config)
    root = cfg["_root"]
    rev = git(root, "rev-parse", "HEAD").strip()
    res = []
    for s in cfg.get("test_suites", []):
        # dirty_paths: only uncommitted edits to tracked files under these paths count against the run (whole tree if unset)
        dirty = bool(git(root, "status", "--porcelain", "--untracked-files=no", "--", *s.get("dirty_paths", ["."])).strip())
        cmd, extra, started = list(s["cmd"]), {}, now()
        if s.get("git_files"):
            files = git(root, "ls-files", "--", *s["git_files"]).split("\n")
            ex = re.compile(s["exclude_regex"]) if s.get("exclude_regex") else None
            files = sorted(f for f in files if f and not (ex and ex.search(f)))
            extra["files_resolved"] = len(files)
            cmd += files
        rec = {"suite_id": s["id"], "command": sanitize_cmd(s["cmd"]), "revision": rev, "tree_dirty": dirty,
               "started_at": started, **extra}
        counts, rc = None, None
        if s.get("git_files") and not extra["files_resolved"]:
            pass  # nothing resolved: unavailable
        else:
            try:
                r = subprocess.run(cmd, cwd=os.path.join(root, s.get("cwd", ".")), capture_output=True, text=True,
                                   encoding="utf-8", errors="replace", timeout=900)
                counts, rc = parse_counts(r.stdout + "\n" + r.stderr), r.returncode
            except (OSError, subprocess.SubprocessError):
                pass
        rec["finished_at"] = now()
        if counts and counts["tests"] > 0:
            counts = {k: counts.get(k, 0) for k in ("tests", "pass", "fail", "skipped", "todo", "cancelled")}
            bad = rc != 0 or counts["fail"] or counts["cancelled"] or not counts["pass"]
            rec["counts"], rec["outcome"] = counts, "failed" if bad else "passed"
        else:
            rec["counts"], rec["outcome"] = None, "unavailable"
        res.append(rec)
        print(f"{s['id']}: {rec['outcome']} {rec['counts'] or ''}")
    p = os.path.join(root, cfg.get("evidence", {}).get("tests", "ops/inspection/evidence/tests.json"))
    os.makedirs(os.path.dirname(p), exist_ok=True)
    write_text(p, dump({"schema_version": SCHEMA, "project_id": cfg["project_id"], "suites": res}))
    return 0 if all(r["outcome"] == "passed" for r in res) else 1


def test_status(cfg, rev):
    ev = {}
    try:
        with open(os.path.join(cfg["_root"], cfg["evidence"]["tests"]), encoding="utf-8") as f:
            ev = {s["suite_id"]: s for s in json.load(f)["suites"]}
    except (OSError, ValueError, KeyError, TypeError):
        pass
    out = []
    for s in cfg.get("test_suites", []):
        e = ev.get(s["id"])
        if not e:
            out.append({"suite_id": s["id"], "status": "not_run"})
            continue
        oc = e.get("outcome") if e.get("outcome") in ("passed", "failed", "unavailable") else "unavailable"
        st, inherited = oc, False
        if e.get("revision") != rev:
            # Inherit only when every later commit touches the evidence file or docs_root; else stale.
            r = subprocess.run(["git", "-C", cfg["_root"], "diff", "--name-only", str(e.get("revision")), rev],
                               capture_output=True, text=True, encoding="utf-8", errors="replace")
            keep = (cfg["evidence"]["tests"], cfg["docs_root"].rstrip("/") + "/")
            changed = [f for f in r.stdout.split("\n") if f]
            inherited = r.returncode == 0 and all(f == keep[0] or f.startswith(keep[1]) for f in changed)
            st = oc if inherited else "stale"
        out.append({"suite_id": s["id"], "status": st, "inherited": inherited, "outcome": oc,
                    "revision": e.get("revision"), "started_at": e.get("started_at"), "finished_at": e.get("finished_at"),
                    "counts": e.get("counts"), "tree_dirty": bool(e.get("tree_dirty"))})
    return out


def overall_status(suites):
    sts = {s["status"] for s in suites}
    if "failed" in sts:
        return "failed"
    for k, v in (("stale", "stale"), ("not_run", "not_run"), ("unavailable", "unknown")):
        if k in sts:
            return v
    return "passed" if sts else "unknown"


def status_label(s):
    st = s["status"]
    if st == "stale":
        return f"stale (inherited from {str(s['revision'])[:7]}, {s.get('finished_at')})"
    notes = []
    if s.get("inherited"):
        notes.append(f"tested at {str(s['revision'])[:7]}; later commits are docs/evidence only")
    if s.get("tree_dirty") and st in ("passed", "failed"):
        notes.append("tested on uncommitted tree")
    return f"{st} ({'; '.join(notes)})" if notes else st


# ---------------------------------------------------------------- build (public)
CSS = ("body{background:#111;color:#ddd;font:16px/1.5 system-ui,sans-serif;margin:0;padding:0 16px 40px;max-width:52rem}"
       "a{color:#7cb7ff}nav{display:flex;flex-wrap:wrap;gap:0 12px}nav a{white-space:nowrap}code,pre{background:#1c1c1c;border-radius:4px}code{overflow-wrap:anywhere}"
       "code{padding:0 3px}pre{padding:10px;overflow:auto}.t{overflow:auto}table{border-collapse:collapse}"
       "td,th{border:1px solid #444;padding:4px 8px;text-align:left}.meta{color:#999;font-size:14px}"
       ".preview{background:#7a2a00;color:#fff;padding:6px 10px;font-weight:bold}")


class Ctx:
    pass


def make_ctx(cfg, outs):
    root = cfg["_root"]
    c = Ctx()
    c.cfg, c.root = cfg, root
    git(root, "rev-parse", "--git-dir")
    c.rev = git(root, "rev-parse", "HEAD").strip()
    c.ts = utc(git(root, "show", "-s", "--format=%cI", "HEAD").strip())
    inputs = [cfg["_cfg_rel"], cfg["docs_root"], "tools/inspection"]
    c.preview = bool(git(root, "status", "--porcelain", "--untracked-files=all", "--", *inputs).strip())
    skip = [os.path.relpath(o, root).replace("\\", "/") for o in outs if not os.path.relpath(o, root).startswith("..")]
    n = 0
    for ln in git(root, "status", "--porcelain").splitlines():
        p = ln[3:].strip('"')
        if not any(p.rstrip("/") == s or s.startswith(p) or p.startswith(s + "/") for s in skip):
            n += 1
    c.dirty_count = n
    c.docs = load_docs(cfg)
    c.suites = test_status(cfg, c.rev)
    c.status = overall_status(c.suites)
    return c


def page_html(c, title, body, route):
    pre = "../" * route.count("/")
    labels = [(p["title"], p["route"]) for p in c.pages] + [("Tests", "tests/"), ("Changelog", "changelog/"), ("AI", "ai/")]
    nav = "".join(f'<a href="{pre}{r}index.html">{html.escape(t)}</a>' for t, r in labels)
    nav += f'<a href="{pre}llms.txt">llms.txt</a><a href="{pre}manifest.json">manifest.json</a>'
    banner = f'<p class="preview">{PREVIEW_LABEL}</p>' if c.preview else ""
    meta = f"{html.escape(c.cfg['display_name'])} &middot; rev {c.rev[:7]} &middot; generated {c.ts} &middot; Tests: {c.status}"
    return ("<!doctype html>\n<html lang=\"en\"><head><meta charset=\"utf-8\">"
            "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
            f"<title>{html.escape(title)} - {html.escape(c.cfg['display_name'])}</title><style>{CSS}</style></head><body>\n"
            f"{banner}<header><p class=\"meta\">{meta}</p><nav>{nav}</nav></header>\n<main>\n{body}\n</main></body></html>\n")


def packet_head(c, title, sid, vis, rev, ts, evidence):
    lines = ["---", f"title: {title}", f"project: {c.cfg['project_id']}", f"system_id: {sid}", f"visibility: {vis}",
             f"schema_version: {SCHEMA}", f"source_revision: {rev}", f"generated_at: {ts}", f"evidence: {evidence}"]
    if c.preview:
        lines.append("preview: true")
    return "\n".join(lines + ["---", "", ""])


def packet_path(pk):
    return f"ai/systems/{pk['id']}.md" if pk.get("kind") == "system" else f"ai/{pk['id']}.md"


def packet_id(pk):
    k = pk.get("kind")
    return ("system:" if k == "system" else "status:" if k == "status" else "packet:") + pk["id"]


def build_public(c):
    cfg, docs = c.cfg, c.docs
    files, meta = {}, {}

    def add(rel, text, id_, mt, budget=None):
        files[rel] = text
        meta[rel] = (id_, mt, budget)
    head = (c.rev, c.ts)
    c.pages = []
    for pg in cfg["pages"]:
        d = docs[pg["doc"].replace("\\", "/")]
        if d["visibility"] == "public":
            c.pages.append({"id": pg["id"], "route": pg.get("route", ""), "doc": d, "title": d["meta"].get("title", pg["id"])})
    if not any(p["route"] == "" for p in c.pages):
        raise Fail("no public home page (route \"\")")
    for p in c.pages:
        add(p["route"] + "index.html", page_html(c, p["title"], md_to_html(p["doc"]["body"]), p["route"]),
            "page:" + p["id"], "text/html", tokens(p["doc"]["body"]))
    # tests page
    rows = ["| Suite | Status | Tests | Pass | Fail | Skipped | Tested revision | Finished |", "|---|---|---|---|---|---|---|---|"]
    for s in c.suites:
        k = s.get("counts") or {}
        rows.append(f"| {s['suite_id']} | {status_label(s)} | {k.get('tests', '-')} | {k.get('pass', '-')} | {k.get('fail', '-')} "
                    f"| {k.get('skipped', '-')} | {str(s.get('revision') or '-')[:7]} | {s.get('finished_at') or '-'} |")
    tmd = f"# Test results\n\nBuild status: **{c.status}**\n\nCurrent revision: `{c.rev[:7]}`\n\n" + "\n".join(rows) + "\n"
    add("tests/index.html", page_html(c, "Tests", md_to_html(tmd), "tests/"), "page:tests", "text/html", tokens(tmd))
    # changelog
    ch = cfg.get("changelog", {})
    log = git(c.root, "log", f"-n{int(ch.get('max_entries', 30))}", "--format=%h%x09%cs%x09%s", "--",
              *[safe_rel(p, "changelog path") for p in ch.get("paths", ["."])])
    ent = []
    for ln in log.splitlines():
        sha, day, subj = (ln.split("\t", 2) + ["", ""])[:3]
        if sha and not scan_text(subj, [cfg["public_base_url"]]):
            ent.append(f"- `{sha}` {day}: {subj}")
    cmd_ = "# Changelog\n\n" + ("\n".join(ent) if ent else "No entries.") + "\n"
    add("changelog/index.html", page_html(c, "Changelog", md_to_html(cmd_), "changelog/"), "page:changelog", "text/html", tokens(cmd_))
    # packets
    pk_ids = []
    pub_pk = [pk for pk in cfg["packets"] if docs[pk["doc"].replace("\\", "/")]["visibility"] == "public"]
    for pk in pub_pk:
        d = docs[pk["doc"].replace("\\", "/")]
        st = pk["id"] == "CURRENT_BUILD"  # only this packet tracks HEAD; others change only with their doc
        rev, ts = head if st else doc_revision(cfg, pk["doc"].replace("\\", "/"), head)
        ev = (f"{c.status} (" + ", ".join(f"{s['suite_id']}={s['status']}" for s in c.suites) + ")") if st else "see ai/TEST_RESULTS.json"
        text = packet_head(c, d["meta"].get("title", pk["id"]), d["meta"].get("system_id", pk["id"]), "public", rev, ts, ev) + d["body"]
        add(packet_path(pk), text, packet_id(pk), "text/markdown")
        pk_ids.append(pk)
    tr = {"schema_version": SCHEMA, "project_id": cfg["project_id"], "source_revision": c.rev, "build_status": c.status,
          "suites": c.suites}
    add("ai/TEST_RESULTS.json", dump(tr), "data:TEST_RESULTS", "application/json")
    sm = {"schema_version": SCHEMA, "project_id": cfg["project_id"], "source_access": cfg.get("private", {}).get("source_access", "not_configured"),
          "note": cfg.get("private", {}).get("note", ""),
          "systems": sorted(pk["id"] for pk in pub_pk if pk.get("kind") == "system")}
    add("ai/SOURCE_MANIFEST.json", dump(sm), "data:SOURCE_MANIFEST", "application/json")
    # INDEX
    il = [f"# {cfg['display_name']} inspection index", "",
          f"Revision `{c.rev[:7]}`, generated {c.ts}, build status **{c.status}**. Token counts are estimates.", "", "## Packets", ""]
    for pk in [p for p in pub_pk if p.get("kind") != "system"]:
        il.append(f"- [{pk['id']}]({pk['id']}.md) ~{tokens(files[packet_path(pk)])} tokens")
    il += ["", "## Systems", ""]
    il += [f"- [{pk['id']}](systems/{pk['id']}.md) ~{tokens(files[packet_path(pk)])} tokens" for pk in pub_pk if pk.get("kind") == "system"]
    il += ["", "## Data", "", "- [TEST_RESULTS.json](TEST_RESULTS.json)", "- [SOURCE_MANIFEST.json](SOURCE_MANIFEST.json)", ""]
    ibody = "\n".join(il)
    add("ai/INDEX.md", packet_head(c, "Index", "INDEX", "public", c.rev, c.ts, c.status) + ibody, "index", "text/markdown")
    add("ai/index.html", page_html(c, "AI index", md_to_html(ibody), "ai/"), "page:ai", "text/html", tokens(ibody))
    # llms.txt
    base = cfg["public_base_url"]
    ll = [f"# {cfg['display_name']}", "", f"> Engineering inspection portal. Revision {c.rev[:7]}, generated {c.ts}, tests {c.status}.", "",
          "## Pages", ""]
    ll += [f"- [{p['title']}]({base}{p['route']}index.html)" for p in c.pages]
    ll += [f"- [Tests]({base}tests/index.html)", f"- [Changelog]({base}changelog/index.html)", "", "## AI packets", "",
           f"- [INDEX]({base}ai/INDEX.md)"]
    ll += [f"- [{pk['id']}]({base}{packet_path(pk)})" for pk in pub_pk]
    ll += [f"- [TEST_RESULTS]({base}ai/TEST_RESULTS.json)", f"- [manifest]({base}manifest.json)", ""]
    add("llms.txt", "\n".join(ll), "llms", "text/plain")
    arts = []
    for rel in sorted(files):
        i, mt, bud = meta[rel]
        b = files[rel].encode("utf-8")
        a = {"id": i, "path": rel, "media_type": mt, "sha256": sha256(b), "bytes": len(b),
             "estimated_tokens": tokens(files[rel]), "visibility": "public"}
        if bud is not None:
            a["budget_tokens"] = bud
        arts.append(a)
    man = {"schema_version": SCHEMA, "project_id": cfg["project_id"], "source_revision": c.rev, "generated_at": c.ts,
           "visibility": "public", "build_status": c.status, "preview": c.preview,
           "repo_dirty_paths_count": c.dirty_count, "budgets": cfg["budgets"], "artifacts": arts}
    files["manifest.json"] = dump(man)
    return files


def build_private(c):
    cfg, files, sysm = c.cfg, {}, []
    for rel, d in sorted(c.docs.items()):
        files["docs/" + rel] = "---\n" + "\n".join(f"{k}: {v}" for k, v in d["meta"].items()) + "\n---\n" + d["body"]
        ptrs = []
        for p in d["pointers"]:
            safe_rel(p, f"{rel} source pointer")
            ptrs.append({"path": p, "exists": os.path.exists(os.path.join(c.root, p))})
        sysm.append({"doc": rel, "visibility": d["visibility"], "system_id": d["meta"].get("system_id", ""), "source_pointers": ptrs})
    for pk in cfg["packets"]:
        d = c.docs[pk["doc"].replace("\\", "/")]
        files[f"packets/{pk['id']}.md"] = packet_head(c, d["meta"].get("title", pk["id"]), d["meta"].get("system_id", pk["id"]),
                                                      d["visibility"], c.rev, c.ts, c.status) + d["body"]
    files["SOURCE_MANIFEST.json"] = dump({"schema_version": SCHEMA, "project_id": cfg["project_id"], "source_revision": c.rev,
                                         "visibility": "private", "docs": sysm})
    return files


def dump(o):
    return json.dumps(o, indent=2, sort_keys=True, ensure_ascii=False) + "\n"


def write_text(path, text):
    with open(path, "wb") as f:
        f.write(text.encode("utf-8"))


def write_tree(dest, files):
    for rel, text in files.items():
        p = os.path.join(dest, *rel.split("/"))
        os.makedirs(os.path.dirname(p), exist_ok=True)
        write_text(p, text)


def swap(new, dest):
    prev = dest + ".prev"
    if os.path.exists(prev):
        shutil.rmtree(prev)
    if os.path.exists(dest):
        os.rename(dest, prev)
    try:
        os.rename(new, dest)
    except OSError:
        if os.path.exists(prev):
            os.rename(prev, dest)
        raise
    shutil.rmtree(prev, ignore_errors=True)


def cmd_generate(a):
    cfg = load_config(a.config)
    out = os.path.abspath(a.out)
    pout = os.path.abspath(a.private_out or os.path.join(cfg["_root"], "build", "inspection-private"))
    c = make_ctx(cfg, [out, pout])
    pub, priv = build_public(c), build_private(c)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    os.makedirs(os.path.dirname(pout), exist_ok=True)
    t1 = tempfile.mkdtemp(prefix=".inspect-pub-", dir=os.path.dirname(out))
    t2 = tempfile.mkdtemp(prefix=".inspect-prv-", dir=os.path.dirname(pout))
    try:
        write_tree(t1, pub)
        write_tree(t2, priv)
        errs = validate_bundle(t1)
        if errs:
            raise Fail(*errs)
        swap(t1, out)
        swap(t2, pout)
    finally:
        shutil.rmtree(t1, ignore_errors=True)
        shutil.rmtree(t2, ignore_errors=True)
    print(f"generated {out} rev={c.rev[:7]} build_status={c.status} preview={c.preview}")
    return 0


# ---------------------------------------------------------------- validate
def check_link(rel, href, paths):
    href = html.unescape(href).split("#")[0].split("?")[0]
    if not href or re.match(r"^[A-Za-z][A-Za-z0-9+.-]*:", href) or href.startswith("//"):
        return None
    if href.startswith("/"):
        return f"{rel}: root-absolute link {href!r} (use relative links)"
    t = posixpath.normpath(posixpath.join(posixpath.dirname(rel), href))
    if t == ".." or t.startswith("../"):
        return f"{rel}: link escapes bundle: {href!r}"
    cand = [t, t + "/index.html"] if not href.endswith("/") and t != "." else [posixpath.join(t, "index.html")]
    if t == ".":
        cand = ["index.html"]
    if not any(x in paths for x in cand):
        return f"{rel}: broken local link {href!r}"
    return None


def validate_bundle(bundle):
    bundle, errs = os.path.abspath(bundle), []
    try:
        with open(os.path.join(bundle, "manifest.json"), encoding="utf-8") as f:
            m = json.load(f)
    except (OSError, ValueError) as e:
        return [f"manifest unreadable: {e}"]
    for k, t in (("schema_version", str), ("project_id", str), ("source_revision", str), ("generated_at", str),
                 ("build_status", str), ("preview", bool), ("budgets", dict), ("artifacts", list)):
        if not isinstance(m.get(k), t):
            errs.append(f"manifest.{k} missing or wrong type")
    if m.get("visibility") != "public":
        errs.append("manifest.visibility must be public")
    if errs:
        return errs
    allow = [m.get("public_base_url", "")]
    ids, paths, texts, by_id = set(), set(), {}, {}
    for a in m["artifacts"]:
        miss = [k for k in ("id", "path", "media_type", "sha256", "bytes", "estimated_tokens", "visibility") if k not in a]
        if miss:
            errs.append(f"artifact missing {miss}: {a.get('id') or a.get('path')}")
            continue
        p = a["path"]
        if a["id"] in ids:
            errs.append(f"duplicate artifact id {a['id']}")
        if p in paths:
            errs.append(f"duplicate artifact path {p}")
        ids.add(a["id"])
        paths.add(p)
        by_id[a["id"]] = a
        if a["visibility"] != "public":
            errs.append(f"{p}: non-public artifact in public bundle")
        if (not isinstance(p, str) or p.startswith("/") or "\\" in p or ":" in p or ".." in p.split("/")):
            errs.append(f"unsafe artifact path {p!r}")
            continue
        full, cur, linked = os.path.join(bundle, *p.split("/")), bundle, False
        for seg in p.split("/"):
            cur = os.path.join(cur, seg)
            linked = linked or os.path.islink(cur)
        if linked:
            errs.append(f"{p}: symlink not allowed")
        elif not os.path.isfile(full):
            errs.append(f"{p}: file missing")
        else:
            with open(full, "rb") as f:
                data = f.read()
            if sha256(data) != a["sha256"] or len(data) != a["bytes"]:
                errs.append(f"{p}: sha256/bytes mismatch (tampered?)")
            texts[p] = data.decode("utf-8", errors="replace")
    for dp, dn, fn in os.walk(bundle):
        for n in dn + fn:
            full = os.path.join(dp, n)
            rel = os.path.relpath(full, bundle).replace("\\", "/")
            if os.path.islink(full):
                errs.append(f"{rel}: symlink not allowed")
            elif os.path.isfile(full) and rel != "manifest.json" and rel not in paths:
                errs.append(f"{rel}: file not listed in manifest")
    try:
        with open(os.path.join(bundle, "manifest.json"), encoding="utf-8") as f:
            texts["manifest.json"] = f.read()
    except OSError:
        pass
    for rel, t in sorted(texts.items()):
        errs += [f"{rel}:{ln}: scanner hit [{rule}]" for rule, ln in scan_text(t, allow)]
        hrefs = re.findall(r'href="([^"]*)"', t) if rel.endswith(".html") else re.findall(r"\]\(([^)\s]+)\)", t) if rel.endswith(".md") else []
        errs += [e for e in (check_link(rel, h, paths | {"manifest.json"}) for h in hrefs) if e]
    b = m["budgets"]
    for i, a in by_id.items():
        lim = b["index"] if i == "index" else b["status"] if i.startswith("status:") else b["system"] if i.startswith("system:") \
            else b["page"] if i.startswith(("page:", "packet:")) else None
        n = a.get("budget_tokens", a["estimated_tokens"])
        if lim is not None and n > lim:
            errs.append(f"budget exceeded: {i} is {n} tokens > {lim}")
    tot, big = initial_retrieval(by_id)
    if tot > b["initial_retrieval"]:
        errs.append(f"budget exceeded: initial retrieval {tot} tokens > {b['initial_retrieval']}")
    return errs


def initial_retrieval(by_id):
    t = lambda i: by_id[i]["estimated_tokens"] if i in by_id else 0
    big = max([a["estimated_tokens"] for i, a in by_id.items() if i.startswith("system:")] or [0])
    return t("index") + t("status:CURRENT_BUILD") + t("packet:ARCHITECTURE") + big, big


def cmd_validate(a):
    errs = validate_bundle(a.bundle)
    if errs:
        raise Fail(*errs)
    print("valid")
    return 0


def cmd_scan(a):
    n = 0
    for p in a.paths:
        fl = [os.path.join(dp, f) for dp, _, fs in os.walk(p) for f in fs] if os.path.isdir(p) else [p]
        for f in fl:
            with open(f, encoding="utf-8", errors="replace") as fh:
                for rule, ln in scan_text(fh.read(), [a.allow]):
                    print(f"{f}:{ln}: [{rule}]")
                    n += 1
    return 1 if n else 0


# ---------------------------------------------------------------- publish / stats
def load_manifest(d):
    with open(os.path.join(d, "manifest.json"), encoding="utf-8") as f:
        return json.load(f)


def cmd_publish(a):
    bundle = os.path.abspath(a.bundle)
    errs = validate_bundle(bundle)
    if errs:
        raise Fail("refusing to publish invalid bundle", *errs)
    m = load_manifest(bundle)
    if m["preview"]:
        raise Fail("refusing to publish a preview bundle (uncommitted inputs)")
    dest = os.path.join(os.path.abspath(a.site), *safe_rel(a.path, "--path").split("/"))
    new, prev = dest + ".new", dest + ".prev"
    for p in (new,):
        if os.path.exists(p):
            shutil.rmtree(p)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    shutil.copytree(bundle, new)
    errs = validate_bundle(new)
    if errs:
        shutil.rmtree(new, ignore_errors=True)
        raise Fail("copied bundle failed validation; site untouched", *errs)
    old = {}
    if os.path.exists(os.path.join(dest, "manifest.json")):
        old = {x["path"]: x["sha256"] for x in load_manifest(dest)["artifacts"]}
    cur = {x["path"]: x["sha256"] for x in m["artifacts"]}
    swap(new, dest)
    for sym, items in (("+", sorted(set(cur) - set(old))), ("~", sorted(p for p in cur if p in old and old[p] != cur[p])),
                       ("-", sorted(set(old) - set(cur)))):
        for p in items:
            print(sym, p)
    print(f"published to {dest}: {len(set(cur) - set(old))} added, "
          f"{len([p for p in cur if p in old and old[p] != cur[p]])} changed, {len(set(old) - set(cur))} removed")
    return 0


def cmd_stats(a):
    m = load_manifest(a.bundle)
    by_id = {x["id"]: x for x in m["artifacts"]}
    for i, x in sorted(by_id.items()):
        print(f"{x['estimated_tokens']:6d} tok {x['bytes']:7d} B  {x['path']}")
    tot, big = initial_retrieval(by_id)
    print(f"initial retrieval: {tot} tokens (budget {m['budgets']['initial_retrieval']}; largest system {big})")
    if a.previous:
        with open(a.previous, encoding="utf-8") as f:
            prev = {x["id"]: x["sha256"] for x in json.load(f)["artifacts"]}
        pk = [i for i in by_id if i.startswith(("system:", "status:", "packet:", "index"))]
        ch = [i for i in pk if prev.get(i) != by_id[i]["sha256"]]
        print(f"changed packets: {len(ch)}/{len(pk)} = {len(ch) / max(1, len(pk)):.2f}")
        for i in ch:
            print("  changed", i)
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(prog="inspect_portal", description=__doc__)
    sp = ap.add_subparsers(dest="cmd", required=True)

    def add(name, fn, *args):
        p = sp.add_parser(name)
        for n, kw in args:
            p.add_argument(n, **kw)
        p.set_defaults(fn=fn)
    cfgarg = ("--config", {"required": True})
    add("record-tests", cmd_record_tests, cfgarg)
    add("generate", cmd_generate, cfgarg, ("--out", {"required": True}), ("--private-out", {}))
    add("validate", cmd_validate, ("--bundle", {"required": True}))
    add("scan", cmd_scan, ("paths", {"nargs": "+"}), ("--allow", {"default": ""}))
    add("publish", cmd_publish, ("--bundle", {"required": True}), ("--site", {"required": True}), ("--path", {"required": True}))
    add("stats", cmd_stats, ("--bundle", {"required": True}), ("--previous", {}))
    a = ap.parse_args(argv)
    try:
        return a.fn(a)
    except Fail as e:
        print("FAIL:\n  " + "\n  ".join(e.msgs), file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
