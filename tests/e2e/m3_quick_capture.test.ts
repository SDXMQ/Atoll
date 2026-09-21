/**
 * tests/e2e/m3_quick_capture.test.ts
 * Project Atoll - Milestone 3 Comprehensive Verification Suite
 *
 * Covers:
 * 1. R-M3C: JS Sandbox Runner (runCodeSandbox, executeCodeSync, error handling, console intercept)
 * 2. R-M3A: QuickCaptureBar (Enter ejection, IME guard, parabolic landing, ESC mini dock)
 * 3. R-M3B: CompoundStackNode (3-tier stack, inline memo edit, code run, rigid drag, 24px detach)
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { runCodeSandbox, executeCodeSync } from '../../src/sandbox/runner';
import { QuickCaptureBar } from '../../src/components/QuickCaptureBar';
import { CompoundStackNode } from '../../src/components/CompoundStackNode';
import { AtollStore } from '../../src/state/store';
import { CanvasViewport } from '../../src/canvas/CanvasViewport';
import { AtollNode } from '../../src/state/types';

describe('Milestone 3 Suite: Core Interaction & Sandbox', () => {
  let container: HTMLElement;
  let store: AtollStore;
  let viewport: CanvasViewport;

  beforeEach(() => {
    document.body.innerHTML = '<div id="app"></div>';
    container = document.getElementById('app')!;
    store = new AtollStore();
    viewport = new CanvasViewport(container, store);
  });

  // ===========================================================================
  // 1. R-M3C: JS Sandbox Runner Verification
  // ===========================================================================
  describe('R-M3C: JS Sandbox Runner', () => {
    it('executes valid JavaScript expression and returns correct output', async () => {
      const res = await runCodeSandbox('return 40 + 2;');
      expect(res.success).toBe(true);
      expect(res.output).toBe(42);
      expect(res.executionTimeMs).toBeGreaterThanOrEqual(0);
    });

    it('intercepts console.log, console.warn, and console.error', async () => {
      const code = `
        console.log("hello", "world");
        console.warn("caution flag");
        console.error("something went wrong");
        return "logged";
      `;
      const res = await runCodeSandbox(code);
      expect(res.success).toBe(true);
      expect(res.output).toBe('logged');
      expect(res.logs).toHaveLength(3);
      expect(res.logs[0]).toBe('hello world');
      expect(res.logs[1]).toBe('[WARN] caution flag');
      expect(res.logs[2]).toBe('[ERROR] something went wrong');
    });

    it('safely handles circular references in console.log arguments', async () => {
      const code = `
        const a: any = {};
        a.self = a;
        console.log(a);
        return true;
      `;
      // JavaScript equivalent without TS annotation
      const res = await runCodeSandbox(`
        const a = {};
        a.self = a;
        console.log(a);
        return true;
      `);
      expect(res.success).toBe(true);
      expect(res.logs[0]).toContain('[Circular]');
    });

    it('captures runtime exceptions without crashing process', async () => {
      const res = await runCodeSandbox('throw new Error("Calculation failure");');
      expect(res.success).toBe(false);
      expect(res.output).toBeNull();
      expect(res.error).toContain('Calculation failure');
      expect(res.executionTimeMs).toBeGreaterThanOrEqual(0);
    });

    it('captures primitive string exceptions', async () => {
      const res = await runCodeSandbox('throw "Fatal primitive string";');
      expect(res.success).toBe(false);
      expect(res.output).toBeNull();
      expect(res.error).toBe('Fatal primitive string');
    });

    it('enforces strict mode (prevents implicit globals)', async () => {
      const res = await runCodeSandbox('undeclaredVar = 100;');
      expect(res.success).toBe(false);
      expect(res.error).toBeDefined();
    });

    it('handles async Promise returns cleanly', async () => {
      const res = await runCodeSandbox('return Promise.resolve("async success");');
      expect(res.success).toBe(true);
      expect(res.output).toBe('async success');
    });

    it('executes synchronously via executeCodeSync', () => {
      const res = executeCodeSync('console.log("sync log"); return 123 * 2;');
      expect(res.success).toBe(true);
      expect(res.output).toBe(246);
      expect(res.logs[0]).toBe('sync log');
    });
  });

  // ===========================================================================
  // 2. R-M3A: QuickCaptureBar Verification
  // ===========================================================================
  describe('R-M3A: QuickCaptureBar', () => {
    it('initializes with correct DOM structure, placeholder, and styling', () => {
      const qcb = new QuickCaptureBar({ container, store, viewport });
      const rootEl = qcb.getElement();
      expect(rootEl.classList.contains('quick-capture-container')).toBe(true);
      expect(rootEl.classList.contains('state-center')).toBe(true);

      const inputEl = qcb.getInputElement();
      expect(inputEl.placeholder).toBe('방금 무슨 생각 났어?');
      expect(rootEl.querySelector('.quick-capture-sparkle')).not.toBeNull();
      expect(rootEl.querySelector('.quick-capture-submit')).not.toBeNull();
    });

    it('stops pointerdown propagation to prevent viewport background panning', () => {
      const qcb = new QuickCaptureBar({ container, store, viewport });
      const rootEl = qcb.getElement();

      const event = new PointerEvent('pointerdown', { bubbles: true, cancelable: true });
      const stopSpy = vi.spyOn(event, 'stopPropagation');
      rootEl.dispatchEvent(event);

      expect(stopSpy).toHaveBeenCalled();
    });

    it('ignores empty input submissions without creating nodes', () => {
      const qcb = new QuickCaptureBar({ container, store, viewport });
      const inputEl = qcb.getInputElement();
      inputEl.value = '   ';

      const enterEvent = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
      inputEl.dispatchEvent(enterEvent);

      expect(Object.keys(store.getState().nodes)).toHaveLength(0);
      expect(qcb.getElement().querySelector('.quick-capture-bar')?.classList.contains('is-shaking')).toBe(true);
    });

    it('blocks Enter submission when Korean IME composition is in progress', () => {
      const qcb = new QuickCaptureBar({ container, store, viewport });
      const inputEl = qcb.getInputElement();
      inputEl.value = '한글 입력 중';

      // 1. Event with isComposing: true
      const composingEvent = new KeyboardEvent('keydown', {
        key: 'Enter',
        isComposing: true,
        bubbles: true,
      });
      inputEl.dispatchEvent(composingEvent);
      expect(Object.keys(store.getState().nodes)).toHaveLength(0);

      // 2. Event with keyCode: 229
      const ime229Event = new KeyboardEvent('keydown', {
        key: 'Enter',
        keyCode: 229,
        bubbles: true,
      } as any);
      inputEl.dispatchEvent(ime229Event);
      expect(Object.keys(store.getState().nodes)).toHaveLength(0);
    });

    it('creates a node on Enter and resets input field', () => {
      const qcb = new QuickCaptureBar({ container, store, viewport });
      const inputEl = qcb.getInputElement();
      inputEl.value = '마찰 없는 생각 포착';

      const enterEvent = new KeyboardEvent('keydown', {
        key: 'Enter',
        isComposing: false,
        bubbles: true,
      });
      inputEl.dispatchEvent(enterEvent);

      const nodes = Object.values(store.getState().nodes);
      expect(nodes).toHaveLength(1);
      expect(nodes[0].content).toBe('마찰 없는 생각 포착');
      expect(inputEl.value).toBe('');
    });

    it('calculates dispersed parabolic landing coordinates on consecutive ejections', () => {
      const qcb = new QuickCaptureBar({ container, store, viewport });
      const inputEl = qcb.getInputElement();

      for (let i = 0; i < 3; i++) {
        inputEl.value = `Idea #${i + 1}`;
        inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      }

      const nodes = Object.values(store.getState().nodes);
      expect(nodes).toHaveLength(3);

      // Ensure nodes do not have identical coordinates
      const positions = nodes.map((n) => `${n.x},${n.y}`);
      const uniquePositions = new Set(positions);
      expect(uniquePositions.size).toBe(3);
    });

    it('collapses to mini dock on Escape key and restores on click', () => {
      const qcb = new QuickCaptureBar({ container, store, viewport });
      const inputEl = qcb.getInputElement();
      const rootEl = qcb.getElement();

      // Press Escape
      inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(qcb.isMiniDockState()).toBe(true);
      expect(rootEl.classList.contains('state-mini-dock')).toBe(true);
      expect(rootEl.classList.contains('state-center')).toBe(false);

      // Click mini dock to restore
      rootEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(qcb.isMiniDockState()).toBe(false);
      expect(rootEl.classList.contains('state-center')).toBe(true);
      expect(rootEl.classList.contains('state-mini-dock')).toBe(false);
    });
  });

  // ===========================================================================
  // 3. R-M3B: CompoundStackNode Verification
  // ===========================================================================
  describe('R-M3B: CompoundStackNode', () => {
    let memoNode: AtollNode;
    let codeNode: AtollNode;
    let previewNode: AtollNode;

    beforeEach(() => {
      memoNode = {
        id: 'memo-1',
        type: 'memo',
        x: 100,
        y: 100,
        width: 280,
        height: 80,
        title: '구현 기획',
        content: '3단 스택 노드 기획',
      };
      codeNode = {
        id: 'code-1',
        type: 'code',
        x: 100,
        y: 180,
        width: 280,
        height: 120,
        content: 'return 21 * 2;',
      };
      previewNode = {
        id: 'prev-1',
        type: 'preview',
        x: 100,
        y: 300,
        width: 280,
        height: 80,
        content: '대기 중',
      };

      store.addNode(memoNode);
      store.addNode(codeNode);
      store.addNode(previewNode);
      store.combineToStack('stack-alpha', [memoNode.id, codeNode.id, previewNode.id]);
    });

    it('renders all 3 tiers: Memo (💡), Code (💻), Preview (🖼️)', () => {
      const stackNode = new CompoundStackNode({
        container,
        store,
        stack: store.getState().stacks['stack-alpha'],
        nodes: [memoNode, codeNode, previewNode],
      });

      const element = stackNode.getElement();
      expect(element.querySelector('.tier-memo')).not.toBeNull();
      expect(element.querySelector('.tier-code')).not.toBeNull();
      expect(element.querySelector('.tier-preview')).not.toBeNull();
      expect(element.querySelector('.badge-lang')?.textContent).toBe('JS');
      expect(element.querySelector('.btn-run-code')?.textContent).toBe('돌려보기 ▶');
    });

    it('runs code in sandbox and updates preview tier on run button click', async () => {
      const stackNode = new CompoundStackNode({
        container,
        store,
        stack: store.getState().stacks['stack-alpha'],
        nodes: [memoNode, codeNode, previewNode],
      });

      const res = await stackNode.runCode();
      expect(res.success).toBe(true);
      expect(res.output).toBe(42);

      const previewEl = stackNode.getElement().querySelector('.preview-output');
      expect(previewEl?.textContent).toBe('42');

      // Check store state synchronization
      const updatedPreview = store.getState().nodes['prev-1'];
      expect(updatedPreview.content).toBe('42');
      expect(updatedPreview.metadata?.success).toBe(true);
    });

    it('renders runtime error in preview tier when code fails', async () => {
      const stackNode = new CompoundStackNode({
        container,
        store,
        stack: store.getState().stacks['stack-alpha'],
        nodes: [memoNode, codeNode, previewNode],
      });

      const editor = stackNode.getElement().querySelector('.tier-code-editor') as HTMLTextAreaElement;
      editor.value = 'throw new Error("Sandbox explosion");';
      editor.dispatchEvent(new Event('input'));

      const res = await stackNode.runCode();
      expect(res.success).toBe(false);

      const previewEl = stackNode.getElement().querySelector('.preview-output');
      expect(previewEl?.textContent).toContain('Sandbox explosion');
      expect(previewEl?.classList.contains('has-error')).toBe(true);
    });

    it('rigidly moves all tiers together via updatePosition', () => {
      const stackNode = new CompoundStackNode({
        container,
        store,
        stack: store.getState().stacks['stack-alpha'],
        nodes: [memoNode, codeNode, previewNode],
      });

      stackNode.updatePosition(250, 350);

      expect(store.getState().nodes['memo-1'].x).toBe(250);
      expect(store.getState().nodes['memo-1'].y).toBe(350);
      expect(store.getState().nodes['code-1'].x).toBe(250);
      expect(store.getState().nodes['code-1'].y).toBe(350);
      expect(store.getState().nodes['prev-1'].x).toBe(250);
      expect(store.getState().nodes['prev-1'].y).toBe(350);
    });

    it('detaches child node when horizontal drag exceeds 24px threshold', () => {
      let detachedData: { stackId: string; nodeId: string; newPos: { x: number; y: number } } | null = null;

      const stackNode = new CompoundStackNode({
        container,
        store,
        stack: store.getState().stacks['stack-alpha'],
        nodes: [memoNode, codeNode, previewNode],
        onDetach: (stackId, nodeId, newPos) => {
          detachedData = { stackId, nodeId, newPos };
        },
      });

      const detachHandle = stackNode.getElement().querySelector('.tier-detach-handle[data-tier="code"]') as HTMLElement;

      // 1. Simulate pointerdown at (100, 100)
      detachHandle.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 100, bubbles: true }));

      // 2. Simulate pointermove to (130, 100) -> deltaX = 30px > 24px threshold
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 130, clientY: 100, bubbles: true }));

      // 3. Simulate pointerup
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: 130, clientY: 100, bubbles: true }));

      // Verification: detachment triggered
      expect(detachedData).not.toBeNull();
      expect(detachedData!.nodeId).toBe('code-1');
      expect(detachedData!.newPos.x).toBe(codeNode.x + 30);

      // Verify store state: stack nodeIds updated
      expect(store.getState().stacks['stack-alpha'].nodeIds).toEqual(['memo-1', 'prev-1']);
      expect(store.getState().nodes['code-1'].x).toBe(codeNode.x + 30);
    });

    it('does NOT detach child node when horizontal drag is within 24px threshold', () => {
      let detachedCalled = false;

      const stackNode = new CompoundStackNode({
        container,
        store,
        stack: store.getState().stacks['stack-alpha'],
        nodes: [memoNode, codeNode, previewNode],
        onDetach: () => {
          detachedCalled = true;
        },
      });

      const detachHandle = stackNode.getElement().querySelector('.tier-detach-handle[data-tier="code"]') as HTMLElement;

      // Drag delta = 15px (<= 24px)
      detachHandle.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 100, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 115, clientY: 100, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: 115, clientY: 100, bubbles: true }));

      expect(detachedCalled).toBe(false);
      expect(store.getState().stacks['stack-alpha'].nodeIds).toContain('code-1');
    });
  });
});
