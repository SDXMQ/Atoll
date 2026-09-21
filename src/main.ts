/**
 * Project Atoll - Main Application Entry Point
 * Wires AtollStore, CanvasViewport, EdgeLayer, and CanvasNode lifecycle.
 */

import './style.css';
import { AtollStore } from './state/store';
import { CanvasViewport } from './canvas/CanvasViewport';
import { CanvasNode } from './canvas/CanvasNode';
import { EdgeLayer } from './canvas/EdgeLayer';
import { AtollState } from './state/types';

function initAtoll() {
  const appContainer = document.getElementById('app') ?? document.body;
  const store = new AtollStore();

  const viewport = new CanvasViewport(appContainer, store, {
    minZoom: 0.1,
    maxZoom: 5.0,
    zoomSensitivity: 0.0015,
    baseGridPitch: 24,
  });

  const worldElement = viewport.getWorldElement();
  const edgeLayer = new EdgeLayer(store, worldElement);
  const nodeMap = new Map<string, CanvasNode>();

  const syncNodes = (state: AtollState) => {
    const currentSubcanvasId = state.currentSubcanvasId ?? null;
    const activeNodes = Object.values(state.nodes).filter(
      (n) => (n.subcanvasId ?? null) === currentSubcanvasId
    );
    const activeNodeIds = new Set(activeNodes.map((n) => n.id));

    // Destroy nodes no longer in active workspace
    for (const [id, nodeInstance] of nodeMap.entries()) {
      if (!activeNodeIds.has(id)) {
        nodeInstance.destroy();
        nodeMap.delete(id);
      }
    }

    // Add or update active nodes
    for (const nodeData of activeNodes) {
      const existing = nodeMap.get(nodeData.id);
      if (existing) {
        existing.update(nodeData);
      } else {
        const nodeInstance = new CanvasNode(nodeData, store, worldElement, {
          onPortDragStart: (nodeId, port, event, portElement) => {
            edgeLayer.startDrafting(nodeId, port, event, portElement);
          },
          onDragMove: (nodeId, x, y) => {
            edgeLayer.updateNodeDraftPosition(nodeId, x, y);
          },
        });
        nodeMap.set(nodeData.id, nodeInstance);
      }
    }
  };

  store.subscribe(syncNodes);
  syncNodes(store.getState());

  // Expose global runtime context for inspection and testing
  (window as any).__ATOLL_APP__ = {
    store,
    viewport,
    edgeLayer,
    nodeMap,
  };

  console.log('Project Atoll: Canvas Engine Initialized');
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAtoll);
  } else {
    initAtoll();
  }
}
