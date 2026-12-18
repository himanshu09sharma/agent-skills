# Claude Code Runtime

Read this only when Project Manager runs in Claude Code.

## Invocation and ownership

Invoke `/project-manager` from the main session. The command loads this skill and
passes its arguments as the project brief, existing feature, `token_cap`, monday
workspace, and optional board name.

Use the Agent tool from the main session. Dispatch the named Queen persona only for
one definition decision, then dispatch makers and checkers directly. Subagents may
not invoke other personas or subagents. Never put `project-manager` in a persona's
`skills:` frontmatter.

Only one mutating maker may run at a time. Run its checker after the maker returns;
the checker must be a fresh, distinct subagent with the original task and current
artifact. A fresh maker and checker are required for the final replacement cycle.

## Soft budget controls

Claude Code does not provide this workflow an enforceable token counter. Put the
allocation in each child prompt and apply these `maxTurns` ceilings:

| Size | Maker | Checker |
|------|------:|--------:|
| Small | 8 | 4 |
| Medium | 14 | 7 |
| Large | 20 | 10 |

Use inherited model settings and medium effort by default. High effort is allowed
for security-sensitive or migration checkers. A turn ceiling is not token usage:
record exact usage only when returned by the harness; otherwise record `unknown`.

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

On a turn-limit exit, preserve the partial evidence and treat the result as
`BLOCKED`; do not report it as a completed implementation or check.
