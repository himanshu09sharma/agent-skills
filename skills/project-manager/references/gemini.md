# Gemini CLI Runtime

Read this only when Project Manager runs in Gemini CLI.

## Invocation and ownership

Invoke `/project-manager` from the main session. The command loads this skill and
passes its arguments as the project brief, existing feature, `token_cap`, monday
workspace, and optional board name. When the command wrapper is unavailable, invoke
the installed `project-manager` skill directly from the main session.

Use Gemini CLI's native subagent tools. The main session owns every dispatch and
status transition. Custom subagents run in isolated context loops and cannot invoke
other subagents. Keep mutating maker work serial; parallelize only independent
read-only work that cannot race with a writer. See the official
[Gemini CLI subagent guide](https://geminicli.com/docs/core/subagents/).

Verify subagents are enabled and the required agent tools are visible during
preflight. Do not change the user's Gemini settings or policies automatically.

## Queen-Agent and worker resolution

Try these in order:

1. An available `queen-agent` custom subagent.
2. The Queen persona supplied by the installed Agent Skills extension.

If neither is callable, fail preflight with the missing-agent setup step. Do not
silently install or rewrite agent definitions.

Prefer focused custom agents from `.gemini/agents/`, `~/.gemini/agents/`, or the
installed extension. A fresh subagent is required for every checker and for both
roles in the final replacement cycle. The same maker may be resumed only for its
single allowed repair.

## Soft budget controls

Gemini CLI does not provide this workflow an enforceable per-subagent token cap.
Put the allocation and hard stop in each child prompt. Apply these ceilings through
agent-definition `max_turns` or the configured override's `runConfig.maxTurns`:

| Size | Maker | Checker |
|------|------:|--------:|
| Small | 8 | 4 |
| Medium | 14 | 7 |
| Large | 20 | 10 |

Use inherited model settings unless a focused profile already specifies a model.
A turn ceiling is not token usage: record exact usage only when Gemini reports it
for that subagent; otherwise record `unknown`.

## Worker return contract

Require every child to return:

```text
TASK: <Spec Key>
SESSION: <runtime session ID>
ROLE: maker | checker
RESULT: COMPLETE | PASS | FAIL | BLOCKED | BUDGET_AT_RISK
PROFILE: <focused profile>
MODEL: <runtime-reported model or unknown>
EFFORT: <runtime-reported effort or unknown>
CHANGED: <paths or none>
CHECKS: <commands and observed outcomes>
EVIDENCE: <artifact paths/findings>
USAGE: <exact observable tokens or unknown>
TURNS: <observable turns or unknown>
LIMITATIONS: <none or explicit list>
```

On a turn-limit or timeout exit, preserve partial evidence and treat the result as
`BLOCKED`. Do not mark the task complete until a fresh, distinct checker returns
`PASS`.
