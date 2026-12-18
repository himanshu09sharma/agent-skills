# monday.com Mirror

Read this before monday preflight, board preview, creation, or synchronization.

## Connection

Use monday.com's hosted MCP server:

```text
URL: https://mcp.monday.com/mcp
Transport: Streamable HTTP
API version header: Api-Version: 2026-07
```

For personal Codex use, keep the token in the environment and configure the trusted
project's `.codex/config.toml` or the user's `~/.codex/config.toml`:

```toml
[mcp_servers.monday]
url = "https://mcp.monday.com/mcp"
bearer_token_env_var = "MONDAY_API_TOKEN"
http_headers = { "Api-Version" = "2026-07" }
default_tools_approval_mode = "writes"
```

For Claude Code or another compatible client, configure the same Streamable HTTP
URL through that client's MCP settings and supply OAuth or a bearer token through
its secure credential/environment mechanism. Do not place a token in this skill,
Project Manager state, a persona, a command file, or source control.

Sources:

- [monday hosted MCP setup](https://developer.monday.com/api-reference/docs/integrate-with-monday-mcp)
- [Compatible MCP clients](https://developer.monday.com/api-reference/docs/compatible-mcp-clients)
- [Codex MCP configuration](https://developers.openai.com/codex/mcp)

## Preflight

Use the server's current tool listing rather than hard-coding tool names. Verify the
authenticated user can:

- Read the requested workspace and existing boards
- Create a private board
- Read/create groups and columns
- Read/create/update items and column values

If a capability or workspace permission is missing before Gate 3, stop without
writing local Project Manager state or monday data. If the connection fails only
after an approved run has started, use the outage procedure below.

## Reconciliation

Treat Spec Kit files as canonical and monday as a one-way mirror.

1. Read recorded board/item IDs from state.
2. If an ID is absent or stale, search the approved workspace for the exact board
   name and verify its columns before creating another board.
3. Read all existing items and index them by the `Spec Key` column.
4. Upsert canonical tasks; never create an item whose Spec Key already exists.
5. Mark mirror-only tasks `Stale`; never delete them automatically.
6. Persist observed board, group, column, and item IDs after successful reads/writes.

When the exposed tool supports an idempotency key, derive and persist one per
intended mutation, then reuse it on retries. For a create timeout, read for the board
or Spec Key before retrying even when an idempotency key was used. See monday's
[idempotency guidance](https://developer.monday.com/api-reference/docs/idempotency).

## Outages and partial writes

For 5xx responses, transport failures, or timeouts after Gate 3:

1. Record the intended operation, stable target key, idempotency key when supported,
   attempt count, and last observed error in `state.json`.
2. Continue canonical local work when the failed mirror update is not needed to make
   a project decision.
3. Retry with bounded backoff when the connection returns, reading before mutation.
4. Leave permission/authentication failures pending and request user action; do not
   retry credentials or improvise a direct API client.
5. Report `completed locally / monday sync pending` while any operation remains.

Do not archive, delete, or change board visibility without separate explicit
authorization.

