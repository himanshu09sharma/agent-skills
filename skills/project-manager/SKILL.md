---
name: project-manager
description: Coordinates Spec Kit delivery with gated specifications, monday.com task mirroring, and budgeted maker/checker agents. Use when a user asks for a project manager to run an approved Spec Kit project, create or synchronize a monday board, delegate implementation under a token cap, independently verify every task, or report agent efficiency.
---

# Project Manager

## Overview

Run a project's Spec Kit lifecycle from the directly invoked main session, then
coordinate one maker and one independent checker for each implementation task.
Spec Kit files remain authoritative; monday.com is an operational mirror.

This is an orchestration skill, not a persona. Queen-Agent may define or refine a
focused worker, but Project Manager alone owns approvals, dispatch, budgets, state,
and termination.

## When to Use

Use this skill when the user wants one or more of the following as a single managed
delivery run:

- A Spec Kit project carried from constitution through convergence
- A private monday.com board synchronized from canonical `tasks.md` files
- Task-scoped maker/checker delegation under one token cap
- Evidence-based worker replacement and token-efficiency reporting

Do not use it for writing only a specification, breaking down only a plan, creating
only an agent definition, or performing a routine code review. Use the corresponding
focused skill or persona instead.

## Loading Constraints

Run this skill only in the directly user-invoked main session. Do not add it to a
persona's `skills:` frontmatter and do not run it as a subagent or teammate.

The main session is the sole delegator. It may invoke Queen-Agent only to `REUSE`,
`UPDATE`, or `CREATE` one focused worker definition, then assign work to maker and
checker agents. Queen-Agent and all workers may not delegate. If the harness cannot
delegate from the main session, return the staffing plan and stop.

Read the runtime guide that applies before dispatching:

- Codex: [references/codex.md](references/codex.md)
- Claude Code: [references/claude.md](references/claude.md)
- Gemini CLI: [references/gemini.md](references/gemini.md)
- Kimi Code CLI: [references/kimi.md](references/kimi.md)

These are the supported execution runtimes. Another harness must stop after the
staffing preview unless it can satisfy the same main-session delegation, isolation,
budget, and evidence contracts.

Read [references/monday.md](references/monday.md) before any monday operation.
Read [references/execution-quality.md](references/execution-quality.md) after Gate 2
and enforce it for every preview, dispatch, transition, repair, and completion.

## Execution Invariants

- Project Manager alone may edit canonical task completion, Project Manager state,
  or monday lifecycle fields. Makers and checkers treat them as read-only.
- Keep a task `Ready` until its complete task packet is validated. Only then may
  Project Manager transition it to `Making` and dispatch its maker.
- Require the structured worker return contract. Reject a bare `COMPLETE` or `PASS`.
- When live usage reaches 75% before a terminal return, require `BUDGET_AT_RISK`
  before more work. If exact usage arrives only with a terminal return, preserve
  that exact value even when it is at or above 75%; never relabel it `unknown`.
- Use a focused profile when one fits. Maker and checker must use distinct profiles
  and fresh session identities, except that the one allowed maker repair resumes
  its original maker session.
- Only Project Manager may transition a task to `Done`, and only after an
  evidence-complete checker `PASS` and state validation.

## Required Inputs

Require all of these before starting:

1. A project brief or an existing Spec Kit feature
2. A positive integer delegated-agent `token_cap`
3. A monday workspace identifier
4. An optional board name; default to `<repository-name> Delivery`

The cap covers delegated maker, checker, repair, and replacement sessions. Project
Manager and Spec Kit planning overhead sit outside it; report that overhead only when
the runtime exposes it.

## Core Process

### 1. Preflight without mutation

Inspect before changing project or external state:

1. Resolve the repository root and preserve existing user changes.
2. Find any compatible `.specify/project-manager/state.json` and canonical Spec Kit
   artifacts. Resume observed state rather than recreating it.
3. Verify the current project exposes constitution, specify, clarify, plan, tasks,
   analyze, implement, and converge phases. Resolve their installed runtime
   names; do not assume one harness's command syntax in another.
4. Verify Queen-Agent is callable as a persona or readable at
   `agents/queen-agent.md`, and that its `REUSED | UPDATED | CREATED | DECLINED`
   contract is intact. Run the installed persona/agent validator when available;
   otherwise verify its frontmatter, single-role boundary, and output contract.
5. List the monday MCP tools and verify board, group, column, item, and update reads
   and writes are available to the supplied workspace.
6. Validate `token_cap` and confirm no other active worker can overlap a mutating
   task in this working tree.

If any required capability is absent, stop before project writes, monday writes, or
worker dispatch. Name the missing capability and give its exact setup or retry step.
Never invent a connector, credential, agent run, board, or usage value.

### 2. Establish the specification

Run or resume the installed Spec Kit phases and use their durable files for every
handoff:

1. Constitution
2. Specify
3. Clarify

Present the resulting principles, specification, open questions, and changed files.
Wait for explicit approval. This is **Gate 1**.

### 3. Produce an executable plan

Run or resume:

1. Plan
2. Tasks
3. Analyze

Resolve blocking analysis findings through the appropriate Spec Kit phase. Do not
dispatch implementation while contradictions or required decisions remain.

Present the plan, dependency-ordered tasks, analysis result, and changed files. Wait
for explicit approval. This is **Gate 2**.

### 4. Build the delivery preview

Parse every canonical task ID and dependency. For a project with multiple features,
derive the stable key:

```text
<feature-slug>:<task-id>
```

Keep the visible item title as `<task-id>: <description>`. Never use `T001` alone as
a project-wide identity.

Classify each task:

| Size | Weight | Rule |
|------|--------|------|
| Small | 1 | One file and no public interface, schema, security, or migration work |
| Medium | 2 | Two or three files, or one interface/integration boundary |
| Large | 3 | Four or more files, or security, schema, migration, or cross-system work |

Use Medium when the task lacks enough evidence for another size.

Calculate the integer pools:

```text
maker_pool   = floor(token_cap * 0.65)
checker_pool = floor(token_cap * 0.25)
reserve_pool = token_cap - maker_pool - checker_pool
```

Distribute maker and checker pools across tasks in proportion to task weights. Use
largest fractional remainder, then task ID, as the deterministic tie-breaker. The
reserve is global and funds maker repairs, replacement makers, and checker reruns.
If every initial maker and checker cannot receive a positive allocation, stop and
ask the user to raise the cap or reduce scope.

Map each task to the narrowest existing maker and checker profiles. Present:

- Board name, workspace, groups, columns, and proposed items
- Task sizes, dependencies, maker/checker assignments, and allocations
- Validated task packets, including allowed files and frozen interfaces
- Any profiles Queen-Agent must reuse, update, or create

Wait for explicit approval before creating the board, writing Project Manager state,
or dispatching workers. This is **Gate 3**. After approval, proceed within the cap
without per-task approval unless a stop condition below applies.

### 5. Create or reconcile the monday mirror

Create one private board only when no recorded or discovered project board exists.
Use one group per feature slug and a `Phase` column for phase-level views.

Create these columns:

| Column |
|--------|
| Spec Key |
| Phase |
| Status |
| Depends On |
| Maker |
| Maker Budget/Used |
| Checker |
| Checker Budget/Used |
| Check Result |
| Attempts |
| Artifact/Evidence |

Use these statuses:

```text
Planned -> Ready -> Making -> Checking -> Done
                         \-> Rework
                         \-> Blocked
Removed canonical task   -> Stale
```

Reconcile by Spec Key before creating an item. Never delete an absent canonical
task automatically; mark its mirror `Stale`. Follow the idempotency, timeout, and
outage rules in the monday reference.

### 6. Staff focused workers

Choose an existing profile by exact task capability first. Use Queen-Agent only
when no focused profile fits:

1. Give Queen-Agent the task capability, lifecycle stage, inputs, output contract,
   and required tools.
2. Accept only its declared `REUSED`, `UPDATED`, `CREATED`, or `DECLINED` decision.
3. On `DECLINED`, split a combined role into focused tasks when the canonical plan
   permits it; otherwise mark the task Blocked and request direction.
4. Never ask Queen-Agent to dispatch, schedule, budget, monitor, or fire a worker.

Do not delete a retired agent definition automatically. Record it as retired for the
current run; Queen-Agent may refine or replace it when needed.

### 7. Execute one task at a time

Select only dependency-ready tasks. Allow one mutating maker at a time in a shared
working tree.

For each task:

1. Build the task packet from canonical artifacts while the task remains `Ready`.
   Validate its required fields and a candidate state with the bundled validator.
2. After validation passes, set state/monday to `Making` and dispatch the maker.
3. Load the installed Spec Kit implement phase as policy, but do **not** invoke its
   bulk all-task workflow. Give the maker exactly one task ID.
4. Give the maker the validated packet, canonical artifact paths, relevant
   repository instructions, and its allocation. Treat lifecycle artifacts as
   read-only.
5. Require the structured return contract. On `BUDGET_AT_RISK`, stop the session
   and let Project Manager narrow the remaining scope, fund an approved continuation
   from reserve, or block the task. Do not treat it as completion.
   A terminal `COMPLETE`, `PASS`, `FAIL`, or `BLOCKED` may carry exact final usage
   above the alert threshold when the runtime reports usage only at return; record
   it exactly and do not continue that session.
6. After an evidence-complete maker `COMPLETE`, set status to `Checking`. Give a
   different checker session/profile the original
   task, acceptance criteria, current artifact or diff, and test evidence. Do not
   reduce the input to the maker's summary.
7. Require `PASS` or `FAIL` with acceptance-criteria evidence and observed command
   results. A bare verdict is invalid.
8. Validate the candidate state. Only then may Project Manager mark `tasks.md`
   complete and set state/monday to `Done`.

For a safety violation, fabricated evidence, or unauthorized destructive action,
retire the worker/profile immediately and never return the task to that session.
Pause to verify working-tree safety and evidence. If continuing remains inside the
approved scope and reserve, skip directly to the fresh-maker/fresh-checker final
cycle; otherwise mark the task `Blocked` and request direction.

For an ordinary `FAIL`, use this bounded sequence:

1. Return findings to the same maker for one repair, then rerun the checker.
2. If it fails again, use a fresh maker and a fresh checker for one final cycle.
3. If the third check fails or the reserve is exhausted, mark the task `Blocked` and
   stop dependent tasks.

Otherwise retire a reusable profile after two consecutive task-level replacements.
Reset that streak only when the profile completes a later accepted task without
replacement.

After a profile has at least three accepted tasks, rank reusable candidates by:

1. Checker pass rate
2. Replacement count
3. Median observable tokens per accepted task

Capability and correctness always outrank cost. Omit unknown token measurements from
cost comparison; never estimate them.

### 8. Converge and finish

When all current tasks are accepted, run the installed converge phase. Analyze and
synchronize any appended tasks, then repeat the task loop. Stop after either:

- A convergence round adds no required tasks, or
- Three rounds have run; unresolved additions then require user direction

Return only proven-unused task allocation to its original maker or checker pool;
when usage is unknown, keep the full allocation reserved. Allocate convergence
tasks from the remaining pool balances by weight and stop if either role cannot
receive a positive budget without exceeding `token_cap`.

Perform a final monday reconciliation. A transient outage after Gate 3 does not halt
local work: queue the intended updates in state and retry later. If any remain, the
final status must say `completed locally / monday sync pending`.

## State and Report Contract

After Gate 3, maintain schema version 2 in
`.specify/project-manager/state.json` with no credentials:

- Schema version, run ID, repository, feature slugs, and convergence round
- Gate approvals, canonical artifact paths, and observed artifact hashes
- monday workspace/board/group/column/item IDs and pending operations
- Total cap, pool allocations, observed usage, and unknown-usage markers
- Per-task Spec Key, dependencies, status, attempts, lifecycle owner, validated task
  packet, sessions, incidents, checker evidence, and checker result
- Per-session identity, role, profile, model/effort, budget, exact-or-unknown usage,
  turns, result, changed files, commands, and evidence
- Per-profile accepted tasks, pass rate, total replacements, consecutive replacement
  streak, last task outcome, median observable usage, and active/retired status

Migrate compatible v1 state additively according to the execution-quality reference.
The same migration command may backfill missing derived usage fields in compatible
v2 state without changing recorded sessions. Never fabricate historical sessions.
Previously accepted v1 tasks require their recorded PASS evidence; every unfinished
task requires a v2 packet before dispatch.

Update state after every transition so a rerun can reconcile rather than duplicate.
Validate every candidate state before worker dispatch, monday lifecycle sync,
completion, convergence, and final reporting with:

```text
node <project-manager-skill-root>/scripts/validate-state.js .specify/project-manager/state.json
```

`observedUsage.maker` and `observedUsage.checker` must equal the sums of exact
session measurements. Identify each unavailable measurement in
`unknownUsageMarkers` as `<Spec Key>:<sessionId>`. Never add a marker for an exact
runtime value.

Write the final report to `.specify/project-manager/reports/<run-id>.md` with:

- Per-task maker/checker, model/effort, allocations, observed usage, attempts,
  verdict, and evidence
- Aggregate first-pass yield, checker pass rate, replacements, failure categories,
  observable tokens per accepted task, and unobserved values marked `unknown`
- Model/effort breakdown and separately observable Project Manager or Spec Kit
  planning overhead; never charge planning overhead to `token_cap`
- Cap reconciliation proving delegated allocations and observed debits did not exceed
  `token_cap`
- monday reconciliation status and queued operations
- Concrete improvements to task sizing, prompts, role selection, checks, or budgets

Do not calculate allocation or usage totals in prose. Generate the canonical metrics
block and include it unchanged in the report:

```text
node <project-manager-skill-root>/scripts/validate-state.js --report-metrics .specify/project-manager/state.json
```

## Stop Conditions

Stop and request direction when:

- A required capability or authorization is missing
- A gate is rejected or remains ambiguous
- The cap or repair reserve is exhausted
- Three checker cycles fail for one task
- A required high-risk action exceeds previously approved scope
- Three convergence rounds still produce required work
- Canonical Spec Kit artifacts conflict and the installed analysis/clarify phases
  cannot resolve them

## Common Rationalizations

| Rationalization | Reality |
|---|---|
| "monday is down, so I will recreate the board later" | Queue stable-key updates; a second board creates duplicate state. |
| "The maker says tests pass, so the task is done" | Completion requires an independent checker PASS with evidence. |
| "Queen can manage the workers it creates" | Queen defines one focused role; Project Manager owns runtime orchestration. |
| "Token usage is probably close to the allocation" | Allocation is not usage. Report unavailable measurements as `unknown`. |
| "Parallel makers are faster" | Concurrent writes in one worktree trade speed for conflicts and lost changes. |

## Red Flags

- Project Manager loaded inside a persona or worker
- Board or worker creation before Gate 3
- A task marked complete before checker PASS
- Queen-Agent asked to dispatch or coordinate
- Spec Kit's bulk implement command used for a single delegated task
- Task identity based on `T001` without a feature slug
- New boards/items created without reconciliation
- Estimated or fabricated token usage
- More than one mutating maker in the same worktree

## Verification

Before declaring the run complete, verify:

- [ ] Gates 1-3 have explicit approval evidence
- [ ] Spec Kit artifacts are canonical and analysis has no blocking contradiction
- [ ] Every monday item reconciles to one Spec Key; absent tasks are Stale, not deleted
- [ ] Every completed task has distinct maker and checker evidence
- [ ] Every dispatched task has a validated packet and lifecycle owner
- [ ] Maker changes exclude lifecycle-owned artifacts and monday operations
- [ ] `tasks.md` completion occurs only after checker PASS
- [ ] Delegated allocations and observed debits do not exceed `token_cap`
- [ ] Exact runtime usage remains exact; only unavailable usage is labeled `unknown`
- [ ] Replacement and retirement decisions cite recorded outcomes
- [ ] Convergence stopped cleanly or surfaced its three-round blocker
- [ ] Pending monday operations are reconciled or explicitly reported
- [ ] The final report exists and the applicable checks in
      [Definition of Done](../../references/definition-of-done.md) pass
