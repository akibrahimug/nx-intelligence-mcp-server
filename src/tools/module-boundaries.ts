import { z } from 'zod';
import { type ProjectName, projectName } from '../core/brands.js';
import { defineTool } from '../core/define-tool.js';
import { type DepConstraint, readEnforceModuleBoundariesConfig } from '../core/eslint-config.js';
import { getProjectGraph } from '../core/nx-workspace.js';
import { err, ok, toolError } from '../core/result.js';

type Violation = {
  readonly from: ProjectName;
  readonly to: ProjectName;
  readonly fromTags: readonly string[];
  readonly toTags: readonly string[];
  readonly constraint: DepConstraint;
  readonly reason: string;
};

function tagMatches(pattern: string, tag: string): boolean {
  // Nx tag pattern syntax: exact, '*' wildcard, regex via /.../, glob via * within string
  if (pattern === '*') return true;
  if (pattern.startsWith('/') && pattern.endsWith('/')) {
    try {
      return new RegExp(pattern.slice(1, -1)).test(tag);
    } catch {
      return false;
    }
  }
  if (pattern.includes('*')) {
    const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    return new RegExp(`^${escaped}$`).test(tag);
  }
  return pattern === tag;
}

function constraintAppliesTo(constraint: DepConstraint, sourceTags: readonly string[]): boolean {
  if (constraint.allSourceTags) {
    return constraint.allSourceTags.every((p) => sourceTags.some((t) => tagMatches(p, t)));
  }
  if (constraint.sourceTag) {
    return sourceTags.some((t) => tagMatches(constraint.sourceTag as string, t));
  }
  return false;
}

function violatesConstraint(
  constraint: DepConstraint,
  targetTags: readonly string[],
): { violates: boolean; reason: string } {
  if (constraint.onlyDependOnLibsWithTags) {
    const allowed = constraint.onlyDependOnLibsWithTags.some((p) =>
      targetTags.some((t) => tagMatches(p, t)),
    );
    if (!allowed) {
      return {
        violates: true,
        reason: `target tags ${JSON.stringify(targetTags)} do not satisfy any of onlyDependOnLibsWithTags ${JSON.stringify(constraint.onlyDependOnLibsWithTags)}`,
      };
    }
  }
  if (constraint.notDependOnLibsWithTags) {
    const forbidden = constraint.notDependOnLibsWithTags.find((p) =>
      targetTags.some((t) => tagMatches(p, t)),
    );
    if (forbidden) {
      return { violates: true, reason: `target has forbidden tag matching "${forbidden}"` };
    }
  }
  return { violates: false, reason: '' };
}

export const moduleBoundariesTool = defineTool({
  name: 'module_boundaries',
  description:
    'Report module-boundary constraints applicable to a project and any violations among its current dependencies. Reads @nx/enforce-module-boundaries from .eslintrc.json (flat config support coming).',
  inputSchema: {
    project: z.string().min(1).describe('Project name (must exist in the Nx workspace)'),
  },
  handler: async (input, ctx) => {
    const target = projectName(input.project);
    if (!target.ok) return err(target.error);

    const graphResult = await getProjectGraph(ctx.workspaceRoot);
    if (!graphResult.ok) return err(graphResult.error);
    const graph = graphResult.value;

    const node = graph.nodes[target.value];
    if (!node) {
      return err(
        toolError('INVALID_INPUT', `project "${target.value}" not found in workspace`, {
          knownProjects: Object.keys(graph.nodes),
        }),
      );
    }

    const configResult = readEnforceModuleBoundariesConfig(ctx.workspaceRoot);
    if (!configResult.ok) return err(configResult.error);

    const sourceTags = node.data.tags ?? [];
    const applicable = configResult.value.depConstraints.filter((c) =>
      constraintAppliesTo(c, sourceTags),
    );

    const violations: Violation[] = [];
    for (const dep of graph.dependencies[target.value] ?? []) {
      const targetNode = graph.nodes[dep.target];
      if (!targetNode) continue;
      const depBranded = projectName(dep.target);
      if (!depBranded.ok) continue;
      const targetTags = targetNode.data.tags ?? [];

      for (const constraint of applicable) {
        const v = violatesConstraint(constraint, targetTags);
        if (v.violates) {
          violations.push({
            from: target.value,
            to: depBranded.value,
            fromTags: sourceTags,
            toTags: targetTags,
            constraint,
            reason: v.reason,
          });
        }
      }
    }

    return ok({
      project: target.value,
      tags: sourceTags,
      applicableConstraints: applicable,
      violations,
      ok: violations.length === 0,
      configFile: configResult.value.configFile,
    });
  },
});
