import { execSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { WorkspacePath } from '../../src/core/brands.js';
import { workspacePath } from '../../src/core/brands.js';
import { buildServer } from '../../src/server.js';
import { tools } from '../../src/tools/index.js';
import { loadFixture } from '../helpers/fixture.js';

function gitInit(dir: string): void {
  const env = { ...process.env, GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 't@e.st' };
  const author = ['-c', 'user.email=t@e.st', '-c', 'user.name=test'];
  execSync(`git init -q`, { cwd: dir, env });
  execSync(`git ${author.join(' ')} add -A`, { cwd: dir, env });
  execSync(`git ${author.join(' ')} commit -q -m init`, { cwd: dir, env });
}

function commitChange(dir: string, filePath: string, content: string): void {
  writeFileSync(join(dir, filePath), content);
  const author = '-c user.email=t@e.st -c user.name=test';
  execSync(`git ${author} add -A`, { cwd: dir });
  execSync(`git ${author} commit -q -m change`, { cwd: dir });
}

async function makeClient(
  root: WorkspacePath,
): Promise<{ client: Client; close: () => Promise<void> }> {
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

describe('MCP server: tools/list', () => {
  it('surfaces affected_projects', async () => {
    const wsResult = workspacePath(tmpdir());
    if (!wsResult.ok) throw new Error(wsResult.error.message);
    const { client, close } = await makeClient(wsResult.value);
    try {
      const result = await client.listTools();
      const names = result.tools.map((t) => t.name);
      expect(names).toContain('affected_projects');
    } finally {
      await close();
    }
  });
});

describe('affected_projects: against seeded clean fixture', () => {
  let tmp: string;
  let workspace: WorkspacePath;

  beforeAll(() => {
    tmp = mkdtempSync(join(tmpdir(), 'nx-mcp-affected-'));
    cpSync(loadFixture('clean'), tmp, { recursive: true });
    gitInit(tmp);
    commitChange(tmp, 'libs/utils/src/_change.ts', `// changed at ${Date.now()}\n`);
    const r = workspacePath(tmp);
    if (!r.ok) throw new Error(r.error.message);
    workspace = r.value;
  });

  afterAll(() => {
    rmSync(tmp, { recursive: true, force: true });
  });

  it('reports all three projects affected when utils changes', async () => {
    const { client, close } = await makeClient(workspace);
    try {
      const res = await client.callTool({
        name: 'affected_projects',
        arguments: { since: 'HEAD~1' },
      });
      expect(res.isError).toBeFalsy();
      const content = res.content as Array<{ type: string; text: string }>;
      const parsed = JSON.parse(content[0]?.text ?? '{}') as {
        projects: string[];
        count: number;
      };
      expect(parsed.projects).toEqual(['shell', 'ui', 'utils']);
      expect(parsed.count).toBe(3);
    } finally {
      await close();
    }
  });

  it('returns an empty list when comparing HEAD to itself', async () => {
    const { client, close } = await makeClient(workspace);
    try {
      const res = await client.callTool({
        name: 'affected_projects',
        arguments: { since: 'HEAD', head: 'HEAD' },
      });
      expect(res.isError).toBeFalsy();
      const content = res.content as Array<{ type: string; text: string }>;
      const parsed = JSON.parse(content[0]?.text ?? '{}') as { count: number };
      expect(parsed.count).toBe(0);
    } finally {
      await close();
    }
  });

  it('returns the induced subgraph when format=graph', async () => {
    const { client, close } = await makeClient(workspace);
    try {
      const res = await client.callTool({
        name: 'affected_projects',
        arguments: { since: 'HEAD~1', format: 'graph' },
      });
      expect(res.isError).toBeFalsy();
      const content = res.content as Array<{ type: string; text: string }>;
      const parsed = JSON.parse(content[0]?.text ?? '{}') as {
        format: string;
        nodes: Array<{ name: string; tags: string[] }>;
        edges: Array<{ from: string; to: string }>;
        count: number;
      };
      expect(parsed.format).toBe('graph');
      expect(parsed.count).toBe(3);
      expect(parsed.nodes.map((n) => n.name).sort()).toEqual(['shell', 'ui', 'utils']);
      // edges should be deterministic and only between affected projects
      expect(parsed.edges).toEqual([
        { from: 'shell', to: 'ui' },
        { from: 'shell', to: 'utils' },
        { from: 'ui', to: 'utils' },
      ]);
    } finally {
      await close();
    }
  });

  it('surfaces a GIT_ERROR for an unknown ref', async () => {
    const { client, close } = await makeClient(workspace);
    try {
      const res = await client.callTool({
        name: 'affected_projects',
        arguments: { since: 'nonexistent-ref-xyz' },
      });
      expect(res.isError).toBe(true);
      const content = res.content as Array<{ type: string; text: string }>;
      const parsed = JSON.parse(content[0]?.text ?? '{}') as { code: string };
      expect(parsed.code).toBe('GIT_ERROR');
    } finally {
      await close();
    }
  });
});
