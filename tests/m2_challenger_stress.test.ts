/**
 * tests/m2_challenger_stress.test.ts
 * Empirical Stress & Boundary Test Suite for Milestone 2 Canvas Architecture:
 * - CanvasViewport (Extreme ±100,000px pan, rapid wheel zoom, cursor world invariance)
 * - Dot Grid Sync (Positive modulo & background size under extreme negative/positive pan)
 * - CanvasNode (Multi-node drag, 3000px/s velocity, 28.000px vs 28.001px lime snap guideline illumination across non-1.0x zooms)
 * - EdgeLayer (1:N fan-out wiring, collinear ports, zero distance, dynamic path rerouting)
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  CanvasViewport,
  calculateGridTransform,
  syncGridCss,
  ViewportStore,
} from '../src/canvas/CanvasViewport';
import {
  CanvasNode,
  getNodePortCenter,
  isPointInPortHitRadius,
} from '../src/canvas/CanvasNode';
import { EdgeLayer } from '../src/canvas/EdgeLayer';
import { AtollStore } from '../src/state/store';
import { AtollNode, AtollEdge, PortPosition } from '../src/state/types';
import { calculateAABBDockSnap } from '../src/math/docking';
import {
  calculateCubicBezierRoute,
  Point,
  evaluateCubicBezier,
} from '../src/math/bezier';
import {
  worldToScreen,
  screenToWorld,
  zoomAtScreenPoint,
  ViewportState,
} from '../src/math/coords';

describe('M2 Empirical Challenger Stress Harness', () => {
  let container: HTMLElement;
  let store: AtollStore;

  beforeEach(() => {
    container = document.createElement('div');
    container.id = 'stress-canvas-root';
    container.style.width = '1200px';
    container.style.height = '900px';
    document.body.appendChild(container);

    store = new AtollStore();
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  // =========================================================================
  // Area 1: Viewport Extreme Coordinates & Rapid Wheel Sequences
  // =========================================================================
  describe('Area 1: Viewport Extreme Coordinates & Rapid Zoom Sequences', () => {
    it('handles extreme pan coordinates (±100,000px, ±1,000,000px) with reversible coordinate transforms', () => {
      const viewport = new CanvasViewport(container, store, {
        initialViewport: { x: 0, y: 0, zoom: 1.0 },
      });

      const extremePans: [number, number][] = [
        [100_000, 100_000],
        [-100_000, -100_000],
        [100_000, -100_000],
        [-100_000, 100_000],
        [1_000_000, -1_000_000],
        [-1_000_000, 1_000_000],
      ];

      const testZooms = [0.1, 0.5, 1.0, 2.5, 5.0];

      for (const [px, py] of extremePans) {
        for (const zoom of testZooms) {
          viewport.applyViewport({ x: px, y: py, zoom });

          const curVp = viewport.getViewport();
          expect(curVp.x).toBe(px);
          expect(curVp.y).toBe(py);
          expect(curVp.zoom).toBe(zoom);

          // Check DOM transform format without corruption or NaN
          const worldEl = viewport.getWorldElement();
          expect(worldEl.style.transform).toBe(`translate(${px}px, ${py}px) scale(${zoom})`);
          expect(worldEl.style.transform).not.toContain('NaN');
          expect(worldEl.style.transform).not.toContain('undefined');

          // Stress test 100 random screen coordinates for round-trip invariance
          for (let i = 0; i < 50; i++) {
            const screenPt: Point = {
              x: (Math.random() - 0.5) * 4000,
              y: (Math.random() - 0.5) * 4000,
            };

            const worldPt = viewport.screenToWorld(screenPt);
            expect(Number.isFinite(worldPt.x)).toBe(true);
            expect(Number.isFinite(worldPt.y)).toBe(true);

            const roundTripScreen = viewport.worldToScreen(worldPt);
            expect(roundTripScreen.x).toBeCloseTo(screenPt.x, 3);
            expect(roundTripScreen.y).toBeCloseTo(screenPt.y, 3);
          }
        }
      }

      viewport.destroy();
    });

    it('maintains world coordinate invariant under cursor during rapid wheel zoom sequences', () => {
      const viewport = new CanvasViewport(container, store, {
        initialViewport: { x: 50_000, y: -50_000, zoom: 1.0 },
      });
      const vpEl = viewport.getViewportElement();

      vi.spyOn(vpEl, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        right: 1200,
        bottom: 900,
        width: 1200,
        height: 900,
        x: 0,
        y: 0,
        toJSON: () => {},
      });

      const cursorAnchors: Point[] = [
        { x: 0, y: 0 },
        { x: 600, y: 450 },
        { x: 1200, y: 900 },
        { x: 300, y: 700 },
        { x: 950, y: 150 },
      ];

      for (const anchor of cursorAnchors) {
        // Reset viewport to extreme state
        viewport.applyViewport({ x: 75_000, y: -45_000, zoom: 1.0 });

        const worldBefore = viewport.clientToWorld(anchor.x, anchor.y);

        // Rapid sequence of 100 wheel zoom events (alternating zoom in / out with varying deltas)
        for (let step = 0; step < 100; step++) {
          const deltaY = (step % 2 === 0 ? -1 : 1) * (50 + (step * 3) % 120);
          const wheelEv = new WheelEvent('wheel', {
            clientX: anchor.x,
            clientY: anchor.y,
            deltaY,
            bubbles: true,
          });
          Object.defineProperty(wheelEv, 'clientX', { value: anchor.x });
          Object.defineProperty(wheelEv, 'clientY', { value: anchor.y });
          vpEl.dispatchEvent(wheelEv);

          const worldDuring = viewport.clientToWorld(anchor.x, anchor.y);
          expect(worldDuring.x).toBeCloseTo(worldBefore.x, 2);
          expect(worldDuring.y).toBeCloseTo(worldBefore.y, 2);

          const curZoom = viewport.getViewport().zoom;
          expect(curZoom).toBeGreaterThanOrEqual(0.1);
          expect(curZoom).toBeLessThanOrEqual(5.0);
          expect(Number.isNaN(curZoom)).toBe(false);
        }
      }

      viewport.destroy();
    });

    it('clamps zoom strictly within [0.1, 5.0] under 500 continuous high-velocity wheel events', () => {
      const viewport = new CanvasViewport(container, store, {
        initialViewport: { x: 0, y: 0, zoom: 1.0 },
      });
      const vpEl = viewport.getViewportElement();

      // Continuous massive zoom-in
      for (let i = 0; i < 250; i++) {
        const ev = new WheelEvent('wheel', { clientX: 400, clientY: 300, deltaY: -1000, bubbles: true });
        Object.defineProperty(ev, 'clientX', { value: 400 });
        Object.defineProperty(ev, 'clientY', { value: 300 });
        vpEl.dispatchEvent(ev);
      }
      expect(viewport.getViewport().zoom).toBe(5.0);

      // Continuous massive zoom-out
      for (let i = 0; i < 300; i++) {
        const ev = new WheelEvent('wheel', { clientX: 400, clientY: 300, deltaY: 1000, bubbles: true });
        Object.defineProperty(ev, 'clientX', { value: 400 });
        Object.defineProperty(ev, 'clientY', { value: 300 });
        vpEl.dispatchEvent(ev);
      }
      expect(viewport.getViewport().zoom).toBe(0.1);

      viewport.destroy();
    });
  });

  // =========================================================================
  // Area 2: Dot Grid Sync & Positive Modulo Verification
  // =========================================================================
  describe('Area 2: Dot Grid Sync & Positive Modulo Under Extreme Pan', () => {
    it('guarantees strictly positive modulo offset [0, effectiveGridSize) across 1,000 extreme pans', () => {
      const testZooms = [0.1, 0.23, 0.5, 0.777, 1.0, 1.333, 2.0, 3.456, 5.0];
      const basePitch = 24;

      // Deterministic pseudo-random seed generator
      let seed = 42;
      function pseudoRandom(): number {
        seed = (seed * 9301 + 49297) % 233280;
        return seed / 233280;
      }

      for (const zoom of testZooms) {
        const effectiveGridSize = basePitch * zoom;

        for (let i = 0; i < 100; i++) {
          // Generate extreme pan between -1,000,000 and +1,000,000
          const panX = (pseudoRandom() - 0.5) * 2_000_000;
          const panY = (pseudoRandom() - 0.5) * 2_000_000;

          const grid = calculateGridTransform(panX, panY, zoom, basePitch);

          expect(grid.effectiveGridSize).toBeCloseTo(effectiveGridSize, 4);

          // Oracle 1: Must be strictly non-negative
          expect(grid.offsetX).toBeGreaterThanOrEqual(0);
          expect(grid.offsetY).toBeGreaterThanOrEqual(0);

          // Oracle 2: Must be strictly less than effectiveGridSize
          expect(grid.offsetX).toBeLessThan(effectiveGridSize);
          expect(grid.offsetY).toBeLessThan(effectiveGridSize);

          // Oracle 3: Must not be -0
          expect(Object.is(grid.offsetX, -0)).toBe(false);
          expect(Object.is(grid.offsetY, -0)).toBe(false);

          // Oracle 4: Dot radius bounds [0.8, 2.0]
          expect(grid.dotRadius).toBeGreaterThanOrEqual(0.8);
          expect(grid.dotRadius).toBeLessThanOrEqual(2.0);

          // Oracle 5: Dot opacity bounds [0.02, 0.12]
          expect(grid.dotOpacity).toBeGreaterThanOrEqual(0.02);
          expect(grid.dotOpacity).toBeLessThanOrEqual(0.12);
        }
      }
    });

    it('syncGridCss produces valid CSS custom properties without NaN on extreme positive and negative coordinates', () => {
      const testEl = document.createElement('div');

      const extremeCases = [
        { panX: 100_000, panY: 100_000, zoom: 1.0 },
        { panX: -100_000, panY: -100_000, zoom: 1.0 },
        { panX: -99_999.7, panY: 99_999.3, zoom: 0.25 },
        { panX: 500_000, panY: -500_000, zoom: 4.8 },
      ];

      for (const c of extremeCases) {
        syncGridCss(testEl, c.panX, c.panY, c.zoom, 24);

        const gridSizeStr = testEl.style.getPropertyValue('--grid-size');
        const offsetXStr = testEl.style.getPropertyValue('--grid-offset-x');
        const offsetYStr = testEl.style.getPropertyValue('--grid-offset-y');
        const dotRadiusStr = testEl.style.getPropertyValue('--grid-dot-radius');
        const dotOpacityStr = testEl.style.getPropertyValue('--grid-dot-opacity');

        expect(gridSizeStr).toMatch(/^\d+(\.\d+)?px$/);
        expect(offsetXStr).toMatch(/^\d+(\.\d+)?px$/);
        expect(offsetYStr).toMatch(/^\d+(\.\d+)?px$/);
        expect(dotRadiusStr).toMatch(/^\d+(\.\d+)?px$/);
        expect(dotOpacityStr).toMatch(/^\d+(\.\d+)?$/);

        expect(gridSizeStr).not.toContain('NaN');
        expect(offsetXStr).not.toContain('-'); // strictly positive
        expect(offsetYStr).not.toContain('-');

        const gridSize = parseFloat(gridSizeStr);
        const offsetX = parseFloat(offsetXStr);
        const offsetY = parseFloat(offsetYStr);

        expect(offsetX).toBeGreaterThanOrEqual(0);
        expect(offsetX).toBeLessThanOrEqual(gridSize);
        expect(offsetY).toBeGreaterThanOrEqual(0);
        expect(offsetY).toBeLessThanOrEqual(gridSize);
      }
    });
  });

  // =========================================================================
  // Area 3: CanvasNode Boundary Testing (28.000px vs 28.001px Snap Guidelines & Velocity)
  // =========================================================================
  describe('Area 3: CanvasNode Multi-Node Drag, Rapid Velocity & 28.000px vs 28.001px Boundary', () => {
    const targetNodeData: AtollNode = {
      id: 'target-node',
      type: 'card',
      x: 100,
      y: 100,
      width: 160,
      height: 80,
    };

    it('boundary test: 28.000px vs 28.001px lime snap guideline illumination across non-1.0x zooms (0.5x, 1.0x, 2.0x, 3.0x)', () => {
      const testZooms = [0.5, 1.0, 2.0, 3.0];

      for (const zoom of testZooms) {
        const localStore = new AtollStore();
        localStore.setViewport({ x: 0, y: 0, zoom });
        localStore.addNode({ ...targetNodeData });

        // Moving node initially placed far away at (100, 500)
        const dragNodeData: AtollNode = {
          id: 'drag-node',
          type: 'card',
          x: 100,
          y: 500,
          width: 160,
          height: 80,
        };
        localStore.addNode(dragNodeData);

        const worldContainer = document.createElement('div');
        worldContainer.className = 'canvas-world';
        container.appendChild(worldContainer);

        const dragNode = new CanvasNode(dragNodeData, localStore, worldContainer);

        // Target bottom edge is y = 100 + 80 = 180.
        // For drag node to be docked at bottom:
        // Exact 28.000px distance -> dragNode.y = 180 + 28.000 = 208.000
        // Exact 28.001px distance -> dragNode.y = 180 + 28.001 = 208.001
        // Initial dragNode.y is 500.
        // Screen dy = (worldTargetY - initialY) * zoom

        // 1. Simulate pointerdown at (100, 100) screen coords
        dragNode.element.dispatchEvent(
          new PointerEvent('pointerdown', {
            button: 0,
            clientX: 100,
            clientY: 100,
            bubbles: true,
          })
        );

        // TEST 1: Exactly 28.000px boundary
        const targetWorldY_28 = 208.000;
        const deltaWorld_28 = targetWorldY_28 - 500; // -292
        const screenMoveY_28 = 100 + deltaWorld_28 * zoom;

        dragNode.element.dispatchEvent(
          new PointerEvent('pointermove', {
            clientX: 100,
            clientY: screenMoveY_28,
            bubbles: true,
          })
        );

        let guidelineEl = worldContainer.querySelector('.snap-guideline-lime') as HTMLElement | null;
        expect(guidelineEl).not.toBeNull();
        expect(guidelineEl?.style.display).toBe('block');
        expect(guidelineEl?.classList.contains('snap-guideline-lime')).toBe(true);

        // TEST 2: Exactly 28.001px boundary (1/1000th pixel beyond threshold)
        const targetWorldY_28_001 = 208.001;
        const deltaWorld_28_001 = targetWorldY_28_001 - 500;
        const screenMoveY_28_001 = 100 + deltaWorld_28_001 * zoom;

        dragNode.element.dispatchEvent(
          new PointerEvent('pointermove', {
            clientX: 100,
            clientY: screenMoveY_28_001,
            bubbles: true,
          })
        );

        guidelineEl = worldContainer.querySelector('.snap-guideline-lime') as HTMLElement | null;
        expect(guidelineEl?.style.display).toBe('none');

        // Clean up
        dragNode.element.dispatchEvent(
          new PointerEvent('pointerup', {
            clientX: 100,
            clientY: screenMoveY_28_001,
            bubbles: true,
          })
        );
        dragNode.destroy();
        worldContainer.remove();
      }
    });

    it('commits vertical CompoundStack combination on pointerup at 28.000px, but freeforms at 28.001px', () => {
      const localStore = new AtollStore();
      localStore.addNode({ ...targetNodeData });
      localStore.addNode({
        id: 'drag-node-combine',
        type: 'card',
        x: 100,
        y: 500,
        width: 160,
        height: 80,
      });

      const worldContainer = document.createElement('div');
      container.appendChild(worldContainer);

      const dragNode = new CanvasNode(
        localStore.getState().nodes['drag-node-combine'],
        localStore,
        worldContainer
      );

      // 1. Drag to 28.000px -> Pointer Up should trigger combineToStack
      dragNode.element.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 100, clientY: 100 }));
      dragNode.element.dispatchEvent(new PointerEvent('pointermove', { clientX: 100, clientY: 100 + (208 - 500) }));
      dragNode.element.dispatchEvent(new PointerEvent('pointerup', { clientX: 100, clientY: 100 + (208 - 500) }));

      const stacksAfterDock = Object.values(localStore.getState().stacks);
      expect(stacksAfterDock.length).toBe(1);
      expect(stacksAfterDock[0].nodeIds).toEqual(['target-node', 'drag-node-combine']);

      // 2. Detach and drag to 28.001px -> Pointer Up should NOT combine
      localStore.detachFromStack(stacksAfterDock[0].id, 'drag-node-combine', { x: 100, y: 500 });
      expect(Object.values(localStore.getState().stacks).length).toBe(0);
      dragNode.update(localStore.getState().nodes['drag-node-combine']);

      dragNode.element.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 100, clientY: 100 }));
      dragNode.element.dispatchEvent(new PointerEvent('pointermove', { clientX: 100, clientY: 100 + (208.001 - 500) }));
      dragNode.element.dispatchEvent(new PointerEvent('pointerup', { clientX: 100, clientY: 100 + (208.001 - 500) }));

      const stacksAfterFreeform = Object.values(localStore.getState().stacks);
      expect(stacksAfterFreeform.length).toBe(0);
      expect(localStore.getState().nodes['drag-node-combine'].y).toBeCloseTo(208.001, 3);

      dragNode.destroy();
      worldContainer.remove();
    });

    it('survives rapid pointer movement (3000px/s) without displacement drift or detachment', () => {
      const nodeData: AtollNode = { id: 'fast-node', type: 'code', x: 200, y: 200, width: 150, height: 100 };
      store.addNode(nodeData);

      const worldContainer = document.createElement('div');
      container.appendChild(worldContainer);

      const node = new CanvasNode(nodeData, store, worldContainer);

      // Pointer down
      node.element.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 200, clientY: 200 }));

      // Simulate rapid 3000px jump in a single move
      node.element.dispatchEvent(new PointerEvent('pointermove', { clientX: 3200, clientY: 1700 }));

      // Verify DOM element was updated directly to 200 + 3000 = 3200, 200 + 1500 = 1700
      expect(node.element.style.left).toBe('3200px');
      expect(node.element.style.top).toBe('1700px');

      // Pointer up commits to store
      node.element.dispatchEvent(new PointerEvent('pointerup', { clientX: 3200, clientY: 1700 }));
      expect(store.getState().nodes['fast-node'].x).toBe(3200);
      expect(store.getState().nodes['fast-node'].y).toBe(1700);

      node.destroy();
      worldContainer.remove();
    });

    it('isolates multi-node sequential and concurrent pointer drag events', () => {
      const n1Data: AtollNode = { id: 'm-node-1', type: 'memo', x: 0, y: 0, width: 100, height: 100 };
      const n2Data: AtollNode = { id: 'm-node-2', type: 'memo', x: 500, y: 500, width: 100, height: 100 };
      store.addNode(n1Data);
      store.addNode(n2Data);

      const worldContainer = document.createElement('div');
      container.appendChild(worldContainer);

      const n1 = new CanvasNode(n1Data, store, worldContainer);
      const n2 = new CanvasNode(n2Data, store, worldContainer);

      // Drag N1 with pointer 1
      n1.element.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, button: 0, clientX: 0, clientY: 0 }));
      n1.element.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 120, clientY: 80 }));

      // N1 moved, N2 untouched
      expect(n1.element.style.left).toBe('120px');
      expect(n1.element.style.top).toBe('80px');
      expect(n2.element.style.left).toBe('500px');
      expect(n2.element.style.top).toBe('500px');

      // Drag N2 with pointer 2
      n2.element.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 2, button: 0, clientX: 500, clientY: 500 }));
      n2.element.dispatchEvent(new PointerEvent('pointermove', { pointerId: 2, clientX: 550, clientY: 600 }));

      expect(n2.element.style.left).toBe('550px');
      expect(n2.element.style.top).toBe('600px');
      expect(n1.element.style.left).toBe('120px');

      // Release both
      n1.element.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 120, clientY: 80 }));
      n2.element.dispatchEvent(new PointerEvent('pointerup', { pointerId: 2, clientX: 550, clientY: 600 }));

      expect(store.getState().nodes['m-node-1'].x).toBe(120);
      expect(store.getState().nodes['m-node-2'].x).toBe(550);

      n1.destroy();
      n2.destroy();
      worldContainer.remove();
    });
  });

  // =========================================================================
  // Area 4: EdgeLayer SVG Bezier Wiring Stress Testing
  // =========================================================================
  describe('Area 4: EdgeLayer 1:N Fan-Out, Collinear, Zero-Distance & High-Freq Rerouting', () => {
    it('supports 1:N fan-out wiring (1 source to 20 targets) and synchronizes all paths on node drag', () => {
      // 1 source node
      const sourceNode: AtollNode = { id: 'fan-source', type: 'card', x: 200, y: 400, width: 160, height: 80 };
      store.addNode(sourceNode);

      const N = 20;
      for (let i = 0; i < N; i++) {
        const targetNode: AtollNode = {
          id: `fan-target-${i}`,
          type: 'card',
          x: 600,
          y: i * 100,
          width: 160,
          height: 80,
        };
        store.addNode(targetNode);

        const edge: AtollEdge = {
          id: `fan-edge-${i}`,
          fromNodeId: 'fan-source',
          fromPort: 'right',
          toNodeId: `fan-target-${i}`,
          toPort: 'left',
        };
        store.addEdge(edge);
      }

      const edgeLayer = new EdgeLayer(store, container);

      // Verify N paths are rendered
      const paths = edgeLayer.svg.querySelectorAll('.edges-group path');
      expect(paths.length).toBe(N);

      // High-frequency drag updates on source node
      for (let step = 0; step < 50; step++) {
        const newX = 200 + step * 4;
        const newY = 400 + Math.sin(step) * 50;

        edgeLayer.updateNodeDraftPosition('fan-source', newX, newY);

        // Every single path must start at the updated source port center (newX + 160, newY + 40)
        const expectedStart = { x: newX + 160, y: newY + 40 };

        for (let i = 0; i < N; i++) {
          const pathEl = edgeLayer.svg.querySelector(`[data-edge-id="fan-edge-${i}"]`);
          expect(pathEl).not.toBeNull();
          const d = pathEl?.getAttribute('d');
          expect(d).toMatch(new RegExp(`^M\\s*${expectedStart.x.toFixed(0)}`));
        }
      }

      edgeLayer.destroy();
    });

    it('evaluates collinear port alignments (dy = 0 or dx = 0) without NaN, division by zero, or inversions', () => {
      const ports: PortPosition[] = ['top', 'right', 'bottom', 'left'];

      // Horizontal Collinear (dy = 0)
      const horizontalDistances = [1, 10, 50, 100, 500, -1, -50, -500];
      for (const dist of horizontalDistances) {
        const p0: Point = { x: 200, y: 300 };
        const p3: Point = { x: 200 + dist, y: 300 };

        for (const sp of ports) {
          for (const ep of ports) {
            const route = calculateCubicBezierRoute(p0, sp, p3, ep);

            expect(Number.isNaN(route.p1.x)).toBe(false);
            expect(Number.isNaN(route.p1.y)).toBe(false);
            expect(Number.isNaN(route.p2.x)).toBe(false);
            expect(Number.isNaN(route.p2.y)).toBe(false);
            expect(Number.isFinite(route.p1.x)).toBe(true);
            expect(Number.isFinite(route.p2.x)).toBe(true);

            expect(route.pathString).toMatch(/^M\s*-?\d+(\.\d+)?,-?\d+(\.\d+)?\s*C/);
            expect(route.pathString).not.toContain('NaN');
            expect(route.pathString).not.toContain('Infinity');
          }
        }
      }

      // Vertical Collinear (dx = 0)
      const verticalDistances = [1, 10, 50, 100, 500, -1, -50, -500];
      for (const dist of verticalDistances) {
        const p0: Point = { x: 400, y: 200 };
        const p3: Point = { x: 400, y: 200 + dist };

        for (const sp of ports) {
          for (const ep of ports) {
            const route = calculateCubicBezierRoute(p0, sp, p3, ep);

            expect(Number.isNaN(route.p1.x)).toBe(false);
            expect(Number.isNaN(route.p1.y)).toBe(false);
            expect(Number.isNaN(route.p2.x)).toBe(false);
            expect(Number.isNaN(route.p2.y)).toBe(false);

            expect(route.pathString).not.toContain('NaN');
          }
        }
      }
    });

    it('evaluates zero-distance edge condition (p0 == p3) across all 16 port combinations', () => {
      const ports: PortPosition[] = ['top', 'right', 'bottom', 'left'];
      const zeroPoint: Point = { x: 350, y: 250 };

      for (const sp of ports) {
        for (const ep of ports) {
          const route = calculateCubicBezierRoute(zeroPoint, sp, zeroPoint, ep);

          expect(route.p0).toEqual(zeroPoint);
          expect(route.p3).toEqual(zeroPoint);
          expect(Number.isNaN(route.p1.x)).toBe(false);
          expect(Number.isNaN(route.p1.y)).toBe(false);
          expect(Number.isNaN(route.p2.x)).toBe(false);
          expect(Number.isNaN(route.p2.y)).toBe(false);

          expect(route.pathString).not.toContain('NaN');
          expect(route.pathString).not.toContain('Infinity');

          // Check bezier curve mid-point evaluation
          const midPt = evaluateCubicBezier(route.p0, route.p1, route.p2, route.p3, 0.5);
          expect(Number.isFinite(midPt.x)).toBe(true);
          expect(Number.isFinite(midPt.y)).toBe(true);
        }
      }
    });

    it('supports 1,000 rapid circular trajectory rerouting steps without performance degradation or SVG leaking', () => {
      const nodeA: AtollNode = { id: 'rot-a', type: 'card', x: 300, y: 300, width: 100, height: 100 };
      const nodeB: AtollNode = { id: 'rot-b', type: 'card', x: 600, y: 300, width: 100, height: 100 };
      store.addNode(nodeA);
      store.addNode(nodeB);

      store.addEdge({
        id: 'rot-edge',
        fromNodeId: 'rot-a',
        fromPort: 'right',
        toNodeId: 'rot-b',
        toPort: 'left',
      });

      const edgeLayer = new EdgeLayer(store, container);

      const pathEl = edgeLayer.svg.querySelector('[data-edge-id="rot-edge"]') as SVGPathElement;
      expect(pathEl).not.toBeNull();

      const startTime = performance.now();

      // Orbit nodeA around (300, 300) in 1,000 steps
      for (let i = 0; i < 1000; i++) {
        const angle = (i / 1000) * 2 * Math.PI;
        const newX = 300 + Math.cos(angle) * 150;
        const newY = 300 + Math.sin(angle) * 150;

        edgeLayer.updateNodeDraftPosition('rot-a', newX, newY);

        const currentD = pathEl.getAttribute('d');
        expect(currentD).not.toBeNull();
        expect(currentD).not.toContain('NaN');
      }

      const elapsed = performance.now() - startTime;
      // 1000 updates should complete well under 1000ms (1 update < 1ms)
      expect(elapsed).toBeLessThan(1000);

      // Verify no extra path elements were leaked
      expect(edgeLayer.svg.querySelectorAll('.edges-group path').length).toBe(1);

      edgeLayer.destroy();
    });

    it('handles interactive port-to-port drafting lifecycle including 15.000px vs 15.001px snap radius and self-connection rejection', () => {
      const nodeA: AtollNode = { id: 'draft-a', type: 'card', x: 100, y: 100, width: 100, height: 100 };
      const nodeB: AtollNode = { id: 'draft-b', type: 'card', x: 400, y: 100, width: 100, height: 100 };
      store.addNode(nodeA);
      store.addNode(nodeB);

      const edgeLayer = new EdgeLayer(store, container);

      // Target port center: Node B left port is at (400, 150)
      const targetPortPos = getNodePortCenter(nodeB, 'left');
      expect(targetPortPos).toEqual({ x: 400, y: 150 });

      // 1. Start drafting from Node A right port (200, 150)
      const startEv = new PointerEvent('pointerdown', { clientX: 200, clientY: 150 });
      edgeLayer.startDrafting('draft-a', 'right', startEv);

      const draftPath = edgeLayer.svg.querySelector('.draft-edge') as SVGPathElement;
      expect(draftPath.style.display).toBe('block');

      // 2. Move to 15.000px away from target port center -> snaps to target port
      // Position: (400 - 15.000, 150) = (385.000, 150)
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 385.000, clientY: 150 }));
      let draftD = draftPath.getAttribute('d');
      expect(draftD).toMatch(/400,150$/); // Ends at exact target port center (400, 150)

      // 3. Move to 15.001px away from target port center -> does NOT snap, routes to cursor
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 384.999, clientY: 150 }));
      draftD = draftPath.getAttribute('d');
      expect(draftD).not.toMatch(/400,150$/); // Ends at cursor (385)
      expect(draftD).toContain('385');

      // 4. Move back to 15.000px and drop (pointerup) -> commits edge to store
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 385.000, clientY: 150 }));
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: 385.000, clientY: 150 }));

      // Draft path hidden
      expect(draftPath.style.display).toBe('none');

      // Edge committed to store
      const edges = Object.values(store.getState().edges);
      expect(edges.length).toBe(1);
      expect(edges[0].fromNodeId).toBe('draft-a');
      expect(edges[0].fromPort).toBe('right');
      expect(edges[0].toNodeId).toBe('draft-b');
      expect(edges[0].toPort).toBe('left');

      // Permanent SVG path created
      const permanentPath = edgeLayer.svg.querySelector(`[data-edge-id="${edges[0].id}"]`);
      expect(permanentPath).not.toBeNull();

      // 5. Test self-connection rejection: drag from Node A right port to Node A top port
      edgeLayer.startDrafting('draft-a', 'right', startEv);
      // Drop over Node A top port (150, 100)
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 150, clientY: 100 }));
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: 150, clientY: 100 }));

      // Edge count should still be 1 (no self-loop edge created)
      expect(Object.values(store.getState().edges).length).toBe(1);

      edgeLayer.destroy();
    });

    it('isolates edges and nodes across subcanvas hierarchies', () => {
      // Root canvas nodes
      store.addNode({ id: 'root-1', type: 'card', x: 100, y: 100, width: 100, height: 100 });
      store.addNode({ id: 'root-2', type: 'card', x: 300, y: 100, width: 100, height: 100 });
      store.addEdge({ id: 'root-edge', fromNodeId: 'root-1', fromPort: 'right', toNodeId: 'root-2', toPort: 'left' });

      // Subcanvas nodes (subcanvasId: 'sub-portal-1')
      store.addNode({ id: 'sub-1', subcanvasId: 'sub-portal-1', type: 'card', x: 100, y: 100, width: 100, height: 100 });
      store.addNode({ id: 'sub-2', subcanvasId: 'sub-portal-1', type: 'card', x: 300, y: 100, width: 100, height: 100 });
      store.addEdge({ id: 'sub-edge', subcanvasId: 'sub-portal-1', fromNodeId: 'sub-1', fromPort: 'right', toNodeId: 'sub-2', toPort: 'left' });

      const edgeLayer = new EdgeLayer(store, container);

      // In root canvas (currentSubcanvasId = null): only root-edge should be in DOM
      expect(edgeLayer.svg.querySelector('[data-edge-id="root-edge"]')).not.toBeNull();
      expect(edgeLayer.svg.querySelector('[data-edge-id="sub-edge"]')).toBeNull();

      // Enter subcanvas
      store.enterSubcanvas('sub-portal-1');
      expect(edgeLayer.svg.querySelector('[data-edge-id="root-edge"]')).toBeNull();
      expect(edgeLayer.svg.querySelector('[data-edge-id="sub-edge"]')).not.toBeNull();

      // Exit back to root
      store.exitToParentSubcanvas();
      expect(edgeLayer.svg.querySelector('[data-edge-id="root-edge"]')).not.toBeNull();
      expect(edgeLayer.svg.querySelector('[data-edge-id="sub-edge"]')).toBeNull();

      edgeLayer.destroy();
    });

    it('viewport fitToRect survives degenerate bounding boxes and extreme coordinates', () => {
      const viewport = new CanvasViewport(container, store);

      // 1. Degenerate zero-width / zero-height rect should not throw or corrupt viewport
      const vpBefore = viewport.getViewport();
      viewport.fitToRect({ x: 100, y: 100, width: 0, height: 0 });
      expect(viewport.getViewport()).toEqual(vpBefore);

      viewport.fitToRect({ x: 100, y: 100, width: -50, height: 50 });
      expect(viewport.getViewport()).toEqual(vpBefore);

      // 2. Extreme massive rect (1,000,000 x 1,000,000)
      viewport.fitToRect({ x: -500_000, y: -500_000, width: 1_000_000, height: 1_000_000 });
      const vpMassive = viewport.getViewport();
      expect(vpMassive.zoom).toBe(0.1); // clamped to minZoom
      expect(Number.isFinite(vpMassive.x)).toBe(true);
      expect(Number.isFinite(vpMassive.y)).toBe(true);

      // 3. Tiny rect (0.01 x 0.01)
      viewport.fitToRect({ x: 50, y: 50, width: 0.01, height: 0.01 });
      const vpTiny = viewport.getViewport();
      expect(vpTiny.zoom).toBe(5.0); // clamped to maxZoom
      expect(Number.isFinite(vpTiny.x)).toBe(true);
      expect(Number.isFinite(vpTiny.y)).toBe(true);

      viewport.destroy();
    });
  });
});
