import { describe, it, expect } from 'vitest';
import {
  calculateCubicBezierRoute,
  getPortNormal,
  evaluateCubicBezier,
  approximateCubicBezierLength,
  PortPosition,
  Point,
} from '../src/math/bezier';

const ALL_PORTS: PortPosition[] = ['top', 'right', 'bottom', 'left'];

const SVG_PATH_REGEX = /^M -?\d+(\.\d+)?,-?\d+(\.\d+)? C -?\d+(\.\d+)?,-?\d+(\.\d+)? -?\d+(\.\d+)?,-?\d+(\.\d+)? -?\d+(\.\d+)?,-?\d+(\.\d+)?$/;

function roundCoord(val: number): number {
  return Number.isInteger(val) ? val : Number(val.toFixed(2));
}

describe('Empirical Adversarial Stress Suite: bezier.ts', () => {
  describe('1. Exhaustive 16-Port Matrix Coverage', () => {
    for (const startPort of ALL_PORTS) {
      for (const endPort of ALL_PORTS) {
        it(`computes valid route for port combination ${startPort} -> ${endPort}`, () => {
          const startPos: Point = { x: 100, y: 150 };
          const endPos: Point = { x: 450, y: 350 };

          const route = calculateCubicBezierRoute(startPos, startPort, endPos, endPort);
          const n0 = getPortNormal(startPort);
          const n3 = getPortNormal(endPort);

          // Endpoints match input
          expect(route.p0).toEqual(startPos);
          expect(route.p3).toEqual(endPos);

          // Handle direction vectors align with outward port normals
          const h0x = route.p1.x - route.p0.x;
          const h0y = route.p1.y - route.p0.y;
          const h3x = route.p2.x - route.p3.x;
          const h3y = route.p2.y - route.p3.y;

          // L0 > 0 along n0
          const dot0 = h0x * n0.x + h0y * n0.y;
          expect(dot0).toBeGreaterThanOrEqual(30);

          // L3 > 0 along n3
          const dot3 = h3x * n3.x + h3y * n3.y;
          expect(dot3).toBeGreaterThanOrEqual(30);

          // SVG path format verification
          expect(route.pathString).toMatch(SVG_PATH_REGEX);
          const expectedPath = `M ${roundCoord(startPos.x)},${roundCoord(startPos.y)} C ${route.p1.x},${route.p1.y} ${route.p2.x},${route.p2.y} ${roundCoord(endPos.x)},${roundCoord(endPos.y)}`;
          expect(route.pathString).toBe(expectedPath);

          // NaN / Infinity freedom
          expect(Number.isFinite(route.p1.x)).toBe(true);
          expect(Number.isFinite(route.p1.y)).toBe(true);
          expect(Number.isFinite(route.p2.x)).toBe(true);
          expect(Number.isFinite(route.p2.y)).toBe(true);

          // Arc length sanity
          const euclidean = Math.hypot(endPos.x - startPos.x, endPos.y - startPos.y);
          const arcLen = approximateCubicBezierLength(route.p0, route.p1, route.p2, route.p3);
          expect(arcLen).toBeGreaterThanOrEqual(euclidean);
        });
      }
    }
  });

  describe('2. Zero Distance & Coincident Ports', () => {
    for (const startPort of ALL_PORTS) {
      for (const endPort of ALL_PORTS) {
        it(`survives coincident zero-distance endpoints for ${startPort} -> ${endPort} without NaN/Infinity`, () => {
          const pt: Point = { x: 250, y: 350 };
          const route = calculateCubicBezierRoute(pt, startPort, pt, endPort);

          expect(route.p0).toEqual(pt);
          expect(route.p3).toEqual(pt);
          expect(Number.isFinite(route.p1.x)).toBe(true);
          expect(Number.isFinite(route.p1.y)).toBe(true);
          expect(Number.isFinite(route.p2.x)).toBe(true);
          expect(Number.isFinite(route.p2.y)).toBe(true);

          // SVG string check
          expect(route.pathString).toMatch(SVG_PATH_REGEX);
          expect(route.pathString).not.toContain('NaN');
          expect(route.pathString).not.toContain('Infinity');

          // Arc length at zero distance
          const arcLen = approximateCubicBezierLength(route.p0, route.p1, route.p2, route.p3);
          expect(Number.isFinite(arcLen)).toBe(true);
          expect(arcLen).toBeGreaterThanOrEqual(0);
        });
      }
    }
  });

  describe('3. Extreme Distances (100,000px)', () => {
    const extremeCases: { name: string; start: Point; end: Point }[] = [
      { name: 'horizontal 100k', start: { x: 0, y: 0 }, end: { x: 100000, y: 0 } },
      { name: 'vertical 100k', start: { x: 0, y: 0 }, end: { x: 0, y: 100000 } },
      { name: 'diagonal 100k', start: { x: -50000, y: -50000 }, end: { x: 50000, y: 50000 } },
      { name: 'reverse diagonal 100k', start: { x: 50000, y: 50000 }, end: { x: -50000, y: -50000 } },
    ];

    for (const testCase of extremeCases) {
      for (const startPort of ALL_PORTS) {
        for (const endPort of ALL_PORTS) {
          it(`handles ${testCase.name} for ${startPort} -> ${endPort}`, () => {
            const route = calculateCubicBezierRoute(testCase.start, startPort, testCase.end, endPort);

            expect(Number.isFinite(route.p1.x)).toBe(true);
            expect(Number.isFinite(route.p1.y)).toBe(true);
            expect(Number.isFinite(route.p2.x)).toBe(true);
            expect(Number.isFinite(route.p2.y)).toBe(true);

            expect(route.pathString).toMatch(SVG_PATH_REGEX);
            expect(route.pathString).not.toContain('NaN');
            expect(route.pathString).not.toContain('Infinity');

            const directDist = Math.hypot(testCase.end.x - testCase.start.x, testCase.end.y - testCase.start.y);
            const arcLen = approximateCubicBezierLength(route.p0, route.p1, route.p2, route.p3, 20);
            expect(arcLen).toBeGreaterThanOrEqual(directDist * 0.99); // numerical sampling tolerance
          });
        }
      }
    }
  });

  describe('4. Backward Loop Evasion (Target Placed Behind Port Normal)', () => {
    it('evades backwards loop for Right port when target is to the left', () => {
      const start: Point = { x: 300, y: 100 };
      const end: Point = { x: 100, y: 100 };
      const route = calculateCubicBezierRoute(start, 'right', end, 'left');

      // p1 must extend to the right (+x) before looping back
      expect(route.p1.x).toBeGreaterThanOrEqual(start.x + 60);
      // p2 must extend to the left (-x) relative to end
      expect(route.p2.x).toBeLessThanOrEqual(end.x - 60);
    });

    it('evades backwards loop for Left port when target is to the right', () => {
      const start: Point = { x: 100, y: 100 };
      const end: Point = { x: 300, y: 100 };
      const route = calculateCubicBezierRoute(start, 'left', end, 'right');

      // p1 must extend to the left (-x)
      expect(route.p1.x).toBeLessThanOrEqual(start.x - 60);
      // p2 must extend to the right (+x) relative to end
      expect(route.p2.x).toBeGreaterThanOrEqual(end.x + 60);
    });

    it('evades backwards loop for Bottom port when target is above', () => {
      const start: Point = { x: 100, y: 300 };
      const end: Point = { x: 100, y: 100 };
      const route = calculateCubicBezierRoute(start, 'bottom', end, 'top');

      // p1 must extend downwards (+y)
      expect(route.p1.y).toBeGreaterThanOrEqual(start.y + 60);
      // p2 must extend upwards (-y) relative to end
      expect(route.p2.y).toBeLessThanOrEqual(end.y - 60);
    });

    it('evades backwards loop for Top port when target is below', () => {
      const start: Point = { x: 100, y: 100 };
      const end: Point = { x: 100, y: 300 };
      const route = calculateCubicBezierRoute(start, 'top', end, 'bottom');

      // p1 must extend upwards (-y)
      expect(route.p1.y).toBeLessThanOrEqual(start.y - 60);
      // p2 must extend downwards (+y) relative to end
      expect(route.p2.y).toBeGreaterThanOrEqual(end.y + 60);
    });

    it('evades backwards loop in generalized ports when target is behind source normal', () => {
      // Right port facing +x, target placed at -x, +y
      const start: Point = { x: 200, y: 200 };
      const end: Point = { x: 50, y: 400 };
      const route = calculateCubicBezierRoute(start, 'right', end, 'bottom');

      // start is right port: p1.x must be > start.x (moves outward first)
      expect(route.p1.x).toBeGreaterThan(start.x);
      // end is bottom port: p2.y must be > end.y (moves downward first)
      expect(route.p2.y).toBeGreaterThan(end.y);
    });
  });

  describe('5. Collinear Ports & Axis Alignment', () => {
    it('horizontal collinear facing ports (right -> left) are strictly monotonic in X', () => {
      const start: Point = { x: 100, y: 200 };
      const end: Point = { x: 500, y: 200 };
      const route = calculateCubicBezierRoute(start, 'right', end, 'left');

      expect(route.p0.y).toBe(200);
      expect(route.p1.y).toBe(200);
      expect(route.p2.y).toBe(200);
      expect(route.p3.y).toBe(200);

      // Verify monotonicity across 50 samples
      let prevX = route.p0.x;
      for (let i = 1; i <= 50; i++) {
        const t = i / 50;
        const pt = evaluateCubicBezier(route.p0, route.p1, route.p2, route.p3, t);
        expect(pt.y).toBe(200);
        expect(pt.x).toBeGreaterThanOrEqual(prevX);
        prevX = pt.x;
      }
    });

    it('horizontal collinear facing ports (left -> right) are strictly monotonic decreasing in X', () => {
      const start: Point = { x: 500, y: 200 };
      const end: Point = { x: 100, y: 200 };
      const route = calculateCubicBezierRoute(start, 'left', end, 'right');

      expect(route.p0.y).toBe(200);
      expect(route.p1.y).toBe(200);
      expect(route.p2.y).toBe(200);
      expect(route.p3.y).toBe(200);

      let prevX = route.p0.x;
      for (let i = 1; i <= 50; i++) {
        const t = i / 50;
        const pt = evaluateCubicBezier(route.p0, route.p1, route.p2, route.p3, t);
        expect(pt.y).toBe(200);
        expect(pt.x).toBeLessThanOrEqual(prevX);
        prevX = pt.x;
      }
    });

    it('vertical collinear facing ports (bottom -> top) are strictly monotonic in Y', () => {
      const start: Point = { x: 300, y: 100 };
      const end: Point = { x: 300, y: 600 };
      const route = calculateCubicBezierRoute(start, 'bottom', end, 'top');

      expect(route.p0.x).toBe(300);
      expect(route.p1.x).toBe(300);
      expect(route.p2.x).toBe(300);
      expect(route.p3.x).toBe(300);

      let prevY = route.p0.y;
      for (let i = 1; i <= 50; i++) {
        const t = i / 50;
        const pt = evaluateCubicBezier(route.p0, route.p1, route.p2, route.p3, t);
        expect(pt.x).toBe(300);
        expect(pt.y).toBeGreaterThanOrEqual(prevY);
        prevY = pt.y;
      }
    });

    it('vertical collinear facing ports (top -> bottom) are strictly monotonic decreasing in Y', () => {
      const start: Point = { x: 300, y: 600 };
      const end: Point = { x: 300, y: 100 };
      const route = calculateCubicBezierRoute(start, 'top', end, 'bottom');

      expect(route.p0.x).toBe(300);
      expect(route.p1.x).toBe(300);
      expect(route.p2.x).toBe(300);
      expect(route.p3.x).toBe(300);

      let prevY = route.p0.y;
      for (let i = 1; i <= 50; i++) {
        const t = i / 50;
        const pt = evaluateCubicBezier(route.p0, route.p1, route.p2, route.p3, t);
        expect(pt.x).toBe(300);
        expect(pt.y).toBeLessThanOrEqual(prevY);
        prevY = pt.y;
      }
    });

    it('collinear parallel ports (right -> right) produce valid SVG path without NaN', () => {
      const start: Point = { x: 100, y: 200 };
      const end: Point = { x: 400, y: 200 };
      const route = calculateCubicBezierRoute(start, 'right', end, 'right');

      expect(route.pathString).toMatch(SVG_PATH_REGEX);
      expect(Number.isFinite(route.p1.x)).toBe(true);
      expect(Number.isFinite(route.p2.x)).toBe(true);
    });

    it('collinear parallel ports (top -> top) produce valid SVG path without NaN', () => {
      const start: Point = { x: 200, y: 100 };
      const end: Point = { x: 200, y: 400 };
      const route = calculateCubicBezierRoute(start, 'top', end, 'top');

      expect(route.pathString).toMatch(SVG_PATH_REGEX);
      expect(Number.isFinite(route.p1.y)).toBe(true);
      expect(Number.isFinite(route.p2.y)).toBe(true);
    });
  });

  describe('6. Curve Convex Hull & Parameter Bounds', () => {
    it('evaluates t=0 and t=1 exactly to p0 and p3', () => {
      const p0 = { x: 12.34, y: 56.78 };
      const p1 = { x: 50, y: 10 };
      const p2 = { x: 150, y: 200 };
      const p3 = { x: 234.56, y: 78.9 };

      const pt0 = evaluateCubicBezier(p0, p1, p2, p3, 0);
      const pt1 = evaluateCubicBezier(p0, p1, p2, p3, 1);

      expect(pt0).toEqual(p0);
      expect(pt1).toEqual(p3);
    });

    it('all evaluated curve points stay inside control polygon convex hull', () => {
      const start: Point = { x: 50, y: 100 };
      const end: Point = { x: 350, y: 250 };
      const route = calculateCubicBezierRoute(start, 'right', end, 'bottom');

      const minX = Math.min(route.p0.x, route.p1.x, route.p2.x, route.p3.x);
      const maxX = Math.max(route.p0.x, route.p1.x, route.p2.x, route.p3.x);
      const minY = Math.min(route.p0.y, route.p1.y, route.p2.y, route.p3.y);
      const maxY = Math.max(route.p0.y, route.p1.y, route.p2.y, route.p3.y);

      for (let i = 0; i <= 100; i++) {
        const t = i / 100;
        const pt = evaluateCubicBezier(route.p0, route.p1, route.p2, route.p3, t);

        expect(pt.x).toBeGreaterThanOrEqual(minX - 0.01);
        expect(pt.x).toBeLessThanOrEqual(maxX + 0.01);
        expect(pt.y).toBeGreaterThanOrEqual(minY - 0.01);
        expect(pt.y).toBeLessThanOrEqual(maxY + 0.01);
      }
    });
  });

  describe('7. Sub-Pixel & Negative Fractional Coordinates', () => {
    it('handles negative decimal coordinates with clean path formatting', () => {
      const start: Point = { x: -123.456, y: -78.901 };
      const end: Point = { x: -50.123, y: 34.567 };
      const route = calculateCubicBezierRoute(start, 'left', end, 'top');

      expect(route.pathString).toMatch(SVG_PATH_REGEX);
      expect(route.pathString).not.toContain('NaN');
      expect(route.pathString).not.toContain('Infinity');
    });

    it('handles sub-pixel delta distances (0.001px) safely', () => {
      const start: Point = { x: 100, y: 100 };
      const end: Point = { x: 100.001, y: 100.001 };
      const route = calculateCubicBezierRoute(start, 'top', end, 'right');

      expect(route.pathString).toMatch(SVG_PATH_REGEX);
      expect(Number.isFinite(route.p1.x)).toBe(true);
      expect(Number.isFinite(route.p2.x)).toBe(true);
      expect(route.pathString).not.toContain('NaN');
    });
  });

  describe('8. Arc Length Approximator Edge Cases', () => {
    it('returns 0 when start and end control points are identical and samples=0', () => {
      const p = { x: 100, y: 100 };
      const len = approximateCubicBezierLength(p, p, p, p, 0);
      expect(len).toBe(0);
    });

    it('approximates straight segment arc length equal to Euclidean distance', () => {
      const p0 = { x: 0, y: 0 };
      const p1 = { x: 100, y: 0 };
      const p2 = { x: 200, y: 0 };
      const p3 = { x: 300, y: 0 };
      const len = approximateCubicBezierLength(p0, p1, p2, p3, 30);
      expect(len).toBe(300);
    });
  });
});
