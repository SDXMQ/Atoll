/**
 * Project Atoll - Storage & Persistence Engine Test Suite
 * Validates: LocalStorageAdapter, StorageManager, AtollStore.hydrate, and Subcanvas lifecycle
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { LocalStorageAdapter } from '../src/storage/localStorageAdapter';
import { StorageManager } from '../src/storage/storageManager';
import { StorageAdapter, StoredAtollPayload } from '../src/storage/adapter';
import { AtollStore } from '../src/state/store';
import { AtollState, AtollNode } from '../src/state/types';

// Mock in-memory localStorage for happy-dom / node test environments
class MockLocalStorage {
  private store: Record<string, string> = {};

  getItem(key: string): string | null {
    return this.store[key] ?? null;
  }

  setItem(key: string, value: string): void {
    this.store[key] = value;
  }

  removeItem(key: string): void {
    delete this.store[key];
  }

  clear(): void {
    this.store = {};
  }
}

describe('Storage & Persistence Engine', () => {
  let mockStorage: MockLocalStorage;

  beforeEach(() => {
    mockStorage = new MockLocalStorage();
    vi.stubGlobal('localStorage', mockStorage);
    vi.stubGlobal('window', {
      localStorage: mockStorage,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllTimers();
  });

  // ===========================================================================
  // Suite 1: LocalStorageAdapter Contract & Robustness
  // ===========================================================================
  describe('Suite 1: LocalStorageAdapter Contract', () => {
    it('returns null when storage is initially empty', async () => {
      const adapter = new LocalStorageAdapter('test_key');
      const loaded = await adapter.loadState();
      expect(loaded).toBeNull();
      expect(adapter.loadStateSync()).toBeNull();
    });

    it('saves and loads full AtollState payload synchronously and asynchronously', async () => {
      const adapter = new LocalStorageAdapter('test_key');
      const testNode: AtollNode = {
        id: 'node-test-1',
        type: 'memo',
        x: 100,
        y: 200,
        width: 260,
        height: 140,
        title: 'Persisted Idea',
        content: 'Saved to local storage cache',
      };

      const testState: AtollState = {
        currentSubcanvasId: null,
        nodes: { [testNode.id]: testNode },
        edges: {},
        stacks: {},
        vault: [],
        viewport: { x: 50, y: -20, zoom: 1.2 },
        subcanvases: {
          'sub-1': {
            id: 'sub-1',
            parentSubcanvasId: null,
            title: 'Sub Page 1',
            nodeIds: [testNode.id],
          },
        },
      };

      await adapter.saveState(testState);

      const loaded = await adapter.loadState();
      expect(loaded).not.toBeNull();
      expect(loaded?.hasInitialized).toBe(true);
      expect(loaded?.version).toBe(1);
      expect(loaded?.state.nodes['node-test-1'].title).toBe('Persisted Idea');
      expect(loaded?.state.subcanvases?.['sub-1'].title).toBe('Sub Page 1');

      // Sync load
      const syncLoaded = adapter.loadStateSync();
      expect(syncLoaded?.state.viewport.zoom).toBe(1.2);
    });

    it('handles corrupted or invalid JSON in storage gracefully without crashing', async () => {
      mockStorage.setItem('test_corrupt', '{ corrupted json ...');
      const adapter = new LocalStorageAdapter('test_corrupt');

      expect(adapter.loadStateSync()).toBeNull();
      expect(await adapter.loadState()).toBeNull();
    });

    it('handles legacy raw state format without wrapper object', async () => {
      const rawState: AtollState = {
        currentSubcanvasId: null,
        nodes: {},
        edges: {},
        stacks: {},
        vault: [],
        viewport: { x: 0, y: 0, zoom: 1 },
      };
      mockStorage.setItem('test_legacy', JSON.stringify(rawState));
      const adapter = new LocalStorageAdapter('test_legacy');

      const loaded = adapter.loadStateSync();
      expect(loaded).not.toBeNull();
      expect(loaded?.hasInitialized).toBe(true);
      expect(loaded?.state).toBeDefined();
    });

    it('clears state cleanly from storage', async () => {
      const adapter = new LocalStorageAdapter('test_clear');
      await adapter.saveState({
        currentSubcanvasId: null,
        nodes: {},
        edges: {},
        stacks: {},
        vault: [],
        viewport: { x: 0, y: 0, zoom: 1 },
      });

      expect(adapter.loadStateSync()).not.toBeNull();
      await adapter.clearState();
      expect(adapter.loadStateSync()).toBeNull();
    });
  });

  // ===========================================================================
  // Suite 2: StorageManager Debouncing & Adapter Independence
  // ===========================================================================
  describe('Suite 2: StorageManager & Future Cloud Swapping', () => {
    it('debounces rapid save requests and notifies save status', () => {
      vi.useFakeTimers();
      const adapter = new LocalStorageAdapter('manager_test');
      const manager = new StorageManager(adapter, 300);

      const statusHistory: string[] = [];
      manager.subscribeStatus((st) => statusHistory.push(st));

      const dummyState: AtollState = {
        currentSubcanvasId: null,
        nodes: {},
        edges: {},
        stacks: {},
        vault: [],
        viewport: { x: 0, y: 0, zoom: 1 },
      };

      // Trigger rapid saves
      manager.scheduleSave(dummyState);
      manager.scheduleSave({ ...dummyState, viewport: { x: 10, y: 20, zoom: 1 } });
      manager.scheduleSave({ ...dummyState, viewport: { x: 99, y: 99, zoom: 1.5 } });

      expect(manager.getStatus()).toBe('saving');
      // Before debounce fires, storage should not have the final state yet
      expect(adapter.loadStateSync()).toBeNull();

      // Fast forward past debounce
      vi.advanceTimersByTime(350);

      expect(manager.getStatus()).toBe('saved');
      expect(adapter.loadStateSync()?.state.viewport.zoom).toBe(1.5);
    });

    it('flush immediately persists pending state without waiting for timer', () => {
      vi.useFakeTimers();
      const adapter = new LocalStorageAdapter('flush_test');
      const manager = new StorageManager(adapter, 500);

      const state: AtollState = {
        currentSubcanvasId: null,
        nodes: {
          urgent: {
            id: 'urgent',
            type: 'memo',
            x: 0,
            y: 0,
            width: 100,
            height: 100,
            title: 'Urgent Note',
          },
        },
        edges: {},
        stacks: {},
        vault: [],
        viewport: { x: 0, y: 0, zoom: 1 },
      };

      manager.scheduleSave(state);
      expect(adapter.loadStateSync()).toBeNull();

      // Immediately flush (e.g. on window close or route leave)
      manager.flush();
      expect(adapter.loadStateSync()?.state.nodes['urgent'].title).toBe('Urgent Note');
      expect(manager.getStatus()).toBe('saved');
    });

    it('allows swapping storage adapter seamlessly (e.g. for future Firebase integration)', async () => {
      // Mock custom cloud adapter (like a future FirebaseFirestoreAdapter)
      const cloudStore: Record<string, StoredAtollPayload> = {};
      const mockCloudAdapter: StorageAdapter = {
        async loadState() {
          return cloudStore['canvas'] ?? null;
        },
        async saveState(state, metadata) {
          cloudStore['canvas'] = {
            version: 1,
            updatedAt: Date.now(),
            hasInitialized: true,
            state,
          };
        },
        async clearState() {
          delete cloudStore['canvas'];
        },
      };

      const manager = new StorageManager(mockCloudAdapter, 100);
      expect(manager.getAdapter()).toBe(mockCloudAdapter);

      const state: AtollState = {
        currentSubcanvasId: null,
        nodes: {
          cloudNode: {
            id: 'cloudNode',
            type: 'code',
            x: 10,
            y: 20,
            width: 200,
            height: 100,
          },
        },
        edges: {},
        stacks: {},
        vault: [],
        viewport: { x: 0, y: 0, zoom: 1 },
      };

      await mockCloudAdapter.saveState(state);
      const loaded = await mockCloudAdapter.loadState();
      expect(loaded?.state.nodes['cloudNode']).toBeDefined();
    });
  });

  // ===========================================================================
  // Suite 3: AtollStore Hydration & Subcanvas APIs
  // ===========================================================================
  describe('Suite 3: AtollStore Hydrate & Subcanvas Lifecycle', () => {
    it('creates subcanvas and properly registers hierarchy and titles', () => {
      const store = new AtollStore();
      const subId = store.createSubcanvas('Architecture Design');

      const state = store.getState();
      expect(state.subcanvases?.[subId]).toBeDefined();
      expect(state.subcanvases?.[subId].title).toBe('Architecture Design');
      expect(state.subcanvases?.[subId].parentSubcanvasId).toBeNull();
    });

    it('removes subcanvas and auto-exits to parent if current canvas is deleted', () => {
      const store = new AtollStore();
      const parentId = store.createSubcanvas('Parent Space');
      store.enterSubcanvas(parentId);

      const childId = store.createSubcanvas('Child Space', parentId);
      store.enterSubcanvas(childId);
      expect(store.getState().currentSubcanvasId).toBe(childId);

      // Remove active child subcanvas
      store.removeSubcanvas(childId);
      // Should have exited back to parentId
      expect(store.getState().currentSubcanvasId).toBe(parentId);
      expect(store.getState().subcanvases?.[childId]).toBeUndefined();
    });

    it('hydrate replaces state tree immutably and notifies subscribers', () => {
      const store = new AtollStore();
      const listener = vi.fn();
      store.subscribe(listener);

      const persistedState: Partial<AtollState> = {
        nodes: {
          hydrated1: {
            id: 'hydrated1',
            type: 'preview',
            x: 50,
            y: 80,
            width: 200,
            height: 100,
            title: 'Hydrated Preview',
          },
        },
        viewport: { x: 300, y: 150, zoom: 0.8 },
      };

      store.hydrate(persistedState);

      expect(listener).toHaveBeenCalledTimes(1);
      const state = store.getState();
      expect(state.nodes['hydrated1'].title).toBe('Hydrated Preview');
      expect(state.viewport).toEqual({ x: 300, y: 150, zoom: 0.8 });
    });

    it('resetToDefault clears all nodes, edges, stacks, and subcanvases', () => {
      const store = new AtollStore();
      store.addNode({ id: 'n1', type: 'memo', x: 0, y: 0, width: 100, height: 100 });
      store.createSubcanvas('Temp Sub');

      expect(Object.keys(store.getState().nodes)).toHaveLength(1);

      store.resetToDefault();
      const resetState = store.getState();
      expect(Object.keys(resetState.nodes)).toHaveLength(0);
      expect(Object.keys(resetState.edges)).toHaveLength(0);
      expect(Object.keys(resetState.subcanvases || {})).toHaveLength(0);
      expect(resetState.currentSubcanvasId).toBeNull();
    });

    it('removeNode cascade-deletes isolated imported portal subtree while preserving regular node subcanvases', () => {
      const store = new AtollStore();
      store.hydrate({
        currentSubcanvasId: null,
        nodes: {
          'portal-mig_test_1111': {
            id: 'portal-mig_test_1111',
            type: 'memo',
            x: 100,
            y: 100,
            width: 280,
            height: 148,
            title: '📦 가져온 생각 조각',
            metadata: {
              isImportedPortal: true,
              childSubcanvasId: 'subcanvas-mig_test_1111-root',
            },
          },
          'mig_test_1111_child': {
            id: 'mig_test_1111_child',
            type: 'memo',
            x: 50,
            y: 50,
            width: 260,
            height: 140,
            title: 'Isolated Child',
            content: 'Keep for symlink',
            subcanvasId: 'subcanvas-mig_test_1111-root',
          },
          'external-link': {
            id: 'external-link',
            type: 'memo',
            x: 300,
            y: 100,
            width: 260,
            height: 140,
            title: 'Old Link Title',
            isSymbolicLink: true,
            symbolicTargetId: 'mig_test_1111_child',
          },
          'regular-parent': {
            id: 'regular-parent',
            type: 'memo',
            x: 0,
            y: 0,
            width: 260,
            height: 140,
            title: 'Regular Block',
            metadata: { childSubcanvasId: 'regular-sub' },
          },
          'regular-sub-child': {
            id: 'regular-sub-child',
            type: 'memo',
            x: 10,
            y: 10,
            width: 260,
            height: 140,
            title: 'Regular Sub Child',
            subcanvasId: 'regular-sub',
          },
        },
        edges: {
          'portal-edge': {
            id: 'portal-edge',
            sourceNodeId: 'mig_test_1111_child',
            targetNodeId: 'mig_test_1111_child',
            subcanvasId: 'subcanvas-mig_test_1111-root',
          },
        },
        stacks: {},
        vault: [],
        viewport: { x: 0, y: 0, zoom: 1 },
        subcanvases: {
          'subcanvas-mig_test_1111-root': {
            id: 'subcanvas-mig_test_1111-root',
            parentSubcanvasId: null,
            title: '가져온 생각 조각',
            nodeIds: ['mig_test_1111_child'],
          },
          'regular-sub': {
            id: 'regular-sub',
            parentSubcanvasId: null,
            title: 'Regular Sub',
            nodeIds: ['regular-sub-child'],
          },
        },
      });

      // Deleting regular parent leaves its subcanvas and child intact
      store.removeNode('regular-parent');
      expect(store.getState().nodes['regular-parent']).toBeUndefined();
      expect(store.getState().subcanvases?.['regular-sub']).toBeDefined();
      expect(store.getState().nodes['regular-sub-child']).toBeDefined();

      // Deleting imported portal cascade-deletes its isolated subtree and promotes external symlink
      store.removeNode('portal-mig_test_1111');
      const finalState = store.getState();
      expect(finalState.nodes['portal-mig_test_1111']).toBeUndefined();
      expect(finalState.nodes['mig_test_1111_child']).toBeUndefined();
      expect(finalState.subcanvases?.['subcanvas-mig_test_1111-root']).toBeUndefined();
      expect(finalState.edges['portal-edge']).toBeUndefined();
      expect(finalState.nodes['external-link'].isSymbolicLink).toBe(false);
      expect(finalState.nodes['external-link'].title).toBe('Isolated Child');
      expect(finalState.nodes['external-link'].content).toBe('Keep for symlink');
    });
  });
});
