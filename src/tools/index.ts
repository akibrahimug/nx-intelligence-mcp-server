import type { AnyToolDef } from '../core/define-tool.js';
import { affectedProjectsTool } from './affected-projects.js';
import { circularDepsTool } from './circular-deps.js';
import { deadExportsTool } from './dead-exports.js';
import { findOwnersTool } from './find-owners.js';
import { moduleBoundariesTool } from './module-boundaries.js';

export const tools = [
  affectedProjectsTool,
  circularDepsTool,
  moduleBoundariesTool,
  findOwnersTool,
  deadExportsTool,
] as const satisfies readonly AnyToolDef[];
