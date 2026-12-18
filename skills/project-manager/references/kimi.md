# Kimi Code CLI Runtime

Read this only when Project Manager runs in Kimi Code CLI.

## Invocation and ownership

Install or expose the skill through `.kimi-code/skills/`, `.agents/skills/`, or
`--skills-dir`, then invoke `/skill:project-manager` from the root session. The
short form `/project-manager` is also valid when it does not conflict with a system
command.

Use Kimi's `Agent` tool from the root session. Subagents run in isolated contexts,
return their result to the root agent, and cannot invoke another subagent. Keep one
mutating maker active at a time. Do not use `AgentSwarm` for maker/checker execution:
the lifecycle requires serial mutation followed by an independent evidence review.
See the official [Kimi agent guide](https://moonshotai.github.io/kimi-code/en/customization/agents.html).

## Queen-Agent and worker resolution

Try these in order:

1. An available `queen-agent` custom agent.
2. A dedicated subagent given the readable `agents/queen-agent.md` definition for
   the single `REUSED | UPDATED | CREATED | DECLINED` decision.

If neither is available, fail preflight and explain how to expose the Queen agent.
Do not modify Kimi configuration or install agent files without user authorization.

Prefer focused custom agents discovered from `.kimi-code/agents/`,
`.agents/agents/`, user agent directories, or configured extra agent directories.
Use the built-in `coder` only when no focused profile fits. Record the agent ID for
each dispatch: resume the same maker ID for its one repair, but start a new agent ID
for every checker and for both roles in the final replacement cycle.

## Soft budget controls

Kimi does not expose an enforceable per-subagent token cap to this workflow. Put the
allocation and hard stop in the child prompt. Runtime step limits and subagent
timeouts are safety ceilings, not token measurements; do not change global Kimi
configuration merely to approximate a task budget.

Subagents inherit the main model unless the user already configured a secondary
model or focused profile. Do not enable experimental model routing as part of a
delivery run. Record exact usage only when Kimi reports it for the child session;
otherwise record `unknown`. Never replace a reported integer with `unknown` merely
because it reached the 75% alert threshold.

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

On timeout or an incomplete return, preserve the agent ID and partial evidence and
treat the result as `BLOCKED`. Do not infer completion from a background task's exit
status, and do not mark the task complete until a fresh checker returns `PASS`.
