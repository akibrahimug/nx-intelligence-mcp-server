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

describe('module_boundaries', () => {
  const boundaryRoot = loadFixture('boundary-violation');

  afterEach(() => {
    invalidate(boundaryRoot);
  });

  it('reports the public-consumer -> private-thing violation', async () => {
    const { client, close } = await makeClient(boundaryRoot);
    try {
      const res = await client.callTool({
        name: 'module_boundaries',
        arguments: { project: 'public-consumer' },
      });
      expect(res.isError).toBeFalsy();
      const parsed = parseResult<{
        project: string;
        tags: string[];
        violations: Array<{ from: string; to: string; reason: string }>;
        ok: boolean;
        configFile: string;
      }>(res);
      expect(parsed.project).toBe('public-consumer');
      expect(parsed.tags).toEqual(['scope:public']);
      expect(parsed.ok).toBe(false);
      expect(parsed.violations).toHaveLength(1);
      expect(parsed.violations[0]?.from).toBe('public-consumer');
      expect(parsed.violations[0]?.to).toBe('private-thing');
      expect(parsed.violations[0]?.reason).toMatch(/onlyDependOnLibsWithTags/);
      expect(parsed.configFile).toBe('.eslintrc.json');
    } finally {
      await close();
    }
  });

  it('reports no violations for private-thing (no deps)', async () => {
    const { client, close } = await makeClient(boundaryRoot);
    try {
      const res = await client.callTool({
        name: 'module_boundaries',
        arguments: { project: 'private-thing' },
      });
      expect(res.isError).toBeFalsy();
      const parsed = parseResult<{ ok: boolean; violations: unknown[] }>(res);
      expect(parsed.ok).toBe(true);
      expect(parsed.violations).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it('returns INVALID_INPUT for an unknown project', async () => {
    const { client, close } = await makeClient(boundaryRoot);
    try {
      const res = await client.callTool({
        name: 'module_boundaries',
        arguments: { project: 'no-such-project' },
      });
      expect(res.isError).toBe(true);
      const parsed = parseResult<{ code: string }>(res);
      expect(parsed.code).toBe('INVALID_INPUT');
    } finally {
      await close();
    }
  });
});
