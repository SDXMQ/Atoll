/**
 * src/canvas/EdgeLayer.ts
 * Project Atoll - Milestone 2
 * 
 * SVG Bezier Curve Edge Overlay Component:
 * - SVG overlay layer for real-time cubic bezier curve routing
 * - Interactive drag-from-port to create new edges (renders temporary draft curve to cursor)
 * - Dropping on valid target port commits AtollEdge to store
 * - Dynamic 60 FPS update of all existing SVG <path> elements when connected nodes move
 */

import { AtollEdge, AtollNode, PortPosition, AtollState } from '../state/types';
import { AtollStore } from '../state/store';
import { Point, calculateCubicBezierRoute } from '../math/bezier';
import { screenToWorld } from '../math/coords';
import { getNodePortCenter, isPointInPortHitRadius } from './CanvasNode';

export class EdgeLayer {
  public readonly svg: SVGSVGElement;
  private edgesGroup: SVGGElement;
  private draftPath: SVGPathElement;
  private store: AtollStore;
  private unsubscribeStore?: () => void;

  // Active drafting state
  private isDrafting: boolean = false;
  private draftSourceNodeId: string | null = null;
  private draftSourcePort: PortPosition | null = null;
  private draftStartPos: Point = { x: 0, y: 0 };
  private draftSourcePortElement: HTMLElement | null = null;

  // Window event handlers
  private onWindowPointerMoveBound = this.onWindowPointerMove.bind(this);
  private onWindowPointerUpBound = this.onWindowPointerUp.bind(this);

  constructor(store: AtollStore, container: HTMLElement) {
    this.store = store;
    this.svg = this.createSvgElement();
    this.edgesGroup = this.svg.querySelector('.edges-group') as SVGGElement;
    this.draftPath = this.svg.querySelector('.draft-edge') as SVGPathElement;

    container.appendChild(this.svg);
    this.subscribeToStore();
    this.syncEdges();
  }

  /**
   * Initializes SVG canvas elements with proper attributes and styles.
   */
  private createSvgElement(): SVGSVGElement {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'canvas-edge-svg');
    svg.style.position = 'absolute';
    svg.style.top = '0';
    svg.style.left = '0';
    svg.style.width = '100%';
    svg.style.height = '100%';
    svg.style.pointerEvents = 'none';
    svg.style.overflow = 'visible';
    svg.style.zIndex = 'var(--z-canvas-edges, 10)';

    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.setAttribute('class', 'edges-group');
    svg.appendChild(group);

    const draft = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    draft.setAttribute('class', 'canvas-edge-path is-transient draft-edge');
    draft.style.display = 'none';
    draft.style.pointerEvents = 'none'; // Critical: does not intercept pointer hit testing
    svg.appendChild(draft);

    return svg;
  }

  private subscribeToStore(): void {
    this.unsubscribeStore = this.store.subscribe((state) => {
      this.syncEdges(state);
    });
  }

  /**
   * Synchronizes all committed SVG paths with store edges.
   */
  public syncEdges(state: AtollState = this.store.getState()): void {
    const currentSubcanvasId = state.currentSubcanvasId ?? null;
    const activeEdges = Object.values(state.edges).filter(
      (e) => (e.subcanvasId ?? null) === currentSubcanvasId
    );

    const activeEdgeIds = new Set<string>();

    for (const edge of activeEdges) {
      activeEdgeIds.add(edge.id);
      const fromId = edge.fromNodeId ?? edge.sourceNodeId ?? '';
      const toId = edge.toNodeId ?? edge.targetNodeId ?? '';
      const fromPort = edge.fromPort ?? edge.sourcePort ?? 'right';
      const toPort = edge.toPort ?? edge.targetPort ?? 'left';

      const fromNode = state.nodes[fromId];
      const toNode = state.nodes[toId];

      if (!fromNode || !toNode) {
        const existing = this.edgesGroup.querySelector(`[data-edge-id="${edge.id}"]`);
        if (existing) existing.remove();
        continue;
      }

      const startPos = getNodePortCenter(fromNode, fromPort);
      const endPos = getNodePortCenter(toNode, toPort);
      const route = calculateCubicBezierRoute(startPos, fromPort, endPos, toPort);

      let pathEl = this.edgesGroup.querySelector(`[data-edge-id="${edge.id}"]`) as SVGPathElement | null;
      if (!pathEl) {
        pathEl = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        pathEl.setAttribute('class', 'canvas-edge-path');
        pathEl.setAttribute('data-edge-id', edge.id);
        pathEl.style.pointerEvents = 'stroke';

        pathEl.addEventListener('click', (e) => {
          e.stopPropagation();
        });

        this.edgesGroup.appendChild(pathEl);
      }

      pathEl.setAttribute('d', route.pathString);
    }

    // Clean up paths of deleted edges
    const domPaths = Array.from(this.edgesGroup.querySelectorAll('[data-edge-id]'));
    for (const p of domPaths) {
      const id = p.getAttribute('data-edge-id');
      if (id && !activeEdgeIds.has(id)) {
        p.remove();
      }
    }
  }

  /**
   * 60 FPS fast-path for updating connected edges while a node is actively being dragged.
   */
  public updateNodeDraftPosition(nodeId: string, x: number, y: number): void {
    const state = this.store.getState();
    const currentSubcanvasId = state.currentSubcanvasId ?? null;
    const node = state.nodes[nodeId];
    if (!node) return;

    const tempNode: AtollNode = { ...node, x, y };

    const activeEdges = Object.values(state.edges).filter((e) => {
      const fromId = e.fromNodeId ?? e.sourceNodeId;
      const toId = e.toNodeId ?? e.targetNodeId;
      return (
        (e.subcanvasId ?? null) === currentSubcanvasId &&
        (fromId === nodeId || toId === nodeId)
      );
    });

    for (const edge of activeEdges) {
      const fromId = edge.fromNodeId ?? edge.sourceNodeId ?? '';
      const toId = edge.toNodeId ?? edge.targetNodeId ?? '';
      const fromPort = edge.fromPort ?? edge.sourcePort ?? 'right';
      const toPort = edge.toPort ?? edge.targetPort ?? 'left';

      const fromNode = fromId === nodeId ? tempNode : state.nodes[fromId];
      const toNode = toId === nodeId ? tempNode : state.nodes[toId];

      if (!fromNode || !toNode) continue;

      const startPos = getNodePortCenter(fromNode, fromPort);
      const endPos = getNodePortCenter(toNode, toPort);
      const route = calculateCubicBezierRoute(startPos, fromPort, endPos, toPort);

      const pathEl = this.edgesGroup.querySelector(`[data-edge-id="${edge.id}"]`) as SVGPathElement | null;
      if (pathEl) {
        pathEl.setAttribute('d', route.pathString);
      }
    }
  }

  /**
   * Initiates interactive drag-from-port to create a new edge.
   */
  public startDrafting(
    sourceNodeId: string,
    sourcePort: PortPosition,
    event: PointerEvent,
    portElement?: HTMLElement
  ): void {
    const state = this.store.getState();
    const sourceNode = state.nodes[sourceNodeId];
    if (!sourceNode) return;

    this.isDrafting = true;
    this.draftSourceNodeId = sourceNodeId;
    this.draftSourcePort = sourcePort;
    this.draftStartPos = getNodePortCenter(sourceNode, sourcePort);
    this.draftSourcePortElement = portElement || null;

    if (this.draftSourcePortElement) {
      this.draftSourcePortElement.classList.add('is-active');
    }

    this.draftPath.style.display = 'block';
    this.updateDraftCurve(event.clientX, event.clientY);

    window.addEventListener('pointermove', this.onWindowPointerMoveBound);
    window.addEventListener('pointerup', this.onWindowPointerUpBound);
  }

  private onWindowPointerMove(e: PointerEvent): void {
    if (!this.isDrafting) return;
    this.updateDraftCurve(e.clientX, e.clientY);
  }

  private updateDraftCurve(screenX: number, screenY: number): void {
    if (!this.isDrafting || !this.draftSourcePort) return;

    const state = this.store.getState();
    const cursorWorld = screenToWorld({ x: screenX, y: screenY }, state.viewport);

    // Target port proximity detection (15px snap radius)
    const targetPortInfo = this.findTargetPortAt(screenX, screenY, cursorWorld);

    let endPos: Point;
    let endPort: PortPosition;

    if (targetPortInfo) {
      endPos = targetPortInfo.portCenter;
      endPort = targetPortInfo.port;
    } else {
      endPos = cursorWorld;
      endPort = this.inferOppositePort(this.draftStartPos, cursorWorld, this.draftSourcePort);
    }

    const route = calculateCubicBezierRoute(
      this.draftStartPos,
      this.draftSourcePort,
      endPos,
      endPort
    );

    this.draftPath.setAttribute('d', route.pathString);
  }

  private onWindowPointerUp(e: PointerEvent): void {
    if (!this.isDrafting) return;

    window.removeEventListener('pointermove', this.onWindowPointerMoveBound);
    window.removeEventListener('pointerup', this.onWindowPointerUpBound);

    if (this.draftSourcePortElement) {
      this.draftSourcePortElement.classList.remove('is-active');
    }

    this.draftPath.style.display = 'none';
    this.draftPath.removeAttribute('d');

    const state = this.store.getState();
    const cursorWorld = screenToWorld({ x: e.clientX, y: e.clientY }, state.viewport);
    const targetPortInfo = this.findTargetPortAt(e.clientX, e.clientY, cursorWorld);

    if (
      targetPortInfo &&
      this.draftSourceNodeId &&
      this.draftSourcePort &&
      targetPortInfo.nodeId !== this.draftSourceNodeId
    ) {
      const newEdge: AtollEdge = {
        id: `edge-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        sourceNodeId: this.draftSourceNodeId,
        sourcePort: this.draftSourcePort,
        targetNodeId: targetPortInfo.nodeId,
        targetPort: targetPortInfo.port,
        fromNodeId: this.draftSourceNodeId,
        fromPort: this.draftSourcePort,
        toNodeId: targetPortInfo.nodeId,
        toPort: targetPortInfo.port,
        subcanvasId: state.currentSubcanvasId ?? undefined,
      };

      this.store.addEdge(newEdge);
    }

    this.isDrafting = false;
    this.draftSourceNodeId = null;
    this.draftSourcePort = null;
    this.draftSourcePortElement = null;
  }

  /**
   * Detects target port via DOM hit-test and geometric radius proximity.
   */
  private findTargetPortAt(
    screenX: number,
    screenY: number,
    worldPos: Point
  ): { nodeId: string; port: PortPosition; portCenter: Point } | null {
    // 1. DOM elementFromPoint hit-test (if available)
    if (typeof document.elementFromPoint === 'function') {
      const hitEl = document.elementFromPoint(screenX, screenY) as HTMLElement | null;
      const portEl = hitEl?.closest('.canvas-port, .port') as HTMLElement | null;
      if (portEl) {
        const nodeId = portEl.getAttribute('data-node-id');
        const port = portEl.getAttribute('data-port') as PortPosition;
        if (nodeId && port && nodeId !== this.draftSourceNodeId) {
          const node = this.store.getState().nodes[nodeId];
          if (node) {
            return { nodeId, port, portCenter: getNodePortCenter(node, port) };
          }
        }
      }
    }

    // 2. Geometric snap hit-test (15px radius)
    const state = this.store.getState();
    const currentSubcanvasId = state.currentSubcanvasId ?? null;
    const ports: PortPosition[] = ['top', 'right', 'bottom', 'left'];

    for (const node of Object.values(state.nodes)) {
      if (node.id === this.draftSourceNodeId) continue;
      if ((node.subcanvasId ?? null) !== currentSubcanvasId) continue;

      for (const port of ports) {
        const center = getNodePortCenter(node, port);
        if (isPointInPortHitRadius(worldPos.x, worldPos.y, center, 15)) {
          return { nodeId: node.id, port, portCenter: center };
        }
      }
    }

    return null;
  }

  /**
   * Directional heuristic: infers facing port orientation when dragging into free space.
   */
  private inferOppositePort(sourcePos: Point, cursorWorld: Point, _sourcePort: PortPosition): PortPosition {
    const dx = cursorWorld.x - sourcePos.x;
    const dy = cursorWorld.y - sourcePos.y;

    if (Math.abs(dx) > Math.abs(dy)) {
      return dx > 0 ? 'left' : 'right';
    } else {
      return dy > 0 ? 'top' : 'bottom';
    }
  }

  public destroy(): void {
    if (this.unsubscribeStore) {
      this.unsubscribeStore();
    }
    window.removeEventListener('pointermove', this.onWindowPointerMoveBound);
    window.removeEventListener('pointerup', this.onWindowPointerUpBound);
    this.svg.remove();
  }
}
