import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, delimiter as PATH_DELIM, resolve } from 'node:path';
import { execaNode } from 'execa';
import { z } from 'zod';
import { gitRef, type ProjectName, projectName } from '../core/brands.js';
import { defineTool } from '../core/define-tool.js';
import { err, ok, toolError } from '../core/result.js';

const require_ = createRequire(import.meta.url);

function resolveBundledNxPaths(): { binPath: string; nodePath: string } {
  const nxPkgPath = require_.resolve('nx/package.json');
  const pkg = JSON.parse(readFileSync(nxPkgPath, 'utf8')) as { bin?: { nx?: string } };
  const binRel = pkg.bin?.nx;
  if (!binRel) throw new Error('nx package.json has no bin.nx field');
  // nxPkgPath = .../node_modules/.pnpm/nx@22.7.2/node_modules/nx/package.json
  // We want the .../node_modules so that Node can resolve `nx/bin/nx.js`.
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
};

export const affectedProjectsTool = defineTool({
  name: 'affected_projects',
  description:
    'List Nx projects affected by changes between two git refs (uses the bundled Nx CLI in non-daemon mode).',
  inputSchema,
  handler: async (input, ctx) => {
    const sinceRef = gitRef(input.since);
    if (!sinceRef.ok) return err(sinceRef.error);
    const headRef = gitRef(input.head ?? 'HEAD');
    if (!headRef.ok) return err(headRef.error);

    // Nx's CLI walks up from `cwd` looking for `node_modules/nx`. The user's workspace
    // typically has its own nx installed, but our tests (and users who haven't installed
    // nx alongside our package) need a fallback. Prepend the path to our bundled nx so
    // Node's module resolution can find it via NODE_PATH.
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
    return ok({ projects: branded, count: branded.length });
  },
});
