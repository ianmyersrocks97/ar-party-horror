# Haunt development checks

Current source update (2026-11-21): the content lab has six objective finales, sixteen item types (43 instances per room), and twenty-seven Tier 1 professions. The full-roster pass imports both uploaded source documents, including all 300 profession tiers, and connects supported healing, protection, damage, income, inventory, and ability rules to the current finales. The roster browser distinguishes playable definitions from rules awaiting implementation, missing rules, and dropped items. Existing 30-marker saves are fully validated before thirteen defaults are appended in memory; no save is overwritten by reading it. See `gameplay-dev/full-roster-20261121/RESULT.json` for executed verification and `integration-decisions.json` for source conflicts and draft interaction rules. Other classes and higher tiers still need implementation; most E/COM/S items need their detailed source rules. The checker validates the current manifest, preserved prior source archives and pinned inputs. The persistent preview restart remains a separate manual action; this source is not a public APK release.

This setup helper is additive. It does not change game runtime files or manage persistent services.

Double-click **Check Haunt Setup.cmd** for bounded diagnostics, or run:

```powershell
node tools/haunt-dev.cjs doctor
node tools/haunt-dev.cjs doctor --json
node tools/haunt-dev.cjs smoke
```

`doctor` checks the workspace, disk, Node dependencies, the current source/protected/input seals and the prior terra-cycle3 archive, and bounded loopback reads for scene port 3222 and mapper port 61469. A 200 response from `/` alone does not identify the accepted source. It never stops or restarts a process.

`smoke` starts the scene server only on an ephemeral loopback port, uses an owned temporary data directory, checks essential routes, saves and reloads an edited layout, rejects a stale save, closes the server, and removes that directory. It has a 30 second hard limit, including shutdown. It does not access the persistent preview or saved rooms.

The helper's own failure-path checks are runnable with `node --test tools/haunt-dev.test.cjs`. They cover trickling responses, oversized bodies, disconnected/refused connections, and missing CLI arguments.

When copied to another directory, pass the repository explicitly:

```powershell
node tools/haunt-dev.cjs doctor --root D:\AR-Party-Horror
```

The default root is the parent of the helper's `tools` directory.

Installed in `D:\AR-Party-Horror` on 2026-11-20 after disk space became available. The Windows launcher resolves the repository from its own location, independently of the working directory. Automatic approval previously rejected persistent activation because sandbox approvals are disabled; these tools do not restart that service.

## Full regression with a deadline

```powershell
node tools/haunt-regression.cjs
```

Runs the existing engine (52), scene (14), sandbox (21), and content checks sequentially; the current content count is pinned in `gameplay-dev/full-roster-20261121/source-manifest.json`. It streams each suite's raw output to a unique `gameplay-dev/overseer-20261120/regression-*` directory and reports elapsed time, time since output, and the latest log line every 20 seconds. The complete run has a 30-minute hard deadline. Timeout or Ctrl+C stops only the runner's own process tree; partial logs remain available.

It checks the accepted source hashes before and after testing. Existing screenshots and JSON evidence are backed up, fresh captures are retained with this run, and original bytes are restored on normal completion or handled cancellation. A machine shutdown can interrupt restoration; the `prior-evidence` backup remains available in that case. The runner creates no persistent server. Its deadline behavior is tested with `node --test tools/haunt-regression.test.cjs`.

## Rehearse the two planned rooms

```powershell
node tools/haunt-room-plan.cjs
node --test tools/haunt-room-plan.test.cjs
node --test tools/haunt-room-plan.browser.test.cjs
```

The numeric rehearsal saves Ash Hall and Ritual Reversal into a new, separate candidate directory under `gameplay-dev/overseer-20261120/room-plan/runs`. Each room keeps its original eight props and adds four from the approved plan. It revalidates the current geometry rules, verifies all 14 selected model files, and proves save/reload, independent room storage, and rejection of stale or invalid saves. Existing saved rooms are never imported over.

The browser rehearsal uses temporary room data and a temporary server. It checks actual model rendering and measured bounds at desktop and 390px emulation, saves through the Author controls, verifies old/fresh run revisions, and restarts its own temporary server to verify persistence. Run it after the full regression finishes so GPU/browser jobs do not overlap. Neither check qualifies physical phone alignment or publishes assets.

The persistent preview is `http://127.0.0.1:3222/sandbox/content/`; the mapper is `http://127.0.0.1:61469/map`. A stale preview can serve `/` while returning 404 for content.

Ian explicitly approved the restart on 2026-11-20. The normal tool attempt was still rejected before execution because sandbox approvals are disabled. The persistent preview remains stale. No alternate persistent port was launched.

For a manual local recovery, double-click **Restart Haunt Preview.cmd**. It checks the source seals, recognizes only the exact old process inspected on 2026-11-20 (PID, start time, executable and command line), starts the current scene hidden, records logs, and checks the content routes. It refuses a changed listener. It does not import candidate rooms or touch the mapper. The agent has not executed this restart path; its read-only preflight can be checked with:

```powershell
powershell.exe -NoProfile -File tools/restart-haunt-preview.ps1 -CheckOnly
```

If the old service has already been stopped, the existing direct launch command is `node gameplay-dev/minotaur-scene/server.cjs` from this repository. Re-run the setup checker afterward; all required content routes must respond before calling it activated.

## Stall and task handoff notes

For delegated work, bind each child to the actual repository (`D:/AR-Party-Horror`) and verify cwd, Git root, branch and HEAD before accepting results. Give bounded child deadlines of 30 minutes. If a child stalls, do not keep prompting through a stuck tool queue; use completion notifications, then cancel only the exact owned task before replacing it. This helper does not implement task monitoring or recurring schedules.

## Engineering inspection portal (standing requirement)

HAUNT publishes a versioned, machine-readable inspection interface at https://mominc.online/haunt/ (`llms.txt`, `manifest.json`, `ai/INDEX.md`). It is generated from `inspection.config.json` and `docs/inspection/` by `tools/inspection/inspect_portal.py`; see `tools/inspection/README.md`. Generated output goes to `build/` (ignored) and is never hand-edited.

Definition of done for any runtime change handed off on this branch:

1. Update the affected `docs/inspection/` packet (status, known issues, next work item, system packet) and commit it with the change.
2. `python tools/inspection/inspect_portal.py record-tests --config inspection.config.json` (or record why it was not run), commit `ops/inspection/evidence/tests.json`.
3. `generate` then `validate`; publish to the site repo only from a committed, non-preview bundle.
4. The handoff links the portal, names the commit, the evidence and the remaining work. If any step fails, record the failure instead of skipping it.

Documentation-only changes need not rerun tests; the portal labels older results `stale` with their real revision and date. Public docs never carry source paths, local paths, LAN addresses, credentials or plot spoilers; source pointers live only in `docs/inspection/private/`.
