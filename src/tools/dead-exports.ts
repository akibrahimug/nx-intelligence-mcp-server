import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, delimiter as PATH_DELIM, resolve } from 'node:path';
import { execaNode } from 'execa';
import { z } from 'zod';
import { type ProjectName, projectName } from '../core/brands.js';
import { defineTool } from '../core/define-tool.js';
import { getProjectGraph } from '../core/nx-workspace.js';
import { err, ok, toolError } from '../core/result.js';

const require_ = createRequire(import.meta.url);

function resolveBundledKnipPaths(): { binPath: string; nodePath: string } {
  // knip's package.json `exports` doesn't expose ./package.json — resolve a real
  // entry instead and walk up to the package root.
  const entry = require_.resolve('knip');
  let pkgDir = dirname(entry);
  while (pkgDir !== dirname(pkgDir)) {
    try {
      const pkg = JSON.parse(readFileSync(resolve(pkgDir, 'package.json'), 'utf8')) as {
        name?: string;
        bin?: { knip?: string };
      };
      if (pkg.name === 'knip') {
        const binRel = pkg.bin?.knip;
        if (!binRel) throw new Error('knip package.json has no bin.knip field');
        const nodePath = dirname(dirname(pkgDir));
        return { binPath: resolve(pkgDir, binRel), nodePath };
      }
    } catch {
      // continue walking
    }
    pkgDir = dirname(pkgDir);
  }
  throw new Error('could not locate knip package root');
}

const { binPath: KNIP_BIN_PATH, nodePath: KNIP_NODE_PATH } = resolveBundledKnipPaths();

type KnipExportIssue = {
  name: string;
  line?: number;
  col?: number;
};

type KnipFileIssues = {
  file: string;
  exports?: KnipExportIssue[];
  types?: KnipExportIssue[];
  enumMembers?: KnipExportIssue[];
};

type KnipOutput = {
  issues?: KnipFileIssues[];
};

export const deadExportsTool = defineTool({
  name: 'dead_exports',
  description:
    'List unused exports in an Nx project. Wraps the bundled knip CLI. Workspace must contain a knip config (knip.json, knip.{js,ts}, or package.json#knip).',
  inputSchema: {
    project: z
      .string()
      .min(1)
      .optional()
      .describe('Project name to filter results by. If omitted, returns results for all projects.'),
  },
  handler: async (input, ctx) => {
    const graphResult = await getProjectGraph(ctx.workspaceRoot);
    if (!graphResult.ok) return err(graphResult.error);
    const graph = graphResult.value;

    let targetProject: ProjectName | undefined;
    let projectRoot: string | undefined;
    if (input.project !== undefined) {
      const branded = projectName(input.project);
      if (!branded.ok) return err(branded.error);
      targetProject = branded.value;
      const node = graph.nodes[targetProject];
      if (!node) {
        return err(
          toolError('INVALID_INPUT', `project "${targetProject}" not found in workspace`, {
            knownProjects: Object.keys(graph.nodes),
          }),
        );
      }
      projectRoot = node.data.root;
    }

    const parentNodePath = process.env['NODE_PATH'];
    const childNodePath = parentNodePath
      ? `${KNIP_NODE_PATH}${PATH_DELIM}${parentNodePath}`
      : KNIP_NODE_PATH;

    const result = await execaNode(
      KNIP_BIN_PATH,
      [
        '--reporter',
        'json',
        '--no-progress',
        '--no-config-hints',
        '--directory',
        ctx.workspaceRoot,
      ],
      {
        cwd: ctx.workspaceRoot,
        reject: false,
        env: { NODE_PATH: childNodePath, CI: 'true' },
      },
    );

    // Knip exits non-zero when issues are found — that's expected, not an error for us.
    // Only treat exit codes outside the normal {0, 1} range or stderr-only output as failures.
    const stderr = result.stderr ?? '';
    const stdoutTrimmed = (result.stdout ?? '').trim();
    if (stdoutTrimmed.length === 0) {
      if (/no config|configuration/i.test(stderr)) {
        return err(toolError('INTERNAL', 'knip configuration not found in workspace', { stderr }));
      }
      return err(toolError('INTERNAL', 'knip produced no output', { stderr }));
    }

    let parsed: KnipOutput;
    try {
      parsed = JSON.parse(stdoutTrimmed) as KnipOutput;
    } catch (e) {
      return err(
        toolError('INTERNAL', 'failed to parse knip JSON output', {
          stdout: stdoutTrimmed.slice(0, 500),
          cause: String(e),
        }),
      );
    }

    const issues = parsed.issues ?? [];
    const filtered = projectRoot
      ? issues.filter((i) => {
          const prefix = projectRoot.endsWith('/') ? projectRoot : `${projectRoot}/`;
          return i.file === projectRoot || i.file.startsWith(prefix);
        })
      : issues;

    const files = filtered.map((i) => ({
      file: i.file,
      exports: i.exports ?? [],
      types: i.types ?? [],
      enumMembers: i.enumMembers ?? [],
    }));
    const totalUnused = files.reduce(
      (acc, f) => acc + f.exports.length + f.types.length + f.enumMembers.length,
      0,
    );

    return ok({
      project: targetProject ?? null,
      files,
      totalUnused,
    });
  },
});
