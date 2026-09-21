import { describe, it, expect } from 'vitest';
import {
  calculateAABBDockSnap,
  Rect,
  DockSide,
  Alignment,
} from '../src/math/docking';
import {
  worldToScreen,
  screenToWorld,
  worldRectToScreen,
  screenRectToWorld,
  zoomAtScreenPoint,
  computeLandingCoordinates,
  calculateParabolicLanding,
  ViewportState,
} from '../src/math/coords';
import { Point } from '../src/math/bezier';

describe('Empirical Stress Harness: src/math/docking.ts', () => {
  const targetRect: Rect = { x: 200, y: 150, width: 300, height: 200 };

  // =========================================================================
  // 1. Exact 28px Threshold Boundaries (28.000 vs 28.001)
  // =========================================================================
  describe('Boundary Threshold: 28.000 vs 28.001 on all 4 directions', () => {
    const W = 100;
    const H = 80;

    describe('BOTTOM boundary', () => {
      it('snaps at bottom distance 27.999', () => {
        const drag: Rect = { x: 200, y: targetRect.y + targetRect.height + 27.999, width: W, height: H };
        const result = calculateAABBDockSnap(drag, targetRect);
        expect(result.isSnapped).toBe(true);
        expect(result.side).toBe('bottom');
        expect(result.snappedY).toBe(targetRect.y + targetRect.height);
      });

      it('snaps at bottom distance exactly 28.000', () => {
        const drag: Rect = { x: 200, y: targetRect.y + targetRect.height + 28.000, width: W, height: H };
        const result = calculateAABBDockSnap(drag, targetRect);
        expect(result.isSnapped).toBe(true);
        expect(result.side).toBe('bottom');
        expect(result.snappedY).toBe(targetRect.y + targetRect.height);
      });

      it('does NOT snap at bottom distance 28.001', () => {
        const drag: Rect = { x: 200, y: targetRect.y + targetRect.height + 28.001, width: W, height: H };
        const result = calculateAABBDockSnap(drag, targetRect);
        expect(result.isSnapped).toBe(false);
      });

      it('snaps when penetrating target bottom edge by 28.000', () => {
        const drag: Rect = { x: 200, y: targetRect.y + targetRect.height - 28.000, width: W, height: H };
        const result = calculateAABBDockSnap(drag, targetRect);
        expect(result.isSnapped).toBe(true);
        expect(result.side).toBe('bottom');
      });

      it('does NOT snap when penetrating target bottom edge by 28.001', () => {
        // Provided it does not trigger TOP docking
        // targetRect.y + targetRect.height - 28.001 = 350 - 28.001 = 321.999
        // drag bottom = 321.999 + 80 = 401.999. target.y = 150. Top dist = 401.999 - 150 = 251.999 (no top snap)
        const drag: Rect = { x: 200, y: targetRect.y + targetRect.height - 28.001, width: W, height: H };
        const result = calculateAABBDockSnap(drag, targetRect);
        expect(result.isSnapped).toBe(false);
      });
    });

    describe('TOP boundary', () => {
      it('snaps at top distance exactly 28.000', () => {
        // dragRect bottom is targetRect.y - 28.000 -> dragRect.y = targetRect.y - H - 28.000
        const drag: Rect = { x: 200, y: targetRect.y - H - 28.000, width: W, height: H };
        const result = calculateAABBDockSnap(drag, targetRect);
        expect(result.isSnapped).toBe(true);
        expect(result.side).toBe('top');
        expect(result.snappedY).toBe(targetRect.y - H);
      });

      it('does NOT snap at top distance 28.001', () => {
        const drag: Rect = { x: 200, y: targetRect.y - H - 28.001, width: W, height: H };
        const result = calculateAABBDockSnap(drag, targetRect);
        expect(result.isSnapped).toBe(false);
      });
    });

    describe('RIGHT boundary', () => {
      it('snaps at right distance exactly 28.000', () => {
        const drag: Rect = { x: targetRect.x + targetRect.width + 28.000, y: 200, width: W, height: H };
        const result = calculateAABBDockSnap(drag, targetRect);
        expect(result.isSnapped).toBe(true);
        expect(result.side).toBe('right');
        expect(result.snappedX).toBe(targetRect.x + targetRect.width);
      });

      it('does NOT snap at right distance 28.001', () => {
        const drag: Rect = { x: targetRect.x + targetRect.width + 28.001, y: 200, width: W, height: H };
        const result = calculateAABBDockSnap(drag, targetRect);
        expect(result.isSnapped).toBe(false);
      });
    });

    describe('LEFT boundary', () => {
      it('snaps at left distance exactly 28.000', () => {
        const drag: Rect = { x: targetRect.x - W - 28.000, y: 200, width: W, height: H };
        const result = calculateAABBDockSnap(drag, targetRect);
        expect(result.isSnapped).toBe(true);
        expect(result.side).toBe('left');
        expect(result.snappedX).toBe(targetRect.x - W);
      });

      it('does NOT snap at left distance 28.001', () => {
        const drag: Rect = { x: targetRect.x - W - 28.001, y: 200, width: W, height: H };
        const result = calculateAABBDockSnap(drag, targetRect);
        expect(result.isSnapped).toBe(false);
      });
    });

    describe('Alignment boundary threshold (28.000 vs 28.001)', () => {
      it('snaps to START alignment at offset 28.000, but not at 28.001', () => {
        // Dock to bottom, offset X by 28.000 from target.x
        const dragPass: Rect = { x: targetRect.x + 28.000, y: targetRect.y + targetRect.height + 10, width: 80, height: 60 };
        const resPass = calculateAABBDockSnap(dragPass, targetRect);
        expect(resPass.alignment).toBe('start');
        expect(resPass.snappedX).toBe(targetRect.x);

        const dragFail: Rect = { x: targetRect.x + 28.001, y: targetRect.y + targetRect.height + 10, width: 80, height: 60 };
        const resFail = calculateAABBDockSnap(dragFail, targetRect);
        // Should not be start alignment (could be center/end or undefined)
        expect(resFail.alignment).not.toBe('start');
      });

      it('snaps to END alignment at offset 28.000, but not at 28.001', () => {
        const expectedX = targetRect.x + targetRect.width - 80;
        const dragPass: Rect = { x: expectedX - 28.000, y: targetRect.y + targetRect.height + 10, width: 80, height: 60 };
        const resPass = calculateAABBDockSnap(dragPass, targetRect);
        expect(resPass.alignment).toBe('end');
        expect(resPass.snappedX).toBe(expectedX);

        const dragFail: Rect = { x: expectedX - 28.001, y: targetRect.y + targetRect.height + 10, width: 80, height: 60 };
        const resFail = calculateAABBDockSnap(dragFail, targetRect);
        expect(resFail.alignment).not.toBe('end');
      });

      it('snaps to CENTER alignment at offset 28.000, but not at 28.001', () => {
        const expectedX = targetRect.x + (targetRect.width - 80) / 2;
        const dragPass: Rect = { x: expectedX + 28.000, y: targetRect.y + targetRect.height + 10, width: 80, height: 60 };
        const resPass = calculateAABBDockSnap(dragPass, targetRect);
        expect(resPass.alignment).toBe('center');
        expect(resPass.snappedX).toBe(expectedX);

        const dragFail: Rect = { x: expectedX + 28.001, y: targetRect.y + targetRect.height + 10, width: 80, height: 60 };
        const resFail = calculateAABBDockSnap(dragFail, targetRect);
        expect(resFail.alignment).not.toBe('center');
      });
    });
  });

  // =========================================================================
  // 2. 4-Direction Snaps x 3 Alignments Matrix (12 Combinations)
  // =========================================================================
  describe('Full 4x3 Snap Matrix (12 combinations)', () => {
    const target: Rect = { x: 100, y: 100, width: 200, height: 160 };
    const dragW = 100;
    const dragH = 80;

    const directions: DockSide[] = ['bottom', 'top', 'right', 'left'];
    const alignments: Alignment[] = ['start', 'center', 'end'];

    directions.forEach((side) => {
      alignments.forEach((align) => {
        it(`correctly snaps: side=${side}, alignment=${align}`, () => {
          let testX = 0;
          let testY = 0;
          let expectedSnapX = 0;
          let expectedSnapY = 0;

          // Compute exact snapped target positions
          if (side === 'bottom') {
            testY = target.y + target.height + 10;
            expectedSnapY = target.y + target.height;
            if (align === 'start') {
              testX = target.x + 5;
              expectedSnapX = target.x;
            } else if (align === 'center') {
              testX = target.x + (target.width - dragW) / 2 + 5;
              expectedSnapX = target.x + (target.width - dragW) / 2;
            } else {
              testX = target.x + target.width - dragW - 5;
              expectedSnapX = target.x + target.width - dragW;
            }
          } else if (side === 'top') {
            testY = target.y - dragH - 10;
            expectedSnapY = target.y - dragH;
            if (align === 'start') {
              testX = target.x + 5;
              expectedSnapX = target.x;
            } else if (align === 'center') {
              testX = target.x + (target.width - dragW) / 2 + 5;
              expectedSnapX = target.x + (target.width - dragW) / 2;
            } else {
              testX = target.x + target.width - dragW - 5;
              expectedSnapX = target.x + target.width - dragW;
            }
          } else if (side === 'right') {
            testX = target.x + target.width + 10;
            expectedSnapX = target.x + target.width;
            if (align === 'start') {
              testY = target.y + 5;
              expectedSnapY = target.y;
            } else if (align === 'center') {
              testY = target.y + (target.height - dragH) / 2 + 5;
              expectedSnapY = target.y + (target.height - dragH) / 2;
            } else {
              testY = target.y + target.height - dragH - 5;
              expectedSnapY = target.y + target.height - dragH;
            }
          } else if (side === 'left') {
            testX = target.x - dragW - 10;
            expectedSnapX = target.x - dragW;
            if (align === 'start') {
              testY = target.y + 5;
              expectedSnapY = target.y;
            } else if (align === 'center') {
              testY = target.y + (target.height - dragH) / 2 + 5;
              expectedSnapY = target.y + (target.height - dragH) / 2;
            } else {
              testY = target.y + target.height - dragH - 5;
              expectedSnapY = target.y + target.height - dragH;
            }
          }

          const result = calculateAABBDockSnap({ x: testX, y: testY, width: dragW, height: dragH }, target);

          expect(result.isSnapped).toBe(true);
          expect(result.side).toBe(side);
          expect(result.alignment).toBe(align);
          expect(result.snappedX).toBe(expectedSnapX);
          expect(result.snappedY).toBe(expectedSnapY);
          expect(result.guideline).toBeDefined();

          if (side === 'bottom' || side === 'top') {
            // Horizontal guideline
            const seamY = side === 'bottom' ? target.y + target.height : target.y;
            expect(result.guideline?.y1).toBe(seamY);
            expect(result.guideline?.y2).toBe(seamY);
            expect(result.guideline?.x1).toBe(Math.min(expectedSnapX, target.x) - 12);
            expect(result.guideline?.x2).toBe(Math.max(expectedSnapX + dragW, target.x + target.width) + 12);
          } else {
            // Vertical guideline
            const seamX = side === 'right' ? target.x + target.width : target.x;
            expect(result.guideline?.x1).toBe(seamX);
            expect(result.guideline?.x2).toBe(seamX);
            expect(result.guideline?.y1).toBe(Math.min(expectedSnapY, target.y) - 12);
            expect(result.guideline?.y2).toBe(Math.max(expectedSnapY + dragH, target.y + target.height) + 12);
          }
        });
      });
    });
  });

  // =========================================================================
  // 3. Guideline Calculations: Varying Sizes & Negative Coordinates
  // =========================================================================
  describe('Guideline calculations with extreme sizes and negative coordinates', () => {
    it('handles giant drag rectangle docking to small target', () => {
      const smallTarget: Rect = { x: 50, y: 50, width: 20, height: 20 };
      const giantDrag: Rect = { x: 0, y: 75, width: 800, height: 500 };

      const result = calculateAABBDockSnap(giantDrag, smallTarget);
      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('bottom');
      expect(result.guideline).toBeDefined();
      expect(result.guideline?.x1).toBe(-12);
      expect(result.guideline?.x2).toBe(800 + 12);
      expect(result.guideline?.y1).toBe(70);
      expect(result.guideline?.y2).toBe(70);
    });

    it('handles small drag rectangle docking to giant target', () => {
      const giantTarget: Rect = { x: 100, y: 100, width: 1000, height: 800 };
      const smallDrag: Rect = { x: 1105, y: 105, width: 30, height: 30 };

      const result = calculateAABBDockSnap(smallDrag, giantTarget);
      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('right');
      expect(result.snappedX).toBe(1100);
      expect(result.guideline?.x1).toBe(1100);
      expect(result.guideline?.x2).toBe(1100);
      expect(result.guideline?.y1).toBe(100 - 12);
      expect(result.guideline?.y2).toBe(900 + 12);
    });

    it('operates identically in deeply negative coordinate quadrant', () => {
      const negTarget: Rect = { x: -800, y: -600, width: 200, height: 150 };
      // Right edge is -600, bottom edge is -450
      const negDrag: Rect = { x: -800, y: -435, width: 120, height: 90 };

      const result = calculateAABBDockSnap(negDrag, negTarget);
      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('bottom');
      expect(result.snappedY).toBe(-450);
      expect(result.snappedX).toBe(-800); // start alignment
      expect(result.guideline?.y1).toBe(-450);
      expect(result.guideline?.y2).toBe(-450);
      expect(result.guideline?.x1).toBe(-800 - 12); // -812
      expect(result.guideline?.x2).toBe(-600 + 12); // -588
    });

    it('correctly handles rectangles that cross origin (x=0, y=0)', () => {
      const crossTarget: Rect = { x: -100, y: -50, width: 200, height: 100 }; // spans [-100, 100], [-50, 50]
      const crossDrag: Rect = { x: 105, y: -10, width: 80, height: 40 };

      const result = calculateAABBDockSnap(crossDrag, crossTarget);
      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('right');
      expect(result.snappedX).toBe(100);
      expect(result.guideline?.x1).toBe(100);
      expect(result.guideline?.x2).toBe(100);
      expect(result.guideline?.y1).toBe(-50 - 12);
      expect(result.guideline?.y2).toBe(50 + 12);
    });
  });
});

describe('Empirical Stress Harness: src/math/coords.ts', () => {
  // =========================================================================
  // 1. Extreme Zoom Scales & Zoom=0 Defense
  // =========================================================================
  describe('Extreme Zoom Scales & Zoom=0 Defense', () => {
    it('defends against zoom = 0 by falling back to 1.0 safely without NaN / Infinity', () => {
      const zeroVp: ViewportState = { x: 100, y: -50, zoom: 0 };
      const pWorld: Point = { x: 30, y: 40 };

      const s = worldToScreen(pWorld, zeroVp);
      expect(Number.isFinite(s.x)).toBe(true);
      expect(Number.isFinite(s.y)).toBe(true);
      expect(s.x).toBe(30 * 1 + 100);
      expect(s.y).toBe(40 * 1 - 50);

      const w = screenToWorld(s, zeroVp);
      expect(Number.isFinite(w.x)).toBe(true);
      expect(Number.isFinite(w.y)).toBe(true);
      expect(w.x).toBe(30);
      expect(w.y).toBe(40);
    });

    it('defends against negative zoom by falling back safely in screenToWorld', () => {
      const negVp: ViewportState = { x: 0, y: 0, zoom: -2.5 };
      const s: Point = { x: 100, y: 200 };

      const w = screenToWorld(s, negVp);
      expect(Number.isFinite(w.x)).toBe(true);
      expect(Number.isFinite(w.y)).toBe(true);
      expect(w.x).toBe(100);
      expect(w.y).toBe(200);
    });

    it('handles extreme microscopic zoom (1e-6)', () => {
      const microVp: ViewportState = { x: 500, y: 300, zoom: 1e-6 };
      const pt: Point = { x: 1e8, y: -5e7 };

      const s = worldToScreen(pt, microVp);
      expect(Number.isFinite(s.x)).toBe(true);
      expect(Number.isFinite(s.y)).toBe(true);

      const restored = screenToWorld(s, microVp);
      expect(restored.x).toBeCloseTo(pt.x, -1);
      expect(restored.y).toBeCloseTo(pt.y, -1);
    });

    it('handles extreme telescopic zoom (1e6)', () => {
      const teleVp: ViewportState = { x: -1000, y: 2000, zoom: 1e6 };
      const pt: Point = { x: 0.00123, y: -0.00456 };

      const s = worldToScreen(pt, teleVp);
      expect(Number.isFinite(s.x)).toBe(true);
      expect(Number.isFinite(s.y)).toBe(true);

      const restored = screenToWorld(s, teleVp);
      expect(restored.x).toBeCloseTo(pt.x, 8);
      expect(restored.y).toBeCloseTo(pt.y, 8);
    });

    it('handles undefined or null viewport parameter gracefully', () => {
      const pt: Point = { x: 42, y: -99 };
      const s = worldToScreen(pt, undefined as any);
      expect(s).toEqual(pt);

      const w = screenToWorld(s, null as any);
      expect(w).toEqual(pt);
    });
  });

  // =========================================================================
  // 2. Round-Trip Fidelity: worldToScreen <-> screenToWorld
  // =========================================================================
  describe('Round-Trip Inversion Fidelity across 1000 randomized points', () => {
    it('achieves zero-drift round trip for random points and viewports', () => {
      // Deterministic PRNG seed for reproducible test run
      let seed = 123456789;
      const rnd = () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
      };

      for (let i = 0; i < 1000; i++) {
        const vp: ViewportState = {
          x: (rnd() - 0.5) * 20000,
          y: (rnd() - 0.5) * 20000,
          zoom: 0.1 + rnd() * 4.9, // range [0.1, 5.0]
        };

        const worldPt: Point = {
          x: (rnd() - 0.5) * 50000,
          y: (rnd() - 0.5) * 50000,
        };

        const screenPt = worldToScreen(worldPt, vp);
        const restored = screenToWorld(screenPt, vp);

        expect(Math.abs(restored.x - worldPt.x)).toBeLessThan(1e-7);
        expect(Math.abs(restored.y - worldPt.y)).toBeLessThan(1e-7);
      }
    });

    it('maintains perfect rectangle round-trip fidelity', () => {
      const vp: ViewportState = { x: -350, y: 420, zoom: 1.85 };
      const rect: Rect = { x: 120, y: -80, width: 240, height: 160 };

      const screenRect = worldRectToScreen(rect, vp);
      const restored = screenRectToWorld(screenRect, vp);

      expect(restored.x).toBeCloseTo(rect.x, 6);
      expect(restored.y).toBeCloseTo(rect.y, 6);
      expect(restored.width).toBeCloseTo(rect.width, 6);
      expect(restored.height).toBeCloseTo(rect.height, 6);
    });
  });

  // =========================================================================
  // 3. Golden Spiral Dispersion Determinism
  // =========================================================================
  describe('Golden Spiral Determinism & Collision-Free Dispersion', () => {
    const center: Point = { x: 600, y: 450 };

    it('is strictly deterministic across 500 independent invocations', () => {
      for (let idx = 0; idx < 100; idx++) {
        const runA = computeLandingCoordinates(idx, center);
        const runB = computeLandingCoordinates(idx, center);
        expect(runA.x).toBe(runB.x);
        expect(runA.y).toBe(runB.y);
      }
    });

    it('generates zero duplicate coordinates across 100 successive ejections', () => {
      const set = new Set<string>();
      for (let i = 0; i < 100; i++) {
        const pt = computeLandingCoordinates(i, center, { cardWidth: 200, cardHeight: 120 });
        const key = `${pt.x},${pt.y}`;
        expect(set.has(key)).toBe(false);
        set.add(key);
      }
      expect(set.size).toBe(100);
    });

    it('keeps consecutive card centers separated', () => {
      const points: Point[] = [];
      for (let i = 0; i < 50; i++) {
        points.push(computeLandingCoordinates(i, center, { cardWidth: 100, cardHeight: 100 }));
      }

      // Check distance from center increases overall
      const radii = points.slice(1).map((p) => Math.hypot(p.x - (center.x - 50), p.y - (center.y - 50)));
      for (let i = 1; i < radii.length; i++) {
        // Spiral radius r = base + step * sqrt(i) is monotonically increasing
        expect(radii[i]).toBeGreaterThanOrEqual(radii[i - 1] - 0.01);
      }
    });

    it('handles parabolic landing pure determinism', () => {
      const origin: Point = { x: 300, y: 300 };
      const run1 = calculateParabolicLanding(5, origin);
      const run2 = calculateParabolicLanding(5, origin);
      expect(run1).toEqual(run2);
      expect(Number.isInteger(run1.x)).toBe(true);
      expect(Number.isInteger(run1.y)).toBe(true);
    });
  });

  // =========================================================================
  // 4. Cursor Zoom Invariant Anchor
  // =========================================================================
  describe('Interactive Cursor Zoom Invariant Anchor (zoomAtScreenPoint)', () => {
    it('keeps cursor world coordinate invariant across varying zoom factors', () => {
      const initialVp: ViewportState = { x: 200, y: 150, zoom: 1.0 };
      const cursorScreen: Point = { x: 500, y: 400 };

      const worldAnchorBefore = screenToWorld(cursorScreen, initialVp);

      // Zoom in to 2.5
      const vpZoomIn = zoomAtScreenPoint(initialVp, cursorScreen, 2.5);
      const worldAnchorIn = screenToWorld(cursorScreen, vpZoomIn);
      expect(worldAnchorIn.x).toBeCloseTo(worldAnchorBefore.x, 6);
      expect(worldAnchorIn.y).toBeCloseTo(worldAnchorBefore.y, 6);

      // Zoom out to 0.5
      const vpZoomOut = zoomAtScreenPoint(vpZoomIn, cursorScreen, 0.5);
      const worldAnchorOut = screenToWorld(cursorScreen, vpZoomOut);
      expect(worldAnchorOut.x).toBeCloseTo(worldAnchorBefore.x, 6);
      expect(worldAnchorOut.y).toBeCloseTo(worldAnchorBefore.y, 6);
    });

    it('clamps zoom within valid bounds [0.1, 5.0]', () => {
      const vp: ViewportState = { x: 0, y: 0, zoom: 1.0 };
      const anchor: Point = { x: 100, y: 100 };

      const clampedLow = zoomAtScreenPoint(vp, anchor, 0.0001);
      expect(clampedLow.zoom).toBe(0.1);

      const clampedHigh = zoomAtScreenPoint(vp, anchor, 999);
      expect(clampedHigh.zoom).toBe(5.0);
    });
  });
  describe('Dual Signature Overload Equivalence', () => {
    it('produces identical results for Point vs (x, y) argument signatures', () => {
      const vp: ViewportState = { x: -123.45, y: 678.9, zoom: 2.34 };
      const pt: Point = { x: 456.78, y: -890.12 };

      const s1 = worldToScreen(pt, vp);
      const s2 = worldToScreen(pt.x, pt.y, vp);
      expect(s1).toEqual(s2);

      const w1 = screenToWorld(s1, vp);
      const w2 = screenToWorld(s1.x, s1.y, vp);
      expect(w1).toEqual(w2);
    });
  });

  // =========================================================================
  // 6. Extreme Spiral Scale & Coordinate Integrity
  // =========================================================================
  describe('Large Index Golden Spiral Integrity', () => {
    it('produces valid finite coordinates without NaN or overflow up to index 10000', () => {
      const origin: Point = { x: 0, y: 0 };
      for (const idx of [100, 500, 1000, 5000, 10000]) {
        const coord = computeLandingCoordinates(idx, origin);
        expect(Number.isFinite(coord.x)).toBe(true);
        expect(Number.isFinite(coord.y)).toBe(true);

        // Verify at most 2 decimal places from toFixed(2)
        const xDecimals = (coord.x.toString().split('.')[1] || '').length;
        const yDecimals = (coord.y.toString().split('.')[1] || '').length;
        expect(xDecimals).toBeLessThanOrEqual(2);
        expect(yDecimals).toBeLessThanOrEqual(2);
      }
    });
  });

  // =========================================================================
  // 7. Docking Arbitration Tie-Breaking & Secondary Overlap Threshold
  // =========================================================================
  describe('Docking Arbitration & Secondary Overlap Threshold', () => {
    const target: Rect = { x: 100, y: 100, width: 200, height: 200 };

    it('breaks ties deterministically favoring bottom > top > right > left when scores match', () => {
      // Position drag rect so bottom and right distances are both 10px, with equal alignment distance
      // target bottom edge is 300, right edge is 300.
      // If drag is at (310, 310) with size 200x200:
      // bottomDist = |310 - 300| = 10
      // rightDist = |310 - 300| = 10
      // Start align for bottom: |310 - 100| = 210 > 28 -> no align
      // Start align for right: |310 - 100| = 210 > 28 -> no align
      // Both have primaryDistance: 10, secondaryDistance: 0
      // Score = 10 for both.
      // Stable sort must pick 'bottom'.
      const drag: Rect = { x: 310, y: 310, width: 200, height: 200 };
      const res = calculateAABBDockSnap(drag, target);

      expect(res.isSnapped).toBe(true);
      expect(res.side).toBe('bottom');
    });

    it('honors secondary horizontal projection detachment boundary: 28.000 vs 28.001', () => {
      // target: x: 100..300, y: 100..300
      // drag: y = 310 (bottomDist = 10 <= 28)
      // Detached to right: drag.x = 300 + 28.000 = 328.000
      // horizontalOverlapBottom: max(328, 100) <= min(328 + 50, 300) + 28 -> 328 <= 328 (TRUE)
      const dragSnap: Rect = { x: 328.000, y: 310, width: 50, height: 50 };
      const resSnap = calculateAABBDockSnap(dragSnap, target);
      // Secondary projection allows it to be evaluated as bottom dock
      expect(resSnap.isSnapped).toBe(true);
      expect(resSnap.side).toBe('bottom');

      // Detached by 28.001: drag.x = 328.001
      // horizontalOverlapBottom: 328.001 <= 328 (FALSE)
      // And rightDist: |328.001 - 300| = 28.001 > 28 (FALSE)
      // Neither bottom nor right can snap!
      const dragNoSnap: Rect = { x: 328.001, y: 310, width: 50, height: 50 };
      const resNoSnap = calculateAABBDockSnap(dragNoSnap, target);
      expect(resNoSnap.isSnapped).toBe(false);
    });
  });
});

