/**
 * src/canvas/CanvasViewport.ts
 * High-performance Infinite Pan & Zoom Viewport Container for Project Atoll.
 * Pure DOM/GPU-composited canvas engine with bidirectional AtollStore sync.
 */

import { Point } from '../math/bezier';
import { Rect } from '../math/docking';
import {
  ViewportState,
  worldToScreen,
  screenToWorld,
  worldRectToScreen,
  screenRectToWorld,
  zoomAtScreenPoint,
} from '../math/coords';

export interface CanvasViewportOptions {
  initialViewport?: ViewportState;
  minZoom?: number;         // default: 0.1
  maxZoom?: number;         // default: 5.0
  zoomSensitivity?: number; // default: 0.0015
  baseGridPitch?: number;   // default: 24
  onViewportChange?: (viewport: ViewportState) => void;
}

export interface GridTransformResult {
  effectiveGridSize: number;
  offsetX: number;
  offsetY: number;
  dotRadius: number;
  dotOpacity: number;
}

/**
 * Calculates positive modulo grid offsets and dynamic dot dimensions for GPU-accelerated styling.
 */
export function calculateGridTransform(
  panX: number,
  panY: number,
  zoom: number,
  basePitch = 24
): GridTransformResult {
  const safeZoom = zoom <= 0 ? 1 : zoom;
  const effectiveGridSize = basePitch * safeZoom;

  // Positive modulo guarantee: range is always [0, effectiveGridSize)
  const offsetX = ((panX % effectiveGridSize) + effectiveGridSize) % effectiveGridSize;
  const offsetY = ((panY % effectiveGridSize) + effectiveGridSize) % effectiveGridSize;

  const dotRadius = Math.max(0.8, Math.min(2.0, 1.2 * Math.sqrt(safeZoom)));

  let dotOpacity = 0.10;
  if (safeZoom < 0.5) {
    dotOpacity = Math.max(0.02, 0.10 * (safeZoom / 0.5));
  } else if (safeZoom > 2.0) {
    dotOpacity = 0.12;
  }

  return {
    effectiveGridSize,
    offsetX,
    offsetY,
    dotRadius,
    dotOpacity,
  };
}

/**
 * Updates CSS custom properties on target element for hardware-accelerated dot matrix background.
 */
export function syncGridCss(
  targetEl: HTMLElement,
  panX: number,
  panY: number,
  zoom: number,
  basePitch = 24
): void {
  const grid = calculateGridTransform(panX, panY, zoom, basePitch);

  targetEl.style.setProperty('--grid-size', `${grid.effectiveGridSize.toFixed(2)}px`);
  targetEl.style.setProperty('--grid-offset-x', `${grid.offsetX.toFixed(2)}px`);
  targetEl.style.setProperty('--grid-offset-y', `${grid.offsetY.toFixed(2)}px`);
  targetEl.style.setProperty('--grid-dot-radius', `${grid.dotRadius.toFixed(2)}px`);
  targetEl.style.setProperty('--grid-dot-opacity', grid.dotOpacity.toFixed(3));
}

/**
 * Duck-typed interface for AtollStore integration
 */
export interface ViewportStore {
  getState(): { viewport?: ViewportState; [key: string]: any };
  subscribe(listener: (state: any) => void): () => void;
  setViewport?(viewport: ViewportState | number, y?: number, zoom?: number): void;
  updateViewport?(viewport: Partial<ViewportState>): void;
}

export class CanvasViewport {
  private containerEl: HTMLElement;
  private viewportEl: HTMLElement;
  private gridBgEl: HTMLElement;
  private worldEl: HTMLElement;

  private viewport: ViewportState;
  private options: Required<CanvasViewportOptions>;
  private store?: ViewportStore;
  private unsubscribeStore?: () => void;

  // Pan Interaction State
  private isPanning = false;
  private panPointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private isSpacePressed = false;

  // Multi-touch pinch zoom state
  private activePointers: Map<number, Point> = new Map();
  private initialPinchDistance = 0;
  private initialPinchZoom = 1;
  private initialPinchCenter: Point = { x: 0, y: 0 };

  // Loop guard for store synchronization
  private isLocalUpdate = false;

  constructor(
    container: HTMLElement,
    store?: ViewportStore,
    options: CanvasViewportOptions = {}
  ) {
    this.containerEl = container;
    this.store = store;

    this.options = {
      initialViewport: options.initialViewport ?? { x: 0, y: 0, zoom: 1.0 },
      minZoom: options.minZoom ?? 0.1,
      maxZoom: options.maxZoom ?? 5.0,
      zoomSensitivity: options.zoomSensitivity ?? 0.0015,
      baseGridPitch: options.baseGridPitch ?? 24,
      onViewportChange: options.onViewportChange ?? (() => {}),
    };

    // Initialize viewport state: options take precedence over store default
    const storeVp = this.store?.getState()?.viewport;
    this.viewport = {
      x: options.initialViewport?.x ?? storeVp?.x ?? 0,
      y: options.initialViewport?.y ?? storeVp?.y ?? 0,
      zoom: options.initialViewport?.zoom ?? storeVp?.zoom ?? 1.0,
    };

    // Ensure DOM structure exists
    const dom = this.setupDOM();
    this.viewportEl = dom.viewportEl;
    this.gridBgEl = dom.gridBgEl;
    this.worldEl = dom.worldEl;

    // Attach event listeners
    this.bindEvents();

    // Subscribe to external store changes
    if (this.store) {
      this.unsubscribeStore = this.store.subscribe((state: any) => {
        if (this.isLocalUpdate) return;
        const newVp = state?.viewport;
        if (
          newVp &&
          (Math.abs(newVp.x - this.viewport.x) > 1e-4 ||
            Math.abs(newVp.y - this.viewport.y) > 1e-4 ||
            Math.abs(newVp.zoom - this.viewport.zoom) > 1e-4)
        ) {
          this.applyViewport(newVp, false);
        }
      });
    }

    // Initial render
    this.applyViewport(this.viewport, false);
  }

  /**
   * Constructs or queries the viewport DOM elements.
   */
  private setupDOM(): {
    viewportEl: HTMLElement;
    gridBgEl: HTMLElement;
    worldEl: HTMLElement;
  } {
    let viewportEl: HTMLElement;
    if (this.containerEl.classList.contains('canvas-viewport')) {
      viewportEl = this.containerEl;
    } else {
      let existing = this.containerEl.querySelector<HTMLElement>('.canvas-viewport');
      if (!existing) {
        existing = document.createElement('div');
        existing.className = 'canvas-viewport';
        this.containerEl.appendChild(existing);
      }
      viewportEl = existing;
    }

    viewportEl.setAttribute('tabindex', '0');
    viewportEl.style.touchAction = 'none';

    let gridBgEl = viewportEl.querySelector<HTMLElement>('.canvas-grid-bg');
    if (!gridBgEl) {
      gridBgEl = document.createElement('div');
      gridBgEl.className = 'canvas-grid-bg';
      viewportEl.appendChild(gridBgEl);
    }

    let worldEl = viewportEl.querySelector<HTMLElement>('.canvas-world');
    if (!worldEl) {
      worldEl = document.createElement('div');
      worldEl.className = 'canvas-world';
      viewportEl.appendChild(worldEl);
    }

    return { viewportEl, gridBgEl, worldEl };
  }

  /**
   * Binds pointer, wheel, keyboard, and window events.
   */
  private bindEvents(): void {
    this.viewportEl.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove, { passive: false });
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);

    this.viewportEl.addEventListener('wheel', this.handleWheel, { passive: false });

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
  }

  /**
   * Determines if an element should trigger background panning.
   */
  private isBackgroundTarget(target: EventTarget | null): boolean {
    if (!target || !(target instanceof Element)) return true;
    if (
      target.closest(
        '.canvas-node, .port, .canvas-edge-path, .interactive, input, textarea, select, button, [data-interactive="true"]'
      )
    ) {
      return false;
    }
    return true;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Multi-touch pinch zoom detection (2 pointers)
    if (this.activePointers.size === 2) {
      const points = Array.from(this.activePointers.values());
      const p1 = points[0];
      const p2 = points[1];
      this.initialPinchDistance = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      this.initialPinchZoom = this.viewport.zoom;

      const rect = this.viewportEl.getBoundingClientRect?.() ?? { left: 0, top: 0 };
      this.initialPinchCenter = {
        x: (p1.x + p2.x) / 2 - rect.left,
        y: (p1.y + p2.y) / 2 - rect.top,
      };
      this.isPanning = false;
      return;
    }

    // Pan Initiation Conditions:
    // 1. Middle mouse button (button 1) anywhere
    // 2. Space key held down + Left mouse button (button 0)
    // 3. Left mouse button (button 0) on background empty space
    // 4. Touch input on background
    const isMiddleClick = e.button === 1;
    const isSpaceLeftClick = this.isSpacePressed && e.button === 0;
    const isBackgroundLeftClick =
      e.button === 0 && this.isBackgroundTarget(e.target);

    if (isMiddleClick || isSpaceLeftClick || isBackgroundLeftClick) {
      this.isPanning = true;
      this.panPointerId = e.pointerId;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      try {
        if (typeof this.viewportEl.setPointerCapture === 'function') {
          this.viewportEl.setPointerCapture(e.pointerId);
        }
      } catch {
        // Fallback for environments lacking full pointer capture
      }

      this.updateCursor();
      e.preventDefault();
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Handle 2-pointer pinch-zoom
    if (this.activePointers.size === 2) {
      const points = Array.from(this.activePointers.values());
      const p1 = points[0];
      const p2 = points[1];
      const currentDistance = Math.hypot(p2.x - p1.x, p2.y - p1.y);

      if (this.initialPinchDistance > 0) {
        const scaleFactor = currentDistance / this.initialPinchDistance;
        const targetZoom = Math.max(
          this.options.minZoom,
          Math.min(this.options.maxZoom, this.initialPinchZoom * scaleFactor)
        );
        this.zoomAt(this.initialPinchCenter, targetZoom);
      }
      e.preventDefault();
      return;
    }

    // Handle Single-pointer drag pan
    if (this.isPanning && e.pointerId === this.panPointerId) {
      const deltaX = e.clientX - this.lastPointerX;
      const deltaY = e.clientY - this.lastPointerY;

      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      this.panBy(deltaX, deltaY);
      e.preventDefault();
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);

    if (this.isPanning && e.pointerId === this.panPointerId) {
      try {
        if (typeof this.viewportEl.releasePointerCapture === 'function') {
          this.viewportEl.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore fallback
      }

      this.isPanning = false;
      this.panPointerId = null;
      this.updateCursor();
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    e.preventDefault();

    const rect = this.viewportEl.getBoundingClientRect?.() ?? { left: 0, top: 0, width: 800, height: 600 };
    const rawX =
      typeof e.clientX === 'number' && !Number.isNaN(e.clientX)
        ? e.clientX
        : (rect.left ?? 0) + (rect.width ? rect.width / 2 : 400);
    const rawY =
      typeof e.clientY === 'number' && !Number.isNaN(e.clientY)
        ? e.clientY
        : (rect.top ?? 0) + (rect.height ? rect.height / 2 : 300);

    const screenAnchor: Point = {
      x: rawX - (rect.left ?? 0),
      y: rawY - (rect.top ?? 0),
    };

    // Normalize delta across line, page, or pixel scroll modes
    let delta = e.deltaY;
    if (e.deltaMode === 1) {
      delta *= 20; // DOM_DELTA_LINE
    } else if (e.deltaMode === 2) {
      delta *= 60; // DOM_DELTA_PAGE
    }

    // Smooth exponential scaling
    const factor = Math.exp(-delta * this.options.zoomSensitivity);
    const targetZoom = this.viewport.zoom * factor;

    this.zoomAt(screenAnchor, targetZoom);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Space' && !this.isSpacePressed) {
      const activeTag = (document.activeElement as HTMLElement)?.tagName?.toLowerCase();
      if (
        activeTag === 'input' ||
        activeTag === 'textarea' ||
        (document.activeElement as HTMLElement)?.isContentEditable
      ) {
        return;
      }

      this.isSpacePressed = true;
      this.updateCursor();
      e.preventDefault();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'Space') {
      this.isSpacePressed = false;
      this.updateCursor();
    }
  };

  private handleWindowBlur = (): void => {
    this.isSpacePressed = false;
    this.isPanning = false;
    this.panPointerId = null;
    this.activePointers.clear();
    this.updateCursor();
  };

  private updateCursor(): void {
    if (this.isPanning) {
      this.viewportEl.style.cursor = 'grabbing';
    } else if (this.isSpacePressed) {
      this.viewportEl.style.cursor = 'grab';
    } else {
      this.viewportEl.style.cursor = 'grab';
    }
  }

  /**
   * Applies the new viewport transform to DOM and notifies subscribers.
   */
  public applyViewport(newViewport: ViewportState, emitToStore = true): void {
    const clampedZoom = Math.max(
      this.options.minZoom,
      Math.min(this.options.maxZoom, newViewport.zoom)
    );

    this.viewport = {
      x: newViewport.x,
      y: newViewport.y,
      zoom: clampedZoom,
    };

    // 1. GPU Transform on virtual world space
    this.worldEl.style.transform = `translate(${this.viewport.x}px, ${this.viewport.y}px) scale(${this.viewport.zoom})`;

    // 2. GPU Dot matrix grid synchronization via CSS custom properties
    syncGridCss(
      this.containerEl,
      this.viewport.x,
      this.viewport.y,
      this.viewport.zoom,
      this.options.baseGridPitch
    );
    if (this.viewportEl !== this.containerEl) {
      syncGridCss(
        this.viewportEl,
        this.viewport.x,
        this.viewport.y,
        this.viewport.zoom,
        this.options.baseGridPitch
      );
    }

    // 3. Bidirectional AtollStore synchronization with echo guard
    if (emitToStore && this.store) {
      this.isLocalUpdate = true;
      try {
        if (typeof this.store.setViewport === 'function') {
          this.store.setViewport(this.viewport);
        } else if (typeof this.store.updateViewport === 'function') {
          this.store.updateViewport(this.viewport);
        }
      } finally {
        this.isLocalUpdate = false;
      }
    }

    // 4. Callback notification
    this.options.onViewportChange(this.viewport);
  }

  // =========================================================================
  // Public Viewport Navigation API
  // =========================================================================

  public getViewport(): ViewportState {
    return { ...this.viewport };
  }

  public setViewport(newVp: Partial<ViewportState>): void {
    this.applyViewport({
      x: newVp.x ?? this.viewport.x,
      y: newVp.y ?? this.viewport.y,
      zoom: newVp.zoom ?? this.viewport.zoom,
    });
  }

  public setZoom(targetZoom: number, anchor?: Point): void {
    if (anchor) {
      this.zoomAt(anchor, targetZoom);
    } else {
      this.applyViewport({
        x: this.viewport.x,
        y: this.viewport.y,
        zoom: targetZoom,
      });
    }
  }

  public panBy(deltaX: number, deltaY: number): void {
    this.applyViewport({
      x: this.viewport.x + deltaX,
      y: this.viewport.y + deltaY,
      zoom: this.viewport.zoom,
    });
  }

  public panTo(x: number, y: number): void {
    this.applyViewport({
      x,
      y,
      zoom: this.viewport.zoom,
    });
  }

  /**
   * Zooms at a given screen anchor point such that the world coordinate under the cursor is fixed.
   */
  public zoomAt(screenAnchor: Point, targetZoom: number): void {
    const updated = zoomAtScreenPoint(this.viewport, screenAnchor, targetZoom);
    this.applyViewport(updated);
  }

  /**
   * Zooms at a browser client coordinate point (e.g. from mouse event).
   */
  public zoomAtClientPoint(clientX: number, clientY: number, targetZoom: number): void {
    const rect = this.viewportEl.getBoundingClientRect?.() ?? { left: 0, top: 0 };
    const anchor: Point = {
      x: clientX - (rect.left ?? 0),
      y: clientY - (rect.top ?? 0),
    };
    this.zoomAt(anchor, targetZoom);
  }

  /**
   * Zooms in towards the center of the viewport.
   */
  public zoomIn(factor = 1.25): void {
    const center = this.getViewportCenterScreen();
    this.zoomAt(center, this.viewport.zoom * factor);
  }

  /**
   * Zooms out away from the center of the viewport.
   */
  public zoomOut(factor = 1.25): void {
    const center = this.getViewportCenterScreen();
    this.zoomAt(center, this.viewport.zoom / factor);
  }

  /**
   * Resets viewport pan to (0, 0) and zoom to 1.0.
   */
  public resetViewport(): void {
    this.applyViewport({ x: 0, y: 0, zoom: 1.0 });
  }

  /**
   * Frames and centers a world rectangle bounding box within the viewport.
   */
  public fitToRect(worldRect: Rect, padding = 40): void {
    const center = this.getViewportCenterScreen();
    const viewWidth = center.x * 2;
    const viewHeight = center.y * 2;
    if (worldRect.width <= 0 || worldRect.height <= 0 || viewWidth <= 0 || viewHeight <= 0) {
      return;
    }

    const scaleX = (viewWidth - padding * 2) / worldRect.width;
    const scaleY = (viewHeight - padding * 2) / worldRect.height;
    const targetZoom = Math.max(
      this.options.minZoom,
      Math.min(this.options.maxZoom, Math.min(scaleX, scaleY))
    );

    const worldCenterX = worldRect.x + worldRect.width / 2;
    const worldCenterY = worldRect.y + worldRect.height / 2;

    const x = center.x - worldCenterX * targetZoom;
    const y = center.y - worldCenterY * targetZoom;

    this.applyViewport({ x, y, zoom: targetZoom });
  }

  public getViewportCenterScreen(): Point {
    const rect = this.viewportEl.getBoundingClientRect?.();
    const width = rect && rect.width > 0 ? rect.width : 1000;
    const height = rect && rect.height > 0 ? rect.height : 800;
    return { x: width / 2, y: height / 2 };
  }

  public getViewportCenterWorld(): Point {
    return this.screenToWorld(this.getViewportCenterScreen());
  }

  // =========================================================================
  // Coordinate Transformation Helpers
  // =========================================================================

  public clientToWorld(clientX: number, clientY: number): Point {
    const rect = this.viewportEl.getBoundingClientRect?.() ?? { left: 0, top: 0 };
    const screenX = clientX - (rect.left ?? 0);
    const screenY = clientY - (rect.top ?? 0);
    return screenToWorld(screenX, screenY, this.viewport);
  }

  public worldToClient(worldPoint: Point): Point {
    const screen = worldToScreen(worldPoint, this.viewport);
    const rect = this.viewportEl.getBoundingClientRect?.() ?? { left: 0, top: 0 };
    return {
      x: screen.x + (rect.left ?? 0),
      y: screen.y + (rect.top ?? 0),
    };
  }

  public screenToWorld(screenPoint: Point): Point {
    return screenToWorld(screenPoint, this.viewport);
  }

  public worldToScreen(worldPoint: Point): Point {
    return worldToScreen(worldPoint, this.viewport);
  }

  public worldRectToScreen(worldRect: Rect): Rect {
    return worldRectToScreen(worldRect, this.viewport);
  }

  public screenRectToWorld(screenRect: Rect): Rect {
    return screenRectToWorld(screenRect, this.viewport);
  }

  // =========================================================================
  // DOM Elements Accessors & Lifecycle
  // =========================================================================

  public getWorldElement(): HTMLElement {
    return this.worldEl;
  }

  public getViewportElement(): HTMLElement {
    return this.viewportEl;
  }

  public getGridElement(): HTMLElement {
    return this.gridBgEl;
  }

  public getContainerElement(): HTMLElement {
    return this.containerEl;
  }

  /**
   * Destroys all event listeners and store subscriptions.
   */
  public destroy(): void {
    this.viewportEl.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);

    this.viewportEl.removeEventListener('wheel', this.handleWheel);

    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);

    this.unsubscribeStore?.();
    this.activePointers.clear();
  }
}
