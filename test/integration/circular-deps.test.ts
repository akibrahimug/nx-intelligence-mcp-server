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

describe('circular_deps', () => {
  const hasCycleRoot = loadFixture('has-cycle');
  const cleanRoot = loadFixture('clean');

  afterEach(() => {
    invalidate(hasCycleRoot);
    invalidate(cleanRoot);
  });

  it('reports the proj-a/b/c cycle on has-cycle fixture', async () => {
    const { client, close } = await makeClient(hasCycleRoot);
    try {
      const res = await client.callTool({ name: 'circular_deps', arguments: {} });
      expect(res.isError).toBeFalsy();
      const content = res.content as Array<{ type: string; text: string }>;
      const parsed = JSON.parse(content[0]?.text ?? '{}') as {
        cycles: Array<{ kind: string; projects: string[] }>;
        count: number;
      };
      expect(parsed.count).toBe(1);
      expect(parsed.cycles[0]?.kind).toBe('multi-node');
      expect(parsed.cycles[0]?.projects).toEqual(['proj-a', 'proj-b', 'proj-c']);
    } finally {
      await close();
    }
  });

  it('reports no cycles on clean fixture', async () => {
    const { client, close } = await makeClient(cleanRoot);
    try {
      const res = await client.callTool({ name: 'circular_deps', arguments: {} });
      expect(res.isError).toBeFalsy();
      const content = res.content as Array<{ type: string; text: string }>;
      const parsed = JSON.parse(content[0]?.text ?? '{}') as { count: number };
      expect(parsed.count).toBe(0);
    } finally {
      await close();
    }
  });
});
