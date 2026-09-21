/**
 * src/components/CompoundStackNode.ts
 * Project Atoll - Compound Stack Node Component (R-M3B)
 *
 * Requirements:
 * - 3-tier vertical stack:
 *   1. 💡 Memo Tier: Double-click for inline editing (textarea/contenteditable).
 *   2. 💻 Code Sandbox Tier: JetBrains Mono, JS language badge, [돌려보기 ▶] button.
 *   3. 🖼️ Preview Tier: Displays sandbox result, error, and execution duration.
 * - Rigid drag via top header moves all 3 tiers together (store.updateNodePosition).
 * - Dragging child tier cards horizontally > 24px triggers store.detachFromStack().
 * - Subscribes or coordinates with AtollStore for clean auto-dissolving and repacking.
 */

import { AtollNode, CompoundStack, IAtollStore, Point } from '../state/types';
import { runCodeSandbox, ExecutionResult } from '../sandbox/runner';

export interface CompoundStackNodeOptions {
  container: HTMLElement;
  store: IAtollStore;
  stack: CompoundStack;
  nodes: AtollNode[];
  onDetach?: (stackId: string, nodeId: string, newPos: Point) => void;
}

export class CompoundStackNode {
  public readonly element: HTMLElement;
  private container: HTMLElement;
  private store: IAtollStore;
  private stack: CompoundStack;
  private nodes: AtollNode[];
  private onDetach?: (stackId: string, nodeId: string, newPos: Point) => void;

  private memoNode?: AtollNode;
  private codeNode?: AtollNode;
  private previewNode?: AtollNode;

  private memoBodyEl!: HTMLElement;
  private codeEditorEl!: HTMLTextAreaElement;
  private previewBodyEl!: HTMLElement;
  private previewBadgeEl!: HTMLElement;
  private runBtnEl!: HTMLButtonElement;

  private isMounted = false;

  constructor(options: CompoundStackNodeOptions) {
    this.container = options.container;
    this.store = options.store;
    this.stack = { ...options.stack };
    this.nodes = options.nodes.map((n) => ({ ...n }));
    this.onDetach = options.onDetach;

    this.classifyNodes();
    this.element = this.createDOM();
    this.attachEventListeners();
    this.mount();
  }

  private classifyNodes(): void {
    for (const node of this.nodes) {
      if (node.type === 'memo') {
        this.memoNode = node;
      } else if (node.type === 'code') {
        this.codeNode = node;
      } else if (node.type === 'preview') {
        this.previewNode = node;
      }
    }

    // Fallback classification by order if types are not strictly assigned
    if (!this.memoNode && this.nodes[0]) this.memoNode = this.nodes[0];
    if (!this.codeNode && this.nodes[1]) this.codeNode = this.nodes[1];
    if (!this.previewNode && this.nodes[2]) this.previewNode = this.nodes[2];
  }

  private createDOM(): HTMLElement {
    const root = document.createElement('div');
    root.className = 'compound-stack-node canvas-node glass-node';
    root.setAttribute('data-stack-id', this.stack.id);
    root.setAttribute('data-node-type', 'stack');
    root.setAttribute('data-interactive', 'true');

    const firstNode = this.nodes[0] || { x: this.stack.x || 0, y: this.stack.y || 0, width: 280, height: 100 };
    root.style.position = 'absolute';
    root.style.left = `${this.stack.x ?? firstNode.x}px`;
    root.style.top = `${this.stack.y ?? firstNode.y}px`;
    root.style.width = `${firstNode.width || 280}px`;

    // -------------------------------------------------------------------------
    // Tier 1: 💡 Memo Tier
    // -------------------------------------------------------------------------
    const tierMemo = document.createElement('div');
    tierMemo.className = 'stack-tier tier-memo';
    if (this.memoNode) tierMemo.setAttribute('data-node-id', this.memoNode.id);

    const memoHeader = document.createElement('div');
    memoHeader.className = 'tier-header stack-drag-handle';
    memoHeader.innerHTML = `
      <span class="tier-icon">💡</span>
      <span class="tier-title">${this.escapeHtml(this.memoNode?.title || '메모')}</span>
      <span class="stack-drag-hint" style="margin-left: auto; font-size: 10px; opacity: 0.6;">✢ 스택 이동</span>
    `;

    this.memoBodyEl = document.createElement('div');
    this.memoBodyEl.className = 'tier-body memo-editable';
    this.memoBodyEl.title = '더블클릭하여 메모 편집';
    this.memoBodyEl.innerHTML = `<span class="memo-display-text">${this.escapeHtml(this.memoNode?.content || '아이디어 메모 작성... (더블클릭)')}</span>`;

    tierMemo.appendChild(memoHeader);
    tierMemo.appendChild(this.memoBodyEl);
    root.appendChild(tierMemo);

    // -------------------------------------------------------------------------
    // Tier 2: 💻 Code Tier
    // -------------------------------------------------------------------------
    const tierCode = document.createElement('div');
    tierCode.className = 'stack-tier tier-code';
    if (this.codeNode) tierCode.setAttribute('data-node-id', this.codeNode.id);

    const codeHeader = document.createElement('div');
    codeHeader.className = 'tier-header';
    codeHeader.innerHTML = `
      <span class="tier-icon">💻</span>
      <span class="badge-lang">JS</span>
      <div class="tier-detach-handle" data-tier="code" title="우측으로 24px 이상 드래그하여 분리">⋮⋮</div>
    `;

    this.runBtnEl = document.createElement('button');
    this.runBtnEl.type = 'button';
    this.runBtnEl.className = 'btn-run-code sandbox-run-btn';
    this.runBtnEl.innerHTML = '돌려보기 ▶';

    codeHeader.insertBefore(this.runBtnEl, codeHeader.querySelector('.tier-detach-handle'));

    const codeBody = document.createElement('div');
    codeBody.className = 'tier-body code-body';

    this.codeEditorEl = document.createElement('textarea');
    this.codeEditorEl.className = 'tier-code-editor';
    this.codeEditorEl.spellcheck = false;
    this.codeEditorEl.value = this.codeNode?.content || 'return 40 + 2;';

    codeBody.appendChild(this.codeEditorEl);
    tierCode.appendChild(codeHeader);
    tierCode.appendChild(codeBody);
    root.appendChild(tierCode);

    // -------------------------------------------------------------------------
    // Tier 3: 🖼️ Preview Tier
    // -------------------------------------------------------------------------
    const tierPreview = document.createElement('div');
    tierPreview.className = 'stack-tier tier-preview';
    if (this.previewNode) tierPreview.setAttribute('data-node-id', this.previewNode.id);

    const previewHeader = document.createElement('div');
    previewHeader.className = 'tier-header';

    const execTime = (this.previewNode?.metadata?.executionTimeMs as number) ?? null;
    previewHeader.innerHTML = `
      <span class="tier-icon">🖼️</span>
      <span class="tier-title">실행 결과</span>
      <span class="execution-time-badge">${execTime !== null ? `${execTime}ms` : ''}</span>
      <div class="tier-detach-handle" data-tier="preview" title="우측으로 24px 이상 드래그하여 분리">⋮⋮</div>
    `;
    this.previewBadgeEl = previewHeader.querySelector('.execution-time-badge') as HTMLElement;

    this.previewBodyEl = document.createElement('div');
    this.previewBodyEl.className = 'tier-body preview-output';
    this.previewBodyEl.textContent = this.previewNode?.content || '실행 대기 중...';

    tierPreview.appendChild(previewHeader);
    tierPreview.appendChild(this.previewBodyEl);
    root.appendChild(tierPreview);

    return root;
  }

  private attachEventListeners(): void {
    // 1. Prevent background viewport panning
    this.element.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
    });

    // 2. Rigid Stack Drag via Top Header (.stack-drag-handle)
    const headerEl = this.element.querySelector('.stack-drag-handle') as HTMLElement;
    if (headerEl) {
      this.attachStackDrag(headerEl);
    }

    // 3. Child Tier Drag & Ejection (> 24px)
    const codeDetachHandle = this.element.querySelector('.tier-detach-handle[data-tier="code"]') as HTMLElement;
    if (codeDetachHandle && this.codeNode) {
      this.attachChildDetach(codeDetachHandle, this.codeNode, this.element.querySelector('.tier-code') as HTMLElement);
    }

    const previewDetachHandle = this.element.querySelector('.tier-detach-handle[data-tier="preview"]') as HTMLElement;
    if (previewDetachHandle && this.previewNode) {
      this.attachChildDetach(previewDetachHandle, this.previewNode, this.element.querySelector('.tier-preview') as HTMLElement);
    }

    // 4. Memo Inline Editing on Double Click
    this.memoBodyEl.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      this.enterMemoEditMode();
    });

    // 5. Code Editor Auto Sync
    this.codeEditorEl.addEventListener('input', () => {
      if (this.codeNode) {
        this.codeNode.content = this.codeEditorEl.value;
        this.store.addNode({
          ...this.codeNode,
          content: this.codeEditorEl.value,
        });
      }
    });

    // 6. Run Code Button
    this.runBtnEl.addEventListener('click', async (e) => {
      e.stopPropagation();
      await this.runCode();
    });
  }

  /**
   * Enables rigid dragging of the entire compound stack using pointer events.
   */
  private attachStackDrag(handle: HTMLElement): void {
    let isDragging = false;
    let startPointerX = 0;
    let startPointerY = 0;
    const initialPositions = new Map<string, Point>();
    let initialStackX = 0;
    let initialStackY = 0;

    handle.style.cursor = 'grab';

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      isDragging = true;
      startPointerX = e.clientX;
      startPointerY = e.clientY;
      handle.style.cursor = 'grabbing';

      const rect = this.element.getBoundingClientRect();
      const parentRect = this.element.offsetParent?.getBoundingClientRect() ?? { left: 0, top: 0 };
      initialStackX = rect.left - parentRect.left;
      initialStackY = rect.top - parentRect.top;

      initialPositions.clear();
      for (const node of this.nodes) {
        const latest = this.store.getState().nodes[node.id];
        if (latest) {
          node.x = latest.x;
          node.y = latest.y;
        }
        initialPositions.set(node.id, { x: node.x, y: node.y });
      }

      try {
        handle.setPointerCapture(e.pointerId);
      } catch {
        // Safe fallback in test environments
      }

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;

      const deltaX = e.clientX - startPointerX;
      const deltaY = e.clientY - startPointerY;

      // Update DOM visually
      this.element.style.left = `${initialStackX + deltaX}px`;
      this.element.style.top = `${initialStackY + deltaY}px`;

      // Synchronize all tier nodes into AtollStore rigidly
      for (const node of this.nodes) {
        const init = initialPositions.get(node.id);
        if (init) {
          const nextX = init.x + deltaX;
          const nextY = init.y + deltaY;
          node.x = nextX;
          node.y = nextY;
          this.store.updateNodePosition(node.id, nextX, nextY);
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!isDragging) return;
      isDragging = false;
      handle.style.cursor = 'grab';

      try {
        handle.releasePointerCapture(e.pointerId);
      } catch {
        // Safe fallback
      }

      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };

    handle.addEventListener('pointerdown', onPointerDown);
  }

  /**
   * Attaches detachment drag handler to child tier handles.
   * If dragged horizontally > 24px, the child card is detached from the stack.
   */
  private attachChildDetach(handle: HTMLElement, targetNode: AtollNode, tierEl: HTMLElement): void {
    let isDragging = false;
    let startPointerX = 0;
    let startPointerY = 0;

    handle.style.cursor = 'ew-resize';

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      isDragging = true;
      startPointerX = e.clientX;
      startPointerY = e.clientY;

      try {
        handle.setPointerCapture(e.pointerId);
      } catch {
        // Fallback
      }

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const deltaX = e.clientX - startPointerX;

      // Show visual detachment feedback when threshold > 24px
      if (deltaX > 24) {
        tierEl.classList.add('is-detaching');
        tierEl.style.transform = `translateX(${deltaX}px)`;
      } else {
        tierEl.classList.remove('is-detaching');
        tierEl.style.transform = deltaX > 0 ? `translateX(${deltaX}px)` : 'none';
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!isDragging) return;
      isDragging = false;

      try {
        handle.releasePointerCapture(e.pointerId);
      } catch {
        // Fallback
      }

      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);

      const deltaX = e.clientX - startPointerX;
      const deltaY = e.clientY - startPointerY;

      tierEl.classList.remove('is-detaching');
      tierEl.style.transform = 'none';

      // Threshold check: detachment only occurs if horizontal drag exceeds 24px
      if (deltaX > 24) {
        const newX = targetNode.x + deltaX;
        const newY = targetNode.y + deltaY;

        // 1. Call custom onDetach callback if provided
        if (this.onDetach) {
          this.onDetach(this.stack.id, targetNode.id, { x: newX, y: newY });
        }

        // 2. Delegate detachment and auto-repacking to AtollStore
        this.store.detachFromStack(this.stack.id, targetNode.id, { x: newX, y: newY });

        // 3. Remove the tier element visually from this stack node
        if (tierEl.parentElement) {
          tierEl.parentElement.removeChild(tierEl);
        }

        // Update local state: re-sync remaining nodes with repacked store state
        this.nodes = this.nodes
          .filter((n) => n.id !== targetNode.id)
          .map((n) => this.store.getState().nodes[n.id] ?? n);

        const updatedStack = this.store.getState().stacks[this.stack.id];
        if (updatedStack) {
          this.stack = { ...updatedStack };
        }

        if (this.memoNode?.id === targetNode.id) this.memoNode = undefined;
        if (this.codeNode?.id === targetNode.id) this.codeNode = undefined;
        if (this.previewNode?.id === targetNode.id) this.previewNode = undefined;
        if (this.memoNode) this.memoNode = this.store.getState().nodes[this.memoNode.id] ?? this.memoNode;
        if (this.codeNode) this.codeNode = this.store.getState().nodes[this.codeNode.id] ?? this.codeNode;
        if (this.previewNode) this.previewNode = this.store.getState().nodes[this.previewNode.id] ?? this.previewNode;
      }
    };

    handle.addEventListener('pointerdown', onPointerDown);
  }

  /**
   * Switches memo display into an inline textarea for editing.
   */
  private enterMemoEditMode(): void {
    const currentText = this.memoNode?.content || '';
    const textarea = document.createElement('textarea');
    textarea.className = 'memo-inline-editor';
    textarea.value = currentText;
    textarea.style.width = '100%';
    textarea.style.minHeight = '60px';
    textarea.style.background = 'rgba(0, 0, 0, 0.4)';
    textarea.style.color = 'var(--text-primary)';
    textarea.style.border = '1px solid var(--accent-lime)';
    textarea.style.borderRadius = 'var(--radius-sm, 8px)';
    textarea.style.padding = '6px 8px';
    textarea.style.fontSize = '12px';
    textarea.style.fontFamily = 'var(--font-sans)';
    textarea.style.resize = 'vertical';
    textarea.style.outline = 'none';

    this.memoBodyEl.innerHTML = '';
    this.memoBodyEl.appendChild(textarea);
    textarea.focus();
    textarea.select();

    const commitEdit = () => {
      const newText = textarea.value.trim();
      if (this.memoNode) {
        this.memoNode.content = newText;
        this.store.addNode({
          ...this.memoNode,
          content: newText,
        });
      }
      this.memoBodyEl.innerHTML = `<span class="memo-display-text">${this.escapeHtml(newText || '아이디어 메모 작성... (더블클릭)')}</span>`;
    };

    textarea.addEventListener('blur', commitEdit, { once: true });
    textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        textarea.blur();
      } else if (e.key === 'Escape') {
        // Revert
        this.memoBodyEl.innerHTML = `<span class="memo-display-text">${this.escapeHtml(currentText || '아이디어 메모 작성... (더블클릭)')}</span>`;
      }
    });
  }

  /**
   * Executes the code from the Code Tier using runner.ts and renders the output in the Preview Tier.
   */
  public async runCode(): Promise<ExecutionResult> {
    const code = this.codeEditorEl.value;

    this.runBtnEl.disabled = true;
    this.runBtnEl.textContent = '실행 중...';

    try {
      const result = await runCodeSandbox(code);

      // Format preview text
      let outputText: string;
      if (result.success) {
        if (result.output !== undefined) {
          if (typeof result.output === 'object' && result.output !== null) {
            try {
              outputText = JSON.stringify(result.output, null, 2);
            } catch {
              outputText = String(result.output);
            }
          } else {
            outputText = String(result.output);
          }
        } else if (result.logs.length > 0) {
          outputText = result.logs.join('\n');
        } else {
          outputText = 'undefined';
        }
      } else {
        outputText = `Error: ${result.error || 'Unknown runtime error'}`;
      }

      // Update Preview DOM
      this.previewBodyEl.textContent = outputText;
      if (!result.success) {
        this.previewBodyEl.classList.add('has-error');
      } else {
        this.previewBodyEl.classList.remove('has-error');
      }

      if (this.previewBadgeEl) {
        this.previewBadgeEl.textContent = `${result.executionTimeMs}ms`;
      }

      // Synchronize Preview Node to AtollStore
      if (this.previewNode) {
        this.previewNode = {
          ...this.previewNode,
          content: outputText,
          metadata: {
            ...(this.previewNode.metadata || {}),
            executionTimeMs: result.executionTimeMs,
            success: result.success,
            logs: result.logs,
          },
        };
        this.store.addNode(this.previewNode);
      }

      return result;
    } finally {
      this.runBtnEl.disabled = false;
      this.runBtnEl.textContent = '돌려보기 ▶';
    }
  }

  public updatePosition(x: number, y: number): void {
    this.element.style.left = `${x}px`;
    this.element.style.top = `${y}px`;
    this.stack.x = x;
    this.stack.y = y;

    for (const node of this.nodes) {
      this.store.updateNodePosition(node.id, x, y);
    }
  }

  public mount(): void {
    if (!this.isMounted && this.container) {
      this.container.appendChild(this.element);
      this.isMounted = true;
    }
  }

  public destroy(): void {
    if (this.element.parentElement) {
      this.element.parentElement.removeChild(this.element);
    }
    this.isMounted = false;
  }

  public getElement(): HTMLElement {
    return this.element;
  }

  public getStack(): CompoundStack {
    return { ...this.stack };
  }

  public getNodes(): AtollNode[] {
    return this.nodes.map((n) => ({ ...n }));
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
