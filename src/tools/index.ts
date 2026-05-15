import type { AnyToolDef } from '../core/define-tool.js';
import { affectedProjectsTool } from './affected-projects.js';

export const tools = [affectedProjectsTool] as const satisfies readonly AnyToolDef[];
