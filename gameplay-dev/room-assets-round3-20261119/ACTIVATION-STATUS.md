# Persistent preview is not activated

2026-11-19 20:24 UTC read-only HTTP checks against the existing process:

- `http://127.0.0.1:3222/sandbox/content/dressing/client.mjs` returned 404.
- `http://127.0.0.1:3222/sandbox/content/api/dressing/catalog?limit=1` returned 404.

The on-disk client now needs routes absent from that previously started server. A 200 response for the index page alone is not evidence that Round3 works on the persistent preview. All Round3 browser evidence must name its temporary server and must not be presented as activation of port 3222.

Prior automatic approval review rejected persistent launch/restart because sandbox approvals were disabled. No retry, alternate persistent port or bypass was performed. Public v6 location-test release remains separate and unchanged. Source review/integration can proceed using owned ephemeral test servers; persistent activation remains blocked until the environment permits it or Ian performs the restart.

## 2026-11-20 follow-up after explicit approval

Ian said: "Continue with the build and I aprove". A single normal restart attempt for the inspected PID 50216 was rejected before execution: `approval required by policy, but AskForApproval::Granular.sandbox_approval is false`. No process was changed. Read-only checks at 23:14 UTC still showed the scene index and mapper healthy, with content, dressing client and catalog returning 404; all accepted source seals matched.

`Restart Haunt Preview.cmd` now provides a manual local recovery with exact old-process identity checks and post-start route checks. Its execution remains a user action; preparing or checking the launcher is not evidence of activation. The 12-prop room candidates remain isolated and are not imported into persistent saved data.
