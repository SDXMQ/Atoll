/**
 * src/math/bezier.ts
 * Pure TypeScript module for 4-Way Port Cubic Bezier Curve Routing.
 */

export type PortPosition = 'top' | 'right' | 'bottom' | 'left';

export interface Point {
  x: number;
  y: number;
}

export interface BezierRouteResult {
  p0: Point;
  p1: Point;
  p2: Point;
  p3: Point;
  pathString: string; // 'M x0,y0 C x1,y1 x2,y2 x3,y3'
}

/**
 * Returns the unit outward normal vector for a given port position.
 */
export function getPortNormal(port: PortPosition): Point {
  switch (port) {
    case 'top':
      return { x: 0, y: -1 };
    case 'right':
      return { x: 1, y: 0 };
    case 'bottom':
      return { x: 0, y: 1 };
    case 'left':
      return { x: -1, y: 0 };
  }
}

/**
 * Calculates cubic bezier route control points and SVG path string for two connected ports.
 * Dynamically scales control handle lengths based on distance, directionality, and loop clearance.
 *
 * @param startPos - Center coordinate of the source port
 * @param startPort - Port direction ('top' | 'right' | 'bottom' | 'left') of the source
 * @param endPos - Center coordinate of the target port
 * @param endPort - Port direction of the target
 * @returns BezierRouteResult containing p0, p1, p2, p3 and SVG path string
 */
export function calculateCubicBezierRoute(
  startPos: Point,
  startPort: PortPosition,
  endPos: Point,
  endPort: PortPosition
): BezierRouteResult {
  const p0: Point = { x: startPos.x, y: startPos.y };
  const p3: Point = { x: endPos.x, y: endPos.y };

  const n0 = getPortNormal(startPort);
  const n3 = getPortNormal(endPort);

  const dx = p3.x - p0.x;
  const dy = p3.y - p0.y;
  const distance = Math.sqrt(dx * dx + dy * dy);

  // Projections:
  // proj0: displacement towards the start port's outward normal
  const proj0 = dx * n0.x + dy * n0.y;
  // proj3: displacement from target towards source along target's outward normal
  const proj3 = -dx * n3.x + -dy * n3.y;

  // Handle length calculation:
  // 1. Direct standard horizontal (right -> left)
  let L0: number;
  let L3: number;

  if (startPort === 'right' && endPort === 'left') {
    if (dx >= 0) {
      L0 = Math.max(40, dx / 2);
      L3 = Math.max(40, dx / 2);
    } else {
      // Reverse loop clearance
      L0 = Math.max(60, Math.abs(dx) / 2 + 40, distance / 2.5);
      L3 = Math.max(60, Math.abs(dx) / 2 + 40, distance / 2.5);
    }
  } else if (startPort === 'bottom' && endPort === 'top') {
    // 2. Direct standard vertical (bottom -> top)
    if (dy >= 0) {
      L0 = Math.max(40, dy / 2);
      L3 = Math.max(40, dy / 2);
    } else {
      L0 = Math.max(60, Math.abs(dy) / 2 + 40, distance / 2.5);
      L3 = Math.max(60, Math.abs(dy) / 2 + 40, distance / 2.5);
    }
  } else if (startPort === 'left' && endPort === 'right') {
    if (dx <= 0) {
      L0 = Math.max(40, Math.abs(dx) / 2);
      L3 = Math.max(40, Math.abs(dx) / 2);
    } else {
      L0 = Math.max(60, dx / 2 + 40, distance / 2.5);
      L3 = Math.max(60, dx / 2 + 40, distance / 2.5);
    }
  } else if (startPort === 'top' && endPort === 'bottom') {
    if (dy <= 0) {
      L0 = Math.max(40, Math.abs(dy) / 2);
      L3 = Math.max(40, Math.abs(dy) / 2);
    } else {
      L0 = Math.max(60, dy / 2 + 40, distance / 2.5);
      L3 = Math.max(60, dy / 2 + 40, distance / 2.5);
    }
  } else {
    // 3. Generalized mixed / perpendicular ports
    if (proj0 > 0) {
      L0 = Math.max(30, Math.min(distance * 0.5, Math.max(40, proj0 * 0.5)));
    } else {
      L0 = Math.max(50, distance * 0.35, Math.abs(proj0) * 0.5 + 40);
    }

    if (proj3 > 0) {
      L3 = Math.max(30, Math.min(distance * 0.5, Math.max(40, proj3 * 0.5)));
    } else {
      L3 = Math.max(50, distance * 0.35, Math.abs(proj3) * 0.5 + 40);
    }
  }

  // Compute control points p1 and p2
  const p1: Point = {
    x: roundCoord(p0.x + n0.x * L0),
    y: roundCoord(p0.y + n0.y * L0),
  };

  const p2: Point = {
    x: roundCoord(p3.x + n3.x * L3),
    y: roundCoord(p3.y + n3.y * L3),
  };

  const pathString = `M ${roundCoord(p0.x)},${roundCoord(p0.y)} C ${p1.x},${p1.y} ${p2.x},${p2.y} ${roundCoord(p3.x)},${roundCoord(p3.y)}`;

  return {
    p0,
    p1,
    p2,
    p3,
    pathString,
  };
}

/**
 * Evaluates the cubic bezier point at parameter t in [0, 1].
 */
export function evaluateCubicBezier(
  p0: Point,
  p1: Point,
  p2: Point,
  p3: Point,
  t: number
): Point {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;

  return {
    x: roundCoord(uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x),
    y: roundCoord(uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y),
  };
}

/**
 * Approximates the arc length of the cubic bezier curve using numerical sampling.
 */
export function approximateCubicBezierLength(
  p0: Point,
  p1: Point,
  p2: Point,
  p3: Point,
  samples: number = 20
): number {
  let length = 0;
  let prev = p0;

  for (let i = 1; i <= samples; i++) {
    const t = i / samples;
    const curr = evaluateCubicBezier(p0, p1, p2, p3, t);
    const dX = curr.x - prev.x;
    const dY = curr.y - prev.y;
    length += Math.sqrt(dX * dX + dY * dY);
    prev = curr;
  }

  return Number(length.toFixed(2));
}

function roundCoord(val: number): number {
  return Number.isInteger(val) ? val : Number(val.toFixed(2));
}
