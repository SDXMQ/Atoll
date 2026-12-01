/**
 * src/math/docking.ts
 * Pure TypeScript module for AABB Magnet Docking & Alignment Calculations.
 */

import type { AtollEdge, PortPosition } from '../state/types';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type DockSide = 'top' | 'bottom' | 'left' | 'right';
export type Alignment = 'start' | 'center' | 'end';

export interface DockSnapResult {
  isSnapped: boolean;
  snappedX: number;
  snappedY: number;
  side?: DockSide;
  alignment?: Alignment;
  guideline?: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  };
}

interface CandidateSnap {
  side: DockSide;
  snappedX: number;
  snappedY: number;
  alignment?: Alignment;
  primaryDistance: number;
  secondaryDistance: number;
  guideline: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  };
}

/**
 * Calculates AABB magnet dock snapping between a dragged rectangle and a static target rectangle.
 * Evaluates 4 docking sides (bottom, top, right, left) and 3 alignment points (start, center, end).
 *
 * @param dragRect - The moving rectangle being dragged
 * @param targetRect - The static target rectangle to dock onto
 * @param threshold - The magnetic snap distance threshold in pixels (default: 28)
 * @returns DockSnapResult with snap status, snapped coordinates, dock side, alignment, and guideline
 */
export function calculateAABBDockSnap(
  dragRect: Rect,
  targetRect: Rect,
  threshold: number = 28
): DockSnapResult {
  const candidates: CandidateSnap[] = [];

  // =========================================================================
  // 1. Vertical Docking: BOTTOM (dragRect docks below targetRect)
  // =========================================================================
  const bottomDist = Math.abs(dragRect.y - (targetRect.y + targetRect.height));
  // Secondary projection condition: Horizontal overlap or proximity
  const horizontalOverlapBottom =
    Math.max(dragRect.x, targetRect.x) <=
    Math.min(dragRect.x + dragRect.width, targetRect.x + targetRect.width) + threshold;

  if (bottomDist <= threshold && horizontalOverlapBottom) {
    const snappedY = targetRect.y + targetRect.height;
    const { snappedX, alignment, secondaryDistance } = computeHorizontalAlignment(
      dragRect,
      targetRect,
      threshold
    );

    candidates.push({
      side: 'bottom',
      snappedX,
      snappedY,
      alignment,
      primaryDistance: bottomDist,
      secondaryDistance,
      guideline: {
        x1: Math.min(snappedX, targetRect.x) - 12,
        y1: snappedY,
        x2: Math.max(snappedX + dragRect.width, targetRect.x + targetRect.width) + 12,
        y2: snappedY,
      },
    });
  }

  // =========================================================================
  // 2. Vertical Docking: TOP (dragRect docks above targetRect)
  // =========================================================================
  const topDist = Math.abs(dragRect.y + dragRect.height - targetRect.y);
  const horizontalOverlapTop =
    Math.max(dragRect.x, targetRect.x) <=
    Math.min(dragRect.x + dragRect.width, targetRect.x + targetRect.width) + threshold;

  if (topDist <= threshold && horizontalOverlapTop) {
    const snappedY = targetRect.y - dragRect.height;
    const { snappedX, alignment, secondaryDistance } = computeHorizontalAlignment(
      dragRect,
      targetRect,
      threshold
    );

    candidates.push({
      side: 'top',
      snappedX,
      snappedY,
      alignment,
      primaryDistance: topDist,
      secondaryDistance,
      guideline: {
        x1: Math.min(snappedX, targetRect.x) - 12,
        y1: targetRect.y,
        x2: Math.max(snappedX + dragRect.width, targetRect.x + targetRect.width) + 12,
        y2: targetRect.y,
      },
    });
  }

  // =========================================================================
  // 3. Horizontal Docking: RIGHT (dragRect docks to the right of targetRect)
  // =========================================================================
  const rightDist = Math.abs(dragRect.x - (targetRect.x + targetRect.width));
  const verticalOverlapRight =
    Math.max(dragRect.y, targetRect.y) <=
    Math.min(dragRect.y + dragRect.height, targetRect.y + targetRect.height) + threshold;

  if (rightDist <= threshold && verticalOverlapRight) {
    const snappedX = targetRect.x + targetRect.width;
    const { snappedY, alignment, secondaryDistance } = computeVerticalAlignment(
      dragRect,
      targetRect,
      threshold
    );

    candidates.push({
      side: 'right',
      snappedX,
      snappedY,
      alignment,
      primaryDistance: rightDist,
      secondaryDistance,
      guideline: {
        x1: snappedX,
        y1: Math.min(snappedY, targetRect.y) - 12,
        x2: snappedX,
        y2: Math.max(snappedY + dragRect.height, targetRect.y + targetRect.height) + 12,
      },
    });
  }

  // =========================================================================
  // 4. Horizontal Docking: LEFT (dragRect docks to the left of targetRect)
  // =========================================================================
  const leftDist = Math.abs(dragRect.x + dragRect.width - targetRect.x);
  const verticalOverlapLeft =
    Math.max(dragRect.y, targetRect.y) <=
    Math.min(dragRect.y + dragRect.height, targetRect.y + targetRect.height) + threshold;

  if (leftDist <= threshold && verticalOverlapLeft) {
    const snappedX = targetRect.x - dragRect.width;
    const { snappedY, alignment, secondaryDistance } = computeVerticalAlignment(
      dragRect,
      targetRect,
      threshold
    );

    candidates.push({
      side: 'left',
      snappedX,
      snappedY,
      alignment,
      primaryDistance: leftDist,
      secondaryDistance,
      guideline: {
        x1: targetRect.x,
        y1: Math.min(snappedY, targetRect.y) - 12,
        x2: targetRect.x,
        y2: Math.max(snappedY + dragRect.height, targetRect.y + targetRect.height) + 12,
      },
    });
  }

  // =========================================================================
  // Arbitration: Choose candidate with lowest cost: primary + 0.35 * secondary
  // =========================================================================
  if (candidates.length === 0) {
    return {
      isSnapped: false,
      snappedX: dragRect.x,
      snappedY: dragRect.y,
    };
  }

  // Stable sort: lowest score first; if tied, preserve preference (bottom > top > right > left)
  candidates.sort((a, b) => {
    const scoreA = a.primaryDistance + 0.35 * a.secondaryDistance;
    const scoreB = b.primaryDistance + 0.35 * b.secondaryDistance;
    return scoreA - scoreB;
  });

  const best = candidates[0];

  return {
    isSnapped: true,
    snappedX: best.snappedX,
    snappedY: best.snappedY,
    side: best.side,
    alignment: best.alignment,
    guideline: best.guideline,
  };
}

/**
 * Computes horizontal alignment (start, center, end) when docking vertically.
 * Clamps coordinates to target boundary when disjoint so blocks never float in mid-air.
 */
function computeHorizontalAlignment(
  dragRect: Rect,
  targetRect: Rect,
  threshold: number
): { snappedX: number; alignment?: Alignment; secondaryDistance: number } {
  const startDist = Math.abs(dragRect.x - targetRect.x);
  const dragCenterX = dragRect.x + dragRect.width / 2;
  const targetCenterX = targetRect.x + targetRect.width / 2;
  const centerDist = Math.abs(dragCenterX - targetCenterX);
  const endDist = Math.abs(dragRect.x + dragRect.width - (targetRect.x + targetRect.width));

  const aligns: { alignment: Alignment; snappedX: number; distance: number }[] = [];

  if (startDist <= threshold) {
    aligns.push({ alignment: 'start', snappedX: targetRect.x, distance: startDist });
  }
  if (centerDist <= threshold) {
    aligns.push({
      alignment: 'center',
      snappedX: targetRect.x + (targetRect.width - dragRect.width) / 2,
      distance: centerDist,
    });
  }
  if (endDist <= threshold) {
    aligns.push({
      alignment: 'end',
      snappedX: targetRect.x + targetRect.width - dragRect.width,
      distance: endDist,
    });
  }

  if (aligns.length === 0) {
    let clampedX = dragRect.x;
    const minOverlap = Math.min(dragRect.width, 24);
    // If completely disjoint to the right, clamp to maintain contact with targetRect right edge
    if (dragRect.x >= targetRect.x + targetRect.width) {
      clampedX = targetRect.x + targetRect.width - minOverlap;
    } else if (dragRect.x + dragRect.width <= targetRect.x) {
      // If completely disjoint to the left, clamp to maintain contact with targetRect left edge
      clampedX = targetRect.x - dragRect.width + minOverlap;
    }

    return {
      snappedX: clampedX,
      alignment: undefined,
      secondaryDistance: Math.abs(clampedX - dragRect.x),
    };
  }

  aligns.sort((a, b) => a.distance - b.distance);
  return {
    snappedX: aligns[0].snappedX,
    alignment: aligns[0].alignment,
    secondaryDistance: aligns[0].distance,
  };
}

/**
 * Computes vertical alignment (start, center, end) when docking horizontally.
 * Clamps coordinates to target boundary when disjoint so blocks never float in mid-air.
 */
function computeVerticalAlignment(
  dragRect: Rect,
  targetRect: Rect,
  threshold: number
): { snappedY: number; alignment?: Alignment; secondaryDistance: number } {
  const startDist = Math.abs(dragRect.y - targetRect.y);
  const dragCenterY = dragRect.y + dragRect.height / 2;
  const targetCenterY = targetRect.y + targetRect.height / 2;
  const centerDist = Math.abs(dragCenterY - targetCenterY);
  const endDist = Math.abs(dragRect.y + dragRect.height - (targetRect.y + targetRect.height));

  const aligns: { alignment: Alignment; snappedY: number; distance: number }[] = [];

  if (startDist <= threshold) {
    aligns.push({ alignment: 'start', snappedY: targetRect.y, distance: startDist });
  }
  if (centerDist <= threshold) {
    aligns.push({
      alignment: 'center',
      snappedY: targetRect.y + (targetRect.height - dragRect.height) / 2,
      distance: centerDist,
    });
  }
  if (endDist <= threshold) {
    aligns.push({
      alignment: 'end',
      snappedY: targetRect.y + targetRect.height - dragRect.height,
      distance: endDist,
    });
  }

  if (aligns.length === 0) {
    let clampedY = dragRect.y;
    const minOverlap = Math.min(dragRect.height, 24);
    // If completely disjoint to the bottom, clamp to maintain contact with targetRect bottom edge
    if (dragRect.y >= targetRect.y + targetRect.height) {
      clampedY = targetRect.y + targetRect.height - minOverlap;
    } else if (dragRect.y + dragRect.height <= targetRect.y) {
      // If completely disjoint to the top, clamp to maintain contact with targetRect top edge
      clampedY = targetRect.y - dragRect.height + minOverlap;
    }

    return {
      snappedY: clampedY,
      alignment: undefined,
      secondaryDistance: Math.abs(clampedY - dragRect.y),
    };
  }

  aligns.sort((a, b) => a.distance - b.distance);
  return {
    snappedY: aligns[0].snappedY,
    alignment: aligns[0].alignment,
    secondaryDistance: aligns[0].distance,
  };
}

/**
 * Determines whether two rectangles are physically docked/touching along their edges.
 */
export function areRectsDocked(rectA: Rect, rectB: Rect, tolerance: number = 4): boolean {
  return getDockSide(rectA, rectB, tolerance) !== null;
}

/**
 * Returns the side of `parentRect` on which `childRect` is physically docked/touching,
 * or `null` if they do not share an overlapping touching edge within `tolerance`.
 */
export function getDockSide(
  parentRect: Rect,
  childRect: Rect,
  tolerance: number = 6
): DockSide | null {
  const verticalOverlap =
    Math.max(parentRect.y, childRect.y) <
    Math.min(parentRect.y + parentRect.height, childRect.y + childRect.height);

  if (verticalOverlap) {
    if (Math.abs(parentRect.x + parentRect.width - childRect.x) <= tolerance) {
      return 'right';
    }
    if (Math.abs(parentRect.x - (childRect.x + childRect.width)) <= tolerance) {
      return 'left';
    }
  }

  const horizontalOverlap =
    Math.max(parentRect.x, childRect.x) <
    Math.min(parentRect.x + parentRect.width, childRect.x + childRect.width);

  if (horizontalOverlap) {
    if (Math.abs(parentRect.y + parentRect.height - childRect.y) <= tolerance) {
      return 'bottom';
    }
    if (Math.abs(parentRect.y - (childRect.y + childRect.height)) <= tolerance) {
      return 'top';
    }
  }

  return null;
}

function computeCrossAxisCoord(
  prevParentStart: number,
  prevParentSize: number,
  nextParentStart: number,
  nextParentSize: number,
  prevChildStart: number,
  childSize: number,
  tolerance: number
): number {
  const prevChildCenter = prevChildStart + childSize / 2;
  const prevParentCenter = prevParentStart + prevParentSize / 2;

  if (Math.abs(prevChildCenter - prevParentCenter) <= tolerance) {
    return nextParentStart + (nextParentSize - childSize) / 2;
  }
  if (Math.abs(prevChildStart - prevParentStart) <= tolerance) {
    return nextParentStart;
  }
  if (Math.abs(prevChildStart + childSize - (prevParentStart + prevParentSize)) <= tolerance) {
    return nextParentStart + nextParentSize - childSize;
  }
  return prevChildStart + (nextParentStart - prevParentStart);
}

/**
 * Propagates size/position changes of `resizedId` through all transitively docked
 * neighbor blocks (via BFS) so snapped neighbors stay flush and properly aligned
 * without overlapping or detaching when a card grows or shrinks.
 */
export function reflowDockedCluster(
  resizedId: string,
  prevRects: Record<string, Rect>,
  nextRect: Rect,
  tolerance: number = 6
): Record<string, { x: number; y: number }> {
  if (!prevRects[resizedId]) {
    return {};
  }

  const visited = new Set<string>([resizedId]);
  const queue: string[] = [resizedId];
  const currentRects: Record<string, Rect> = {
    ...prevRects,
    [resizedId]: nextRect,
  };
  const moved: Record<string, { x: number; y: number }> = {};
  const allIds = Object.keys(prevRects);

  while (queue.length > 0) {
    const u = queue.shift()!;
    const prevU = prevRects[u];
    const nextU = currentRects[u];

    for (const v of allIds) {
      if (visited.has(v)) continue;
      const prevV = prevRects[v];
      const side = getDockSide(prevU, prevV, tolerance);
      if (!side) continue;

      let nx = prevV.x;
      let ny = prevV.y;

      if (side === 'bottom') {
        nx = computeCrossAxisCoord(
          prevU.x,
          prevU.width,
          nextU.x,
          nextU.width,
          prevV.x,
          prevV.width,
          tolerance
        );
        ny = nextU.y + nextU.height;
      } else if (side === 'top') {
        nx = computeCrossAxisCoord(
          prevU.x,
          prevU.width,
          nextU.x,
          nextU.width,
          prevV.x,
          prevV.width,
          tolerance
        );
        ny = nextU.y - prevV.height;
      } else if (side === 'right') {
        nx = nextU.x + nextU.width;
        ny = computeCrossAxisCoord(
          prevU.y,
          prevU.height,
          nextU.y,
          nextU.height,
          prevV.y,
          prevV.height,
          tolerance
        );
      } else if (side === 'left') {
        nx = nextU.x - prevV.width;
        ny = computeCrossAxisCoord(
          prevU.y,
          prevU.height,
          nextU.y,
          nextU.height,
          prevV.y,
          prevV.height,
          tolerance
        );
      }

      nx = Math.round(nx);
      ny = Math.round(ny);

      visited.add(v);
      currentRects[v] = {
        ...prevV,
        x: nx,
        y: ny,
      };
      queue.push(v);

      if (Math.abs(nx - prevV.x) >= 0.5 || Math.abs(ny - prevV.y) >= 0.5) {
        moved[v] = { x: nx, y: ny };
      }
    }
  }

  return moved;
}

/**
 * 4-Way Centered Magnet Snap.
 * Snaps strictly to the exact middle of the 4 faces:
 * 1. Right Center:  x = target.x + target.width, y = target.y + (target.height - drag.height) / 2
 * 2. Left Center:   x = target.x - drag.width,  y = target.y + (target.height - drag.height) / 2
 * 3. Bottom Center: x = target.x + (target.width - drag.width) / 2, y = target.y + target.height
 * 4. Top Center:    x = target.x + (target.width - drag.width) / 2, y = target.y - drag.height
 */
export function calculate4WayCenterSnap(
  dragRect: Rect,
  targetRect: Rect,
  threshold: number = 42
): DockSnapResult {
  const candidates: CandidateSnap[] = [];

  // 1. RIGHT CENTER: sits on right face of targetRect, vertically centered
  const rightTargetX = targetRect.x + targetRect.width;
  const rightTargetY = targetRect.y + (targetRect.height - dragRect.height) / 2;
  const rightDistX = Math.abs(dragRect.x - rightTargetX);
  const rightDistY = Math.abs(dragRect.y - rightTargetY);
  const maxSpanY = Math.max(threshold * 1.5, (targetRect.height + dragRect.height) / 2);

  if (rightDistX <= threshold && rightDistY <= maxSpanY) {
    candidates.push({
      side: 'right',
      snappedX: rightTargetX,
      snappedY: rightTargetY,
      alignment: 'center',
      primaryDistance: rightDistX,
      secondaryDistance: rightDistY,
      guideline: {
        x1: rightTargetX,
        y1: Math.min(rightTargetY, targetRect.y) - 12,
        x2: rightTargetX,
        y2: Math.max(rightTargetY + dragRect.height, targetRect.y + targetRect.height) + 12,
      },
    });
  }

  // 2. LEFT CENTER: sits on left face of targetRect, vertically centered
  const leftTargetX = targetRect.x - dragRect.width;
  const leftTargetY = targetRect.y + (targetRect.height - dragRect.height) / 2;
  const leftDistX = Math.abs(dragRect.x - leftTargetX);
  const leftDistY = Math.abs(dragRect.y - leftTargetY);

  if (leftDistX <= threshold && leftDistY <= maxSpanY) {
    candidates.push({
      side: 'left',
      snappedX: leftTargetX,
      snappedY: leftTargetY,
      alignment: 'center',
      primaryDistance: leftDistX,
      secondaryDistance: leftDistY,
      guideline: {
        x1: targetRect.x,
        y1: Math.min(leftTargetY, targetRect.y) - 12,
        x2: targetRect.x,
        y2: Math.max(leftTargetY + dragRect.height, targetRect.y + targetRect.height) + 12,
      },
    });
  }

  // 3. BOTTOM CENTER: sits on bottom face of targetRect, horizontally centered
  const bottomTargetX = targetRect.x + (targetRect.width - dragRect.width) / 2;
  const bottomTargetY = targetRect.y + targetRect.height;
  const bottomDistX = Math.abs(dragRect.x - bottomTargetX);
  const bottomDistY = Math.abs(dragRect.y - bottomTargetY);
  const maxSpanX = Math.max(threshold * 1.5, (targetRect.width + dragRect.width) / 2);

  if (bottomDistY <= threshold && bottomDistX <= maxSpanX) {
    candidates.push({
      side: 'bottom',
      snappedX: bottomTargetX,
      snappedY: bottomTargetY,
      alignment: 'center',
      primaryDistance: bottomDistY,
      secondaryDistance: bottomDistX,
      guideline: {
        x1: Math.min(bottomTargetX, targetRect.x) - 12,
        y1: bottomTargetY,
        x2: Math.max(bottomTargetX + dragRect.width, targetRect.x + targetRect.width) + 12,
        y2: bottomTargetY,
      },
    });
  }

  // 4. TOP CENTER: sits on top face of targetRect, horizontally centered
  const topTargetX = targetRect.x + (targetRect.width - dragRect.width) / 2;
  const topTargetY = targetRect.y - dragRect.height;
  const topDistX = Math.abs(dragRect.x - topTargetX);
  const topDistY = Math.abs(dragRect.y - topTargetY);

  if (topDistY <= threshold && topDistX <= maxSpanX) {
    candidates.push({
      side: 'top',
      snappedX: topTargetX,
      snappedY: topTargetY,
      alignment: 'center',
      primaryDistance: topDistY,
      secondaryDistance: topDistX,
      guideline: {
        x1: Math.min(topTargetX, targetRect.x) - 12,
        y1: targetRect.y,
        x2: Math.max(topTargetX + dragRect.width, targetRect.x + targetRect.width) + 12,
        y2: targetRect.y,
      },
    });
  }

  if (candidates.length === 0) {
    return {
      isSnapped: false,
      snappedX: dragRect.x,
      snappedY: dragRect.y,
    };
  }

  // Weight primary gap heavier than center deviation
  candidates.sort((a, b) => {
    const scoreA = a.primaryDistance * 1.2 + a.secondaryDistance * 0.8;
    const scoreB = b.primaryDistance * 1.2 + b.secondaryDistance * 0.8;
    return scoreA - scoreB;
  });

  const best = candidates[0];

  return {
    isSnapped: true,
    snappedX: best.snappedX,
    snappedY: best.snappedY,
    side: best.side,
    alignment: 'center',
    guideline: best.guideline,
  };
}

export interface DockContactInfo {
  draggedNodeId: string;
  draggedContactPort: PortPosition;
  targetNodeId: string;
  targetContactPort: PortPosition;
}

/**
 * Finds the best outer port for a node whose contact port is blocked by docking.
 *
 * For horizontal contact ('left' or 'right'):
 * - Prefers 'top' if free, then 'bottom', then opposite side ('right'/'left').
 *
 * For vertical contact ('top' or 'bottom'):
 * - Prefers 'right' if free, then 'left', then opposite side ('bottom'/'top').
 */
export function getBestAvailableOuterPort(
  blockedPort: PortPosition,
  usedPorts: Set<PortPosition>
): PortPosition {
  let candidates: PortPosition[];
  if (blockedPort === 'left' || blockedPort === 'right') {
    const opposite: PortPosition = blockedPort === 'left' ? 'right' : 'left';
    candidates = ['top', 'bottom', opposite];
  } else {
    const opposite: PortPosition = blockedPort === 'top' ? 'bottom' : 'top';
    candidates = ['right', 'left', opposite];
  }

  for (const candidate of candidates) {
    if (!usedPorts.has(candidate)) {
      return candidate;
    }
  }

  return candidates[0];
}

/**
 * Given all edges and docking contact information between two nodes,
 * 1) Removes any direct edges connecting the two docked blocks (since they are now physically unified).
 * 2) Automatically reroutes any remaining edges connected to touching contact ports
 *    to open outer ports so that wires do not get trapped between the docked faces.
 */
export function rerouteEdgesOnDock(
  edges: AtollEdge[],
  contact: DockContactInfo
): { updatedEdges: AtollEdge[]; removedEdgeIds: string[]; reroutedCount: number } {
  const { draggedNodeId, draggedContactPort, targetNodeId, targetContactPort } = contact;

  const removedEdgeIds: string[] = [];

  // Filter out direct edges connecting the two docked nodes
  const nonDirectEdges: AtollEdge[] = [];
  for (const edge of edges) {
    const srcId = edge.sourceNodeId ?? edge.fromNodeId;
    const tgtId = edge.targetNodeId ?? edge.toNodeId;
    const isDirect =
      (srcId === draggedNodeId && tgtId === targetNodeId) ||
      (srcId === targetNodeId && tgtId === draggedNodeId);

    if (isDirect) {
      removedEdgeIds.push(edge.id);
    } else {
      nonDirectEdges.push(edge);
    }
  }

  // Gather all currently used ports for each node from remaining non-direct edges
  const usedPortsByNode = new Map<string, Set<PortPosition>>();
  const getUsedPorts = (nodeId: string) => {
    if (!usedPortsByNode.has(nodeId)) {
      usedPortsByNode.set(nodeId, new Set<PortPosition>());
    }
    return usedPortsByNode.get(nodeId)!;
  };

  for (const edge of nonDirectEdges) {
    const srcId = edge.sourceNodeId ?? edge.fromNodeId;
    const srcPort = edge.sourcePort ?? edge.fromPort;
    if (srcId && srcPort) {
      getUsedPorts(srcId).add(srcPort);
    }
    const tgtId = edge.targetNodeId ?? edge.toNodeId;
    const tgtPort = edge.targetPort ?? edge.toPort;
    if (tgtId && tgtPort) {
      getUsedPorts(tgtId).add(tgtPort);
    }
  }

  let reroutedCount = 0;
  const updatedEdges: AtollEdge[] = [];

  for (const edge of nonDirectEdges) {
    let modified = false;
    let newEdge = { ...edge };

    const srcId = edge.sourceNodeId ?? edge.fromNodeId;
    const srcPort = edge.sourcePort ?? edge.fromPort;
    const tgtId = edge.targetNodeId ?? edge.toNodeId;
    const tgtPort = edge.targetPort ?? edge.toPort;

    // Check draggedNode as source
    if (srcId === draggedNodeId && srcPort === draggedContactPort) {
      const used = getUsedPorts(draggedNodeId);
      const newPort = getBestAvailableOuterPort(draggedContactPort, used);
      used.delete(draggedContactPort);
      used.add(newPort);
      newEdge.sourcePort = newPort;
      if (newEdge.fromPort) newEdge.fromPort = newPort;
      modified = true;
    }

    // Check draggedNode as target
    if (tgtId === draggedNodeId && tgtPort === draggedContactPort) {
      const used = getUsedPorts(draggedNodeId);
      const newPort = getBestAvailableOuterPort(draggedContactPort, used);
      used.delete(draggedContactPort);
      used.add(newPort);
      newEdge.targetPort = newPort;
      if (newEdge.toPort) newEdge.toPort = newPort;
      modified = true;
    }

    // Check targetNode as source
    if (srcId === targetNodeId && srcPort === targetContactPort) {
      const used = getUsedPorts(targetNodeId);
      const newPort = getBestAvailableOuterPort(targetContactPort, used);
      used.delete(targetContactPort);
      used.add(newPort);
      newEdge.sourcePort = newPort;
      if (newEdge.fromPort) newEdge.fromPort = newPort;
      modified = true;
    }

    // Check targetNode as target
    if (tgtId === targetNodeId && tgtPort === targetContactPort) {
      const used = getUsedPorts(targetNodeId);
      const newPort = getBestAvailableOuterPort(targetContactPort, used);
      used.delete(targetContactPort);
      used.add(newPort);
      newEdge.targetPort = newPort;
      if (newEdge.toPort) newEdge.toPort = newPort;
      modified = true;
    }

    if (modified) {
      reroutedCount++;
      updatedEdges.push(newEdge);
    } else {
      updatedEdges.push(edge);
    }
  }

  return { updatedEdges, removedEdgeIds, reroutedCount };
}
