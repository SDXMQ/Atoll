import { describe, it, expect } from 'vitest';
import {
  worldToScreen,
  screenToWorld,
  worldRectToScreen,
  screenRectToWorld,
  zoomAtScreenPoint,
  computeLandingCoordinates,
  ViewportState,
} from '../src/math/coords';
import { Point } from '../src/math/bezier';
import { Rect } from '../src/math/docking';

describe('Coordinate Transforms & Golden Spiral Math', () => {
  describe('World <-> Screen Transforms', () => {
    it('leaves points unchanged under identity viewport (pan 0, zoom 1)', () => {
      const vp: ViewportState = { x: 0, y: 0, zoom: 1 };
      const pt: Point = { x: 150, y: -200 };

      expect(worldToScreen(pt, vp)).toEqual(pt);
      expect(screenToWorld(pt, vp)).toEqual(pt);
    });

    it('offsets points with pan displacement', () => {
      const vp: ViewportState = { x: 100, y: 50, zoom: 1 };
      const pt: Point = { x: 20, y: 30 };

      expect(worldToScreen(pt, vp)).toEqual({ x: 120, y: 80 });
      expect(screenToWorld({ x: 120, y: 80 }, vp)).toEqual({ x: 20, y: 30 });
    });

    it('scales points with zoom factor', () => {
      const vp: ViewportState = { x: 0, y: 0, zoom: 2.5 };
      const pt: Point = { x: 40, y: -20 };

      expect(worldToScreen(pt, vp)).toEqual({ x: 100, y: -50 });
      expect(screenToWorld({ x: 100, y: -50 }, vp)).toEqual({ x: 40, y: -20 });
    });

    it('reversibly transforms points with combined pan and zoom', () => {
      const vp: ViewportState = { x: 250, y: -120, zoom: 1.75 };
      const pt: Point = { x: 80, y: 64 };

      const screenPt = worldToScreen(pt, vp);
      const restoredWorld = screenToWorld(screenPt, vp);

      expect(restoredWorld.x).toBeCloseTo(pt.x, 5);
      expect(restoredWorld.y).toBeCloseTo(pt.y, 5);
    });

    it('safeguards against zoom=0 division by zero', () => {
      const vp: ViewportState = { x: 50, y: 50, zoom: 0 };
      const screenPt: Point = { x: 150, y: 150 };

      const world = screenToWorld(screenPt, vp);
      expect(Number.isFinite(world.x)).toBe(true);
      expect(Number.isFinite(world.y)).toBe(true);
    });
  });

  describe('Rectangle World <-> Screen Transforms', () => {
    it('scales dimensions and transforms origin for rectangles', () => {
      const vp: ViewportState = { x: 50, y: 100, zoom: 2 };
      const worldRect: Rect = { x: 10, y: 20, width: 100, height: 60 };

      const screenRect = worldRectToScreen(worldRect, vp);
      expect(screenRect).toEqual({
        x: 70, // 10 * 2 + 50
        y: 140, // 20 * 2 + 100
        width: 200,
        height: 120,
      });

      const restored = screenRectToWorld(screenRect, vp);
      expect(restored).toEqual(worldRect);
    });
  });

  describe('Zoom At Screen Anchor (Figma/Miro style cursor zoom)', () => {
    it('keeps the world point under the mouse cursor stationary when zooming', () => {
      const oldVp: ViewportState = { x: 100, y: 100, zoom: 1.0 };
      const mouseScreen: Point = { x: 400, y: 300 };

      const worldBefore = screenToWorld(mouseScreen, oldVp);

      const newVp = zoomAtScreenPoint(oldVp, mouseScreen, 2.0);
      expect(newVp.zoom).toBe(2.0);

      const worldAfter = screenToWorld(mouseScreen, newVp);
      expect(worldAfter.x).toBeCloseTo(worldBefore.x, 5);
      expect(worldAfter.y).toBeCloseTo(worldBefore.y, 5);
    });
  });

  describe('Deterministic Golden Spiral Landing (computeLandingCoordinates)', () => {
    const center: Point = { x: 500, y: 400 };

    it('places the first card (index 0) exactly centered at the viewport center', () => {
      const cardSize = { cardWidth: 280, cardHeight: 160 };
      const pos0 = computeLandingCoordinates(0, center, cardSize);

      expect(pos0.x).toBe(500 - 140); // 360
      expect(pos0.y).toBe(400 - 80);  // 320
    });

    it('returns identical coordinates for the same index (pure & deterministic)', () => {
      const run1 = computeLandingCoordinates(3, center);
      const run2 = computeLandingCoordinates(3, center);

      expect(run1).toEqual(run2);
    });

    it('disperses consecutive cards (indices 0..5) without identical collisions', () => {
      const points = [0, 1, 2, 3, 4, 5].map((i) => computeLandingCoordinates(i, center));
      const posStrings = points.map((p) => `${p.x},${p.y}`);

      const uniqueStrings = new Set(posStrings);
      expect(uniqueStrings.size).toBe(6);
    });

    it('increases radial distance monotonically as index increases', () => {
      const distFromCenter = (idx: number) => {
        const p = computeLandingCoordinates(idx, center, { cardWidth: 0, cardHeight: 0 });
        return Math.hypot(p.x - center.x, p.y - center.y);
      };

      const d1 = distFromCenter(1);
      const d4 = distFromCenter(4);
      const d9 = distFromCenter(9);

      expect(d4).toBeGreaterThan(d1);
      expect(d9).toBeGreaterThan(d4);
    });

    it('handles negative center coordinates smoothly', () => {
      const negCenter: Point = { x: -800, y: -600 };
      const pos = computeLandingCoordinates(2, negCenter);

      expect(Number.isFinite(pos.x)).toBe(true);
      expect(Number.isFinite(pos.y)).toBe(true);
      expect(pos.x).toBeLessThan(0);
      expect(pos.y).toBeLessThan(0);
    });
  });
});
