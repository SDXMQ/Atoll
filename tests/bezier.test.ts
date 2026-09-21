import { describe, it, expect } from 'vitest';
import {
  calculateCubicBezierRoute,
  getPortNormal,
  evaluateCubicBezier,
  approximateCubicBezierLength,
  Point,
} from '../src/math/bezier';

describe('Cubic Bezier Route & Port Math (calculateCubicBezierRoute)', () => {
  describe('Port Normal Vectors', () => {
    it('returns correct outward unit normals for all 4 ports', () => {
      expect(getPortNormal('top')).toEqual({ x: 0, y: -1 });
      expect(getPortNormal('right')).toEqual({ x: 1, y: 0 });
      expect(getPortNormal('bottom')).toEqual({ x: 0, y: 1 });
      expect(getPortNormal('left')).toEqual({ x: -1, y: 0 });
    });
  });

  describe('Direct Standard Horizontal Route (Right -> Left)', () => {
    it('calculates symmetrical control points and correct SVG path string', () => {
      const start: Point = { x: 100, y: 100 };
      const end: Point = { x: 300, y: 100 };

      const result = calculateCubicBezierRoute(start, 'right', end, 'left');

      expect(result.p0).toEqual({ x: 100, y: 100 });
      expect(result.p3).toEqual({ x: 300, y: 100 });
      expect(result.p1).toEqual({ x: 200, y: 100 });
      expect(result.p2).toEqual({ x: 200, y: 100 });
      expect(result.pathString).toBe('M 100,100 C 200,100 200,100 300,100');
    });

    it('preserves minimum handle length (40px) on short distances', () => {
      const start: Point = { x: 100, y: 100 };
      const end: Point = { x: 140, y: 100 };

      const result = calculateCubicBezierRoute(start, 'right', end, 'left');

      expect(result.p1.x).toBe(140);
      expect(result.p2.x).toBe(100);
    });
  });

  describe('Direct Standard Vertical Route (Bottom -> Top)', () => {
    it('calculates vertical control points and correct SVG path string', () => {
      const start: Point = { x: 200, y: 100 };
      const end: Point = { x: 200, y: 300 };

      const result = calculateCubicBezierRoute(start, 'bottom', end, 'top');

      expect(result.p0).toEqual({ x: 200, y: 100 });
      expect(result.p3).toEqual({ x: 200, y: 300 });
      expect(result.p1).toEqual({ x: 200, y: 200 });
      expect(result.p2).toEqual({ x: 200, y: 200 });
      expect(result.pathString).toBe('M 200,100 C 200,200 200,200 200,300');
    });
  });

  describe('Reverse Loop Route (Target Behind Source)', () => {
    it('curves outward to form a loop when target is placed to the left of right port', () => {
      const start: Point = { x: 300, y: 100 };
      const end: Point = { x: 100, y: 100 };

      const result = calculateCubicBezierRoute(start, 'right', end, 'left');

      expect(result.p1.x).toBeGreaterThan(300);
      expect(result.p2.x).toBeLessThan(100);
      expect(result.pathString).toMatch(/^M \d+,\d+ C -?\d+,-?\d+ -?\d+,-?\d+ \d+,\d+$/);
    });
  });

  describe('Mixed & Perpendicular Ports', () => {
    it('routes smoothly between perpendicular ports (Right -> Top)', () => {
      const start: Point = { x: 100, y: 100 };
      const end: Point = { x: 300, y: 300 };

      const result = calculateCubicBezierRoute(start, 'right', end, 'top');

      expect(result.p1.x).toBeGreaterThan(100);
      expect(result.p1.y).toBe(100);
      expect(result.p2.y).toBeLessThan(300);
    });

    it('routes smoothly between same-side ports (Top -> Top)', () => {
      const start: Point = { x: 100, y: 150 };
      const end: Point = { x: 300, y: 150 };

      const result = calculateCubicBezierRoute(start, 'top', end, 'top');

      expect(result.p1.y).toBeLessThan(150);
      expect(result.p2.y).toBeLessThan(150);
    });
  });

  describe('Mathematical Curve Evaluation & Arc Length', () => {
    it('evaluates endpoints exactly at t=0 and t=1', () => {
      const p0 = { x: 50, y: 50 };
      const p1 = { x: 100, y: 50 };
      const p2 = { x: 150, y: 200 };
      const p3 = { x: 200, y: 200 };

      expect(evaluateCubicBezier(p0, p1, p2, p3, 0)).toEqual(p0);
      expect(evaluateCubicBezier(p0, p1, p2, p3, 1)).toEqual(p3);
    });

    it('evaluates midpoint (t=0.5) accurately', () => {
      const p0 = { x: 0, y: 0 };
      const p1 = { x: 0, y: 100 };
      const p2 = { x: 100, y: 100 };
      const p3 = { x: 100, y: 0 };

      const mid = evaluateCubicBezier(p0, p1, p2, p3, 0.5);
      expect(mid.x).toBe(50);
      expect(mid.y).toBe(75);
    });

    it('approximates arc length greater than Euclidean distance', () => {
      const start = { x: 100, y: 100 };
      const end = { x: 300, y: 300 };
      const route = calculateCubicBezierRoute(start, 'right', end, 'left');

      const directDistance = Math.hypot(end.x - start.x, end.y - start.y);
      const arcLength = approximateCubicBezierLength(route.p0, route.p1, route.p2, route.p3);

      expect(arcLength).toBeGreaterThan(directDistance);
    });

    it('handles coincident points without throwing or NaN', () => {
      const pt = { x: 100, y: 100 };
      const result = calculateCubicBezierRoute(pt, 'right', pt, 'left');

      expect(Number.isNaN(result.p1.x)).toBe(false);
      expect(Number.isNaN(result.p2.x)).toBe(false);
    });
  });
});
