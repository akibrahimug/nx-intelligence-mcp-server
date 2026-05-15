import type { z } from 'zod';
import type { WorkspacePath } from './brands.js';
import type { Result, ToolError } from './result.js';

export type ToolContext = {
  readonly workspaceRoot: WorkspacePath;
};

export type ZodRawShape = Record<string, z.ZodType>;

export type InputOf<S extends ZodRawShape> = z.infer<z.ZodObject<S>>;

export type ToolDef<S extends ZodRawShape, TOut> = {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: S;
  handler(input: InputOf<S>, ctx: ToolContext): Promise<Result<TOut, ToolError>>;
};

export function defineTool<S extends ZodRawShape, TOut>(def: ToolDef<S, TOut>): ToolDef<S, TOut> {
  return def;
}

export type AnyToolDef = {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: ZodRawShape;
  handler(input: unknown, ctx: ToolContext): Promise<Result<unknown, ToolError>>;
};
