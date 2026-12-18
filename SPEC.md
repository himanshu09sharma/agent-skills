# Spec: Queen-Agent

## Objective

Add a reusable `queen-agent` persona that turns a stated purpose into one focused,
ready-to-save agent definition. Queen-Agent authors personas; it does not spawn,
route to, or run the agents it creates.

## Tech Stack

- Plain Markdown persona definitions under `agents/`
- YAML frontmatter with `name` and `description`
- Claude Code plugin discovery, while keeping the prompt harness-agnostic

## Commands

- Focused validation: `claude plugin validate --strict agents/`
- Plugin validation: `claude plugin validate .`
- Diff validation: `git diff --check`
- Build: none; this repository is Markdown-first and has no root build command

## Project Structure

- `agents/queen-agent.md` — Queen-Agent persona definition
- `agents/fiction-story-writer.md` — generated trial persona
- `agents/web-testing-qa.md` — generated trial persona
- `docs/agents.md` — canonical persona catalog and composition guidance
- `README.md` — public persona catalog and project-structure count
- `tasks/` — implementation plan, checklist, and evaluation outputs

## Code Style

Follow the existing persona shape:

```markdown
---
name: queen-agent
description: Agent-definition author that creates or refines one focused persona from a stated purpose. Use when the user asks to create an agent or persona definition.
---

# Queen Agent

[Single role, explicit process, output format, rules, and Composition block.]
```

Use concise imperative guidance, kebab-case names, one role per persona, and no
speculative frontmatter or tool permissions.

## Testing Strategy

Validate the agent directory and plugin structure with the commands above. Exercise
Queen-Agent by creating two personas, then invoke each persona on a fixed trial task:

- A fiction story writer produces a constrained short story.
- A web-testing QA agent tests a temporary local web application with seeded defects.
- An independent review scores both outputs against predefined task-specific rubrics.

Also manually confirm:

- Queen-Agent produces one specialist persona per requested purpose.
- It checks for an existing persona or built-in agent before creating another.
- Its output includes a ready-to-save path and definition plus a validation summary.
- It never invokes, spawns, routes to, or coordinates other personas.
- It includes the required Composition block.

## Boundaries

- Always: reuse existing roles when they fit; create one focused role and output
  contract; use supported frontmatter; keep orchestration with the user or a slash
  command; update the persona catalogs; label unverified web behavior honestly.
- Ask first: creating a multi-persona command, adding a new skill, or broadening
  Queen-Agent to scaffold artifacts beyond persona definitions.
- Never: build a router persona; let a persona invoke another persona; rely on
  unsupported `hooks`, `mcpServers`, or `permissionMode` plugin-agent fields; add
  dependencies or runtime infrastructure.

## Success Criteria

- `agents/queen-agent.md` is auto-discoverable and passes strict agent validation.
- Given an arbitrary purpose, its instructions produce one minimal persona with
  valid frontmatter, role, scope/process, output format, rules, and Composition.
- Queen-Agent creates valid `fiction-story-writer` and `web-testing-qa` personas.
- The story persona satisfies its fixed brief with coherent, original prose.
- The QA persona exercises a local web fixture and reports reproducible findings
  without claiming checks it did not perform.
- An independent quality review records rubric scores and concrete evidence.
- The persona explicitly authors definitions without executing or orchestrating them.
- `docs/agents.md` and `README.md` list all three new personas accurately.
- The final diff passes plugin validation and `git diff --check`.

## Open Questions

None. The current scope deliberately excludes skills, commands, persistent runtime
infrastructure, and persona-to-persona orchestration. The main task invokes the
generated personas independently for evaluation.
