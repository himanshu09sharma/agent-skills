# Execution Quality Contract

Read this after Gate 2 and before creating the Gate 3 delivery preview. Apply it to
every initial attempt, repair, replacement, checker run, and convergence task.

## Lifecycle ownership

Project Manager is the only lifecycle writer. Makers and checkers must not edit:

- Any canonical `tasks.md` completion marker
- `.specify/project-manager/state.json`
- monday task status, assignment, budget, attempts, result, or evidence fields

Keep a task `Ready` until its packet validates. Move `Making -> Checking` only after
a conforming maker `COMPLETE`. Move `Checking -> Done` only after a conforming
checker `PASS` and candidate-state validation. A worker verdict never performs the
transition itself.

## Task packet

Construct this packet from approved Spec Kit artifacts and validate it before
dispatch:

```yaml
taskId: T001
objective: One bounded outcome
acceptanceCriteria:
  - Observable criterion
allowedFiles:
  - path/or/narrow-glob
frozenInterfaces: []
requiredTests: []
validationCommands:
  - exact command
dependencies: []
hardeningItems: []
budget:
  maker: 1000
  checker: 400
validatedAt: ISO-8601 timestamp
validatedBy: project-manager
```

`acceptanceCriteria`, `allowedFiles`, and `validationCommands` must be non-empty.
Every listed path and command must be relevant to this one task. An empty
`frozenInterfaces`, `requiredTests`, `dependencies`, or `hardeningItems` array is
valid when the canonical artifacts justify it. Do not dispatch combined tasks that
need multiple independent capability profiles; return them to planning for a split.

## Worker return contract

Require every maker and checker to return all fields:

```text
TASK: <Spec Key>
SESSION: <runtime session ID>
ROLE: maker | checker
PROFILE: <focused profile>
RESULT: COMPLETE | PASS | FAIL | BLOCKED | BUDGET_AT_RISK
MODEL: <runtime-reported model or unknown>
EFFORT: <runtime-reported effort or unknown>
CHANGED: <paths or none>
CHECKS: <commands and observed outcomes>
EVIDENCE: <criterion-to-evidence mapping>
USAGE: <exact observable tokens or unknown>
TURNS: <observable turns or unknown>
LIMITATIONS: <none or explicit list>
```

For a maker, `COMPLETE` requires changed paths within `allowedFiles`, observed check
results, and evidence for every acceptance criterion. For a checker, `PASS` requires
the original packet, current artifact/diff, commands and outcomes, and criterion-level
evidence. Checkers remain non-mutating. Reject a bare verdict.

When live exact usage reaches 75% before the worker has a terminal result, it must
stop and return `BUDGET_AT_RISK` with partial evidence. Some runtimes expose exact
usage only with the terminal return. In that case, preserve the returned integer
even when it is at or above 75%, accept the terminal result if it otherwise conforms
and remains within budget, and do not continue that session. Crossing the alert
threshold never turns an exact measurement into `unknown`. Use `unknown` only when
the runtime did not expose an exact value.

## State schema version 2

Each task records:

- `lifecycleOwner: "project-manager"`
- `packet`: the validated packet, or `null` before it is prepared
- `sessions`: ordered maker/checker attempts with the full worker return data
- `incidents`: safety, lifecycle, scope, or evidence violations
- `checkerEvidence`: evidence accepted by Project Manager
- Existing task identity, dependency, status, attempt, assignment, and result fields

Session records use `sessionId`, `role`, `profile`, `budget`, `observedTokens`,
`turns`, `result`, `changedFiles`, `commands`, and `evidence`. Usage is a non-negative
integer or the literal `unknown`; never store approximate strings.

Top-level `observedUsage.maker` and `observedUsage.checker` equal the sums of exact
session values. `unknownUsageMarkers` contains exactly one
`<Spec Key>:<sessionId>` entry for every session whose usage is unavailable.

For a compatible v1 state:

1. Preserve every existing and unknown field.
2. Set `schemaVersion: 2` and record `migration.fromSchemaVersion` and `migratedAt`.
3. Add empty `sessions` and `incidents`; do not invent historical sessions.
4. Copy recorded legacy evidence into `checkerEvidence`.
5. Mark an already-Done task `legacyAccepted: true` only when its existing
   `checkResult` is `PASS` and it has non-empty recorded evidence.
6. Leave unfinished packets `null`; build and validate each before its next
   transition to `Making`.

The bundled migration command prints an additive candidate to stdout and never
overwrites the source:

```text
node <project-manager-skill-root>/scripts/validate-state.js --migrate .specify/project-manager/state.json
```

Review and safely persist that candidate, then run the validator normally. Run it
again before dispatch, lifecycle synchronization, completion, convergence, and the
final report. Any validation error blocks the proposed transition.

For compatible schema-v2 state created before derived usage reconciliation existed,
the same command preserves recorded sessions and additively backfills
`observedUsage` and `unknownUsageMarkers`.
