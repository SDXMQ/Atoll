/**
 * src/canvas/SubcanvasPortal.ts
 * Project Atoll - Subcanvas Portal Capsule Component (R-M4C)
 *
 * Requirements:
 * - Capsule portal node (220×48px, border-radius: 9999px).
 * - Liquid Glass styling (.glass-node, .canvas-node, .subcanvas-portal-capsule).
 * - Portal contents:
 *   - 🌀 swirling portal icon
 *   - Subject / title name
 *   - Child node count badge ('N cards' / '[🔗 N items]')
 * - 4-way 10px anchor ports (top, right, bottom, left) for EdgeLayer wire connection.
 * - Pointer drag & drop in virtual world space.
 * - Double-click interaction:
 *   - Calculates node center: centerX = x + width/2, centerY = y + height/2.
 *   - 3.0x zoom-in transition targeting node center.
 *   - Invokes store.enterSubcanvas(portalSubId).
 *   - Switches workspace to render the child subcanvas.
 * - Eject integration:
 *   - Provides ejectNode(nodeId) calling store.ejectNodeToParent(nodeId).
 */

import { AtollNode, IAtollStore, PortPosition, Point } from '../state/types';
import { CanvasViewport } from './CanvasViewport';

export interface SubcanvasPortalOptions {
  viewport?: CanvasViewport;
  onPortDragStart?: (
    nodeId: string,
    port: PortPosition,
    event: PointerEvent,
    portElement: HTMLElement
  ) => void;
  onDragMove?: (nodeId: string, x: number, y: number) => void;
  onSelect?: (nodeId: string) => void;
}

export class SubcanvasPortal {
  public readonly element: HTMLElement;
  public node: AtollNode;
  private store: IAtollStore;
  private worldContainer: HTMLElement;
  private viewport?: CanvasViewport;
  private options: SubcanvasPortalOptions;

  private titleEl!: HTMLElement;
  private badgeEl!: HTMLElement;
  private iconEl!: HTMLElement;

  private isDragging = false;
  private dragStartScreen: Point = { x: 0, y: 0 };
  private initialNodePos: Point = { x: 0, y: 0 };
  private unsubscribeStore?: () => void;
  private isDestroyed = false;

  constructor(
    node: AtollNode,
    store: IAtollStore,
    worldContainer: HTMLElement,
    viewportOrOptions?: CanvasViewport | SubcanvasPortalOptions,
    optionsArg?: SubcanvasPortalOptions
  ) {
    this.node = {
      ...node,
      width: node.width || 220,
      height: node.height || 48,
      type: 'subcanvas',
    };
    this.store = store;
    this.worldContainer = worldContainer;

    if (viewportOrOptions && 'getViewport' in viewportOrOptions) {
      this.viewport = viewportOrOptions as CanvasViewport;
      this.options = optionsArg ?? {};
    } else {
      this.options = (viewportOrOptions as SubcanvasPortalOptions) ?? optionsArg ?? {};
      this.viewport = this.options.viewport;
    }

    this.element = this.createDOM();
    this.attachEventListeners();
    this.worldContainer.appendChild(this.element);

    // Subscribe to update child node badge count
    this.updateChildCount();
    this.unsubscribeStore = this.store.subscribe(() => {
      if (this.isDestroyed) return;
      this.updateChildCount();
    });
  }

  private createDOM(): HTMLElement {
    const el = document.createElement('div');
    el.className = 'canvas-node glass-node subcanvas-portal-capsule';
    el.setAttribute('data-node-id', this.node.id);
    el.setAttribute('data-node-type', 'subcanvas');
    el.setAttribute('data-interactive', 'true');

    el.style.position = 'absolute';
    el.style.left = `${this.node.x}px`;
    el.style.top = `${this.node.y}px`;
    el.style.width = `${this.node.width}px`;
    el.style.height = `${this.node.height}px`;
    el.style.borderRadius = '9999px';
    el.style.display = 'flex';
    el.style.alignItems = 'center';
    el.style.gap = '10px';
    el.style.padding = '0 16px';
    el.style.boxSizing = 'border-box';
    el.style.cursor = 'grab';
    el.style.userSelect = 'none';

    // 1. 🌀 Portal Icon
    this.iconEl = document.createElement('span');
    this.iconEl.className = 'portal-icon';
    this.iconEl.textContent = '🌀';
    this.iconEl.style.fontSize = '18px';
    this.iconEl.style.lineHeight = '1';

    // 2. Title Text
    this.titleEl = document.createElement('span');
    this.titleEl.className = 'portal-title';
    this.titleEl.textContent = this.node.title || '서브캔버스';
    this.titleEl.style.flex = '1';
    this.titleEl.style.whiteSpace = 'nowrap';
    this.titleEl.style.overflow = 'hidden';
    this.titleEl.style.textOverflow = 'ellipsis';
    this.titleEl.style.fontSize = '13px';
    this.titleEl.style.fontWeight = '600';
    this.titleEl.style.color = 'var(--text-primary, #f4f4f5)';

    // 3. Child Nodes Badge
    this.badgeEl = document.createElement('span');
    this.badgeEl.className = 'portal-badge';
    this.badgeEl.textContent = '0 cards';
    this.badgeEl.style.fontSize = '11px';
    this.badgeEl.style.color = 'var(--accent-lime, #a3e635)';
    this.badgeEl.style.background = 'rgba(163, 230, 53, 0.12)';
    this.badgeEl.style.border = '1px solid rgba(163, 230, 53, 0.3)';
    this.badgeEl.style.padding = '2px 8px';
    this.badgeEl.style.borderRadius = '9999px';
    this.badgeEl.style.whiteSpace = 'nowrap';

    el.appendChild(this.iconEl);
    el.appendChild(this.titleEl);
    el.appendChild(this.badgeEl);

    // 4. 4-Way 10px Anchor Ports (top, right, bottom, left)
    const ports: PortPosition[] = ['top', 'right', 'bottom', 'left'];
    ports.forEach((port) => {
      const portEl = document.createElement('div');
      portEl.className = 'canvas-port port';
      portEl.setAttribute('data-port', port);
      el.appendChild(portEl);
    });

    return el;
  }

  private attachEventListeners(): void {
    // 1. Pointerdown - Drag initiation & stop background canvas pan
    this.element.addEventListener('pointerdown', (e: PointerEvent) => {
      const target = e.target as HTMLElement;

      // Port drag start
      if (target.classList.contains('port') || target.classList.contains('canvas-port')) {
        e.stopPropagation();
        const port = target.getAttribute('data-port') as PortPosition;
        if (port && this.options.onPortDragStart) {
          this.options.onPortDragStart(this.node.id, port, e, target);
        }
        return;
      }

      // Drag start
      e.stopPropagation();
      this.isDragging = true;
      this.dragStartScreen = { x: e.clientX, y: e.clientY };
      this.initialNodePos = { x: this.node.x, y: this.node.y };
      this.element.style.cursor = 'grabbing';
      this.element.setPointerCapture?.(e.pointerId);

      // Publish global drag state for Breadcrumb drop tracking
      (window as any).__ATOLL_DRAGGING_NODE_ID__ = this.node.id;

      if (this.options.onSelect) {
        this.options.onSelect(this.node.id);
      }
    });

    // 2. Pointermove - Virtual world drag movement with zoom compensation
    this.element.addEventListener('pointermove', (e: PointerEvent) => {
      if (!this.isDragging) return;
      e.stopPropagation();

      const zoom = this.viewport?.getViewport().zoom ?? 1.0;
      const dxWorld = (e.clientX - this.dragStartScreen.x) / zoom;
      const dyWorld = (e.clientY - this.dragStartScreen.y) / zoom;

      const newX = Math.round(this.initialNodePos.x + dxWorld);
      const newY = Math.round(this.initialNodePos.y + dyWorld);

      this.node.x = newX;
      this.node.y = newY;
      this.element.style.left = `${newX}px`;
      this.element.style.top = `${newY}px`;

      this.store.updateNodePosition(this.node.id, newX, newY);

      if (this.options.onDragMove) {
        this.options.onDragMove(this.node.id, newX, newY);
      }
    });

    // 3. Pointerup - Drag end
    const onPointerUp = (e: PointerEvent) => {
      if (!this.isDragging) return;
      this.isDragging = false;
      this.element.style.cursor = 'grab';
      try {
        this.element.releasePointerCapture?.(e.pointerId);
      } catch {
        // Safe no-op
      }

      delete (window as any).__ATOLL_DRAGGING_NODE_ID__;
    };

    this.element.addEventListener('pointerup', onPointerUp);
    this.element.addEventListener('pointercancel', onPointerUp);

    // 4. Double-click - 3.0x Zoom-in Transition and Enter Subcanvas
    this.element.addEventListener('dblclick', (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      this.triggerPortalTransition();
    });
  }

  /**
   * Triggers the 3.0x zoom-in drill-down transition and enters the subcanvas workspace.
   */
  public triggerPortalTransition(): void {
    const centerX = this.node.x + this.node.width / 2;
    const centerY = this.node.y + this.node.height / 2;
    const targetZoom = 3.0;

    const subcanvasTargetId = (this.node.metadata?.subcanvasId as string) || this.node.id;

    if (this.viewport) {
      // Smooth animated zoom-in transition
      const startVp = this.viewport.getViewport();
      const startTime = performance.now();
      const duration = 320; // 320ms fluid zoom-in

      const animate = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(1.0, elapsed / duration);
        // Ease-out cubic
        const ease = 1 - Math.pow(1 - progress, 3);

        const currentZoom = startVp.zoom + (targetZoom - startVp.zoom) * ease;

        // Keep node center fixed in viewport center
        const screenCenterX = window.innerWidth / 2;
        const screenCenterY = window.innerHeight / 2;
        const currentPanX = screenCenterX - centerX * currentZoom;
        const currentPanY = screenCenterY - centerY * currentZoom;

        this.viewport?.applyViewport({
          x: currentPanX,
          y: currentPanY,
          zoom: currentZoom,
        });

        if (progress < 1.0) {
          requestAnimationFrame(animate);
        } else {
          // Drill-down complete -> switch subcanvas state
          this.store.enterSubcanvas(subcanvasTargetId);
          // Reset viewport camera for fresh subcanvas canvas
          this.viewport?.panTo(0, 0);
          this.viewport?.setZoom(1.0);
        }
      };

      requestAnimationFrame(animate);
    } else {
      // Fallback: immediate state transition
      this.store.enterSubcanvas(subcanvasTargetId);
    }
  }

  /**
   * Updates the sub-nodes count badge from the store.
   */
  private updateChildCount(): void {
    const targetSubId = (this.node.metadata?.subcanvasId as string) || this.node.id;
    const nodes = this.store.getState().nodes;
    const count = Object.values(nodes).filter(
      (n) => n.subcanvasId === targetSubId
    ).length;

    this.badgeEl.textContent = `${count} cards`;
    this.badgeEl.setAttribute('title', `[🔗 Subcanvas: ${count} items]`);
  }

  /**
   * Ejects a child card from this subcanvas to the parent canvas.
   */
  public ejectNode(childNodeId: string): void {
    this.store.ejectNodeToParent(childNodeId);
  }

  public update(newNode: AtollNode): void {
    this.node = {
      ...this.node,
      ...newNode,
      width: newNode.width || this.node.width,
      height: newNode.height || this.node.height,
    };

    this.element.style.left = `${this.node.x}px`;
    this.element.style.top = `${this.node.y}px`;
    this.element.style.width = `${this.node.width}px`;
    this.element.style.height = `${this.node.height}px`;

    if (newNode.title) {
      this.titleEl.textContent = newNode.title;
    }
    this.updateChildCount();
  }

  public destroy(): void {
    this.isDestroyed = true;
    if (this.unsubscribeStore) {
      this.unsubscribeStore();
      this.unsubscribeStore = undefined;
    }
    this.element.remove();
  }
}
