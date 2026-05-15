import { tmpdir } from 'node:os';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import { workspacePath } from '../../src/core/brands.js';
import { buildServer } from '../../src/server.js';
import { tools } from '../../src/tools/index.js';

async function makeLinkedPair() {
  const wsResult = workspacePath(tmpdir());
  if (!wsResult.ok) throw new Error(`tmpdir invalid: ${wsResult.error.message}`);

  const server = buildServer({
    name: 'nx-intelligence-mcp-test',
    version: '0.0.0',
    tools,
    ctx: { workspaceRoot: wsResult.value },
  });
  const client = new Client({ name: 'test-client', version: '0.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return { server, client };
}

describe('MCP server integration', () => {
  it('lists the hello tool', async () => {
    const { client, server } = await makeLinkedPair();
    try {
      const result = await client.listTools();
      expect(result.tools.map((t) => t.name)).toContain('hello');
      const hello = result.tools.find((t) => t.name === 'hello');
      expect(hello?.description).toMatch(/inference/i);
    } finally {
      await server.close();
    }
  });

  it('calls hello and returns a greeting', async () => {
    const { client, server } = await makeLinkedPair();
    try {
      const res = await client.callTool({
        name: 'hello',
        arguments: { name: 'Kasoma' },
      });
      expect(res.isError).toBeFalsy();
      const content = res.content as Array<{ type: string; text: string }>;
      expect(content[0]?.type).toBe('text');
      const parsed = JSON.parse(content[0]?.text ?? '{}') as { greeting: string };
      expect(parsed.greeting).toBe('Hello, Kasoma!');
    } finally {
      await server.close();
    }
  });

  it('shouts when loud is true', async () => {
    const { client, server } = await makeLinkedPair();
    try {
      const res = await client.callTool({
        name: 'hello',
        arguments: { name: 'Kasoma', loud: true },
      });
      const content = res.content as Array<{ type: string; text: string }>;
      const parsed = JSON.parse(content[0]?.text ?? '{}') as { greeting: string };
      expect(parsed.greeting).toBe('HELLO, KASOMA!');
    } finally {
      await server.close();
    }
  });

  it('returns an error result for invalid input', async () => {
    const { client, server } = await makeLinkedPair();
    try {
      const res = await client.callTool({
        name: 'hello',
        arguments: { name: '' },
      });
      expect(res.isError).toBeTruthy();
    } finally {
      await server.close();
    }
  });
});
