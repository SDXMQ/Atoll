import { describe, it, expect } from 'vitest';
import {
  computeBaselineHashes,
  mergeConcurrentStates,
} from '../src/storage/stateMerger';
import { AtollNode, AtollState } from '../src/state/types';

function makeNode(id: string, title: string, content = ''): AtollNode {
  return {
    id,
    type: 'memo',
    x: 100,
    y: 100,
    width: 260,
    height: 140,
    title,
    content,
  };
}

function makeBaseState(): AtollState {
  return {
    currentSubcanvasId: null,
    nodes: {
      n1: makeNode('n1', 'Node 1', 'Initial 1'),
      n2: makeNode('n2', 'Node 2', 'Initial 2'),
      n3: makeNode('n3', 'Node 3', 'Initial 3'),
    },
    edges: {
      e1: {
        id: 'e1',
        sourceNodeId: 'n1',
        targetNodeId: 'n2',
        fromNodeId: 'n1',
        toNodeId: 'n2',
        subcanvasId: null,
      },
    },
    stacks: {},
    vault: [makeNode('v1', 'Vault 1', 'Stashed 1')],
    viewport: { x: 10, y: 20, zoom: 1.1 },
    subcanvases: {
      sub1: {
        id: 'sub1',
        parentSubcanvasId: null,
        title: 'Sub 1',
        nodeIds: [],
      },
    },
  };
}

describe('stateMerger - 3-way node-level auto-merge & active-node protection', () => {
  it('merges additions from both devices cleanly without conflict modals', () => {
    const base = makeBaseState();
    const baseline = computeBaselineHashes(base);

    const serverState: AtollState = {
      ...base,
      nodes: {
        ...base.nodes,
        'server-added': {
          ...makeNode('server-added', 'From Mobile', 'Mobile idea'),
          subcanvasId: 'sub1',
        },
      },
    };

    const localState: AtollState = {
      ...base,
      nodes: {
        ...base.nodes,
        'local-added': {
          ...makeNode('local-added', 'From PC', 'PC idea'),
          subcanvasId: 'sub1',
        },
      },
    };

    const { mergedState, changedRelativeToServer } = mergeConcurrentStates({
      baseline,
      serverState,
      localState,
      serverUpdatedAt: 2000,
      localUpdatedAt: 1500,
    });

    expect(changedRelativeToServer).toBe(true);
    expect(mergedState.nodes['server-added']).toBeDefined();
    expect(mergedState.nodes['local-added']).toBeDefined();
    expect(mergedState.subcanvases?.sub1.nodeIds).toContain('server-added');
    expect(mergedState.subcanvases?.sub1.nodeIds).toContain('local-added');
  });

  it('respects deletions relative to baseline and cleans orphaned edges', () => {
    const base = makeBaseState();
    const baseline = computeBaselineHashes(base);

    // Server deleted n2 (and e1 connecting n1->n2), kept n1, n3
    const serverState: AtollState = {
      ...base,
      nodes: {
        n1: base.nodes.n1,
        n3: base.nodes.n3,
      },
      edges: {},
    };

    // Local deleted n3 offline, did not touch n2
    const localState: AtollState = {
      ...base,
      nodes: {
        n1: base.nodes.n1,
        n2: base.nodes.n2,
      },
      edges: base.edges,
    };

    const { mergedState } = mergeConcurrentStates({
      baseline,
      serverState,
      localState,
      serverUpdatedAt: 2000,
      localUpdatedAt: 1500,
    });

    // Both deletions take effect cleanly without resurrecting deleted nodes
    expect(mergedState.nodes.n1).toBeDefined();
    expect(mergedState.nodes.n2).toBeUndefined();
    expect(mergedState.nodes.n3).toBeUndefined();
    expect(mergedState.edges.e1).toBeUndefined();
  });

  it('resolves same-node edits using LWW while protecting actively edited local nodes', () => {
    const base = makeBaseState();
    const baseline = computeBaselineHashes(base);

    const serverState: AtollState = {
      ...base,
      nodes: {
        ...base.nodes,
        n1: makeNode('n1', 'Node 1', 'Server newer text'),
        n2: makeNode('n2', 'Node 2', 'Server edit on active node'),
      },
    };

    const localState: AtollState = {
      ...base,
      nodes: {
        ...base.nodes,
        n1: makeNode('n1', 'Node 1', 'Older local text'),
        n2: makeNode('n2', 'Node 2', 'User is typing here right now!'),
      },
    };

    const { mergedState } = mergeConcurrentStates({
      baseline,
      serverState,
      localState,
      serverUpdatedAt: 5000, // Server is newer overall
      localUpdatedAt: 3000,
      protectedNodeIds: new Set(['n2']),
    });

    // n1 takes server LWW winner, n2 stays protected with user's active local text
    expect(mergedState.nodes.n1.content).toBe('Server newer text');
    expect(mergedState.nodes.n2.content).toBe('User is typing here right now!');
  });
});
