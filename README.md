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
| Affected-projects with custom git refs (list / graph) | partial | **yes** |
| Module-boundary violation reports | no | **yes** |
| Circular-dependency detection | no | **yes** |
| File-path to owner mapping | no | **yes** |
| Dead-export reports | no | **yes** |
| `suggest_module_boundary` heuristic | no | planned (week 3) |

Both servers can run side-by-side in the same agent.

## Install

```bash
npm install -g nx-intelligence-mcp
# or run on-demand
npx nx-intelligence-mcp
```

## Wire it into Claude Code

Add an entry to your `.mcp.json` at the workspace root, pointing the server at the Nx workspace you want to analyse:

```json
{
  "mcpServers": {
    "nx-intel": {
      "command": "npx",
      "args": ["-y", "nx-intelligence-mcp"],
      "env": {
        "NX_INTELLIGENCE_WORKSPACE_ROOT": "/absolute/path/to/your/nx/workspace"
      }
    }
  }
}
```

`NX_INTELLIGENCE_WORKSPACE_ROOT` defaults to `process.cwd()` if unset.

## Tools

All tools return a `Result<T, ToolError>` discriminated union (see [Tool-handler contract](#tool-handler-contract) below). Tool calls that fail come back as `{ content, isError: true }`.

### `affected_projects`

List Nx projects affected by changes between two git refs.

**Input:**

```jsonc
{
  "since": "main",          // required: any git ref (SHA, branch, tag, HEAD~N)
  "head": "HEAD",            // optional: defaults to HEAD
  "format": "list"           // optional: "list" (default) or "graph"
}
```

**Output (`format: "list"`):**

```jsonc
{
  "format": "list",
  "projects": ["shell", "ui", "utils"],
  "count": 3
}
```

**Output (`format: "graph"`):** induced subgraph over affected projects with `nodes`, `edges`, and `count`. Deterministic ordering for snapshot use.

**Error codes:** `INVALID_INPUT`, `GIT_ERROR`, `INTERNAL`.

### `circular_deps`

Detect strongly connected components in the Nx project graph.

**Input:** `{}`

**Output:** `{ cycles: [{ kind: "multi-node" | "self-loop", projects: [...] }], count: N }`. Cycles sorted by size desc; ties alphabetical.

### `module_boundaries`

Report `@nx/enforce-module-boundaries` constraints applicable to a project and any violations among its current dependencies. Currently supports `.eslintrc.json`. Flat config (`eslint.config.{js,mjs,cjs,ts,mts}`) returns `NOT_IMPLEMENTED` with the offending filename.

**Input:** `{ project: "<name>" }`

**Output:** `{ project, tags, applicableConstraints, violations: [{ from, to, fromTags, toTags, constraint, reason }], ok, configFile }`

### `find_owners`

Resolve owners for a repo-relative file path. Combines CODEOWNERS (`.github/CODEOWNERS`, `CODEOWNERS`, or `docs/CODEOWNERS` — first found, last-match-wins) with `owner:*` tags on the owning project.

**Input:** `{ path: "libs/utils/src/index.ts" }`

**Output:** `{ path, project, projectOwners, codeowners, codeownersSource, matchedCodeownersRule }`

### `dead_exports`

List unused exports in an Nx project. Wraps the bundled [knip](https://knip.dev) CLI. The workspace needs a knip config (`knip.json`, `knip.{js,ts}`, or `package.json#knip`).

**Input:** `{ project?: "<name>" }` — omit to scan all projects.

**Output:** `{ project, files: [{ file, exports, types, enumMembers }], totalUnused }`

## Compatibility

- **Node.js:** `>=20.11`
- **Nx:** the server bundles its own `nx` (currently 22.x) so it works against workspaces with or without a local install. Tested against Nx **19.x — 21.x** workspaces.
- **MCP protocol:** 2025-11-25 spec (`@modelcontextprotocol/sdk` 1.29+).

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

## How it works (briefly)

- **affected_projects** and **dead_exports** shell out to the bundled `nx` and `knip` CLIs via `execaNode`, with `NODE_PATH` augmented so their modules resolve from our `node_modules` even when the target workspace doesn't have them installed locally.
- **circular_deps**, **module_boundaries**, **find_owners** load the project graph via a single memoised loader (`src/core/nx-workspace.ts`) that dynamically imports `@nx/devkit` and calls `createProjectGraphAsync`. Because Nx pins its `workspaceRoot` constant at module load, the loader sets `NX_WORKSPACE_ROOT_PATH` + chdirs before the first import and calls the internal `setWorkspaceRoot()` on every subsequent call so a single process can analyse multiple workspaces.

## Development

```bash
pnpm install
pnpm build       # tsup -> dist/
pnpm test        # vitest (unit + integration)
pnpm lint        # biome check
pnpm typecheck   # tsc --noEmit
pnpm test:coverage
```

Tests use `@modelcontextprotocol/sdk`'s `InMemoryTransport` to drive the server end-to-end without spawning a process.

## License

MIT
