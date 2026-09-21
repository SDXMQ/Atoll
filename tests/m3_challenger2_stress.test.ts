/**
 * tests/m3_challenger2_stress.test.ts
 * Project Atoll - Milestone 3 Empirical Challenger 2 Adversarial Stress Test Suite
 *
 * Target Components:
 * 1. QuickCaptureBar (R-M3A)
 *    - Korean IME composition duplicate enter defense (isComposing, keyCode 229, compositionend)
 *    - Whitespace & blank input repeated submissions & shake animation
 *    - 100 & 500 consecutive rapid ejections: node coordinate dispersal & DOM/memory leak verification
 *    - Mini dock repeated ESC/click toggle stress (100 iterations)
 * 2. CompoundStackNode (R-M3B)
 *    - Threshold <= 24px drag non-detachment oracle (boundary at 0, 10, 24px, negative delta)
 *    - Threshold > 24px drag detachment & store.detachFromStack call accuracy & auto-repack
 *    - Header multi-drag delta accumulation & rigid body invariant across sequential drag cycles
 *    - Post-detachment header drag: ensures detached tiers remain stationary while remaining tiers move
 *    - Memo inline editing & code sandbox runner integration stress
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { QuickCaptureBar } from '../src/components/QuickCaptureBar';
import { CompoundStackNode } from '../src/components/CompoundStackNode';
import { AtollStore } from '../src/state/store';
import { CanvasViewport } from '../src/canvas/CanvasViewport';
import { AtollNode } from '../src/state/types';

describe('Milestone 3 Challenger 2: Adversarial Stress Test Suite', () => {
  let container: HTMLElement;
  let store: AtollStore;
  let viewport: CanvasViewport;

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div id="app"></div>';
    container = document.getElementById('app')!;
    store = new AtollStore();
    viewport = new CanvasViewport(container, store);
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  // ===========================================================================
  // Section 1: QuickCaptureBar Adversarial Stress
  // ===========================================================================
  describe('QuickCaptureBar Adversarial Stress', () => {
    it('[QCB-1] Korean IME composition duplicate enter defense: suppresses during composition and emits exactly once on final enter', () => {
      const qcb = new QuickCaptureBar({ container, store, viewport });
      const inputEl = qcb.getInputElement();

      // 1. Simulate user typing Korean '한글'
      inputEl.value = '한글';

      // 2. Dispatch Enter with isComposing: true (standard browser IME behavior)
      const composingEnter1 = new KeyboardEvent('keydown', {
        key: 'Enter',
        isComposing: true,
        bubbles: true,
      });
      inputEl.dispatchEvent(composingEnter1);
      expect(Object.keys(store.getState().nodes)).toHaveLength(0);

      // 3. Dispatch Enter with keyCode: 229 (Chromium IME behavior during composition)
      const ime229Enter = new KeyboardEvent('keydown', {
        key: 'Enter',
        keyCode: 229,
        bubbles: true,
      } as any);
      inputEl.dispatchEvent(ime229Enter);
      expect(Object.keys(store.getState().nodes)).toHaveLength(0);

      // 4. Multiple rapid Enter spams while composing (user pounding Enter)
      for (let i = 0; i < 20; i++) {
        inputEl.dispatchEvent(new KeyboardEvent('keydown', {
          key: 'Enter',
          isComposing: true,
          keyCode: 229,
          bubbles: true,
        } as any));
      }
      expect(Object.keys(store.getState().nodes)).toHaveLength(0);

      // 5. Composition ends, followed by a legitimate Enter event
      inputEl.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '한글' }));
      const legitEnter = new KeyboardEvent('keydown', {
        key: 'Enter',
        isComposing: false,
        keyCode: 13,
        bubbles: true,
      });
      inputEl.dispatchEvent(legitEnter);

      // Must produce EXACTLY ONE node in the store
      const nodes = Object.values(store.getState().nodes);
      expect(nodes).toHaveLength(1);
      expect(nodes[0].content).toBe('한글');
      expect(inputEl.value).toBe('');
    });

    it('[QCB-2] Blank and whitespace-only repeated inputs: rejected with shake animation, zero nodes created', () => {
      const qcb = new QuickCaptureBar({ container, store, viewport });
      const inputEl = qcb.getInputElement();
      const barEl = qcb.getElement().querySelector('.quick-capture-bar') as HTMLElement;

      const emptyInputs = [
        '',
        '   ',
        '\t\t',
        '\n\r\n',
        '   \t  \n  ',
        '\u3000\u3000', // ideographic full-width space
      ];

      // 50 iterations of blank submits
      for (let i = 0; i < 50; i++) {
        const val = emptyInputs[i % emptyInputs.length];
        inputEl.value = val;
        inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

        expect(Object.keys(store.getState().nodes)).toHaveLength(0);
        expect(barEl.classList.contains('is-shaking')).toBe(true);

        // Fast-forward shake timeout (400ms)
        vi.advanceTimersByTime(400);
        expect(barEl.classList.contains('is-shaking')).toBe(false);
      }

      // Valid text with surrounding whitespace should be properly trimmed
      inputEl.value = '   Valid Idea In Whitespace   ';
      inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

      const nodes = Object.values(store.getState().nodes);
      expect(nodes).toHaveLength(1);
      expect(nodes[0].content).toBe('Valid Idea In Whitespace');
    });

    it('[QCB-3] 100 consecutive rapid ejections: coordinate dispersal oracle and zero DOM memory leaks', () => {
      const qcb = new QuickCaptureBar({ container, store, viewport });
      const inputEl = qcb.getInputElement();

      // Perform 100 rapid ejections
      for (let i = 0; i < 100; i++) {
        inputEl.value = `Stress Thought #${i + 1}`;
        inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      }

      const nodes = Object.values(store.getState().nodes);
      expect(nodes).toHaveLength(100);

      // Verify node IDs uniqueness
      const idSet = new Set(nodes.map((n) => n.id));
      expect(idSet.size).toBe(100);

      // Verify coordinate properties: all must be finite numbers, no NaNs
      const positions = nodes.map((n) => {
        expect(Number.isFinite(n.x)).toBe(true);
        expect(Number.isFinite(n.y)).toBe(true);
        return `${n.x},${n.y}`;
      });

      // Fermat's phyllotaxis / golden spiral coordinate dispersal: all 100 positions must be distinct!
      const uniquePositions = new Set(positions);
      expect(uniquePositions.size).toBe(100);

      // Verify radial distribution expands outward
      const centerWorld = viewport.getViewportCenterWorld();
      const distances = nodes.map((n) => {
        const dx = n.x + n.width / 2 - centerWorld.x;
        const dy = n.y + n.height / 2 - centerWorld.y;
        return Math.sqrt(dx * dx + dy * dy);
      });

      // Distances of later nodes should generally be greater than early nodes (spiral expansion)
      const earlyDistAvg = (distances[1] + distances[2] + distances[3]) / 3;
      const lateDistAvg = (distances[97] + distances[98] + distances[99]) / 3;
      expect(lateDistAvg).toBeGreaterThan(earlyDistAvg);

      // Memory leak verification: DOM ghost cleanup
      const ghostCountInitial = document.querySelectorAll('.canvas-ejecting-ghost').length;
      expect(ghostCountInitial).toBeGreaterThan(0);

      // Fast-forward beyond the 650ms ghost cleanup timeout
      vi.advanceTimersByTime(700);

      // All ghost elements must be cleanly purged from DOM
      const ghostCountAfter = document.querySelectorAll('.canvas-ejecting-ghost').length;
      expect(ghostCountAfter).toBe(0);
    });

    it('[QCB-4] Mini-dock repeated ESC / Click toggle stress: 100 iterations preserves state consistency', () => {
      const qcb = new QuickCaptureBar({ container, store, viewport });
      const rootEl = qcb.getElement();
      const inputEl = qcb.getInputElement();

      expect(qcb.isMiniDockState()).toBe(false);
      expect(rootEl.classList.contains('state-center')).toBe(true);
      expect(rootEl.classList.contains('state-mini-dock')).toBe(false);

      // Toggle 100 times: ESC -> Click -> ESC -> Click...
      for (let i = 0; i < 100; i++) {
        // Step A: Press Escape -> mini dock
        inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(qcb.isMiniDockState()).toBe(true);
        expect(rootEl.classList.contains('state-mini-dock')).toBe(true);
        expect(rootEl.classList.contains('state-center')).toBe(false);

        // Step B: Click root -> restore to center
        rootEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(qcb.isMiniDockState()).toBe(false);
        expect(rootEl.classList.contains('state-center')).toBe(true);
        expect(rootEl.classList.contains('state-mini-dock')).toBe(false);
      }
    });

    it('[QCB-5] Submit button click matches keyboard enter behavior and maintains pointer capture isolation', () => {
      const qcb = new QuickCaptureBar({ container, store, viewport });
      const inputEl = qcb.getInputElement();
      const submitBtn = qcb.getElement().querySelector('.quick-capture-submit') as HTMLButtonElement;

      inputEl.value = 'Button Clicked Thought';
      submitBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

      const nodes = Object.values(store.getState().nodes);
      expect(nodes).toHaveLength(1);
      expect(nodes[0].content).toBe('Button Clicked Thought');
      expect(inputEl.value).toBe('');
    });

    it('[QCB-6] Escapes HTML entities in ghost card and preserves raw text in store node (XSS defense)', () => {
      const qcb = new QuickCaptureBar({ container, store, viewport });
      const inputEl = qcb.getInputElement();

      const maliciousText = '<script>alert("XSS")</script>&<>"\'';
      inputEl.value = maliciousText;
      inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

      // Store node preserves raw text for canvas rendering
      const nodes = Object.values(store.getState().nodes);
      expect(nodes[0].content).toBe(maliciousText);

      // Ghost element DOM should escape the malicious payload
      const ghost = document.querySelector('.canvas-ejecting-ghost') as HTMLElement;
      expect(ghost).not.toBeNull();
      expect(ghost.querySelector('script')).toBeNull();
      expect(ghost.innerHTML).toContain('&lt;script&gt;');
      expect(ghost.querySelector('.node-content')?.textContent).toBe(maliciousText);
    });
  });

  // ===========================================================================
  // Section 2: CompoundStackNode Adversarial Stress
  // ===========================================================================
  describe('CompoundStackNode Adversarial Stress', () => {
    let memoNode: AtollNode;
    let codeNode: AtollNode;
    let previewNode: AtollNode;

    beforeEach(() => {
      memoNode = {
        id: 'memo-stress-1',
        type: 'memo',
        x: 200,
        y: 150,
        width: 300,
        height: 90,
        title: '스트레스 메모',
        content: '초기 메모 내용',
      };
      codeNode = {
        id: 'code-stress-1',
        type: 'code',
        x: 200,
        y: 240,
        width: 300,
        height: 110,
        content: 'return 100 * 2;',
      };
      previewNode = {
        id: 'preview-stress-1',
        type: 'preview',
        x: 200,
        y: 350,
        width: 300,
        height: 90,
        content: '대기 중',
      };

      store.addNode(memoNode);
      store.addNode(codeNode);
      store.addNode(previewNode);
      store.combineToStack('stack-stress-alpha', [memoNode.id, codeNode.id, previewNode.id]);
    });

    it('[CSN-1] 24px and below drag threshold oracle: does NOT detach on deltaX <= 24, 0, or negative', () => {
      let detachCalled = false;
      const stackNode = new CompoundStackNode({
        container,
        store,
        stack: store.getState().stacks['stack-stress-alpha'],
        nodes: [memoNode, codeNode, previewNode],
        onDetach: () => {
          detachCalled = true;
        },
      });

      const codeDetachHandle = stackNode.getElement().querySelector('.tier-detach-handle[data-tier="code"]') as HTMLElement;
      const codeTierEl = stackNode.getElement().querySelector('.tier-code') as HTMLElement;

      const subThresholdDeltas = [0, 1, 5, 12, 20, 23, 24, -1, -10, -50, -100];

      for (const deltaX of subThresholdDeltas) {
        detachCalled = false;

        // Pointer down
        codeDetachHandle.dispatchEvent(new PointerEvent('pointerdown', {
          button: 0,
          clientX: 500,
          clientY: 300,
          bubbles: true,
        }));

        // Pointer move
        window.dispatchEvent(new PointerEvent('pointermove', {
          clientX: 500 + deltaX,
          clientY: 300,
          bubbles: true,
        }));

        // Check visual feedback during move: is-detaching should NOT be present when deltaX <= 24
        expect(codeTierEl.classList.contains('is-detaching')).toBe(false);

        // Pointer up
        window.dispatchEvent(new PointerEvent('pointerup', {
          clientX: 500 + deltaX,
          clientY: 300,
          bubbles: true,
        }));

        // Assert no detachment occurred
        expect(detachCalled).toBe(false);
        expect(codeTierEl.parentElement).not.toBeNull();
        expect(store.getState().stacks['stack-stress-alpha'].nodeIds).toContain('code-stress-1');
        expect(stackNode.getNodes().some((n) => n.id === 'code-stress-1')).toBe(true);
      }
    });

    it('[CSN-2] Over 24px drag detachment & store.detachFromStack accuracy: boundary 25px and large drags', () => {
      let detachedArgs: { stackId: string; nodeId: string; newPos: { x: number; y: number } } | null = null;
      const stackNode = new CompoundStackNode({
        container,
        store,
        stack: store.getState().stacks['stack-stress-alpha'],
        nodes: [memoNode, codeNode, previewNode],
        onDetach: (stackId, nodeId, newPos) => {
          detachedArgs = { stackId, nodeId, newPos };
        },
      });

      const codeDetachHandle = stackNode.getElement().querySelector('.tier-detach-handle[data-tier="code"]') as HTMLElement;
      const codeTierEl = stackNode.getElement().querySelector('.tier-code') as HTMLElement;

      // 1. Move beyond 24px: deltaX = 25 (exact boundary + 1), deltaY = 15
      codeDetachHandle.dispatchEvent(new PointerEvent('pointerdown', {
        button: 0,
        clientX: 100,
        clientY: 100,
        bubbles: true,
      }));

      window.dispatchEvent(new PointerEvent('pointermove', {
        clientX: 125,
        clientY: 115,
        bubbles: true,
      }));

      // While dragging > 24px, is-detaching class must be active
      expect(codeTierEl.classList.contains('is-detaching')).toBe(true);

      window.dispatchEvent(new PointerEvent('pointerup', {
        clientX: 125,
        clientY: 115,
        bubbles: true,
      }));

      // Verification of detachment callback and store state
      expect(detachedArgs).not.toBeNull();
      expect(detachedArgs!.stackId).toBe('stack-stress-alpha');
      expect(detachedArgs!.nodeId).toBe('code-stress-1');
      expect(detachedArgs!.newPos.x).toBe(codeNode.x + 25);
      expect(detachedArgs!.newPos.y).toBe(codeNode.y + 15);

      // DOM check: code tier removed from stack DOM
      expect(stackNode.getElement().querySelector('.tier-code')).toBeNull();

      // Store check: stack nodeIds only has memo and preview
      const updatedStack = store.getState().stacks['stack-stress-alpha'];
      expect(updatedStack.nodeIds).toEqual(['memo-stress-1', 'preview-stress-1']);

      // Store check: code node is now unstacked with updated coordinates
      const unstackedCode = store.getState().nodes['code-stress-1'];
      expect(unstackedCode.stackId).toBeUndefined();
      expect(unstackedCode.x).toBe(codeNode.x + 25);
      expect(unstackedCode.y).toBe(codeNode.y + 15);

      // Store check: remaining nodes are repacked vertically
      const repackedMemo = store.getState().nodes['memo-stress-1'];
      const repackedPreview = store.getState().nodes['preview-stress-1'];
      expect(repackedMemo.y).toBe(updatedStack.y ?? repackedMemo.y);
      expect(repackedPreview.y).toBe(repackedMemo.y + repackedMemo.height);
    });

    it('[CSN-3] Cascading detachment to auto-dissolution: detaching 2nd child auto-dissolves stack', () => {
      const stackNode = new CompoundStackNode({
        container,
        store,
        stack: store.getState().stacks['stack-stress-alpha'],
        nodes: [memoNode, codeNode, previewNode],
      });

      // Detach Tier 2 (Code)
      const codeHandle = stackNode.getElement().querySelector('.tier-detach-handle[data-tier="code"]') as HTMLElement;
      codeHandle.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 200, clientY: 200, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 260, clientY: 200, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: 260, clientY: 200, bubbles: true }));

      expect(store.getState().stacks['stack-stress-alpha'].nodeIds).toHaveLength(2);

      // Detach Tier 3 (Preview)
      const prevHandle = stackNode.getElement().querySelector('.tier-detach-handle[data-tier="preview"]') as HTMLElement;
      prevHandle.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 200, clientY: 300, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 280, clientY: 300, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: 280, clientY: 300, bubbles: true }));

      // Now only Memo node remains -> Stack should be auto-dissolved (removed from store.stacks)
      expect(store.getState().stacks['stack-stress-alpha']).toBeUndefined();
      expect(store.getState().nodes['memo-stress-1'].stackId).toBeUndefined();
      expect(store.getState().nodes['preview-stress-1'].stackId).toBeUndefined();
    });

    it('[CSN-4] Header multi-drag delta accumulation & rigid body invariant across sequential cycles', () => {
      const stackNode = new CompoundStackNode({
        container,
        store,
        stack: store.getState().stacks['stack-stress-alpha'],
        nodes: [memoNode, codeNode, previewNode],
      });

      const headerHandle = stackNode.getElement().querySelector('.stack-drag-handle') as HTMLElement;
      expect(headerHandle).not.toBeNull();

      const origMemo = { ...store.getState().nodes['memo-stress-1'] };
      const origCode = { ...store.getState().nodes['code-stress-1'] };
      const origPrev = { ...store.getState().nodes['preview-stress-1'] };

      // Compute relative vertical spacing (must remain invariant)
      const gapCodeFromMemo = origCode.y - origMemo.y;
      const gapPrevFromMemo = origPrev.y - origMemo.y;

      // Sequential Drag Cycles
      const dragSteps = [
        { startX: 100, startY: 100, endX: 160, endY: 140 }, // delta: +60, +40
        { startX: 300, startY: 200, endX: 330, endY: 280 }, // delta: +30, +80
        { startX: 150, startY: 150, endX: 110, endY: 100 }, // delta: -40, -50
        { startX: 50,  startY: 50,  endX: 150, endY: 50 },  // delta: +100, 0
      ];

      let cumulativeExpectedDeltaX = 0;
      let cumulativeExpectedDeltaY = 0;

      for (const step of dragSteps) {
        const stepDeltaX = step.endX - step.startX;
        const stepDeltaY = step.endY - step.startY;
        cumulativeExpectedDeltaX += stepDeltaX;
        cumulativeExpectedDeltaY += stepDeltaY;

        // Pointer down
        headerHandle.dispatchEvent(new PointerEvent('pointerdown', {
          button: 0,
          clientX: step.startX,
          clientY: step.startY,
          bubbles: true,
        }));

        // Incremental moves within step
        window.dispatchEvent(new PointerEvent('pointermove', {
          clientX: step.startX + stepDeltaX * 0.5,
          clientY: step.startY + stepDeltaY * 0.5,
          bubbles: true,
        }));

        window.dispatchEvent(new PointerEvent('pointermove', {
          clientX: step.endX,
          clientY: step.endY,
          bubbles: true,
        }));

        // Pointer up
        window.dispatchEvent(new PointerEvent('pointerup', {
          clientX: step.endX,
          clientY: step.endY,
          bubbles: true,
        }));

        // Read current store state
        const curMemo = store.getState().nodes['memo-stress-1'];
        const curCode = store.getState().nodes['code-stress-1'];
        const curPrev = store.getState().nodes['preview-stress-1'];

        // 1. Position Accuracy Oracle: every node moved by cumulative delta
        expect(curMemo.x).toBe(origMemo.x + cumulativeExpectedDeltaX);
        expect(curMemo.y).toBe(origMemo.y + cumulativeExpectedDeltaY);
        expect(curCode.x).toBe(origCode.x + cumulativeExpectedDeltaX);
        expect(curCode.y).toBe(origCode.y + cumulativeExpectedDeltaY);
        expect(curPrev.x).toBe(origPrev.x + cumulativeExpectedDeltaX);
        expect(curPrev.y).toBe(origPrev.y + cumulativeExpectedDeltaY);

        // 2. Rigid Body Invariant: relative vertical spacing between tiers must be strictly preserved
        expect(curCode.y - curMemo.y).toBe(gapCodeFromMemo);
        expect(curPrev.y - curMemo.y).toBe(gapPrevFromMemo);
        expect(curCode.x).toBe(curMemo.x);
        expect(curPrev.x).toBe(curMemo.x);
      }
    });

    it('[CSN-5A] [ORACLE SPEC] Header drag after child detachment should move repacked remaining tiers rigidly from repacked coordinates', () => {
      const stackNode = new CompoundStackNode({
        container,
        store,
        stack: store.getState().stacks['stack-stress-alpha'],
        nodes: [memoNode, codeNode, previewNode],
      });

      // 1. Detach Code Node (Tier 2, height: 110)
      const codeHandle = stackNode.getElement().querySelector('.tier-detach-handle[data-tier="code"]') as HTMLElement;
      codeHandle.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 200, clientY: 200, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 300, clientY: 250, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: 300, clientY: 250, bubbles: true }));

      // Code node detached to (300, 290)
      const detachedCodePos = { ...store.getState().nodes['code-stress-1'] };
      expect(detachedCodePos.x).toBe(300);
      expect(detachedCodePos.y).toBe(290);

      // Remaining nodes in stack: memo (y=150) and preview (repacked to y=240)
      const memoBeforeDrag = { ...store.getState().nodes['memo-stress-1'] };
      const prevBeforeDrag = { ...store.getState().nodes['preview-stress-1'] };
      expect(prevBeforeDrag.y).toBe(240); // store repacked preview directly beneath memo (150 + 90 = 240)

      // 2. Drag Stack Header by (+50, +70)
      const headerHandle = stackNode.getElement().querySelector('.stack-drag-handle') as HTMLElement;
      headerHandle.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 100, clientY: 100, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 150, clientY: 170, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: 150, clientY: 170, bubbles: true }));

      const memoAfterHeaderDrag = store.getState().nodes['memo-stress-1'];
      expect(memoAfterHeaderDrag.y).toBe(memoBeforeDrag.y + 70);

      // Oracle expectation: preview node should move from repacked y (240 + 70 = 310)
      const prevAfterHeaderDrag = store.getState().nodes['preview-stress-1'];
      expect(prevAfterHeaderDrag.y).toBe(310);
    });

    it('[CSN-5B] [VERIFIED FIX] Confirms CompoundStackNode preserves repacked y=310 without stale jumping on header drag', () => {
      const stackNode = new CompoundStackNode({
        container,
        store,
        stack: store.getState().stacks['stack-stress-alpha'],
        nodes: [memoNode, codeNode, previewNode],
      });

      // 1. Detach Code Node
      const codeHandle = stackNode.getElement().querySelector('.tier-detach-handle[data-tier="code"]') as HTMLElement;
      codeHandle.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 200, clientY: 200, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 300, clientY: 250, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: 300, clientY: 250, bubbles: true }));

      // Store repacked preview to 240
      expect(store.getState().nodes['preview-stress-1'].y).toBe(240);

      // 2. Drag Stack Header by (+50, +70)
      const headerHandle = stackNode.getElement().querySelector('.stack-drag-handle') as HTMLElement;
      headerHandle.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 100, clientY: 100, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 150, clientY: 170, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: 150, clientY: 170, bubbles: true }));

      // Verified: it correctly computes based on repacked y (240 + 70 = 310)
      const prevAfterHeaderDrag = store.getState().nodes['preview-stress-1'];
      expect(prevAfterHeaderDrag.y).toBe(310);
    });

    it('[CSN-6] Non-left click drag attempts and pointercancel do NOT mutate positions', () => {
      const stackNode = new CompoundStackNode({
        container,
        store,
        stack: store.getState().stacks['stack-stress-alpha'],
        nodes: [memoNode, codeNode, previewNode],
      });

      const headerHandle = stackNode.getElement().querySelector('.stack-drag-handle') as HTMLElement;
      const initialPos = { ...store.getState().nodes['memo-stress-1'] };

      // 1. Right click (button = 2)
      headerHandle.dispatchEvent(new PointerEvent('pointerdown', {
        button: 2,
        clientX: 100,
        clientY: 100,
        bubbles: true,
      }));
      window.dispatchEvent(new PointerEvent('pointermove', {
        clientX: 200,
        clientY: 200,
        bubbles: true,
      }));
      window.dispatchEvent(new PointerEvent('pointerup', {
        clientX: 200,
        clientY: 200,
        bubbles: true,
      }));

      expect(store.getState().nodes['memo-stress-1'].x).toBe(initialPos.x);
      expect(store.getState().nodes['memo-stress-1'].y).toBe(initialPos.y);

      // 2. Drag initiated and cancelled via pointercancel
      headerHandle.dispatchEvent(new PointerEvent('pointerdown', {
        button: 0,
        clientX: 100,
        clientY: 100,
        bubbles: true,
      }));
      window.dispatchEvent(new PointerEvent('pointermove', {
        clientX: 150,
        clientY: 150,
        bubbles: true,
      }));
      window.dispatchEvent(new PointerEvent('pointercancel', {
        clientX: 150,
        clientY: 150,
        bubbles: true,
      }));

      // Subsequent moves without active down should not drag
      window.dispatchEvent(new PointerEvent('pointermove', {
        clientX: 300,
        clientY: 300,
        bubbles: true,
      }));
      // Memo was moved during the first move to 150 (initial + 50) and then cancelled
      expect(store.getState().nodes['memo-stress-1'].x).toBe(initialPos.x + 50);
    });

    it('[CSN-7] Memo inline edit mode toggles on dblclick, reverts on Escape, commits on blur', () => {
      const stackNode = new CompoundStackNode({
        container,
        store,
        stack: store.getState().stacks['stack-stress-alpha'],
        nodes: [memoNode, codeNode, previewNode],
      });

      const memoBody = stackNode.getElement().querySelector('.tier-body.memo-editable') as HTMLElement;

      // 1. Dblclick enters edit mode
      memoBody.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      const textarea = memoBody.querySelector('textarea.memo-inline-editor') as HTMLTextAreaElement;
      expect(textarea).not.toBeNull();
      expect(textarea.value).toBe('초기 메모 내용');

      // 2. Escape reverts edit
      textarea.value = '취소될 변경사항';
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(memoBody.querySelector('textarea')).toBeNull();
      expect(memoBody.textContent).toContain('초기 메모 내용');
      expect(store.getState().nodes['memo-stress-1'].content).toBe('초기 메모 내용');

      // 3. Re-enter edit mode and commit on blur
      memoBody.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      const textarea2 = memoBody.querySelector('textarea.memo-inline-editor') as HTMLTextAreaElement;
      textarea2.value = '수정 완료된 아이디어';
      textarea2.dispatchEvent(new FocusEvent('blur', { bubbles: true }));

      expect(memoBody.querySelector('textarea')).toBeNull();
      expect(memoBody.textContent).toContain('수정 완료된 아이디어');
      expect(store.getState().nodes['memo-stress-1'].content).toBe('수정 완료된 아이디어');
    });
  });
});
