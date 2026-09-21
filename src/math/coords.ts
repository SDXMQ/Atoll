/**
 * src/math/coords.ts
 * Pure TypeScript module for Viewport Screen <-> World Transforms & Golden Spiral Landing.
 */

import { Point } from './bezier';
import { Rect } from './docking';

export interface ViewportState {
  x: number;     // pan X in pixels
  y: number;     // pan Y in pixels
  zoom: number;  // scale factor (e.g. 1.0)
}

export interface LandingOptions {
  cardWidth?: number;    // default: 0
  cardHeight?: number;   // default: 0
  baseRadius?: number;   // default: 150
  stepRadius?: number;   // default: 40
  angleDegrees?: number; // default: 137.507764 (golden angle)
}

/**
 * Transforms a world coordinate to viewport screen coordinate.
 * Supports both worldToScreen(point, viewport) and worldToScreen(x, y, viewport).
 */
export function worldToScreen(worldPoint: Point, viewport: ViewportState): Point;
export function worldToScreen(worldX: number, worldY: number, viewport: ViewportState): Point;
export function worldToScreen(
  arg1: Point | number,
  arg2: ViewportState | number,
  arg3?: ViewportState
): Point {
  let worldX: number;
  let worldY: number;
  let viewport: ViewportState;

  if (typeof arg1 === 'number') {
    worldX = arg1;
    worldY = arg2 as number;
    viewport = arg3 as ViewportState;
  } else {
    worldX = arg1.x;
    worldY = arg1.y;
    viewport = arg2 as ViewportState;
  }

  const zoom = !viewport || viewport.zoom === 0 ? 1 : viewport.zoom;
  return {
    x: worldX * zoom + (viewport?.x ?? 0),
    y: worldY * zoom + (viewport?.y ?? 0),
  };
}

/**
 * Transforms a viewport screen coordinate to canvas world coordinate.
 * Safeguarded against division by zero and negative zoom (defaults to zoom 1.0).
 * Supports both screenToWorld(point, viewport) and screenToWorld(x, y, viewport).
 */
export function screenToWorld(screenPoint: Point, viewport: ViewportState): Point;
export function screenToWorld(screenX: number, screenY: number, viewport: ViewportState): Point;
export function screenToWorld(
  arg1: Point | number,
  arg2: ViewportState | number,
  arg3?: ViewportState
): Point {
  let screenX: number;
  let screenY: number;
  let viewport: ViewportState;

  if (typeof arg1 === 'number') {
    screenX = arg1;
    screenY = arg2 as number;
    viewport = arg3 as ViewportState;
  } else {
    screenX = arg1.x;
    screenY = arg1.y;
    viewport = arg2 as ViewportState;
  }

  const zoom = !viewport || viewport.zoom <= 0 ? 1 : viewport.zoom;
  const panX = viewport?.x ?? 0;
  const panY = viewport?.y ?? 0;

  return {
    x: (screenX - panX) / zoom,
    y: (screenY - panY) / zoom,
  };
}

/**
 * Transforms a world rectangle to screen rectangle.
 */
export function worldRectToScreen(worldRect: Rect, viewport: ViewportState): Rect {
  const zoom = !viewport || viewport.zoom === 0 ? 1 : viewport.zoom;
  const panX = viewport?.x ?? 0;
  const panY = viewport?.y ?? 0;
  return {
    x: worldRect.x * zoom + panX,
    y: worldRect.y * zoom + panY,
    width: worldRect.width * zoom,
    height: worldRect.height * zoom,
  };
}

/**
 * Transforms a screen rectangle to world rectangle.
 */
export function screenRectToWorld(screenRect: Rect, viewport: ViewportState): Rect {
  const zoom = !viewport || viewport.zoom <= 0 ? 1 : viewport.zoom;
  const panX = viewport?.x ?? 0;
  const panY = viewport?.y ?? 0;
  return {
    x: (screenRect.x - panX) / zoom,
    y: (screenRect.y - panY) / zoom,
    width: screenRect.width / zoom,
    height: screenRect.height / zoom,
  };
}

/**
 * Zooms into a specific screen anchor point (e.g. mouse cursor) and updates viewport pan.
 */
export function zoomAtScreenPoint(
  oldViewport: ViewportState,
  screenAnchor: Point,
  newZoom: number
): ViewportState {
  const oldZoom = !oldViewport || oldViewport.zoom <= 0 ? 1 : oldViewport.zoom;
  const clampedZoom = Math.max(0.1, Math.min(5.0, newZoom));

  return {
    x: screenAnchor.x - ((screenAnchor.x - (oldViewport?.x ?? 0)) / oldZoom) * clampedZoom,
    y: screenAnchor.y - ((screenAnchor.y - (oldViewport?.y ?? 0)) / oldZoom) * clampedZoom,
    zoom: clampedZoom,
  };
}

/**
 * Computes deterministic landing coordinates on a golden spiral (Fermat's phyllotaxis)
 * to prevent successively ejected cards from colliding or stacking directly on top of each other.
 *
 * @param index - Generation index (0, 1, 2, ...) of the ejected node
 * @param centerWorld - The current center of the viewport in canvas world coordinates
 * @param options - Customizable card dimensions and spiral radii
 * @returns Point representing the world coordinate for the landed card
 */
export function computeLandingCoordinates(
  index: number,
  centerWorld: Point,
  options?: LandingOptions
): Point {
  const cardWidth = options?.cardWidth ?? 0;
  const cardHeight = options?.cardHeight ?? 0;
  const baseRadius = options?.baseRadius ?? 150;
  const stepRadius = options?.stepRadius ?? 40;
  const angleDegrees = options?.angleDegrees ?? 137.507764;

  if (index <= 0) {
    return {
      x: centerWorld.x - cardWidth / 2,
      y: centerWorld.y - cardHeight / 2,
    };
  }

  // Golden spiral formula: theta = index * phi, r = base + step * sqrt(index)
  const theta = index * angleDegrees * (Math.PI / 180);
  const r = baseRadius + stepRadius * Math.sqrt(index);

  const x = centerWorld.x + r * Math.cos(theta) - cardWidth / 2;
  const y = centerWorld.y + r * Math.sin(theta) - cardHeight / 2;

  return {
    x: Number(x.toFixed(2)),
    y: Number(y.toFixed(2)),
  };
}

/**
 * Calculates parabolic landing coordinates for sequential ejections.
 *
 * @param index - Generation index of the ejected node
 * @param origin - The center origin point (default: { x: 400, y: 300 })
 * @param baseRadius - The base dispersal radius (default: 160)
 * @returns Point representing the landing coordinate
 */
export function calculateParabolicLanding(
  index: number,
  origin: Point = { x: 400, y: 300 },
  baseRadius = 160
): Point {
  const goldenAngle = Math.PI * (3 - Math.sqrt(5)); // ~137.5 degrees
  const angle = index * goldenAngle;
  const r = baseRadius * Math.sqrt(index + 1) * 0.75;
  return {
    x: Math.round(origin.x + Math.cos(angle) * r),
    y: Math.round(origin.y + Math.sin(angle) * r),
  };
}
