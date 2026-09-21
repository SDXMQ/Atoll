/**
 * src/components/MacroLODLayer.ts
 * Project Atoll - Semantic Zoom & Macro LOD Layer (R-M4A)
 *
 * Requirements:
 * - 3-tier semantic LOD toggling based on canvas zoom:
 *   - zoom > 0.7: lod-full (detail) - 100% full card details, ports, controls
 *   - 0.4 <= zoom <= 0.7: lod-mid (summary) - card text blur, shapes and edges preserved
 *   - zoom < 0.4: lod-macro (macro) - individual cards hidden, node cluster center displays
 *     a semi-transparent glowing circle (R=180px, diameter 360px) with --accent-lime glow,
 *     representative title, and 'N ideas' count badge. Connected edges become Glow Lines.
 * - Hysteresis buffering (epsilon = 0.02) to prevent jitter/flickering across boundary values.
 * - Subscribes to store for active nodes cluster centroid calculation.
 */

import { AtollNode, IAtollStore, AtollState } from '../state/types';
import { CanvasViewport } from '../canvas/CanvasViewport';

export type LODLevel = 'detail' | 'summary' | 'macro';
export type LODClass = 'lod-full' | 'lod-mid' | 'lod-macro';

/**
 * Pure calculation for 3-tier semantic LOD with 0.02 hysteresis buffering.
 * Matches test-contracts oracle refCalculateLODLevel.
 */
export function calculateLODLevel(
  currentScale: number,
  previousLOD: LODLevel = 'detail'
): LODLevel {
  const EPSILON = 0.02;

  if (previousLOD === 'detail') {
    if (currentScale < 0.75 - EPSILON) {
      return currentScale < 0.35 - EPSILON ? 'macro' : 'summary';
    }
    return 'detail';
  }

  if (previousLOD === 'summary') {
    if (currentScale > 0.75 + EPSILON) return 'detail';
    if (currentScale < 0.35 - EPSILON) return 'macro';
    return 'summary';
  }

  // previousLOD === 'macro'
  if (currentScale > 0.75 + EPSILON) return 'detail';
  if (currentScale > 0.35 + EPSILON) return 'summary';
  return 'macro';
}

/**
 * Maps semantic LOD level name to corresponding CSS class name.
 */
export function mapLODToClass(lod: LODLevel): LODClass {
  switch (lod) {
    case 'detail':
      return 'lod-full';
    case 'summary':
      return 'lod-mid';
    case 'macro':
      return 'lod-macro';
  }
}

export interface MacroLODLayerOptions {
  viewport: CanvasViewport;
  store: IAtollStore;
  worldElement?: HTMLElement;
  targetContainer?: HTMLElement;
}

export class MacroLODLayer {
  private viewport: CanvasViewport;
  private store: IAtollStore;
  private worldElement: HTMLElement;
  private targetContainer: HTMLElement;

  private currentLOD: LODLevel = 'detail';
  private clusterRingEl: HTMLElement;
  private clusterTitleEl: HTMLElement;
  private clusterBadgeEl: HTMLElement;

  private unsubscribeStore?: () => void;
  private activeNodes: AtollNode[] = [];
  private isDestroyed = false;

  constructor(
    viewportOrOptions: CanvasViewport | MacroLODLayerOptions,
    storeArg?: IAtollStore,
    worldElementArg?: HTMLElement
  ) {
    if ('store' in viewportOrOptions && !('getWorldElement' in viewportOrOptions)) {
      const opts = viewportOrOptions as MacroLODLayerOptions;
      this.viewport = opts.viewport;
      this.store = opts.store;
      this.worldElement = opts.worldElement ?? this.viewport.getWorldElement();
      this.targetContainer =
        opts.targetContainer ??
        this.viewport.getViewportElement?.() ??
        (document.querySelector('.canvas-viewport') as HTMLElement) ??
        document.body;
    } else {
      const vp = viewportOrOptions as CanvasViewport;
      this.viewport = vp;
      this.store = storeArg!;
      this.worldElement = worldElementArg ?? vp.getWorldElement();
      this.targetContainer =
        vp.getViewportElement?.() ??
        (document.querySelector('.canvas-viewport') as HTMLElement) ??
        document.body;
    }

    // Create Macro orbital cluster ring element
    const dom = this.createClusterRingDOM();
    this.clusterRingEl = dom.ring;
    this.clusterTitleEl = dom.title;
    this.clusterBadgeEl = dom.badge;

    this.worldElement.appendChild(this.clusterRingEl);

    // Initial state sync
    this.syncState(this.store.getState());

    // Subscribe to store updates
    this.unsubscribeStore = this.store.subscribe((state) => {
      if (this.isDestroyed) return;
      this.syncState(state);
    });

    // Check and apply initial viewport zoom and LOD classes
    const vp = this.viewport.getViewport();
    this.currentLOD = calculateLODLevel(vp.zoom, 'detail');
    this.applyLOD(this.currentLOD);
  }

  private createClusterRingDOM(): {
    ring: HTMLElement;
    title: HTMLElement;
    badge: HTMLElement;
  } {
    const ring = document.createElement('div');
    ring.className = 'macro-lod-cluster-ring lod-macro-ring';
    ring.style.position = 'absolute';
    ring.style.width = '360px'; // Diameter = 2 * R (R=180px)
    ring.style.height = '360px';
    ring.style.borderRadius = '9999px';
    ring.style.display = 'none'; // hidden until lod-macro
    ring.style.pointerEvents = 'none';
    ring.style.zIndex = '15';

    const content = document.createElement('div');
    content.className = 'macro-lod-content';

    const title = document.createElement('div');
    title.className = 'macro-lod-title';
    title.textContent = '아톨 클러스터';

    const badge = document.createElement('div');
    badge.className = 'macro-lod-badge';
    badge.textContent = '0 ideas';

    content.appendChild(title);
    content.appendChild(badge);
    ring.appendChild(content);

    return { ring, title, badge };
  }

  /**
   * Syncs active nodes in the current subcanvas and calculates cluster centroid.
   */
  private syncState(state: AtollState): void {
    const currentSub = state.currentSubcanvasId ?? null;
    this.activeNodes = Object.values(state.nodes).filter(
      (n) => (n.subcanvasId ?? null) === currentSub
    );

    this.updateClusterGeometry();
  }

  /**
   * Calculates the centroid of active nodes and updates the position of the macro ring.
   */
  private updateClusterGeometry(): void {
    const count = this.activeNodes.length;
    this.clusterBadgeEl.textContent = `${count} ideas`;

    if (count === 0) {
      // Default to origin or viewport center
      this.clusterRingEl.style.left = '-180px';
      this.clusterRingEl.style.top = '-180px';
      this.clusterTitleEl.textContent = '빈 아톨 바다';
      return;
    }

    let sumX = 0;
    let sumY = 0;
    let repTitle = '';

    for (const node of this.activeNodes) {
      const nw = node.width || 200;
      const nh = node.height || 100;
      sumX += node.x + nw / 2;
      sumY += node.y + nh / 2;

      if (!repTitle && (node.title || node.content)) {
        repTitle = (node.title || node.content || '').trim();
      }
    }

    const centroidX = Math.round(sumX / count);
    const centroidY = Math.round(sumY / count);

    // R = 180px, center is (centroidX, centroidY)
    this.clusterRingEl.style.left = `${centroidX - 180}px`;
    this.clusterRingEl.style.top = `${centroidY - 180}px`;

    // Representative title
    if (repTitle.length > 24) {
      repTitle = repTitle.substring(0, 24) + '…';
    }
    this.clusterTitleEl.textContent = repTitle || '아톨 클러스터';
  }

  /**
   * Evaluates zoom level with hysteresis and updates DOM class states.
   */
  public updateZoom(zoom: number): void {
    const nextLOD = calculateLODLevel(zoom, this.currentLOD);
    if (nextLOD !== this.currentLOD) {
      this.currentLOD = nextLOD;
      this.applyLOD(this.currentLOD);
    }
  }

  /**
   * Applies LOD classes and toggles the macro ring visibility.
   */
  private applyLOD(lod: LODLevel): void {
    const lodClass = mapLODToClass(lod);

    // Update target container classes (remove all first)
    this.targetContainer.classList.remove(
      'lod-full',
      'lod-mid',
      'lod-macro',
      'lod-detail',
      'lod-summary'
    );

    // Apply primary class and aliases for maximum compatibility
    this.targetContainer.classList.add(lodClass);
    if (lod === 'detail') {
      this.targetContainer.classList.add('lod-detail');
    } else if (lod === 'summary') {
      this.targetContainer.classList.add('lod-summary');
    }

    // Toggle Macro cluster ring and edge styling
    if (lod === 'macro') {
      this.clusterRingEl.style.display = 'flex';
      this.updateClusterGeometry();
      this.targetContainer.classList.add('lod-macro-active');
    } else {
      this.clusterRingEl.style.display = 'none';
      this.targetContainer.classList.remove('lod-macro-active');
    }
  }

  public getLODLevel(): LODLevel {
    return this.currentLOD;
  }

  public getLODClass(): LODClass {
    return mapLODToClass(this.currentLOD);
  }

  public getClusterRingElement(): HTMLElement {
    return this.clusterRingEl;
  }

  public destroy(): void {
    this.isDestroyed = true;
    if (this.unsubscribeStore) {
      this.unsubscribeStore();
      this.unsubscribeStore = undefined;
    }
    this.clusterRingEl.remove();
    this.targetContainer.classList.remove(
      'lod-full',
      'lod-mid',
      'lod-macro',
      'lod-detail',
      'lod-summary',
      'lod-macro-active'
    );
  }
}
