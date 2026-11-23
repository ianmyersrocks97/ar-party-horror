# Inspection portal generator

Stdlib-only Python 3.11. Turns a project's Markdown docs plus git + test evidence into a static, public-safe
"engineering inspection" bundle (HTML pages, AI packets, `llms.txt`, `manifest.json`) and a separate private bundle.

```
python tools/inspection/inspect_portal.py record-tests --config inspection.config.json
python tools/inspection/inspect_portal.py generate --config inspection.config.json --out build/inspection [--private-out build/inspection-private]
python tools/inspection/inspect_portal.py validate --bundle build/inspection
python tools/inspection/inspect_portal.py scan PATH... [--allow URL]
python tools/inspection/inspect_portal.py publish --bundle build/inspection --site SITE_ROOT --path haunt
python tools/inspection/inspect_portal.py stats --bundle build/inspection [--previous old/manifest.json]
python -m unittest discover -s tools/inspection
```

Generated output is not ignored by default: add `build/` to the project `.gitignore` (private bundle defaults to `<project>/build/inspection-private`).

## Behaviour

- **Deterministic.** `generated_at` is the HEAD commit time (UTC). Same commit + same inputs = identical bytes.
  AI packets carry the last commit that touched their own doc (only `CURRENT_BUILD` tracks HEAD and test status),
  so a commit that changes one doc changes only that packet's sha.
- **Fail closed.** Every `.md` in `docs_root` needs front matter `visibility: public|internal`; missing/unknown fails.
  Only `public` docs reach the public bundle. `## Source pointers` is allowed only in `internal` docs (private bundle only);
  a public doc with one fails. `private_docs` entries must be internal.
- **Atomic.** Bundles are built in a temp dir, validated and scanned, then swapped in. A failure leaves the old bundle untouched.
- **Preview.** If the config, `docs_root` or `tools/inspection` have uncommitted changes, every page says
  `LOCAL PREVIEW — uncommitted inputs`, manifest `preview` is true, and `publish` refuses.
  `repo_dirty_paths_count` (a number, no paths) is recorded; the output dirs are excluded from it.
- **Test status per suite:** no evidence = `not_run`; evidence revision != HEAD = `stale` (shown as inherited with its
  revision/date, never "passed"); else the recorded outcome (`tested on uncommitted tree` annotated).
  Overall: `failed` > `stale` > `not_run` > `unknown` > `passed`.
- **Links.** Docs use relative links as they will resolve in the output. A page doc is rendered at `<route>index.html`; a packet doc at
  `ai/<ID>.md` (kind `system`: `ai/systems/<id>.md`). A doc used as both (architecture) must use links valid from both places.
  Directory links (`status/`) resolve to `index.html`. Root-absolute links (`/x`) fail validation.
- **Scanner** (fail closed, never prints matched values): private keys, AWS `AKIA...`, GitHub `ghp_`/`github_pat_`, `sk-...`, Slack `xox`,
  JWTs, `api_key|secret|token|password` followed by `=`/`:` and a value (6+ chars), Windows/`/Users/`/`/home/`/UNC paths, private IPs, emails,
  `.env`, `file://`, hex strings 32+ chars and mixed-case high-entropy strings 32+ chars.
  Allowlist (only): the `public_base_url` text, and 40-64 char hex after a key containing `revision`, `sha256` or `commit`.
- **Budgets** (tokens = ceil(chars/4)): `INDEX` <= `index`; status packets <= `status`; systems <= `system`; pages (their Markdown source)
  and other packets <= `page`; INDEX + CURRENT_BUILD + ARCHITECTURE + largest system <= `initial_retrieval`. `task_retrieval` is informational.
- **Publish** copies to `SITE/<path>.new`, validates there, swaps (`old -> .prev`, `new -> path`, delete `.prev` on success), and prints
  `+`/`~`/`-` per file. It never runs git in the site repo.

## Config (reference: `fixtures/minimal/inspection.config.json`)

All paths are relative to the config file's directory and may not contain `..`.

| Key | Meaning |
|---|---|
| `project_id`, `display_name`, `schema_version` | identity |
| `public_base_url` | absolute URL prefix used in `llms.txt` (allowlisted in the scanner) |
| `public_base_path`, `approval_owner` | informational |
| `docs_root` | directory of Markdown docs |
| `pages[]` | `{id, route, doc}`; route `""` = home, otherwise ends with `/`; `tests/`, `changelog/`, `ai/` are generated and reserved |
| `packets[]` | `{id, doc, kind}`; kind `system` -> `ai/systems/<id>.md`, `status` or other -> `ai/<id>.md` (`CURRENT_BUILD` should be kind `status`) |
| `private_docs[]` | extra internal docs (e.g. source pointers), copied to the private bundle |
| `evidence.tests` | path of the evidence JSON written by `record-tests` |
| `changelog` | `{max_entries, paths[]}`; `git log` of those paths; subjects failing the scanner are dropped |
| `private` | `{source_access, note}` echoed in the public `SOURCE_MANIFEST.json` (no paths) |
| `budgets` | token budgets (see above; defaults 800/1200/2000/2500/6000/12000) |
| `test_suites[]` | `{id, cwd, cmd[]}`; optional `git_files[]` (patterns for `git ls-files`) and `exclude_regex`: matching files are appended to `cmd` at run time, only the count (`files_resolved`) is recorded |

`record-tests` runs each suite (15 min timeout), parses `# tests|pass|fail|skipped|todo|cancelled N` (TAP) or the same with the
node spec prefix `ℹ`, and stores `{suite_id, command (no absolute paths), revision, tree_dirty, started_at, finished_at, counts, outcome}`.
Outcome is `unavailable` (never pass) if counts are missing, zero tests ran, no files resolved, or the process errored. No raw logs are stored.

## Adoption checklist for a new project

1. Copy `fixtures/minimal/inspection.config.json` to the project root and edit ids, URLs, pages, packets, suites.
2. Write docs under `docs_root` with `visibility`/`title` front matter (and optional `system_id`). Keep source paths in internal docs only.
3. Add `build/` (and the evidence path if you do not want it tracked) to `.gitignore`.
4. `record-tests`, commit docs + config + evidence-producing changes, then `generate`; fix scanner/budget/link failures.
5. `validate`, check `stats`, confirm `preview` is false (everything committed), then `publish` to the site root.
6. Run `python -m unittest discover -s tools/inspection` after changing the tool.
