/**
 * src/canvas/CanvasNode.ts
 * Project Atoll - Milestone 2
 * 
 * Interactive Canvas Node Component:
 * - Liquid Glass card styling (.glass-node, .canvas-node)
 * - 4-way 10px anchor ports (top, right, bottom, left) with .port class and data-port attribute
 * - Pointer drag & drop in virtual world coordinates with pointer capture
 * - Real-time AABB proximity detection during drag querying peer nodes via calculateAABBDockSnap(drag, target, 28)
 * - Fluorescent Lime snap guideline overlay (.snap-guideline-lime, --accent-lime)
 * - Automatic stack combination (combineToStack) on vertical docking pointerup
 */

import { AtollNode, PortPosition } from '../state/types';
import { AtollStore } from '../state/store';
import { Rect, calculateAABBDockSnap, DockSnapResult } from '../math/docking';
import { Point } from '../math/bezier';

export interface CanvasNodeCallbacks {
  onDragStart?: (nodeId: string) => void;
  onDragMove?: (nodeId: string, x: number, y: number) => void;
  onDragEnd?: (nodeId: string, finalX: number, finalY: number) => void;
  onPortDragStart?: (nodeId: string, port: PortPosition, event: PointerEvent, portElement: HTMLElement) => void;
  onSelect?: (nodeId: string) => void;
}

/**
 * Calculates the exact center coordinates in canvas world space
 * for a port on a given node.
 */
export function getNodePortCenter(
  node: { x: number; y: number; width: number; height: number },
  port: PortPosition
): Point {
  switch (port) {
    case 'top':
      return { x: node.x + node.width / 2, y: node.y };
    case 'right':
      return { x: node.x + node.width, y: node.y + node.height / 2 };
    case 'bottom':
      return { x: node.x + node.width / 2, y: node.y + node.height };
    case 'left':
      return { x: node.x, y: node.y + node.height / 2 };
  }
}

/**
 * Tests if a point (px, py) is within the port hit radius.
 * Base geometry diameter is 10px (radius 5px), but snap hit radius extends to 15px.
 */
export function isPointInPortHitRadius(
  px: number,
  py: number,
  portCenter: Point,
  radius: number = 15
): boolean {
  return Math.hypot(px - portCenter.x, py - portCenter.y) <= radius;
}

export class CanvasNode {
  public readonly element: HTMLElement;
  public node: AtollNode;
  private store: AtollStore;
  private worldContainer: HTMLElement;
  private guidelineElement: HTMLElement | null = null;
  private callbacks?: CanvasNodeCallbacks;

  private isDragging: boolean = false;
  private dragStartScreen: Point = { x: 0, y: 0 };
  private initialNodePos: Point = { x: 0, y: 0 };
  private currentSnapResult: DockSnapResult | null = null;
  private currentSnapTargetNode: AtollNode | null = null;

  // Bound event listeners
  private onPointerDownBound = this.onPointerDown.bind(this);
  private onPointerMoveBound = this.onPointerMove.bind(this);
  private onPointerUpBound = this.onPointerUp.bind(this);

  constructor(
    node: AtollNode,
    store: AtollStore,
    worldContainer: HTMLElement,
    callbacks?: CanvasNodeCallbacks
  ) {
    this.node = { ...node };
    this.store = store;
    this.worldContainer = worldContainer;
    this.callbacks = callbacks;

    this.element = this.createNodeElement();
    this.attachEventListeners();
    this.worldContainer.appendChild(this.element);
  }

  /**
   * Constructs the DOM tree with Liquid Glass styling and 4-way anchor ports.
   */
  private createNodeElement(): HTMLElement {
    const el = document.createElement('div');
    el.className = 'canvas-node glass-node';
    el.setAttribute('data-node-id', this.node.id);
    el.setAttribute('data-node-type', this.node.type || 'card');

    el.style.position = 'absolute';
    el.style.left = `${this.node.x}px`;
    el.style.top = `${this.node.y}px`;
    el.style.width = `${this.node.width}px`;
    el.style.height = `${this.node.height}px`;

    // Type-specific icon
    const icon = this.getTypeIcon(this.node.type);

    // Inner Content Structure
    el.innerHTML = `
      <div class="node-header" style="display: flex; align-items: center; gap: 6px; margin-bottom: 6px; font-size: var(--text-xs, 11px); color: var(--text-secondary); pointer-events: none;">
        <span class="node-icon">${icon}</span>
        <span class="node-title" style="font-weight: 600; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${this.escapeHtml(this.node.title || '')}</span>
      </div>
      <div class="node-content" style="font-size: var(--text-sm, 13px); line-height: var(--lh-normal, 1.5); color: var(--text-secondary); overflow: hidden; text-overflow: ellipsis; word-break: break-word; max-height: calc(100% - 24px); pointer-events: none;">
        ${this.escapeHtml(this.node.content || '')}
      </div>
      <!-- 4-Way 10px Anchor Ports -->
      <div class="canvas-port port" data-port="top" data-node-id="${this.node.id}" title="Top Port"></div>
      <div class="canvas-port port" data-port="right" data-node-id="${this.node.id}" title="Right Port"></div>
      <div class="canvas-port port" data-port="bottom" data-node-id="${this.node.id}" title="Bottom Port"></div>
      <div class="canvas-port port" data-port="left" data-node-id="${this.node.id}" title="Left Port"></div>
    `;

    return el;
  }

  private getTypeIcon(type?: string): string {
    switch (type) {
      case 'memo':
        return '💡';
      case 'code':
        return '💻';
      case 'preview':
        return '🖼️';
      case 'subcanvas':
        return '🌀';
      default:
        return '✦';
    }
  }

  private attachEventListeners(): void {
    this.element.addEventListener('pointerdown', this.onPointerDownBound);
    this.element.addEventListener('pointermove', this.onPointerMoveBound);
    this.element.addEventListener('pointerup', this.onPointerUpBound);
    this.element.addEventListener('pointercancel', this.onPointerUpBound);
  }

  private onPointerDown(e: PointerEvent): void {
    if (e.button !== 0) return; // Only handle primary mouse/pointer click

    const target = e.target as HTMLElement;
    const portEl = target.closest('.canvas-port, .port') as HTMLElement | null;

    // 1. Port Drag Detection
    if (portEl) {
      e.stopPropagation();
      const port = portEl.getAttribute('data-port') as PortPosition;
      if (port) {
        this.callbacks?.onPortDragStart?.(this.node.id, port, e, portEl);
      }
      return;
    }

    // 2. Node Drag Initiation
    e.stopPropagation();
    try {
      this.element.setPointerCapture(e.pointerId);
    } catch {
      // Fallback if not supported
    }
    this.isDragging = true;

    this.dragStartScreen = { x: e.clientX, y: e.clientY };
    this.initialNodePos = { x: this.node.x, y: this.node.y };
    this.currentSnapResult = null;
    this.currentSnapTargetNode = null;

    this.setSelected(true);
    this.callbacks?.onSelect?.(this.node.id);
    this.callbacks?.onDragStart?.(this.node.id);
  }

  private onPointerMove(e: PointerEvent): void {
    if (!this.isDragging) return;

    // Viewport zoom scaling
    const viewport = this.store.getState().viewport;
    const safeZoom = !viewport || viewport.zoom <= 0 ? 1 : viewport.zoom;

    const dxWorld = (e.clientX - this.dragStartScreen.x) / safeZoom;
    const dyWorld = (e.clientY - this.dragStartScreen.y) / safeZoom;

    const rawX = this.initialNodePos.x + dxWorld;
    const rawY = this.initialNodePos.y + dyWorld;

    const dragRect: Rect = {
      x: rawX,
      y: rawY,
      width: this.node.width,
      height: this.node.height,
    };

    // Query peer nodes within current active subcanvas
    const state = this.store.getState();
    const currentSubcanvasId = state.currentSubcanvasId ?? null;
    const peers = Object.values(state.nodes).filter(
      (p) => p.id !== this.node.id && (p.subcanvasId ?? null) === currentSubcanvasId
    );

    let bestSnap: DockSnapResult | null = null;
    let bestPeer: AtollNode | null = null;
    let minDistance = Infinity;

    // Real-time AABB proximity detection (threshold: 28px)
    for (const peer of peers) {
      const targetRect: Rect = {
        x: peer.x,
        y: peer.y,
        width: peer.width,
        height: peer.height,
      };

      const snap = calculateAABBDockSnap(dragRect, targetRect, 28);
      if (snap.isSnapped) {
        const dist = Math.hypot(rawX - snap.snappedX, rawY - snap.snappedY);
        if (dist < minDistance) {
          minDistance = dist;
          bestSnap = snap;
          bestPeer = peer;
        }
      }
    }

    if (bestSnap && bestSnap.isSnapped && bestSnap.guideline) {
      this.currentSnapResult = bestSnap;
      this.currentSnapTargetNode = bestPeer;

      // Render fluorescent lime snap guideline
      this.showGuideline(
        bestSnap.guideline.x1,
        bestSnap.guideline.y1,
        bestSnap.guideline.x2,
        bestSnap.guideline.y2
      );

      // Tactile magnet snap preview
      this.setElementPosition(bestSnap.snappedX, bestSnap.snappedY);
      this.callbacks?.onDragMove?.(this.node.id, bestSnap.snappedX, bestSnap.snappedY);
    } else {
      this.currentSnapResult = null;
      this.currentSnapTargetNode = null;
      this.hideGuideline();

      this.setElementPosition(rawX, rawY);
      this.callbacks?.onDragMove?.(this.node.id, rawX, rawY);
    }
  }

  private onPointerUp(e: PointerEvent): void {
    if (!this.isDragging) return;

    this.isDragging = false;
    try {
      this.element.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture already lost
    }

    this.hideGuideline();

    // 1. Snapped Commit
    if (this.currentSnapResult && this.currentSnapResult.isSnapped && this.currentSnapTargetNode) {
      const { snappedX, snappedY, side } = this.currentSnapResult;
      const targetNode = this.currentSnapTargetNode;

      // Update position in store
      this.store.updateNodePosition(this.node.id, snappedX, snappedY);
      this.node.x = snappedX;
      this.node.y = snappedY;
      this.setElementPosition(snappedX, snappedY);

      // Trigger CompoundStack combination if vertical docking (top or bottom)
      if (side === 'top' || side === 'bottom') {
        this.handleVerticalDockStackCombination(targetNode, side);
      }

      this.callbacks?.onDragEnd?.(this.node.id, snappedX, snappedY);
    } else {
      // 2. Freeform Commit
      const viewport = this.store.getState().viewport;
      const safeZoom = !viewport || viewport.zoom <= 0 ? 1 : viewport.zoom;
      const finalX = this.initialNodePos.x + (e.clientX - this.dragStartScreen.x) / safeZoom;
      const finalY = this.initialNodePos.y + (e.clientY - this.dragStartScreen.y) / safeZoom;

      this.store.updateNodePosition(this.node.id, finalX, finalY);
      this.node.x = finalX;
      this.node.y = finalY;
      this.setElementPosition(finalX, finalY);

      this.callbacks?.onDragEnd?.(this.node.id, finalX, finalY);
    }

    this.currentSnapResult = null;
    this.currentSnapTargetNode = null;
  }

  /**
   * Combines docked nodes into a CompoundStack ordered from top to bottom.
   */
  private handleVerticalDockStackCombination(targetNode: AtollNode, side: 'top' | 'bottom'): void {
    const state = this.store.getState();
    const existingStack = Object.values(state.stacks).find((s) => s.nodeIds.includes(targetNode.id));

    if (existingStack) {
      let newIds: string[];
      if (side === 'bottom') {
        // Dragged node attaches at the end (bottom)
        newIds = [...existingStack.nodeIds.filter((id) => id !== this.node.id), this.node.id];
      } else {
        // Dragged node attaches at the beginning (top)
        newIds = [this.node.id, ...existingStack.nodeIds.filter((id) => id !== this.node.id)];
      }
      this.store.combineToStack(existingStack.id, newIds);
    } else {
      const stackId = `stack-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
      const orderedIds = side === 'bottom'
        ? [targetNode.id, this.node.id]
        : [this.node.id, targetNode.id];
      this.store.combineToStack(stackId, orderedIds);
    }
  }

  public setElementPosition(x: number, y: number): void {
    this.element.style.left = `${x}px`;
    this.element.style.top = `${y}px`;
  }

  public setSelected(selected: boolean): void {
    if (selected) {
      this.element.classList.add('is-selected');
    } else {
      this.element.classList.remove('is-selected');
    }
  }

  public update(node: AtollNode): void {
    this.node = { ...node };
    this.setElementPosition(node.x, node.y);
    this.element.style.width = `${node.width}px`;
    this.element.style.height = `${node.height}px`;

    const titleEl = this.element.querySelector('.node-title');
    if (titleEl) titleEl.textContent = node.title || '';

    const contentEl = this.element.querySelector('.node-content');
    if (contentEl) contentEl.textContent = node.content || '';
  }

  /**
   * Renders or updates the fluorescent lime snap guideline element.
   */
  private showGuideline(x1: number, y1: number, x2: number, y2: number): void {
    if (!this.guidelineElement) {
      this.guidelineElement = document.createElement('div');
      this.guidelineElement.className = 'snap-guideline-lime canvas-docking-guideline';
      this.guidelineElement.style.position = 'absolute';
      this.guidelineElement.style.pointerEvents = 'none';
      this.guidelineElement.style.backgroundColor = 'var(--accent-lime)';
      this.guidelineElement.style.boxShadow = '0 0 8px var(--accent-lime-glow)';
      this.guidelineElement.style.zIndex = 'var(--z-canvas-docking-guide, 50)';
      this.worldContainer.appendChild(this.guidelineElement);
    }

    const isHorizontal = y1 === y2;
    if (isHorizontal) {
      this.guidelineElement.style.left = `${Math.min(x1, x2)}px`;
      this.guidelineElement.style.top = `${y1}px`;
      this.guidelineElement.style.width = `${Math.abs(x2 - x1)}px`;
      this.guidelineElement.style.height = '2px';
    } else {
      this.guidelineElement.style.left = `${x1}px`;
      this.guidelineElement.style.top = `${Math.min(y1, y2)}px`;
      this.guidelineElement.style.width = '2px';
      this.guidelineElement.style.height = `${Math.abs(y2 - y1)}px`;
    }

    this.guidelineElement.style.display = 'block';
  }

  private hideGuideline(): void {
    if (this.guidelineElement) {
      this.guidelineElement.style.display = 'none';
    }
  }

  public destroy(): void {
    this.element.removeEventListener('pointerdown', this.onPointerDownBound);
    this.element.removeEventListener('pointermove', this.onPointerMoveBound);
    this.element.removeEventListener('pointerup', this.onPointerUpBound);
    this.element.removeEventListener('pointercancel', this.onPointerUpBound);

    this.hideGuideline();
    if (this.guidelineElement) {
      this.guidelineElement.remove();
      this.guidelineElement = null;
    }
    this.element.remove();
  }

  private escapeHtml(str: string): string {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
}
