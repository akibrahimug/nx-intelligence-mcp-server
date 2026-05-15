import type { AnyToolDef } from '../core/define-tool.js';
import { affectedProjectsTool } from './affected-projects.js';
import { circularDepsTool } from './circular-deps.js';
import { moduleBoundariesTool } from './module-boundaries.js';

export const tools = [
  affectedProjectsTool,
  circularDepsTool,
  moduleBoundariesTool,
] as const satisfies readonly AnyToolDef[];
