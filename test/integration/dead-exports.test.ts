import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import type { WorkspacePath } from '../../src/core/brands.js';
import { invalidate } from '../../src/core/nx-workspace.js';
import { buildServer } from '../../src/server.js';
import { tools } from '../../src/tools/index.js';
import { loadFixture } from '../helpers/fixture.js';

async function makeClient(root: WorkspacePath) {
  const server = buildServer({
    name: 'nx-intelligence-mcp-test',
    version: '0.0.0',
    tools,
    ctx: { workspaceRoot: root },
  });
  const client = new Client({ name: 'test-client', version: '0.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return {
    client,
    close: async () => {
      await server.close();
    },
  };
}

function parseResult<T>(res: { content: unknown }): T {
  const content = res.content as Array<{ type: string; text: string }>;
  return JSON.parse(content[0]?.text ?? '{}') as T;
}

type DeadExportsOutput = {
  project: string | null;
  files: Array<{
    file: string;
    exports: Array<{ name: string; line?: number; col?: number }>;
  }>;
  totalUnused: number;
};

describe('dead_exports', () => {
  const root = loadFixture('has-dead-exports');

  afterEach(() => {
    invalidate(root);
  });

  it('reports the three unused exports filtered to with-exports', async () => {
    const { client, close } = await makeClient(root);
    try {
      const res = await client.callTool({
        name: 'dead_exports',
        arguments: { project: 'with-exports' },
      });
      expect(res.isError).toBeFalsy();
      const parsed = parseResult<DeadExportsOutput>(res);
      expect(parsed.project).toBe('with-exports');
      expect(parsed.totalUnused).toBe(3);
      expect(parsed.files).toHaveLength(1);
      const names = parsed.files[0]?.exports.map((e) => e.name).sort();
      expect(names).toEqual(['UnusedClass', 'unusedAlpha', 'unusedBeta']);
    } finally {
      await close();
    }
  });

  it('returns INVALID_INPUT for an unknown project', async () => {
    const { client, close } = await makeClient(root);
    try {
      const res = await client.callTool({
        name: 'dead_exports',
        arguments: { project: 'no-such-project' },
      });
      expect(res.isError).toBe(true);
      const parsed = parseResult<{ code: string }>(res);
      expect(parsed.code).toBe('INVALID_INPUT');
    } finally {
      await close();
    }
  });

  it('returns unfiltered results when project is omitted', async () => {
    const { client, close } = await makeClient(root);
    try {
      const res = await client.callTool({ name: 'dead_exports', arguments: {} });
      expect(res.isError).toBeFalsy();
      const parsed = parseResult<DeadExportsOutput>(res);
      expect(parsed.project).toBeNull();
      expect(parsed.totalUnused).toBe(3);
    } finally {
      await close();
    }
  });
});
