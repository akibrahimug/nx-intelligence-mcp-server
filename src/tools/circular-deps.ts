import { type ProjectName, projectName } from '../core/brands.js';
import { defineTool } from '../core/define-tool.js';
import { getProjectGraph } from '../core/nx-workspace.js';
import { err, ok } from '../core/result.js';
import { type Adjacency, findStronglyConnectedCycles } from '../core/tarjan.js';

export const circularDepsTool = defineTool({
  name: 'circular_deps',
  description:
    'Detect circular dependencies in the Nx project graph. Returns strongly connected components with size > 1 plus self-loops, sorted by size descending.',
  inputSchema: {},
  handler: async (_input, ctx) => {
    const graph = await getProjectGraph(ctx.workspaceRoot);
    if (!graph.ok) return err(graph.error);

    const adjacency = new Map<ProjectName, ProjectName[]>();
    for (const [from, deps] of Object.entries(graph.value.dependencies)) {
      const fromBranded = projectName(from);
      if (!fromBranded.ok) continue;
      const targets: ProjectName[] = [];
      for (const dep of deps) {
        const targetBranded = projectName(dep.target);
        if (targetBranded.ok) targets.push(targetBranded.value);
      }
      adjacency.set(fromBranded.value, targets);
    }

    const cycles = findStronglyConnectedCycles(adjacency as Adjacency<ProjectName>);
    return ok({
      cycles: cycles.map((c) => ({ kind: c.kind, projects: c.nodes })),
      count: cycles.length,
    });
  },
});
