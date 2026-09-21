import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { AtollStore } from '../src/state/store';
import { CanvasViewport } from '../src/canvas/CanvasViewport';
import {
  MacroLODLayer,
  calculateLODLevel,
  mapLODToClass,
} from '../src/components/MacroLODLayer';
import {
  Breadcrumb,
  createSymbolicLinkBadge,
} from '../src/components/Breadcrumb';
import { SubcanvasPortal } from '../src/canvas/SubcanvasPortal';
import { BalloonVault } from '../src/components/BalloonVault';
import { AtollNode } from '../src/state/types';

describe('Milestone 4: Core Components Unit Tests', () => {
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
  // R-M4A: MacroLODLayer
  // =========================================================================
  describe('R-M4A: MacroLODLayer', () => {
    it('calculates 3-tier semantic LOD level based on zoom scale', () => {
      expect(calculateLODLevel(1.0)).toBe('detail');
      expect(calculateLODLevel(0.5)).toBe('summary');
      expect(calculateLODLevel(0.2)).toBe('macro');
    });

    it('applies hysteresis buffer (epsilon=0.02) across boundaries', () => {
      // Starting from detail at 0.74 (buffer zone of 0.75 - 0.02)
      expect(calculateLODLevel(0.74, 'detail')).toBe('detail');
      // Crossing below 0.73 triggers summary
      expect(calculateLODLevel(0.72, 'detail')).toBe('summary');

      // Starting from summary at 0.74 (stays summary until 0.75 + 0.02 = 0.77)
      expect(calculateLODLevel(0.74, 'summary')).toBe('summary');
      expect(calculateLODLevel(0.78, 'summary')).toBe('detail');

      // Macro boundary at 0.35
      expect(calculateLODLevel(0.35, 'summary')).toBe('summary');
      expect(calculateLODLevel(0.32, 'summary')).toBe('macro');
      expect(calculateLODLevel(0.35, 'macro')).toBe('macro');
      expect(calculateLODLevel(0.38, 'macro')).toBe('summary');
    });

    it('maps LOD level to corresponding CSS classes', () => {
      expect(mapLODToClass('detail')).toBe('lod-full');
      expect(mapLODToClass('summary')).toBe('lod-mid');
      expect(mapLODToClass('macro')).toBe('lod-macro');
    });

    it('toggles DOM classes and macro cluster ring on zoom changes', () => {
      const worldEl = viewport.getWorldElement();
      const lodLayer = new MacroLODLayer({
        viewport,
        store,
        worldElement: worldEl,
        targetContainer: container,
      });

      // Default zoom = 1.0 (detail)
      expect(lodLayer.getLODLevel()).toBe('detail');
      expect(container.classList.contains('lod-full')).toBe(true);
      expect(lodLayer.getClusterRingElement().style.display).toBe('none');

      // Zoom out to summary
      lodLayer.updateZoom(0.5);
      expect(lodLayer.getLODLevel()).toBe('summary');
      expect(container.classList.contains('lod-mid')).toBe(true);
      expect(lodLayer.getClusterRingElement().style.display).toBe('none');

      // Zoom out to macro
      store.addNode({
        id: 'node-c1',
        type: 'card',
        x: 100,
        y: 100,
        width: 200,
        height: 100,
        title: 'Cluster Main Idea',
      });

      lodLayer.updateZoom(0.2);
      expect(lodLayer.getLODLevel()).toBe('macro');
      expect(container.classList.contains('lod-macro')).toBe(true);
      expect(lodLayer.getClusterRingElement().style.display).toBe('flex');

      // Check ring content
      const titleEl = lodLayer.getClusterRingElement().querySelector('.macro-lod-title');
      const badgeEl = lodLayer.getClusterRingElement().querySelector('.macro-lod-badge');
      expect(titleEl?.textContent).toBe('Cluster Main Idea');
      expect(badgeEl?.textContent).toBe('1 ideas');

      lodLayer.destroy();
    });
  });

  // =========================================================================
  // R-M4B: Breadcrumb
  // =========================================================================
  describe('R-M4B: Breadcrumb', () => {
    it('renders root canvas path by default', () => {
      const breadcrumb = new Breadcrumb(store, viewport, container);
      const segments = breadcrumb.getSegments();
      expect(segments).toHaveLength(1);
      expect(segments[0].title).toBe('🌊 메인 바다');
      expect(breadcrumb.element.textContent).toContain('🌊 메인 바다');

      breadcrumb.destroy();
    });

    it('dynamically displays nested subcanvas hierarchy', () => {
      const breadcrumb = new Breadcrumb(store, viewport, container);

      store.enterSubcanvas('subcanvas-ideas');
      let segments = breadcrumb.getSegments();
      expect(segments).toHaveLength(2);
      expect(segments[0].title).toBe('🌊 메인 바다');
      expect(segments[1].title).toContain('ideas');

      breadcrumb.destroy();
    });

    it('clicking parent segment navigates back to root', () => {
      const breadcrumb = new Breadcrumb(store, viewport, container);

      store.enterSubcanvas('sub-deep');
      expect(store.getState().currentSubcanvasId).toBe('sub-deep');

      // Navigate back to root
      breadcrumb.navigateToSegment(null);
      expect(store.getState().currentSubcanvasId).toBeNull();

      breadcrumb.destroy();
    });

    it('ejects child node to parent when dropped on segment', () => {
      const breadcrumb = new Breadcrumb(store, viewport, container);

      store.enterSubcanvas('sub-child');
      store.addNode({
        id: 'child-card-1',
        type: 'card',
        x: 50,
        y: 50,
        width: 100,
        height: 100,
        subcanvasId: 'sub-child',
      });

      expect(store.getState().nodes['child-card-1'].subcanvasId).toBe('sub-child');

      breadcrumb.ejectNode('child-card-1');
      expect(store.getState().nodes['child-card-1'].subcanvasId).toBeUndefined();

      breadcrumb.destroy();
    });

    it('creates 18px symbolic link badge with count tooltip', () => {
      const badge = createSymbolicLinkBadge({
        subcanvasId: 'sub-1',
        count: 5,
        contexts: ['기획', '아키텍처'],
      });

      expect(badge.className).toContain('symbolic-link-badge');
      expect(badge.textContent).toContain('🔗');
      expect(badge.title).toContain('5 items');
    });
  });

  // =========================================================================
  // R-M4C: SubcanvasPortal
  // =========================================================================
  describe('R-M4C: SubcanvasPortal', () => {
    it('creates 220x48px capsule portal with icon, title, and badge', () => {
      const portalNode: AtollNode = {
        id: 'portal-node-1',
        type: 'subcanvas',
        x: 100,
        y: 100,
        width: 220,
        height: 48,
        title: '신규 아키텍처',
      };

      const worldEl = viewport.getWorldElement();
      const portal = new SubcanvasPortal(portalNode, store, worldEl, viewport);

      expect(portal.element.className).toContain('subcanvas-portal-capsule');
      expect(portal.element.textContent).toContain('🌀');
      expect(portal.element.textContent).toContain('신규 아키텍처');
      expect(portal.element.textContent).toContain('0 cards');

      // Verify 4 ports exist
      const ports = portal.element.querySelectorAll('.port');
      expect(ports).toHaveLength(4);

      portal.destroy();
    });

    it('updates child cards badge when nodes are added to its subcanvas', () => {
      const portalNode: AtollNode = {
        id: 'sub-arch',
        type: 'subcanvas',
        x: 100,
        y: 100,
        width: 220,
        height: 48,
        title: '신규 아키텍처',
      };

      const worldEl = viewport.getWorldElement();
      const portal = new SubcanvasPortal(portalNode, store, worldEl, viewport);

      store.addNode({
        id: 'arch-c1',
        type: 'card',
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        subcanvasId: 'sub-arch',
      });

      expect(portal.element.textContent).toContain('1 cards');

      portal.destroy();
    });

    it('triggers subcanvas entrance on portal transition', () => {
      const portalNode: AtollNode = {
        id: 'portal-sub-target',
        type: 'subcanvas',
        x: 200,
        y: 200,
        width: 220,
        height: 48,
        title: '서브 목표',
      };

      const worldEl = viewport.getWorldElement();
      const portal = new SubcanvasPortal(portalNode, store, worldEl);

      // Direct transition call
      portal.triggerPortalTransition();
      expect(store.getState().currentSubcanvasId).toBe('portal-sub-target');

      portal.destroy();
    });
  });

  // =========================================================================
  // R-M4D: BalloonVault
  // =========================================================================
  describe('R-M4D: BalloonVault', () => {
    it('renders floating capsule button with [✦ 창고] and count badge', () => {
      const vault = new BalloonVault(store, viewport, container);
      expect(vault.containerEl.textContent).toContain('✦');
      expect(vault.containerEl.textContent).toContain('창고');
      expect(vault.containerEl.textContent).toContain('[0]');

      vault.destroy();
    });

    it('toggles open and closed state with fluid expansion', () => {
      const vault = new BalloonVault(store, viewport, container);
      expect(vault.getIsOpen()).toBe(false);

      vault.open();
      expect(vault.getIsOpen()).toBe(true);

      vault.close();
      expect(vault.getIsOpen()).toBe(false);

      vault.destroy();
    });

    it('stashes node and updates vault item list and badge', () => {
      const vault = new BalloonVault(store, viewport, container);

      store.addNode({
        id: 'vault-idea-1',
        type: 'memo',
        x: 100,
        y: 100,
        width: 150,
        height: 80,
        title: '스태시 아이디어',
      });

      store.stashToVault('vault-idea-1');

      expect(store.getState().nodes['vault-idea-1']).toBeUndefined();
      expect(store.getState().vault).toHaveLength(1);
      expect(vault.containerEl.textContent).toContain('[1]');

      // Open drawer and check item rendered
      vault.open();
      expect(vault.containerEl.textContent).toContain('스태시 아이디어');

      // Restore node
      vault.restoreNode('vault-idea-1');
      expect(store.getState().nodes['vault-idea-1']).toBeDefined();
      expect(store.getState().vault).toHaveLength(0);
      expect(vault.containerEl.textContent).toContain('[0]');

      vault.destroy();
    });

    it('calculates dynamic transform-origin anchored to capsule center', () => {
      const vault = new BalloonVault(store, viewport, container);
      const origin = vault.calculateTransformOrigin();
      expect(origin).toBeDefined();

      vault.destroy();
    });
  });
});
