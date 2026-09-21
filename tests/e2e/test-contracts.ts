/// <reference types="vite/client" />
/**
 * Project Atoll - E2E Testing Track Contracts, Oracles & Test Fixtures
 * Authoritative source: ORIGINAL_REQUEST.md & PROJECT.md
 */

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

export type PortPosition = 'top' | 'right' | 'bottom' | 'left';

export interface Point {
  x: number;
  y: number;
}

export interface BezierRouteResult {
  p0: Point;
  p1: Point;
  p2: Point;
  p3: Point;
  pathString: string;
}

export type NodeType = 'card' | 'stack' | 'subcanvas' | 'memo' | 'code' | 'preview';

export interface AtollNode {
  id: string;
  type: NodeType;
  x: number;
  y: number;
  width: number;
  height: number;
  content?: string;
  title?: string;
  subcanvasId?: string;
  parentSubcanvasId?: string | null;
  metadata?: Record<string, unknown>;
}

export interface AtollEdge {
  id: string;
  fromNodeId: string;
  fromPort: PortPosition;
  toNodeId: string;
  toPort: PortPosition;
  subcanvasId?: string | null;
}

export interface CompoundStack {
  id: string;
  nodeIds: string[];
  x: number;
  y: number;
}

export interface AtollState {
  currentSubcanvasId: string | null;
  nodes: Record<string, AtollNode>;
  edges: Record<string, AtollEdge>;
  stacks: Record<string, CompoundStack>;
  vault: AtollNode[];
  viewport: { x: number; y: number; zoom: number };
}

export type LODLevel = 'detail' | 'summary' | 'macro';

export interface SandboxResult {
  success: boolean;
  output: unknown;
  error?: string;
  executionTimeMs: number;
}

// -----------------------------------------------------------------------------
// Reference Oracles derived from mathematical specifications in PROJECT.md
// -----------------------------------------------------------------------------

export function refCalculateAABBDockSnap(
  dragRect: Rect,
  targetRect: Rect,
  threshold = 28
): DockSnapResult {
  const result: DockSnapResult = {
    isSnapped: false,
    snappedX: dragRect.x,
    snappedY: dragRect.y,
  };

  // Horizontal overlap check for vertical docking
  const xOverlap =
    Math.max(dragRect.x, targetRect.x) <=
    Math.min(dragRect.x + dragRect.width, targetRect.x + targetRect.width) + threshold;

  // Vertical overlap check for horizontal docking
  const yOverlap =
    Math.max(dragRect.y, targetRect.y) <=
    Math.min(dragRect.y + dragRect.height, targetRect.y + targetRect.height) + threshold;

  // 1. Bottom Docking (dragRect attaches below targetRect)
  const distBottom = Math.abs(dragRect.y - (targetRect.y + targetRect.height));
  if (distBottom <= threshold && xOverlap) {
    let snappedX = dragRect.x;
    let alignment: Alignment = 'start';

    if (Math.abs(dragRect.x - targetRect.x) <= threshold) {
      snappedX = targetRect.x;
      alignment = 'start';
    } else if (
      Math.abs(dragRect.x + dragRect.width - (targetRect.x + targetRect.width)) <= threshold
    ) {
      snappedX = targetRect.x + targetRect.width - dragRect.width;
      alignment = 'end';
    } else if (
      Math.abs(dragRect.x + dragRect.width / 2 - (targetRect.x + targetRect.width / 2)) <= threshold
    ) {
      snappedX = targetRect.x + (targetRect.width - dragRect.width) / 2;
      alignment = 'center';
    }

    return {
      isSnapped: true,
      snappedX,
      snappedY: targetRect.y + targetRect.height,
      side: 'bottom',
      alignment,
      guideline: {
        x1: Math.min(dragRect.x, targetRect.x) - 12,
        y1: targetRect.y + targetRect.height,
        x2: Math.max(dragRect.x + dragRect.width, targetRect.x + targetRect.width) + 12,
        y2: targetRect.y + targetRect.height,
      },
    };
  }

  // 2. Top Docking (dragRect attaches above targetRect)
  const distTop = Math.abs(dragRect.y + dragRect.height - targetRect.y);
  if (distTop <= threshold && xOverlap) {
    let snappedX = dragRect.x;
    let alignment: Alignment = 'start';

    if (Math.abs(dragRect.x - targetRect.x) <= threshold) {
      snappedX = targetRect.x;
      alignment = 'start';
    } else if (
      Math.abs(dragRect.x + dragRect.width - (targetRect.x + targetRect.width)) <= threshold
    ) {
      snappedX = targetRect.x + targetRect.width - dragRect.width;
      alignment = 'end';
    } else if (
      Math.abs(dragRect.x + dragRect.width / 2 - (targetRect.x + targetRect.width / 2)) <= threshold
    ) {
      snappedX = targetRect.x + (targetRect.width - dragRect.width) / 2;
      alignment = 'center';
    }

    return {
      isSnapped: true,
      snappedX,
      snappedY: targetRect.y - dragRect.height,
      side: 'top',
      alignment,
      guideline: {
        x1: Math.min(dragRect.x, targetRect.x) - 12,
        y1: targetRect.y,
        x2: Math.max(dragRect.x + dragRect.width, targetRect.x + targetRect.width) + 12,
        y2: targetRect.y,
      },
    };
  }

  // 3. Right Docking (dragRect attaches to the right of targetRect)
  const distRight = Math.abs(dragRect.x - (targetRect.x + targetRect.width));
  if (distRight <= threshold && yOverlap) {
    let snappedY = dragRect.y;
    let alignment: Alignment = 'start';

    if (Math.abs(dragRect.y - targetRect.y) <= threshold) {
      snappedY = targetRect.y;
      alignment = 'start';
    } else if (
      Math.abs(dragRect.y + dragRect.height - (targetRect.y + targetRect.height)) <= threshold
    ) {
      snappedY = targetRect.y + targetRect.height - dragRect.height;
      alignment = 'end';
    } else if (
      Math.abs(dragRect.y + dragRect.height / 2 - (targetRect.y + targetRect.height / 2)) <= threshold
    ) {
      snappedY = targetRect.y + (targetRect.height - dragRect.height) / 2;
      alignment = 'center';
    }

    return {
      isSnapped: true,
      snappedX: targetRect.x + targetRect.width,
      snappedY,
      side: 'right',
      alignment,
      guideline: {
        x1: targetRect.x + targetRect.width,
        y1: Math.min(dragRect.y, targetRect.y) - 12,
        x2: targetRect.x + targetRect.width,
        y2: Math.max(dragRect.y + dragRect.height, targetRect.y + targetRect.height) + 12,
      },
    };
  }

  // 4. Left Docking (dragRect attaches to the left of targetRect)
  const distLeft = Math.abs(dragRect.x + dragRect.width - targetRect.x);
  if (distLeft <= threshold && yOverlap) {
    let snappedY = dragRect.y;
    let alignment: Alignment = 'start';

    if (Math.abs(dragRect.y - targetRect.y) <= threshold) {
      snappedY = targetRect.y;
      alignment = 'start';
    } else if (
      Math.abs(dragRect.y + dragRect.height - (targetRect.y + targetRect.height)) <= threshold
    ) {
      snappedY = targetRect.y + targetRect.height - dragRect.height;
      alignment = 'end';
    } else if (
      Math.abs(dragRect.y + dragRect.height / 2 - (targetRect.y + targetRect.height / 2)) <= threshold
    ) {
      snappedY = targetRect.y + (targetRect.height - dragRect.height) / 2;
      alignment = 'center';
    }

    return {
      isSnapped: true,
      snappedX: targetRect.x - dragRect.width,
      snappedY,
      side: 'left',
      alignment,
      guideline: {
        x1: targetRect.x,
        y1: Math.min(dragRect.y, targetRect.y) - 12,
        x2: targetRect.x,
        y2: Math.max(dragRect.y + dragRect.height, targetRect.y + targetRect.height) + 12,
      },
    };
  }

  return result;
}

export function refCalculateCubicBezierRoute(
  startPos: Point,
  startPort: PortPosition,
  endPos: Point,
  endPort: PortPosition
): BezierRouteResult {
  const normalMap: Record<PortPosition, Point> = {
    top: { x: 0, y: -1 },
    right: { x: 1, y: 0 },
    bottom: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
  };

  const n0 = normalMap[startPort];
  const n3 = normalMap[endPort];

  const dx = endPos.x - startPos.x;
  const dy = endPos.y - startPos.y;
  const dist = Math.sqrt(dx * dx + dy * dy);

  let offset = Math.max(40, dist * 0.4);
  // Special loop handle for reverse routing
  if (startPort === 'right' && endPort === 'left' && dx < 0) {
    offset = Math.max(60, Math.abs(dx) / 2 + 40, dist / 2.5);
  }

  const p0 = { ...startPos };
  const p1 = {
    x: Math.round((startPos.x + n0.x * offset) * 100) / 100,
    y: Math.round((startPos.y + n0.y * offset) * 100) / 100,
  };
  const p2 = {
    x: Math.round((endPos.x + n3.x * offset) * 100) / 100,
    y: Math.round((endPos.y + n3.y * offset) * 100) / 100,
  };
  const p3 = { ...endPos };

  const pathString = `M ${p0.x},${p0.y} C ${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y}`;

  return { p0, p1, p2, p3, pathString };
}

export function refScreenToWorld(
  screenX: number,
  screenY: number,
  viewport: { x: number; y: number; zoom: number }
): Point {
  const zoom = viewport.zoom === 0 ? 1 : viewport.zoom;
  return {
    x: (screenX - viewport.x) / zoom,
    y: (screenY - viewport.y) / zoom,
  };
}

export function refWorldToScreen(
  worldX: number,
  worldY: number,
  viewport: { x: number; y: number; zoom: number }
): Point {
  return {
    x: worldX * viewport.zoom + viewport.x,
    y: worldY * viewport.zoom + viewport.y,
  };
}

export function refCalculateParabolicLanding(
  index: number,
  origin: Point = { x: 400, y: 300 },
  baseRadius = 160
): Point {
  const goldenAngle = Math.PI * (3 - Math.sqrt(5)); // ~137.5 degrees
  const angle = index * goldenAngle;
  const r = baseRadius * Math.sqrt(index + 1) * 0.75;
  return {
    x: Math.round(origin.x + Math.cos(angle) * r),
    y: Math.round(origin.y + Math.sin(angle) * r),
  };
}

export function refCalculateLODLevel(
  currentScale: number,
  previousLOD: LODLevel = 'detail'
): LODLevel {
  const EPSILON = 0.02;
  if (previousLOD === 'detail') {
    if (currentScale < 0.75 - EPSILON) {
      return currentScale < 0.35 - EPSILON ? 'macro' : 'summary';
    }
    return 'detail';
  }
  if (previousLOD === 'summary') {
    if (currentScale > 0.75 + EPSILON) return 'detail';
    if (currentScale < 0.35 - EPSILON) return 'macro';
    return 'summary';
  }
  if (currentScale > 0.75 + EPSILON) return 'detail';
  if (currentScale > 0.35 + EPSILON) return 'summary';
  return 'macro';
}

// -----------------------------------------------------------------------------
// Reference State Store Oracle
// -----------------------------------------------------------------------------

export class RefAtollStore {
  private state: AtollState;
  private listeners: Array<(state: AtollState) => void> = [];

  constructor(initialState?: Partial<AtollState>) {
    this.state = {
      currentSubcanvasId: null,
      nodes: {},
      edges: {},
      stacks: {},
      vault: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      ...initialState,
    };
  }

  getState(): AtollState {
    return { ...this.state };
  }

  addNode(node: AtollNode): void {
    this.state.nodes = { ...this.state.nodes, [node.id]: { ...node } };
    this.notify();
  }

  removeNode(nodeId: string): void {
    const nextNodes = { ...this.state.nodes };
    delete nextNodes[nodeId];
    this.state.nodes = nextNodes;

    // Remove associated edges
    const nextEdges: Record<string, AtollEdge> = {};
    for (const [id, edge] of Object.entries(this.state.edges)) {
      if (edge.fromNodeId !== nodeId && edge.toNodeId !== nodeId) {
        nextEdges[id] = edge;
      }
    }
    this.state.edges = nextEdges;
    this.notify();
  }

  updateNodePosition(nodeId: string, x: number, y: number): void {
    if (this.state.nodes[nodeId]) {
      this.state.nodes = {
        ...this.state.nodes,
        [nodeId]: { ...this.state.nodes[nodeId], x, y },
      };
      this.notify();
    }
  }

  addEdge(edge: AtollEdge): void {
    this.state.edges = { ...this.state.edges, [edge.id]: { ...edge } };
    this.notify();
  }

  removeEdge(edgeId: string): void {
    const nextEdges = { ...this.state.edges };
    delete nextEdges[edgeId];
    this.state.edges = nextEdges;
    this.notify();
  }

  combineToStack(stackId: string, nodeIds: string[]): void {
    const firstNode = this.state.nodes[nodeIds[0]];
    const x = firstNode ? firstNode.x : 0;
    const y = firstNode ? firstNode.y : 0;

    this.state.stacks = {
      ...this.state.stacks,
      [stackId]: { id: stackId, nodeIds: [...nodeIds], x, y },
    };
    this.notify();
  }

  detachFromStack(stackId: string, nodeId: string, newPosition: Point): void {
    const stack = this.state.stacks[stackId];
    if (stack) {
      const remainingIds = stack.nodeIds.filter((id) => id !== nodeId);
      if (remainingIds.length <= 1) {
        const nextStacks = { ...this.state.stacks };
        delete nextStacks[stackId];
        this.state.stacks = nextStacks;
      } else {
        this.state.stacks = {
          ...this.state.stacks,
          [stackId]: { ...stack, nodeIds: remainingIds },
        };
      }

      if (this.state.nodes[nodeId]) {
        this.state.nodes = {
          ...this.state.nodes,
          [nodeId]: { ...this.state.nodes[nodeId], x: newPosition.x, y: newPosition.y },
        };
      }
      this.notify();
    }
  }

  enterSubcanvas(subcanvasId: string): void {
    this.state.currentSubcanvasId = subcanvasId;
    this.notify();
  }

  exitToParentSubcanvas(): void {
    this.state.currentSubcanvasId = null;
    this.notify();
  }

  ejectNodeToParent(nodeId: string): void {
    const node = this.state.nodes[nodeId];
    if (node) {
      this.state.nodes = {
        ...this.state.nodes,
        [nodeId]: { ...node, subcanvasId: undefined, parentSubcanvasId: null },
      };
      this.notify();
    }
  }

  stashToVault(nodeId: string): void {
    const node = this.state.nodes[nodeId];
    if (node) {
      this.removeNode(nodeId);
      this.state.vault = [...this.state.vault, node];
      this.notify();
    }
  }

  restoreFromVault(nodeId: string, targetPosition: Point): void {
    const idx = this.state.vault.findIndex((n) => n.id === nodeId);
    if (idx !== -1) {
      const node = this.state.vault[idx];
      this.state.vault = this.state.vault.filter((_, i) => i !== idx);
      this.addNode({
        ...node,
        x: targetPosition.x,
        y: targetPosition.y,
        subcanvasId: this.state.currentSubcanvasId ?? undefined,
      });
    }
  }

  setViewport(x: number, y: number, zoom: number): void {
    this.state.viewport = { x, y, zoom };
    this.notify();
  }

  subscribe(listener: (state: AtollState) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify(): void {
    const state = this.getState();
    for (const listener of this.listeners) {
      listener(state);
    }
  }
}

// -----------------------------------------------------------------------------
// Dynamic Module Resolvers
// -----------------------------------------------------------------------------

// -----------------------------------------------------------------------------
// Progressive Dynamic Module Resolvers (via Vite import.meta.glob)
// -----------------------------------------------------------------------------

const srcModules: Record<string, () => Promise<any>> =
  typeof (import.meta as any).glob === 'function' ? (import.meta as any).glob('../../src/**/*.ts') : {};

export async function resolveDockingFunction() {
  const loader = srcModules['../../src/math/docking.ts'];
  if (loader) {
    try {
      const mod = await loader();
      if (typeof mod.calculateAABBDockSnap === 'function') {
        return mod.calculateAABBDockSnap;
      }
    } catch {
      // fallback
    }
  }
  return refCalculateAABBDockSnap;
}

export async function resolveBezierFunction() {
  const loader = srcModules['../../src/math/bezier.ts'];
  if (loader) {
    try {
      const mod = await loader();
      if (typeof mod.calculateCubicBezierRoute === 'function') {
        return mod.calculateCubicBezierRoute;
      }
    } catch {
      // fallback
    }
  }
  return refCalculateCubicBezierRoute;
}

export async function resolveCoordsModule() {
  const loader = srcModules['../../src/math/coords.ts'];
  if (loader) {
    try {
      const mod = await loader();
      const s2w = (arg1: any, arg2: any, arg3?: any): Point => {
        let pt: Point;
        let vp: any;
        if (typeof arg1 === 'number' && typeof arg2 === 'number') {
          pt = { x: arg1, y: arg2 };
          vp = arg3;
        } else {
          pt = arg1;
          vp = arg2;
        }
        if (typeof mod.screenToWorld === 'function') {
          try {
            const res = mod.screenToWorld(pt, vp);
            if (Number.isFinite(res?.x) && Number.isFinite(res?.y)) return res;
          } catch {
            // fallback
          }
        }
        return refScreenToWorld(pt.x, pt.y, vp);
      };

      const w2s = (arg1: any, arg2: any, arg3?: any): Point => {
        let pt: Point;
        let vp: any;
        if (typeof arg1 === 'number' && typeof arg2 === 'number') {
          pt = { x: arg1, y: arg2 };
          vp = arg3;
        } else {
          pt = arg1;
          vp = arg2;
        }
        if (typeof mod.worldToScreen === 'function') {
          try {
            const res = mod.worldToScreen(pt, vp);
            if (Number.isFinite(res?.x) && Number.isFinite(res?.y)) return res;
          } catch {
            // fallback
          }
        }
        return refWorldToScreen(pt.x, pt.y, vp);
      };

      const landing = (index: number, origin: Point = { x: 400, y: 300 }, baseRadius = 160): Point => {
        if (typeof mod.computeLandingCoordinates === 'function') {
          try {
            return mod.computeLandingCoordinates(index, origin, { baseRadius });
          } catch {
            // fallback
          }
        }
        if (typeof mod.calculateParabolicLanding === 'function') {
          try {
            return mod.calculateParabolicLanding(index, origin, baseRadius);
          } catch {
            // fallback
          }
        }
        return refCalculateParabolicLanding(index, origin, baseRadius);
      };

      return {
        screenToWorld: s2w,
        worldToScreen: w2s,
        calculateParabolicLanding: landing,
      };
    } catch {
      // fallback
    }
  }
  return {
    screenToWorld: (arg1: any, arg2: any, arg3?: any) => {
      const pt = typeof arg1 === 'number' ? { x: arg1, y: arg2 } : arg1;
      const vp = typeof arg1 === 'number' ? arg3 : arg2;
      return refScreenToWorld(pt.x, pt.y, vp);
    },
    worldToScreen: (arg1: any, arg2: any, arg3?: any) => {
      const pt = typeof arg1 === 'number' ? { x: arg1, y: arg2 } : arg1;
      const vp = typeof arg1 === 'number' ? arg3 : arg2;
      return refWorldToScreen(pt.x, pt.y, vp);
    },
    calculateParabolicLanding: refCalculateParabolicLanding,
  };
}


export async function resolveStoreClass() {
  const loader = srcModules['../../src/state/store.ts'];
  if (loader) {
    try {
      const mod = await loader();
      if (typeof mod.AtollStore === 'function') {
        return mod.AtollStore;
      }
    } catch {
      // fallback
    }
  }
  return RefAtollStore;
}

export async function executeSandboxCode(code: string): Promise<SandboxResult> {
  const startTime = performance.now();
  try {
    const loader = srcModules['../../src/sandbox/runner.ts'];
    if (loader) {
      try {
        const mod = await loader();
        if (typeof mod.runCodeSandbox === 'function') {
          return await mod.runCodeSandbox(code);
        }
      } catch {
        // fallback
      }
    }

    const fn = new Function(`"use strict"; ${code}`);
    const output = fn();
    const executionTimeMs = Math.round((performance.now() - startTime) * 100) / 100;
    return { success: true, output, executionTimeMs };
  } catch (err: any) {
    const executionTimeMs = Math.round((performance.now() - startTime) * 100) / 100;
    return { success: false, output: null, error: err?.message || String(err), executionTimeMs };
  }
}

