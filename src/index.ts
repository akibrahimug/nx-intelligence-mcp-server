#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { workspacePath } from './core/brands.js';
import { buildServer } from './server.js';
import { tools } from './tools/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(resolve(here, '../package.json'), 'utf8')) as {
  name: string;
  version: string;
};

async function main(): Promise<void> {
  const rawWorkspace = process.env['NX_INTELLIGENCE_WORKSPACE_ROOT'] ?? process.cwd();
  const wsResult = workspacePath(rawWorkspace);
  if (!wsResult.ok) {
    process.stderr.write(
      `nx-intelligence-mcp: invalid workspace root: ${wsResult.error.message}\n`,
    );
    process.exit(1);
  }

  const server = buildServer({
    name: pkg.name,
    version: pkg.version,
    tools,
    ctx: { workspaceRoot: wsResult.value },
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);

  const shutdown = async (): Promise<void> => {
    await server.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err: unknown) => {
  process.stderr.write(`nx-intelligence-mcp failed to start: ${String(err)}\n`);
  process.exit(1);
});
