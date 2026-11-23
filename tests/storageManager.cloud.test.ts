import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { LocalStorageAdapter } from '../src/storage/localStorageAdapter';
import { StorageManager } from '../src/storage/storageManager';
import {
  CloudSyncAdapter,
  CloudWorkspaceDoc,
  FirestoreConflictError,
  SaveWorkspaceTransactionOptions,
  SaveWorkspaceTransactionResult,
} from '../src/storage/firestoreAdapter';
import { computeContentHash } from '../src/storage/contentHash';
import { AtollState } from '../src/state/types';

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

class MockCloudServerAdapter implements CloudSyncAdapter {
  docs: Record<string, CloudWorkspaceDoc> = {};
  loadCalls = 0;
  saveCalls = 0;
  keepaliveCalls: Array<{
    uid: string;
    idToken: string;
    nextRevision: number;
    contentHash: string;
  }> = [];

  async loadWorkspace(uid: string): Promise<CloudWorkspaceDoc | null> {
    this.loadCalls += 1;
    const doc = this.docs[uid];
    return doc ? structuredClone(doc) : null;
  }

  async saveWorkspaceTransaction(
    uid: string,
    state: AtollState,
    options: SaveWorkspaceTransactionOptions
  ): Promise<SaveWorkspaceTransactionResult> {
    this.saveCalls += 1;
    const existing = this.docs[uid];

    if (!existing) {
      const nextDoc: CloudWorkspaceDoc = {
        schemaVersion: 1,
        revision: 1,
        updatedAt: Date.now(),
        lastUpdatedByDeviceId: options.deviceId,
        contentHash: options.contentHash,
        state: structuredClone(state),
      };
      this.docs[uid] = nextDoc;
      return {
        revision: 1,
        updatedAt: nextDoc.updatedAt,
        contentHash: options.contentHash,
      };
    }

    if (!options.forceOverwrite && existing.revision > options.expectedBaseRevision) {
      if (existing.contentHash === options.contentHash) {
        return {
          revision: existing.revision,
          updatedAt: existing.updatedAt,
          contentHash: existing.contentHash,
          alreadySynced: true,
        };
      }
      throw new FirestoreConflictError(structuredClone(existing));
    }

    // Strictly increment from existing server revision + 1 (matches firestore.rules)
    const nextRevision = existing.revision + 1;
    const nextDoc: CloudWorkspaceDoc = {
      schemaVersion: 1,
      revision: nextRevision,
      updatedAt: Date.now(),
      lastUpdatedByDeviceId: options.deviceId,
      contentHash: options.contentHash,
      state: structuredClone(state),
    };
    this.docs[uid] = nextDoc;
    return {
      revision: nextRevision,
      updatedAt: nextDoc.updatedAt,
      contentHash: options.contentHash,
    };
  }

  flushViaKeepalive(params: {
    uid: string;
    idToken: string;
    state: AtollState;
    nextRevision: number;
    contentHash: string;
    deviceId: string;
  }): boolean {
    this.keepaliveCalls.push({
      uid: params.uid,
      idToken: params.idToken,
      nextRevision: params.nextRevision,
      contentHash: params.contentHash,
    });
    return true;
  }
}

function makeState(title: string, extra?: Partial<AtollState>): AtollState {
  return {
    currentSubcanvasId: null,
    nodes: {
      [`node-${title}`]: {
        id: `node-${title}`,
        type: 'memo',
        x: 100,
        y: 100,
        width: 260,
        height: 140,
        title,
        content: `Content for ${title}`,
      },
    },
    edges: {},
    stacks: {},
    vault: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    subcanvases: {},
    ...extra,
  };
}

describe('StorageManager Dual L1/L2 Cloud Sync Pipeline', () => {
  let mockStorage: MockLocalStorage;
  let localAdapter: LocalStorageAdapter;
  let cloudAdapter: MockCloudServerAdapter;
  let onlineFlag: boolean;
  let windowListeners: Record<string, Array<() => void>>;
  let documentListeners: Record<string, Array<() => void>>;
  let mockVisibilityState: 'visible' | 'hidden';
  let activeManagers: StorageManager[];

  beforeEach(() => {
    vi.useFakeTimers();
    mockStorage = new MockLocalStorage();
    localAdapter = new LocalStorageAdapter('atoll_test_cloud_key');
    cloudAdapter = new MockCloudServerAdapter();
    onlineFlag = true;
    windowListeners = {};
    documentListeners = {};
    mockVisibilityState = 'visible';
    activeManagers = [];

    vi.stubGlobal('localStorage', mockStorage);
    vi.stubGlobal('window', {
      localStorage: mockStorage,
      addEventListener: (type: string, fn: () => void) => {
        windowListeners[type] = windowListeners[type] ?? [];
        windowListeners[type].push(fn);
      },
      removeEventListener: (type: string, fn: () => void) => {
        windowListeners[type] = (windowListeners[type] ?? []).filter((f) => f !== fn);
      },
    });
    vi.stubGlobal('document', {
      get visibilityState() {
        return mockVisibilityState;
      },
      addEventListener: (type: string, fn: () => void) => {
        documentListeners[type] = documentListeners[type] ?? [];
        documentListeners[type].push(fn);
      },
      removeEventListener: (type: string, fn: () => void) => {
        documentListeners[type] = (documentListeners[type] ?? []).filter((f) => f !== fn);
      },
    });
  });

  afterEach(() => {
    for (const m of activeManagers) {
      m.destroy();
    }
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  function createManager(token = 'mock-id-token') {
    const manager = new StorageManager(localAdapter, 400, {
      immediateLocalSync: true,
      cloudAdapter,
      cloudDebounceMs: 3000,
      cloudMaxWaitMs: 30000,
      getIdToken: () => token,
      isOnline: () => onlineFlag,
    });
    activeManagers.push(manager);
    return manager;
  }

  it('writes L1 synchronously on viewport/navigation changes with 0 cloud writes, and debounces/maxWaits content edits', async () => {
    const manager = createManager();
    const initialState = makeState('Initial', {
      subcanvases: {
        sub1: { id: 'sub1', parentSubcanvasId: null, title: 'Sub 1', nodeIds: [] },
      },
    });
    localAdapter.saveStateSync(initialState, { ownerUid: null });

    let activeState = initialState;
    const outcome = await manager.handleUserAuthenticated('u1', {
      getCurrentState: () => activeState,
      applyState: (s) => {
        activeState = s;
      },
    });
    expect(outcome.kind).toBe('guest-promoted');
    expect(cloudAdapter.saveCalls).toBe(1);

    // Viewport pan/zoom & subcanvas navigation -> 0 cloud writes!
    manager.scheduleSave({ ...activeState, viewport: { x: 250, y: -120, zoom: 1.5 } });
    manager.scheduleSave({ ...activeState, currentSubcanvasId: 'sub1' });
    expect(localAdapter.loadStateSync()?.state.currentSubcanvasId).toBe('sub1');

    await vi.advanceTimersByTimeAsync(35_000);
    expect(cloudAdapter.saveCalls).toBe(1);

    // Edit content, then undo back to original hash before 3s -> 0 cloud writes!
    manager.scheduleSave({
      ...activeState,
      nodes: {
        ...activeState.nodes,
        'node-Initial': { ...activeState.nodes['node-Initial'], content: 'Temp edit' },
      },
    });
    expect(localAdapter.loadStateSync()?.pendingSync).toBe(true);
    manager.scheduleSave(activeState);
    expect(localAdapter.loadStateSync()?.pendingSync).toBe(false);
    await vi.advanceTimersByTimeAsync(5000);
    expect(cloudAdapter.saveCalls).toBe(1);

    // Continuous edits every 1.5s -> triggers 30s MaxWait forced commit!
    for (let i = 1; i <= 21; i++) {
      manager.scheduleSave({
        ...activeState,
        nodes: {
          ...activeState.nodes,
          'node-Initial': { ...activeState.nodes['node-Initial'], content: `Edit ${i}` },
        },
      });
      await vi.advanceTimersByTimeAsync(1500);
    }

    expect(cloudAdapter.saveCalls).toBeGreaterThanOrEqual(2);
    expect(cloudAdapter.docs['u1'].revision).toBeGreaterThanOrEqual(2);
  });

  it('handles 3-way login: guest-portal-merged when both guest and cloud have data, and isolates leftover other-user L1 data', async () => {
    const cloudState = makeState('CloudWork');
    cloudAdapter.docs['user-A'] = {
      schemaVersion: 1,
      revision: 3,
      updatedAt: Date.now() - 1000,
      lastUpdatedByDeviceId: 'other-pc',
      contentHash: computeContentHash(cloudState),
      state: cloudState,
    };

    const guestState = makeState('GuestIdea');
    localAdapter.saveStateSync(guestState, { ownerUid: null, pendingSync: false });

    const manager = createManager();
    let appState = guestState;
    const res = await manager.handleUserAuthenticated('user-A', {
      getCurrentState: () => appState,
      applyState: (s) => {
        appState = s;
      },
    });

    expect(res.kind).toBe('guest-portal-merged');
    if (res.kind === 'guest-portal-merged') {
      expect(res.importedNodeCount).toBe(1);
      expect(appState.nodes[res.portalNodeId].metadata?.childSubcanvasId).toBe(
        res.containerSubcanvasId
      );
      expect(appState.nodes['node-CloudWork']).toBeDefined();
    }

    // Account isolation check: leftover ownerUid 'user-A' must NEVER merge into 'user-B'
    const userBState = makeState('UserBOnly');
    cloudAdapter.docs['user-B'] = {
      schemaVersion: 1,
      revision: 1,
      updatedAt: Date.now(),
      lastUpdatedByDeviceId: 'b-device',
      contentHash: computeContentHash(userBState),
      state: userBState,
    };

    const resB = await manager.handleUserAuthenticated('user-B', {
      getCurrentState: () => appState,
      applyState: (s) => {
        appState = s;
      },
    });
    expect(resB.kind).toBe('cloud-loaded');
    expect(Object.keys(appState.nodes)).toEqual(['node-UserBOnly']);
  });

  it('prevents false self-conflict after keepalive REST PATCH succeeded in previous session', async () => {
    const editedState = makeState('SavedViaKeepalive');
    const hash = computeContentHash(editedState);

    // L1 still shows pendingSync: true, baseRevision: 5 (because pagehide cannot await response)
    localAdapter.saveStateSync(editedState, {
      ownerUid: 'u1',
      baseRevision: 5,
      pendingSync: true,
      contentHash: hash,
    });

    // Server already received the keepalive PATCH and bumped revision to 6 with exact same contentHash!
    cloudAdapter.docs['u1'] = {
      schemaVersion: 1,
      revision: 6,
      updatedAt: Date.now(),
      lastUpdatedByDeviceId: 'prev-tab',
      contentHash: hash,
      state: editedState,
    };

    const manager = createManager();
    let appState = editedState;
    const outcome = await manager.handleUserAuthenticated('u1', {
      getCurrentState: () => appState,
      applyState: (s) => {
        appState = s;
      },
    });

    expect(outcome.kind).toBe('boot-self-sync-confirmed');
    expect(outcome.revision).toBe(6);
    expect(manager.getCloudSyncState().pendingSync).toBe(false);
    expect(manager.getCloudSyncState().baseRevision).toBe(6);
    // Zero conflict backup portals created!
    expect(Object.keys(appState.nodes)).toEqual(['node-SavedViaKeepalive']);
  });

  it('creates Diff-only conflict backup portal at boot when server has truly different contentHash', async () => {
    const localState = makeState('LocalOfflineEdit');
    const serverState = makeState('RemoteDeviceEdit');

    localAdapter.saveStateSync(localState, {
      ownerUid: 'u1',
      baseRevision: 5,
      pendingSync: true,
      contentHash: computeContentHash(localState),
    });

    cloudAdapter.docs['u1'] = {
      schemaVersion: 1,
      revision: 6,
      updatedAt: Date.now(),
      lastUpdatedByDeviceId: 'mobile',
      contentHash: computeContentHash(serverState),
      state: serverState,
    };

    const manager = createManager();
    let appState = localState;
    const outcome = await manager.handleUserAuthenticated('u1', {
      getCurrentState: () => appState,
      applyState: (s) => {
        appState = s;
      },
    });

    expect(outcome.kind).toBe('boot-conflict-merged');
    if (outcome.kind === 'boot-conflict-merged') {
      expect(outcome.revision).toBe(7);
      expect(appState.nodes['node-RemoteDeviceEdit']).toBeDefined();
      expect(appState.nodes[outcome.portalNodeId].title).toContain('동기화 충돌 백업');
    }
  });

  it('pauses without overwriting during live conflict and supports force-overwrite with serverDoc.revision + 1', async () => {
    const v1 = makeState('V1');
    cloudAdapter.docs['u1'] = {
      schemaVersion: 1,
      revision: 1,
      updatedAt: Date.now() - 5000,
      lastUpdatedByDeviceId: 'pc',
      contentHash: computeContentHash(v1),
      state: v1,
    };

    const manager = createManager();
    let appState = v1;
    await manager.handleUserAuthenticated('u1', {
      getCurrentState: () => appState,
      applyState: (s) => {
        appState = s;
      },
    });

    // Meanwhile another device updates server to revision 4
    const v4 = makeState('RemoteV4');
    cloudAdapter.docs['u1'] = {
      schemaVersion: 1,
      revision: 4,
      updatedAt: Date.now(),
      lastUpdatedByDeviceId: 'tablet',
      contentHash: computeContentHash(v4),
      state: v4,
    };

    // User edits locally and hits 3s debounce
    const localV2 = makeState('LocalUnsavedWork');
    appState = localV2;
    manager.scheduleSave(localV2);
    await vi.advanceTimersByTimeAsync(3100);

    // Sync paused in conflict state without overwriting active appState!
    expect(manager.getCloudSyncState().status).toBe('conflict');
    expect(manager.getCloudSyncState().conflict?.serverDoc.revision).toBe(4);
    expect(appState.nodes['node-LocalUnsavedWork']).toBeDefined();

    // Force-overwrite commits cleanly with serverDoc.revision + 1 (= 5), not baseRevision + 1 (= 2)!
    const resolveRes = await manager.resolveConflict('force-overwrite', {
      applyState: (s) => {
        appState = s;
      },
    });

    expect(resolveRes.ok).toBe(true);
    if (resolveRes.ok) {
      expect(resolveRes.revision).toBe(5);
    }
    expect(cloudAdapter.docs['u1'].revision).toBe(5);
    expect(cloudAdapter.docs['u1'].state.nodes['node-LocalUnsavedWork']).toBeDefined();
    expect(manager.getCloudSyncState().status).toBe('cloud-synced');
  });

  it('blocks sign-out safely when offline with unsynced changes, flushes on reconnect, and sends keepalive on pagehide', async () => {
    const initial = makeState('Initial');
    const manager = createManager('fresh-token-xyz');
    let appState = initial;
    await manager.handleUserAuthenticated('u1', {
      getCurrentState: () => appState,
      applyState: (s) => {
        appState = s;
      },
    });

    // Go offline and make an edit
    onlineFlag = false;
    for (const fn of windowListeners['offline'] ?? []) fn();

    const offlineEdit = makeState('OfflineWork');
    manager.scheduleSave(offlineEdit);
    expect(manager.getCloudSyncState().status).toBe('offline');
    expect(manager.getCloudSyncState().pendingSync).toBe(true);

    // Attempt sign-out while offline -> MUST refuse and preserve local data!
    const signOutCheck = await manager.prepareSignOut();
    expect(signOutCheck.canSignOutSafely).toBe(false);
    expect(signOutCheck.reason).toBe('offline');
    expect(localAdapter.loadStateSync()?.state.nodes['node-OfflineWork']).toBeDefined();

    // Simulate pagehide while pendingSync === true -> triggers keepalive with baseRevision + 1
    for (const fn of windowListeners['pagehide'] ?? []) fn();
    expect(cloudAdapter.keepaliveCalls).toHaveLength(1);
    expect(cloudAdapter.keepaliveCalls[0]).toMatchObject({
      uid: 'u1',
      idToken: 'fresh-token-xyz',
      nextRevision: 2,
      contentHash: computeContentHash(offlineEdit),
    });

    // Simulate network reconnect -> automatically flushes pendingSync to cloud!
    onlineFlag = true;
    for (const fn of windowListeners['online'] ?? []) fn();
    await vi.waitFor(() => {
      expect(manager.getCloudSyncState().status).toBe('cloud-synced');
    });
    expect(cloudAdapter.docs['u1'].revision).toBe(2);
  });
});
