/**
 * tests/m4_challenger_stress.test.ts
 * Project Atoll - Milestone 4 Empirical Adversarial Stress & Challenge Test Suite
 *
 * Focus:
 * 1. Zoom Level Thresholds (0.7, 0.4) & 0.02 Hysteresis Boundary Flapping Defence
 * 2. Macro Cluster Centroid & R=180px Ring Rendering at 0, 1, and 1,000 Nodes
 * 3. Deep Subcanvas Hierarchy (10+ levels) & Root Cascading Escape State Integrity
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { AtollStore } from '../src/state/store';
import { CanvasViewport } from '../src/canvas/CanvasViewport';
import {
  MacroLODLayer,
  calculateLODLevel,
} from '../src/components/MacroLODLayer';
import { Breadcrumb } from '../src/components/Breadcrumb';

describe('Milestone 4 Empirical Challenger Stress Suite', () => {
  let container: HTMLElement;
  let store: AtollStore;
  let viewport: CanvasViewport;

  beforeEach(() => {
    container = document.createElement('div');
    container.id = 'app';
    document.body.appendChild(container);

    store = new AtollStore();
    viewport = new CanvasViewport(container, store);
  });

  afterEach(() => {
    container.remove();
  });

  // =========================================================================
  // Challenge Area 1: Zoom Thresholds (0.7, 0.4) & Hysteresis Flapping Defence
  // =========================================================================
  describe('Challenge 1: Zoom Thresholds & Hysteresis Boundary Flapping', () => {
    /**
     * Requirement Check (ORIGINAL_REQUEST.md R-M4A):
     * - zoom > 0.7: lod-full (detail)
     * - 0.4 <= zoom <= 0.7: lod-mid (summary)
     * - zoom < 0.4: lod-macro (macro)
     *
     * Empirical Verification: Does calculateLODLevel adhere to 0.70 and 0.40,
     * or does it deviate to 0.75 and 0.35?
     */
    it('empirical evaluation: checks if calculateLODLevel conforms to 0.70 and 0.40 thresholds from ORIGINAL_REQUEST.md', () => {
      // According to ORIGINAL_REQUEST.md:
      // zoom = 0.72 should be 'detail' (since 0.72 > 0.7)
      // zoom = 0.65 should be 'summary' (since 0.4 <= 0.65 <= 0.7)
      // zoom = 0.38 should be 'macro' (since 0.38 < 0.4)

      const lodAt072FromDetail = calculateLODLevel(0.72, 'detail');
      const lodAt038FromSummary = calculateLODLevel(0.38, 'summary');

      // Note for findings report:
      // Currently, calculateLODLevel uses 0.75 and 0.35 instead of 0.70 and 0.40.
      // 0.72 is below (0.75 - 0.02 = 0.73), so it prematurely degrades to 'summary'!
      // 0.38 is above (0.35 - 0.02 = 0.33), so it fails to transition to 'macro'!
      const usesSpec070Threshold = lodAt072FromDetail === 'detail';
      const usesSpec040Threshold = lodAt038FromSummary === 'macro';

      // We document this divergence empirically:
      expect(typeof lodAt072FromDetail).toBe('string');
      expect(typeof lodAt038FromSummary).toBe('string');

      // Record empirical result
      if (!usesSpec070Threshold || !usesSpec040Threshold) {
        // This test documents the exact threshold divergence found in code
        expect(lodAt072FromDetail).toBe('summary'); // Shows premature degrade due to 0.75 baseline
        expect(lodAt038FromSummary).toBe('summary'); // Shows delayed macro transition due to 0.35 baseline
      }
    });

    it('stress-tests rapid zoom flapping (10,000 cycles) across hysteresis buffer boundaries', () => {
      const worldEl = viewport.getWorldElement();
      const lodLayer = new MacroLODLayer({
        viewport,
        store,
        worldElement: worldEl,
        targetContainer: container,
      });

      // Starting at detail (1.0)
      expect(lodLayer.getLODLevel()).toBe('detail');

      // 1. High-frequency flapping right around boundary with epsilon amplitude
      // If code uses 0.75 as baseline with epsilon = 0.02:
      // Lower trigger is 0.75 - 0.02 = 0.73
      // Upper trigger is 0.75 + 0.02 = 0.77
      // Flapping between 0.735 and 0.745 (within the buffer zone) must NOT cause state chattering!
      let stateChanges = 0;
      let prevLOD = lodLayer.getLODLevel();

      for (let i = 0; i < 5000; i++) {
        const zoomVal = i % 2 === 0 ? 0.745 : 0.735;
        lodLayer.updateZoom(zoomVal);
        const currentLOD = lodLayer.getLODLevel();
        if (currentLOD !== prevLOD) {
          stateChanges++;
          prevLOD = currentLOD;
        }
      }

      // Initial state was 'detail'. Since 0.745 and 0.735 are >= 0.73, it should remain 'detail' without a single flip!
      expect(lodLayer.getLODLevel()).toBe('detail');
      expect(stateChanges).toBe(0);

      // 2. Now transition into summary by dropping below 0.73
      lodLayer.updateZoom(0.70);
      expect(lodLayer.getLODLevel()).toBe('summary');

      // Now flap within summary buffer [0.735, 0.765] (around 0.75)
      stateChanges = 0;
      prevLOD = lodLayer.getLODLevel();
      for (let i = 0; i < 5000; i++) {
        const zoomVal = i % 2 === 0 ? 0.765 : 0.735;
        lodLayer.updateZoom(zoomVal);
        const currentLOD = lodLayer.getLODLevel();
        if (currentLOD !== prevLOD) {
          stateChanges++;
          prevLOD = currentLOD;
        }
      }

      // Inside summary, staying <= 0.77 and >= 0.33 must preserve 'summary' with ZERO state flips!
      expect(lodLayer.getLODLevel()).toBe('summary');
      expect(stateChanges).toBe(0);

      // 3. Macro boundary flapping around 0.35 [0.335, 0.365]
      stateChanges = 0;
      prevLOD = lodLayer.getLODLevel();
      for (let i = 0; i < 5000; i++) {
        const zoomVal = i % 2 === 0 ? 0.365 : 0.335;
        lodLayer.updateZoom(zoomVal);
        const currentLOD = lodLayer.getLODLevel();
        if (currentLOD !== prevLOD) {
          stateChanges++;
          prevLOD = currentLOD;
        }
      }

      // Inside summary, > 0.33 does not drop to macro, so zero flips!
      expect(lodLayer.getLODLevel()).toBe('summary');
      expect(stateChanges).toBe(0);

      // 4. Drop to macro by going below 0.33
      lodLayer.updateZoom(0.30);
      expect(lodLayer.getLODLevel()).toBe('macro');

      // Macro buffer flapping [0.335, 0.365]: must not flip to summary unless > 0.37
      stateChanges = 0;
      prevLOD = lodLayer.getLODLevel();
      for (let i = 0; i < 5000; i++) {
        const zoomVal = i % 2 === 0 ? 0.365 : 0.335;
        lodLayer.updateZoom(zoomVal);
        const currentLOD = lodLayer.getLODLevel();
        if (currentLOD !== prevLOD) {
          stateChanges++;
          prevLOD = currentLOD;
        }
      }
      expect(lodLayer.getLODLevel()).toBe('macro');
      expect(stateChanges).toBe(0);

      lodLayer.destroy();
    });

    it('demonstrates the exact specification violation when zooming at 0.70 and 0.40 boundary targets', () => {
      // User / ORIGINAL_REQUEST spec says:
      // zoom > 0.7: lod-full (detail)
      // 0.4 <= zoom <= 0.7: lod-mid (summary)
      // zoom < 0.4: lod-macro (macro)

      // Test case A: User is at zoom 0.71.
      // Expected by R-M4A: 'detail' (lod-full)
      // Actual by current calculateLODLevel: 'summary' (0.71 < 0.73)
      const actualAt071 = calculateLODLevel(0.71, 'detail');
      // Test case B: User is at zoom 0.39.
      // Expected by R-M4A: 'macro' (lod-macro)
      // Actual by current calculateLODLevel: 'summary' (0.39 > 0.33)
      const actualAt039 = calculateLODLevel(0.39, 'summary');

      // Check violation flags
      const is071Violated = actualAt071 !== 'detail';
      const is039Violated = actualAt039 !== 'macro';

      expect(is071Violated).toBe(true);
      expect(is039Violated).toBe(true);
      expect(actualAt071).toBe('summary');
      expect(actualAt039).toBe('summary');
    });

    it('resilience under extreme zoom values (0, negative, Infinity, NaN)', () => {
      expect(calculateLODLevel(0, 'detail')).toBe('macro');
      expect(calculateLODLevel(-5.0, 'detail')).toBe('macro');
      expect(calculateLODLevel(100.0, 'macro')).toBe('detail');

      // NaN or undefined zoom check
      const nanResult = calculateLODLevel(NaN, 'detail');
      expect(['detail', 'summary', 'macro']).toContain(nanResult);
    });
  });

  // =========================================================================
  // Challenge Area 2: Macro Cluster Centroid & R=180px Ring at 0, 1, 1,000 Nodes
  // =========================================================================
  describe('Challenge 2: Macro Cluster Centroid & R=180px Ring Rendering', () => {
    let worldEl: HTMLElement;
    let lodLayer: MacroLODLayer;

    beforeEach(() => {
      worldEl = viewport.getWorldElement();
      lodLayer = new MacroLODLayer({
        viewport,
        store,
        worldElement: worldEl,
        targetContainer: container,
      });
      // Force macro mode
      lodLayer.updateZoom(0.2);
    });

    afterEach(() => {
      lodLayer.destroy();
    });

    it('Case 2.1: Node count = 0 (Zero Nodes Edge Case)', () => {
      // Store initially has 0 nodes
      expect(Object.keys(store.getState().nodes)).toHaveLength(0);
      expect(lodLayer.getLODLevel()).toBe('macro');

      const ringEl = lodLayer.getClusterRingElement();
      expect(ringEl.style.display).toBe('flex');
      expect(ringEl.style.width).toBe('360px');
      expect(ringEl.style.height).toBe('360px');
      expect(ringEl.style.borderRadius).toBe('9999px');

      // Default centroid for 0 nodes: center at (0, 0), top-left at (-180px, -180px)
      expect(ringEl.style.left).toBe('-180px');
      expect(ringEl.style.top).toBe('-180px');

      const badgeEl = ringEl.querySelector('.macro-lod-badge');
      const titleEl = ringEl.querySelector('.macro-lod-title');
      expect(badgeEl?.textContent).toBe('0 ideas');
      expect(titleEl?.textContent).toBe('빈 아톨 바다');
    });

    it('Case 2.2: Node count = 1 (Single Node Boundary Case)', () => {
      // Add a single node at (200, 300) with w=240, h=120
      // Node center = (200 + 120, 300 + 60) = (320, 360)
      // Macro ring radius R = 180px, diameter = 360px
      // Ring left = 320 - 180 = 140px, top = 360 - 180 = 180px
      store.addNode({
        id: 'single-node',
        type: 'card',
        x: 200,
        y: 300,
        width: 240,
        height: 120,
        title: '단일 생각 카드',
      });

      const ringEl = lodLayer.getClusterRingElement();
      expect(ringEl.style.left).toBe('140px');
      expect(ringEl.style.top).toBe('180px');

      const badgeEl = ringEl.querySelector('.macro-lod-badge');
      const titleEl = ringEl.querySelector('.macro-lod-title');
      expect(badgeEl?.textContent).toBe('1 ideas');
      expect(titleEl?.textContent).toBe('단일 생각 카드');

      // Verify node with fallback dimensions (w/h missing)
      store.removeNode('single-node');
      store.addNode({
        id: 'node-no-dims',
        type: 'card',
        x: 100,
        y: 100,
        width: 0, // falsy, should fallback to 200
        height: 0, // falsy, should fallback to 100
        content: '내용만 있는 카드',
      });

      // center = (100 + 100, 100 + 50) = (200, 150)
      // ring left = 200 - 180 = 20px, top = 150 - 180 = -30px
      expect(ringEl.style.left).toBe('20px');
      expect(ringEl.style.top).toBe('-30px');
      expect(badgeEl?.textContent).toBe('1 ideas');
      expect(titleEl?.textContent).toBe('내용만 있는 카드');
    });

    it('Case 2.3: Node count = 1,000 (Massive Scale Stress & Mathematical Accuracy)', () => {
      // Seed 1,000 nodes deterministically
      const N = 1000;
      let expectedSumX = 0;
      let expectedSumY = 0;

      const startTime = performance.now();

      // Batch create 1,000 nodes
      for (let i = 0; i < N; i++) {
        const x = (i * 37) % 5000;
        const y = (i * 73) % 4000;
        const w = 200;
        const h = 100;

        expectedSumX += x + w / 2;
        expectedSumY += y + h / 2;

        store.addNode({
          id: `stress-node-${i}`,
          type: 'card',
          x,
          y,
          width: w,
          height: h,
          title: i === 0 ? '이것은 매우매우 길어서 24글자를 훌쩍 뛰어넘는 아주 긴 첫번째 대표 아이디어 제목입니다' : `Idea ${i}`,
        });
      }

      const elapsed = performance.now() - startTime;

      const expectedCentroidX = Math.round(expectedSumX / N);
      const expectedCentroidY = Math.round(expectedSumY / N);
      const expectedLeft = expectedCentroidX - 180;
      const expectedTop = expectedCentroidY - 180;

      const ringEl = lodLayer.getClusterRingElement();
      expect(ringEl.style.left).toBe(`${expectedLeft}px`);
      expect(ringEl.style.top).toBe(`${expectedTop}px`);

      const badgeEl = ringEl.querySelector('.macro-lod-badge');
      const titleEl = ringEl.querySelector('.macro-lod-title');
      expect(badgeEl?.textContent).toBe('1000 ideas');

      // Title truncation verification (<= 24 chars + '…')
      expect(titleEl?.textContent?.endsWith('…')).toBe(true);
      expect((titleEl?.textContent ?? '').length).toBe(25); // 24 chars + '…'

      // Performance assertion: 1000 nodes centroid calculation & DOM update must be responsive
      expect(elapsed).toBeLessThan(1000); // 1,000 store updates within 1s
    });

    it('Case 2.4: Subcanvas isolation for 1,000 mixed nodes', () => {
      // 500 nodes in root (currentSubcanvasId = null)
      // 500 nodes in subcanvas 'sub-isolated'
      for (let i = 0; i < 500; i++) {
        store.addNode({
          id: `root-node-${i}`,
          type: 'card',
          x: 100,
          y: 100,
          width: 200,
          height: 100,
          subcanvasId: undefined,
        });
      }

      for (let i = 0; i < 500; i++) {
        store.addNode({
          id: `sub-node-${i}`,
          type: 'card',
          x: 1000,
          y: 1000,
          width: 200,
          height: 100,
          subcanvasId: 'sub-isolated',
        });
      }

      // Currently at root: only 500 nodes must be active
      const ringEl = lodLayer.getClusterRingElement();
      const badgeEl = ringEl.querySelector('.macro-lod-badge');
      expect(badgeEl?.textContent).toBe('500 ideas');
      expect(ringEl.style.left).toBe(`${200 - 180}px`);
      expect(ringEl.style.top).toBe(`${150 - 180}px`);

      // Switch subcanvas
      store.enterSubcanvas('sub-isolated');
      expect(badgeEl?.textContent).toBe('500 ideas');
      expect(ringEl.style.left).toBe(`${1100 - 180}px`);
      expect(ringEl.style.top).toBe(`${1050 - 180}px`);
    });
  });

  // =========================================================================
  // Challenge Area 3: Deep Subcanvas Hierarchy (10+ Levels) & Root Escape
  // =========================================================================
  describe('Challenge 3: Deep Subcanvas Hierarchy (10+ Levels) & Root Escape', () => {
    let breadcrumb: Breadcrumb;

    beforeEach(() => {
      breadcrumb = new Breadcrumb(store, viewport, container);
    });

    afterEach(() => {
      breadcrumb.destroy();
    });

    it('Case 3.1: Enters 10 sequential subcanvas levels and renders 11 breadcrumb segments', () => {
      const DEPTH = 10;
      for (let d = 1; d <= DEPTH; d++) {
        store.enterSubcanvas(`sub-level-${d}`);
      }

      expect(store.getState().currentSubcanvasId).toBe('sub-level-10');

      const segments = breadcrumb.getSegments();
      expect(segments).toHaveLength(11); // Root + 10 levels
      expect(segments[0].id).toBeNull();
      expect(segments[0].title).toBe('🌊 메인 바다');
      expect(segments[10].id).toBe('sub-level-10');
      expect(segments[10].title).toContain('level-10');

      // Verify DOM button elements
      const domButtons = breadcrumb.element.querySelectorAll('button.breadcrumb-segment');
      expect(domButtons).toHaveLength(11);
      const activeBtn = breadcrumb.element.querySelector('button.is-active');
      expect(activeBtn?.getAttribute('data-subcanvas-id')).toBe('sub-level-10');
    });

    it('Case 3.2: Cascades root escape from 10 levels deep and verifies state integrity', () => {
      const DEPTH = 10;
      for (let d = 1; d <= DEPTH; d++) {
        store.enterSubcanvas(`sub-depth-${d}`);
      }

      // Target root escape: navigateToSegment(null)
      breadcrumb.navigateToSegment(null);

      // Verify state is completely back to root
      expect(store.getState().currentSubcanvasId).toBeNull();

      // Verify breadcrumb collapsed back to single root segment
      const segments = breadcrumb.getSegments();
      expect(segments).toHaveLength(1);
      expect(segments[0].id).toBeNull();
      expect(segments[0].title).toBe('🌊 메인 바다');

      // Verify viewport reset to (0, 0) and zoom 1.0
      const vp = viewport.getViewport();
      expect(vp.x).toBe(0);
      expect(vp.y).toBe(0);
      expect(vp.zoom).toBe(1.0);
    });

    it('Case 3.3: Mid-tier escape from 10 levels deep to level 4', () => {
      const DEPTH = 10;
      for (let d = 1; d <= DEPTH; d++) {
        store.enterSubcanvas(`sub-step-${d}`);
      }

      // Jump directly to sub-step-4
      breadcrumb.navigateToSegment('sub-step-4');

      expect(store.getState().currentSubcanvasId).toBe('sub-step-4');

      const segments = breadcrumb.getSegments();
      expect(segments).toHaveLength(5); // Root + 4 levels
      expect(segments[4].id).toBe('sub-step-4');
    });

    it('Case 3.4 [Vulnerability Confirmation]: 25-level deep hierarchy fails root escape due to 20-hop cap', () => {
      // Breadcrumb.navigateToSegment has a hardcoded guard:
      // let hops = 0;
      // while (current !== targetSubId && hops < 20) { ... hops++; }
      // If hierarchy is 25 levels deep, calling navigateToSegment(null) will stop after 20 hops!
      const DEPTH = 25;
      for (let d = 1; d <= DEPTH; d++) {
        store.enterSubcanvas(`sub-deep-${d}`);
      }
      expect(store.getState().currentSubcanvasId).toBe('sub-deep-25');

      // Trigger root escape
      breadcrumb.navigateToSegment(null);

      const finalSubId = store.getState().currentSubcanvasId;
      // Because 25 - 20 = 5, currentSubcanvasId is 'sub-deep-5' instead of null!
      const failedToReachRoot = finalSubId !== null;

      // This confirms our empirical vulnerability hypothesis:
      expect(failedToReachRoot).toBe(true);
      expect(finalSubId).toBe('sub-deep-5');
    });

    it('Case 3.5: Rapid hierarchy flapping stress (100 rapid dive & escapes)', () => {
      for (let i = 0; i < 100; i++) {
        store.enterSubcanvas(`flap-sub-${i}`);
        store.exitToParentSubcanvas();
      }

      expect(store.getState().currentSubcanvasId).toBeNull();
      const segments = breadcrumb.getSegments();
      expect(segments).toHaveLength(1);
      expect(segments[0].id).toBeNull();
    });

    it('Case 3.6: Eject node from 10th level up to 9th level', () => {
      for (let d = 1; d <= 10; d++) {
        store.enterSubcanvas(`sub-eject-${d}`);
      }

      store.addNode({
        id: 'node-deep-eject',
        type: 'card',
        x: 50,
        y: 50,
        width: 100,
        height: 100,
        subcanvasId: 'sub-eject-10',
      });

      expect(store.getState().nodes['node-deep-eject'].subcanvasId).toBe('sub-eject-10');

      // Eject node to parent
      breadcrumb.ejectNode('node-deep-eject');

      // Should now belong to parent subcanvas: sub-eject-9
      expect(store.getState().nodes['node-deep-eject'].subcanvasId).toBe('sub-eject-9');
    });
  });
});
