/**
 * Project Atoll - Empirical Challenger Stress Test Suite
 * Target: src/state/store.ts (AtollStore)
 * Agent: m2_challenger_1 (Milestone 2)
 *
 * Scenarios:
 * 1. Rapid node & edge mutations with 1,000+ nodes & edges (perf & consistency)
 * 2. Cascading edge deletions under various topologies (no orphaned edge references)
 * 3. 5-node compound stack operations: combine, middle detach, vertical repack, auto-dissolve (<=1)
 * 4. Multilevel subcanvas transitions (root -> sub1 -> sub2 -> sub3) & upward ejection bubbling
 * 5. Vault stash/restore roundtrip with full position and payload preservation
 */

import { describe, it, expect, vi } from 'vitest';
import { AtollStore } from '../src/state/store';
import { AtollNode, AtollEdge } from '../src/state/types';

describe('AtollStore Empirical Adversarial Stress & Challenge Suite', () => {
  // =========================================================================
  // 1. Stress-test rapid node additions and removals with 1,000+ nodes and edges
  // =========================================================================
  describe('Challenge 1: Rapid 1,000+ Nodes & Edges Stress Scale', () => {
    it('handles 1,500 nodes and 2,500 edges rapid creation within strict performance budget', () => {
      const store = new AtollStore();
      const nodeCount = 1500;
      const edgeCount = 2500;

      const startTime = performance.now();

      // Add 1,500 nodes
      for (let i = 0; i < nodeCount; i++) {
        const node: AtollNode = {
          id: `stress-node-${i}`,
          type: (['memo', 'code', 'preview', 'card', 'capsule'] as const)[i % 5],
          x: (i * 37) % 5000,
          y: (i * 53) % 5000,
          width: 150 + (i % 50),
          height: 80 + (i % 40),
          title: `Node ${i}`,
          content: `Content for node ${i}`,
        };
        store.addNode(node);
      }

      // Add 2,500 edges across random nodes
      for (let j = 0; j < edgeCount; j++) {
        const srcIdx = (j * 7) % nodeCount;
        let tgtIdx = (j * 13 + 1) % nodeCount;
        if (srcIdx === tgtIdx) tgtIdx = (tgtIdx + 1) % nodeCount;

        const edge: AtollEdge = {
          id: `stress-edge-${j}`,
          sourceNodeId: `stress-node-${srcIdx}`,
          sourcePort: (['top', 'right', 'bottom', 'left'] as const)[j % 4],
          targetNodeId: `stress-node-${tgtIdx}`,
          targetPort: (['left', 'bottom', 'right', 'top'] as const)[j % 4],
        };
        store.addEdge(edge);
      }

      const elapsed = performance.now() - startTime;
      const state = store.getState();

      expect(Object.keys(state.nodes).length).toBe(nodeCount);
      expect(Object.keys(state.edges).length).toBe(edgeCount);
      // Performance budget: 1,500 nodes + 2,500 edges creation must complete under 5,000ms
      expect(elapsed).toBeLessThan(5000);
    });

    it('survives rapid position updates on 1,000 nodes without state corruption', () => {
      const store = new AtollStore();
      for (let i = 0; i < 1000; i++) {
        store.addNode({
          id: `n-${i}`,
          type: 'card',
          x: i,
          y: i,
          width: 100,
          height: 80,
        });
      }

      const moveStartTime = performance.now();
      for (let i = 0; i < 1000; i++) {
        store.updateNodePosition(`n-${i}`, i * 10, i * 20);
      }
      const moveElapsed = performance.now() - moveStartTime;

      const state = store.getState();
      expect(state.nodes['n-500'].x).toBe(5000);
      expect(state.nodes['n-500'].y).toBe(10000);
      expect(moveElapsed).toBeLessThan(1000);
    });

    it('performs 1,000 rapid node deletions and cleanly empties state tree', () => {
      const store = new AtollStore();
      const count = 1000;

      for (let i = 0; i < count; i++) {
        store.addNode({
          id: `del-n-${i}`,
          type: 'memo',
          x: i,
          y: i,
          width: 100,
          height: 100,
        });
        if (i > 0) {
          store.addEdge({
            id: `del-e-${i}`,
            sourceNodeId: `del-n-${i - 1}`,
            targetNodeId: `del-n-${i}`,
          });
        }
      }

      expect(Object.keys(store.getState().nodes).length).toBe(count);
      expect(Object.keys(store.getState().edges).length).toBe(count - 1);

      // Rapidly delete all nodes in reverse order
      for (let i = count - 1; i >= 0; i--) {
        store.removeNode(`del-n-${i}`);
      }

      const finalState = store.getState();
      expect(Object.keys(finalState.nodes).length).toBe(0);
      expect(Object.keys(finalState.edges).length).toBe(0);
    });
  });

  // =========================================================================
  // 2. Cascading edge deletions (no orphaned edge references remain)
  // =========================================================================
  describe('Challenge 2: Cascading Edge Deletions & Orphan Invariant Oracle', () => {
    // Invariant helper: verify no edge points to a missing node in the store
    function assertNoOrphanedEdges(store: AtollStore) {
      const state = store.getState();
      const nodeIds = new Set(Object.keys(state.nodes));

      for (const [edgeId, edge] of Object.entries(state.edges)) {
        const src = edge.sourceNodeId ?? edge.fromNodeId;
        const tgt = edge.targetNodeId ?? edge.toNodeId;

        if (src !== undefined) {
          expect(
            nodeIds.has(src),
            `Edge ${edgeId} has orphaned source node reference "${src}"`
          ).toBe(true);
        }
        if (tgt !== undefined) {
          expect(
            nodeIds.has(tgt),
            `Edge ${edgeId} has orphaned target node reference "${tgt}"`
          ).toBe(true);
        }
      }
    }

    it('eliminates all 200 connected edges immediately when hub node of a star graph is deleted', () => {
      const store = new AtollStore();
      const hubId = 'hub-center';
      store.addNode({ id: hubId, type: 'capsule', x: 500, y: 500, width: 120, height: 120 });

      // Create 100 spoke nodes and 200 edges (100 outgoing, 100 incoming)
      for (let i = 0; i < 100; i++) {
        const spokeId = `spoke-${i}`;
        store.addNode({ id: spokeId, type: 'card', x: i * 20, y: 0, width: 80, height: 60 });
        store.addEdge({
          id: `out-${i}`,
          sourceNodeId: hubId,
          targetNodeId: spokeId,
        });
        store.addEdge({
          id: `in-${i}`,
          sourceNodeId: spokeId,
          targetNodeId: hubId,
        });
      }

      expect(Object.keys(store.getState().edges).length).toBe(200);

      // Remove the central hub
      store.removeNode(hubId);

      expect(store.getState().nodes[hubId]).toBeUndefined();
      expect(Object.keys(store.getState().edges).length).toBe(0);
      assertNoOrphanedEdges(store);

      // Spoke nodes must still remain completely intact
      expect(Object.keys(store.getState().nodes).length).toBe(100);
    });

    it('maintains zero orphaned edges during alternating deletions in a 300-node circular ring', () => {
      const store = new AtollStore();
      const ringSize = 300;

      for (let i = 0; i < ringSize; i++) {
        store.addNode({ id: `ring-${i}`, type: 'memo', x: i * 10, y: 0, width: 50, height: 50 });
      }
      for (let i = 0; i < ringSize; i++) {
        store.addEdge({
          id: `edge-ring-${i}`,
          sourceNodeId: `ring-${i}`,
          targetNodeId: `ring-${(i + 1) % ringSize}`,
        });
      }

      expect(Object.keys(store.getState().edges).length).toBe(ringSize);

      // Remove every alternate node (0, 2, 4, 6...)
      for (let i = 0; i < ringSize; i += 2) {
        store.removeNode(`ring-${i}`);
        assertNoOrphanedEdges(store);
      }

      // Since every node in a ring is connected to its neighbors, deleting every even node destroys ALL edges
      expect(Object.keys(store.getState().edges).length).toBe(0);
      expect(Object.keys(store.getState().nodes).length).toBe(ringSize / 2);
    });

    it('supports dual-field edge specification (fromNodeId/toNodeId) cascading without leftover orphans', () => {
      const store = new AtollStore();
      store.addNode({ id: 'alpha', type: 'code', x: 0, y: 0, width: 100, height: 100 });
      store.addNode({ id: 'beta', type: 'preview', x: 200, y: 0, width: 100, height: 100 });

      // Edge with legacy fromNodeId/toNodeId only
      store.addEdge({
        id: 'legacy-edge',
        fromNodeId: 'alpha',
        fromPort: 'bottom',
        toNodeId: 'beta',
        toPort: 'top',
      });

      expect(store.getState().edges['legacy-edge']).toBeDefined();

      store.removeNode('beta');

      expect(store.getState().edges['legacy-edge']).toBeUndefined();
      assertNoOrphanedEdges(store);
    });

    it('cascades self-loop edges cleanly when self-referencing node is removed', () => {
      const store = new AtollStore();
      store.addNode({ id: 'self-node', type: 'card', x: 10, y: 10, width: 100, height: 100 });
      store.addEdge({
        id: 'self-edge',
        sourceNodeId: 'self-node',
        sourcePort: 'right',
        targetNodeId: 'self-node',
        targetPort: 'left',
      });

      expect(store.getState().edges['self-edge']).toBeDefined();
      store.removeNode('self-node');

      expect(store.getState().edges['self-edge']).toBeUndefined();
      assertNoOrphanedEdges(store);
    });

    it('cascades connected edges when a wired node is stashed into the vault', () => {
      const store = new AtollStore();
      store.addNode({ id: 'src-stash', type: 'memo', x: 0, y: 0, width: 100, height: 100 });
      store.addNode({ id: 'tgt-remain', type: 'card', x: 200, y: 0, width: 100, height: 100 });
      store.addEdge({
        id: 'stash-edge',
        sourceNodeId: 'src-stash',
        targetNodeId: 'tgt-remain',
      });

      store.stashToVault('src-stash');

      expect(store.getState().nodes['src-stash']).toBeUndefined();
      expect(store.getState().edges['stash-edge']).toBeUndefined();
      assertNoOrphanedEdges(store);
    });
  });

  // =========================================================================
  // 3. Complex compound stack operations: combine 5 nodes, detach middle nodes,
  //    vertical repacking, and auto-dissolve when <=1 node remains
  // =========================================================================
  describe('Challenge 3: 5-Node Compound Stack Combine, Middle Detach, Repack & Auto-Dissolve', () => {
    it('combines 5 nodes, repacks on middle detachments, and auto-dissolves stack at <=1 node', () => {
      const store = new AtollStore();

      // Create 5 nodes with different heights:
      // N1: h=50, N2: h=70, N3: h=90, N4: h=110, N5: h=130
      const heights = [50, 70, 90, 110, 130];
      const startX = 200;
      const startY = 300;

      for (let i = 1; i <= 5; i++) {
        store.addNode({
          id: `stack-node-${i}`,
          type: (['memo', 'code', 'preview', 'card', 'memo'] as const)[i - 1],
          x: startX,
          y: startY,
          width: 200,
          height: heights[i - 1],
          title: `Tier ${i}`,
        });
      }

      // Combine all 5 nodes
      const stackId = 'stack-alpha-5';
      store.combineToStack(stackId, [
        'stack-node-1',
        'stack-node-2',
        'stack-node-3',
        'stack-node-4',
        'stack-node-5',
      ]);

      // 3.1 Verify initial vertical stacking alignment
      // Node 1: y = 300
      // Node 2: y = 300 + 50 = 350
      // Node 3: y = 350 + 70 = 420
      // Node 4: y = 420 + 90 = 510
      // Node 5: y = 510 + 110 = 620
      let state = store.getState();
      const stackObj = state.stacks[stackId];
      expect(stackObj).toBeDefined();
      expect(stackObj.nodeIds).toEqual([
        'stack-node-1',
        'stack-node-2',
        'stack-node-3',
        'stack-node-4',
        'stack-node-5',
      ]);

      expect(state.nodes['stack-node-1'].y).toBe(300);
      expect(state.nodes['stack-node-2'].y).toBe(350);
      expect(state.nodes['stack-node-3'].y).toBe(420);
      expect(state.nodes['stack-node-4'].y).toBe(510);
      expect(state.nodes['stack-node-5'].y).toBe(620);

      for (let i = 1; i <= 5; i++) {
        expect(state.nodes[`stack-node-${i}`].stackId).toBe(stackId);
        expect(state.nodes[`stack-node-${i}`].x).toBe(startX);
      }

      // 3.2 Detach middle tier 3 ('stack-node-3', height 90) to (800, 800)
      store.detachFromStack(stackId, 'stack-node-3', { x: 800, y: 800 });
      state = store.getState();

      // Node 3 is detached
      expect(state.nodes['stack-node-3'].x).toBe(800);
      expect(state.nodes['stack-node-3'].y).toBe(800);
      expect(state.nodes['stack-node-3'].stackId).toBeUndefined();

      // Remaining 4 nodes repacked: [1, 2, 4, 5]
      expect(state.stacks[stackId].nodeIds).toEqual([
        'stack-node-1',
        'stack-node-2',
        'stack-node-4',
        'stack-node-5',
      ]);
      expect(state.nodes['stack-node-1'].y).toBe(300);
      expect(state.nodes['stack-node-2'].y).toBe(350);
      // Node 4 slid UP from 510 to 420 (closed gap of 90)
      expect(state.nodes['stack-node-4'].y).toBe(420);
      // Node 5 slid UP from 620 to 420 + 110 = 530 (closed gap of 90)
      expect(state.nodes['stack-node-5'].y).toBe(530);

      // 3.3 Detach middle tier 2 ('stack-node-2', height 70) to (800, 900)
      store.detachFromStack(stackId, 'stack-node-2', { x: 800, y: 900 });
      state = store.getState();

      expect(state.nodes['stack-node-2'].stackId).toBeUndefined();
      // Remaining 3 nodes repacked: [1, 4, 5]
      expect(state.stacks[stackId].nodeIds).toEqual([
        'stack-node-1',
        'stack-node-4',
        'stack-node-5',
      ]);
      expect(state.nodes['stack-node-1'].y).toBe(300);
      // Node 4 slid UP to 300 + 50 = 350
      expect(state.nodes['stack-node-4'].y).toBe(350);
      // Node 5 slid UP to 350 + 110 = 460
      expect(state.nodes['stack-node-5'].y).toBe(460);

      // 3.4 Detach middle tier 4 ('stack-node-4', height 110) to (800, 1000)
      store.detachFromStack(stackId, 'stack-node-4', { x: 800, y: 1000 });
      state = store.getState();

      expect(state.nodes['stack-node-4'].stackId).toBeUndefined();
      // Remaining 2 nodes: [1, 5]
      expect(state.stacks[stackId].nodeIds).toEqual([
        'stack-node-1',
        'stack-node-5',
      ]);
      expect(state.nodes['stack-node-1'].y).toBe(300);
      // Node 5 slid UP to 300 + 50 = 350
      expect(state.nodes['stack-node-5'].y).toBe(350);

      // 3.5 Detach 'stack-node-5' leaving only 1 node ('stack-node-1')
      // Requirement: Auto-dissolve when <= 1 node remains
      store.detachFromStack(stackId, 'stack-node-5', { x: 800, y: 1100 });
      state = store.getState();

      // Stack must be completely deleted from stacks record
      expect(state.stacks[stackId]).toBeUndefined();

      // Both surviving nodes must have stackId === undefined
      expect(state.nodes['stack-node-1'].stackId).toBeUndefined();
      expect(state.nodes['stack-node-5'].stackId).toBeUndefined();

      // Final positions:
      expect(state.nodes['stack-node-1'].x).toBe(startX);
      expect(state.nodes['stack-node-1'].y).toBe(300);
      expect(state.nodes['stack-node-5'].x).toBe(800);
      expect(state.nodes['stack-node-5'].y).toBe(1100);
    });

    it('auto-dissolves a 5-node stack sequentially via removeNode calls', () => {
      const store = new AtollStore();
      for (let i = 1; i <= 5; i++) {
        store.addNode({
          id: `rm-stack-${i}`,
          type: 'card',
          x: 100,
          y: i * 80,
          width: 150,
          height: 80,
        });
      }

      store.combineToStack('stk-rm-5', [
        'rm-stack-1',
        'rm-stack-2',
        'rm-stack-3',
        'rm-stack-4',
        'rm-stack-5',
      ]);

      // Remove middle nodes 3, 2, 4
      store.removeNode('rm-stack-3');
      expect(store.getState().stacks['stk-rm-5'].nodeIds).toEqual([
        'rm-stack-1',
        'rm-stack-2',
        'rm-stack-4',
        'rm-stack-5',
      ]);

      store.removeNode('rm-stack-2');
      expect(store.getState().stacks['stk-rm-5'].nodeIds).toEqual([
        'rm-stack-1',
        'rm-stack-4',
        'rm-stack-5',
      ]);

      store.removeNode('rm-stack-4');
      expect(store.getState().stacks['stk-rm-5'].nodeIds).toEqual([
        'rm-stack-1',
        'rm-stack-5',
      ]);

      // Now remove rm-stack-5, leaving only 1 node ('rm-stack-1')
      store.removeNode('rm-stack-5');

      // Stack must dissolve
      expect(store.getState().stacks['stk-rm-5']).toBeUndefined();
      expect(store.getState().nodes['rm-stack-1'].stackId).toBeUndefined();
    });

    it('repacks remaining nodes upward when the top (header) node is detached', () => {
      const store = new AtollStore();
      store.addNode({ id: 'top-1', type: 'memo', x: 50, y: 100, width: 200, height: 60 });
      store.addNode({ id: 'mid-2', type: 'code', x: 50, y: 160, width: 200, height: 80 });
      store.addNode({ id: 'bot-3', type: 'preview', x: 50, y: 240, width: 200, height: 100 });

      store.combineToStack('stack-top-detach', ['top-1', 'mid-2', 'bot-3']);

      // Detach the first (top) node 'top-1'
      store.detachFromStack('stack-top-detach', 'top-1', { x: 500, y: 500 });
      const state = store.getState();

      expect(state.stacks['stack-top-detach'].nodeIds).toEqual(['mid-2', 'bot-3']);
      expect(state.nodes['top-1'].stackId).toBeUndefined();

      // mid-2 should slide up to start position (100)
      expect(state.nodes['mid-2'].y).toBe(100);
      // bot-3 should be positioned right under mid-2 (100 + 80 = 180)
      expect(state.nodes['bot-3'].y).toBe(180);
    });
  });

  // =========================================================================
  // 4. Multilevel subcanvas transitions (root -> sub1 -> sub2 -> sub3) & eject
  // =========================================================================
  describe('Challenge 4: Multilevel Subcanvas Hierarchy & Upward Bubble Ejection', () => {
    it('traverses deeply nested subcanvases (root -> sub1 -> sub2 -> sub3) and exits back to root', () => {
      const store = new AtollStore();
      expect(store.getState().currentSubcanvasId).toBeNull();

      // Root -> sub1
      store.enterSubcanvas('sub1');
      expect(store.getState().currentSubcanvasId).toBe('sub1');

      // sub1 -> sub2
      store.enterSubcanvas('sub2');
      expect(store.getState().currentSubcanvasId).toBe('sub2');

      // sub2 -> sub3
      store.enterSubcanvas('sub3');
      expect(store.getState().currentSubcanvasId).toBe('sub3');

      // Backtrack: sub3 -> sub2
      store.exitToParentSubcanvas();
      expect(store.getState().currentSubcanvasId).toBe('sub2');

      // Backtrack: sub2 -> sub1
      store.exitToParentSubcanvas();
      expect(store.getState().currentSubcanvasId).toBe('sub1');

      // Backtrack: sub1 -> root
      store.exitToParentSubcanvas();
      expect(store.getState().currentSubcanvasId).toBeNull();

      // Exiting when already at root is a safe no-op
      store.exitToParentSubcanvas();
      expect(store.getState().currentSubcanvasId).toBeNull();
    });

    it('bubbles a deeply nested card upward one level at a time (sub3 -> sub2 -> sub1 -> root)', () => {
      const store = new AtollStore();

      // Establish hierarchy: root -> sub1 -> sub2 -> sub3
      store.enterSubcanvas('sub1');
      store.enterSubcanvas('sub2');
      store.enterSubcanvas('sub3');

      // Add a node inside sub3
      const deepNodeId = 'deep-card-xyz';
      store.addNode({
        id: deepNodeId,
        type: 'card',
        x: 40,
        y: 60,
        width: 140,
        height: 90,
        title: 'Deep Card',
      });

      expect(store.getState().nodes[deepNodeId].subcanvasId).toBe('sub3');

      // Step 1: Eject from sub3 -> bubbles to sub2
      store.ejectNodeToParent(deepNodeId);
      expect(store.getState().nodes[deepNodeId].subcanvasId).toBe('sub2');

      // Step 2: Eject from sub2 -> bubbles to sub1
      store.ejectNodeToParent(deepNodeId);
      expect(store.getState().nodes[deepNodeId].subcanvasId).toBe('sub1');

      // Step 3: Eject from sub1 -> bubbles to root (undefined)
      store.ejectNodeToParent(deepNodeId);
      expect(store.getState().nodes[deepNodeId].subcanvasId).toBeUndefined();

      // Step 4: Eject from root -> safe no-op
      store.ejectNodeToParent(deepNodeId);
      expect(store.getState().nodes[deepNodeId].subcanvasId).toBeUndefined();
    });

    it('supports branching subcanvas hierarchies without context leakage', () => {
      const store = new AtollStore();

      // Branch A: root -> branchA -> leafA
      store.enterSubcanvas('branchA');
      store.enterSubcanvas('leafA');
      store.addNode({ id: 'card-A', type: 'memo', x: 0, y: 0, width: 100, height: 100 });

      // Exit back to root
      store.exitToParentSubcanvas(); // in branchA
      store.exitToParentSubcanvas(); // in root
      expect(store.getState().currentSubcanvasId).toBeNull();

      // Branch B: root -> branchB -> leafB
      store.enterSubcanvas('branchB');
      store.enterSubcanvas('leafB');
      store.addNode({ id: 'card-B', type: 'code', x: 0, y: 0, width: 100, height: 100 });

      // Eject card-B: leafB -> branchB
      store.ejectNodeToParent('card-B');
      expect(store.getState().nodes['card-B'].subcanvasId).toBe('branchB');

      // card-A remains untouched in leafA
      expect(store.getState().nodes['card-A'].subcanvasId).toBe('leafA');

      // Eject card-A: leafA -> branchA
      store.ejectNodeToParent('card-A');
      expect(store.getState().nodes['card-A'].subcanvasId).toBe('branchA');
    });

    it('ejecting an unknown or non-existent node ID is a safe no-op', () => {
      const store = new AtollStore();
      expect(() => store.ejectNodeToParent('phantom-id')).not.toThrow();
    });
  });

  // =========================================================================
  // 5. Vault stash and restore roundtrip with position preservation
  // =========================================================================
  describe('Challenge 5: Vault Stash & Restore Roundtrip & Position Preservation', () => {
    it('preserves 100% of node properties and position during a roundtrip stash and restore', () => {
      const store = new AtollStore();
      const originalNode: AtollNode = {
        id: 'gold-card-1',
        type: 'code',
        x: 450,
        y: 720,
        width: 320,
        height: 240,
        title: 'Compute Algorithm',
        content: 'return Math.PI * r * r;',
        metadata: {
          runtime: 'v8',
          tags: ['math', 'circle'],
          version: 2,
        },
      };

      store.addNode(originalNode);
      expect(store.getState().nodes['gold-card-1']).toEqual(originalNode);

      // Stash to vault
      store.stashToVault('gold-card-1');

      expect(store.getState().nodes['gold-card-1']).toBeUndefined();
      expect(store.getState().vault).toHaveLength(1);
      expect(store.getState().vault[0].id).toBe('gold-card-1');
      expect(store.getState().vault[0].x).toBe(450);
      expect(store.getState().vault[0].y).toBe(720);

      // Restore back to original position (position preservation)
      store.restoreFromVault('gold-card-1', {
        x: originalNode.x,
        y: originalNode.y,
      });

      expect(store.getState().vault).toHaveLength(0);
      const restoredNode = store.getState().nodes['gold-card-1'];
      expect(restoredNode).toBeDefined();

      // Verify every field matches original
      expect(restoredNode.id).toBe(originalNode.id);
      expect(restoredNode.type).toBe(originalNode.type);
      expect(restoredNode.x).toBe(originalNode.x);
      expect(restoredNode.y).toBe(originalNode.y);
      expect(restoredNode.width).toBe(originalNode.width);
      expect(restoredNode.height).toBe(originalNode.height);
      expect(restoredNode.title).toBe(originalNode.title);
      expect(restoredNode.content).toBe(originalNode.content);
      expect(restoredNode.metadata).toEqual(originalNode.metadata);
    });

    it('handles batch stash and restore of 100 cards with varied positions without loss', () => {
      const store = new AtollStore();
      const count = 100;
      const initialPositions: Record<string, { x: number; y: number }> = {};

      for (let i = 0; i < count; i++) {
        const id = `vault-batch-${i}`;
        const pos = { x: i * 25, y: i * 15 };
        initialPositions[id] = pos;

        store.addNode({
          id,
          type: 'card',
          x: pos.x,
          y: pos.y,
          width: 100,
          height: 80,
          title: `Vault item ${i}`,
        });
      }

      expect(Object.keys(store.getState().nodes).length).toBe(count);

      // Stash all 100 nodes
      for (let i = 0; i < count; i++) {
        store.stashToVault(`vault-batch-${i}`);
      }

      expect(Object.keys(store.getState().nodes).length).toBe(0);
      expect(store.getState().vault.length).toBe(count);

      // Restore all 100 nodes with position preservation
      for (let i = 0; i < count; i++) {
        const id = `vault-batch-${i}`;
        store.restoreFromVault(id, initialPositions[id]);
      }

      expect(store.getState().vault.length).toBe(0);
      expect(Object.keys(store.getState().nodes).length).toBe(count);

      for (let i = 0; i < count; i++) {
        const id = `vault-batch-${i}`;
        const node = store.getState().nodes[id];
        expect(node.x).toBe(initialPositions[id].x);
        expect(node.y).toBe(initialPositions[id].y);
      }
    });

    it('cross-subcanvas vault transfer: stashed from root, restored into active subcanvas', () => {
      const store = new AtollStore();
      store.addNode({
        id: 'portal-card',
        type: 'capsule',
        x: 100,
        y: 100,
        width: 120,
        height: 120,
      });

      // Stashed at root canvas
      store.stashToVault('portal-card');
      expect(store.getState().nodes['portal-card']).toBeUndefined();

      // Enter a subcanvas
      store.enterSubcanvas('sub-analytics');

      // Restore card into active subcanvas
      store.restoreFromVault('portal-card', { x: 300, y: 300 });

      const restored = store.getState().nodes['portal-card'];
      expect(restored).toBeDefined();
      expect(restored.x).toBe(300);
      expect(restored.y).toBe(300);
      // Automatically tagged with the currently active subcanvas!
      expect(restored.subcanvasId).toBe('sub-analytics');
    });

    it('prevents ghost edge resurrecting when a stashed wired node is restored', () => {
      const store = new AtollStore();
      store.addNode({ id: 'node-A', type: 'memo', x: 10, y: 10, width: 100, height: 100 });
      store.addNode({ id: 'node-B', type: 'memo', x: 200, y: 10, width: 100, height: 100 });
      store.addEdge({
        id: 'edge-AB',
        sourceNodeId: 'node-A',
        targetNodeId: 'node-B',
      });

      // Stash Node A
      store.stashToVault('node-A');
      expect(store.getState().edges['edge-AB']).toBeUndefined();

      // Restore Node A
      store.restoreFromVault('node-A', { x: 10, y: 10 });

      // Edge AB must remain deleted, no ghost edges
      expect(store.getState().edges['edge-AB']).toBeUndefined();
      expect(Object.keys(store.getState().edges)).toHaveLength(0);
    });

    it('is resilient to invalid vault operations (stashing missing ID, double restore)', () => {
      const store = new AtollStore();
      expect(() => store.stashToVault('never-existed')).not.toThrow();
      expect(() => store.restoreFromVault('never-existed', { x: 0, y: 0 })).not.toThrow();

      store.addNode({ id: 'item-1', type: 'card', x: 0, y: 0, width: 50, height: 50 });
      store.stashToVault('item-1');
      store.restoreFromVault('item-1', { x: 10, y: 10 });

      // Second restore of already restored node
      expect(() => store.restoreFromVault('item-1', { x: 20, y: 20 })).not.toThrow();
      expect(store.getState().nodes['item-1'].x).toBe(10); // Not overwritten
    });
  });
});
