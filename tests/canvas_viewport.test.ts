/**
 * tests/canvas_viewport.test.ts
 * Comprehensive Vitest Unit & Interaction Suite for CanvasViewport.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  CanvasViewport,
  calculateGridTransform,
  syncGridCss,
  ViewportStore,
} from '../src/canvas/CanvasViewport';
import { ViewportState } from '../src/math/coords';
import { CanvasNode, getNodePortCenter, isPointInPortHitRadius } from '../src/canvas/CanvasNode';
import { EdgeLayer } from '../src/canvas/EdgeLayer';
import { AtollStore } from '../src/state/store';
import { calculateAABBDockSnap } from '../src/math/docking';
import { calculateCubicBezierRoute } from '../src/math/bezier';

describe('CanvasViewport & Dot Matrix Grid Engine', () => {
  let container: HTMLElement;
  let mockStore: ViewportStore & {
    state: { viewport: ViewportState };
    listeners: Set<(state: any) => void>;
    setViewport: (vp: ViewportState) => void;
  };

  beforeEach(() => {
    container = document.createElement('div');
    container.id = 'canvas-app';
    document.body.appendChild(container);

    mockStore = {
      state: { viewport: { x: 0, y: 0, zoom: 1.0 } },
      listeners: new Set(),
      getState() {
        return this.state;
      },
      subscribe(listener: (state: any) => void) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
      },
      setViewport(vp: ViewportState) {
        this.state.viewport = { ...vp };
        this.listeners.forEach((l) => l(this.state));
      },
    };
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  describe('Pure Grid Transform Math (Positive Modulo & Opacity)', () => {
    it('computes exact values under identity viewport', () => {
      const res = calculateGridTransform(0, 0, 1.0, 24);
      expect(res.effectiveGridSize).toBe(24);
      expect(res.offsetX).toBe(0);
      expect(res.offsetY).toBe(0);
      expect(res.dotRadius).toBeCloseTo(1.2, 2);
      expect(res.dotOpacity).toBe(0.10);
    });

    it('wraps positive pan displacements correctly within [0, gridSize)', () => {
      const res = calculateGridTransform(30, 50, 1.0, 24);
      expect(res.offsetX).toBe(6);  // 30 % 24
      expect(res.offsetY).toBe(2);  // 50 % 24
    });

    it('wraps negative pan displacements into strictly positive modulo [0, gridSize)', () => {
      const res = calculateGridTransform(-10, -50, 1.0, 24);
      expect(res.offsetX).toBe(14); // (-10 % 24 + 24) % 24 = 14
      expect(res.offsetY).toBe(22); // (-50 % 24 + 24) % 24 = 22
      expect(res.offsetX).toBeGreaterThanOrEqual(0);
      expect(res.offsetX).toBeLessThan(24);
      expect(res.offsetY).toBeGreaterThanOrEqual(0);
      expect(res.offsetY).toBeLessThan(24);
    });

    it('scales grid size and radius proportionally with zoom factor', () => {
      const res = calculateGridTransform(0, 0, 2.0, 24);
      expect(res.effectiveGridSize).toBe(48);
      expect(res.dotRadius).toBeCloseTo(Math.min(2.0, 1.2 * Math.sqrt(2.0)), 2);
    });

    it('fades dot opacity when zoom scale < 0.5', () => {
      const res = calculateGridTransform(0, 0, 0.25, 24);
      expect(res.dotOpacity).toBe(0.05); // 0.10 * (0.25 / 0.5)
    });

    it('caps dot opacity at 0.12 when zoom scale > 2.0', () => {
      const res = calculateGridTransform(0, 0, 3.0, 24);
      expect(res.dotOpacity).toBe(0.12);
    });

    it('syncGridCss sets CSS custom properties on the target element', () => {
      const el = document.createElement('div');
      syncGridCss(el, -12, 12, 1.5, 24);

      expect(el.style.getPropertyValue('--grid-size')).toBe('36.00px');
      expect(el.style.getPropertyValue('--grid-offset-x')).toBe('24.00px');
      expect(el.style.getPropertyValue('--grid-offset-y')).toBe('12.00px');
      expect(parseFloat(el.style.getPropertyValue('--grid-dot-radius'))).toBeGreaterThan(0.8);
      expect(parseFloat(el.style.getPropertyValue('--grid-dot-opacity'))).toBe(0.1);
    });
  });

  describe('DOM Hierarchy & Initialization', () => {
    it('creates .canvas-viewport, .canvas-grid-bg, and .canvas-world automatically', () => {
      const viewport = new CanvasViewport(container, mockStore);

      const vpEl = container.querySelector('.canvas-viewport');
      const gridEl = container.querySelector('.canvas-grid-bg');
      const worldEl = container.querySelector('.canvas-world');

      expect(vpEl).not.toBeNull();
      expect(gridEl).not.toBeNull();
      expect(worldEl).not.toBeNull();
      expect(viewport.getWorldElement()).toBe(worldEl);

      viewport.destroy();
    });

    it('initializes world transform and container grid CSS variables', () => {
      const viewport = new CanvasViewport(container, mockStore, {
        initialViewport: { x: 100, y: 50, zoom: 1.5 },
      });

      const worldEl = viewport.getWorldElement();
      expect(worldEl.style.transform).toBe('translate(100px, 50px) scale(1.5)');

      expect(container.style.getPropertyValue('--grid-size')).toBe('36.00px');
      viewport.destroy();
    });
  });

  describe('Infinite Pan via Pointer Events', () => {
    it('pans on background left click drag (button 0)', () => {
      const viewport = new CanvasViewport(container, mockStore);
      const vpEl = viewport.getViewportElement();

      // Pointer down on background
      vpEl.dispatchEvent(
        new PointerEvent('pointerdown', {
          button: 0,
          clientX: 100,
          clientY: 100,
          bubbles: true,
        })
      );

      // Pointer move
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          clientX: 150,
          clientY: 180,
          bubbles: true,
        })
      );

      expect(viewport.getViewport()).toEqual({
        x: 50,
        y: 80,
        zoom: 1.0,
      });

      // Pointer up
      window.dispatchEvent(
        new PointerEvent('pointerup', {
          clientX: 150,
          clientY: 180,
          bubbles: true,
        })
      );

      viewport.destroy();
    });

    it('pans on middle click drag (button 1) even over interactive elements', () => {
      const viewport = new CanvasViewport(container, mockStore);
      const nodeEl = document.createElement('div');
      nodeEl.className = 'canvas-node';
      viewport.getWorldElement().appendChild(nodeEl);

      nodeEl.dispatchEvent(
        new PointerEvent('pointerdown', {
          button: 1,
          clientX: 200,
          clientY: 200,
          bubbles: true,
        })
      );

      window.dispatchEvent(
        new PointerEvent('pointermove', {
          clientX: 230,
          clientY: 170,
          bubbles: true,
        })
      );

      expect(viewport.getViewport().x).toBe(30);
      expect(viewport.getViewport().y).toBe(-30);

      viewport.destroy();
    });

    it('does NOT pan on left click drag over interactive canvas node', () => {
      const viewport = new CanvasViewport(container, mockStore);
      const nodeEl = document.createElement('div');
      nodeEl.className = 'canvas-node';
      viewport.getWorldElement().appendChild(nodeEl);

      nodeEl.dispatchEvent(
        new PointerEvent('pointerdown', {
          button: 0,
          clientX: 200,
          clientY: 200,
          bubbles: true,
        })
      );

      window.dispatchEvent(
        new PointerEvent('pointermove', {
          clientX: 250,
          clientY: 250,
          bubbles: true,
        })
      );

      expect(viewport.getViewport().x).toBe(0);
      expect(viewport.getViewport().y).toBe(0);

      viewport.destroy();
    });

    it('pans when Space key is held down even over interactive node', () => {
      const viewport = new CanvasViewport(container, mockStore);
      const nodeEl = document.createElement('div');
      nodeEl.className = 'canvas-node';
      viewport.getWorldElement().appendChild(nodeEl);

      // Press Space
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));

      nodeEl.dispatchEvent(
        new PointerEvent('pointerdown', {
          button: 0,
          clientX: 200,
          clientY: 200,
          bubbles: true,
        })
      );

      window.dispatchEvent(
        new PointerEvent('pointermove', {
          clientX: 240,
          clientY: 260,
          bubbles: true,
        })
      );

      expect(viewport.getViewport().x).toBe(40);
      expect(viewport.getViewport().y).toBe(60);

      // Release Space
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
      viewport.destroy();
    });
  });

  describe('Mouse Wheel Zoom & Cursor Anchoring', () => {
    it('maintains the world point under the cursor invariant when zooming with wheel', () => {
      const viewport = new CanvasViewport(container, mockStore, {
        initialViewport: { x: 100, y: 100, zoom: 1.0 },
      });
      const vpEl = viewport.getViewportElement();

      // Mock getBoundingClientRect
      vi.spyOn(vpEl, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        right: 800,
        bottom: 600,
        width: 800,
        height: 600,
        x: 0,
        y: 0,
        toJSON: () => {},
      });

      const cursorClient = { clientX: 400, clientY: 300 };
      const worldBefore = viewport.clientToWorld(cursorClient.clientX, cursorClient.clientY);

      // Wheel zoom in
      const wheelEv = new WheelEvent('wheel', {
        clientX: cursorClient.clientX,
        clientY: cursorClient.clientY,
        deltaY: -200,
        bubbles: true,
      });
      Object.defineProperty(wheelEv, 'clientX', { value: cursorClient.clientX });
      Object.defineProperty(wheelEv, 'clientY', { value: cursorClient.clientY });
      vpEl.dispatchEvent(wheelEv);

      const vpAfter = viewport.getViewport();
      expect(vpAfter.zoom).toBeGreaterThan(1.0);

      const worldAfter = viewport.clientToWorld(cursorClient.clientX, cursorClient.clientY);
      expect(worldAfter.x).toBeCloseTo(worldBefore.x, 3);
      expect(worldAfter.y).toBeCloseTo(worldBefore.y, 3);

      viewport.destroy();
    });

    it('strictly clamps zoom factor within [0.1, 5.0]', () => {
      const viewport = new CanvasViewport(container, mockStore);

      // Extreme zoom in
      for (let i = 0; i < 20; i++) {
        viewport.zoomIn(2.0);
      }
      expect(viewport.getViewport().zoom).toBe(5.0);

      // Extreme zoom out
      for (let i = 0; i < 30; i++) {
        viewport.zoomOut(2.0);
      }
      expect(viewport.getViewport().zoom).toBe(0.1);

      viewport.destroy();
    });
  });

  describe('Bidirectional AtollStore Sync', () => {
    it('updates store viewport state on pan and zoom', () => {
      const viewport = new CanvasViewport(container, mockStore);

      viewport.panBy(50, -30);
      expect(mockStore.state.viewport.x).toBe(50);
      expect(mockStore.state.viewport.y).toBe(-30);

      viewport.setZoom(2.5, { x: 100, y: 100 });
      expect(mockStore.state.viewport.zoom).toBe(2.5);

      viewport.destroy();
    });

    it('reacts to external store viewport changes without feedback loops', () => {
      const viewport = new CanvasViewport(container, mockStore);

      // External update from store (e.g. Subcanvas portal 3.0x zoom-in)
      mockStore.setViewport({ x: -500, y: -200, zoom: 3.0 });

      expect(viewport.getViewport().x).toBe(-500);
      expect(viewport.getViewport().y).toBe(-200);
      expect(viewport.getViewport().zoom).toBe(3.0);
      expect(viewport.getWorldElement().style.transform).toBe(
        'translate(-500px, -200px) scale(3)'
      );

      viewport.destroy();
    });
  });

  describe('Coordinate Transformation Helpers', () => {
    it('converts clientToWorld and worldToClient symmetrically', () => {
      const viewport = new CanvasViewport(container, mockStore, {
        initialViewport: { x: 200, y: 100, zoom: 2.0 },
      });
      const vpEl = viewport.getViewportElement();
      vi.spyOn(vpEl, 'getBoundingClientRect').mockReturnValue({
        left: 50,
        top: 20,
        right: 850,
        bottom: 620,
        width: 800,
        height: 600,
        x: 50,
        y: 20,
        toJSON: () => {},
      });

      const client = { x: 350, y: 220 };
      const world = viewport.clientToWorld(client.x, client.y);
      const restoredClient = viewport.worldToClient(world);

      expect(restoredClient.x).toBeCloseTo(client.x, 3);
      expect(restoredClient.y).toBeCloseTo(client.y, 3);

      viewport.destroy();
    });

    it('fitToRect centers and fits a bounding box within padding', () => {
      const viewport = new CanvasViewport(container, mockStore);
      const vpEl = viewport.getViewportElement();
      vi.spyOn(vpEl, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        right: 1000,
        bottom: 800,
        width: 1000,
        height: 800,
        x: 0,
        y: 0,
        toJSON: () => {},
      });

      viewport.fitToRect({ x: 100, y: 100, width: 400, height: 200 }, 50);

      const vp = viewport.getViewport();
      expect(vp.zoom).toBeGreaterThan(0.1);
      expect(vp.zoom).toBeLessThanOrEqual(5.0);

      // Center of world rect should transform to center of screen (500, 400)
      const centerWorld = { x: 300, y: 200 };
      const centerScreen = viewport.worldToScreen(centerWorld);
      expect(centerScreen.x).toBeCloseTo(500, 1);
      expect(centerScreen.y).toBeCloseTo(400, 1);

      viewport.destroy();
    });
  });

  describe('CanvasNode Component & 4-Way Ports', () => {
    const sampleNode = { x: 100, y: 200, width: 160, height: 80 };

    it('calculates exact 4-way port center coordinates from bounding box', () => {
      expect(getNodePortCenter(sampleNode, 'top')).toEqual({ x: 180, y: 200 });
      expect(getNodePortCenter(sampleNode, 'right')).toEqual({ x: 260, y: 240 });
      expect(getNodePortCenter(sampleNode, 'bottom')).toEqual({ x: 180, y: 280 });
      expect(getNodePortCenter(sampleNode, 'left')).toEqual({ x: 100, y: 240 });
    });

    it('satisfies 5px base radius and 15px snap hit radius boundary', () => {
      const center = { x: 100, y: 100 };
      // Exact 5px
      expect(isPointInPortHitRadius(105, 100, center, 5)).toBe(true);
      // 5.1px outside base 5px
      expect(isPointInPortHitRadius(105.1, 100, center, 5)).toBe(false);
      // 5.1px inside 15px snap radius
      expect(isPointInPortHitRadius(105.1, 100, center, 15)).toBe(true);
      // 15px exact boundary
      expect(isPointInPortHitRadius(115, 100, center, 15)).toBe(true);
      // 15.1px outside
      expect(isPointInPortHitRadius(115.1, 100, center, 15)).toBe(false);
    });

    it('triggers vertical docking snap guideline within 28px threshold', () => {
      const dragRect = { x: 100, y: 195, width: 160, height: 80 };
      const targetRect = { x: 100, y: 100, width: 160, height: 80 };
      const snap = calculateAABBDockSnap(dragRect, targetRect, 28);

      expect(snap.isSnapped).toBe(true);
      expect(snap.side).toBe('bottom');
      expect(snap.guideline?.y1).toBe(180);
      expect(snap.guideline?.y2).toBe(180);
    });

    it('renders node DOM with liquid glass classes and 4 anchor ports', () => {
      const realStore = new AtollStore();
      const nodeEl = new CanvasNode(
        { id: 'node-test-1', type: 'memo', x: 50, y: 60, width: 180, height: 90, title: 'Test Node', content: 'Testing content' },
        realStore,
        container
      );

      expect(nodeEl.element.classList.contains('canvas-node')).toBe(true);
      expect(nodeEl.element.classList.contains('glass-node')).toBe(true);
      expect(nodeEl.element.getAttribute('data-node-id')).toBe('node-test-1');

      const ports = nodeEl.element.querySelectorAll('.canvas-port');
      expect(ports).toHaveLength(4);
      const portPositions = Array.from(ports).map((p) => p.getAttribute('data-port'));
      expect(portPositions).toEqual(['top', 'right', 'bottom', 'left']);

      nodeEl.destroy();
    });

    it('updates selection state on setSelected', () => {
      const realStore = new AtollStore();
      const nodeEl = new CanvasNode(
        { id: 'sel-node', type: 'card', x: 0, y: 0, width: 100, height: 100 },
        realStore,
        container
      );

      expect(nodeEl.element.classList.contains('is-selected')).toBe(false);
      nodeEl.setSelected(true);
      expect(nodeEl.element.classList.contains('is-selected')).toBe(true);
      nodeEl.setSelected(false);
      expect(nodeEl.element.classList.contains('is-selected')).toBe(false);

      nodeEl.destroy();
    });
  });

  describe('EdgeLayer SVG Bezier Wiring', () => {
    const sampleNode = { x: 100, y: 200, width: 160, height: 80 };

    it('generates compliant cubic bezier route SVG path string', () => {
      const p1 = getNodePortCenter(sampleNode, 'right');
      const p2 = { x: 400, y: 240 };
      const route = calculateCubicBezierRoute(p1, 'right', p2, 'left');

      expect(route.pathString).toMatch(/^M\s*\d+(\.\d+)?,\d+(\.\d+)?\s*C/);
      expect(route.p0).toEqual(p1);
      expect(route.p3).toEqual(p2);
    });

    it('renders SVG path elements for edges in the store', () => {
      const realStore = new AtollStore();
      realStore.addNode({ id: 'n1', type: 'card', x: 50, y: 50, width: 100, height: 80 });
      realStore.addNode({ id: 'n2', type: 'card', x: 300, y: 50, width: 100, height: 80 });
      realStore.addEdge({ id: 'edge-1', fromNodeId: 'n1', fromPort: 'right', toNodeId: 'n2', toPort: 'left' });

      const edgeLayer = new EdgeLayer(realStore, container);

      const pathEl = edgeLayer.svg.querySelector('[data-edge-id="edge-1"]') as SVGPathElement;
      expect(pathEl).not.toBeNull();
      expect(pathEl.getAttribute('d')).toContain('M');

      // Remove edge from store -> path should be removed from DOM
      realStore.removeEdge('edge-1');
      expect(edgeLayer.svg.querySelector('[data-edge-id="edge-1"]')).toBeNull();

      edgeLayer.destroy();
    });
  });
});
