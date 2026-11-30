import { describe, it, expect } from 'vitest';
import {
  deduplicateRecursivePortals,
  mergeGuestIntoCloudPortal,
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

  it('supports payloads >900KB via server-side sharding while enforcing explicit maxBytes limits', () => {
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

    const mergedRes = mergeGuestIntoCloudPortal(cloud, hugeGuest);
    expect(mergedRes.status).toBe('merged');
    if (mergedRes.status !== 'merged') return;
    expect(mergedRes.estimatedBytes).toBeGreaterThan(MAX_SAFE_DOC_BYTES);

    const limitedRes = mergeGuestIntoCloudPortal(cloud, hugeGuest, {
      maxBytes: MAX_SAFE_DOC_BYTES,
    });
    expect(limitedRes.status).toBe('oversize');
    if (limitedRes.status !== 'oversize') return;
    expect(limitedRes.estimatedBytes).toBeGreaterThan(MAX_SAFE_DOC_BYTES);
    expect(limitedRes.cloudState).toBe(cloud);
    expect(limitedRes.backupJson).toContain('Huge Node');
  });

  it('returns no-diff when guestState matches cloudState or only contains already-synced cloud/portal items', () => {
    const cloud: AtollState = {
      ...makeCloudWorkspace(),
      nodes: {
        ...makeCloudWorkspace().nodes,
        'portal-mig_abc1_1111': {
          id: 'portal-mig_abc1_1111',
          type: 'memo',
          x: 800,
          y: 80,
          width: 280,
          height: 148,
          title: '📦 가져온 생각 조각',
          metadata: {
            isImportedPortal: true,
            childSubcanvasId: 'subcanvas-mig_abc1_1111-root',
          },
        },
        'mig_abc1_1111_n1': {
          id: 'mig_abc1_1111_n1',
          type: 'memo',
          x: 100,
          y: 100,
          width: 260,
          height: 140,
          title: 'Old Imported Note',
          subcanvasId: 'subcanvas-mig_abc1_1111-root',
        },
      },
      subcanvases: {
        'subcanvas-mig_abc1_1111-root': {
          id: 'subcanvas-mig_abc1_1111-root',
          parentSubcanvasId: null,
          title: '가져온 생각 조각',
          nodeIds: ['mig_abc1_1111_n1'],
        },
      },
    };

    // Exact same state (only viewport differs) -> no-diff
    const sameContentGuest: AtollState = {
      ...cloud,
      viewport: { x: 999, y: -400, zoom: 1.5 },
    };
    expect(mergeGuestIntoCloudPortal(cloud, sameContentGuest).status).toBe('no-diff');

    // Guest has cloud nodes + portal + only ONE genuinely new note -> imports ONLY the new note!
    const partialNewGuest: AtollState = {
      ...cloud,
      nodes: {
        ...cloud.nodes,
        'brand-new-guest-note': {
          id: 'brand-new-guest-note',
          type: 'memo',
          x: 20,
          y: 20,
          width: 260,
          height: 140,
          title: 'Only New Note',
          content: 'Created offline',
        },
      },
    };
    const mergedPartial = mergeGuestIntoCloudPortal(cloud, partialNewGuest);
    expect(mergedPartial.status).toBe('merged');
    if (mergedPartial.status !== 'merged') return;
    expect(mergedPartial.importedNodeCount).toBe(1);
    const importedNotes = Object.values(mergedPartial.mergedState.nodes).filter(
      (n) => n.subcanvasId === mergedPartial.containerSubcanvasId
    );
    expect(importedNotes).toHaveLength(1);
    expect(importedNotes[0].title).toBe('Only New Note');
  });

  it('deduplicateRecursivePortals cleans nested mig_* clones and orphaned portal subcanvases while preserving active portals, regular subcanvases, and external symlinks', () => {
    const bloatedState: AtollState = {
      currentSubcanvasId: 'user-sub',
      nodes: {
        'root-note': {
          id: 'root-note',
          type: 'memo',
          x: 0,
          y: 0,
          width: 260,
          height: 140,
          title: 'Root Note',
          metadata: { childSubcanvasId: 'user-sub' },
        },
        'user-sub-note': {
          id: 'user-sub-note',
          type: 'memo',
          x: 50,
          y: 50,
          width: 260,
          height: 140,
          title: 'User Sub Note',
          subcanvasId: 'user-sub',
        },
        'portal-mig_live_1111': {
          id: 'portal-mig_live_1111',
          type: 'memo',
          x: 400,
          y: 0,
          width: 280,
          height: 148,
          title: '📦 Active Portal',
          metadata: {
            isImportedPortal: true,
            childSubcanvasId: 'subcanvas-mig_live_1111-root',
          },
        },
        'mig_live_1111_block-1': {
          id: 'mig_live_1111_block-1',
          type: 'memo',
          x: 10,
          y: 10,
          width: 260,
          height: 140,
          title: 'Live Portal Child',
          subcanvasId: 'subcanvas-mig_live_1111-root',
        },
        // Recursive nested clone (depth 2) inside active portal -> must be removed
        'mig_live_1111_portal-mig_old_0000': {
          id: 'mig_live_1111_portal-mig_old_0000',
          type: 'memo',
          x: 300,
          y: 10,
          width: 280,
          height: 148,
          title: '📦 Nested Old Portal',
          subcanvasId: 'subcanvas-mig_live_1111-root',
          metadata: {
            isImportedPortal: true,
            childSubcanvasId: 'mig_live_1111_subcanvas-mig_old_0000-root',
          },
        },
        'mig_live_1111_mig_old_0000_block-x': {
          id: 'mig_live_1111_mig_old_0000_block-x',
          type: 'memo',
          x: 0,
          y: 0,
          width: 260,
          height: 140,
          title: 'Deep Clone',
          content: 'Deep content',
          subcanvasId: 'mig_live_1111_subcanvas-mig_old_0000-root',
        },
        // Orphaned node inside deleted portal subcanvas
        'mig_deleted_9999_orphan': {
          id: 'mig_deleted_9999_orphan',
          type: 'memo',
          x: 0,
          y: 0,
          width: 260,
          height: 140,
          title: 'Orphaned Target',
          content: 'Preserved for symlink',
          subcanvasId: 'subcanvas-mig_deleted_9999-root',
        },
        // Surviving external symlink pointing to orphaned target -> must promote
        'external-symlink': {
          id: 'external-symlink',
          type: 'memo',
          x: 100,
          y: 200,
          width: 260,
          height: 140,
          title: 'Stale title',
          isSymbolicLink: true,
          symbolicTargetId: 'mig_deleted_9999_orphan',
          subcanvasId: 'user-sub',
        },
      },
      edges: {
        'edge-deep': {
          id: 'edge-deep',
          sourceNodeId: 'mig_live_1111_block-1',
          targetNodeId: 'mig_live_1111_portal-mig_old_0000',
          subcanvasId: 'subcanvas-mig_live_1111-root',
        },
      },
      stacks: {},
      vault: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      subcanvases: {
        'user-sub': {
          id: 'user-sub',
          parentSubcanvasId: null,
          title: 'User Regular Subcanvas',
          nodeIds: ['user-sub-note', 'external-symlink'],
        },
        'subcanvas-mig_live_1111-root': {
          id: 'subcanvas-mig_live_1111-root',
          parentSubcanvasId: null,
          title: 'Active Portal',
          nodeIds: ['mig_live_1111_block-1', 'mig_live_1111_portal-mig_old_0000'],
        },
        'mig_live_1111_subcanvas-mig_old_0000-root': {
          id: 'mig_live_1111_subcanvas-mig_old_0000-root',
          parentSubcanvasId: 'subcanvas-mig_live_1111-root',
          title: 'Nested Old Portal',
          nodeIds: ['mig_live_1111_mig_old_0000_block-x'],
        },
        'subcanvas-mig_deleted_9999-root': {
          id: 'subcanvas-mig_deleted_9999-root',
          parentSubcanvasId: null,
          title: 'Deleted Root Portal',
          nodeIds: ['mig_deleted_9999_orphan'],
        },
      },
    };

    const res = deduplicateRecursivePortals(bloatedState);
    expect(res.changed).toBe(true);
    expect(res.removedNodes).toBe(3);
    expect(res.removedSubcanvases).toBe(2);

    const { cleanedState } = res;
    expect(cleanedState.nodes['root-note']).toBeDefined();
    expect(cleanedState.nodes['user-sub-note']).toBeDefined();
    expect(cleanedState.nodes['portal-mig_live_1111']).toBeDefined();
    expect(cleanedState.nodes['mig_live_1111_block-1']).toBeDefined();
    expect(cleanedState.nodes['mig_live_1111_portal-mig_old_0000']).toBeUndefined();
    expect(cleanedState.nodes['mig_live_1111_mig_old_0000_block-x']).toBeUndefined();
    expect(cleanedState.nodes['mig_deleted_9999_orphan']).toBeUndefined();

    expect(cleanedState.subcanvases?.['user-sub']).toBeDefined();
    expect(cleanedState.subcanvases?.['subcanvas-mig_live_1111-root']?.nodeIds).toEqual([
      'mig_live_1111_block-1',
    ]);
    expect(cleanedState.subcanvases?.['mig_live_1111_subcanvas-mig_old_0000-root']).toBeUndefined();
    expect(cleanedState.subcanvases?.['subcanvas-mig_deleted_9999-root']).toBeUndefined();
    expect(cleanedState.edges['edge-deep']).toBeUndefined();

    // External symlink promoted with orphaned target's title/content
    const promoted = cleanedState.nodes['external-symlink'];
    expect(promoted.isSymbolicLink).toBe(false);
    expect(promoted.symbolicTargetId).toBeUndefined();
    expect(promoted.title).toBe('Orphaned Target');
    expect(promoted.content).toBe('Preserved for symlink');
  });
});
