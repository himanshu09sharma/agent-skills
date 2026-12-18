# Codex Runtime

Read this only when Project Manager runs in Codex.

## Invocation and ownership

Invoke the skill from the main chat with `@project-manager` and include the project
brief or feature, `token_cap`, monday workspace, and optional board name.

Use Codex's native subagent controls. The main chat owns spawning, follow-ups,
waiting, interruption, and closure. Workers never spawn workers. Keep mutating maker
work serial; parallelize only independent read-only research or checks that cannot
race with a writer.

Codex subagents inherit the parent sandbox and approval policy. Do not broaden those
permissions for a child. See the official
[Codex subagent documentation](https://developers.openai.com/codex/agent-configuration/subagents).

## Queen-Agent resolution

Try these in order:

1. An already configured `queen-agent` custom agent.
2. A readable `agents/queen-agent.md` from the installed Agent Skills pack. Supply
   that definition to a dedicated default, read-only subagent for the single
   definition decision.

The pack's Markdown persona is not itself a Codex custom-agent TOML file. Do not
silently install or copy it into `.codex/agents/`. If neither form is available,
fail preflight and explain the missing Queen capability.

Use custom worker profiles when already configured under `.codex/agents/` or
`~/.codex/agents/`; otherwise use the narrowest built-in worker with the selected
skills and task contract. A fresh agent thread is required for every checker and for
the final replacement cycle.

## Budgets and usage

- When a worker runtime exposes enforceable goals, require that worker to call
  `create_goal` in its own child thread with the assigned allocation before doing
  task work, then call `update_goal` on completion and return the exact usage from
  that result. A parent-thread goal does not budget a child thread.
- Otherwise put the allocation and hard stop in the worker prompt. This is a soft
  limit, so report usage as `unknown` unless Codex returns an exact value.
- Never infer usage from response length, turns, latency, or allocation.
- Preserve inherited model/reasoning defaults unless a focused profile already
  specifies them. High effort is appropriate for security-sensitive checkers; it is
  not a substitute for evidence.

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

Do not close a maker as accepted until its separate checker returns `PASS`.
