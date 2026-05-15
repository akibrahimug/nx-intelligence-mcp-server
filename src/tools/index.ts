import type { AnyToolDef } from '../core/define-tool.js';
import { helloTool } from './hello.js';

export const tools = [helloTool] as const satisfies readonly AnyToolDef[];
