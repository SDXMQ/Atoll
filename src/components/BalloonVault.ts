/**
 * src/components/BalloonVault.ts
 * Project Atoll - Balloon Vault Floating Capsule & Morphing Drawer (R-M4D)
 *
 * Requirements:
 * - Fixed bottom-right (position: fixed, bottom: 24px, right: 24px, z-index: 400).
 * - Collapsed capsule button:
 *   - Height: 44px, border-radius: 9999px pill.
 *   - Text: '✦ 창고 [N]' with dynamic item count badge.
 *   - Hover tension: scale(1.03).
 *   - Pointerdown stopPropagation to prevent canvas panning.
 * - Fluid expansion morphing animation on click:
 *   - Dynamic transform-origin set to capsule button center (e.g. calc(100% - 36px) calc(100% - 21px)).
 *   - Keyframe overshoot scale: scale(0.08) -> scale(1.04) -> scale(1.0).
 *   - Timing: 0.48s cubic-bezier(0.34, 1.56, 0.64, 1).
 *   - Morphing border-radius: 9999px -> 24px (rounded rect).
 *   - Drawer dimensions: 380px width by 520px height max.
 * - Drawer interior:
 *   - Header: '✦ 창고 보관함 [N]' and close button (✕).
 *   - List of stashed items from store.getState().vault.
 *   - Clicking item or restore button invokes store.restoreFromVault(nodeId, targetPosition).
 *   - Target position: viewport center in world space (or fallback point).
 * - Closing:
 *   - Clicking ✕, ESC key, or backdrop collapses drawer smoothly back to capsule.
 * - Stash drop target:
 *   - Dropping a card onto the vault triggers store.stashToVault(nodeId).
 */

import { AtollNode, IAtollStore, Point } from '../state/types';
import { CanvasViewport } from '../canvas/CanvasViewport';

export interface BalloonVaultOptions {
  container?: HTMLElement;
  store: IAtollStore;
  viewport?: CanvasViewport;
}

export class BalloonVault {
  public readonly containerEl: HTMLElement;
  private rootEl: HTMLElement;
  private floatingBtn: HTMLButtonElement;
  private badgeEl: HTMLElement;
  private drawerPanel: HTMLElement;
  private drawerHeaderTitle: HTMLElement;
  private itemListEl: HTMLElement;
  private closeBtn: HTMLButtonElement;

  private store: IAtollStore;
  private viewport?: CanvasViewport;

  private isOpen = false;
  private isAnimating = false;
  private unsubscribeStore?: () => void;
  private isDestroyed = false;

  constructor(
    optionsOrStore: BalloonVaultOptions | IAtollStore,
    viewportArg?: CanvasViewport,
    containerArg?: HTMLElement
  ) {
    if ('store' in optionsOrStore) {
      this.store = optionsOrStore.store;
      this.viewport = optionsOrStore.viewport;
      this.containerEl =
        optionsOrStore.container ??
        document.getElementById('app') ??
        document.body;
    } else {
      this.store = optionsOrStore as IAtollStore;
      this.viewport = viewportArg;
      this.containerEl =
        containerArg ?? document.getElementById('app') ?? document.body;
    }

    const dom = this.createDOM();
    this.rootEl = dom.root;
    this.floatingBtn = dom.btn;
    this.badgeEl = dom.badge;
    this.drawerPanel = dom.drawer;
    this.drawerHeaderTitle = dom.headerTitle;
    this.itemListEl = dom.itemList;
    this.closeBtn = dom.closeBtn;

    this.containerEl.appendChild(this.rootEl);

    this.bindEvents();

    // Initial state sync
    this.syncWithState(this.store.getState().vault);

    // Subscribe to store updates
    this.unsubscribeStore = this.store.subscribe((state) => {
      if (this.isDestroyed) return;
      this.syncWithState(state.vault);
    });
  }

  private createDOM(): {
    root: HTMLElement;
    btn: HTMLButtonElement;
    badge: HTMLElement;
    drawer: HTMLElement;
    headerTitle: HTMLElement;
    itemList: HTMLElement;
    closeBtn: HTMLButtonElement;
  } {
    const root = document.createElement('div');
    root.className = 'vault-container';
    root.setAttribute('data-interactive', 'true');
    root.style.position = 'fixed';
    root.style.bottom = '24px';
    root.style.right = '24px';
    root.style.zIndex = '400';

    // 1. Floating Capsule Button (44px height, 9999px border-radius)
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'vault-floating-btn liquid-glass';
    btn.style.height = '44px';
    btn.style.borderRadius = '9999px';
    btn.style.padding = '0 18px';
    btn.style.display = 'flex';
    btn.style.alignItems = 'center';
    btn.style.gap = '6px';
    btn.style.cursor = 'pointer';
    btn.style.fontSize = '13px';
    btn.style.fontWeight = '600';

    const icon = document.createElement('span');
    icon.className = 'vault-icon';
    icon.textContent = '✦';
    icon.style.color = 'var(--accent-lime, #a3e635)';

    const label = document.createElement('span');
    label.className = 'vault-text';
    label.textContent = '창고';

    const badge = document.createElement('span');
    badge.className = 'vault-badge';
    badge.textContent = '[0]';
    badge.style.fontSize = '12px';
    badge.style.fontWeight = '700';
    badge.style.color = 'var(--accent-lime, #a3e635)';

    btn.appendChild(icon);
    btn.appendChild(label);
    btn.appendChild(badge);

    // 2. Expanded Drawer Panel (380px x 520px)
    const drawer = document.createElement('div');
    drawer.className = 'vault-drawer-panel liquid-glass';
    drawer.style.position = 'fixed';
    drawer.style.bottom = '24px';
    drawer.style.right = '24px';
    drawer.style.width = '380px';
    drawer.style.maxHeight = '520px';
    drawer.style.height = 'min(520px, calc(100vh - 80px))';
    drawer.style.borderRadius = '24px';
    drawer.style.display = 'none';
    drawer.style.flexDirection = 'column';
    drawer.style.overflow = 'hidden';
    drawer.style.boxShadow = 'var(--glass-shadow-5layer)';
    drawer.style.transformOrigin = 'calc(100% - 36px) calc(100% - 21px)';

    // Drawer Header
    const header = document.createElement('div');
    header.className = 'vault-drawer-header';
    header.style.display = 'flex';
    header.style.alignItems = 'center';
    header.style.justifyContent = 'space-between';
    header.style.padding = '14px 18px';
    header.style.borderBottom = '1px solid var(--border-glass-subtle, rgba(255, 255, 255, 0.08))';

    const headerTitle = document.createElement('div');
    headerTitle.className = 'vault-header-title';
    headerTitle.style.fontSize = '14px';
    headerTitle.style.fontWeight = '700';
    headerTitle.style.display = 'flex';
    headerTitle.style.alignItems = 'center';
    headerTitle.style.gap = '6px';
    headerTitle.textContent = '✦ 창고 보관함 [0]';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'vault-close-btn';
    closeBtn.innerHTML = '✕';
    closeBtn.style.background = 'none';
    closeBtn.style.border = 'none';
    closeBtn.style.color = 'var(--text-muted, #71717a)';
    closeBtn.style.fontSize = '16px';
    closeBtn.style.cursor = 'pointer';
    closeBtn.style.padding = '4px 8px';
    closeBtn.style.borderRadius = '4px';

    header.appendChild(headerTitle);
    header.appendChild(closeBtn);

    // Items List Container
    const itemList = document.createElement('div');
    itemList.className = 'vault-item-list';
    itemList.style.flex = '1';
    itemList.style.overflowY = 'auto';
    itemList.style.padding = '12px 16px';
    itemList.style.display = 'flex';
    itemList.style.flexDirection = 'column';
    itemList.style.gap = '8px';

    drawer.appendChild(header);
    drawer.appendChild(itemList);

    root.appendChild(btn);
    root.appendChild(drawer);

    return { root, btn, badge, drawer, headerTitle, itemList, closeBtn };
  }

  private bindEvents(): void {
    // 1. Prevent background canvas pan
    this.rootEl.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
    });

    // 2. Click floating button to open / toggle
    this.floatingBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.toggle();
    });

    // 3. Click close button
    this.closeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.close();
    });

    // 4. ESC key handling
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.isOpen) {
        this.close();
      }
    });

    // 5. Stash drop support on floating capsule button
    this.floatingBtn.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'move';
      }
    });

    this.floatingBtn.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const nodeId = e.dataTransfer?.getData('text/plain');
      if (nodeId) {
        this.store.stashToVault(nodeId);
      }
    });
  }

  /**
   * Syncs vault items and badge counts.
   */
  private syncWithState(vault: AtollNode[]): void {
    const count = vault.length;
    this.badgeEl.textContent = `[${count}]`;
    this.drawerHeaderTitle.textContent = `✦ 창고 보관함 [${count}]`;

    this.renderVaultItems(vault);
  }

  private renderVaultItems(vault: AtollNode[]): void {
    this.itemListEl.innerHTML = '';

    if (vault.length === 0) {
      const emptyMsg = document.createElement('div');
      emptyMsg.className = 'vault-empty-state';
      emptyMsg.style.textAlign = 'center';
      emptyMsg.style.padding = '40px 16px';
      emptyMsg.style.color = 'var(--text-muted, #71717a)';
      emptyMsg.style.fontSize = '13px';
      emptyMsg.textContent = '보관된 생각이 없습니다.';
      this.itemListEl.appendChild(emptyMsg);
      return;
    }

    for (const node of vault) {
      const itemEl = document.createElement('div');
      itemEl.className = 'vault-item liquid-glass';
      itemEl.setAttribute('data-node-id', node.id);
      itemEl.style.padding = '10px 12px';
      itemEl.style.borderRadius = '12px';
      itemEl.style.display = 'flex';
      itemEl.style.alignItems = 'center';
      itemEl.style.justifyContent = 'space-between';
      itemEl.style.gap = '10px';
      itemEl.style.cursor = 'pointer';
      itemEl.style.transition = 'all 0.15s ease';

      const infoContainer = document.createElement('div');
      infoContainer.style.flex = '1';
      infoContainer.style.overflow = 'hidden';

      const titleEl = document.createElement('div');
      titleEl.className = 'vault-item-title';
      titleEl.style.fontSize = '12px';
      titleEl.style.fontWeight = '600';
      titleEl.style.color = 'var(--text-primary, #f4f4f5)';
      titleEl.style.whiteSpace = 'nowrap';
      titleEl.style.overflow = 'hidden';
      titleEl.style.textOverflow = 'ellipsis';

      const typeIcon = this.getTypeIcon(node.type);
      titleEl.textContent = `${typeIcon} ${node.title || node.content || '제목 없음'}`;

      const metaEl = document.createElement('div');
      metaEl.className = 'vault-item-meta';
      metaEl.style.fontSize = '10px';
      metaEl.style.color = 'var(--text-muted, #71717a)';
      metaEl.textContent = `${node.type} | ID: ${node.id.substring(0, 10)}`;

      infoContainer.appendChild(titleEl);
      infoContainer.appendChild(metaEl);

      const restoreBtn = document.createElement('button');
      restoreBtn.type = 'button';
      restoreBtn.className = 'vault-restore-btn';
      restoreBtn.textContent = '복원';
      restoreBtn.style.fontSize = '11px';
      restoreBtn.style.fontWeight = '600';
      restoreBtn.style.padding = '3px 8px';
      restoreBtn.style.borderRadius = '6px';
      restoreBtn.style.border = '1px solid var(--accent-lime, #a3e635)';
      restoreBtn.style.background = 'rgba(163, 230, 53, 0.12)';
      restoreBtn.style.color = 'var(--accent-lime, #a3e635)';
      restoreBtn.style.cursor = 'pointer';

      // Restore on click
      const restoreHandler = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        this.restoreNode(node.id);
      };

      restoreBtn.addEventListener('click', restoreHandler);
      itemEl.addEventListener('click', restoreHandler);

      itemEl.appendChild(infoContainer);
      itemEl.appendChild(restoreBtn);
      this.itemListEl.appendChild(itemEl);
    }
  }

  private getTypeIcon(type: string): string {
    switch (type) {
      case 'memo':
        return '💡';
      case 'code':
        return '💻';
      case 'preview':
        return '🖼️';
      case 'subcanvas':
      case 'capsule':
        return '🌀';
      default:
        return '📝';
    }
  }

  /**
   * Restores a card from vault back onto active canvas.
   */
  public restoreNode(nodeId: string): void {
    const targetPos = this.calculateRestoreTarget();
    this.store.restoreFromVault(nodeId, targetPos);
  }

  private calculateRestoreTarget(): Point {
    if (this.viewport && typeof this.viewport.getViewportCenterWorld === 'function') {
      try {
        return this.viewport.getViewportCenterWorld();
      } catch {
        // Fallback
      }
    }
    return { x: 300, y: 250 };
  }

  /**
   * Calculates the dynamic transform origin for the drawer panel based on capsule center.
   */
  public calculateTransformOrigin(): string {
    const rect = this.floatingBtn.getBoundingClientRect?.();
    if (rect && rect.width > 0) {
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      return `${centerX}px ${centerY}px`;
    }
    // Spec fallback
    return 'calc(100% - 36px) calc(100% - 21px)';
  }

  /**
   * Toggles drawer panel open/close state.
   */
  public toggle(): void {
    if (this.isOpen) {
      this.close();
    } else {
      this.open();
    }
  }

  /**
   * Opens the drawer with 0.08 -> 1.04 -> 1.0 fluid expansion animation.
   */
  public open(): void {
    if (this.isOpen || this.isAnimating) return;
    this.isOpen = true;
    this.isAnimating = true;

    // Dynamic transform origin
    const origin = this.calculateTransformOrigin();
    this.drawerPanel.style.transformOrigin = origin;

    this.floatingBtn.style.display = 'none';
    this.drawerPanel.style.display = 'flex';

    // Fluid expansion: scale(0.08) -> scale(1.04) -> scale(1.0)
    // 0.48s cubic-bezier(0.34, 1.56, 0.64, 1)
    this.drawerPanel.classList.remove('is-collapsing');
    this.drawerPanel.classList.add('is-expanding');

    setTimeout(() => {
      this.drawerPanel.classList.remove('is-expanding');
      this.drawerPanel.style.transform = 'scale(1.0)';
      this.drawerPanel.style.borderRadius = '24px';
      this.drawerPanel.style.opacity = '1';
      this.isAnimating = false;
    }, 480);
  }

  /**
   * Collapses drawer smoothly back into floating capsule.
   */
  public close(): void {
    if (!this.isOpen && !this.isAnimating) return;
    this.isOpen = false;
    this.isAnimating = true;

    const origin = this.calculateTransformOrigin();
    this.drawerPanel.style.transformOrigin = origin;

    this.drawerPanel.classList.remove('is-expanding');
    this.drawerPanel.classList.add('is-collapsing');

    setTimeout(() => {
      this.drawerPanel.classList.remove('is-collapsing');
      this.drawerPanel.style.display = 'none';
      this.floatingBtn.style.display = 'flex';
      this.isAnimating = false;
    }, 320);
  }

  public getIsOpen(): boolean {
    return this.isOpen;
  }

  public destroy(): void {
    this.isDestroyed = true;
    if (this.unsubscribeStore) {
      this.unsubscribeStore();
      this.unsubscribeStore = undefined;
    }
    this.rootEl.remove();
  }
}
