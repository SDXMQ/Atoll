import type { ReactFlowInstance } from '@xyflow/react';

let globalFlowInstance: ReactFlowInstance | null = null;
let activeResizingNodeId: string | null = null;

export function setGlobalFlowInstance(instance: ReactFlowInstance | null): void {
  globalFlowInstance = instance;
}

export function getGlobalFlowInstance(): ReactFlowInstance | null {
  return globalFlowInstance;
}

export function setActiveResizingNodeId(nodeId: string | null): void {
  activeResizingNodeId = nodeId;
}

export function getActiveResizingNodeId(): string | null {
  return activeResizingNodeId;
}

let spawnCount = 0;
let lastSpawnTime = 0;

/**
 * Calculates Flow world coordinates corresponding to the center of the currently visible screen viewport.
 * Seamlessly accounts for active pan position (viewport x/y) and zoom scale.
 * Applies a cascading offset on consecutive spawns to prevent blocks from stacking directly on top of each other.
 */
export function getCurrentViewportCenter(offsetRange: number = 20): { x: number; y: number } {
  const now = Date.now();
  if (now - lastSpawnTime > 4000) {
    spawnCount = 0;
  }
  const cascadeOffset = (spawnCount % 7) * 36;
  spawnCount++;
  lastSpawnTime = now;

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
      x: Math.round(worldCenterX - 130 + cascadeOffset + jitterX),
      y: Math.round(worldCenterY - 70 + cascadeOffset + jitterY),
    };
  }

  // Fallback coordinates when canvas is not yet initialized
  return {
    x: Math.round(200 + cascadeOffset + jitterX),
    y: Math.round(150 + cascadeOffset + jitterY),
  };
}

/**
 * Nudges a spawn position along a diagonal cascade so consecutive creations
 * do not stack directly on top of existing blocks in the active canvas.
 */
export function findNonOverlappingPosition(
  base: { x: number; y: number },
  existingNodes: ReadonlyArray<{ x: number; y: number }>,
  step = 36
): { x: number; y: number } {
  let x = base.x;
  let y = base.y;
  for (let attempt = 0; attempt < 12; attempt++) {
    const collides = existingNodes.some(
      (n) => Math.abs((n.x || 0) - x) < 28 && Math.abs((n.y || 0) - y) < 28
    );
    if (!collides) break;
    x += step;
    y += step;
  }
  return { x: Math.round(x), y: Math.round(y) };
}

/**
 * Smoothly pans/centers the canvas viewport onto a target block.
 */
export function focusNodeInViewport(
  node: { x: number; y: number; width?: number; height?: number },
  options?: { duration?: number }
): boolean {
  if (!globalFlowInstance) {
    return false;
  }

  const centerX = (node.x || 0) + (node.width || 260) / 2;
  const centerY = (node.y || 0) + (node.height || 120) / 2;
  const currentZoom = globalFlowInstance.getViewport().zoom || 1;
  const targetZoom = Math.max(currentZoom, 0.95);

  globalFlowInstance.setCenter(centerX, centerY, {
    zoom: targetZoom,
    duration: options?.duration ?? 200,
  });
  return true;
}
