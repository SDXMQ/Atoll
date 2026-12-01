/**
 * Project Atoll - Global State Types
 * Authoritative source: ORIGINAL_REQUEST.md & PROJECT.md
 */

export type PortPosition = 'top' | 'right' | 'bottom' | 'left';

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Supported Node Types in Atoll:
 * - 'memo': 💡 Memo note card
 * - 'code': 💻 JS execution sandbox card
 * - 'preview': 🖼️ Sandbox output preview card
 * - 'capsule': 🔮 Subcanvas portal capsule node
 * - 'card': Standard generic canvas card
 * - 'stack': Compound stack container
 * - 'subcanvas': Subcanvas portal alias
 */
export type NodeType =
  | 'memo'
  | 'code'
  | 'preview'
  | 'capsule'
  | 'card'
  | 'stack'
  | 'subcanvas'
  | 'image'
  | 'video'
  | 'pdf';

/**
 * AtollNode represents any interactive node on the canvas.
 */
export interface AtollNode {
  id: string;
  type: NodeType;
  x: number;
  y: number;
  width: number;
  height: number;
  title?: string;
  content?: string;
  subcanvasId?: string | null;
  parentSubcanvasId?: string | null;
  stackId?: string;
  isSymbolicLink?: boolean;
  symbolicTargetId?: string;
  metadata?: Record<string, unknown>;
}

/**
 * AtollEdge represents a directed cubic bezier wire connecting two node ports.
 * Supports canonical (sourceNodeId/targetNodeId) and legacy alias (fromNodeId/toNodeId).
 */
export interface AtollEdge {
  id: string;
  sourceNodeId?: string;
  sourcePort?: PortPosition;
  targetNodeId?: string;
  targetPort?: PortPosition;
  // Interop aliases for existing test suite
  fromNodeId?: string;
  fromPort?: PortPosition;
  toNodeId?: string;
  toPort?: PortPosition;
  subcanvasId?: string | null;
}

/**
 * CompoundStack represents a rigid vertical stack of docked nodes (e.g. memo + code + preview).
 */
export interface CompoundStack {
  id: string;
  nodeIds: string[];
  x?: number;
  y?: number;
}

/**
 * Subcanvas represents an isolated nested canvas workspace.
 */
export interface Subcanvas {
  id: string;
  parentSubcanvasId: string | null;
  title: string;
  nodeIds: string[];
}

/**
 * Viewport represents infinite canvas camera transformation.
 */
export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

/**
 * Vault stores stashed cards removed from the active canvas.
 */
export type Vault = AtollNode[];

/**
 * AtollState is the complete global state tree.
 */
export interface AtollState {
  currentSubcanvasId: string | null; // null indicates root canvas
  nodes: Record<string, AtollNode>;
  edges: Record<string, AtollEdge>;
  stacks: Record<string, CompoundStack>;
  vault: Vault;
  viewport: Viewport;
  subcanvases?: Record<string, Subcanvas>;
}

/**
 * Duck-typed interface for AtollStore
 */
export interface IAtollStore {
  getState(): AtollState;
  addNode(node: AtollNode): void;
  removeNode(nodeId: string): void;
  updateNodePosition(nodeId: string, x: number, y: number): void;
  updateNodeGeometrySilently?(
    updates: Record<string, Partial<Pick<AtollNode, 'x' | 'y' | 'width' | 'height'>>>
  ): void;
  addEdge(edge: AtollEdge): void;
  removeEdge(edgeId: string): void;
  combineToStack(stackId: string, nodeIds: string[]): void;
  detachFromStack(stackId: string, nodeId: string, newPosition: Point): void;
  enterSubcanvas(subcanvasId: string): void;
  exitToParentSubcanvas(): void;
  ejectNodeToParent(nodeId: string): void;
  stashToVault(nodeId: string): void;
  restoreFromVault(nodeId: string, targetPosition: Point): void;
  removeFromVault(nodeId: string): void;
  setViewport(x: number, y: number, zoom: number): void;
  setViewport(viewport: Viewport): void;
  createSubcanvas(title: string, parentSubcanvasId?: string | null): string;
  removeSubcanvas(subcanvasId: string): void;
  renameSubcanvas(subcanvasId: string, title: string): void;
  hydrate(state: Partial<AtollState>): void;
  resetToDefault(): void;
  subscribe(listener: (state: AtollState) => void): () => void;
  undo(): boolean;
  redo(): boolean;
  canUndo(): boolean;
  canRedo(): boolean;
  clearHistory(): void;
  batch(fn: () => void): void;
}

export type AtollStore = IAtollStore;
