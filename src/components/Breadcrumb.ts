/**
 * src/components/Breadcrumb.ts
 * Project Atoll - Context Breadcrumb Navigation & Symbolic Links (R-M4B)
 *
 * Requirements:
 * - Fixed top-left (position: fixed, top: 20px, left: 20px, height: 40px, z-index: 200).
 * - Liquid glass styling (backdrop-filter: blur(28px), Fresnel border, subtle gradient).
 * - Hierarchical path display based on store.getState().currentSubcanvasId:
 *   e.g. '🌊 메인 바다 / 🧠 철학 생각 / ...'
 * - Clicking each segment:
 *   Cascades store.exitToParentSubcanvas() until target segment is reached + viewport panning transition.
 * - Symbolic link badge:
 *   18px 🔗 badge on card top-left with hover tooltip displaying shared context / count.
 * - Drag and drop eject to parent:
 *   Dropping a child card onto an ancestor breadcrumb segment invokes store.ejectNodeToParent(nodeId).
 * - Pointerdown stopPropagation to prevent viewport background pan interference.
 */

import { Subcanvas, IAtollStore, AtollState } from '../state/types';
import { CanvasViewport } from '../canvas/CanvasViewport';

export interface BreadcrumbSegment {
  id: string | null;
  title: string;
}

export interface BreadcrumbOptions {
  container?: HTMLElement;
  store: IAtollStore;
  viewport?: CanvasViewport;
}

/**
 * Creates an 18px symbolic link badge (🔗) with hover tooltip.
 */
export function createSymbolicLinkBadge(options: {
  subcanvasId: string;
  count?: number;
  label?: string;
  contexts?: string[];
}): HTMLElement {
  const badge = document.createElement('div');
  badge.className = 'symbolic-link-badge';
  badge.setAttribute('data-subcanvas-id', options.subcanvasId);
  badge.setAttribute('title', options.label ?? `[🔗 Subcanvas: ${options.count ?? 0} items]`);

  const icon = document.createElement('span');
  icon.className = 'symbolic-badge-icon';
  icon.textContent = '🔗';

  badge.appendChild(icon);

  // Tooltip
  const tooltip = document.createElement('div');
  tooltip.className = 'symbolic-link-tooltip';
  const itemCount = options.count ?? 0;
  const contextLines = options.contexts && options.contexts.length > 0
    ? options.contexts.join(', ')
    : `${itemCount} items linked`;
  tooltip.textContent = options.label ?? `[🔗 Subcanvas: ${contextLines}]`;

  badge.appendChild(tooltip);

  badge.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
  });

  return badge;
}

export class Breadcrumb {
  public readonly element: HTMLElement;
  private container: HTMLElement;
  private store: IAtollStore;
  private viewport?: CanvasViewport;

  private segments: BreadcrumbSegment[] = [];
  private unsubscribeStore?: () => void;
  private isDestroyed = false;

  constructor(
    optionsOrStore: BreadcrumbOptions | IAtollStore,
    viewportArg?: CanvasViewport,
    containerArg?: HTMLElement
  ) {
    if ('store' in optionsOrStore) {
      this.store = optionsOrStore.store;
      this.viewport = optionsOrStore.viewport;
      this.container =
        optionsOrStore.container ??
        document.getElementById('app') ??
        document.body;
    } else {
      this.store = optionsOrStore as IAtollStore;
      this.viewport = viewportArg;
      this.container =
        containerArg ?? document.getElementById('app') ?? document.body;
    }

    this.element = this.createDOM();
    this.container.appendChild(this.element);

    this.bindEvents();

    // Initial render
    this.syncWithState(this.store.getState());

    // Subscribe to store updates
    this.unsubscribeStore = this.store.subscribe((state) => {
      if (this.isDestroyed) return;
      this.syncWithState(state);
    });
  }

  private createDOM(): HTMLElement {
    const nav = document.createElement('nav');
    nav.className = 'breadcrumb-container breadcrumb-bar liquid-glass';
    nav.setAttribute('data-interactive', 'true');
    nav.style.position = 'fixed';
    nav.style.top = '20px';
    nav.style.left = '20px';
    nav.style.height = '40px';
    nav.style.zIndex = '200';
    nav.style.display = 'flex';
    nav.style.alignItems = 'center';
    nav.style.gap = '8px';
    nav.style.padding = '0 16px';
    nav.style.borderRadius = '9999px';

    return nav;
  }

  private bindEvents(): void {
    // Critical: Stop pointerdown from triggering canvas panning
    this.element.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
    });

    // Dragover & Drop support for Ejecting nodes to parent segments
    this.element.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'move';
      }
    });

    this.element.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const nodeId = e.dataTransfer?.getData('text/plain');
      if (nodeId) {
        this.ejectNode(nodeId);
      }
    });

    // Pointer-based drop fallback for custom canvas card dragging
    window.addEventListener('pointerup', (e) => {
      if (this.isDestroyed) return;
      const target = document.elementFromPoint(e.clientX, e.clientY);
      const segmentEl = target?.closest('.breadcrumb-segment') as HTMLElement;
      if (segmentEl && (window as any).__ATOLL_DRAGGING_NODE_ID__) {
        const draggingNodeId = (window as any).__ATOLL_DRAGGING_NODE_ID__;
        const targetSubId = segmentEl.getAttribute('data-subcanvas-id');
        this.handleNodeDropOnSegment(draggingNodeId, targetSubId === 'root' ? null : targetSubId);
      }
    });
  }

  /**
   * Builds the ancestor path from currentSubcanvasId up to root (null).
   */
  private syncWithState(state: AtollState): void {
    const currentId = state.currentSubcanvasId ?? null;
    const path: BreadcrumbSegment[] = [];

    if (currentId === null) {
      path.push({ id: null, title: '🌊 메인 바다' });
    } else {
      // Trace ancestor chain
      const visited = new Set<string>();
      let curr: string | null = currentId;

      const subcanvases = state.subcanvases ?? {};
      const storeAny = this.store as any;
      const parentMap: Map<string, string | null> | undefined = storeAny.subcanvasParentMap;

      const chain: string[] = [];
      while (curr !== null && !visited.has(curr)) {
        visited.add(curr);
        chain.unshift(curr);

        // Find parent
        const subRecord: Subcanvas | undefined = subcanvases[curr];
        if (subRecord?.parentSubcanvasId !== undefined) {
          curr = subRecord.parentSubcanvasId;
        } else if (parentMap?.has(curr)) {
          curr = parentMap.get(curr) ?? null;
        } else {
          // Check if any node in state represents this subcanvas
          const portalNode = Object.values(state.nodes).find(
            (n) => n.id === curr || n.metadata?.subcanvasId === curr
          );
          curr = portalNode?.subcanvasId ?? null;
        }
      }

      // Root is always first
      path.push({ id: null, title: '🌊 메인 바다' });

      for (const subId of chain) {
        const title = this.resolveSubcanvasTitle(subId, state);
        path.push({ id: subId, title });
      }
    }

    this.segments = path;
    this.render();
  }

  private resolveSubcanvasTitle(subId: string, state: AtollState): string {
    const subRecord = state.subcanvases?.[subId];
    if (subRecord?.title) {
      return this.formatTitle(subRecord.title);
    }

    // Check if there is a portal node with this id or subcanvasId
    const portal = Object.values(state.nodes).find(
      (n) => n.id === subId || n.metadata?.subcanvasId === subId
    );
    if (portal?.title) {
      return this.formatTitle(portal.title);
    }

    // Fallback humanized title from ID
    const cleanId = subId.replace(/^(subcanvas-|sub-)/i, '');
    return `🧠 ${cleanId}`;
  }

  private formatTitle(raw: string): string {
    const trimmed = raw.trim();
    if (trimmed.startsWith('🧠') || trimmed.startsWith('🌊') || trimmed.startsWith('🌀')) {
      return trimmed;
    }
    return `🧠 ${trimmed}`;
  }

  private render(): void {
    this.element.innerHTML = '';

    const currentSubId = this.store.getState().currentSubcanvasId ?? null;

    this.segments.forEach((seg, idx) => {
      const isLast = idx === this.segments.length - 1;
      const isActive = seg.id === currentSubId;

      // Segment Button
      const segBtn = document.createElement('button');
      segBtn.type = 'button';
      segBtn.className = `breadcrumb-segment breadcrumb-item ${isActive ? 'is-active' : ''}`;
      segBtn.setAttribute('data-subcanvas-id', seg.id ?? 'root');
      segBtn.textContent = seg.title;

      // Segment click handler
      segBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.navigateToSegment(seg.id);
      });

      this.element.appendChild(segBtn);

      // Separator
      if (!isLast) {
        const sep = document.createElement('span');
        sep.className = 'breadcrumb-separator';
        sep.textContent = '/';
        this.element.appendChild(sep);
      }
    });
  }

  /**
   * Navigates back by repeatedly calling store.exitToParentSubcanvas()
   * until currentSubcanvasId matches the target segment ID.
   */
  public navigateToSegment(targetSubId: string | null): void {
    let current = this.store.getState().currentSubcanvasId ?? null;
    if (current === targetSubId) {
      return; // Already at target
    }

    // Safety limit of 20 hops to prevent infinite loop
    let hops = 0;
    while (current !== targetSubId && hops < 20) {
      this.store.exitToParentSubcanvas();
      current = this.store.getState().currentSubcanvasId ?? null;
      hops++;
    }

    // Smooth viewport panning transition back to origin
    if (this.viewport) {
      this.viewport.panTo(0, 0);
      this.viewport.setZoom(1.0);
    }
  }

  /**
   * Ejects a node from current subcanvas to its parent subcanvas.
   */
  public ejectNode(nodeId: string): void {
    this.store.ejectNodeToParent(nodeId);
  }

  /**
   * Handles dropping a node onto a specific breadcrumb segment.
   */
  public handleNodeDropOnSegment(nodeId: string, _targetSubId: string | null): void {
    const currentSub = this.store.getState().currentSubcanvasId ?? null;
    if (currentSub === null) return; // Already at root

    // If dropped on any ancestor, eject to parent
    this.store.ejectNodeToParent(nodeId);
  }

  public getSegments(): BreadcrumbSegment[] {
    return [...this.segments];
  }

  public destroy(): void {
    this.isDestroyed = true;
    if (this.unsubscribeStore) {
      this.unsubscribeStore();
      this.unsubscribeStore = undefined;
    }
    this.element.remove();
  }
}
