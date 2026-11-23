import { describe, it, expect } from 'vitest';
import {
  extractChangedDiffState,
  mergeIntoPortalSubcanvas,
} from '../src/storage/portalMerger';
import { MAX_SAFE_DOC_BYTES } from '../src/storage/contentHash';
import { AtollState } from '../src/state/types';

function makeCloudWorkspace(): AtollState {
  return {
    currentSubcanvasId: null,
    nodes: {
      'cloud-1': {
        id: 'cloud-1',
        type: 'memo',
        x: 100,
        y: 80,
        width: 260,
        height: 140,
        title: 'Cloud Root Idea',
        content: 'Existing cloud note',
      },
      'cloud-2': {
        id: 'cloud-2',
        type: 'memo',
        x: 500,
        y: 220,
        width: 300,
        height: 140,
        title: 'Cloud Rightmost',
        content: 'Rightmost card',
      },
    },
    edges: {},
    stacks: {},
    vault: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    subcanvases: {},
  };
}

describe('portalMerger - lossless isolation & diff-only conflict backups', () => {
  it('guest-import remaps all IDs, symbolic links, subcanvases, stacks, and vault without collisions', () => {
    const cloud = makeCloudWorkspace();
    const guest: AtollState = {
      currentSubcanvasId: 'sub-a',
      nodes: {
        // Colliding ID with cloud-1!
        'cloud-1': {
          id: 'cloud-1',
          type: 'memo',
          x: 50,
          y: 50,
          width: 260,
          height: 140,
          title: 'Guest Root Original',
          content: 'Guest content',
          stackId: 'stk-1',
          metadata: {
            childSubcanvasId: 'sub-a',
          },
        },
        'g-link': {
          id: 'g-link',
          type: 'memo',
          x: 50,
          y: 190,
          width: 260,
          height: 140,
          title: 'Symlink Copy',
          isSymbolicLink: true,
          symbolicTargetId: 'cloud-1',
          stackId: 'stk-1',
          subcanvasId: 'sub-a',
        },
        'g-child-implicit': {
          id: 'g-child-implicit',
          type: 'code',
          x: 350,
          y: 100,
          width: 280,
          height: 200,
          title: 'Implicit Subpage Owner',
          subcanvasId: 'sub-b',
        },
      },
      edges: {
        'e-1': {
          id: 'e-1',
          sourceNodeId: 'cloud-1',
          targetNodeId: 'g-link',
          fromNodeId: 'cloud-1',
          toNodeId: 'g-link',
          subcanvasId: null,
        },
      },
      stacks: {
        'stk-1': {
          id: 'stk-1',
          nodeIds: ['cloud-1', 'g-link'],
          x: 50,
          y: 50,
        },
      },
      vault: [
        {
          id: 'v-1',
          type: 'memo',
          x: 0,
          y: 0,
          width: 200,
          height: 100,
          title: 'Guest Vault Note',
        },
      ],
      viewport: { x: 10, y: 10, zoom: 1 },
      subcanvases: {
        'sub-a': {
          id: 'sub-a',
          parentSubcanvasId: null,
          title: 'Guest Sub A',
          nodeIds: ['g-link'],
        },
        'sub-b': {
          id: 'sub-b',
          parentSubcanvasId: 'sub-a',
          title: 'Nested Sub B',
          nodeIds: ['g-child-implicit'],
        },
        'subcanvas-g-child-implicit': {
          id: 'subcanvas-g-child-implicit',
          parentSubcanvasId: 'sub-b',
          title: 'Implicitly Linked Sub',
          nodeIds: [],
        },
      },
    };

    const result = mergeIntoPortalSubcanvas(cloud, guest, {
      mode: 'guest-import',
      now: 1732340000000,
    });

    expect(result.status).toBe('merged');
    if (result.status !== 'merged') return;

    const { mergedState, portalNodeId, containerSubcanvasId, importedNodeCount } = result;
    expect(importedNodeCount).toBe(3);

    // Original cloud nodes remain untouched
    expect(mergedState.nodes['cloud-1'].title).toBe('Cloud Root Idea');
    expect(mergedState.nodes['cloud-2'].title).toBe('Cloud Rightmost');

    // Portal node placed at non-overlapping Bounding Box right of cloud-2 (500 + 300 + 120 = 920), minY = 80
    const portalNode = mergedState.nodes[portalNodeId];
    expect(portalNode).toBeDefined();
    expect(portalNode.x).toBe(920);
    expect(portalNode.y).toBe(80);
    expect(portalNode.subcanvasId).toBeUndefined();
    expect(portalNode.metadata?.childSubcanvasId).toBe(containerSubcanvasId);

    // Container subcanvas exists directly under root
    const containerSub = mergedState.subcanvases?.[containerSubcanvasId];
    expect(containerSub).toBeDefined();
    expect(containerSub?.parentSubcanvasId).toBeNull();
    expect(containerSub?.title).toContain('가져온 생각 조각');

    // Remapped guest nodes & symbolic link target integrity
    const remappedNodes = Object.values(mergedState.nodes).filter(
      (n) => n.id !== 'cloud-1' && n.id !== 'cloud-2' && n.id !== portalNodeId
    );
    expect(remappedNodes).toHaveLength(3);

    const remappedRootGuest = remappedNodes.find((n) => n.title === 'Guest Root Original')!;
    const remappedLink = remappedNodes.find((n) => n.title === 'Symlink Copy')!;
    const remappedImplicit = remappedNodes.find((n) => n.title === 'Implicit Subpage Owner')!;

    expect(remappedRootGuest.subcanvasId).toBe(containerSubcanvasId);
    expect(remappedLink.isSymbolicLink).toBe(true);
    expect(remappedLink.symbolicTargetId).toBe(remappedRootGuest.id);

    // Child subcanvas metadata remapped for both explicit and implicit links
    const explicitChildSubId = remappedRootGuest.metadata?.childSubcanvasId as string;
    expect(explicitChildSubId).toBeDefined();
    expect(mergedState.subcanvases?.[explicitChildSubId]?.parentSubcanvasId).toBe(
      containerSubcanvasId
    );
    expect(remappedLink.subcanvasId).toBe(explicitChildSubId);

    const implicitChildSubId = remappedImplicit.metadata?.childSubcanvasId as string;
    expect(implicitChildSubId).toBeDefined();
    expect(mergedState.subcanvases?.[implicitChildSubId]).toBeDefined();

    // Edge & stack remapped cleanly
    const remappedEdge = Object.values(mergedState.edges)[0];
    expect(remappedEdge.sourceNodeId).toBe(remappedRootGuest.id);
    expect(remappedEdge.targetNodeId).toBe(remappedLink.id);
    expect(remappedEdge.subcanvasId).toBe(containerSubcanvasId);

    const remappedStack = Object.values(mergedState.stacks)[0];
    expect(remappedStack.nodeIds).toEqual([remappedRootGuest.id, remappedLink.id]);
    expect(remappedRootGuest.stackId).toBe(remappedStack.id);

    // Vault item preserved & remapped
    expect(mergedState.vault).toHaveLength(1);
    expect(mergedState.vault[0].title).toBe('Guest Vault Note');
    expect(mergedState.vault[0].id).not.toBe('v-1');
  });

  it('conflict-diff extracts ONLY modified/added nodes (no 1MiB size bomb across 100 unchanged nodes)', () => {
    const cloudNodes: AtollState['nodes'] = {};
    for (let i = 0; i < 100; i++) {
      cloudNodes[`node-${i}`] = {
        id: `node-${i}`,
        type: 'memo',
        x: i * 10,
        y: 100,
        width: 260,
        height: 140,
        title: `Card ${i}`,
        content: 'Shared heavy content '.repeat(10),
      };
    }

    const cloud: AtollState = {
      currentSubcanvasId: null,
      nodes: cloudNodes,
      edges: {},
      stacks: {},
      vault: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      subcanvases: {},
    };

    const local: AtollState = {
      ...cloud,
      nodes: {
        ...cloudNodes,
        'node-42': {
          ...cloudNodes['node-42'],
          content: 'Modified offline on laptop!',
        },
        'node-new': {
          id: 'node-new',
          type: 'memo',
          x: 200,
          y: 300,
          width: 260,
          height: 140,
          title: 'Added offline',
          content: 'Brand new idea',
        },
      },
    };

    const diffOnly = extractChangedDiffState(cloud, local);
    expect(Object.keys(diffOnly.nodes)).toEqual(['node-42', 'node-new']);

    const merged = mergeIntoPortalSubcanvas(cloud, local, {
      mode: 'conflict-diff',
      now: 1732341111111,
    });

    expect(merged.status).toBe('merged');
    if (merged.status !== 'merged') return;

    // 100 original cloud nodes + 2 diff backup nodes + 1 portal node = 103 (NOT 202!)
    expect(merged.importedNodeCount).toBe(2);
    expect(Object.keys(merged.mergedState.nodes)).toHaveLength(103);
    expect(merged.mergedState.nodes[merged.portalNodeId].title).toContain('동기화 충돌 백업');
  });

  it('conflict-diff detects custom top-level field changes and position-only fallback', () => {
    const cloud: AtollState = makeCloudWorkspace();
    const localMoved: AtollState = {
      ...cloud,
      nodes: {
        ...cloud.nodes,
        'cloud-1': {
          ...cloud.nodes['cloud-1'],
          x: 999,
          y: 777,
        },
      },
    };

    const movedDiff = extractChangedDiffState(cloud, localMoved);
    expect(Object.keys(movedDiff.nodes)).toEqual(['cloud-1']);

    const localCustomField: AtollState = {
      ...cloud,
      nodes: {
        ...cloud.nodes,
        'cloud-1': {
          ...cloud.nodes['cloud-1'],
          // @ts-expect-error simulating extra top-level property
          mediaUrl: 'https://example.com/pic.png',
        },
      },
    };
    const customDiff = extractChangedDiffState(cloud, localCustomField);
    expect(Object.keys(customDiff.nodes)).toEqual(['cloud-1']);
  });

  it('returns oversize status when merged payload exceeds 900KB guardrail', () => {
    const cloud = makeCloudWorkspace();
    const hugeGuest: AtollState = {
      currentSubcanvasId: null,
      nodes: {
        'huge-1': {
          id: 'huge-1',
          type: 'memo',
          x: 0,
          y: 0,
          width: 260,
          height: 140,
          title: 'Huge Node',
          content: 'A'.repeat(MAX_SAFE_DOC_BYTES + 10_000),
        },
      },
      edges: {},
      stacks: {},
      vault: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      subcanvases: {},
    };

    const res = mergeIntoPortalSubcanvas(cloud, hugeGuest, { mode: 'guest-import' });
    expect(res.status).toBe('oversize');
    if (res.status !== 'oversize') return;
    expect(res.estimatedBytes).toBeGreaterThan(MAX_SAFE_DOC_BYTES);
    expect(res.cloudState).toBe(cloud);
    expect(res.backupJson).toContain('Huge Node');
  });
});
