import { describe, it, expect } from 'vitest';
import { mergeGuestIntoCloudPortal } from '../src/storage/portalMerger';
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

describe('portalMerger - pre-login guest workspace portal isolation', () => {
  it('remaps all guest IDs, symbolic links, subcanvases, stacks, and vault without collisions', () => {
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

    const result = mergeGuestIntoCloudPortal(cloud, guest, {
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

    const containerSub = mergedState.subcanvases?.[containerSubcanvasId];
    expect(containerSub).toBeDefined();
    expect(containerSub?.parentSubcanvasId).toBeNull();
    expect(containerSub?.title).toContain('가져온 생각 조각');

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

    const explicitChildSubId = remappedRootGuest.metadata?.childSubcanvasId as string;
    expect(explicitChildSubId).toBeDefined();
    expect(mergedState.subcanvases?.[explicitChildSubId]?.parentSubcanvasId).toBe(
      containerSubcanvasId
    );
    expect(remappedLink.subcanvasId).toBe(explicitChildSubId);

    const implicitChildSubId = remappedImplicit.metadata?.childSubcanvasId as string;
    expect(implicitChildSubId).toBeDefined();
    expect(mergedState.subcanvases?.[implicitChildSubId]).toBeDefined();

    const remappedEdge = Object.values(mergedState.edges)[0];
    expect(remappedEdge.sourceNodeId).toBe(remappedRootGuest.id);
    expect(remappedEdge.targetNodeId).toBe(remappedLink.id);
    expect(remappedEdge.subcanvasId).toBe(containerSubcanvasId);

    const remappedStack = Object.values(mergedState.stacks)[0];
    expect(remappedStack.nodeIds).toEqual([remappedRootGuest.id, remappedLink.id]);
    expect(remappedRootGuest.stackId).toBe(remappedStack.id);

    expect(mergedState.vault).toHaveLength(1);
    expect(mergedState.vault[0].title).toBe('Guest Vault Note');
    expect(mergedState.vault[0].id).not.toBe('v-1');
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

    const res = mergeGuestIntoCloudPortal(cloud, hugeGuest);
    expect(res.status).toBe('oversize');
    if (res.status !== 'oversize') return;
    expect(res.estimatedBytes).toBeGreaterThan(MAX_SAFE_DOC_BYTES);
    expect(res.cloudState).toBe(cloud);
    expect(res.backupJson).toContain('Huge Node');
  });
});
