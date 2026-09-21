/**
 * Project Atoll - AtollStore Unit & State Transition Verification Suite
 * Authoritative Acceptance Criteria: ORIGINAL_REQUEST.md Line 53
 * Scope: Node addition/removal, stack combine/detach, subcanvas hierarchy transitions, vault stash/restore.
 */

import { describe, it, expect, vi } from 'vitest';
import { AtollStore } from '../src/state/store';
import { AtollNode } from '../src/state/types';

describe('AtollStore State Engine (Acceptance Criteria Line 53)', () => {
  // ===========================================================================
  // Suite 1: Initialization & Snapshot Integrity
  // ===========================================================================
  describe('Suite 1: Initialization & Snapshot Integrity', () => {
    it('initializes with clean root state', () => {
      const store = new AtollStore();
      const state = store.getState();

      expect(state.currentSubcanvasId).toBeNull();
      expect(Object.keys(state.nodes)).toHaveLength(0);
      expect(Object.keys(state.edges)).toHaveLength(0);
      expect(Object.keys(state.stacks)).toHaveLength(0);
      expect(state.vault).toHaveLength(0);
      expect(state.viewport).toEqual({ x: 0, y: 0, zoom: 1 });
    });

    it('getState returns an immutable snapshot that does not mutate internal state directly', () => {
      const store = new AtollStore();
      const state = store.getState();
      state.currentSubcanvasId = 'illegal-mutation';

      expect(store.getState().currentSubcanvasId).toBeNull();
    });

    it('accepts optional partial initial state upon construction', () => {
      const customNode: AtollNode = {
        id: 'init-node',
        type: 'memo',
        x: 10,
        y: 20,
        width: 100,
        height: 80,
      };
      const store = new AtollStore({
        nodes: { [customNode.id]: customNode },
        viewport: { x: 100, y: 200, zoom: 2.0 },
      });

      expect(store.getState().nodes['init-node']).toBeDefined();
      expect(store.getState().viewport.zoom).toBe(2.0);
    });
  });

  // ===========================================================================
  // Suite 2: Node Operations & Cascading Deletions
  // ===========================================================================
  describe('Suite 2: Node Addition & Removal', () => {
    it('adds node immutably and notifies subscribers', () => {
      const store = new AtollStore();
      const listener = vi.fn();
      store.subscribe(listener);

      const node: AtollNode = {
        id: 'node-1',
        type: 'memo',
        x: 50,
        y: 60,
        width: 200,
        height: 100,
        title: 'Initial Idea',
        content: 'Capture lightning fast thoughts',
      };

      store.addNode(node);

      expect(listener).toHaveBeenCalledTimes(1);
      expect(store.getState().nodes['node-1']).toEqual(node);
    });

    it('overwrites existing node ID cleanly without orphaned keys', () => {
      const store = new AtollStore();
      store.addNode({ id: 'card-1', type: 'card', x: 0, y: 0, width: 100, height: 100, title: 'v1' });
      store.addNode({ id: 'card-1', type: 'card', x: 50, y: 50, width: 120, height: 120, title: 'v2' });

      expect(Object.keys(store.getState().nodes)).toHaveLength(1);
      expect(store.getState().nodes['card-1'].title).toBe('v2');
      expect(store.getState().nodes['card-1'].x).toBe(50);
    });

    it('supports all specific node types: memo, code, preview, capsule, card', () => {
      const store = new AtollStore();
      const types = ['memo', 'code', 'preview', 'capsule', 'card'] as const;

      types.forEach((type, idx) => {
        store.addNode({
          id: `n-${type}`,
          type,
          x: idx * 100,
          y: 0,
          width: 100,
          height: 80,
        });
      });

      expect(Object.keys(store.getState().nodes)).toHaveLength(5);
      expect(store.getState().nodes['n-code'].type).toBe('code');
      expect(store.getState().nodes['n-capsule'].type).toBe('capsule');
    });

    it('updateNodePosition updates coordinates without mutating other node fields', () => {
      const store = new AtollStore();
      store.addNode({
        id: 'node-pos',
        type: 'code',
        x: 10,
        y: 20,
        width: 220,
        height: 140,
        title: 'Sandbox Runner',
        content: 'console.log("hello");',
      });

      store.updateNodePosition('node-pos', 300, 450);
      const updated = store.getState().nodes['node-pos'];

      expect(updated.x).toBe(300);
      expect(updated.y).toBe(450);
      expect(updated.title).toBe('Sandbox Runner');
      expect(updated.content).toBe('console.log("hello");');
    });

    it('updateNodePosition on non-existent node ID is a safe no-op', () => {
      const store = new AtollStore();
      expect(() => store.updateNodePosition('ghost', 100, 200)).not.toThrow();
    });

    it('removeNode cascades deletion to connected edges (source, target, bidirectional)', () => {
      const store = new AtollStore();
      store.addNode({ id: 'n1', type: 'card', x: 0, y: 0, width: 100, height: 80 });
      store.addNode({ id: 'n2', type: 'card', x: 200, y: 0, width: 100, height: 80 });
      store.addNode({ id: 'n3', type: 'card', x: 400, y: 0, width: 100, height: 80 });

      // e1: n1 -> n2, e2: n2 -> n3, e3: n3 -> n1
      store.addEdge({ id: 'e1', sourceNodeId: 'n1', sourcePort: 'right', targetNodeId: 'n2', targetPort: 'left' });
      store.addEdge({ id: 'e2', sourceNodeId: 'n2', sourcePort: 'right', targetNodeId: 'n3', targetPort: 'left' });
      store.addEdge({ id: 'e3', fromNodeId: 'n3', fromPort: 'top', toNodeId: 'n1', toPort: 'top' });

      expect(Object.keys(store.getState().edges)).toHaveLength(3);

      // Remove n1: should cascade remove e1 (source) and e3 (target)
      store.removeNode('n1');

      expect(store.getState().nodes['n1']).toBeUndefined();
      expect(store.getState().edges['e1']).toBeUndefined();
      expect(store.getState().edges['e3']).toBeUndefined();
      // e2 connects n2 -> n3, so it must survive
      expect(store.getState().edges['e2']).toBeDefined();
    });

    it('removeNode on non-existent node ID is safe and does not throw', () => {
      const store = new AtollStore();
      expect(() => store.removeNode('non-existent')).not.toThrow();
    });
  });

  // ===========================================================================
  // Suite 3: Edge CRUD & Dual-Contract Interoperability
  // ===========================================================================
  describe('Suite 3: Edge CRUD & Normalization', () => {
    it('addEdge normalizes both sourceNodeId/targetNodeId and fromNodeId/toNodeId', () => {
      const store = new AtollStore();
      store.addNode({ id: 'src', type: 'card', x: 0, y: 0, width: 100, height: 80 });
      store.addNode({ id: 'tgt', type: 'card', x: 300, y: 0, width: 100, height: 80 });

      // Add using fromNodeId / toNodeId
      store.addEdge({ id: 'edge-legacy', fromNodeId: 'src', fromPort: 'right', toNodeId: 'tgt', toPort: 'left' });

      const edge = store.getState().edges['edge-legacy'];
      expect(edge).toBeDefined();
      expect(edge.sourceNodeId).toBe('src');
      expect(edge.targetNodeId).toBe('tgt');
      expect(edge.fromNodeId).toBe('src');
      expect(edge.toNodeId).toBe('tgt');
    });

    it('removeEdge deletes edge cleanly and notifies subscribers', () => {
      const store = new AtollStore();
      store.addEdge({ id: 'e-rem', sourceNodeId: 'a', sourcePort: 'right', targetNodeId: 'b', targetPort: 'left' });
      expect(store.getState().edges['e-rem']).toBeDefined();

      const listener = vi.fn();
      store.subscribe(listener);
      store.removeEdge('e-rem');

      expect(store.getState().edges['e-rem']).toBeUndefined();
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it('removeEdge on non-existent edge ID is safe no-op', () => {
      const store = new AtollStore();
      expect(() => store.removeEdge('ghost-edge')).not.toThrow();
    });
  });

  // ===========================================================================
  // Suite 4: Compound Stack Combine, Detach & Repack
  // ===========================================================================
  describe('Suite 4: Compound Stack Operations', () => {
    it('combineToStack bundles 3-tier nodes (memo, code, preview) into a compound stack', () => {
      const store = new AtollStore();
      store.addNode({ id: 'm', type: 'memo', x: 100, y: 100, width: 200, height: 60 });
      store.addNode({ id: 'c', type: 'code', x: 100, y: 160, width: 200, height: 120 });
      store.addNode({ id: 'p', type: 'preview', x: 100, y: 280, width: 200, height: 80 });

      store.combineToStack('stack-trinity', ['m', 'c', 'p']);
      const stack = store.getState().stacks['stack-trinity'];

      expect(stack).toBeDefined();
      expect(stack.nodeIds).toEqual(['m', 'c', 'p']);
      expect(store.getState().nodes['m'].stackId).toBe('stack-trinity');
      expect(store.getState().nodes['c'].stackId).toBe('stack-trinity');
      expect(store.getState().nodes['p'].stackId).toBe('stack-trinity');
    });

    it('combineToStack handles empty node list gracefully', () => {
      const store = new AtollStore();
      expect(() => store.combineToStack('empty-stack', [])).not.toThrow();
      expect(store.getState().stacks['empty-stack'].nodeIds).toEqual([]);
    });

    it('detachFromStack on middle tier repacks remaining tiers vertically', () => {
      const store = new AtollStore();
      store.addNode({ id: 'm', type: 'memo', x: 100, y: 100, width: 200, height: 50 });
      store.addNode({ id: 'c', type: 'code', x: 100, y: 150, width: 200, height: 80 });
      store.addNode({ id: 'p', type: 'preview', x: 100, y: 230, width: 200, height: 70 });
      store.combineToStack('stk3', ['m', 'c', 'p']);

      // Detach code tier 'c' to position (400, 400)
      store.detachFromStack('stk3', 'c', { x: 400, y: 400 });

      expect(store.getState().stacks['stk3'].nodeIds).toEqual(['m', 'p']);
      expect(store.getState().nodes['c'].x).toBe(400);
      expect(store.getState().nodes['c'].y).toBe(400);
      expect(store.getState().nodes['c'].stackId).toBeUndefined();

      // Preview 'p' repacked directly below 'm' (100 + 50 = 150)
      expect(store.getState().nodes['p'].y).toBe(150);
      expect(store.getState().nodes['p'].stackId).toBe('stk3');
    });

    it('detachFromStack when only 2 nodes exist dissolves the stack into individual nodes', () => {
      const store = new AtollStore();
      store.addNode({ id: 'a', type: 'memo', x: 0, y: 0, width: 100, height: 50 });
      store.addNode({ id: 'b', type: 'code', x: 0, y: 50, width: 100, height: 50 });
      store.combineToStack('stk2', ['a', 'b']);

      store.detachFromStack('stk2', 'b', { x: 250, y: 250 });

      expect(store.getState().stacks['stk2']).toBeUndefined();
      expect(store.getState().nodes['b'].stackId).toBeUndefined();
      expect(store.getState().nodes['a'].stackId).toBeUndefined();
    });

    it('detachFromStack on non-existent stack ID is a safe no-op', () => {
      const store = new AtollStore();
      expect(() => store.detachFromStack('fake-stack', 'fake-node', { x: 0, y: 0 })).not.toThrow();
    });
  });

  // ===========================================================================
  // Suite 5: Subcanvas Hierarchy & Portal Transitions
  // ===========================================================================
  describe('Suite 5: Subcanvas Transitions', () => {
    it('enterSubcanvas updates active context path and currentSubcanvasId', () => {
      const store = new AtollStore();
      expect(store.getState().currentSubcanvasId).toBeNull();

      store.enterSubcanvas('sub-auth');
      expect(store.getState().currentSubcanvasId).toBe('sub-auth');
    });

    it('cards added while inside subcanvas are tagged with currentSubcanvasId', () => {
      const store = new AtollStore();
      store.enterSubcanvas('sub-backend');

      store.addNode({
        id: 'inner-card',
        type: 'card',
        x: 50,
        y: 50,
        width: 120,
        height: 80,
      });

      expect(store.getState().nodes['inner-card'].subcanvasId).toBe('sub-backend');
    });

    it('exitToParentSubcanvas navigates back to root when entered from root', () => {
      const store = new AtollStore();
      store.enterSubcanvas('sub-level1');
      store.exitToParentSubcanvas();

      expect(store.getState().currentSubcanvasId).toBeNull();
    });

    it('exitToParentSubcanvas supports multilevel nested navigation', () => {
      const store = new AtollStore();
      store.enterSubcanvas('level-1');
      store.enterSubcanvas('level-2');
      expect(store.getState().currentSubcanvasId).toBe('level-2');

      store.exitToParentSubcanvas();
      expect(store.getState().currentSubcanvasId).toBe('level-1');

      store.exitToParentSubcanvas();
      expect(store.getState().currentSubcanvasId).toBeNull();
    });

    it('exitToParentSubcanvas when already at root canvas is a safe no-op', () => {
      const store = new AtollStore();
      expect(() => store.exitToParentSubcanvas()).not.toThrow();
      expect(store.getState().currentSubcanvasId).toBeNull();
    });

    it('ejectNodeToParent bubbles child card up to parent canvas clearing subcanvasId', () => {
      const store = new AtollStore();
      store.enterSubcanvas('flow-sub');
      store.addNode({
        id: 'ejected-card',
        type: 'card',
        x: 10,
        y: 10,
        width: 100,
        height: 100,
      });

      store.ejectNodeToParent('ejected-card');
      expect(store.getState().nodes['ejected-card'].subcanvasId).toBeUndefined();
    });

    it('ejectNodeToParent on root canvas node is a safe no-op', () => {
      const store = new AtollStore();
      store.addNode({ id: 'root-card', type: 'card', x: 0, y: 0, width: 100, height: 100 });

      expect(() => store.ejectNodeToParent('root-card')).not.toThrow();
      expect(store.getState().nodes['root-card'].subcanvasId).toBeUndefined();
    });
  });

  // ===========================================================================
  // Suite 6: BalloonVault Stash & Restore Management
  // ===========================================================================
  describe('Suite 6: Vault Stash & Restore Management', () => {
    it('stashToVault removes card from canvas and appends to vault list', () => {
      const store = new AtollStore();
      store.addNode({ id: 'v-item', type: 'card', x: 50, y: 50, width: 100, height: 100, title: 'Keep Safe' });

      store.stashToVault('v-item');

      expect(store.getState().nodes['v-item']).toBeUndefined();
      expect(store.getState().vault).toHaveLength(1);
      expect(store.getState().vault[0].title).toBe('Keep Safe');
    });

    it('stashToVault cascades edge cleanup for wired cards', () => {
      const store = new AtollStore();
      store.addNode({ id: 'v-src', type: 'card', x: 0, y: 0, width: 100, height: 80 });
      store.addNode({ id: 'v-tgt', type: 'card', x: 200, y: 0, width: 100, height: 80 });
      store.addEdge({ id: 'v-edge', sourceNodeId: 'v-src', sourcePort: 'right', targetNodeId: 'v-tgt', targetPort: 'left' });

      store.stashToVault('v-src');

      expect(store.getState().edges['v-edge']).toBeUndefined();
    });

    it('restoreFromVault moves stashed card back to canvas at specified drop coordinates', () => {
      const store = new AtollStore();
      store.addNode({ id: 'v-restore', type: 'memo', x: 0, y: 0, width: 150, height: 80, content: 'Remember this' });
      store.stashToVault('v-restore');

      store.restoreFromVault('v-restore', { x: 500, y: 350 });

      expect(store.getState().vault).toHaveLength(0);
      const restored = store.getState().nodes['v-restore'];
      expect(restored).toBeDefined();
      expect(restored.x).toBe(500);
      expect(restored.y).toBe(350);
      expect(restored.content).toBe('Remember this');
    });

    it('restoreFromVault inside a subcanvas assigns active subcanvasId to restored node', () => {
      const store = new AtollStore();
      store.addNode({ id: 'v-sub', type: 'card', x: 0, y: 0, width: 100, height: 100 });
      store.stashToVault('v-sub');

      store.enterSubcanvas('sub-target');
      store.restoreFromVault('v-sub', { x: 100, y: 100 });

      expect(store.getState().nodes['v-sub'].subcanvasId).toBe('sub-target');
    });

    it('restoreFromVault with non-existent ID or double restore does not crash', () => {
      const store = new AtollStore();
      expect(() => store.restoreFromVault('fake-vault-id', { x: 0, y: 0 })).not.toThrow();

      store.addNode({ id: 'one-time', type: 'card', x: 0, y: 0, width: 10, height: 10 });
      store.stashToVault('one-time');

      store.restoreFromVault('one-time', { x: 10, y: 10 });
      // Second restore when no longer in vault
      expect(() => store.restoreFromVault('one-time', { x: 10, y: 10 })).not.toThrow();
    });

    it('stashing 50 cards sequentially populates vault without data loss', () => {
      const store = new AtollStore();
      for (let i = 0; i < 50; i++) {
        store.addNode({ id: `card-${i}`, type: 'card', x: i * 10, y: 0, width: 100, height: 80 });
        store.stashToVault(`card-${i}`);
      }

      expect(Object.keys(store.getState().nodes)).toHaveLength(0);
      expect(store.getState().vault).toHaveLength(50);
    });
  });

  // ===========================================================================
  // Suite 7: Subscription & Viewport Management
  // ===========================================================================
  describe('Suite 7: Observer Subscriptions & Viewport', () => {
    it('subscribers receive notifications on mutations and can unsubscribe cleanly', () => {
      const store = new AtollStore();
      const listener = vi.fn();
      const unsubscribe = store.subscribe(listener);

      store.addNode({ id: 's1', type: 'memo', x: 0, y: 0, width: 100, height: 50 });
      expect(listener).toHaveBeenCalledTimes(1);

      store.updateNodePosition('s1', 50, 50);
      expect(listener).toHaveBeenCalledTimes(2);

      unsubscribe();

      store.removeNode('s1');
      expect(listener).toHaveBeenCalledTimes(2); // No further calls after unsubscribe
    });

    it('setViewport updates pan and zoom coordinates and notifies subscribers', () => {
      const store = new AtollStore();
      const listener = vi.fn();
      store.subscribe(listener);

      store.setViewport(250, -120, 1.75);

      expect(store.getState().viewport).toEqual({ x: 250, y: -120, zoom: 1.75 });
      expect(listener).toHaveBeenCalledWith(store.getState());
    });
  });
});
