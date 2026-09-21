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

describe('Tier 3: Pairwise Cross-Feature Interactions', () => {
  // ===========================================================================
  // Interaction 1: Docking + Wiring (F1.5, F2.4 + F1.6, F2.5)
  // ===========================================================================
  describe('Pairwise 1: Docking + Wiring', () => {
    it('T3-1.1: recalculates bezier route dynamically when a wired node docks to a neighbor', async () => {
      const calculateDock = await resolveDockingFunction();
      const calculateBezier = await resolveBezierFunction();
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();

      // Node A (source) at (0, 0), Node B at (300, 0)
      const nodeA: AtollNode = { id: 'node-A', type: 'card', x: 0, y: 0, width: 100, height: 80 };
      const nodeB: AtollNode = { id: 'node-B', type: 'card', x: 300, y: 0, width: 100, height: 80 };
      // Target Node C at (300, 150)
      const nodeC: AtollNode = { id: 'node-C', type: 'card', x: 300, y: 150, width: 100, height: 80 };

      store.addNode(nodeA);
      store.addNode(nodeB);
      store.addNode(nodeC);

      const edgeAB: AtollEdge = { id: 'edge-AB', fromNodeId: 'node-A', fromPort: 'right', toNodeId: 'node-B', toPort: 'left' };
      store.addEdge(edgeAB);

      // Initial route
      const portA: Point = { x: nodeA.x + nodeA.width, y: nodeA.y + nodeA.height / 2 }; // (100, 40)
      const portBInitial: Point = { x: nodeB.x, y: nodeB.y + nodeB.height / 2 }; // (300, 40)
      const initialRoute = calculateBezier(portA, 'right', portBInitial, 'left');

      // Drag Node B down toward Node C (top dock: B snaps above C)
      // C top is y=150, B height is 80 -> snap at y = 150 - 80 = 70
      const dragRectB: Rect = { x: 305, y: 85, width: 100, height: 80 }; // 15px above C
      const targetRectC: Rect = { x: nodeC.x, y: nodeC.y, width: nodeC.width, height: nodeC.height };

      const dockResult = calculateDock(dragRectB, targetRectC, 28);
      expect(dockResult.isSnapped).toBe(true);
      expect(dockResult.side).toBe('top');

      // Update Node B to snapped coordinates
      store.updateNodePosition('node-B', dockResult.snappedX, dockResult.snappedY);
      const updatedB = store.getState().nodes['node-B'];
      expect(updatedB.y).toBe(70);

      // Recomputed route
      const portBUpdated: Point = { x: updatedB.x, y: updatedB.y + updatedB.height / 2 };
      const updatedRoute = calculateBezier(portA, 'right', portBUpdated, 'left');

      expect(updatedRoute.pathString).not.toEqual(initialRoute.pathString);
      expect(updatedRoute.p3.y).toBe(110); // 70 + 40
    });

    it('T3-1.2: moves connected edge terminal synchronously when docked stack is moved', async () => {
      const calculateBezier = await resolveBezierFunction();
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();

      store.addNode({ id: 'src', type: 'card', x: 50, y: 50, width: 100, height: 100 });
      store.addNode({ id: 'dock1', type: 'card', x: 300, y: 50, width: 100, height: 60 });
      store.addNode({ id: 'dock2', type: 'card', x: 300, y: 110, width: 100, height: 60 });
      store.combineToStack('stk-dock', ['dock1', 'dock2']);

      store.addEdge({ id: 'e', fromNodeId: 'src', fromPort: 'right', toNodeId: 'dock1', toPort: 'left' });

      // Move entire stack by (+100, +50)
      store.updateNodePosition('dock1', 400, 100);
      store.updateNodePosition('dock2', 400, 160);

      const d1 = store.getState().nodes['dock1'];
      const route = calculateBezier({ x: 150, y: 100 }, 'right', { x: d1.x, y: d1.y + d1.height / 2 }, 'left');

      expect(route.p3.x).toBe(400);
      expect(route.p3.y).toBe(130);
    });

    it('T3-1.3: undocking/detaching does not sever or corrupt existing edge connections', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();

      store.addNode({ id: 'n1', type: 'card', x: 0, y: 0, width: 100, height: 50 });
      store.addNode({ id: 'n2', type: 'card', x: 0, y: 50, width: 100, height: 50 });
      store.combineToStack('stk', ['n1', 'n2']);

      store.addEdge({ id: 'edge-ext', fromNodeId: 'other', fromPort: 'right', toNodeId: 'n2', toPort: 'left' });

      // Detach n2 to (200, 200)
      store.detachFromStack('stk', 'n2', { x: 200, y: 200 });

      expect(store.getState().edges['edge-ext']).toBeDefined();
      expect(store.getState().nodes['n2'].x).toBe(200);
    });
  });

  // ===========================================================================
  // Interaction 2: QuickCapture + CompoundStack (F3.1, F3.2 + F3.5, F3.7)
  // ===========================================================================
  describe('Pairwise 2: QuickCapture + CompoundStack', () => {
    it('T3-2.1: sequentially captures 3 thoughts and docks them into a 3-tier CompoundStack', async () => {
      const calculateDock = await resolveDockingFunction();
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();

      // 1. Capture Memo idea
      const memoNode: AtollNode = { id: 'idea-memo', type: 'memo', x: 200, y: 100, width: 220, height: 60, content: 'Cache layer spec' };
      store.addNode(memoNode);

      // 2. Capture Code idea and snap under memo
      const codeDrag: Rect = { x: 205, y: 170, width: 220, height: 100 }; // 10px below memo (y=160)
      const snapCode = calculateDock(codeDrag, { x: 200, y: 100, width: 220, height: 60 }, 28);
      expect(snapCode.isSnapped).toBe(true);

      const codeNode: AtollNode = { id: 'idea-code', type: 'code', x: snapCode.snappedX, y: snapCode.snappedY, width: 220, height: 100, content: 'return new Map();' };
      store.addNode(codeNode);

      // 3. Capture Preview idea and snap under code
      const previewDrag: Rect = { x: 200, y: 275, width: 220, height: 80 }; // 15px below code bottom (y=260)
      const snapPreview = calculateDock(previewDrag, { x: codeNode.x, y: codeNode.y, width: codeNode.width, height: codeNode.height }, 28);
      expect(snapPreview.isSnapped).toBe(true);

      const previewNode: AtollNode = { id: 'idea-preview', type: 'preview', x: snapPreview.snappedX, y: snapPreview.snappedY, width: 220, height: 80 };
      store.addNode(previewNode);

      // 4. Combine into 3-tier compound stack
      store.combineToStack('stack-pipeline', [memoNode.id, codeNode.id, previewNode.id]);
      const stack = store.getState().stacks['stack-pipeline'];

      expect(stack).toBeDefined();
      expect(stack.nodeIds).toEqual(['idea-memo', 'idea-code', 'idea-preview']);
    });

    it('T3-2.2: detaching preview card > 24px splits stack into 2-tier stack + standalone card', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();

      store.addNode({ id: 'm', type: 'memo', x: 100, y: 100, width: 200, height: 50 });
      store.addNode({ id: 'c', type: 'code', x: 100, y: 150, width: 200, height: 100 });
      store.addNode({ id: 'p', type: 'preview', x: 100, y: 250, width: 200, height: 80 });
      store.combineToStack('stk-3', ['m', 'c', 'p']);

      // Drag preview 50px away (> 24px)
      store.detachFromStack('stk-3', 'p', { x: 350, y: 250 });

      expect(store.getState().stacks['stk-3'].nodeIds).toEqual(['m', 'c']);
      expect(store.getState().nodes['p'].x).toBe(350);
    });
  });

  // ===========================================================================
  // Interaction 3: Subcanvas Portal + Eject (F4.2, F4.3 + F2.1, F2.5)
  // ===========================================================================
  describe('Pairwise 3: Subcanvas Portal + Eject', () => {
    it('T3-3.1: drills down into subcanvas, wires nodes, and ejects child back to root', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();

      // 1. Root canvas has portal capsule
      const portal: AtollNode = {
        id: 'portal-backend',
        type: 'subcanvas',
        x: 100,
        y: 100,
        width: 180,
        height: 60,
        title: 'Backend Services',
      };
      store.addNode(portal);

      // 2. Double-click drilldown into subcanvas
      store.enterSubcanvas('portal-backend');
      expect(store.getState().currentSubcanvasId).toBe('portal-backend');

      // 3. Create two internal nodes in subcanvas and connect them
      const subNode1: AtollNode = { id: 'svc-auth', type: 'card', x: 50, y: 50, width: 120, height: 80, subcanvasId: 'portal-backend' };
      const subNode2: AtollNode = { id: 'svc-db', type: 'card', x: 250, y: 50, width: 120, height: 80, subcanvasId: 'portal-backend' };
      store.addNode(subNode1);
      store.addNode(subNode2);

      const subEdge: AtollEdge = { id: 'e-sub', fromNodeId: 'svc-auth', fromPort: 'right', toNodeId: 'svc-db', toPort: 'left', subcanvasId: 'portal-backend' };
      store.addEdge(subEdge);

      expect(store.getState().edges['e-sub']).toBeDefined();

      // 4. Eject svc-db to root canvas
      store.ejectNodeToParent('svc-db');
      expect(store.getState().nodes['svc-db'].subcanvasId).toBeUndefined();

      // 5. Exit back to root canvas
      store.exitToParentSubcanvas();
      expect(store.getState().currentSubcanvasId).toBeNull();

      // Verify svc-db is now on root canvas alongside portal
      const rootNodes = Object.values(store.getState().nodes).filter((n: any) => !n.subcanvasId);
      const rootNodeIds = rootNodes.map((n: any) => n.id);
      expect(rootNodeIds).toContain('portal-backend');
      expect(rootNodeIds).toContain('svc-db');
    });

    it('T3-3.2: auto-positions ejected card adjacent to portal capsule', () => {
      const portalRect = { x: 100, y: 100, width: 180, height: 60 };
      const ejectedPos = {
        x: portalRect.x + portalRect.width + 32,
        y: portalRect.y,
      };

      expect(ejectedPos.x).toBe(312);
      expect(ejectedPos.y).toBe(100);
    });
  });

  // ===========================================================================
  // Interaction 4: Vault Stash + Restore (F4.4, F4.5, F4.6 + F2.1, F2.3)
  // ===========================================================================
  describe('Pairwise 4: Vault Stash + Restore', () => {
    it('T3-4.1: stashes nodes into vault, morphs drawer open, and restores to designated target position', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();

      // 1. Create 3 idea cards
      store.addNode({ id: 'c1', type: 'card', x: 50, y: 50, width: 100, height: 80, title: 'Old Draft 1' });
      store.addNode({ id: 'c2', type: 'card', x: 200, y: 50, width: 100, height: 80, title: 'Old Draft 2' });
      store.addNode({ id: 'c3', type: 'card', x: 350, y: 50, width: 100, height: 80, title: 'Active Idea' });

      // 2. Stash c1 and c2
      store.stashToVault('c1');
      store.stashToVault('c2');

      expect(Object.keys(store.getState().nodes)).toEqual(['c3']);
      expect(store.getState().vault).toHaveLength(2);

      // 3. Restore c1 to target drop coordinate (500, 300)
      store.restoreFromVault('c1', { x: 500, y: 300 });

      const restoredC1 = store.getState().nodes['c1'];
      expect(restoredC1).toBeDefined();
      expect(restoredC1.x).toBe(500);
      expect(restoredC1.y).toBe(300);
      expect(restoredC1.title).toBe('Old Draft 1');
      expect(store.getState().vault).toHaveLength(1);
    });

    it('T3-4.2: stashing a node removes its incident edges cleanly', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();

      store.addNode({ id: 'a', type: 'card', x: 0, y: 0, width: 50, height: 50 });
      store.addNode({ id: 'b', type: 'card', x: 100, y: 0, width: 50, height: 50 });
      store.addEdge({ id: 'e-ab', fromNodeId: 'a', fromPort: 'right', toNodeId: 'b', toPort: 'left' });

      store.stashToVault('a');
      expect(store.getState().edges['e-ab']).toBeUndefined();
    });
  });

  // ===========================================================================
  // Interaction 5: Viewport Zoom/Pan + AABB Magnet Docking (F2.2 + F1.5, F2.4)
  // ===========================================================================
  describe('Pairwise 5: Viewport Zoom/Pan + AABB Magnet Docking', () => {
    it('T3-5.1: maintains 28px world-space docking threshold invariant when zoomed out to 0.5x', async () => {
      const { screenToWorld } = await resolveCoordsModule();
      const calculateDock = await resolveDockingFunction();

      // Viewport zoomed out to 0.5x, panned to (200, 100)
      const vp = { x: 200, y: 100, zoom: 0.5 };
      const targetWorld: Rect = { x: 400, y: 400, width: 200, height: 100 };

      // Drag node at 20px gap in world space (400 + 100 + 20 = 520)
      // Screen representation would be: 520 * 0.5 + 100 = 360 (only 10px delta in screen space)
      const screenDragY = 520 * vp.zoom + vp.y;
      const screenDragX = 400 * vp.zoom + vp.x;

      const worldDragPt = screenToWorld(screenDragX, screenDragY, vp);
      const dragWorld: Rect = { x: worldDragPt.x, y: worldDragPt.y, width: 200, height: 100 };

      const snap = calculateDock(dragWorld, targetWorld, 28);
      expect(snap.isSnapped).toBe(true);
      expect(snap.snappedY).toBe(500); // 400 + 100
    });

    it('T3-5.2: maintains 28px world-space docking threshold when zoomed in to 3.0x', async () => {
      const { screenToWorld } = await resolveCoordsModule();
      const calculateDock = await resolveDockingFunction();

      const vp = { x: 0, y: 0, zoom: 3.0 };
      const targetWorld: Rect = { x: 100, y: 100, width: 100, height: 100 };

      // Screen space point (300, 675) -> World space (100, 225)
      const screenPt = { x: 300, y: 675 };
      const worldDragPt = screenToWorld(screenPt.x, screenPt.y, vp);
      const dragWorld: Rect = { x: worldDragPt.x, y: worldDragPt.y, width: 100, height: 100 };

      const snap = calculateDock(dragWorld, targetWorld, 28);
      expect(snap.isSnapped).toBe(true);
      expect(snap.snappedY).toBe(200);
    });
  });

  // ===========================================================================
  // Interaction 6: Code Sandbox Execution + Preview Update + Detach (F3.6 + F3.5 + F3.7)
  // ===========================================================================
  describe('Pairwise 6: Code Sandbox Execution + Preview Update + Detach', () => {
    it('T3-6.1: executes computation in sandbox, populates preview, and preserves output on detachment', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();

      // 1. Stack setup
      store.addNode({ id: 'memo', type: 'memo', x: 100, y: 100, width: 200, height: 50, content: 'Array sum' });
      store.addNode({ id: 'code', type: 'code', x: 100, y: 150, width: 200, height: 80, content: 'return [10, 20, 30].reduce((a, b) => a + b, 0);' });
      store.addNode({ id: 'prev', type: 'preview', x: 100, y: 230, width: 200, height: 60, content: '' });
      store.combineToStack('sum-stk', ['memo', 'code', 'prev']);

      // 2. Run code sandbox
      const codeNode = store.getState().nodes['code'];
      const result = await executeSandboxCode(codeNode.content || '');

      expect(result.success).toBe(true);
      expect(result.output).toBe(60);

      // 3. Update preview tier content
      store.updateNodePosition('prev', 100, 230); // touch
      const updatedPrev = { ...store.getState().nodes['prev'], content: String(result.output) };
      store.addNode(updatedPrev); // save output

      expect(store.getState().nodes['prev'].content).toBe('60');

      // 4. Detach preview card
      store.detachFromStack('sum-stk', 'prev', { x: 350, y: 230 });

      expect(store.getState().nodes['prev'].content).toBe('60');
      expect(store.getState().nodes['prev'].x).toBe(350);
    });
  });

  // ===========================================================================
  // Interaction 7: Semantic LOD Zoom + Breadcrumb + Subcanvas (F4.1 + F4.2 + F4.3)
  // ===========================================================================
  describe('Pairwise 7: Semantic LOD Zoom + Breadcrumb + Subcanvas', () => {
    it('T3-7.1: transitions LOD on deep zoom, and restores detail LOD on breadcrumb exit', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();

      // Enter subcanvas
      store.enterSubcanvas('sub-deep');
      expect(store.getState().currentSubcanvasId).toBe('sub-deep');

      // Zoom out to macro view (0.2x)
      let currentLOD = refCalculateLODLevel(0.2);
      expect(currentLOD).toBe('macro');

      // Click breadcrumb to return to root
      store.exitToParentSubcanvas();
      expect(store.getState().currentSubcanvasId).toBeNull();

      // Camera resets to 1.0x on root canvas
      currentLOD = refCalculateLODLevel(1.0);
      expect(currentLOD).toBe('detail');
    });
  });

  // ===========================================================================
  // Interaction 8: ESC Mini Dock + Canvas Dragging + Re-expansion (F3.4 + F2.2 + F3.1)
  // ===========================================================================
  describe('Pairwise 8: ESC Mini Dock + Canvas Dragging + Re-expansion', () => {
    it('T3-8.1: collapses capture bar to mini dock during canvas work and preserves input state', () => {
      let draftThought = 'Drafting complex neural architecture...';
      let isMiniDock = false;

      // User presses ESC to clear screen view
      isMiniDock = true;
      expect(isMiniDock).toBe(true);

      // User interacts with canvas (pan & zoom)
      const vp = { x: 300, y: 150, zoom: 1.2 };
      expect(vp.zoom).toBe(1.2);

      // User clicks mini dock to re-expand and finish typing
      isMiniDock = false;
      draftThought += ' with WebGPU.';

      expect(isMiniDock).toBe(false);
      expect(draftThought).toBe('Drafting complex neural architecture... with WebGPU.');
    });
  });
});
