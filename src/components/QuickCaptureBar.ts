/**
 * src/components/QuickCaptureBar.ts
 * Project Atoll - Invisible Quick Capture Pipeline (R-M3A)
 *
 * Requirements:
 * - Screen centered at vertical 42% (top: 42%), 580px width, 56px height
 * - Autofocus input with placeholder "방금 무슨 생각 났어?"
 * - Liquid Glass card styling with sparkle (✦) icon pulse and enter (⏎) button
 * - Pointerdown stopPropagation to prevent viewport panning interference
 * - Enter key handling:
 *   - Guard against Korean IME composition duplicate firing (e.isComposing || e.keyCode === 229)
 *   - Shake animation on empty input
 *   - Store node addition via store.addNode()
 *   - Landing calculation via computeLandingCoordinates / calculateParabolicLanding
 *   - Parabolic ejection ghost animation using cubic-bezier(0.34, 1.56, 0.64, 1)
 *   - Input cleared immediately and focus retained
 * - ESC key handling:
 *   - Collapses to mini dock (opacity: 0.3, translateY)
 *   - Clicking mini dock expands back to center and restores focus
 */

import { AtollNode, IAtollStore, Point } from '../state/types';
import { CanvasViewport } from '../canvas/CanvasViewport';
import { computeLandingCoordinates, calculateParabolicLanding } from '../math/coords';

export interface QuickCaptureBarOptions {
  container?: HTMLElement;
  store: IAtollStore;
  viewport: CanvasViewport;
}

export class QuickCaptureBar {
  private containerEl: HTMLElement;
  private store: IAtollStore;
  private viewport: CanvasViewport;

  private rootEl: HTMLElement;
  private barEl: HTMLElement;
  private inputEl: HTMLInputElement;
  private submitBtn: HTMLButtonElement;
  private sparkleEl: HTMLElement;

  private isMini = false;
  private ejectionCount = 0;
  private isMounted = false;

  constructor(
    optionsOrStore: QuickCaptureBarOptions | IAtollStore,
    viewportArg?: CanvasViewport,
    containerArg?: HTMLElement
  ) {
    if ('store' in optionsOrStore && 'viewport' in optionsOrStore) {
      this.store = optionsOrStore.store;
      this.viewport = optionsOrStore.viewport;
      this.containerEl = optionsOrStore.container ?? document.getElementById('app') ?? document.body;
    } else {
      this.store = optionsOrStore as IAtollStore;
      this.viewport = viewportArg!;
      this.containerEl = containerArg ?? document.getElementById('app') ?? document.body;
    }

    const dom = this.createDOM();
    this.rootEl = dom.root;
    this.barEl = dom.bar;
    this.inputEl = dom.input;
    this.submitBtn = dom.submitBtn;
    this.sparkleEl = dom.sparkle;

    this.bindEvents();
    this.mount();
  }

  private createDOM(): {
    root: HTMLElement;
    bar: HTMLElement;
    input: HTMLInputElement;
    submitBtn: HTMLButtonElement;
    sparkle: HTMLElement;
  } {
    const root = document.createElement('div');
    root.className = 'quick-capture-container state-center';
    root.setAttribute('data-interactive', 'true');

    const bar = document.createElement('div');
    bar.className = 'quick-capture-bar liquid-glass';
    bar.setAttribute('tabindex', '-1');

    const sparkle = document.createElement('div');
    sparkle.className = 'quick-capture-sparkle sparkle-icon';
    sparkle.innerHTML = '✦';
    sparkle.title = '영감 포착';

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'quick-capture-input';
    input.placeholder = '방금 무슨 생각 났어?';
    input.setAttribute('autofocus', 'true');
    input.autocomplete = 'off';
    input.spellcheck = false;

    const submitBtn = document.createElement('button');
    submitBtn.type = 'button';
    submitBtn.className = 'quick-capture-submit enter-btn';
    submitBtn.innerHTML = '⏎';
    submitBtn.title = '생각 사출 (Enter)';

    bar.appendChild(sparkle);
    bar.appendChild(input);
    bar.appendChild(submitBtn);
    root.appendChild(bar);

    return { root, bar, input, submitBtn, sparkle };
  }

  private bindEvents(): void {
    // 1. Prevent background canvas drag panning
    this.rootEl.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
    });

    // 2. Input Keyboard Navigation
    this.inputEl.addEventListener('keydown', (e: KeyboardEvent) => {
      // Korean IME guard: when composing, e.isComposing is true or keyCode is 229
      if (e.isComposing || e.keyCode === 229) {
        return;
      }

      if (e.key === 'Enter') {
        e.preventDefault();
        this.submit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.setMiniDock(true);
      }
    });

    // 3. Submit Button Click
    this.submitBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.submit();
    });

    // 4. Mini Dock Click Restoration
    this.rootEl.addEventListener('click', (e) => {
      if (this.isMini) {
        e.stopPropagation();
        this.setMiniDock(false);
      }
    });
  }

  /**
   * Submits the current thought: adds a node to the store and plays the ejection animation.
   */
  public submit(): void {
    const text = this.inputEl.value.trim();

    // Guard: empty text shake animation
    if (!text) {
      this.triggerShake();
      return;
    }

    // 1. Calculate landing coordinates
    const centerWorld = this.viewport.getViewportCenterWorld();
    let landed: Point;

    try {
      landed = computeLandingCoordinates(this.ejectionCount, centerWorld, {
        cardWidth: 240,
        cardHeight: 120,
        baseRadius: 160,
        stepRadius: 40,
      });
    } catch {
      landed = calculateParabolicLanding(this.ejectionCount, centerWorld, 160);
    }
    this.ejectionCount++;

    // 2. Generate and add new node to AtollStore
    const nodeId = `node-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const newNode: AtollNode = {
      id: nodeId,
      type: 'memo',
      x: landed.x,
      y: landed.y,
      width: 240,
      height: 120,
      title: '퀵 메모',
      content: text,
    };

    this.store.addNode(newNode);

    // 3. Trigger visual parabolic ejection ghost animation
    this.playEjectionAnimation(text, landed);

    // 4. Immediately clear input and retain focus
    this.inputEl.value = '';
    this.focus();
  }

  /**
   * Triggers a momentary shake animation when empty text is submitted.
   */
  private triggerShake(): void {
    this.barEl.classList.remove('is-shaking');
    // Force reflow
    void this.barEl.offsetWidth;
    this.barEl.classList.add('is-shaking');
    setTimeout(() => {
      this.barEl.classList.remove('is-shaking');
    }, 400);
  }

  /**
   * Spawns an ephemeral ghost card that flies from the QuickCaptureBar to the landing coordinates.
   */
  private playEjectionAnimation(text: string, targetWorld: Point): void {
    const barRect = this.barEl.getBoundingClientRect?.() ?? {
      left: window.innerWidth ? window.innerWidth / 2 - 290 : 200,
      top: window.innerHeight ? window.innerHeight * 0.42 - 28 : 200,
      width: 580,
      height: 56,
    };

    const targetScreen = this.viewport.worldToScreen(targetWorld);

    const ghost = document.createElement('div');
    ghost.className = 'canvas-ejecting-ghost liquid-glass';
    ghost.style.position = 'fixed';
    ghost.style.left = `${barRect.left + barRect.width / 2 - 120}px`;
    ghost.style.top = `${barRect.top}px`;
    ghost.style.width = '240px';
    ghost.style.height = '120px';
    ghost.style.pointerEvents = 'none';
    ghost.style.zIndex = 'var(--z-canvas-ejecting-ghost, 100)';
    ghost.style.transform = 'scale(0.3) translateY(0px)';
    ghost.style.opacity = '1';
    ghost.style.transition = 'transform 0.6s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.6s ease-out';

    ghost.innerHTML = `
      <div class="node-header" style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">💡 퀵 메모</div>
      <div class="node-content" style="font-size: 13px; color: var(--text-primary);">${this.escapeHtml(text)}</div>
    `;

    document.body.appendChild(ghost);

    // Trigger transition on next frame
    requestAnimationFrame(() => {
      const deltaX = targetScreen.x - (barRect.left + barRect.width / 2 - 120);
      const deltaY = targetScreen.y - barRect.top;
      ghost.style.transform = `translate(${deltaX}px, ${deltaY}px) scale(1.0)`;
      ghost.style.opacity = '0.95';
    });

    const cleanup = () => {
      if (ghost.parentElement) {
        ghost.parentElement.removeChild(ghost);
      }
    };

    ghost.addEventListener('transitionend', cleanup, { once: true });
    setTimeout(cleanup, 650);
  }

  public setMiniDock(mini: boolean): void {
    this.isMini = mini;
    if (mini) {
      this.rootEl.classList.remove('state-center');
      this.rootEl.classList.add('state-mini-dock');
      this.barEl.classList.add('is-mini-dock');
    } else {
      this.rootEl.classList.remove('state-mini-dock');
      this.rootEl.classList.add('state-center');
      this.barEl.classList.remove('is-mini-dock');
      this.focus();
    }
  }

  public focus(): void {
    // Schedule focus to ensure DOM is ready
    requestAnimationFrame(() => {
      this.inputEl.focus();
    });
  }

  public mount(): void {
    if (!this.isMounted && this.containerEl) {
      this.containerEl.appendChild(this.rootEl);
      this.isMounted = true;
      this.focus();
    }
  }

  public destroy(): void {
    if (this.rootEl.parentElement) {
      this.rootEl.parentElement.removeChild(this.rootEl);
    }
    this.isMounted = false;
  }

  public getElement(): HTMLElement {
    return this.rootEl;
  }

  public getInputElement(): HTMLInputElement {
    return this.inputEl;
  }

  public getSparkleElement(): HTMLElement {
    return this.sparkleEl;
  }

  public isMiniDockState(): boolean {
    return this.isMini;
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
}
