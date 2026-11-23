---
visibility: public
title: Build operations
system_id: build-ops
---
# Build operations

**Purpose:** the tooling that runs the build: work queue and campaign status, dev doctor and smoke checks, the regression runner with a hard deadline, and this inspection generator.

**Interfaces**
- Campaign status command for the work queue.
- Dev doctor (diagnostics) and smoke (ephemeral server) checks.
- Regression runner: sequential suites, 30-minute deadline, evidence backup and restore.
- Inspection generator: record tests, generate, validate, scan, publish.

**Dependencies:** Python, Node.

**Evidence:** the generator has its own unit tests (secret fail-closed, staleness, repeatable output, safe publish, budgets).

**Limitations:** browser test runs overwrite historical evidence unless backed up first. Inspection regeneration is a manual command today.

**Next:** run the generator on every integration commit.
