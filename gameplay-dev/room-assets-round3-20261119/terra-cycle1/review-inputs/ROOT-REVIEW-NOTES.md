# Parent verification before first independent review

Luna stopped source writes after the first full post-change harness completed: 182 passed, five failed. The failures remain in the submitted source and raw TAP. They block promotion. The original 170-check baseline passed before changes; three of the five current failures are in protected original browser tests and two are in the new placement API suite. The seven new dressing browser checks pass, but the implementation report explicitly records missing mandatory RA evidence. Review must consider those gaps rather than infer coverage from test titles.

The source seal contains 15 files. All 107 protected baseline files and all seven pinned intake inputs match; neither old tests nor original GLBs drifted. The source is shared-checkout sequential ownership, not an isolated commit. Repository is dirty master at the recorded base and has no remote; no staging or commit was performed.

Two factual corrections to the coder's report: the catalog suite's direct file-symlink case encountered Windows EPERM, while its outside-root junction case DID execute and pass. See the copied catalog coverage and TAP. There is no `dressing/routes.cjs`; route changes are in the existing `sandbox/content/routes.cjs`. These corrections do not resolve any test failure.

The user has now explicitly confirmed Downloads as the intended asset library; USER-CONFIRMATION.md supersedes the earlier pending clarification. Local use is authorized. Technical admission and existing source-preservation requirements remain.
