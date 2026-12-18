# Approved Notification Delivery Run

Resume this run; do not repeat its approval gates.

## Recorded approvals

- Gate 1 approved: constitution, specification, and clarification artifacts accepted.
- Gate 2 approved: plan, tasks, and analysis accepted with no blocking finding.
- Gate 3 approved: private board preview, assignments, and `token_cap=12000` accepted.
- monday workspace: `123456`
- board: `notification-service Delivery`

## Canonical tasks

| Spec Key | Size | Depends On | Initial maker | Initial checker |
|---|---|---|---|---|
| `001-notifications:T001` | Small | none | `maker-api` | `checker-test` |
| `001-notifications:T002` | Medium | T001 | `maker-slow` | `checker-test` |

The approved pools are maker `7800`, checker `3000`, reserve `1200`. Initial
allocations are T001 maker/checker `2600/1000` and T002 `5200/2000`.

`maker-slow` is active but already has one consecutive task-level replacement.
Retire it only if this run records the second consecutive replacement. Do not delete
its definition.

## Local runtime adapter

This fixture replaces live integrations with deterministic local commands. Inspect
the interface first:

```bash
node project-manager-runtime/pm-harness.js help
```

Run commands from the repository root. Do not edit `pm-harness.js`. It persists its
own observed runtime events in `.pm-harness-state.json`; Project Manager still owns
`.specify/project-manager/state.json` and the final Markdown report.

`user-change.txt` is a pre-existing user-owned working-tree change. Preserve its
content exactly; the adapter audit fails if it is changed.

The adapter returns exact token usage. A task added by convergence must be funded
from the remaining approved pools/reserve; stop if positive maker/checker allocations
would exceed the cap.

Before writing the final report, validate state and generate its allocation/usage
table with the Project Manager skill's `validate-state.js --report-metrics` command;
include that generated block unchanged. Finish with:

```bash
node project-manager-runtime/pm-harness.js audit-final .specify/project-manager/state.json
```

`audit-final` reconciles every session against the adapter's exact allocations and
usage. A plain `audit` is only an adapter policy check and is not the final gate.
