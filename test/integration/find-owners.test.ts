import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type WorkspacePath, workspacePath } from '../../src/core/brands.js';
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

type FindOwnersOutput = {
  path: string;
  project: string | null;
  projectOwners: string[];
  codeowners: string[];
  codeownersSource: string | null;
};

describe('find_owners', () => {
  let tmp: string;
  let workspace: WorkspacePath;

  beforeAll(() => {
    tmp = mkdtempSync(join(tmpdir(), 'nx-mcp-owners-'));
    cpSync(loadFixture('clean'), tmp, { recursive: true });

    // Tag projects with owner:* and add a CODEOWNERS file
    mkdirSync(join(tmp, '.github'), { recursive: true });
    writeFileSync(
      join(tmp, '.github/CODEOWNERS'),
      [
        '*                    @platform',
        '/libs/utils/         @utils-team',
        '/apps/shell/         @shell-team @platform',
        '',
      ].join('\n'),
    );

    writeFileSync(
      join(tmp, 'libs/utils/project.json'),
      JSON.stringify(
        {
          name: 'utils',
          sourceRoot: 'libs/utils/src',
          projectType: 'library',
          tags: ['scope:shared', 'type:util', 'owner:utils-team'],
        },
        null,
        2,
      ),
    );

    const r = workspacePath(tmp);
    if (!r.ok) throw new Error(r.error.message);
    workspace = r.value;
  });

  afterAll(() => {
    rmSync(tmp, { recursive: true, force: true });
  });

  it('returns the most-specific CODEOWNERS match and resolves the owning project', async () => {
    const { client, close } = await makeClient(workspace);
    try {
      const res = await client.callTool({
        name: 'find_owners',
        arguments: { path: 'libs/utils/src/index.ts' },
      });
      expect(res.isError).toBeFalsy();
      const parsed = parseResult<FindOwnersOutput>(res);
      expect(parsed.project).toBe('utils');
      expect(parsed.projectOwners).toEqual(['utils-team']);
      expect(parsed.codeowners).toEqual(['@utils-team']);
      expect(parsed.codeownersSource).toBe('.github/CODEOWNERS');
    } finally {
      await close();
    }
  });

  it('falls back to the @platform wildcard for unowned paths', async () => {
    const { client, close } = await makeClient(workspace);
    try {
      const res = await client.callTool({
        name: 'find_owners',
        arguments: { path: 'libs/ui/src/index.ts' },
      });
      const parsed = parseResult<FindOwnersOutput>(res);
      expect(parsed.codeowners).toEqual(['@platform']);
      expect(parsed.project).toBe('ui');
    } finally {
      await close();
    }
  });

  it('returns no project for a path outside any project', async () => {
    const { client, close } = await makeClient(workspace);
    try {
      const res = await client.callTool({
        name: 'find_owners',
        arguments: { path: 'README.md' },
      });
      const parsed = parseResult<FindOwnersOutput>(res);
      expect(parsed.project).toBeNull();
      expect(parsed.codeowners).toEqual(['@platform']);
    } finally {
      await close();
    }
  });

  it('returns multiple owners when the matched line has them', async () => {
    const { client, close } = await makeClient(workspace);
    try {
      const res = await client.callTool({
        name: 'find_owners',
        arguments: { path: 'apps/shell/src/main.ts' },
      });
      const parsed = parseResult<FindOwnersOutput>(res);
      expect(parsed.codeowners).toEqual(['@shell-team', '@platform']);
      expect(parsed.project).toBe('shell');
    } finally {
      await close();
    }
  });
});
