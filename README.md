# nx-intelligence-mcp

> Programmatic Nx monorepo intelligence as MCP tools — affected projects, module boundaries, circular dependencies, ownership, dead exports.

`nx-intelligence-mcp` is a [Model Context Protocol](https://modelcontextprotocol.io) server that exposes Nx workspace analysis as callable tools. It is built for AI coding agents that need to reason about large monorepos: which projects a change affects, where module boundaries are violated, where the dependency graph has cycles, and who owns a given path.

## How this differs from the official `nx-mcp`

NRWL ships an [official `nx-mcp`](https://www.npmjs.com/package/nx-mcp) that focuses on Nx documentation queries, running task monitoring, and Nx Cloud CI integration. It is the right tool when an agent needs to *operate* an Nx workspace.

This package focuses on *understanding* an Nx workspace — programmatic analysis that an agent or human reviewer can use to make decisions:

| Concern | Official `nx-mcp` | `nx-intelligence-mcp` |
|---|---|---|
| Nx documentation lookup | yes | no |
| Running task monitoring | yes | no |
| Nx Cloud CI integration | yes | no |
| Affected-projects with custom git refs | partial | **yes** |
| Module-boundary violation reports | no | **planned (week 2)** |
| Circular-dependency detection | no | **planned (week 2)** |
| File-path to owner mapping | no | **planned (week 2)** |
| Dead-export reports | no | **planned (week 2)** |
| `suggest_module_boundary` heuristic | no | **planned (week 3)** |

Both servers can run side-by-side in the same agent.

## Install

```bash
npm install -g nx-intelligence-mcp
# or run on-demand
npx nx-intelligence-mcp@next
```

## Wire it into Claude Code

Add an entry to your `.mcp.json` at the workspace root, pointing the server at the Nx workspace you want to analyse:

```json
{
  "mcpServers": {
    "nx-intel": {
      "command": "npx",
      "args": ["-y", "nx-intelligence-mcp@next"],
      "env": {
        "NX_INTELLIGENCE_WORKSPACE_ROOT": "/absolute/path/to/your/nx/workspace"
      }
    }
  }
}
```

`NX_INTELLIGENCE_WORKSPACE_ROOT` defaults to `process.cwd()` if unset.

## Tools

### `affected_projects`

List Nx projects affected by changes between two git refs.

**Input:**

```jsonc
{
  "since": "main",        // required: any git ref (SHA, branch, tag, HEAD~N)
  "head": "HEAD"           // optional: defaults to HEAD
}
```

**Output:**

```jsonc
{
  "projects": ["shell", "ui", "utils"],
  "count": 3
}
```

**Error codes:** `INVALID_INPUT` (malformed refs), `GIT_ERROR` (ref not found in the workspace's history), `INTERNAL` (unexpected Nx CLI failure).

## Compatibility

- **Node.js:** `>=20.11`
- **Nx:** the server bundles its own `nx` (currently 22.x) so it works against workspaces with or without a local install. Tested against Nx **19.x — 21.x** workspaces.
- **MCP protocol:** 2025-11-25 spec (`@modelcontextprotocol/sdk` 1.29+).

## How it works (briefly)

`affected_projects` shells out to the bundled `nx show projects --affected --base=… --head=… --json --cwd=…` running with `NX_DAEMON=false`. The tool resolves the bundled `nx` binary at module load via `createRequire(import.meta.url).resolve('nx/package.json')` and injects the package's parent `node_modules` directory into the child process's `NODE_PATH`, so Nx can locate its own modules even when the target workspace doesn't have nx installed locally.

The roadmap tools (boundaries, cycles, ownership, dead exports) will reuse a single memoised project graph loader (`src/core/nx-workspace.ts`) that dynamically imports `@nx/devkit` and calls `createProjectGraphAsync`.

## Tool-handler contract

Every tool returns a `Result<T, ToolError>` discriminated union:

```ts
type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
type ToolError = {
  code: 'INVALID_INPUT' | 'WORKSPACE_NOT_FOUND' | 'NX_NOT_AVAILABLE'
      | 'GIT_ERROR' | 'NOT_IMPLEMENTED' | 'INTERNAL';
  message: string;
  details?: Record<string, unknown>;
};
```

Handlers never throw for expected failures — they return `{ ok: false, error }`, which a single adapter in `src/server.ts` converts to an MCP `{ content, isError: true }` response. Unexpected exceptions are caught and surfaced as `INTERNAL` errors.

## Development

```bash
pnpm install
pnpm build       # tsup -> dist/
pnpm test        # vitest (unit + integration)
pnpm lint        # biome check
pnpm typecheck   # tsc --noEmit
```

Tests use `@modelcontextprotocol/sdk`'s `InMemoryTransport` to drive the server end-to-end without spawning a process.

## License

MIT
