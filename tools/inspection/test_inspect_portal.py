import contextlib, hashlib, io, json, os, shutil, subprocess, sys, tempfile, unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import inspect_portal as ip

FIXTURE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures", "minimal")


def run(*args):
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        rc = ip.main(list(args))
    return rc, out.getvalue(), err.getvalue()


def git(root, *a):
    return subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-C", root, *a],
                          capture_output=True, text=True, check=True).stdout.strip()


def tree(d):
    r = {}
    for dp, _, fs in os.walk(d):
        for f in fs:
            p = os.path.join(dp, f)
            with open(p, "rb") as fh:
                r[os.path.relpath(p, d).replace("\\", "/")] = hashlib.sha256(fh.read()).hexdigest()
    return r


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.root = os.path.join(self.tmp, "proj")
        shutil.copytree(FIXTURE, self.root)
        git(self.root, "init", "-q")
        self.commit("init")
        self.cfg = os.path.join(self.root, "inspection.config.json")

    def commit(self, msg):
        git(self.root, "add", "-A")
        git(self.root, "commit", "-q", "-m", msg)

    def gen(self, name="out", **kw):
        out = os.path.join(self.tmp, name)
        rc, so, se = run("generate", "--config", self.cfg, "--out", out, "--private-out", os.path.join(self.tmp, name + "-priv"))
        return rc, out, so + se

    def doc(self, rel):
        return os.path.join(self.root, "docs", "inspection", rel)

    def edit(self, rel, fn):
        p = self.doc(rel)
        with open(p, encoding="utf-8", newline="") as f:
            t = f.read()
        with open(p, "w", encoding="utf-8", newline="") as f:
            f.write(fn(t))

    def manifest(self, out):
        with open(os.path.join(out, "manifest.json"), encoding="utf-8") as f:
            return json.load(f)

    def evidence(self, rev, outcome="passed", dirty=False):
        p = os.path.join(self.root, "ops", "inspection", "evidence", "tests.json")
        os.makedirs(os.path.dirname(p), exist_ok=True)
        s = {"suite_id": "unit", "command": "x", "revision": rev, "tree_dirty": dirty, "started_at": "2026-01-01T00:00:00Z",
             "finished_at": "2026-01-01T00:00:01Z", "outcome": outcome,
             "counts": {"tests": 2, "pass": 2 if outcome == "passed" else 1, "fail": 0 if outcome == "passed" else 1,
                        "skipped": 0, "todo": 0, "cancelled": 0}}
        with open(p, "w", encoding="utf-8") as f:
            json.dump({"suites": [s]}, f)


class TestGenerate(Base):
    def test_fixture_generates_and_validates(self):  # P11
        rc, out, msg = self.gen()
        self.assertEqual(rc, 0, msg)
        self.assertEqual(run("validate", "--bundle", out)[0], 0)
        m = self.manifest(out)
        self.assertEqual(m["build_status"], "not_run")  # no evidence
        self.assertFalse(m["preview"])
        for f in ("index.html", "tests/index.html", "changelog/index.html", "ai/INDEX.md", "ai/systems/core.md", "llms.txt"):
            self.assertTrue(os.path.isfile(os.path.join(out, f)), f)
        blob = "".join(open(os.path.join(out, p), encoding="utf-8").read() for p in tree(out))
        for bad in ("INTERNAL-ONLY-MARKER", "src/core.py", "internals", "Source pointers"):
            self.assertNotIn(bad, blob)
        priv = open(os.path.join(self.tmp, "out-priv", "SOURCE_MANIFEST.json"), encoding="utf-8").read()
        self.assertIn("src/core.py", priv)
        self.assertIn("https://example.test/minimal/ai/INDEX.md", open(os.path.join(out, "llms.txt")).read())

    def test_secret_fails_and_keeps_old_bundle(self):  # P04
        rc, out, _ = self.gen()
        before = tree(out)
        self.edit("systems/core.md", lambda t: t + "\nkey " + "AKIA" + "ABCDEFGHIJKLMNOP\n")
        self.commit("leak")
        rc, _, msg = self.gen()
        self.assertEqual(rc, 1)
        self.assertIn("aws-key", msg)
        self.assertNotIn("ABCDEFGHIJKLMNOP", msg)
        self.assertEqual(tree(out), before)

    def test_missing_or_unknown_visibility_fails(self):
        self.edit("systems/extra.md", lambda t: t.replace("visibility: public\n", ""))
        self.assertEqual(self.gen()[0], 1)
        self.edit("systems/extra.md", lambda t: t.replace("title: Extra", "visibility: secret\ntitle: Extra"))
        rc, _, msg = self.gen()
        self.assertEqual(rc, 1)
        self.assertIn("visibility", msg)

    def test_public_doc_with_source_pointers_fails(self):
        self.edit("systems/extra.md", lambda t: t + "\n## Source pointers\n\n- `a.py`\n")
        self.assertEqual(self.gen()[0], 1)

    def test_paths_outside_docs_root_fail(self):
        for doc in ("../outside.md", "/abs.md"):
            with open(self.cfg, encoding="utf-8") as f:
                c = json.load(f)
            c["packets"][0]["doc"] = doc
            with open(self.cfg, "w", encoding="utf-8") as f:
                json.dump(c, f)
            rc, _, msg = self.gen()
            self.assertEqual(rc, 1)
            self.assertIn("unsafe path", msg)

    def test_test_status(self):  # P03
        head = git(self.root, "rev-parse", "HEAD")
        self.evidence(head, "failed")
        rc, out, _ = self.gen()
        self.assertEqual(self.manifest(out)["build_status"], "failed")
        tr = json.load(open(os.path.join(out, "ai", "TEST_RESULTS.json")))
        self.assertEqual(tr["suites"][0]["status"], "failed")
        self.evidence("0" * 40, "passed")
        rc, out, _ = self.gen()
        m = self.manifest(out)
        self.assertEqual(m["build_status"], "stale")
        page = open(os.path.join(out, "tests", "index.html"), encoding="utf-8").read()
        self.assertIn("inherited", page)
        self.assertNotIn("Build status: <strong>passed", page)
        self.evidence(head, "passed", dirty=True)
        rc, out, _ = self.gen()
        self.assertEqual(self.manifest(out)["build_status"], "passed")
        self.assertIn("uncommitted tree", open(os.path.join(out, "tests", "index.html"), encoding="utf-8").read())

    def test_inherit_only_across_docs_and_evidence(self):  # P02/P03
        tested = git(self.root, "rev-parse", "HEAD").strip()
        self.evidence(tested, "passed")
        self.edit("status.md", lambda t: t + "\nDoc-only change.\n")
        self.commit("evidence + docs")
        _, out, _ = self.gen()
        self.assertEqual(self.manifest(out)["build_status"], "passed")
        self.assertIn("docs/evidence only", open(os.path.join(out, "tests", "index.html"), encoding="utf-8").read())
        with open(os.path.join(self.root, "src", "core.py"), "a", encoding="utf-8") as f:
            f.write("# code change\n")
        self.commit("code")
        _, out, _ = self.gen("out2")
        self.assertEqual(self.manifest(out)["build_status"], "stale")

    def test_deterministic_and_tamper(self):  # P06
        _, a, _ = self.gen("a")
        _, b, _ = self.gen("b")
        self.assertEqual(tree(a), tree(b))
        p = os.path.join(a, "ai", "systems", "core.md")
        with open(p, "rb") as f:
            data = bytearray(f.read())
        data[-3] ^= 1
        with open(p, "wb") as f:
            f.write(data)
        rc, _, msg = run("validate", "--bundle", a)
        self.assertEqual(rc, 1)
        self.assertIn("mismatch", msg)

    def test_budget_oversize(self):  # P08
        self.edit("systems/extra.md", lambda t: t + "\n" + "word " * 3000)
        rc, _, msg = self.gen()
        self.assertEqual(rc, 1)
        self.assertIn("budget exceeded", msg)

    def test_unchanged_packets_keep_sha(self):  # P09
        _, a, _ = self.gen("a")
        self.edit("systems/core.md", lambda t: t + "\nMore core text.\n")
        self.commit("core only")
        _, b, _ = self.gen("b")
        ta, tb = tree(a), tree(b)
        for same in ("ai/systems/extra.md", "ai/ARCHITECTURE.md", "ai/KNOWN_ISSUES.md"):
            self.assertEqual(ta[same], tb[same], same)
        self.assertNotEqual(ta["ai/systems/core.md"], tb["ai/systems/core.md"])
        rc, so, _ = run("stats", "--bundle", b, "--previous", os.path.join(a, "manifest.json"))
        self.assertEqual(rc, 0)
        self.assertIn("changed packets:", so)

    def test_broken_link_fails(self):
        self.edit("systems/extra.md", lambda t: t + "\n[x](nope.md)\n")
        rc, _, msg = self.gen()
        self.assertEqual(rc, 1)
        self.assertIn("broken local link", msg)


class TestPreviewPublish(Base):
    def test_preview_flag_and_publish_refused(self):
        self.edit("systems/extra.md", lambda t: t + "\nUncommitted.\n")
        rc, out, msg = self.gen()
        self.assertEqual(rc, 0, msg)
        self.assertTrue(self.manifest(out)["preview"])
        self.assertIn("LOCAL PREVIEW", open(os.path.join(out, "index.html"), encoding="utf-8").read())
        rc, _, msg = run("publish", "--bundle", out, "--site", os.path.join(self.tmp, "site"), "--path", "mini")
        self.assertEqual(rc, 1)
        self.assertIn("preview", msg)

    def test_publish_and_invalid_keeps_old(self):  # P07
        site = os.path.join(self.tmp, "site")
        _, a, _ = self.gen("a")
        rc, so, se = run("publish", "--bundle", a, "--site", site, "--path", "mini")
        self.assertEqual(rc, 0, se)
        dest = os.path.join(site, "mini")
        good = tree(dest)
        self.assertEqual(good, {**tree(a)})
        self.edit("systems/extra.md", lambda t: t + "\nv2\n")
        self.commit("v2")
        _, b, _ = self.gen("b")
        with open(os.path.join(b, "llms.txt"), "ab") as f:
            f.write(b"tamper")
        rc, _, msg = run("publish", "--bundle", b, "--site", site, "--path", "mini")
        self.assertEqual(rc, 1)
        self.assertEqual(tree(dest), good)
        self.assertFalse(os.path.exists(dest + ".new"))

    def test_publish_reports_changes(self):
        site = os.path.join(self.tmp, "site")
        _, a, _ = self.gen("a")
        run("publish", "--bundle", a, "--site", site, "--path", "mini")
        self.edit("systems/extra.md", lambda t: t + "\nv2\n")
        self.commit("v2")
        _, b, _ = self.gen("b")
        rc, so, _ = run("publish", "--bundle", b, "--site", site, "--path", "mini")
        self.assertEqual(rc, 0)
        self.assertIn("~ ai/systems/extra.md", so)
        self.assertFalse(os.path.exists(os.path.join(site, "mini.prev")))


class TestRecordTests(Base):
    def test_record_tests_and_git_files(self):
        with open(self.cfg, encoding="utf-8") as f:
            c = json.load(f)
        code = "print('# tests 3\\n# pass 3\\n# fail 0')"
        c["test_suites"] = [
            {"id": "unit", "cmd": [sys.executable, "-c", code]},
            {"id": "files", "cmd": [sys.executable, "-c", code],
             "git_files": ["src/*.py", "docs/*.md"], "exclude_regex": "docs"},
            {"id": "broken", "cmd": [sys.executable, "-c", "print('no counts')"]},
        ]
        with open(self.cfg, "w", encoding="utf-8") as f:
            json.dump(c, f)
        self.commit("cfg")
        rc, _, _ = run("record-tests", "--config", self.cfg)
        self.assertEqual(rc, 1)  # broken suite is unavailable
        ev = json.load(open(os.path.join(self.root, "ops", "inspection", "evidence", "tests.json")))
        by = {s["suite_id"]: s for s in ev["suites"]}
        self.assertEqual(by["unit"]["outcome"], "passed")
        self.assertEqual(by["unit"]["counts"]["tests"], 3)
        self.assertEqual(by["files"]["files_resolved"], 1)
        self.assertEqual(by["broken"]["outcome"], "unavailable")
        self.assertNotIn(os.path.dirname(sys.executable), by["unit"]["command"])
        self.assertEqual(ip.parse_counts("\u2139 tests 4\n\u2139 pass 3\n\u2139 fail 1\n"), {"tests": 4, "pass": 3, "fail": 1})
        rc, out, _ = self.gen()
        self.assertEqual(self.manifest(out)["build_status"], "unknown")


class TestScanner(unittest.TestCase):
    def rules(self, t):
        return {r for r, _ in ip.scan_text(t, ["https://example.test/x/"])}

    def test_hits(self):
        for t, r in [("-----BEGIN RSA", "private-key"), ("ghp_" + "a" * 24, "github-token"), ("sk-" + "a" * 24, "sk-key"),
                     ("api_key = abcdef123", "secret-assignment"), ("see D:/x/y", "windows-path"), ("C:\\Users\\a", "windows-path"),
                     ("/Users/bob/x", "unix-home-path"), ("host 192.168.1.4", "private-ip"), ("a@b.com", "email"),
                     ("load .env now", "env-file"), ("file:///x", "file-url"), ("\\\\srv\\share", "unc-path"),
                     ("a" * 40, "high-entropy")]:
            self.assertIn(r, self.rules(t), t)

    def test_clean(self):
        self.assertEqual(self.rules("See https://example.test/x/ai/ and https://a.org/home/x, rev 1.0.0"), set())
        self.assertEqual(self.rules('"source_revision": "' + "a" * 40 + '"'), set())


if __name__ == "__main__":
    unittest.main()
