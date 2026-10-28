import { describe, it, expect, vi } from 'vitest';
import { AtollStore } from '../src/state/store';
import { AtollNode, AtollEdge } from '../src/state/types';

describe('AtollStore Undo/Redo & State Hardening Suite', () => {
  it('starts with empty history and canUndo / canRedo as false', () => {
    const store = new AtollStore();
    expect(store.canUndo()).toBe(false);
    expect(store.canRedo()).toBe(false);
    expect(store.undo()).toBe(false);
    expect(store.redo()).toBe(false);
  });

  it('undoes and redoes single node addition', () => {
    const store = new AtollStore();
    const node: AtollNode = {
      id: 'node-1',
      type: 'memo',
      x: 100,
      y: 100,
      width: 260,
      height: 140,
      title: 'Idea 1',
    };

    store.addNode(node);
    expect(store.getState().nodes['node-1']).toBeDefined();
    expect(store.canUndo()).toBe(true);
    expect(store.canRedo()).toBe(false);

    // Undo addition
    const undone = store.undo();
    expect(undone).toBe(true);
    expect(store.getState().nodes['node-1']).toBeUndefined();
    expect(store.canUndo()).toBe(false);
    expect(store.canRedo()).toBe(true);

    // Redo addition
    const redone = store.redo();
    expect(redone).toBe(true);
    expect(store.getState().nodes['node-1']).toBeDefined();
    expect(store.canUndo()).toBe(true);
    expect(store.canRedo()).toBe(false);
  });

  it('undoes node removal and restores the node and its properties', () => {
    const store = new AtollStore();
    const node: AtollNode = {
      id: 'node-to-delete',
      type: 'code',
      x: 200,
      y: 300,
      width: 300,
      height: 200,
      title: 'Code Sandbox',
      content: 'console.log("hello")',
    };

    store.addNode(node);
    store.removeNode(node.id);
    expect(store.getState().nodes['node-to-delete']).toBeUndefined();

    // Undo delete
    store.undo();
    const restored = store.getState().nodes['node-to-delete'];
    expect(restored).toBeDefined();
    expect(restored.title).toBe('Code Sandbox');
    expect(restored.content).toBe('console.log("hello")');
    expect(restored.x).toBe(200);
    expect(restored.y).toBe(300);
  });

  it('undoes and redoes edge addition and deletion', () => {
    const store = new AtollStore();
    const edge: AtollEdge = {
      id: 'edge-1-2',
      sourceNodeId: 'node-1',
      targetNodeId: 'node-2',
    };

    store.addEdge(edge);
    expect(store.getState().edges['edge-1-2']).toBeDefined();

    store.removeEdge('edge-1-2');
    expect(store.getState().edges['edge-1-2']).toBeUndefined();

    // Undo edge removal
    store.undo();
    expect(store.getState().edges['edge-1-2']).toBeDefined();

    // Undo edge addition
    store.undo();
    expect(store.getState().edges['edge-1-2']).toBeUndefined();

    // Redo edge addition
    store.redo();
    expect(store.getState().edges['edge-1-2']).toBeDefined();
  });

  it('batches multiple mutations into a single undo step', () => {
    const store = new AtollStore();

    store.batch(() => {
      store.addNode({ id: 'b-node-1', type: 'memo', x: 0, y: 0, width: 100, height: 100 });
      store.addNode({ id: 'b-node-2', type: 'memo', x: 150, y: 0, width: 100, height: 100 });
      store.addEdge({ id: 'b-edge-1', sourceNodeId: 'b-node-1', targetNodeId: 'b-node-2' });
    });

    expect(store.getState().nodes['b-node-1']).toBeDefined();
    expect(store.getState().nodes['b-node-2']).toBeDefined();
    expect(store.getState().edges['b-edge-1']).toBeDefined();

    // Single undo reverts all three batched operations
    store.undo();
    expect(store.getState().nodes['b-node-1']).toBeUndefined();
    expect(store.getState().nodes['b-node-2']).toBeUndefined();
    expect(store.getState().edges['b-edge-1']).toBeUndefined();

    // Single redo restores all three
    store.redo();
    expect(store.getState().nodes['b-node-1']).toBeDefined();
    expect(store.getState().nodes['b-node-2']).toBeDefined();
    expect(store.getState().edges['b-edge-1']).toBeDefined();
  });

  it('undoes vault stash and restore operations', () => {
    const store = new AtollStore();
    const node: AtollNode = { id: 'stash-node', type: 'memo', x: 50, y: 50, width: 100, height: 100, title: 'Vaulted' };

    store.addNode(node);
    store.stashToVault('stash-node');

    expect(store.getState().nodes['stash-node']).toBeUndefined();
    expect(store.getState().vault.some((n) => n.id === 'stash-node')).toBe(true);

    // Undo stash
    store.undo();
    expect(store.getState().nodes['stash-node']).toBeDefined();
    expect(store.getState().vault.some((n) => n.id === 'stash-node')).toBe(false);
  });

  it('slides history window up to maxHistorySize (50) without memory overflow', () => {
    const store = new AtollStore();

    for (let i = 0; i < 70; i++) {
      store.addNode({
        id: `slide-node-${i}`,
        type: 'memo',
        x: i * 10,
        y: i * 10,
        width: 100,
        height: 100,
      });
    }

    // Can undo up to 50 times
    let undoCount = 0;
    while (store.canUndo()) {
      store.undo();
      undoCount++;
    }

    expect(undoCount).toBe(50);
    expect(store.canUndo()).toBe(false);
  });

  it('notifies subscribers on undo and redo', () => {
    const store = new AtollStore();
    const listener = vi.fn();
    store.subscribe(listener);

    store.addNode({ id: 'notify-node', type: 'memo', x: 10, y: 10, width: 100, height: 100 });
    expect(listener).toHaveBeenCalledTimes(1);

    store.undo();
    expect(listener).toHaveBeenCalledTimes(2);

    store.redo();
    expect(listener).toHaveBeenCalledTimes(3);
  });
});
