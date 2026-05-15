/**
 * Tarjan's strongly-connected-components algorithm.
 *
 * Returns SCCs of size >= 2 plus single-node SCCs that have a self-edge.
 * Single-node SCCs without a self-edge are dropped — those are not cycles.
 * Components are returned sorted by size descending, ties broken by the
 * smallest node-name in each component (stable ordering for snapshot tests).
 */

export type Adjacency<N extends string> = ReadonlyMap<N, readonly N[]>;

export type Cycle<N extends string> = {
  readonly nodes: readonly N[];
  readonly kind: 'self-loop' | 'multi-node';
};

export function findStronglyConnectedCycles<N extends string>(graph: Adjacency<N>): Cycle<N>[] {
  type Meta = { index: number; lowlink: number; onStack: boolean };
  const meta = new Map<N, Meta>();
  const stack: N[] = [];
  const sccs: N[][] = [];
  let index = 0;

  const nodes = [...graph.keys()];

  function hasSelfLoop(node: N): boolean {
    return (graph.get(node) ?? []).includes(node);
  }

  function strongConnect(v: N): void {
    const work: { v: N; iter: number }[] = [{ v, iter: 0 }];
    meta.set(v, { index, lowlink: index, onStack: true });
    stack.push(v);
    index += 1;

    while (work.length > 0) {
      const frame = work[work.length - 1];
      if (frame === undefined) break;
      const neighbours = graph.get(frame.v) ?? [];

      if (frame.iter < neighbours.length) {
        const w = neighbours[frame.iter];
        frame.iter += 1;
        if (w === undefined) continue;
        const wMeta = meta.get(w);
        if (wMeta === undefined) {
          meta.set(w, { index, lowlink: index, onStack: true });
          stack.push(w);
          index += 1;
          work.push({ v: w, iter: 0 });
        } else if (wMeta.onStack) {
          const vMeta = meta.get(frame.v);
          if (vMeta) vMeta.lowlink = Math.min(vMeta.lowlink, wMeta.index);
        }
      } else {
        const vMeta = meta.get(frame.v);
        if (vMeta && vMeta.lowlink === vMeta.index) {
          const component: N[] = [];
          let w: N | undefined;
          do {
            w = stack.pop();
            if (w === undefined) break;
            const wMeta = meta.get(w);
            if (wMeta) wMeta.onStack = false;
            component.push(w);
          } while (w !== frame.v);
          sccs.push(component);
        }
        work.pop();
        const parent = work[work.length - 1];
        if (parent && vMeta) {
          const pMeta = meta.get(parent.v);
          if (pMeta) pMeta.lowlink = Math.min(pMeta.lowlink, vMeta.lowlink);
        }
      }
    }
  }

  for (const v of nodes) {
    if (!meta.has(v)) strongConnect(v);
  }

  const cycles: Cycle<N>[] = [];
  for (const scc of sccs) {
    if (scc.length > 1) {
      const sorted = [...scc].sort();
      cycles.push({ nodes: sorted, kind: 'multi-node' });
    } else {
      const only = scc[0];
      if (only !== undefined && hasSelfLoop(only)) {
        cycles.push({ nodes: [only], kind: 'self-loop' });
      }
    }
  }

  cycles.sort((a, b) => {
    if (b.nodes.length !== a.nodes.length) return b.nodes.length - a.nodes.length;
    const aFirst = a.nodes[0] ?? '';
    const bFirst = b.nodes[0] ?? '';
    return aFirst.localeCompare(bFirst);
  });

  return cycles;
}
