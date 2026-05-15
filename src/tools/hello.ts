import { z } from 'zod';
import { defineTool } from '../core/define-tool.js';
import { ok } from '../core/result.js';

export const helloTool = defineTool({
  name: 'hello',
  description: 'Throwaway tool that exercises type inference end-to-end. Returns a greeting.',
  inputSchema: {
    name: z.string().min(1).describe('Who to greet'),
    loud: z.boolean().optional().describe('If true, shout the greeting'),
  },
  handler: async (input) => {
    const greeting = `Hello, ${input.name}!`;
    return ok({ greeting: input.loud ? greeting.toUpperCase() : greeting });
  },
});
