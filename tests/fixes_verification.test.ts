import { describe, it, expect } from 'vitest';
import { AtollStore } from '../src/state/store';
import { generateId } from '../src/utils/id';
import { getCurrentViewportCenter } from '../src/utils/canvasViewport';

describe('Fixes Verification Test Suite', () => {
  it('generateId generates unique IDs and prevents collisions', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const id = generateId('block');
      expect(ids.has(id)).toBe(false);
      ids.add(id);
      expect(id.startsWith('block-')).toBe(true);
    }
  });

  it('removeSubcanvas cascades child nodes and edges to parent canvas preventing orphans', () => {
    const store = new AtollStore();
    const subId = store.createSubcanvas('Sub Area');

    store.addNode({
      id: 'node-child-1',
      type: 'memo',
      x: 10,
      y: 10,
      width: 200,
      height: 100,
      subcanvasId: subId,
    });

    store.addEdge({
      id: 'edge-child-1',
      sourceNodeId: 'node-child-1',
      targetNodeId: 'node-child-1',
      subcanvasId: subId,
    });

    expect(store.getState().nodes['node-child-1'].subcanvasId).toBe(subId);
    expect(store.getState().edges['edge-child-1'].subcanvasId).toBe(subId);

    // Remove subcanvas
    store.removeSubcanvas(subId);

    // Subcanvas is deleted
    expect(store.getState().subcanvases?.[subId]).toBeUndefined();

    // Child nodes and edges must be safely elevated to root (undefined / null) rather than remaining orphaned
    const elevatedNode = store.getState().nodes['node-child-1'];
    expect(elevatedNode).toBeDefined();
    expect(elevatedNode.subcanvasId).toBeUndefined();

    const elevatedEdge = store.getState().edges['edge-child-1'];
    expect(elevatedEdge).toBeDefined();
    expect(elevatedEdge.subcanvasId).toBeNull();
  });

  it('getCurrentViewportCenter applies cascading offsets to consecutive calls', () => {
    const c1 = getCurrentViewportCenter(0);
    const c2 = getCurrentViewportCenter(0);
    expect(c2.x).toBeGreaterThan(c1.x);
    expect(c2.y).toBeGreaterThan(c1.y);
  });
});
