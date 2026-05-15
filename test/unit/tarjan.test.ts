import { describe, expect, it } from 'vitest';
import { findStronglyConnectedCycles } from '../../src/core/tarjan.js';

function graph(edges: ReadonlyArray<readonly [string, readonly string[]]>): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const [k, v] of edges) m.set(k, [...v]);
  return m;
}

describe('findStronglyConnectedCycles', () => {
  it('returns nothing for an empty graph', () => {
    expect(findStronglyConnectedCycles(new Map())).toEqual([]);
  });

  it('returns nothing for a linear DAG', () => {
    const g = graph([
      ['a', ['b']],
      ['b', ['c']],
      ['c', []],
    ]);
    expect(findStronglyConnectedCycles(g)).toEqual([]);
  });

  it('detects a simple 3-node cycle', () => {
    const g = graph([
      ['a', ['b']],
      ['b', ['c']],
      ['c', ['a']],
    ]);
    const cycles = findStronglyConnectedCycles(g);
    expect(cycles).toHaveLength(1);
    expect(cycles[0]?.kind).toBe('multi-node');
    expect(cycles[0]?.nodes).toEqual(['a', 'b', 'c']);
  });

  it('detects a self-loop', () => {
    const g = graph([
      ['a', ['a']],
      ['b', []],
    ]);
    const cycles = findStronglyConnectedCycles(g);
    expect(cycles).toHaveLength(1);
    expect(cycles[0]).toEqual({ kind: 'self-loop', nodes: ['a'] });
  });

  it('drops single-node SCCs without self-edges', () => {
    const g = graph([
      ['a', ['b']],
      ['b', []],
    ]);
    expect(findStronglyConnectedCycles(g)).toEqual([]);
  });

  it('returns multiple cycles sorted by size desc, ties by alpha', () => {
    const g = graph([
      // 2-node cycle: x <-> y
      ['x', ['y']],
      ['y', ['x']],
      // 3-node cycle: a -> b -> c -> a
      ['a', ['b']],
      ['b', ['c']],
      ['c', ['a']],
      // 2-node cycle: m <-> n
      ['m', ['n']],
      ['n', ['m']],
    ]);
    const cycles = findStronglyConnectedCycles(g);
    expect(cycles.map((c) => c.nodes.length)).toEqual([3, 2, 2]);
    expect(cycles[0]?.nodes).toEqual(['a', 'b', 'c']);
    // ties broken alphabetically: m comes before x
    expect(cycles[1]?.nodes).toEqual(['m', 'n']);
    expect(cycles[2]?.nodes).toEqual(['x', 'y']);
  });

  it('handles a DAG-with-back-edge (one SCC, one tail)', () => {
    const g = graph([
      ['a', ['b']],
      ['b', ['c']],
      ['c', ['a', 'd']], // c -> a forms a cycle; c -> d is a tail
      ['d', []],
    ]);
    const cycles = findStronglyConnectedCycles(g);
    expect(cycles).toHaveLength(1);
    expect(cycles[0]?.nodes).toEqual(['a', 'b', 'c']);
  });

  it('handles disconnected components', () => {
    const g = graph([
      ['a', ['b']],
      ['b', ['a']],
      ['x', ['y']],
      ['y', []],
    ]);
    const cycles = findStronglyConnectedCycles(g);
    expect(cycles).toHaveLength(1);
    expect(cycles[0]?.nodes).toEqual(['a', 'b']);
  });

  it('does not loop forever on a long chain (iterative, not recursive)', () => {
    const n = 5000;
    const edges: Array<[string, string[]]> = [];
    for (let i = 0; i < n - 1; i++) edges.push([`n${i}`, [`n${i + 1}`]]);
    edges.push([`n${n - 1}`, []]);
    expect(findStronglyConnectedCycles(graph(edges))).toEqual([]);
  });
});
