# Grok stall investigation — 2026-11-19

Confirmed launcher defect: both Grok diagnosis tasks inherited parent project3b11b8d1-435f-4a96-a791-355c84f0a75c, workspaceRoot D:/, despite prompts naming D:/AR-Party-Horror. Grok unified log session-created entry for PID42352 confirms cwd D:/. Correct existing project is mcp:a3966f1a-6df5-41ac-86d6-d5d0eebc2071, workspaceRoot D:/AR-Party-Horror, verified through t3_project_read.

Retry inference started03:27:43.625Z and completed03:27:49.526Z. Read tool remained pending from03:27:59.602Z until cancellation04:26:45Z. Same run trace4c37f726a495c3e0ebe2efc5774c3c6d includes checkpoint capture timeout after30000ms in D:/ and root-index-locked errors. D:/.git/index.lock was observed, dated2026-10-05; no lock was deleted or unrelated process killed.

Cancellation requested through task_cancel. T3 logged AcpProcessExitedError code1 and ProviderAdapterProtocolError: ACP runtime process-group teardown failed; the session is poisoned. Later task_cancel returned interrupted; Grok PID42352 no longer present. These show an execution/control-path failure; logs do not prove the exact internal deadlock or that correcting cwd alone fixes everything.

Grok1.0.62 imports Orca pre-tool hooks from Claude settings with10second timeout. Same configured hook tested in an owned hidden subprocess with closed JSON stdin: completed401ms, exit0, output{}. Therefore hook is a hypothesis, not a confirmed cause; no hook/security configuration was disabled. Project inspect reports AR repository trusted. Target read succeeds through parent shell.

Read-only packaged adapter inspection shows full-access maps to agent --always-approve stdio; no missing approval flag established. REA static analysis first reported an unpacked native DLL integrity mismatch, then timed out with record-and-continue. No REA successful analysis or installed-app modification claimed. Narrow ordinary Python ASAR reads supplied only static snippets.

A bounded health-check dispatch explicitly targeting the correct existing Haunt project was REJECTED before a child started: invalid_request, A local task runs in this thread's project. Omit target.projectId, or pass target.environmentId to run it in that environment's project. Do not misrepresent it as a running test. Local thread_update cannot change workspace/branch. No new top-level thread is authorized yet. Need user authorization to start one in the existing Haunt project; do not change the shared D:/ project globally.

Evidence sources: C:/Users/ianmy/.t3/userdata/logs/server.trace.ndjson; provider/events.thread-delegated-task-command-3amcp-3ab3e4aad9-b1bb-45bc-a693-6eef624b4196-3adel-9c5ded537d18b1d6.log; C:/Users/ianmy/.grok/logs/unified.jsonl. Raw auth logs are not copied into this report.
