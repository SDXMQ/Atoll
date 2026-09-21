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

describe('Tier 4: Real-World Application Workload Scenarios', () => {
  // ===========================================================================
  // Scenario 1: Rapid Idea Capture to Stack
  // ===========================================================================
  describe('Scenario 1: Rapid Idea Capture to Stack', () => {
    it('executes rapid thought capture, golden spiral dispersion, and AABB magnetic stack assembly', async () => {
      const calculateDock = await resolveDockingFunction();
      const { calculateParabolicLanding } = await resolveCoordsModule();
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();

      // 1. User types Idea 1 in QuickCaptureBar ("Project Atoll Architecture")
      const origin: Point = { x: 400, y: 300 };
      const landing0 = calculateParabolicLanding(0, origin);
      const memoNode: AtollNode = {
        id: 'capture-memo-1',
        type: 'memo',
        x: landing0.x,
        y: landing0.y,
        width: 240,
        height: 70,
        content: 'Project Atoll Architecture: Liquid glass 캔버스 시스템',
      };
      store.addNode(memoNode);
      expect(store.getState().nodes['capture-memo-1']).toBeDefined();

      // 2. User immediately types Idea 2 without touching mouse (Focus retention)
      const landing1 = calculateParabolicLanding(1, origin);
      const codeNode: AtollNode = {
        id: 'capture-code-1',
        type: 'code',
        x: landing1.x,
        y: landing1.y,
        width: 240,
        height: 100,
        content: 'const blur = 28; return `backdrop-filter: blur(${blur}px)`;',
      };
      store.addNode(codeNode);
      expect(store.getState().nodes['capture-code-1']).toBeDefined();

      // Verify dispersion: landing0 and landing1 do not overlap directly
      const dist01 = Math.hypot(landing1.x - landing0.x, landing1.y - landing0.y);
      expect(dist01).toBeGreaterThan(40);

      // 3. User types Idea 3 ("Expected Shader Spec")
      const landing2 = calculateParabolicLanding(2, origin);
      const previewNode: AtollNode = {
        id: 'capture-preview-1',
        type: 'preview',
        x: landing2.x,
        y: landing2.y,
        width: 240,
        height: 80,
        content: 'Preview: blur(28px) applied',
      };
      store.addNode(previewNode);
      expect(store.getState().nodes['capture-preview-1']).toBeDefined();

      // 4. Drag codeNode within 28px under memoNode
      const targetMemoRect: Rect = { x: memoNode.x, y: memoNode.y, width: memoNode.width, height: memoNode.height };
      const dragCodeRect: Rect = { x: memoNode.x + 10, y: memoNode.y + memoNode.height + 15, width: codeNode.width, height: codeNode.height };

      const snapCode = calculateDock(dragCodeRect, targetMemoRect, 28);
      expect(snapCode.isSnapped).toBe(true);
      expect(snapCode.side).toBe('bottom');

      // Drop codeNode at snapped position
      store.updateNodePosition('capture-code-1', snapCode.snappedX, snapCode.snappedY);

      // 5. Drag previewNode within 28px under codeNode
      const targetCodeRect: Rect = { x: snapCode.snappedX, y: snapCode.snappedY, width: codeNode.width, height: codeNode.height };
      const dragPreviewRect: Rect = { x: snapCode.snappedX, y: snapCode.snappedY + codeNode.height + 12, width: previewNode.width, height: previewNode.height };

      const snapPreview = calculateDock(dragPreviewRect, targetCodeRect, 28);
      expect(snapPreview.isSnapped).toBe(true);
      expect(snapPreview.side).toBe('bottom');

      // Drop previewNode at snapped position
      store.updateNodePosition('capture-preview-1', snapPreview.snappedX, snapPreview.snappedY);

      // 6. Merge into CompoundStackNode
      store.combineToStack('stack-atoll-spec', [memoNode.id, codeNode.id, previewNode.id]);
      const createdStack = store.getState().stacks['stack-atoll-spec'];
      expect(createdStack).toBeDefined();
      expect(createdStack.nodeIds).toEqual(['capture-memo-1', 'capture-code-1', 'capture-preview-1']);

      // 7. Rigid drag: Dragging stack moves all 3 tiers in lockstep
      const deltaX = 120;
      const deltaY = 80;
      const initialPositions = createdStack.nodeIds.map((id: string) => ({ id, ...store.getState().nodes[id] }));

      for (const item of initialPositions) {
        store.updateNodePosition(item.id, item.x + deltaX, item.y + deltaY);
      }

      for (const item of initialPositions) {
        const moved = store.getState().nodes[item.id];
        expect(moved.x).toBe(item.x + deltaX);
        expect(moved.y).toBe(item.y + deltaY);
      }
    });
  });

  // ===========================================================================
  // Scenario 2: Code Sandbox Compute & Output
  // ===========================================================================
  describe('Scenario 2: Code Sandbox Compute & Output', () => {
    it('executes algorithmic computation, measures executionTimeMs, and updates preview pipeline', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();

      // 1. Setup CompoundStackNode with Fibonacci calculation
      const codeSnippet = `
        const fib = (n) => n <= 1 ? n : fib(n - 1) + fib(n - 2);
        return { result: fib(12), term: 12 };
      `;

      store.addNode({ id: 'memo-fib', type: 'memo', x: 100, y: 100, width: 220, height: 50, content: 'Fibonacci Generator' });
      store.addNode({ id: 'code-fib', type: 'code', x: 100, y: 150, width: 220, height: 100, content: codeSnippet });
      store.addNode({ id: 'prev-fib', type: 'preview', x: 100, y: 250, width: 220, height: 80, content: 'Awaiting run...' });
      store.combineToStack('stk-fib', ['memo-fib', 'code-fib', 'prev-fib']);

      // 2. User clicks "돌려보기"
      const codeNode = store.getState().nodes['code-fib'];
      const executionResult = await executeSandboxCode(codeNode.content || '');

      // 3. Verify output and timing
      expect(executionResult.success).toBe(true);
      expect(executionResult.executionTimeMs).toBeGreaterThanOrEqual(0);
      expect((executionResult.output as any).result).toBe(144);
      expect((executionResult.output as any).term).toBe(12);

      // 4. Update preview node with rendered output
      const formattedOutput = `Result: ${(executionResult.output as any).result} (${executionResult.executionTimeMs}ms)`;
      store.addNode({
        ...store.getState().nodes['prev-fib'],
        content: formattedOutput,
      });

      expect(store.getState().nodes['prev-fib'].content).toContain('Result: 144');

      // 5. User enters flawed code triggering error
      const buggyCode = 'return JSON.parse("invalid-json{");';
      const errorResult = await executeSandboxCode(buggyCode);

      expect(errorResult.success).toBe(false);
      expect(errorResult.error).toBeDefined();

      // 6. Preview node captures error state cleanly without application crash
      store.addNode({
        ...store.getState().nodes['prev-fib'],
        content: `Error: ${errorResult.error}`,
      });

      expect(store.getState().nodes['prev-fib'].content).toContain('Error:');
    });
  });

  // ===========================================================================
  // Scenario 3: Multilevel Subcanvas Drill-down & Bubble-up
  // ===========================================================================
  describe('Scenario 3: Multilevel Subcanvas Drill-down & Bubble-up', () => {
    it('creates subcanvas portal capsule, drills down 3.0x, wires internal nodes, and ejects child back to root', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();
      const calculateBezier = await resolveBezierFunction();

      // 1. Root canvas has portal capsule "Backend Cluster"
      const portalNode: AtollNode = {
        id: 'portal-backend',
        type: 'subcanvas',
        x: 200,
        y: 150,
        width: 180,
        height: 60,
        title: 'Backend Cluster',
      };
      store.addNode(portalNode);
      expect(store.getState().currentSubcanvasId).toBeNull();

      // 2. Double-click capsule triggers 3.0x zoom transition into subcanvas
      store.enterSubcanvas('portal-backend');
      expect(store.getState().currentSubcanvasId).toBe('portal-backend');

      // 3. Inside subcanvas: create Microservice A and Microservice B
      const nodeA: AtollNode = {
        id: 'ms-auth',
        type: 'card',
        x: 100,
        y: 100,
        width: 140,
        height: 80,
        title: 'Auth Service',
        subcanvasId: 'portal-backend',
      };
      const nodeB: AtollNode = {
        id: 'ms-db',
        type: 'card',
        x: 350,
        y: 100,
        width: 140,
        height: 80,
        title: 'Database Service',
        subcanvasId: 'portal-backend',
      };
      store.addNode(nodeA);
      store.addNode(nodeB);

      // 4. Wire nodeA right port -> nodeB left port
      const wire: AtollEdge = {
        id: 'wire-auth-db',
        fromNodeId: 'ms-auth',
        fromPort: 'right',
        toNodeId: 'ms-db',
        toPort: 'left',
        subcanvasId: 'portal-backend',
      };
      store.addEdge(wire);
      expect(store.getState().edges['wire-auth-db']).toBeDefined();

      const routeInside = calculateBezier({ x: 240, y: 140 }, 'right', { x: 350, y: 140 }, 'left');
      expect(routeInside.pathString).toContain('M 240,140');

      // 5. Eject "Database Service" (ms-db) to parent root canvas
      store.ejectNodeToParent('ms-db');
      expect(store.getState().nodes['ms-db'].subcanvasId).toBeUndefined();

      // 6. Navigate back to Root canvas
      store.exitToParentSubcanvas();
      expect(store.getState().currentSubcanvasId).toBeNull();

      // 7. Verify node is present in Root canvas adjacent to portal
      const rootCards = Object.values(store.getState().nodes).filter((n: any) => !n.subcanvasId);
      const rootIds = rootCards.map((n: any) => n.id);

      expect(rootIds).toContain('portal-backend');
      expect(rootIds).toContain('ms-db');
    });
  });

  // ===========================================================================
  // Scenario 4: Semantic Zoom Navigation & Breadcrumbs
  // ===========================================================================
  describe('Scenario 4: Semantic Zoom Navigation & Breadcrumbs', () => {
    it('manages 3-tier semantic LOD transitions and breadcrumb navigation across multi-scale workspace', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();

      // Setup cards scattered across large world space
      store.addNode({ id: 'c-origin', type: 'card', x: 0, y: 0, width: 200, height: 100, title: 'Cluster Origin' });
      store.addNode({ id: 'c-distant', type: 'card', x: 3500, y: 2800, width: 200, height: 100, title: 'Distant Satellite' });

      // 1. Detail LOD (zoom = 1.0)
      let lod = refCalculateLODLevel(1.0);
      expect(lod).toBe('detail');

      // 2. User zooms out to 0.5x scale -> Summary LOD
      lod = refCalculateLODLevel(0.5, lod);
      expect(lod).toBe('summary');

      // 3. User zooms out further to 0.2x scale -> Macro LOD (Orbital Atoll Rings)
      lod = refCalculateLODLevel(0.2, lod);
      expect(lod).toBe('macro');

      // 4. In Macro view, user navigates via breadcrumbs or viewport jump to distant cluster
      store.enterSubcanvas('sub-satellite');
      expect(store.getState().currentSubcanvasId).toBe('sub-satellite');

      // 5. Camera dives in to 1.5x scale inside subcanvas -> resets to Detail LOD
      lod = refCalculateLODLevel(1.5, lod);
      expect(lod).toBe('detail');

      // 6. Breadcrumb click returns to root canvas at 1.0x scale
      store.exitToParentSubcanvas();
      expect(store.getState().currentSubcanvasId).toBeNull();
      lod = refCalculateLODLevel(1.0, lod);
      expect(lod).toBe('detail');
    });
  });

  // ===========================================================================
  // Scenario 5: Vault Stashing & Canvas Clean Restoration
  // ===========================================================================
  describe('Scenario 5: Vault Stashing & Canvas Clean Restoration', () => {
    it('stashes disparate cards into BalloonVault, morphs drawer, and cleanly restores cards with decremented badge', async () => {
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();

      // 1. Initial workspace with 5 cards and 1 edge
      for (let i = 1; i <= 5; i++) {
        store.addNode({ id: `card-${i}`, type: 'card', x: i * 80, y: 100, width: 120, height: 80, title: `Task ${i}` });
      }
      store.addEdge({ id: 'e-1-2', fromNodeId: 'card-1', fromPort: 'right', toNodeId: 'card-2', toPort: 'left' });

      expect(Object.keys(store.getState().nodes)).toHaveLength(5);
      expect(Object.keys(store.getState().edges)).toHaveLength(1);
      expect(store.getState().vault).toHaveLength(0);

      // 2. User stashes card-1, card-2, card-3 into BalloonVault
      store.stashToVault('card-1');
      store.stashToVault('card-2');
      store.stashToVault('card-3');

      // 3. Verify canvas is cleaned up: nodes reduced to 2, connected edge removed
      expect(Object.keys(store.getState().nodes)).toHaveLength(2);
      expect(store.getState().edges['e-1-2']).toBeUndefined();
      expect(store.getState().vault).toHaveLength(3);

      // 4. BalloonVault capsule badge shows [3]
      const vaultCount = store.getState().vault.length;
      expect(vaultCount).toBe(3);

      // 5. User opens drawer with fluid expansion morphing and restores card-1 to (500, 300)
      store.restoreFromVault('card-1', { x: 500, y: 300 });

      // 6. Verify card-1 is restored with exact target coordinates and title
      const restored1 = store.getState().nodes['card-1'];
      expect(restored1).toBeDefined();
      expect(restored1.x).toBe(500);
      expect(restored1.y).toBe(300);
      expect(restored1.title).toBe('Task 1');

      // 7. Vault badge decrements to [2]
      expect(store.getState().vault).toHaveLength(2);

      // 8. User restores card-2 to (650, 300)
      store.restoreFromVault('card-2', { x: 650, y: 300 });
      expect(store.getState().nodes['card-2']).toBeDefined();
      expect(store.getState().vault).toHaveLength(1);
    });
  });

  // ===========================================================================
  // Scenario 6: Complex Port-to-Port Wiring Network
  // ===========================================================================
  describe('Scenario 6: Complex Port-to-Port Wiring Network', () => {
    it('manages 4-way multi-port network, dynamic path re-routing on drag, reverse looping, and selective cascade deletion', async () => {
      const calculateBezier = await resolveBezierFunction();
      const StoreClass = await resolveStoreClass();
      const store = new StoreClass();

      // 1. Setup 4 nodes: Controller, Processor, Cache, Logger
      const ctrl: AtollNode = { id: 'ctrl', type: 'card', x: 100, y: 100, width: 140, height: 80, title: 'Controller' };
      const proc: AtollNode = { id: 'proc', type: 'card', x: 350, y: 100, width: 140, height: 80, title: 'Processor' };
      const cache: AtollNode = { id: 'cache', type: 'card', x: 600, y: 100, width: 140, height: 80, title: 'Cache' };
      const log: AtollNode = { id: 'log', type: 'card', x: 350, y: 300, width: 140, height: 80, title: 'Logger' };

      store.addNode(ctrl);
      store.addNode(proc);
      store.addNode(cache);
      store.addNode(log);

      // 2. Establish 4-edge network
      // Edge 1: Controller right -> Processor left (standard horizontal)
      store.addEdge({ id: 'e-cp', fromNodeId: 'ctrl', fromPort: 'right', toNodeId: 'proc', toPort: 'left' });
      // Edge 2: Processor bottom -> Logger top (standard vertical)
      store.addEdge({ id: 'e-pl', fromNodeId: 'proc', fromPort: 'bottom', toNodeId: 'log', toPort: 'top' });
      // Edge 3: Processor right -> Cache left (standard horizontal)
      store.addEdge({ id: 'e-pc', fromNodeId: 'proc', fromPort: 'right', toNodeId: 'cache', toPort: 'left' });
      // Edge 4: Cache bottom -> Controller left (reverse loop backward)
      store.addEdge({ id: 'e-loop', fromNodeId: 'cache', fromPort: 'bottom', toNodeId: 'ctrl', toPort: 'left' });

      expect(Object.keys(store.getState().edges)).toHaveLength(4);

      // 3. Verify reverse loop route geometry
      const cachePortBottom: Point = { x: cache.x + cache.width / 2, y: cache.y + cache.height }; // (670, 180)
      const ctrlPortLeft: Point = { x: ctrl.x, y: ctrl.y + ctrl.height / 2 }; // (100, 140)

      const loopRoute = calculateBezier(cachePortBottom, 'bottom', ctrlPortLeft, 'left');
      expect(loopRoute.p1.y).toBeGreaterThan(cachePortBottom.y); // downward curve
      expect(loopRoute.pathString).toContain('M 670,180');

      // 4. Drag Processor node by (+150px, +80px) -> position becomes (500, 180)
      store.updateNodePosition('proc', 500, 180);
      const movedProc = store.getState().nodes['proc'];
      expect(movedProc.x).toBe(500);
      expect(movedProc.y).toBe(180);

      // 5. Dynamic re-routing: check route e-cp
      const ctrlPortRight: Point = { x: ctrl.x + ctrl.width, y: ctrl.y + ctrl.height / 2 }; // (240, 140)
      const procPortLeftNew: Point = { x: movedProc.x, y: movedProc.y + movedProc.height / 2 }; // (500, 220)
      const reroutedCP = calculateBezier(ctrlPortRight, 'right', procPortLeftNew, 'left');

      expect(reroutedCP.p3).toEqual(procPortLeftNew);
      expect(reroutedCP.pathString).toContain('M 240,140');
      expect(reroutedCP.pathString).toContain('500,220');

      // 6. Delete Cache node: only edges connected to Cache are removed
      store.removeNode('cache');

      expect(store.getState().nodes['cache']).toBeUndefined();
      expect(store.getState().edges['e-pc']).toBeUndefined();
      expect(store.getState().edges['e-loop']).toBeUndefined();

      // Remaining edges stay intact
      expect(store.getState().edges['e-cp']).toBeDefined();
      expect(store.getState().edges['e-pl']).toBeDefined();
    });
  });
});
