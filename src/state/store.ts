/**
 * Project Atoll - AtollStore Global State Engine
 * Authoritative source: ORIGINAL_REQUEST.md & PROJECT.md
 */

import {
  AtollState,
  AtollNode,
  AtollEdge,
  Point,
  Viewport,
} from './types';

export class AtollStore {
  private state: AtollState;
  private listeners: Array<(state: AtollState) => void> = [];
  private subcanvasParentMap: Map<string, string | null> = new Map();
  private undoStack: AtollState[] = [];
  private redoStack: AtollState[] = [];
  private readonly maxHistorySize = 50;
  private isBatching = false;

  constructor(initialState?: Partial<AtollState>) {
    this.state = {
      currentSubcanvasId: null,
      nodes: {},
      edges: {},
      stacks: {},
      vault: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      subcanvases: {},
      ...initialState,
    };

    if (initialState?.subcanvases) {
      for (const [id, sub] of Object.entries(initialState.subcanvases)) {
        this.subcanvasParentMap.set(id, sub.parentSubcanvasId);
      }
    }
  }

  /**
   * Returns a snapshot copy of the current state tree.
   */
  getState(): AtollState {
    return { ...this.state };
  }

  /**
   * Adds or overwrites a node in the active state tree.
   * If node.subcanvasId is omitted and store is inside a subcanvas, assigns active subcanvasId.
   */
  addNode(node: AtollNode): void {
    this.pushHistory();
    const existingNode = this.state.nodes[node.id];
    const subcanvasId =
      node.subcanvasId === null
        ? undefined
        : node.subcanvasId !== undefined
          ? node.subcanvasId
          : existingNode !== undefined
            ? existingNode.subcanvasId
            : (this.state.currentSubcanvasId ?? undefined);

    const newNode: AtollNode = {
      ...node,
      subcanvasId,
    };

    // If node moved from an existing subcanvas to another canvas/root, clean up old subcanvas nodeIds
    if (existingNode?.subcanvasId && existingNode.subcanvasId !== subcanvasId) {
      const oldSubId = existingNode.subcanvasId;
      if (this.state.subcanvases?.[oldSubId]) {
        const oldSub = this.state.subcanvases[oldSubId];
        this.state.subcanvases = {
          ...this.state.subcanvases,
          [oldSubId]: {
            ...oldSub,
            nodeIds: oldSub.nodeIds.filter((id) => id !== node.id),
          },
        };
      }
    }

    this.state.nodes = {
      ...this.state.nodes,
      [node.id]: newNode,
    };

    if (subcanvasId && this.state.subcanvases?.[subcanvasId]) {
      const sub = this.state.subcanvases[subcanvasId];
      if (!sub.nodeIds.includes(node.id)) {
        this.state.subcanvases = {
          ...this.state.subcanvases,
          [subcanvasId]: {
            ...sub,
            nodeIds: [...sub.nodeIds, node.id],
          },
        };
      }
    }

    this.notify();
  }

  /**
   * Removes a node and triggers cascading edge deletion.
   * Cleans up stack membership and repacks remaining tiers if necessary.
   */
  removeNode(nodeId: string): void {
    const targetNode = this.state.nodes[nodeId];
    if (!targetNode) {
      return; // Safe no-op for non-existent node
    }
    this.pushHistory();

    const portalSubIdsToRemove = new Set<string>();
    const removedNodeIds = new Set<string>([nodeId]);

    const portalRootSubId =
      !targetNode.isSymbolicLink &&
      targetNode.metadata?.isImportedPortal === true &&
      typeof targetNode.metadata?.childSubcanvasId === 'string'
        ? targetNode.metadata.childSubcanvasId
        : null;

    if (portalRootSubId && this.state.subcanvases?.[portalRootSubId]) {
      portalSubIdsToRemove.add(portalRootSubId);
      let added = true;
      while (added) {
        added = false;
        for (const [subId, sub] of Object.entries(this.state.subcanvases)) {
          if (
            !portalSubIdsToRemove.has(subId) &&
            sub.parentSubcanvasId &&
            portalSubIdsToRemove.has(sub.parentSubcanvasId)
          ) {
            portalSubIdsToRemove.add(subId);
            added = true;
          }
        }
      }

      for (const [id, node] of Object.entries(this.state.nodes)) {
        if (node.subcanvasId && portalSubIdsToRemove.has(node.subcanvasId)) {
          removedNodeIds.add(id);
        }
      }
    }

    const nextNodes = { ...this.state.nodes };
    for (const removedId of removedNodeIds) {
      delete nextNodes[removedId];
    }

    // Promote orphan symbolic links targeting deleted node(s) into independent nodes
    for (const [id, node] of Object.entries(nextNodes)) {
      if (
        node.isSymbolicLink &&
        node.symbolicTargetId &&
        removedNodeIds.has(node.symbolicTargetId)
      ) {
        const deletedTarget = this.state.nodes[node.symbolicTargetId];
        const mergedMetadata =
          deletedTarget?.metadata || node.metadata
            ? { ...(node.metadata || {}), ...(deletedTarget?.metadata || {}) }
            : node.metadata;
        if (
          mergedMetadata &&
          typeof mergedMetadata.childSubcanvasId === 'string' &&
          portalSubIdsToRemove.has(mergedMetadata.childSubcanvasId)
        ) {
          delete mergedMetadata.childSubcanvasId;
        }
        nextNodes[id] = {
          ...node,
          title: deletedTarget?.title !== undefined ? deletedTarget.title : node.title,
          content: deletedTarget?.content !== undefined ? deletedTarget.content : node.content,
          metadata: mergedMetadata,
          isSymbolicLink: false,
          symbolicTargetId: undefined,
        };
      }
    }
    this.state.nodes = nextNodes;

    // 1. Cascading edge cleanup
    const nextEdges: Record<string, AtollEdge> = {};
    for (const [id, edge] of Object.entries(this.state.edges)) {
      const sourceId = edge.sourceNodeId || edge.fromNodeId;
      const targetId = edge.targetNodeId || edge.toNodeId;
      const isInRemovedSub = Boolean(edge.subcanvasId && portalSubIdsToRemove.has(edge.subcanvasId));
      const isSource = Boolean(sourceId && removedNodeIds.has(sourceId));
      const isTarget = Boolean(targetId && removedNodeIds.has(targetId));
      if (!isInRemovedSub && !isSource && !isTarget) {
        nextEdges[id] = edge;
      }
    }
    this.state.edges = nextEdges;

    // 2. Stack cleanup & repack
    const hasAffectedStack =
      Boolean(targetNode.stackId) ||
      Object.values(this.state.stacks).some((s) =>
        s.nodeIds.some((id) => removedNodeIds.has(id))
      );
    if (hasAffectedStack) {
      const nextStacks = { ...this.state.stacks };
      for (const [stkId, stk] of Object.entries(nextStacks)) {
        if (stk.nodeIds.some((id) => removedNodeIds.has(id))) {
          const remainingIds = stk.nodeIds.filter((id) => !removedNodeIds.has(id));
          if (remainingIds.length <= 1) {
            delete nextStacks[stkId];
            if (remainingIds.length === 1 && this.state.nodes[remainingIds[0]]) {
              this.state.nodes = {
                ...this.state.nodes,
                [remainingIds[0]]: {
                  ...this.state.nodes[remainingIds[0]],
                  stackId: undefined,
                },
              };
            }
          } else {
            nextStacks[stkId] = { ...stk, nodeIds: remainingIds };
            let currentY = stk.y ?? (this.state.nodes[remainingIds[0]]?.y ?? 0);
            const stackX = stk.x ?? (this.state.nodes[remainingIds[0]]?.x ?? 0);
            for (const remId of remainingIds) {
              const remNode = this.state.nodes[remId];
              if (remNode) {
                this.state.nodes = {
                  ...this.state.nodes,
                  [remId]: { ...remNode, x: stackX, y: currentY, stackId: stkId },
                };
                currentY += remNode.height;
              }
            }
          }
        }
      }
      this.state.stacks = nextStacks;
    }

    // 3. Subcanvas cleanup (remove isolated portal subtrees and prune deleted nodeIds)
    if (this.state.subcanvases) {
      let subsChanged = portalSubIdsToRemove.size > 0;
      const nextSubcanvases = { ...this.state.subcanvases };
      for (const subId of portalSubIdsToRemove) {
        delete nextSubcanvases[subId];
        this.subcanvasParentMap.delete(subId);
      }
      for (const [subId, sub] of Object.entries(nextSubcanvases)) {
        if (sub.nodeIds.some((id) => removedNodeIds.has(id))) {
          nextSubcanvases[subId] = {
            ...sub,
            nodeIds: sub.nodeIds.filter((id) => !removedNodeIds.has(id)),
          };
          subsChanged = true;
        }
      }
      if (subsChanged) {
        this.state.subcanvases = nextSubcanvases;
      }
    }

    if (this.state.currentSubcanvasId && portalSubIdsToRemove.has(this.state.currentSubcanvasId)) {
      this.state.currentSubcanvasId = null;
    }

    this.notify();
  }

  /**
   * Updates only node position (x, y) immutably without mutating other attributes.
   */
  updateNodePosition(nodeId: string, x: number, y: number): void {
    const node = this.state.nodes[nodeId];
    if (!node) return;
    this.pushHistory();

    this.state.nodes = {
      ...this.state.nodes,
      [nodeId]: { ...node, x, y },
    };

    if (node.stackId && this.state.stacks[node.stackId]) {
      const stack = this.state.stacks[node.stackId];
      if (stack.nodeIds[0] === nodeId) {
        this.state.stacks = {
          ...this.state.stacks,
          [node.stackId]: { ...stack, x, y },
        };
      }
    }

    this.notify();
  }

  /**
   * Updates node geometry (`x`, `y`, `width`, `height`) immutably without pushing undo history.
   * Used for layout reflows when DOM-measured dimensions change (image loads, auto-grow text).
   */
  updateNodeGeometrySilently(
    updates: Record<string, Partial<Pick<AtollNode, 'x' | 'y' | 'width' | 'height'>>>
  ): void {
    const entries = Object.entries(updates);
    if (entries.length === 0) return;

    let changed = false;
    const nextNodes = { ...this.state.nodes };

    for (const [nodeId, patch] of entries) {
      const existing = nextNodes[nodeId];
      if (!existing) continue;

      const nx =
        typeof patch.x === 'number' && Number.isFinite(patch.x) ? patch.x : existing.x;
      const ny =
        typeof patch.y === 'number' && Number.isFinite(patch.y) ? patch.y : existing.y;
      const nw =
        typeof patch.width === 'number' && Number.isFinite(patch.width)
          ? patch.width
          : existing.width;
      const nh =
        typeof patch.height === 'number' && Number.isFinite(patch.height)
          ? patch.height
          : existing.height;

      if (
        Math.abs(nx - existing.x) > 0.01 ||
        Math.abs(ny - existing.y) > 0.01 ||
        Math.abs(nw - existing.width) > 0.01 ||
        Math.abs(nh - existing.height) > 0.01
      ) {
        nextNodes[nodeId] = {
          ...existing,
          x: nx,
          y: ny,
          width: nw,
          height: nh,
        };
        changed = true;
      }
    }

    if (!changed) return;
    this.state.nodes = nextNodes;
    this.notify();
  }

  /**
   * Adds an edge with bidirectional field normalization (source/target <-> from/to).
   */
  addEdge(edge: AtollEdge): void {
    this.pushHistory();
    const sourceId = edge.sourceNodeId ?? edge.fromNodeId ?? '';
    const sourceP = edge.sourcePort ?? edge.fromPort ?? 'right';
    const targetId = edge.targetNodeId ?? edge.toNodeId ?? '';
    const targetP = edge.targetPort ?? edge.toPort ?? 'left';

    const normalizedEdge: AtollEdge = {
      ...edge,
      sourceNodeId: sourceId,
      sourcePort: sourceP,
      targetNodeId: targetId,
      targetPort: targetP,
      fromNodeId: edge.fromNodeId ?? sourceId,
      fromPort: edge.fromPort ?? sourceP,
      toNodeId: edge.toNodeId ?? targetId,
      toPort: edge.toPort ?? targetP,
      subcanvasId:
        edge.subcanvasId !== undefined
          ? edge.subcanvasId
          : (this.state.currentSubcanvasId ?? null),
    };

    this.state.edges = {
      ...this.state.edges,
      [edge.id]: normalizedEdge,
    };
    this.notify();
  }

  /**
   * Removes an edge by ID. Safe no-op if not found.
   */
  removeEdge(edgeId: string): void {
    if (!this.state.edges[edgeId]) return;
    this.pushHistory();

    const nextEdges = { ...this.state.edges };
    delete nextEdges[edgeId];
    this.state.edges = nextEdges;
    this.notify();
  }

  /**
   * Combines ordered node IDs into a compound vertical stack.
   */
  combineToStack(stackId: string, nodeIds: string[]): void {
    this.pushHistory();
    if (!nodeIds || nodeIds.length === 0) {
      this.state.stacks = {
        ...this.state.stacks,
        [stackId]: { id: stackId, nodeIds: [] },
      };
      this.notify();
      return;
    }

    const firstNode = this.state.nodes[nodeIds[0]];
    const startX = firstNode ? firstNode.x : 0;
    const startY = firstNode ? firstNode.y : 0;

    let currentY = startY;
    const nextNodes = { ...this.state.nodes };

    for (const id of nodeIds) {
      const node = nextNodes[id];
      if (node) {
        nextNodes[id] = {
          ...node,
          x: startX,
          y: currentY,
          stackId,
        };
        currentY += node.height;
      }
    }
    this.state.nodes = nextNodes;

    this.state.stacks = {
      ...this.state.stacks,
      [stackId]: {
        id: stackId,
        nodeIds: [...nodeIds],
        x: startX,
        y: startY,
      },
    };
    this.notify();
  }

  /**
   * Detaches a node from a stack to a new position.
   * Auto-dissolves stack if <= 1 node remains; repacks vertically if > 1 remain.
   */
  detachFromStack(stackId: string, nodeId: string, newPosition: Point): void {
    const stack = this.state.stacks[stackId];
    if (!stack) return;
    this.pushHistory();

    const remainingIds = stack.nodeIds.filter((id) => id !== nodeId);
    const nextStacks = { ...this.state.stacks };
    const nextNodes = { ...this.state.nodes };

    if (nextNodes[nodeId]) {
      nextNodes[nodeId] = {
        ...nextNodes[nodeId],
        x: newPosition.x,
        y: newPosition.y,
        stackId: undefined,
      };
    }

    if (remainingIds.length <= 1) {
      delete nextStacks[stackId];
      if (remainingIds.length === 1 && nextNodes[remainingIds[0]]) {
        nextNodes[remainingIds[0]] = {
          ...nextNodes[remainingIds[0]],
          stackId: undefined,
        };
      }
    } else {
      let currentY = stack.y ?? (nextNodes[remainingIds[0]]?.y ?? 0);
      const stackX = stack.x ?? (nextNodes[remainingIds[0]]?.x ?? 0);

      for (const id of remainingIds) {
        const n = nextNodes[id];
        if (n) {
          nextNodes[id] = {
            ...n,
            x: stackX,
            y: currentY,
            stackId,
          };
          currentY += n.height;
        }
      }

      nextStacks[stackId] = {
        ...stack,
        nodeIds: remainingIds,
        x: stackX,
        y: stack.y ?? (nextNodes[remainingIds[0]]?.y ?? 0),
      };
    }

    this.state.nodes = nextNodes;
    this.state.stacks = nextStacks;
    this.notify();
  }

  /**
   * Creates a new subcanvas and links parent-child relationships.
   */
  createSubcanvas(title: string, parentSubcanvasId?: string | null): string {
    this.pushHistory();
    const id = `subcanvas-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const parentId =
      parentSubcanvasId !== undefined
        ? parentSubcanvasId
        : (this.state.currentSubcanvasId ?? null);

    const subcanvases = { ...(this.state.subcanvases ?? {}) };
    subcanvases[id] = {
      id,
      parentSubcanvasId: parentId,
      title: title.trim() || '새 하위 페이지',
      nodeIds: [],
    };

    this.state.subcanvases = subcanvases;
    this.subcanvasParentMap.set(id, parentId);
    this.notify();
    return id;
  }

  /**
   * Removes a subcanvas and exits if active.
   */
  removeSubcanvas(subcanvasId: string): void {
    if (!this.state.subcanvases?.[subcanvasId]) return;
    this.pushHistory();

    const parentId =
      this.state.subcanvases[subcanvasId]?.parentSubcanvasId ??
      this.subcanvasParentMap.get(subcanvasId) ??
      null;

    const nextSubcanvases = { ...this.state.subcanvases };
    delete nextSubcanvases[subcanvasId];
    this.state.subcanvases = nextSubcanvases;
    this.subcanvasParentMap.delete(subcanvasId);

    // Cascade: Elevate orphaned child nodes to parent subcanvas (or root) to prevent data loss/leak
    const nextNodes = { ...this.state.nodes };
    for (const [nodeId, node] of Object.entries(nextNodes)) {
      if (node.subcanvasId === subcanvasId) {
        nextNodes[nodeId] = {
          ...node,
          subcanvasId: parentId ?? undefined,
          parentSubcanvasId: null,
        };
      }
    }
    this.state.nodes = nextNodes;

    // Cascade: Elevate edges inside this subcanvas to parent subcanvas
    const nextEdges = { ...this.state.edges };
    for (const [edgeId, edge] of Object.entries(nextEdges)) {
      if (edge.subcanvasId === subcanvasId) {
        nextEdges[edgeId] = {
          ...edge,
          subcanvasId: parentId,
        };
      }
    }
    this.state.edges = nextEdges;

    if (this.state.currentSubcanvasId === subcanvasId) {
      this.state.currentSubcanvasId = parentId;
    }
    this.notify();
  }

  /**
   * Renames a subcanvas title immutably.
   */
  renameSubcanvas(subcanvasId: string, title: string): void {
    if (!this.state.subcanvases || !this.state.subcanvases[subcanvasId]) {
      return;
    }
    this.pushHistory();
    this.state.subcanvases = {
      ...this.state.subcanvases,
      [subcanvasId]: {
        ...this.state.subcanvases[subcanvasId],
        title,
      },
    };
    this.notify();
  }

  /**
   * Drills down into target subcanvas workspace.
   */
  enterSubcanvas(subcanvasId: string): void {
    if (!this.subcanvasParentMap.has(subcanvasId)) {
      this.subcanvasParentMap.set(subcanvasId, this.state.currentSubcanvasId);
    }
    this.state.currentSubcanvasId = subcanvasId;
    this.notify();
  }

  /**
   * Navigates back to parent subcanvas (or root null).
   */
  exitToParentSubcanvas(): void {
    if (this.state.currentSubcanvasId === null) {
      return;
    }
    const current = this.state.currentSubcanvasId;
    const parent =
      this.state.subcanvases?.[current]?.parentSubcanvasId ??
      this.subcanvasParentMap.get(current) ??
      null;

    this.state.currentSubcanvasId = parent;
    this.notify();
  }

  /**
   * Ejects a child card from subcanvas bubble up to parent canvas context.
   */
  ejectNodeToParent(nodeId: string): void {
    const node = this.state.nodes[nodeId];
    if (!node || !node.subcanvasId) {
      return; // Safe no-op if node does not exist or is already at root
    }
    this.pushHistory();

    const currentSubId = node.subcanvasId;
    const parentSubId =
      this.state.subcanvases?.[currentSubId]?.parentSubcanvasId ??
      this.subcanvasParentMap.get(currentSubId) ??
      null;

    this.state.nodes = {
      ...this.state.nodes,
      [nodeId]: {
        ...node,
        subcanvasId: parentSubId ?? undefined,
        parentSubcanvasId: null,
      },
    };
    this.notify();
  }

  /**
   * Stashes card into vault drawer and cascades edge deletion.
   */
  stashToVault(nodeId: string): void {
    const node = this.state.nodes[nodeId];
    if (!node) return;

    this.batch(() => {
      this.removeNode(nodeId);
      this.state.vault = [...this.state.vault, node];
    });
  }

  /**
   * Restores stashed card from vault back onto active canvas at drop coordinates.
   */
  restoreFromVault(nodeId: string, targetPosition: Point): void {
    const idx = this.state.vault.findIndex((n) => n.id === nodeId);
    if (idx === -1) return;

    const node = this.state.vault[idx];
    this.batch(() => {
      this.state.vault = this.state.vault.filter((_, i) => i !== idx);
      this.addNode({
        ...node,
        x: targetPosition.x,
        y: targetPosition.y,
        subcanvasId: this.state.currentSubcanvasId ?? undefined,
        stackId: undefined,
      });
    });
  }

  /**
   * Permanently removes a stashed card from vault.
   */
  removeFromVault(nodeId: string): void {
    const currentVault: AtollNode[] = Array.isArray(this.state.vault)
      ? this.state.vault
      : Object.values(this.state.vault || {});
    if (!currentVault.some((node) => node.id === nodeId)) return;
    this.pushHistory();
    this.state.vault = currentVault.filter((node) => node.id !== nodeId);
    this.notify();
  }

  /**
   * Updates camera viewport position and zoom level.
   * Supports both setViewport(x, y, zoom) and setViewport({ x, y, zoom }).
   */
  setViewport(x: number, y: number, zoom: number): void;
  setViewport(viewport: Viewport): void;
  setViewport(viewportOrX: Viewport | number, y?: number, zoom?: number): void {
    if (typeof viewportOrX === 'object' && viewportOrX !== null) {
      this.state.viewport = {
        x: viewportOrX.x,
        y: viewportOrX.y,
        zoom: viewportOrX.zoom,
      };
    } else if (
      typeof viewportOrX === 'number' &&
      typeof y === 'number' &&
      typeof zoom === 'number'
    ) {
      this.state.viewport = { x: viewportOrX, y, zoom };
    }
    this.notify();
  }

  /**
   * Partially updates camera viewport.
   */
  updateViewport(partial: Partial<Viewport>): void {
    this.state.viewport = {
      ...this.state.viewport,
      ...partial,
    };
    this.notify();
  }

  /**
   * Hydrates the store with persisted state.
   */
  hydrate(incomingState: Partial<AtollState>): void {
    this.state = {
      ...this.state,
      ...incomingState,
      nodes: incomingState.nodes ? { ...incomingState.nodes } : this.state.nodes,
      edges: incomingState.edges ? { ...incomingState.edges } : this.state.edges,
      stacks: incomingState.stacks ? { ...incomingState.stacks } : this.state.stacks,
      vault: incomingState.vault ? [...incomingState.vault] : this.state.vault,
      viewport: incomingState.viewport ? { ...incomingState.viewport } : this.state.viewport,
      subcanvases: incomingState.subcanvases ? { ...incomingState.subcanvases } : this.state.subcanvases,
    };

    this.subcanvasParentMap.clear();
    if (this.state.subcanvases) {
      for (const [id, sub] of Object.entries(this.state.subcanvases)) {
        this.subcanvasParentMap.set(id, sub.parentSubcanvasId);
      }
    }

    this.notify();
  }

  /**
   * Resets the store back to a clean blank state.
   */
  resetToDefault(): void {
    this.pushHistory();
    this.state = {
      currentSubcanvasId: null,
      nodes: {},
      edges: {},
      stacks: {},
      vault: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      subcanvases: {},
    };
    this.subcanvasParentMap.clear();
    this.notify();
  }

  /**
   * Subscribes a listener to state changes. Returns an unsubscribe callback.
   */
  subscribe(listener: (state: AtollState) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  /**
   * Undoes the last mutating action. Returns true if an action was undone.
   */
  undo(): boolean {
    if (this.undoStack.length === 0) return false;
    const previousState = this.undoStack.pop()!;
    this.redoStack.push({
      currentSubcanvasId: this.state.currentSubcanvasId,
      nodes: this.state.nodes,
      edges: this.state.edges,
      stacks: this.state.stacks,
      vault: this.state.vault,
      viewport: this.state.viewport,
      subcanvases: this.state.subcanvases,
    });
    if (this.redoStack.length > this.maxHistorySize) {
      this.redoStack.shift();
    }
    this.state = previousState;
    this.rebuildSubcanvasParentMap();
    this.notify();
    return true;
  }

  /**
   * Redoes the last undone action. Returns true if an action was redone.
   */
  redo(): boolean {
    if (this.redoStack.length === 0) return false;
    const nextState = this.redoStack.pop()!;
    this.undoStack.push({
      currentSubcanvasId: this.state.currentSubcanvasId,
      nodes: this.state.nodes,
      edges: this.state.edges,
      stacks: this.state.stacks,
      vault: this.state.vault,
      viewport: this.state.viewport,
      subcanvases: this.state.subcanvases,
    });
    if (this.undoStack.length > this.maxHistorySize) {
      this.undoStack.shift();
    }
    this.state = nextState;
    this.rebuildSubcanvasParentMap();
    this.notify();
    return true;
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  clearHistory(): void {
    this.undoStack = [];
    this.redoStack = [];
  }

  /**
   * Groups multiple store mutations into a single undoable transaction.
   */
  batch(fn: () => void): void {
    if (this.isBatching) {
      fn();
      return;
    }
    this.pushHistory();
    this.isBatching = true;
    try {
      fn();
    } finally {
      this.isBatching = false;
      this.notify();
    }
  }

  private pushHistory(): void {
    if (this.isBatching) return;
    this.undoStack.push({
      currentSubcanvasId: this.state.currentSubcanvasId,
      nodes: this.state.nodes,
      edges: this.state.edges,
      stacks: this.state.stacks,
      vault: this.state.vault,
      viewport: this.state.viewport,
      subcanvases: this.state.subcanvases,
    });
    if (this.undoStack.length > this.maxHistorySize) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  private rebuildSubcanvasParentMap(): void {
    this.subcanvasParentMap.clear();
    if (this.state.subcanvases) {
      for (const [id, sub] of Object.entries(this.state.subcanvases)) {
        this.subcanvasParentMap.set(id, sub.parentSubcanvasId);
      }
    }
  }

  private notify(): void {
    if (this.isBatching) return;
    const currentState = this.getState();
    for (const listener of this.listeners) {
      listener(currentState);
    }
  }
}
