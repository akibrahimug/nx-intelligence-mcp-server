import { afterEach, describe, expect, it } from 'vitest';
import { getProjectGraph, invalidate } from '../../src/core/nx-workspace.js';
import { loadFixture } from '../helpers/fixture.js';

describe('nx-workspace: clean fixture', () => {
  const root = loadFixture('clean');

  afterEach(() => {
    invalidate(root);
  });

  it('loads the project graph and returns the three expected projects', async () => {
    const result = await getProjectGraph(root);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const names = Object.keys(result.value.nodes).sort();
    expect(names).toEqual(['shell', 'ui', 'utils']);
  });

  it('represents the implicit dependencies as graph edges', async () => {
    const result = await getProjectGraph(root);
    if (!result.ok) throw new Error(result.error.message);

    const targetsOf = (project: string): string[] =>
      (result.value.dependencies[project] ?? []).map((d) => d.target).sort();

    expect(targetsOf('shell')).toEqual(['ui', 'utils']);
    expect(targetsOf('ui')).toEqual(['utils']);
    expect(targetsOf('utils')).toEqual([]);
  });

  it('caches the graph across repeated calls', async () => {
    const first = await getProjectGraph(root);
    const second = await getProjectGraph(root);
    if (!first.ok || !second.ok) throw new Error('expected ok results');
    expect(second.value).toBe(first.value);
  });
});
