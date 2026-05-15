import type { AnyToolDef } from '../core/define-tool.js';
import { affectedProjectsTool } from './affected-projects.js';
import { circularDepsTool } from './circular-deps.js';

export const tools = [
  affectedProjectsTool,
  circularDepsTool,
] as const satisfies readonly AnyToolDef[];
