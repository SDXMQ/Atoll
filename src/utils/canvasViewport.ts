import type { ReactFlowInstance } from '@xyflow/react';

let globalFlowInstance: ReactFlowInstance | null = null;

export function setGlobalFlowInstance(instance: ReactFlowInstance | null): void {
  globalFlowInstance = instance;
}

export function getGlobalFlowInstance(): ReactFlowInstance | null {
  return globalFlowInstance;
}

/**
 * Calculates Flow world coordinates corresponding to the center of the currently visible screen viewport.
 * Seamlessly accounts for active pan position (viewport x/y) and zoom scale.
 */
export function getCurrentViewportCenter(offsetRange: number = 30): { x: number; y: number } {
  const jitterX = Math.random() * offsetRange * 2 - offsetRange;
  const jitterY = Math.random() * offsetRange * 2 - offsetRange;

  if (globalFlowInstance) {
    const vp = globalFlowInstance.getViewport();
    const screenW = typeof window !== 'undefined' ? window.innerWidth : 1200;
    const screenH = typeof window !== 'undefined' ? window.innerHeight : 800;

    // Convert screen center to flow world coordinates
    const worldCenterX = (screenW / 2 - vp.x) / (vp.zoom || 1);
    const worldCenterY = (screenH / 2 - vp.y) / (vp.zoom || 1);

    return {
      x: Math.round(worldCenterX - 130 + jitterX),
      y: Math.round(worldCenterY - 70 + jitterY),
    };
  }

  // Fallback coordinates when canvas is not yet initialized
  return {
    x: Math.round(200 + jitterX),
    y: Math.round(150 + jitterY),
  };
}
