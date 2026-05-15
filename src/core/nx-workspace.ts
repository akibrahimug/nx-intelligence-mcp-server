import type { ProjectGraph } from '@nx/devkit';
import type { WorkspacePath } from './brands.js';
import { err, ok, type Result, type ToolError, toolError } from './result.js';

const graphCache = new Map<WorkspacePath, ProjectGraph>();

type NxDevkit = {
  createProjectGraphAsync(opts?: { exitOnError: boolean }): Promise<ProjectGraph>;
};

export async function getProjectGraph(
  root: WorkspacePath,
): Promise<Result<ProjectGraph, ToolError>> {
  const cached = graphCache.get(root);
  if (cached) return ok(cached);

  const originalCwd = process.cwd();
  const originalDaemon = process.env['NX_DAEMON'];
  const originalRoot = process.env['NX_WORKSPACE_ROOT_PATH'];

  // Nx pins its `workspaceRoot` constant at the moment `nx/src/utils/workspace-root.js`
  // first loads. Setting NX_WORKSPACE_ROOT_PATH + chdir before the dynamic import ensures
  // the first load anchors to the correct workspace. Subsequent calls with a different
  // root rely on the chdir + env var for the runtime code paths that re-read cwd.
  process.env['NX_DAEMON'] = 'false';
  process.env['NX_WORKSPACE_ROOT_PATH'] = root;
  try {
    process.chdir(root);
  } catch (e) {
    return err(
      toolError('WORKSPACE_NOT_FOUND', `cannot enter workspace ${root}`, { cause: String(e) }),
    );
  }

  let devkit: NxDevkit;
  try {
    devkit = (await import('@nx/devkit')) as unknown as NxDevkit;
  } catch (e) {
    process.chdir(originalCwd);
    if (originalDaemon === undefined) delete process.env['NX_DAEMON'];
    else process.env['NX_DAEMON'] = originalDaemon;
    if (originalRoot === undefined) delete process.env['NX_WORKSPACE_ROOT_PATH'];
    else process.env['NX_WORKSPACE_ROOT_PATH'] = originalRoot;
    return err(
      toolError('NX_NOT_AVAILABLE', '@nx/devkit not installed in this environment', {
        cause: String(e),
      }),
    );
  }

  // Override Nx's cached workspaceRoot constant for this call. The module pins
  // its value on first load (from process.cwd()), so without this any call with
  // a different root than the first one would silently get the original graph.
  try {
    const wsRootMod = (await import('nx/src/utils/workspace-root.js')) as {
      setWorkspaceRoot?: (r: string) => void;
    };
    wsRootMod.setWorkspaceRoot?.(root);
  } catch {
    // Best-effort. Continue without forced override.
  }

  try {
    const graph = await devkit.createProjectGraphAsync({ exitOnError: false });
    graphCache.set(root, graph);
    return ok(graph);
  } catch (e) {
    return err(toolError('INTERNAL', 'failed to compute nx project graph', { cause: String(e) }));
  } finally {
    process.chdir(originalCwd);
    if (originalDaemon === undefined) delete process.env['NX_DAEMON'];
    else process.env['NX_DAEMON'] = originalDaemon;
    if (originalRoot === undefined) delete process.env['NX_WORKSPACE_ROOT_PATH'];
    else process.env['NX_WORKSPACE_ROOT_PATH'] = originalRoot;
  }
}

export function invalidate(root: WorkspacePath): void {
  graphCache.delete(root);
}
