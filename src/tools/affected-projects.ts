import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, delimiter as PATH_DELIM, resolve } from 'node:path';
import type { ProjectGraph } from '@nx/devkit';
import { execaNode } from 'execa';
import { z } from 'zod';
import { gitRef, type ProjectName, projectName } from '../core/brands.js';
import { defineTool } from '../core/define-tool.js';
import { getProjectGraph } from '../core/nx-workspace.js';
import { err, ok, type Result, type ToolError, toolError } from '../core/result.js';

const require_ = createRequire(import.meta.url);

function resolveBundledNxPaths(): { binPath: string; nodePath: string } {
  const nxPkgPath = require_.resolve('nx/package.json');
  const pkg = JSON.parse(readFileSync(nxPkgPath, 'utf8')) as { bin?: { nx?: string } };
  const binRel = pkg.bin?.nx;
  if (!binRel) throw new Error('nx package.json has no bin.nx field');
  const nodePath = dirname(dirname(nxPkgPath));
  return { binPath: resolve(dirname(nxPkgPath), binRel), nodePath };
}

const { binPath: NX_BIN_PATH, nodePath: NX_NODE_PATH } = resolveBundledNxPaths();

const inputSchema = {
  since: z
    .string()
    .min(1)
    .describe('Git ref (SHA, branch, tag) to compare against, e.g. "main" or "HEAD~1"'),
  head: z.string().min(1).optional().describe('Target git ref. Defaults to HEAD.'),
  format: z
    .enum(['list', 'graph'])
    .optional()
    .describe(
      '"list" (default) returns project names; "graph" returns the induced subgraph (nodes + edges) over affected projects.',
    ),
};

// --- Conditional return type: callers asking for 'graph' narrow to GraphResult. ---
type ListResult = {
  readonly format: 'list';
  readonly projects: readonly ProjectName[];
  readonly count: number;
};
type GraphResult = {
  readonly format: 'graph';
  readonly nodes: ReadonlyArray<{
    readonly name: ProjectName;
    readonly tags: readonly string[];
  }>;
  readonly edges: ReadonlyArray<{ readonly from: ProjectName; readonly to: ProjectName }>;
  readonly count: number;
};
type Format = 'list' | 'graph';
type ResultFor<F extends Format> = F extends 'graph' ? GraphResult : ListResult;

async function shapeAffected<F extends Format>(
  format: F,
  affected: readonly ProjectName[],
  loadGraph: () => Promise<Result<ProjectGraph, ToolError>>,
): Promise<Result<ResultFor<F>, ToolError>> {
  if (format === 'list') {
    const value: ListResult = { format: 'list', projects: affected, count: affected.length };
    // Cast is safe: F === 'list' here so ResultFor<F> === ListResult, but TS can't
    // narrow ResultFor inside a generic implementation — known limitation of conditional
    // types. The call-site narrowing for callers is what matters.
    return ok(value) as Result<ResultFor<F>, ToolError>;
  }
  const graphResult = await loadGraph();
  if (!graphResult.ok) return err(graphResult.error) as Result<ResultFor<F>, ToolError>;
  const affectedSet = new Set<string>(affected);
  const graph = graphResult.value;
  const nodes: GraphResult['nodes'] = affected.map((name) => ({
    name,
    tags: graph.nodes[name]?.data.tags ?? [],
  }));
  const edges: Array<{ from: ProjectName; to: ProjectName }> = [];
  for (const [from, deps] of Object.entries(graph.dependencies)) {
    if (!affectedSet.has(from)) continue;
    for (const dep of deps) {
      if (!affectedSet.has(dep.target)) continue;
      const fromBranded = projectName(from);
      const toBranded = projectName(dep.target);
      if (fromBranded.ok && toBranded.ok) {
        edges.push({ from: fromBranded.value, to: toBranded.value });
      }
    }
  }
  edges.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  const value: GraphResult = { format: 'graph', nodes, edges, count: affected.length };
  return ok(value) as Result<ResultFor<F>, ToolError>;
}

export const affectedProjectsTool = defineTool({
  name: 'affected_projects',
  description:
    'List Nx projects affected by changes between two git refs. format="list" (default) returns project names; format="graph" returns the induced subgraph over affected projects.',
  inputSchema,
  handler: async (input, ctx) => {
    const sinceRef = gitRef(input.since);
    if (!sinceRef.ok) return err(sinceRef.error);
    const headRef = gitRef(input.head ?? 'HEAD');
    if (!headRef.ok) return err(headRef.error);
    const format: Format = input.format ?? 'list';

    const parentNodePath = process.env['NODE_PATH'];
    const childNodePath = parentNodePath
      ? `${NX_NODE_PATH}${PATH_DELIM}${parentNodePath}`
      : NX_NODE_PATH;
    const result = await execaNode(
      NX_BIN_PATH,
      [
        'show',
        'projects',
        '--affected',
        `--base=${sinceRef.value}`,
        `--head=${headRef.value}`,
        '--json',
        `--cwd=${ctx.workspaceRoot}`,
      ],
      {
        cwd: ctx.workspaceRoot,
        reject: false,
        env: { NX_DAEMON: 'false', NODE_PATH: childNodePath },
      },
    );

    if (result.exitCode !== 0) {
      const stderr = result.stderr ?? '';
      if (/bad revision|unknown revision|not a valid object/i.test(stderr)) {
        return err(
          toolError('GIT_ERROR', 'invalid git ref', {
            stderr,
            since: sinceRef.value,
            head: headRef.value,
          }),
        );
      }
      return err(
        toolError('INTERNAL', `nx exited with code ${result.exitCode ?? 'unknown'}`, { stderr }),
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(result.stdout);
    } catch (e) {
      return err(
        toolError('INTERNAL', 'failed to parse nx output as JSON', {
          stdout: result.stdout,
          cause: String(e),
        }),
      );
    }

    if (!Array.isArray(parsed) || !parsed.every((n) => typeof n === 'string')) {
      return err(toolError('INTERNAL', 'unexpected nx output shape', { parsed }));
    }

    const branded: ProjectName[] = [];
    for (const raw of parsed) {
      const r = projectName(raw);
      if (!r.ok) return err(r.error);
      branded.push(r.value);
    }
    branded.sort();

    return shapeAffected(format, branded, () => getProjectGraph(ctx.workspaceRoot));
  },
});
