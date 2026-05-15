import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { WorkspacePath } from '../../src/core/brands.js';
import { workspacePath } from '../../src/core/brands.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixturesRoot = resolve(here, '../../fixtures');

export function loadFixture(
  name: 'clean' | 'has-cycle' | 'boundary-violation' | 'has-dead-exports',
): WorkspacePath {
  const path = resolve(fixturesRoot, name);
  const result = workspacePath(path);
  if (!result.ok) {
    throw new Error(`fixture ${name} not found at ${path}: ${result.error.message}`);
  }
  return result.value;
}
