import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { AnyToolDef, ToolContext } from './core/define-tool.js';

export type BuildServerOptions = {
  readonly name: string;
  readonly version: string;
  readonly tools: readonly AnyToolDef[];
  readonly ctx: ToolContext;
};

export function buildServer(opts: BuildServerOptions): McpServer {
  const server = new McpServer({ name: opts.name, version: opts.version });

  for (const tool of opts.tools) {
    server.registerTool(
      tool.name,
      { description: tool.description, inputSchema: tool.inputSchema },
      async (input: Record<string, unknown>) => {
        const result = await tool.handler(input as never, opts.ctx);
        if (result.ok) {
          return {
            content: [{ type: 'text', text: JSON.stringify(result.value, null, 2) }],
          };
        }
        return {
          content: [{ type: 'text', text: JSON.stringify(result.error, null, 2) }],
          isError: true,
        };
      },
    );
  }

  return server;
}
