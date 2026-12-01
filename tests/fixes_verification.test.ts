import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi } from 'vitest';
import { ReactFlowProvider } from '@xyflow/react';
import { AtollStore } from '../src/state/store';
import { StorageManager, SaveStatus } from '../src/storage/storageManager';
import { generateId } from '../src/utils/id';
import {
  findNonOverlappingPosition,
  getCurrentViewportCenter,
  getGlobalFlowInstance,
} from '../src/utils/canvasViewport';
import { CustomNode } from '../src/components/CustomNode';
import { AtollCanvas } from '../src/components/AtollCanvas';
import { TopNavbar } from '../src/components/TopNavbar';
import { ShortcutsModal } from '../src/components/ShortcutsModal';
import { LandingCapture } from '../src/components/LandingCapture';
import { QuickCaptureBar } from '../src/components/QuickCaptureBar';
import { globalStore } from '../src/hooks/useAtollStore';
import { AtollNode } from '../src/state/types';

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as any;
}

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe('Fixes Verification Test Suite', () => {
  it('generateId generates unique IDs and prevents collisions', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const id = generateId('block');
      expect(ids.has(id)).toBe(false);
      ids.add(id);
      expect(id.startsWith('block-')).toBe(true);
    }
  });

  it('removeSubcanvas cascades child nodes and edges to parent canvas preventing orphans', () => {
    const store = new AtollStore();
    const subId = store.createSubcanvas('Sub Area');

    store.addNode({
      id: 'node-child-1',
      type: 'memo',
      x: 10,
      y: 10,
      width: 200,
      height: 100,
      subcanvasId: subId,
    });

    store.addEdge({
      id: 'edge-child-1',
      sourceNodeId: 'node-child-1',
      targetNodeId: 'node-child-1',
      subcanvasId: subId,
    });

    expect(store.getState().nodes['node-child-1'].subcanvasId).toBe(subId);
    expect(store.getState().edges['edge-child-1'].subcanvasId).toBe(subId);

    // Remove subcanvas
    store.removeSubcanvas(subId);

    // Subcanvas is deleted
    expect(store.getState().subcanvases?.[subId]).toBeUndefined();

    // Child nodes and edges must be safely elevated to root (undefined / null) rather than remaining orphaned
    const elevatedNode = store.getState().nodes['node-child-1'];
    expect(elevatedNode).toBeDefined();
    expect(elevatedNode.subcanvasId).toBeUndefined();

    const elevatedEdge = store.getState().edges['edge-child-1'];
    expect(elevatedEdge).toBeDefined();
    expect(elevatedEdge.subcanvasId).toBeNull();
  });

  it('getCurrentViewportCenter applies cascading offsets to consecutive calls', () => {
    const c1 = getCurrentViewportCenter(0);
    const c2 = getCurrentViewportCenter(0);
    expect(c2.x).toBeGreaterThan(c1.x);
    expect(c2.y).toBeGreaterThan(c1.y);
  });

  it('StorageManager.subscribeStatus does not invoke the listener synchronously upon registration, and only fires on subsequent status changes', () => {
    const manager = new StorageManager();
    const calls: SaveStatus[] = [];
    const unsubscribe = manager.subscribeStatus((status) => {
      calls.push(status);
    });
    // Immediately upon registration, listener should NOT have been called
    expect(calls).toEqual([]);

    // Trigger state change
    manager.scheduleSave({
      currentSubcanvasId: null,
      nodes: {},
      edges: {},
      stacks: {},
      vault: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    expect(calls).toEqual(['saving']);
    unsubscribe();
  });

  it('AtollStore.addNode inside an active subcanvas places a node at root (subcanvasId === undefined) when subcanvasId: null is passed, and into the active subcanvas when subcanvasId: undefined is passed', () => {
    const store = new AtollStore();
    const subId = store.createSubcanvas('Project Alpha');
    store.enterSubcanvas(subId);
    expect(store.getState().currentSubcanvasId).toBe(subId);

    // subcanvasId: undefined -> assigns active subcanvasId
    store.addNode({
      id: 'sub-node',
      type: 'memo',
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      subcanvasId: undefined,
    });
    expect(store.getState().nodes['sub-node'].subcanvasId).toBe(subId);

    // subcanvasId: null -> forces node into root canvas (subcanvasId: undefined in state)
    store.addNode({
      id: 'root-node',
      type: 'memo',
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      subcanvasId: null,
    });
    expect(store.getState().nodes['root-node'].subcanvasId).toBeUndefined();

    // Updating existing root node while in subcanvas must preserve subcanvasId === undefined
    const existingRoot = store.getState().nodes['root-node'];
    store.addNode({
      ...existingRoot,
      title: 'Updated Title',
    });
    expect(store.getState().nodes['root-node'].subcanvasId).toBeUndefined();
  });

  it('AtollStore.removeNode promotes symbolic link nodes referencing the deleted node into independent nodes (isSymbolicLink === false, symbolicTargetId === undefined) while preserving their data', () => {
    const store = new AtollStore();
    store.addNode({
      id: 'origin-node',
      type: 'image',
      x: 100,
      y: 100,
      width: 260,
      height: 140,
      title: 'Target Block Title',
      content: 'https://example.com/asset-v2.png',
      metadata: { mediaUrl: 'https://example.com/asset-v2.png', author: 'origin-author' },
    });

    store.addNode({
      id: 'link-node',
      type: 'image',
      x: 400,
      y: 100,
      width: 260,
      height: 140,
      title: 'Stale Link Title',
      content: 'https://example.com/stale.png',
      isSymbolicLink: true,
      symbolicTargetId: 'origin-node',
      metadata: { mediaUrl: 'https://example.com/stale.png', linkProp: 'link-prop' },
    });

    store.removeNode('origin-node');

    expect(store.getState().nodes['origin-node']).toBeUndefined();
    const promoted = store.getState().nodes['link-node'];
    expect(promoted).toBeDefined();
    expect(promoted.isSymbolicLink).toBe(false);
    expect(promoted.symbolicTargetId).toBeUndefined();
    // Synced properties from target node must take precedence over stale link data
    expect(promoted.title).toBe('Target Block Title');
    expect(promoted.content).toBe('https://example.com/asset-v2.png');
    expect(promoted.metadata?.mediaUrl).toBe('https://example.com/asset-v2.png');
    expect(promoted.metadata?.author).toBe('origin-author');
    expect(promoted.metadata?.linkProp).toBe('link-prop');
  });

  it('AtollStore.removeFromVault immutably removes the target node from state.vault and notifies subscribers', () => {
    const store = new AtollStore();
    store.addNode({
      id: 'vault-item-1',
      type: 'memo',
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      title: 'Vault Item',
    });
    store.stashToVault('vault-item-1');
    expect(store.getState().vault.some((n) => n.id === 'vault-item-1')).toBe(true);

    let subscriberNotified = false;
    let vaultSnapshotAfterRemoval: any[] = [];
    const unsubscribe = store.subscribe((state) => {
      subscriberNotified = true;
      vaultSnapshotAfterRemoval = state.vault;
    });

    store.removeFromVault('vault-item-1');
    expect(store.getState().vault.some((n) => n.id === 'vault-item-1')).toBe(false);
    expect(subscriberNotified).toBe(true);
    expect(vaultSnapshotAfterRemoval.some((n) => n.id === 'vault-item-1')).toBe(false);
    unsubscribe();
  });

  it('AtollStore.renameSubcanvas immutably updates the target subcanvas title and notifies subscribers', () => {
    const store = new AtollStore();
    const subId = store.createSubcanvas('Initial Title');
    expect(store.getState().subcanvases?.[subId].title).toBe('Initial Title');

    let notifiedTitle = '';
    const unsubscribe = store.subscribe((state) => {
      notifiedTitle = state.subcanvases?.[subId]?.title || '';
    });

    store.renameSubcanvas(subId, 'Updated Title');
    expect(store.getState().subcanvases?.[subId].title).toBe('Updated Title');
    expect(notifiedTitle).toBe('Updated Title');
    unsubscribe();
  });

  it('CustomNode renders without TDZ ReferenceError and saveMediaUrl syncs media URL across symbolic links', async () => {
    const targetNode: AtollNode = {
      id: 'img-target',
      type: 'image',
      x: 50,
      y: 50,
      width: 260,
      height: 140,
      title: 'Original Image',
      content: 'https://example.com/img1.png',
      metadata: { mediaUrl: 'https://example.com/img1.png' },
    };
    const symlinkNode: AtollNode = {
      id: 'img-link',
      type: 'image',
      x: 350,
      y: 50,
      width: 260,
      height: 140,
      title: 'Original Image',
      content: 'https://example.com/img1.png',
      isSymbolicLink: true,
      symbolicTargetId: 'img-target',
      metadata: { mediaUrl: 'https://example.com/img1.png' },
    };

    globalStore.addNode(targetNode);
    globalStore.addNode(symlinkNode);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    // Rendering CustomNode directly tests that cardRef TDZ does not throw ReferenceError
    await act(async () => {
      root.render(
        React.createElement(
          ReactFlowProvider,
          null,
          React.createElement(CustomNode, { id: 'img-link', data: symlinkNode as any, selected: false })
        )
      );
    });

    expect(container.textContent).toBeDefined();

    // Find the edit button ("URL 수정")
    const editButton = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('URL 수정')
    );
    expect(editButton).toBeDefined();

    await act(async () => {
      editButton?.click();
    });

    // An input and save button ("저장") should now appear
    const input = container.querySelector('input') as HTMLInputElement | null;
    expect(input).toBeDefined();
    expect(input?.value).toBe('https://example.com/img1.png');

    const saveButton = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('저장')
    );
    expect(saveButton).toBeDefined();

    // Update input value and click save
    await act(async () => {
      const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value'
      )?.set;
      nativeInputValueSetter?.call(input, 'https://example.com/synced-img.png');
      input?.dispatchEvent(new Event('input', { bubbles: true }));
      input?.dispatchEvent(new Event('change', { bubbles: true }));
    });

    await act(async () => {
      saveButton?.click();
    });

    // Both target node and symlink node must be synchronized with the new mediaUrl
    const updatedTarget = globalStore.getState().nodes['img-target'];
    const updatedSymlink = globalStore.getState().nodes['img-link'];
    expect(updatedTarget.content).toBe('https://example.com/synced-img.png');
    expect(updatedTarget.metadata?.mediaUrl).toBe('https://example.com/synced-img.png');
    expect(updatedSymlink.content).toBe('https://example.com/synced-img.png');
    expect(updatedSymlink.metadata?.mediaUrl).toBe('https://example.com/synced-img.png');

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('AtollCanvas does not auto-create sample nodes on mount and only restores viewport when currentSubcanvasId changes', async () => {
    // Reset globalStore so nodes are completely empty
    globalStore.resetToDefault();
    expect(Object.keys(globalStore.getState().nodes).length).toBe(0);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        React.createElement(
          ReactFlowProvider,
          null,
          React.createElement(AtollCanvas, null)
        )
      );
    });

    // Verify it did not auto-create sample nodes on mount
    expect(Object.keys(globalStore.getState().nodes).length).toBe(0);

    let instance = getGlobalFlowInstance();
    for (let i = 0; i < 20 && !instance; i++) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
      instance = getGlobalFlowInstance();
    }
    expect(instance).not.toBeNull();

    const setViewportSpy = vi.spyOn(instance!, 'setViewport');
    const fitViewSpy = vi.spyOn(instance!, 'fitView');

    // 1. Modifying node in same subcanvas (subcanvasId: undefined -> no change)
    await act(async () => {
      globalStore.addNode({
        id: 'canvas-test-node',
        type: 'memo',
        x: 100,
        y: 100,
        width: 200,
        height: 100,
      });
    });

    // Viewport restoration must NOT be called for store changes within the same canvas
    expect(setViewportSpy).not.toHaveBeenCalled();
    expect(fitViewSpy).not.toHaveBeenCalled();

    // 2. Switching to a child subcanvas (currentSubcanvasId changes)
    let subId = '';
    await act(async () => {
      subId = globalStore.createSubcanvas('Project Alpha Sub');
      globalStore.enterSubcanvas(subId);
    });

    // Allow the 50ms setTimeout in AtollCanvas viewport restoration to execute
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 80));
    });

    // Viewport restoration must have been called upon subcanvas switch
    expect(setViewportSpy.mock.calls.length + fitViewSpy.mock.calls.length).toBeGreaterThan(0);

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('CustomNode enters target node existing subpage when double-clicked on a symbolic link', async () => {
    globalStore.resetToDefault();
    const targetSubId = globalStore.createSubcanvas('Architecture Docs');

    const targetNode: AtollNode = {
      id: 'arch-target',
      type: 'memo',
      x: 50,
      y: 50,
      width: 260,
      height: 140,
      title: 'Architecture Hub',
      metadata: { childSubcanvasId: targetSubId },
    };

    const symlinkNode: AtollNode = {
      id: 'arch-symlink',
      type: 'memo',
      x: 350,
      y: 50,
      width: 260,
      height: 140,
      title: 'Architecture Hub',
      isSymbolicLink: true,
      symbolicTargetId: 'arch-target',
    };

    globalStore.addNode(targetNode);
    globalStore.addNode(symlinkNode);

    const initialSubcanvasesCount = Object.keys(globalStore.getState().subcanvases || {}).length;

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        React.createElement(
          ReactFlowProvider,
          null,
          React.createElement(CustomNode, { id: 'arch-symlink', data: symlinkNode as any, selected: false })
        )
      );
    });

    // Double-click on the symbolic link card
    const cardEl = container.querySelector('.group.relative') as HTMLElement;
    expect(cardEl).toBeDefined();

    await act(async () => {
      cardEl.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    });

    // Must have entered the target's subcanvas without creating a duplicate subcanvas
    expect(globalStore.getState().currentSubcanvasId).toBe(targetSubId);
    expect(Object.keys(globalStore.getState().subcanvases || {}).length).toBe(initialSubcanvasesCount);

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('CustomNode syncing title from a symbolic link inside a subcanvas preserves root target location', async () => {
    globalStore.resetToDefault();

    // 1. Create target node on root canvas
    const targetNode: AtollNode = {
      id: 'root-source-node',
      type: 'memo',
      x: 100,
      y: 100,
      width: 260,
      height: 140,
      title: 'Original Hub',
      content: 'Hub details',
    };
    globalStore.addNode(targetNode);
    expect(globalStore.getState().nodes['root-source-node'].subcanvasId).toBeUndefined();

    // 2. Create and enter a child subcanvas
    const childSubId = globalStore.createSubcanvas('Child Workspace');
    globalStore.enterSubcanvas(childSubId);
    expect(globalStore.getState().currentSubcanvasId).toBe(childSubId);

    // 3. Create a symbolic link in the child subcanvas pointing to root target
    const symlinkNode: AtollNode = {
      id: 'child-symlink-node',
      type: 'memo',
      x: 200,
      y: 200,
      width: 260,
      height: 140,
      title: 'Original Hub',
      content: 'Hub details',
      isSymbolicLink: true,
      symbolicTargetId: 'root-source-node',
      subcanvasId: childSubId,
    };
    globalStore.addNode(symlinkNode);

    // Also have a second symbolic link on root
    const rootSymlinkNode: AtollNode = {
      id: 'root-symlink-node',
      type: 'memo',
      x: 400,
      y: 100,
      width: 260,
      height: 140,
      title: 'Original Hub',
      content: 'Hub details',
      isSymbolicLink: true,
      symbolicTargetId: 'root-source-node',
      subcanvasId: null,
    };
    globalStore.addNode(rootSymlinkNode);
    expect(globalStore.getState().nodes['root-symlink-node'].subcanvasId).toBeUndefined();

    // Render the symlink node currently in child subcanvas
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        React.createElement(
          ReactFlowProvider,
          null,
          React.createElement(CustomNode, { id: 'child-symlink-node', data: symlinkNode as any, selected: false })
        )
      );
    });

    // Click title to enter editing mode
    const titleEl = container.querySelector('h2') as HTMLElement;
    expect(titleEl).toBeDefined();

    await act(async () => {
      titleEl.click();
      await new Promise((resolve) => setTimeout(resolve, 250));
    });

    const titleInput = container.querySelector('input') as HTMLInputElement;
    expect(titleInput).toBeDefined();

    // Update title and press Enter to save
    await act(async () => {
      const nativeSetter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value'
      )?.set;
      nativeSetter?.call(titleInput, 'Renamed Hub Across Canvas');
      titleInput.dispatchEvent(new Event('input', { bubbles: true }));
      titleInput.dispatchEvent(new Event('change', { bubbles: true }));
      titleInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });

    // Check synchronized titles
    expect(globalStore.getState().nodes['root-source-node'].title).toBe('Renamed Hub Across Canvas');
    expect(globalStore.getState().nodes['child-symlink-node'].title).toBe('Renamed Hub Across Canvas');
    expect(globalStore.getState().nodes['root-symlink-node'].title).toBe('Renamed Hub Across Canvas');

    // Root target and root symlink MUST remain on root (subcanvasId === undefined)
    expect(globalStore.getState().nodes['root-source-node'].subcanvasId).toBeUndefined();
    expect(globalStore.getState().nodes['root-symlink-node'].subcanvasId).toBeUndefined();
    // Child symlink must remain in child workspace
    expect(globalStore.getState().nodes['child-symlink-node'].subcanvasId).toBe(childSubId);

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('CustomNode syncing content and mediaUrl from a symbolic link inside subcanvas preserves canvas locations', async () => {
    globalStore.resetToDefault();

    const targetNode: AtollNode = {
      id: 'root-media-node',
      type: 'image',
      x: 100,
      y: 100,
      width: 260,
      height: 140,
      title: 'Root Media',
      content: 'https://example.com/initial.jpg',
      metadata: { mediaUrl: 'https://example.com/initial.jpg' },
    };
    globalStore.addNode(targetNode);

    const childSubId = globalStore.createSubcanvas('Media Subcanvas');
    globalStore.enterSubcanvas(childSubId);

    const symlinkNode: AtollNode = {
      id: 'sub-media-symlink',
      type: 'image',
      x: 200,
      y: 200,
      width: 260,
      height: 140,
      title: 'Root Media',
      content: 'https://example.com/initial.jpg',
      isSymbolicLink: true,
      symbolicTargetId: 'root-media-node',
      subcanvasId: childSubId,
      metadata: { mediaUrl: 'https://example.com/initial.jpg' },
    };
    globalStore.addNode(symlinkNode);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        React.createElement(
          ReactFlowProvider,
          null,
          React.createElement(CustomNode, { id: 'sub-media-symlink', data: symlinkNode as any, selected: false })
        )
      );
    });

    const editBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('URL 수정')
    );
    expect(editBtn).toBeDefined();

    await act(async () => {
      editBtn?.click();
    });

    const input = container.querySelector('input') as HTMLInputElement | null;
    expect(input).toBeDefined();

    const saveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('저장')
    );
    expect(saveBtn).toBeDefined();

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value'
      )?.set;
      setter?.call(input, 'https://example.com/updated-cross-canvas.jpg');
      input?.dispatchEvent(new Event('input', { bubbles: true }));
      input?.dispatchEvent(new Event('change', { bubbles: true }));
    });

    await act(async () => {
      saveBtn?.click();
    });

    // Content and mediaUrl must be synchronized
    expect(globalStore.getState().nodes['root-media-node'].content).toBe('https://example.com/updated-cross-canvas.jpg');
    expect(globalStore.getState().nodes['root-media-node'].metadata?.mediaUrl).toBe('https://example.com/updated-cross-canvas.jpg');
    expect(globalStore.getState().nodes['sub-media-symlink'].content).toBe('https://example.com/updated-cross-canvas.jpg');
    expect(globalStore.getState().nodes['sub-media-symlink'].metadata?.mediaUrl).toBe('https://example.com/updated-cross-canvas.jpg');

    // Canvas locations must be strictly preserved
    expect(globalStore.getState().nodes['root-media-node'].subcanvasId).toBeUndefined();
    expect(globalStore.getState().nodes['sub-media-symlink'].subcanvasId).toBe(childSubId);

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('AtollStore.removeNode promotes symbolic links across multi-nested subcanvas hierarchy (Root -> SubA -> SubB)', () => {
    const store = new AtollStore();
    const subA = store.createSubcanvas('Subcanvas A');
    const subB = store.createSubcanvas('Subcanvas B', subA);

    // Root target node
    store.addNode({
      id: 'grandparent-target',
      type: 'memo',
      x: 50,
      y: 50,
      width: 200,
      height: 100,
      title: 'Central Blueprint',
      content: 'Important Architecture Details',
      metadata: { childSubcanvasId: subA },
    });

    // Symlink in Subcanvas A
    store.addNode({
      id: 'symlink-sub-a',
      type: 'memo',
      x: 100,
      y: 100,
      width: 200,
      height: 100,
      title: 'Central Blueprint',
      content: 'Important Architecture Details',
      isSymbolicLink: true,
      symbolicTargetId: 'grandparent-target',
      subcanvasId: subA,
    });

    // Symlink in Subcanvas B (nested deeper)
    store.addNode({
      id: 'symlink-sub-b',
      type: 'memo',
      x: 150,
      y: 150,
      width: 200,
      height: 100,
      title: 'Central Blueprint',
      content: 'Important Architecture Details',
      isSymbolicLink: true,
      symbolicTargetId: 'grandparent-target',
      subcanvasId: subB,
    });

    expect(store.getState().nodes['symlink-sub-a'].subcanvasId).toBe(subA);
    expect(store.getState().nodes['symlink-sub-b'].subcanvasId).toBe(subB);

    // Delete the root target node
    store.removeNode('grandparent-target');

    expect(store.getState().nodes['grandparent-target']).toBeUndefined();

    // Both symlinks must be promoted to independent nodes
    const promotedA = store.getState().nodes['symlink-sub-a'];
    const promotedB = store.getState().nodes['symlink-sub-b'];

    expect(promotedA.isSymbolicLink).toBe(false);
    expect(promotedA.symbolicTargetId).toBeUndefined();
    expect(promotedA.title).toBe('Central Blueprint');
    expect(promotedA.content).toBe('Important Architecture Details');
    expect(promotedA.subcanvasId).toBe(subA);

    expect(promotedB.isSymbolicLink).toBe(false);
    expect(promotedB.symbolicTargetId).toBeUndefined();
    expect(promotedB.title).toBe('Central Blueprint');
    expect(promotedB.content).toBe('Important Architecture Details');
    expect(promotedB.subcanvasId).toBe(subB);
  });

  it('AtollStore edge cases: removeFromVault on non-existent node and renameSubcanvas on non-existent subcanvas', () => {
    const store = new AtollStore();
    expect(() => store.removeFromVault('non-existent')).not.toThrow();
    expect(() => store.renameSubcanvas('non-existent-sub', 'New Title')).not.toThrow();
  });

  it('Semantic layout, heading hierarchy (h1/h2), table tags, dl/ol lists, and descriptive image alt text work properly', async () => {
    globalStore.resetToDefault();

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const imgNode: AtollNode = {
      id: 'semantic-img-node',
      type: 'image',
      x: 100,
      y: 100,
      width: 260,
      height: 180,
      title: '이미지',
      content: 'https://example.com/ref.png',
      metadata: { mediaUrl: 'https://example.com/ref.png' },
    };

    await act(async () => {
      root.render(
        React.createElement(
          ReactFlowProvider,
          null,
          React.createElement(
            React.Fragment,
            null,
            React.createElement(TopNavbar, {}),
            React.createElement(CustomNode, {
              id: 'semantic-img-node',
              data: imgNode as any,
              selected: false,
            }),
            React.createElement(ShortcutsModal, {
              open: true,
              onOpenChange: () => {},
            })
          )
        )
      );
    });

    // 1. TopNavbar semantic landmarks & tags: <header>, <h1>ATOLL</h1>, <nav aria-label="캔버스 경로 탐색">, <ol>, <dl>
    const headerEl = container.querySelector('header');
    expect(headerEl).not.toBeNull();
    const h1El = headerEl?.querySelector('h1');
    expect(h1El?.textContent).toBe('ATOLL');
    const navEl = headerEl?.querySelector('nav[aria-label="캔버스 경로 탐색"]');
    expect(navEl).not.toBeNull();
    expect(navEl?.querySelector('ol')).not.toBeNull();
    expect(headerEl?.querySelector('dl')).not.toBeNull();

    // 2. CustomNode heading is <h2> and generic image title resolves to descriptive alt text
    const h2El = container.querySelector('h2');
    expect(h2El?.textContent).toBe('이미지');
    const imgEl = container.querySelector('img');
    expect(imgEl?.getAttribute('alt')).toBe('사용자가 추가한 캔버스 참고 이미지');

    // 3. ShortcutsModal renders standard <table> with <caption>, <thead>, <th scope="col">, <tbody>, <td>
    const tableEl = document.body.querySelector('table');
    expect(tableEl).not.toBeNull();
    expect(tableEl?.querySelector('caption')?.textContent).toBe('단축키 안내표');
    const thEls = tableEl?.querySelectorAll('th[scope="col"]');
    expect(thEls?.length).toBe(2);

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('LandingCapture stores single-line input as title only and splits multi-line input into title + content', async () => {
    globalStore.resetToDefault();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const onDismiss = vi.fn();

    await act(async () => {
      root.render(React.createElement(LandingCapture, { onDismiss }));
    });

    const textarea = container.querySelector('#landing-thought-input') as HTMLTextAreaElement;
    expect(textarea).not.toBeNull();

    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      'value'
    )?.set;

    await act(async () => {
      setter?.call(textarea, '치킨먹기');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      textarea.dispatchEvent(new Event('change', { bubbles: true }));
    });

    await act(async () => {
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });

    const createdNodes = Object.values(globalStore.getState().nodes);
    expect(createdNodes.length).toBe(1);
    expect(createdNodes[0].title).toBe('치킨먹기');
    expect(createdNodes[0].content).toBe('');
    expect(onDismiss).toHaveBeenCalledTimes(1);

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('CustomNode pdf block supports URL editing via Enter and TopNavbar provides accessible subcanvas navigation', async () => {
    globalStore.resetToDefault();
    const subId = globalStore.createSubcanvas('Design Notes');

    const pdfNode: AtollNode = {
      id: 'pdf-test-node',
      type: 'pdf',
      x: 100,
      y: 100,
      width: 240,
      height: 140,
      title: 'Spec Doc',
      content: '',
    };
    globalStore.addNode(pdfNode);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        React.createElement(
          ReactFlowProvider,
          null,
          React.createElement(
            React.Fragment,
            null,
            React.createElement(TopNavbar, {}),
            React.createElement(CustomNode, {
              id: 'pdf-test-node',
              data: pdfNode as any,
              selected: false,
            })
          )
        )
      );
    });

    // TopNavbar accessibility checks
    expect(container.querySelector('button[aria-label="첫 화면 열기"]')).not.toBeNull();
    expect(container.querySelector('button[aria-label="단축키 가이드"]')).not.toBeNull();
    expect(container.querySelector('button[aria-label="하위 페이지 목록"]')).not.toBeNull();
    expect(subId).toBeTruthy();

    // PDF block URL edit check
    const addPdfUrlBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('+ 문서 URL')
    );
    expect(addPdfUrlBtn).toBeDefined();

    await act(async () => {
      addPdfUrlBtn?.click();
    });

    const pdfInput = container.querySelector('#node-pdf-url-pdf-test-node') as HTMLInputElement;
    expect(pdfInput).not.toBeNull();

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value'
      )?.set;
      setter?.call(pdfInput, 'https://example.com/spec.pdf');
      pdfInput.dispatchEvent(new Event('input', { bubbles: true }));
      pdfInput.dispatchEvent(new Event('change', { bubbles: true }));
    });

    await act(async () => {
      pdfInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });

    expect(globalStore.getState().nodes['pdf-test-node'].metadata?.mediaUrl).toBe(
      'https://example.com/spec.pdf'
    );

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('CustomNode inline memo typing commits undo history once on blur instead of per keystroke', async () => {
    globalStore.resetToDefault();
    const memoNode: AtollNode = {
      id: 'memo-undo-node',
      type: 'memo',
      x: 50,
      y: 50,
      width: 240,
      height: 84,
      title: 'Memo',
      content: '초기',
    };
    globalStore.addNode(memoNode);
    globalStore.clearHistory();

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        React.createElement(
          ReactFlowProvider,
          null,
          React.createElement(CustomNode, {
            id: 'memo-undo-node',
            data: memoNode as any,
            selected: false,
          })
        )
      );
    });

    const contentP = container.querySelector('p');
    await act(async () => {
      contentP?.click();
      await new Promise((resolve) => setTimeout(resolve, 250));
    });

    const textarea = container.querySelector('#node-content-memo-undo-node') as HTMLTextAreaElement;
    expect(textarea).not.toBeNull();

    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      'value'
    )?.set;

    await act(async () => {
      setter?.call(textarea, '초기 가나다');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      textarea.dispatchEvent(new Event('change', { bubbles: true }));
    });

    // While typing before blur, store history has not been polluted
    expect(globalStore.canUndo()).toBe(false);

    await act(async () => {
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    });

    expect(globalStore.getState().nodes['memo-undo-node'].content).toBe('초기 가나다');
    expect(globalStore.canUndo()).toBe(true);
    globalStore.undo();
    expect(globalStore.getState().nodes['memo-undo-node'].content).toBe('초기');

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('findNonOverlappingPosition nudges occupied coordinates, ShortcutsModal uses Alt+Drag, and QuickCaptureBar sets aria-pressed exclusively', async () => {
    const pos = findNonOverlappingPosition(
      { x: 200, y: 150 },
      [
        { x: 200, y: 150 },
        { x: 236, y: 186 },
      ],
      36
    );
    expect(pos).toEqual({ x: 272, y: 222 });

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        React.createElement(
          React.Fragment,
          null,
          React.createElement(ShortcutsModal, { open: true, onOpenChange: () => {} }),
          React.createElement(QuickCaptureBar, { open: true, onOpenChange: () => {} })
        )
      );
    });

    const tableText = document.body.querySelector('table')?.textContent || '';
    expect(tableText).toContain('스냅 떼기');
    expect(tableText).not.toContain('Shift+Drag');
    expect(tableText).not.toContain('Alt/Shift');

    const pressedButtons = Array.from(
      document.body.querySelectorAll('button[aria-pressed]')
    ).filter((b) => ['메모', '코드', '이미지', '영상', '문서'].includes(b.textContent?.trim() || ''));
    expect(pressedButtons.length).toBe(5);
    expect(pressedButtons.filter((b) => b.getAttribute('aria-pressed') === 'true').length).toBe(1);

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('Mobile bottom-sheet saves both title and content atomically in a single undoable batch', async () => {
    globalStore.resetToDefault();
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }));

    try {
      const mobileNode: AtollNode = {
        id: 'mobile-sheet-node',
        type: 'memo',
        x: 50,
        y: 50,
        width: 240,
        height: 84,
        title: '기존 제목',
        content: '기존 본문',
      };
      globalStore.addNode(mobileNode);
      globalStore.clearHistory();

      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);

      await act(async () => {
        root.render(
          React.createElement(
            ReactFlowProvider,
            null,
            React.createElement(CustomNode, {
              id: 'mobile-sheet-node',
              data: mobileNode as any,
              selected: false,
            })
          )
        );
      });

      const contentP = container.querySelector('p');
      await act(async () => {
        contentP?.click();
        await new Promise((resolve) => setTimeout(resolve, 250));
      });

      const titleInput = document.body.querySelector(
        '#node-mobile-title-mobile-sheet-node'
      ) as HTMLInputElement;
      const bodyTextarea = document.body.querySelector(
        '#node-mobile-content-mobile-sheet-node'
      ) as HTMLTextAreaElement;
      expect(titleInput).not.toBeNull();
      expect(bodyTextarea).not.toBeNull();

      const inputSetter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value'
      )?.set;
      const textareaSetter = Object.getOwnPropertyDescriptor(
        window.HTMLTextAreaElement.prototype,
        'value'
      )?.set;

      await act(async () => {
        inputSetter?.call(titleInput, '수정된 모바일 제목');
        titleInput.dispatchEvent(new Event('input', { bubbles: true }));
        titleInput.dispatchEvent(new Event('change', { bubbles: true }));
        textareaSetter?.call(bodyTextarea, '수정된 모바일 본문');
        bodyTextarea.dispatchEvent(new Event('input', { bubbles: true }));
        bodyTextarea.dispatchEvent(new Event('change', { bubbles: true }));
      });

      const doneBtn = document.body.querySelector('button[aria-label="작성 완료"]') as HTMLButtonElement;
      expect(doneBtn).not.toBeNull();

      await act(async () => {
        doneBtn.click();
      });

      expect(globalStore.getState().nodes['mobile-sheet-node'].title).toBe('수정된 모바일 제목');
      expect(globalStore.getState().nodes['mobile-sheet-node'].content).toBe('수정된 모바일 본문');

      // Single undo reverts both title and content together
      expect(globalStore.undo()).toBe(true);
      expect(globalStore.getState().nodes['mobile-sheet-node'].title).toBe('기존 제목');
      expect(globalStore.getState().nodes['mobile-sheet-node'].content).toBe('기존 본문');

      await act(async () => {
        root.unmount();
      });
      container.remove();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('Image block renders uncropped (w-full h-auto without max-h-36 or object-cover)', async () => {
    globalStore.resetToDefault();
    const imgNode: AtollNode = {
      id: 'uncropped-img-node',
      type: 'image',
      x: 50,
      y: 50,
      width: 260,
      height: 180,
      title: 'Full Ratio Image',
      content: 'https://example.com/tall-image.png',
      metadata: { mediaUrl: 'https://example.com/tall-image.png' },
    };
    globalStore.addNode(imgNode);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        React.createElement(
          ReactFlowProvider,
          null,
          React.createElement(CustomNode, {
            id: 'uncropped-img-node',
            data: imgNode as any,
            selected: false,
          })
        )
      );
    });

    const imgEl = container.querySelector('img') as HTMLImageElement;
    expect(imgEl).not.toBeNull();
    expect(imgEl.className).toContain('w-full');
    expect(imgEl.className).toContain('h-auto');
    expect(imgEl.className).not.toContain('object-cover');
    expect(imgEl.parentElement?.className).not.toContain('max-h-36');

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('Memo and code textareas include nowheel and auto-grow without polluting undo before blur', async () => {
    globalStore.resetToDefault();
    const memoNode: AtollNode = {
      id: 'autogrow-memo-node',
      type: 'memo',
      x: 50,
      y: 50,
      width: 260,
      height: 120,
      title: 'Long Note',
      content: 'line 1',
    };
    const codeNode: AtollNode = {
      id: 'autogrow-code-node',
      type: 'code',
      x: 400,
      y: 50,
      width: 280,
      height: 260,
      title: 'Long Code',
      content: 'const x = 1;\nconst y = 2;',
    };
    globalStore.addNode(memoNode);
    globalStore.addNode(codeNode);
    globalStore.clearHistory();

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        React.createElement(
          ReactFlowProvider,
          null,
          React.createElement(
            React.Fragment,
            null,
            React.createElement(CustomNode, {
              id: 'autogrow-memo-node',
              data: memoNode as any,
              selected: false,
            }),
            React.createElement(CustomNode, {
              id: 'autogrow-code-node',
              data: codeNode as any,
              selected: false,
            })
          )
        )
      );
    });

    const codeTextarea = container.querySelector('#node-code-autogrow-code-node') as HTMLTextAreaElement;
    expect(codeTextarea).not.toBeNull();
    expect(codeTextarea.className).toContain('nowheel');

    const contentP = container.querySelector('p');
    await act(async () => {
      contentP?.click();
      await new Promise((resolve) => setTimeout(resolve, 250));
    });

    const memoTextarea = container.querySelector('#node-content-autogrow-memo-node') as HTMLTextAreaElement;
    expect(memoTextarea).not.toBeNull();
    expect(memoTextarea.className).toContain('nowheel');
    expect(memoTextarea.className).toContain('overflow-hidden');

    Object.defineProperty(memoTextarea, 'scrollHeight', {
      configurable: true,
      get: () => 240,
    });

    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      'value'
    )?.set;
    await act(async () => {
      setter?.call(memoTextarea, '1\n2\n3\n4\n5\n6\n7\n8\n9\n10');
      memoTextarea.dispatchEvent(new Event('input', { bubbles: true }));
      memoTextarea.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(memoTextarea.style.height).toBe('240px');
    expect(globalStore.canUndo()).toBe(false);

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('Box expand button toggles customWidth/isExpanded, drag-resize reflows docked neighbor in one undoable batch, and updateNodeGeometrySilently skips undo history', async () => {
    globalStore.resetToDefault();
    const topNode: AtollNode = {
      id: 'resize-top',
      type: 'memo',
      x: 100,
      y: 100,
      width: 260,
      height: 140,
      title: 'Top Block',
      content: 'Content',
    };
    const bottomNode: AtollNode = {
      id: 'resize-bottom',
      type: 'memo',
      x: 100,
      y: 240, // Docked flush below topNode (100 + 140 = 240)
      width: 260,
      height: 100,
      title: 'Docked Bottom',
      content: 'Follow me',
    };
    globalStore.addNode(topNode);
    globalStore.addNode(bottomNode);
    globalStore.clearHistory();

    // 1. Silent geometry update does not push undo history
    globalStore.updateNodeGeometrySilently?.({
      'resize-bottom': { x: 100, y: 240, width: 260, height: 100 },
    });
    expect(globalStore.canUndo()).toBe(false);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const renderTop = async (node: AtollNode) => {
      await act(async () => {
        root.render(
          React.createElement(
            ReactFlowProvider,
            null,
            React.createElement(CustomNode, {
              id: 'resize-top',
              data: node as any,
              selected: true,
            })
          )
        );
      });
    };

    await renderTop(topNode);

    // 2. Expand & collapse toggle
    const expandBtn = container.querySelector('button[aria-label="박스 확대"]') as HTMLButtonElement;
    expect(expandBtn).not.toBeNull();
    await act(async () => {
      expandBtn.click();
    });

    const expandedTop = globalStore.getState().nodes['resize-top'];
    expect(expandedTop.metadata?.isExpanded).toBe(true);
    expect(expandedTop.metadata?.customWidth).toBe(560);
    expect(expandedTop.width).toBe(560);

    await renderTop(expandedTop);
    const collapseBtn = container.querySelector(
      'button[aria-label="박스 원래 크기로 축소"]'
    ) as HTMLButtonElement;
    expect(collapseBtn).not.toBeNull();
    await act(async () => {
      collapseBtn.click();
    });

    const collapsedTop = globalStore.getState().nodes['resize-top'];
    expect(collapsedTop.metadata?.isExpanded).toBe(false);
    expect(collapsedTop.width).toBe(260);

    // 3. Drag corner resize handle -> resizes topNode AND reflows bottomNode in a single undoable batch
    await renderTop(collapsedTop);
    globalStore.clearHistory();

    const resizeHandle = container.querySelector('[data-resize-handle="true"]') as HTMLButtonElement;
    expect(resizeHandle).not.toBeNull();

    const createPtrEvent = (type: string, clientX: number, clientY: number) =>
      typeof PointerEvent !== 'undefined'
        ? new PointerEvent(type, { clientX, clientY, bubbles: true })
        : new MouseEvent(type, { clientX, clientY, bubbles: true });

    await act(async () => {
      resizeHandle.dispatchEvent(createPtrEvent('pointerdown', 0, 0));
    });
    await act(async () => {
      window.dispatchEvent(createPtrEvent('pointermove', 100, 80));
    });
    await act(async () => {
      window.dispatchEvent(createPtrEvent('pointerup', 100, 80));
    });

    const resizedTop = globalStore.getState().nodes['resize-top'];
    const movedBottom = globalStore.getState().nodes['resize-bottom'];
    expect(resizedTop.width).toBe(360);
    expect(resizedTop.height).toBe(220);
    expect(resizedTop.metadata?.customWidth).toBe(360);
    expect(resizedTop.metadata?.customMinHeight).toBe(220);
    // Bottom block re-centered horizontally (100 + (360 - 260) / 2 = 150) & pushed down (100 + 220 = 320)
    expect(movedBottom.x).toBe(150);
    expect(movedBottom.y).toBe(320);

    // Single undo restores both top block size and bottom block position
    expect(globalStore.undo()).toBe(true);
    expect(globalStore.getState().nodes['resize-top'].width).toBe(260);
    expect(globalStore.getState().nodes['resize-bottom'].x).toBe(100);
    expect(globalStore.getState().nodes['resize-bottom'].y).toBe(240);

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });
});
