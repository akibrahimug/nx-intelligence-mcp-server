import { z } from 'zod';
import { type ProjectName, projectName } from '../core/brands.js';
import { matchOwners, readCodeowners } from '../core/codeowners.js';
import { defineTool } from '../core/define-tool.js';
import { getProjectGraph } from '../core/nx-workspace.js';
import { err, ok } from '../core/result.js';

const OWNER_TAG_PREFIX = 'owner:';

function ownersFromTags(tags: readonly string[]): string[] {
  return tags
    .filter((t) => t.startsWith(OWNER_TAG_PREFIX))
    .map((t) => t.slice(OWNER_TAG_PREFIX.length));
}

export const findOwnersTool = defineTool({
  name: 'find_owners',
  description:
    'Resolve owners for a repo-relative file path. Returns CODEOWNERS matches (last-match-wins) and the owning Nx project plus any owner:* tags on that project.',
  inputSchema: {
    path: z.string().min(1).describe('Repo-relative file path (forward slashes, no leading slash)'),
  },
  handler: async (input, ctx) => {
    const normalisedPath = input.path.replace(/^\/+/, '');

    const graphResult = await getProjectGraph(ctx.workspaceRoot);
    if (!graphResult.ok) return err(graphResult.error);

    const graph = graphResult.value;
    let bestMatch: { name: ProjectName; root: string; tags: readonly string[] } | null = null;
    for (const [rawName, node] of Object.entries(graph.nodes)) {
      const root = node.data.root;
      if (root === undefined || root === '') continue;
      const prefix = root.endsWith('/') ? root : `${root}/`;
      const matches = normalisedPath === root || normalisedPath.startsWith(prefix);
      if (!matches) continue;
      if (bestMatch === null || root.length > bestMatch.root.length) {
        const named = projectName(rawName);
        if (!named.ok) continue;
        bestMatch = { name: named.value, root, tags: node.data.tags ?? [] };
      }
    }

    const codeowners = readCodeowners(ctx.workspaceRoot);
    const codeownersResult = codeowners
      ? matchOwners(normalisedPath, codeowners.rules)
      : { owners: [], matchedRule: null };

    return ok({
      path: normalisedPath,
      project: bestMatch?.name ?? null,
      projectOwners: bestMatch ? ownersFromTags(bestMatch.tags) : [],
      codeowners: codeownersResult.owners,
      codeownersSource: codeowners?.sourceFile ?? null,
      matchedCodeownersRule: codeownersResult.matchedRule,
    });
  },
});
