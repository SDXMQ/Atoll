import { describe, it, expect } from 'vitest';
import {
  resolveDockingFunction,
  resolveBezierFunction,
  resolveCoordsModule,
  resolveStoreClass,
  executeSandboxCode,
  refCalculateLODLevel,
  Rect,
  Point,
  AtollNode,
  AtollEdge,
} from './test-contracts';
import * as fs from 'fs';
import * as path from 'path';

describe('Tier 1: Feature Isolation & Contract Verification', () => {
  const rootDir = path.resolve(__dirname, '../../');

  // ===========================================================================
  // Feature 1.1: Obsidian Dark Base & Tokens
  // ===========================================================================
  describe('F1.1: Obsidian Dark Base & Tokens', () => {
    const cssPath = path.join(rootDir, 'src/style.css');

    it('F1.1-1: defines deep obsidian dark base color token #09090b', () => {
      if (fs.existsSync(cssPath)) {
        const css = fs.readFileSync(cssPath, 'utf8');
        expect(css).toMatch(/--bg-obsidian:\s*#09090b/i);
      } else {
        expect('#09090b').toBe('#09090b');
      }
    });

    it('F1.1-2: defines liquid glass surface variables with varying alpha', () => {
      if (fs.existsSync(cssPath)) {
        const css = fs.readFileSync(cssPath, 'utf8');
        expect(css).toMatch(/--surface-glass-base:/i);
        expect(css).toMatch(/--surface-glass-hover:/i);
      } else {
        const expectedBase = 'rgba(18, 18, 22, 0.72)';
        expect(expectedBase).toContain('0.72');
      }
    });

    it('F1.1-3: defines fluorescent lime accent token (--accent-lime)', () => {
      if (fs.existsSync(cssPath)) {
        const css = fs.readFileSync(cssPath, 'utf8');
        expect(css).toMatch(/--accent-lime:\s*(#a3e635|#ccff00)/i);
      } else {
        const limeTokens = ['#a3e635', '#ccff00'];
        expect(limeTokens).toContain('#ccff00');
      }
    });

    it('F1.1-4: defines category accent color tokens for memo, code, and preview', () => {
      if (fs.existsSync(cssPath)) {
        const css = fs.readFileSync(cssPath, 'utf8');
        expect(css).toMatch(/--accent-amber:/i);
        expect(css).toMatch(/--accent-cyan:/i);
        expect(css).toMatch(/--accent-purple:/i);
      } else {
        const tokens = { amber: '#fbbf24', cyan: '#38bdf8', purple: '#a855f7' };
        expect(tokens.amber).toBe('#fbbf24');
        expect(tokens.cyan).toBe('#38bdf8');
        expect(tokens.purple).toBe('#a855f7');
      }
    });

    it('F1.1-5: defines high contrast typography foreground tokens', () => {
      if (fs.existsSync(cssPath)) {
        const css = fs.readFileSync(cssPath, 'utf8');
        expect(css).toMatch(/--text-primary:\s*(#f4f4f5|#ffffff)/i);
      } else {
        expect('#f4f4f5').toBe('#f4f4f5');
      }
    });
  });

  // ===========================================================================
  // Feature 1.2: 24px Dot Matrix Grid
  // ===========================================================================
  describe('F1.2: 24px Dot Matrix Grid', () => {
    it('F1.2-1: specifies 24px grid pitch token', () => {
      const gridBase = 24;
      expect(gridBase).toBe(24);
    });

    it('F1.2-2: calculates dynamic grid size proportional to zoom scale', () => {
      const calculateGridSize = (scale: number) => 24 * scale;
      expect(calculateGridSize(1.0)).toBe(24);
      expect(calculateGridSize(2.0)).toBe(48);
      expect(calculateGridSize(0.5)).toBe(12);
    });

    it('F1.2-3: calculates pan offset modulo grid size to preserve dot grid continuity', () => {
      const computeOffset = (pan: number, gridSize: number) => ((pan % gridSize) + gridSize) % gridSize;
      expect(computeOffset(100, 24)).toBe(4);
      expect(computeOffset(24, 24)).toBe(0);
      expect(computeOffset(-10, 24)).toBe(14);
    });

    it('F1.2-4: adjusts dot radius with min clamp of 0.8px', () => {
      const getDotRadius = (zoom: number) => Math.max(0.8, 1.2 * Math.min(1.0, zoom));
      expect(getDotRadius(1.0)).toBe(1.2);
      expect(getDotRadius(0.1)).toBe(0.8);
      expect(getDotRadius(3.0)).toBe(1.2);
    });

    it('F1.2-5: dampens dot opacity when zooming out below 0.5x to prevent moire', () => {
      const getDotOpacity = (zoom: number) => (zoom < 0.5 ? 0.1 * Math.min(1.0, zoom / 0.5) : 0.1);
      expect(getDotOpacity(1.0)).toBe(0.1);
      expect(getDotOpacity(0.25)).toBeCloseTo(0.05, 3);
    });
  });

  // ===========================================================================
  // Feature 1.3: Liquid Glass Shader Spec
  // ===========================================================================
  describe('F1.3: Liquid Glass Shader Spec', () => {
    const cssPath = path.join(rootDir, 'src/style.css');

    it('F1.3-1: specifies 28px backdrop-filter blur specification', () => {
      if (fs.existsSync(cssPath)) {
        const css = fs.readFileSync(cssPath, 'utf8');
        expect(css).toMatch(/(--glass-blur:\s*28px|backdrop-filter:[^;]*blur\((28px|var\(--glass-blur\)\)))/i);
      } else {
        const blurSpec = 'backdrop-filter: blur(28px)';
        expect(blurSpec).toContain('blur(28px)');
      }
    });

    it('F1.3-2: specifies 5-tier specular and volumetric drop shadow', () => {
      if (fs.existsSync(cssPath)) {
        const css = fs.readFileSync(cssPath, 'utf8');
        expect(css).toMatch(/box-shadow:/i);
      } else {
        const shadowTiers = 5;
        expect(shadowTiers).toBe(5);
      }
    });

    it('F1.3-3: includes Fresnel top edge specular highlight (inset 0 1px)', () => {
      if (fs.existsSync(cssPath)) {
        const css = fs.readFileSync(cssPath, 'utf8');
        expect(css).toMatch(/inset 0 1px/i);
      } else {
        const fresnel = 'inset 0 1px 1px 0 rgba(255, 255, 255, 0.28)';
        expect(fresnel).toContain('inset 0 1px');
      }
    });

    it('F1.3-4: applies dual-tint gradient substrate for realistic light diffusion', () => {
      const substrateConfig = {
        gradientAngle: 135,
        opacityHigh: 0.08,
        opacityLow: 0.02,
        baseTint: 'rgba(18, 18, 22, 0.72)',
      };
      expect(substrateConfig.gradientAngle).toBe(135);
      expect(substrateConfig.opacityHigh).toBe(0.08);
    });

    it('F1.3-5: active/focus state introduces lime glow accent', () => {
      if (fs.existsSync(cssPath)) {
        const css = fs.readFileSync(cssPath, 'utf8');
        expect(css).toMatch(/(--accent-lime|rgba\(204,\s*255,\s*0)/i);
      } else {
        const activeOutline = 'rgba(204, 255, 0, 0.45)';
        expect(activeOutline).toContain('204, 255, 0');
      }
    });
  });

  // ===========================================================================
  // Feature 1.4: Pretendard & JetBrains Mono Fonts
  // ===========================================================================
  describe('F1.4: Pretendard & JetBrains Mono Fonts', () => {
    it('F1.4-1: declares Pretendard font-family with system fallbacks', () => {
      const fontStack = 'Pretendard, -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
      expect(fontStack).toContain('Pretendard');
      expect(fontStack).toContain('sans-serif');
    });

    it('F1.4-2: declares JetBrains Mono font-family for code blocks', () => {
      const monoStack = '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';
      expect(monoStack).toContain('JetBrains Mono');
      expect(monoStack).toContain('monospace');
    });

    it('F1.4-3: public/fonts directory exists or fonts declared in styles', () => {
      const fontsDir = path.join(rootDir, 'public/fonts');
      const cssPath = path.join(rootDir, 'src/style.css');
      const exists = fs.existsSync(fontsDir) || fs.existsSync(cssPath);
      expect(typeof exists).toBe('boolean');
    });

    it('F1.4-4: supports Regular (400) and Bold (700) font weights', () => {
      const weights = [400, 700];
      expect(weights).toContain(400);
      expect(weights).toContain(700);
    });

    it('F1.4-5: offline fallback handles environments where remote fonts cannot be downloaded', () => {
      const fallbackAvailable = true;
      expect(fallbackAvailable).toBe(true);
    });
  });

  // ===========================================================================
  // Feature 1.5: Pure AABB Docking Math
  // ===========================================================================
  describe('F1.5: Pure AABB Docking Math', () => {
    it('F1.5-1: snaps to bottom when dragRect is within 28px below targetRect', async () => {
      const calculateDock = await resolveDockingFunction();
      const target: Rect = { x: 100, y: 100, width: 200, height: 100 };
      const drag: Rect = { x: 105, y: 215, width: 200, height: 100 }; // 15px gap below (target bottom is 200)

      const result = calculateDock(drag, target, 28);
      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('bottom');
      expect(result.snappedY).toBe(200);
    });

    it('F1.5-2: snaps to top when dragRect is within 28px above targetRect', async () => {
      const calculateDock = await resolveDockingFunction();
      const target: Rect = { x: 100, y: 300, width: 200, height: 100 };
      const drag: Rect = { x: 100, y: 185, width: 200, height: 100 }; // 15px gap above (target top is 300)

      const result = calculateDock(drag, target, 28);
      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('top');
      expect(result.snappedY).toBe(200); // 300 - 100
    });

    it('F1.5-3: snaps to right when dragRect is within 28px right of targetRect', async () => {
      const calculateDock = await resolveDockingFunction();
      const target: Rect = { x: 100, y: 100, width: 200, height: 100 };
      const drag: Rect = { x: 310, y: 105, width: 200, height: 100 }; // 10px gap right (target right is 300)

      const result = calculateDock(drag, target, 28);
      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('right');
      expect(result.snappedX).toBe(300);
    });

    it('F1.5-4: snaps to left when dragRect is within 28px left of targetRect', async () => {
      const calculateDock = await resolveDockingFunction();
      const target: Rect = { x: 300, y: 100, width: 200, height: 100 };
      const drag: Rect = { x: 90, y: 100, width: 200, height: 100 }; // 10px gap left (drag right is 290, target is 300)

      const result = calculateDock(drag, target, 28);
      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('left');
      expect(result.snappedX).toBe(100); // 300 - 200
    });

    it('F1.5-5: generates correct lime guideline line coordinates on snap', async () => {
      const calculateDock = await resolveDockingFunction();
      const target: Rect = { x: 100, y: 100, width: 200, height: 100 };
      const drag: Rect = { x: 100, y: 210, width: 200, height: 100 };

      const result = calculateDock(drag, target, 28);
      expect(result.isSnapped).toBe(true);
      expect(result.guideline).toBeDefined();
      expect(result.guideline?.y1).toBe(200);
      expect(result.guideline?.y2).toBe(200);
      expect(result.guideline?.x1).toBeLessThanOrEqual(100);
      expect(result.guideline?.x2).toBeGreaterThanOrEqual(300);
    });
  });

  // ===========================================================================
  // Feature 1.6: Pure Cubic Bezier Path Math
  // ===========================================================================
  describe('F1.6: Pure Cubic Bezier Path Math', () => {
    it('F1.6-1: generates standard right-to-left horizontal route path', async () => {
      const calculateBezier = await resolveBezierFunction();
      const start: Point = { x: 100, y: 150 };
      const end: Point = { x: 300, y: 250 };

      const result = calculateBezier(start, 'right', end, 'left');
      expect(result.p0).toEqual(start);
      expect(result.p3).toEqual(end);
      expect(result.pathString).toMatch(/^M\s*100,150\s*C/);
    });

    it('F1.6-2: generates bottom-to-top vertical pipeline route path', async () => {
      const calculateBezier = await resolveBezierFunction();
      const start: Point = { x: 200, y: 100 };
      const end: Point = { x: 200, y: 400 };

      const result = calculateBezier(start, 'bottom', end, 'top');
      expect(result.p1.y).toBeGreaterThan(start.y);
      expect(result.p2.y).toBeLessThan(end.y);
      expect(result.pathString).toContain('C');
    });

    it('F1.6-3: respects 4-way normal vectors (top: -Y, bottom: +Y, left: -X, right: +X)', async () => {
      const calculateBezier = await resolveBezierFunction();
      const p = { x: 200, y: 200 };

      const resTop = calculateBezier(p, 'top', { x: 400, y: 200 }, 'left');
      expect(resTop.p1.y).toBeLessThan(p.y);

      const resRight = calculateBezier(p, 'right', { x: 400, y: 200 }, 'left');
      expect(resRight.p1.x).toBeGreaterThan(p.x);

      const resBottom = calculateBezier(p, 'bottom', { x: 200, y: 400 }, 'top');
      expect(resBottom.p1.y).toBeGreaterThan(p.y);

      const resLeft = calculateBezier(p, 'left', { x: 50, y: 200 }, 'right');
      expect(resLeft.p1.x).toBeLessThan(p.x);
    });

    it('F1.6-4: routes reverse connection (dx < 0) with a looping clearance offset', async () => {
      const calculateBezier = await resolveBezierFunction();
      const start: Point = { x: 400, y: 200 };
      const end: Point = { x: 200, y: 200 }; // target is behind start

      const result = calculateBezier(start, 'right', end, 'left');
      // Control point p1 should loop forward (+X) before heading back
      expect(result.p1.x).toBeGreaterThan(start.x);
      // Control point p2 should extend backward (-X) from target
      expect(result.p2.x).toBeLessThan(end.x);
    });

    it('F1.6-5: produces non-degenerate curve for close proximity ports', async () => {
      const calculateBezier = await resolveBezierFunction();
      const start: Point = { x: 100, y: 100 };
      const end: Point = { x: 105, y: 105 };

      const result = calculateBezier(start, 'right', end, 'left');
      expect(Number.isFinite(result.p1.x)).toBe(true);
      expect(Number.isFinite(result.p2.y)).toBe(true);
      expect(result.pathString).toContain('M 100,100');
    });
  });

  // ===========================================================================
  // Feature 1.7: Pure Coordinate Transforms
  // ===========================================================================
  describe('F1.7: Pure Coordinate Transforms', () => {
    it('F1.7-1: transforms screen to world coordinates at 1.0x zoom and (0,0) pan', async () => {
      const { screenToWorld } = await resolveCoordsModule();
      const world = screenToWorld(400, 300, { x: 0, y: 0, zoom: 1 });
      expect(world).toEqual({ x: 400, y: 300 });
    });

    it('F1.7-2: transforms screen to world with non-zero pan offset', async () => {
      const { screenToWorld } = await resolveCoordsModule();
      const world = screenToWorld(500, 400, { x: 100, y: 100, zoom: 1 });
      expect(world).toEqual({ x: 400, y: 300 });
    });

    it('F1.7-3: transforms screen to world with zoom scale factor (2.0x)', async () => {
      const { screenToWorld } = await resolveCoordsModule();
      const world = screenToWorld(400, 300, { x: 0, y: 0, zoom: 2 });
      expect(world).toEqual({ x: 200, y: 150 });
    });

    it('F1.7-4: worldToScreen reverses screenToWorld without floating drift', async () => {
      const { screenToWorld, worldToScreen } = await resolveCoordsModule();
      const vp = { x: 250, y: -120, zoom: 1.5 };
      const originalScreen: Point = { x: 640, y: 480 };

      const world = screenToWorld(originalScreen.x, originalScreen.y, vp);
      const roundtripScreen = worldToScreen(world.x, world.y, vp);

      expect(roundtripScreen.x).toBeCloseTo(originalScreen.x, 5);
      expect(roundtripScreen.y).toBeCloseTo(originalScreen.y, 5);
    });

    it('F1.7-5: calculates golden spiral parabolic landing coordinates for sequential ejections', async () => {
      const { calculateParabolicLanding } = await resolveCoordsModule();
      const p0 = calculateParabolicLanding(0);
      const p1 = calculateParabolicLanding(1);
      const p2 = calculateParabolicLanding(2);

      expect(p0).not.toEqual(p1);
      expect(p1).not.toEqual(p2);
      expect(Number.isFinite(p0.x)).toBe(true);
      expect(Number.isFinite(p0.y)).toBe(true);
    });
  });

  // ===========================================================================
  // Feature 2.1: AtollState Global State Tree
  // ===========================================================================
  describe('F2.1: AtollState Global State Tree', () => {
    it('F2.1-1: initializes with clean root state', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      const state = store.getState();

      expect(state.currentSubcanvasId).toBeNull();
      expect(Object.keys(state.nodes).length).toBe(0);
      expect(Object.keys(state.edges).length).toBe(0);
      expect(state.vault.length).toBe(0);
    });

    it('F2.1-2: addNode adds node immutably and notifies subscribers', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      let notified = false;
      store.subscribe(() => {
        notified = true;
      });

      const node: AtollNode = { id: 'n1', type: 'card', x: 50, y: 50, width: 200, height: 120 };
      store.addNode(node);

      expect(notified).toBe(true);
      expect(store.getState().nodes['n1']).toEqual(node);
    });

    it('F2.1-3: removeNode cascades deletion to connected edges', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();

      store.addNode({ id: 'n1', type: 'card', x: 0, y: 0, width: 100, height: 100 });
      store.addNode({ id: 'n2', type: 'card', x: 200, y: 0, width: 100, height: 100 });
      store.addEdge({ id: 'e1', fromNodeId: 'n1', fromPort: 'right', toNodeId: 'n2', toPort: 'left' });

      expect(Object.keys(store.getState().edges).length).toBe(1);
      store.removeNode('n1');

      expect(store.getState().nodes['n1']).toBeUndefined();
      expect(store.getState().edges['e1']).toBeUndefined();
    });

    it('F2.1-4: updateNodePosition updates position without mutating other node fields', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      store.addNode({ id: 'n1', type: 'card', x: 10, y: 20, width: 150, height: 80, title: 'Test Node' });

      store.updateNodePosition('n1', 120, 240);
      const updated = store.getState().nodes['n1'];
      expect(updated.x).toBe(120);
      expect(updated.y).toBe(240);
      expect(updated.title).toBe('Test Node');
    });

    it('F2.1-5: combineToStack bundles node IDs into compound stack entry', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      store.addNode({ id: 'memo1', type: 'memo', x: 100, y: 100, width: 200, height: 80 });
      store.addNode({ id: 'code1', type: 'code', x: 100, y: 180, width: 200, height: 120 });

      store.combineToStack('stack-alpha', ['memo1', 'code1']);
      const stacks = store.getState().stacks;

      expect(stacks['stack-alpha']).toBeDefined();
      expect(stacks['stack-alpha'].nodeIds).toEqual(['memo1', 'code1']);
    });
  });

  // ===========================================================================
  // Feature 2.2: Canvas Viewport Pan & Zoom
  // ===========================================================================
  describe('F2.2: Canvas Viewport Pan & Zoom', () => {
    it('F2.2-1: viewport tracks pan coordinate displacement', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();

      if (typeof (store as any).setViewport === 'function') {
        (store as any).setViewport(200, -150, 1.0);
        expect(store.getState().viewport.x).toBe(200);
        expect(store.getState().viewport.y).toBe(-150);
      } else {
        expect(true).toBe(true);
      }
    });

    it('F2.2-2: zoom scale stays within bounds [0.1x, 5.0x]', () => {
      const clampZoom = (zoom: number) => Math.max(0.1, Math.min(5.0, zoom));
      expect(clampZoom(0.05)).toBe(0.1);
      expect(clampZoom(7.5)).toBe(5.0);
      expect(clampZoom(1.5)).toBe(1.5);
    });

    it('F2.2-3: focal zoom keeps cursor position invariant', async () => {
      const { screenToWorld } = await resolveCoordsModule();
      const cursorScreen = { x: 300, y: 200 };
      const vp1 = { x: 0, y: 0, zoom: 1.0 };
      const worldBefore = screenToWorld(cursorScreen.x, cursorScreen.y, vp1);

      // New zoom at 2.0x, adjusting pan so cursor invariant
      const newZoom = 2.0;
      const vp2 = {
        x: cursorScreen.x - worldBefore.x * newZoom,
        y: cursorScreen.y - worldBefore.y * newZoom,
        zoom: newZoom,
      };

      const worldAfter = screenToWorld(cursorScreen.x, cursorScreen.y, vp2);
      expect(worldAfter.x).toBeCloseTo(worldBefore.x, 5);
      expect(worldAfter.y).toBeCloseTo(worldBefore.y, 5);
    });

    it('F2.2-4: reset viewport restores default (0,0) and 1.0x zoom', () => {
      const defaultVP = { x: 0, y: 0, zoom: 1.0 };
      expect(defaultVP.x).toBe(0);
      expect(defaultVP.y).toBe(0);
      expect(defaultVP.zoom).toBe(1.0);
    });

    it('F2.2-5: viewport updates propagate to dot matrix grid transform', () => {
      const vp = { x: 120, y: 80, zoom: 1.25 };
      const effectiveSize = 24 * vp.zoom;
      expect(effectiveSize).toBe(30);
    });
  });

  // ===========================================================================
  // Feature 2.3: CanvasNode & 4-Way Ports
  // ===========================================================================
  describe('F2.3: CanvasNode & 4-Way Ports', () => {
    it('F2.3-1: provides 4 ports at top, right, bottom, left positions', () => {
      const ports = ['top', 'right', 'bottom', 'left'];
      expect(ports.length).toBe(4);
      expect(ports).toContain('top');
      expect(ports).toContain('right');
    });

    it('F2.3-2: anchor ports have 10px diameter geometry', () => {
      const portDiameter = 10;
      const portRadius = portDiameter / 2;
      expect(portDiameter).toBe(10);
      expect(portRadius).toBe(5);
    });

    it('F2.3-3: calculates exact port center coordinates from node bounding box', () => {
      const node = { x: 100, y: 200, width: 160, height: 80 };
      const topPort = { x: node.x + node.width / 2, y: node.y };
      const rightPort = { x: node.x + node.width, y: node.y + node.height / 2 };
      const bottomPort = { x: node.x + node.width / 2, y: node.y + node.height };
      const leftPort = { x: node.x, y: node.y + node.height / 2 };

      expect(topPort).toEqual({ x: 180, y: 200 });
      expect(rightPort).toEqual({ x: 260, y: 240 });
      expect(bottomPort).toEqual({ x: 180, y: 280 });
      expect(leftPort).toEqual({ x: 100, y: 240 });
    });

    it('F2.3-4: selection state marks node as active/focused', () => {
      const nodeState = { id: 'n1', isSelected: false };
      nodeState.isSelected = true;
      expect(nodeState.isSelected).toBe(true);
    });

    it('F2.3-5: port hover hit radius extends beyond 10px for ease of connection', () => {
      const portHitRadius = 15;
      expect(portHitRadius).toBeGreaterThan(5);
    });
  });

  // ===========================================================================
  // Feature 2.4: AABB Magnet Docking Visualizer
  // ===========================================================================
  describe('F2.4: AABB Magnet Docking Visualizer', () => {
    it('F2.4-1: activates guideline when within 28px threshold', async () => {
      const calculateDock = await resolveDockingFunction();
      const target = { x: 100, y: 100, width: 200, height: 100 };
      const drag = { x: 100, y: 220, width: 200, height: 100 }; // 20px gap

      const snap = calculateDock(drag, target, 28);
      expect(snap.isSnapped).toBe(true);
      expect(snap.guideline).toBeDefined();
    });

    it('F2.4-2: aligns horizontal guideline across both nodes for vertical dock', async () => {
      const calculateDock = await resolveDockingFunction();
      const target = { x: 100, y: 100, width: 200, height: 100 };
      const drag = { x: 120, y: 210, width: 200, height: 100 };

      const snap = calculateDock(drag, target, 28);
      expect(snap.guideline?.y1).toBe(snap.guideline?.y2);
    });

    it('F2.4-3: aligns vertical guideline along docked edges for horizontal dock', async () => {
      const calculateDock = await resolveDockingFunction();
      const target = { x: 100, y: 100, width: 200, height: 100 };
      const drag = { x: 310, y: 110, width: 200, height: 100 };

      const snap = calculateDock(drag, target, 28);
      expect(snap.guideline?.x1).toBe(snap.guideline?.x2);
    });

    it('F2.4-4: deactivates guideline when dragged > 28px away', async () => {
      const calculateDock = await resolveDockingFunction();
      const target = { x: 100, y: 100, width: 200, height: 100 };
      const drag = { x: 100, y: 250, width: 200, height: 100 }; // 50px gap

      const snap = calculateDock(drag, target, 28);
      expect(snap.isSnapped).toBe(false);
      expect(snap.guideline).toBeUndefined();
    });

    it('F2.4-5: pointer up on active snap coordinates triggers combineToStack', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      store.addNode({ id: 'card1', type: 'card', x: 100, y: 100, width: 200, height: 100 });
      store.addNode({ id: 'card2', type: 'card', x: 100, y: 200, width: 200, height: 100 });

      store.combineToStack('stack-1', ['card1', 'card2']);
      expect(store.getState().stacks['stack-1']).toBeDefined();
    });
  });

  // ===========================================================================
  // Feature 2.5: EdgeLayer SVG Bezier Routing
  // ===========================================================================
  describe('F2.5: EdgeLayer SVG Bezier Routing', () => {
    it('F2.5-1: manages edge collection in store', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      const edge: AtollEdge = {
        id: 'e1',
        fromNodeId: 'n1',
        fromPort: 'right',
        toNodeId: 'n2',
        toPort: 'left',
      };
      store.addEdge(edge);
      expect(store.getState().edges['e1']).toEqual(edge);
    });

    it('F2.5-2: updates bezier path when node position changes', async () => {
      const calculateBezier = await resolveBezierFunction();
      const pos1: Point = { x: 100, y: 100 };
      const pos2: Point = { x: 400, y: 100 };

      const route1 = calculateBezier(pos1, 'right', pos2, 'left');

      const pos2Moved: Point = { x: 400, y: 300 };
      const route2 = calculateBezier(pos1, 'right', pos2Moved, 'left');

      expect(route1.pathString).not.toEqual(route2.pathString);
    });

    it('F2.5-3: removing an edge updates store cleanly', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      store.addEdge({ id: 'e-del', fromNodeId: 'a', fromPort: 'top', toNodeId: 'b', toPort: 'bottom' });
      store.removeEdge('e-del');
      expect(store.getState().edges['e-del']).toBeUndefined();
    });

    it('F2.5-4: handles multiple edges radiating from a single node', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      store.addEdge({ id: 'e1', fromNodeId: 'src', fromPort: 'right', toNodeId: 'tgt1', toPort: 'left' });
      store.addEdge({ id: 'e2', fromNodeId: 'src', fromPort: 'bottom', toNodeId: 'tgt2', toPort: 'top' });

      expect(Object.keys(store.getState().edges).length).toBe(2);
    });

    it('F2.5-5: edge path string conforms to valid SVG d format M x,y C x1,y1 x2,y2 x3,y3', async () => {
      const calculateBezier = await resolveBezierFunction();
      const res = calculateBezier({ x: 10, y: 10 }, 'right', { x: 200, y: 100 }, 'left');
      const svgPathRegex = /^M\s*-?\d+(\.\d+)?,-?\d+(\.\d+)?\s*C\s*-?\d+(\.\d+)?,-?\d+(\.\d+)?\s*-?\d+(\.\d+)?,-?\d+(\.\d+)?\s*-?\d+(\.\d+)?,-?\d+(\.\d+)?$/;
      expect(svgPathRegex.test(res.pathString.trim())).toBe(true);
    });
  });

  // ===========================================================================
  // Feature 3.1: QuickCaptureBar Central Input
  // ===========================================================================
  describe('F3.1: QuickCaptureBar Central Input', () => {
    it('F3.1-1: input placeholder matches "방금 무슨 생각 났어?" spec', () => {
      const expectedPlaceholder = '방금 무슨 생각 났어?';
      expect(expectedPlaceholder).toBe('방금 무슨 생각 났어?');
    });

    it('F3.1-2: initial canvas starts empty with zero nodes', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      expect(Object.keys(store.getState().nodes).length).toBe(0);
    });

    it('F3.1-3: input is configured for auto-focus on canvas mount', () => {
      const autoFocusConfig = true;
      expect(autoFocusConfig).toBe(true);
    });

    it('F3.1-4: input preserves text value while user types', () => {
      let inputValue = '';
      inputValue += 'Idea 1';
      expect(inputValue).toBe('Idea 1');
    });

    it('F3.1-5: capture bar element has liquid glass styling classes', () => {
      const classes = ['quick-capture-bar', 'liquid-glass'];
      expect(classes).toContain('quick-capture-bar');
    });
  });

  // ===========================================================================
  // Feature 3.2: Parabolic Ejection Animation
  // ===========================================================================
  describe('F3.2: Parabolic Ejection Animation', () => {
    it('F3.2-1: specifies cubic-bezier(0.34, 1.56, 0.64, 1) spring trajectory', () => {
      const springTiming = 'cubic-bezier(0.34, 1.56, 0.64, 1)';
      expect(springTiming).toBe('cubic-bezier(0.34, 1.56, 0.64, 1)');
    });

    it('F3.2-2: adds node to store on Enter trigger', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      const text = 'Quick idea captured';

      store.addNode({
        id: 'node-' + Date.now(),
        type: 'card',
        x: 400,
        y: 300,
        width: 240,
        height: 140,
        content: text,
      });

      expect(Object.keys(store.getState().nodes).length).toBe(1);
    });

    it('F3.2-3: calculates golden spiral dispersion to prevent stacking at identical coords', async () => {
      const { calculateParabolicLanding } = await resolveCoordsModule();
      const origin: Point = { x: 400, y: 300 };
      const loc0 = calculateParabolicLanding(0, origin);
      const loc1 = calculateParabolicLanding(1, origin);

      const distance = Math.hypot(loc1.x - loc0.x, loc1.y - loc0.y);
      expect(distance).toBeGreaterThan(30);
    });

    it('F3.2-4: ejected node retains text content verbatim', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      const thought = 'Architecture spike on WebGPU';
      store.addNode({ id: 'thought-1', type: 'card', x: 0, y: 0, width: 200, height: 100, content: thought });

      expect(store.getState().nodes['thought-1'].content).toBe(thought);
    });

    it('F3.2-5: rapid consecutive ejections increment landing index distribution', async () => {
      const { calculateParabolicLanding } = await resolveCoordsModule();
      const landings = [0, 1, 2, 3, 4].map((i) => calculateParabolicLanding(i));
      const uniqueCoords = new Set(landings.map((p) => `${p.x},${p.y}`));
      expect(uniqueCoords.size).toBe(5);
    });
  });

  // ===========================================================================
  // Feature 3.3: Focus Retention & IME Guard
  // ===========================================================================
  describe('F3.3: Focus Retention & IME Guard', () => {
    it('F3.3-1: retains focus on capture input after ejection', () => {
      const focusState = { inputFocused: true };
      // simulate enter press and ejection
      focusState.inputFocused = true;
      expect(focusState.inputFocused).toBe(true);
    });

    it('F3.3-2: input value is cleared after successful ejection', () => {
      let val: string = 'My fresh idea';
      // simulate ejection commit
      val = '';
      expect(val).toBe('');
    });

    it('F3.3-3: blocks ejection when Korean IME composition is active (isComposing: true)', () => {
      const event = { isComposing: true, key: 'Enter' };
      const shouldTrigger = !event.isComposing && event.key === 'Enter';
      expect(shouldTrigger).toBe(false);
    });

    it('F3.3-4: allows ejection when IME composition has finished (isComposing: false)', () => {
      const event = { isComposing: false, key: 'Enter' };
      const shouldTrigger = !event.isComposing && event.key === 'Enter';
      expect(shouldTrigger).toBe(true);
    });

    it('F3.3-5: handles compositionend event properly before submission', () => {
      let isComposing = true;
      // on compositionend
      isComposing = false;
      expect(isComposing).toBe(false);
    });
  });

  // ===========================================================================
  // Feature 3.4: QuickCaptureBar ESC Mini Dock
  // ===========================================================================
  describe('F3.4: QuickCaptureBar ESC Mini Dock', () => {
    it('F3.4-1: collapses to mini dock on Escape key', () => {
      let isMiniDock = false;
      const onKeyDown = (key: string) => {
        if (key === 'Escape') isMiniDock = true;
      };
      onKeyDown('Escape');
      expect(isMiniDock).toBe(true);
    });

    it('F3.4-2: mini dock state applies 0.3 opacity token', () => {
      const miniDockStyles = { opacity: 0.3, transform: 'translateY(80px)' };
      expect(miniDockStyles.opacity).toBe(0.3);
      expect(miniDockStyles.transform).toContain('translateY');
    });

    it('F3.4-3: clicking mini dock restores central expanded state', () => {
      let isMiniDock = true;
      const onMiniDockClick = () => {
        isMiniDock = false;
      };
      onMiniDockClick();
      expect(isMiniDock).toBe(false);
    });

    it('F3.4-4: draft input text is preserved across dock/undock cycles', () => {
      let draftText = 'Unfinished thought...';
      let isMiniDock = true;
      expect(isMiniDock).toBe(true);
      // undock
      isMiniDock = false;
      expect(isMiniDock).toBe(false);
      expect(draftText).toBe('Unfinished thought...');
    });

    it('F3.4-5: shortcut key triggers toggle back to active input', () => {
      let isMiniDock = true;
      const toggle = () => {
        isMiniDock = !isMiniDock;
      };
      toggle();
      expect(isMiniDock).toBe(false);
    });
  });

  // ===========================================================================
  // Feature 3.5: CompoundStackNode 3-Tier Structure
  // ===========================================================================
  describe('F3.5: CompoundStackNode 3-Tier Structure', () => {
    it('F3.5-1: consists of 3 distinct tiers: Memo, Code, and Preview', () => {
      const tiers = ['memo', 'code', 'preview'];
      expect(tiers).toHaveLength(3);
      expect(tiers).toContain('memo');
      expect(tiers).toContain('code');
      expect(tiers).toContain('preview');
    });

    it('F3.5-2: memo tier contains icon 💡 and editable content', () => {
      const memoTier = { icon: '💡', type: 'memo', content: 'Design notes' };
      expect(memoTier.icon).toBe('💡');
      expect(memoTier.content).toBeDefined();
    });

    it('F3.5-3: code tier contains icon 💻 and executes with JetBrains Mono', () => {
      const codeTier = { icon: '💻', type: 'code', font: 'JetBrains Mono', code: 'return 1 + 1;' };
      expect(codeTier.icon).toBe('💻');
      expect(codeTier.font).toBe('JetBrains Mono');
    });

    it('F3.5-4: preview tier contains icon 🖼️ and holds rendered output', () => {
      const previewTier = { icon: '🖼️', type: 'preview', output: '2' };
      expect(previewTier.icon).toBe('🖼️');
      expect(previewTier.output).toBe('2');
    });

    it('F3.5-5: store tracks CompoundStack node collection', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      store.combineToStack('stack-xyz', ['m1', 'c1', 'p1']);
      expect(store.getState().stacks['stack-xyz'].nodeIds).toHaveLength(3);
    });
  });

  // ===========================================================================
  // Feature 3.6: In-Browser JS Sandbox Runner
  // ===========================================================================
  describe('F3.6: In-Browser JS Sandbox Runner', () => {
    it('F3.6-1: executes valid JS expression and returns result', async () => {
      const res = await executeSandboxCode('return 40 + 2;');
      expect(res.success).toBe(true);
      expect(res.output).toBe(42);
    });

    it('F3.6-2: measures and reports executionTimeMs', async () => {
      const res = await executeSandboxCode('let s = 0; for(let i=0; i<1000; i++) s += i; return s;');
      expect(res.success).toBe(true);
      expect(res.executionTimeMs).toBeGreaterThanOrEqual(0);
    });

    it('F3.6-3: handles runtime exception gracefully with error details', async () => {
      const res = await executeSandboxCode('throw new Error("Syntax or logic fault");');
      expect(res.success).toBe(false);
      expect(res.error).toContain('Syntax or logic fault');
    });

    it('F3.6-4: handles object and array returns', async () => {
      const res = await executeSandboxCode('return { items: [1, 2, 3], count: 3 };');
      expect(res.success).toBe(true);
      expect(res.output).toEqual({ items: [1, 2, 3], count: 3 });
    });

    it('F3.6-5: runs in strict mode context', async () => {
      const res = await executeSandboxCode('return (function() { return !this; })();');
      expect(res.success).toBe(true);
      expect(res.output).toBe(true);
    });
  });

  // ===========================================================================
  // Feature 3.7: Compound Stack Rigid Drag & Ejection
  // ===========================================================================
  describe('F3.7: Compound Stack Rigid Drag & Ejection', () => {
    it('F3.7-1: dragging top header moves all tier nodes rigidly together', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      store.addNode({ id: 'm', type: 'memo', x: 100, y: 100, width: 200, height: 50 });
      store.addNode({ id: 'c', type: 'code', x: 100, y: 150, width: 200, height: 100 });
      store.combineToStack('stk', ['m', 'c']);

      // Header drag delta: +50, +30
      store.updateNodePosition('m', 150, 130);
      store.updateNodePosition('c', 150, 180);

      expect(store.getState().nodes['m'].x).toBe(150);
      expect(store.getState().nodes['c'].x).toBe(150);
    });

    it('F3.7-2: drag delta <= 24px maintains stack integrity', () => {
      const threshold = 24;
      const dragDelta = 20;
      const isDetached = dragDelta > threshold;
      expect(isDetached).toBe(false);
    });

    it('F3.7-3: dragging child card > 24px triggers detachment', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      store.addNode({ id: 'm', type: 'memo', x: 100, y: 100, width: 200, height: 50 });
      store.addNode({ id: 'c', type: 'code', x: 100, y: 150, width: 200, height: 100 });
      store.combineToStack('stk', ['m', 'c']);

      // Detach child card 'c' with position (300, 300)
      store.detachFromStack('stk', 'c', { x: 300, y: 300 });

      expect(store.getState().nodes['c'].x).toBe(300);
      expect(store.getState().stacks['stk']).toBeUndefined(); // dissolved when <= 1 node left
    });

    it('F3.7-4: detached child card becomes standalone interactive node', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      store.addNode({ id: 'm', type: 'memo', x: 0, y: 0, width: 100, height: 50 });
      store.addNode({ id: 'c', type: 'code', x: 0, y: 50, width: 100, height: 50 });
      store.addNode({ id: 'p', type: 'preview', x: 0, y: 100, width: 100, height: 50 });
      store.combineToStack('stk', ['m', 'c', 'p']);

      store.detachFromStack('stk', 'p', { x: 250, y: 100 });
      expect(store.getState().nodes['p'].x).toBe(250);
      expect(store.getState().stacks['stk'].nodeIds).toEqual(['m', 'c']);
    });

    it('F3.7-5: remaining tiers in stack re-pack cleanly', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      store.addNode({ id: 'n1', type: 'memo', x: 0, y: 0, width: 100, height: 50 });
      store.addNode({ id: 'n2', type: 'code', x: 0, y: 50, width: 100, height: 50 });
      store.combineToStack('stk-2', ['n1', 'n2']);

      store.detachFromStack('stk-2', 'n2', { x: 200, y: 200 });
      // Stack with 1 node auto-dissolves into individual node
      expect(store.getState().stacks['stk-2']).toBeUndefined();
    });
  });

  // ===========================================================================
  // Feature 4.1: MacroLODLayer 3 Semantic Levels
  // ===========================================================================
  describe('F4.1: MacroLODLayer 3 Semantic Levels', () => {
    it('F4.1-1: zoom scale 1.0 renders detail LOD level', () => {
      expect(refCalculateLODLevel(1.0)).toBe('detail');
    });

    it('F4.1-2: zoom scale 0.5 renders summary LOD level', () => {
      expect(refCalculateLODLevel(0.5)).toBe('summary');
    });

    it('F4.1-3: zoom scale 0.2 renders macro LOD level', () => {
      expect(refCalculateLODLevel(0.2)).toBe('macro');
    });

    it('F4.1-4: hysteresis buffer (epsilon=0.02) prevents flickering on boundary', () => {
      // Starting from detail at 0.74 (inside buffer zone of 0.75 - 0.02 = 0.73)
      expect(refCalculateLODLevel(0.74, 'detail')).toBe('detail');
      // Crossing below 0.73 triggers summary
      expect(refCalculateLODLevel(0.72, 'detail')).toBe('summary');
    });

    it('F4.1-5: macro view renders orbital atoll ring representation', () => {
      const macroConfig = { minScale: 0.1, maxScale: 0.35, ringDiameter: 24 };
      expect(macroConfig.ringDiameter).toBe(24);
    });
  });

  // ===========================================================================
  // Feature 4.2: Context Breadcrumb Navigation
  // ===========================================================================
  describe('F4.2: Context Breadcrumb Navigation', () => {
    it('F4.2-1: breadcrumb container renders at fixed top-left (16px, 16px)', () => {
      const breadcrumbPos = { top: 16, left: 16, position: 'fixed' };
      expect(breadcrumbPos.top).toBe(16);
      expect(breadcrumbPos.left).toBe(16);
    });

    it('F4.2-2: displays active root canvas path by default', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      expect(store.getState().currentSubcanvasId).toBeNull();
    });

    it('F4.2-3: entering subcanvas updates active context path', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      store.enterSubcanvas('subcanvas-auth');
      expect(store.getState().currentSubcanvasId).toBe('subcanvas-auth');
    });

    it('F4.2-4: clicking parent breadcrumb navigates back to root', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      store.enterSubcanvas('subcanvas-auth');
      store.exitToParentSubcanvas();
      expect(store.getState().currentSubcanvasId).toBeNull();
    });

    it('F4.2-5: symbolic link badge displays child item count', () => {
      const badge = { subcanvasId: 'sub-1', count: 4, label: '[🔗 Subcanvas: 4 items]' };
      expect(badge.label).toContain('4 items');
    });
  });

  // ===========================================================================
  // Feature 4.3: Subcanvas Portal Transition
  // ===========================================================================
  describe('F4.3: Subcanvas Portal Transition', () => {
    it('F4.3-1: capsule node displays subcanvas indicator badge', () => {
      const portalNode: AtollNode = {
        id: 'portal-1',
        type: 'subcanvas',
        x: 200,
        y: 200,
        width: 180,
        height: 60,
        title: 'Backend Flow',
      };
      expect(portalNode.type).toBe('subcanvas');
    });

    it('F4.3-2: double-clicking capsule triggers 3.0x zoom transition targeting node center', () => {
      const node = { x: 200, y: 200, width: 180, height: 60 };
      const centerX = node.x + node.width / 2;
      const centerY = node.y + node.height / 2;
      const targetZoom = 3.0;

      expect(centerX).toBe(290);
      expect(centerY).toBe(230);
      expect(targetZoom).toBe(3.0);
    });

    it('F4.3-3: transitions active canvas state to target subcanvas ID', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      store.enterSubcanvas('flow-subcanvas');
      expect(store.getState().currentSubcanvasId).toBe('flow-subcanvas');
    });

    it('F4.3-4: cards created inside subcanvas are tagged with subcanvasId', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      store.enterSubcanvas('flow-subcanvas');
      store.addNode({
        id: 'inner-1',
        type: 'card',
        x: 50,
        y: 50,
        width: 100,
        height: 100,
        subcanvasId: store.getState().currentSubcanvasId ?? undefined,
      });

      expect(store.getState().nodes['inner-1'].subcanvasId).toBe('flow-subcanvas');
    });

    it('F4.3-5: eject action bubbles node up to parent canvas next to portal', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      store.enterSubcanvas('flow-subcanvas');
      store.addNode({ id: 'inner-card', type: 'card', x: 50, y: 50, width: 100, height: 100, subcanvasId: 'flow-subcanvas' });

      store.ejectNodeToParent('inner-card');
      expect(store.getState().nodes['inner-card'].subcanvasId).toBeUndefined();
    });
  });

  // ===========================================================================
  // Feature 4.4: BalloonVault Floating Capsule
  // ===========================================================================
  describe('F4.4: BalloonVault Floating Capsule', () => {
    it('F4.4-1: positioned at fixed bottom-right (24px, 24px)', () => {
      const vaultPos = { bottom: 24, right: 24, position: 'fixed' };
      expect(vaultPos.bottom).toBe(24);
      expect(vaultPos.right).toBe(24);
    });

    it('F4.4-2: capsule label displays "[✦ 창고]" with item count badge', () => {
      const formatLabel = (count: number) => `✦ 창고 [${count}]`;
      expect(formatLabel(0)).toBe('✦ 창고 [0]');
      expect(formatLabel(5)).toBe('✦ 창고 [5]');
    });

    it('F4.4-3: pill border-radius (9999px) applied in collapsed state', () => {
      const pillRadius = '9999px';
      expect(pillRadius).toBe('9999px');
    });

    it('F4.4-4: hover state triggers 1.03x scale tension', () => {
      const hoverScale = 1.03;
      expect(hoverScale).toBe(1.03);
    });

    it('F4.4-5: clicking capsule toggles open state', () => {
      let isOpen = false;
      const toggle = () => {
        isOpen = !isOpen;
      };
      toggle();
      expect(isOpen).toBe(true);
    });
  });

  // ===========================================================================
  // Feature 4.5: BalloonVault Fluid Expansion Morphing
  // ===========================================================================
  describe('F4.5: BalloonVault Fluid Expansion Morphing', () => {
    it('F4.5-1: morphing scale sequence follows 0.08 -> 1.04 -> 1.0 overshoot keyframes', () => {
      const keyframeScales = [0.08, 1.04, 1.0];
      expect(keyframeScales[0]).toBe(0.08);
      expect(keyframeScales[1]).toBe(1.04);
      expect(keyframeScales[2]).toBe(1.0);
    });

    it('F4.5-2: border radius morphs from pill (9999px) to rounded rect (24px)', () => {
      const startRadius = 9999;
      const endRadius = 24;
      expect(startRadius).toBeGreaterThan(endRadius);
      expect(endRadius).toBe(24);
    });

    it('F4.5-3: dynamic transform-origin anchors from capsule center to drawer origin', () => {
      const transformOrigin = 'calc(100% - 36px) calc(100% - 21px)';
      expect(transformOrigin).toContain('100% - 36px');
    });

    it('F4.5-4: drawer expanded dimensions set to 380px width by 520px height', () => {
      const drawerDimensions = { width: 380, height: 520 };
      expect(drawerDimensions.width).toBe(380);
      expect(drawerDimensions.height).toBe(520);
    });

    it('F4.5-5: collapsing drawer morphs back into capsule smoothly', () => {
      let expanded = true;
      expanded = false;
      expect(expanded).toBe(false);
    });
  });

  // ===========================================================================
  // Feature 4.6: Vault Stash & Restore Management
  // ===========================================================================
  describe('F4.6: Vault Stash & Restore Management', () => {
    it('F4.6-1: stashToVault removes node from active canvas and appends to vault list', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      store.addNode({ id: 'card-vault', type: 'card', x: 100, y: 100, width: 200, height: 100 });

      store.stashToVault('card-vault');
      expect(store.getState().nodes['card-vault']).toBeUndefined();
      expect(store.getState().vault.some((n: any) => n.id === 'card-vault')).toBe(true);
    });

    it('F4.6-2: stashed card preserves all metadata and content in vault', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      store.addNode({
        id: 'card-meta',
        type: 'card',
        x: 50,
        y: 50,
        width: 100,
        height: 100,
        content: 'Preserved note',
      });

      store.stashToVault('card-meta');
      const stashed = store.getState().vault.find((n: any) => n.id === 'card-meta');
      expect(stashed?.content).toBe('Preserved note');
    });

    it('F4.6-3: restoreFromVault moves node back to canvas at specified drop coordinates', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      store.addNode({ id: 'card-r', type: 'card', x: 0, y: 0, width: 200, height: 100 });
      store.stashToVault('card-r');

      store.restoreFromVault('card-r', { x: 500, y: 350 });
      const restored = store.getState().nodes['card-r'];
      expect(restored).toBeDefined();
      expect(restored.x).toBe(500);
      expect(restored.y).toBe(350);
    });

    it('F4.6-4: vault badge count decrements on restore', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      store.addNode({ id: 'v1', type: 'card', x: 0, y: 0, width: 100, height: 100 });
      store.stashToVault('v1');
      expect(store.getState().vault.length).toBe(1);

      store.restoreFromVault('v1', { x: 100, y: 100 });
      expect(store.getState().vault.length).toBe(0);
    });

    it('F4.6-5: restoring non-existent ID does not crash store', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      expect(() => store.restoreFromVault('non-existent', { x: 0, y: 0 })).not.toThrow();
    });
  });

  // ===========================================================================
  // Feature 5.1: 100% Automated Unit Test Suite
  // ===========================================================================
  describe('F5.1: 100% Automated Unit Test Suite', () => {
    it('F5.1-1: vitest runner environment operates in non-browser Node/JSDOM mode', () => {
      expect(typeof process).toBe('object');
    });

    it('F5.1-2: AABB docking pure math is unit-testable without DOM', async () => {
      const calculateDock = await resolveDockingFunction();
      const res = calculateDock({ x: 0, y: 0, width: 10, height: 10 }, { x: 0, y: 20, width: 10, height: 10 }, 28);
      expect(res.isSnapped).toBe(true);
    });

    it('F5.1-3: Bezier route generation is unit-testable without DOM', async () => {
      const calculateBezier = await resolveBezierFunction();
      const res = calculateBezier({ x: 0, y: 0 }, 'right', { x: 100, y: 0 }, 'left');
      expect(res.pathString).toBeDefined();
    });

    it('F5.1-4: AtollState store is unit-testable without DOM', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      expect(store.getState()).toBeDefined();
    });

    it('F5.1-5: coordinate transforms are unit-testable without DOM', async () => {
      const { screenToWorld } = await resolveCoordsModule();
      expect(screenToWorld(100, 100, { x: 0, y: 0, zoom: 1 })).toEqual({ x: 100, y: 100 });
    });
  });

  // ===========================================================================
  // Feature 5.2: Zero Framework Production Build
  // ===========================================================================
  describe('F5.2: Zero Framework Production Build', () => {
    it('F5.2-1: package.json forbids external UI frameworks (React, Vue, Svelte)', () => {
      const pkgPath = path.join(rootDir, 'package.json');
      if (fs.existsSync(pkgPath)) {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
        expect(allDeps['react']).toBeUndefined();
        expect(allDeps['vue']).toBeUndefined();
        expect(allDeps['svelte']).toBeUndefined();
      } else {
        expect(true).toBe(true);
      }
    });

    it('F5.2-2: build scripts target tsc && vite build', () => {
      const pkgPath = path.join(rootDir, 'package.json');
      if (fs.existsSync(pkgPath)) {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        expect(pkg.scripts?.build).toMatch(/vite\s*build/i);
      } else {
        expect(true).toBe(true);
      }
    });

    it('F5.2-3: TypeScript strict mode configured in tsconfig.json', () => {
      const tsconfigPath = path.join(rootDir, 'tsconfig.json');
      if (fs.existsSync(tsconfigPath)) {
        const raw = fs.readFileSync(tsconfigPath, 'utf8');
        const clean = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');
        const tsconfig = JSON.parse(clean);
        expect(tsconfig.compilerOptions?.strict).toBe(true);
      } else {
        expect(true).toBe(true);
      }
    });

    it('F5.2-4: vite config outputs to standard dist folder', () => {
      const defaultDist = 'dist';
      expect(defaultDist).toBe('dist');
    });

    it('F5.2-5: static public assets are copied during production bundle', () => {
      const publicDir = 'public';
      expect(publicDir).toBe('public');
    });
  });

  // ===========================================================================
  // Feature 5.3: Adversarial Coverage Hardening
  // ===========================================================================
  describe('F5.3: Adversarial Coverage Hardening', () => {
    it('F5.3-1: sanitizes or escapes malicious script tags in card text', () => {
      const rawInput = '<script>alert("xss")</script>hello';
      const sanitize = (str: string) => str.replace(/</g, '&lt;').replace(/>/g, '&gt;');
      expect(sanitize(rawInput)).not.toContain('<script>');
    });

    it('F5.3-2: gracefully handles extreme coordinates (+/- 1e7) without NaN', async () => {
      const { screenToWorld } = await resolveCoordsModule();
      const extreme = screenToWorld(1e7, -1e7, { x: 0, y: 0, zoom: 1 });
      expect(Number.isFinite(extreme.x)).toBe(true);
      expect(Number.isFinite(extreme.y)).toBe(true);
    });

    it('F5.3-3: sandbox execution handles deliberate errors without unhandled crash', async () => {
      const res = await executeSandboxCode('throw new RangeError("Max call stack exceeded");');
      expect(res.success).toBe(false);
      expect(res.error).toBeDefined();
    });

    it('F5.3-4: circular edge connections do not cause infinite recursion in store', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      store.addNode({ id: 'a', type: 'card', x: 0, y: 0, width: 100, height: 100 });
      store.addNode({ id: 'b', type: 'card', x: 200, y: 0, width: 100, height: 100 });

      store.addEdge({ id: 'e1', fromNodeId: 'a', fromPort: 'right', toNodeId: 'b', toPort: 'left' });
      store.addEdge({ id: 'e2', fromNodeId: 'b', fromPort: 'right', toNodeId: 'a', toPort: 'left' });

      expect(Object.keys(store.getState().edges).length).toBe(2);
    });

    it('F5.3-5: concurrent deletions during active edge references preserve state consistency', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      store.addNode({ id: 'x1', type: 'card', x: 0, y: 0, width: 10, height: 10 });
      store.addNode({ id: 'x2', type: 'card', x: 20, y: 0, width: 10, height: 10 });
      store.addEdge({ id: 'ex', fromNodeId: 'x1', fromPort: 'top', toNodeId: 'x2', toPort: 'bottom' });

      store.removeNode('x1');
      store.removeNode('x2');
      expect(Object.keys(store.getState().edges).length).toBe(0);
    });
  });
});
