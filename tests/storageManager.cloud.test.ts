import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { LocalStorageAdapter } from '../src/storage/localStorageAdapter';
import { StorageManager } from '../src/storage/storageManager';
import {
  CloudSyncAdapter,
  CloudWorkspaceDoc,
  SaveWorkspaceOptions,
  SaveWorkspaceResult,
} from '../src/storage/firestoreAdapter';
import { computeContentHash } from '../src/storage/contentHash';
import { computeBaselineHashes } from '../src/storage/stateMerger';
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

class MockRealtimeCloudAdapter implements CloudSyncAdapter {
  docs: Record<string, CloudWorkspaceDoc> = {};
  loadCalls = 0;
  saveCalls = 0;
  activeListeners: Map<
    string,
    Set<{ onDoc: (doc: CloudWorkspaceDoc | null) => void; onError: (err: Error) => void }>
  > = new Map();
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

  async saveWorkspace(
    uid: string,
    state: AtollState,
    options: SaveWorkspaceOptions
  ): Promise<SaveWorkspaceResult> {
    this.saveCalls += 1;
    const nextDoc: CloudWorkspaceDoc = {
      schemaVersion: 1,
      revision: Math.max(1, Math.floor(options.revision)),
      updatedAt: options.updatedAt ?? Date.now(),
      lastUpdatedByDeviceId: options.deviceId,
      contentHash: options.contentHash,
      state: structuredClone(state),
    };
    this.docs[uid] = nextDoc;
    this.emitSnapshot(uid, nextDoc);
    return {
      revision: nextDoc.revision,
      updatedAt: nextDoc.updatedAt,
      contentHash: nextDoc.contentHash,
    };
  }

  subscribeWorkspace(
    uid: string,
    callbacks: { onDoc: (doc: CloudWorkspaceDoc | null) => void; onError: (err: Error) => void }
  ): () => void {
    if (!this.activeListeners.has(uid)) {
      this.activeListeners.set(uid, new Set());
    }
    const set = this.activeListeners.get(uid)!;
    set.add(callbacks);
    return () => {
      set.delete(callbacks);
    };
  }

  pushRemoteUpdate(uid: string, remoteDoc: CloudWorkspaceDoc): void {
    this.docs[uid] = structuredClone(remoteDoc);
    this.emitSnapshot(uid, remoteDoc);
  }

  private emitSnapshot(uid: string, doc: CloudWorkspaceDoc | null): void {
    const set = this.activeListeners.get(uid);
    if (!set) return;
    for (const cb of set) {
      cb.onDoc(doc ? structuredClone(doc) : null);
    }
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

describe('StorageManager Real-Time Streaming & 3-Way Auto-Merge Pipeline', () => {
  let mockStorage: MockLocalStorage;
  let localAdapter: LocalStorageAdapter;
  let cloudAdapter: MockRealtimeCloudAdapter;
  let onlineFlag: boolean;
  let windowListeners: Record<string, Array<() => void>>;
  let documentListeners: Record<string, Array<() => void>>;
  let mockVisibilityState: 'visible' | 'hidden';
  let activeManagers: StorageManager[];

  beforeEach(() => {
    vi.useFakeTimers();
    mockStorage = new MockLocalStorage();
    localAdapter = new LocalStorageAdapter('atoll_test_realtime_key');
    cloudAdapter = new MockRealtimeCloudAdapter();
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
      cloudDebounceMs: 2000,
      cloudMaxWaitMs: 20000,
      hiddenIdleTimeoutMs: 5 * 60 * 1000,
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

    // Viewport pan/zoom & subcanvas navigation -> 0 cloud writes
    manager.scheduleSave({ ...activeState, viewport: { x: 250, y: -120, zoom: 1.5 } });
    manager.scheduleSave({ ...activeState, currentSubcanvasId: 'sub1' });
    expect(localAdapter.loadStateSync()?.state.currentSubcanvasId).toBe('sub1');

    await vi.advanceTimersByTimeAsync(25_000);
    expect(cloudAdapter.saveCalls).toBe(1);

    // Edit content, then undo back to original hash before 2s -> 0 cloud writes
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
    await vi.advanceTimersByTimeAsync(3000);
    expect(cloudAdapter.saveCalls).toBe(1);

    // Continuous edits every 1s -> triggers 20s MaxWait forced commit
    for (let i = 1; i <= 21; i++) {
      manager.scheduleSave({
        ...activeState,
        nodes: {
          ...activeState.nodes,
          'node-Initial': { ...activeState.nodes['node-Initial'], content: `Edit ${i}` },
        },
      });
      await vi.advanceTimersByTimeAsync(1000);
    }

    expect(cloudAdapter.saveCalls).toBeGreaterThanOrEqual(2);
  });

  it('handles pre-login guest portal isolation and isolates leftover other-user L1 data', async () => {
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

  it('confirms keepalive self-sync and performs silent 3-way boot auto-merge without modals when offline edits diverge', async () => {
    const base = makeState('Shared');
    const hash = computeContentHash(base);

    // Case 1: keepalive REST PATCH already succeeded
    localAdapter.saveStateSync(base, {
      ownerUid: 'u1',
      baseRevision: 5,
      pendingSync: true,
      contentHash: hash,
      baselineHashes: computeBaselineHashes(base),
    });
    cloudAdapter.docs['u1'] = {
      schemaVersion: 1,
      revision: 6,
      updatedAt: Date.now(),
      lastUpdatedByDeviceId: 'prev-tab',
      contentHash: hash,
      state: base,
    };

    const manager1 = createManager();
    let appState = base;
    const outcome1 = await manager1.handleUserAuthenticated('u1', {
      getCurrentState: () => appState,
      applyState: (s) => {
        appState = s;
      },
    });
    expect(outcome1.kind).toBe('boot-self-sync-confirmed');
    expect(manager1.getCloudSyncState().pendingSync).toBe(false);

    // Case 2: Both devices added different cards offline -> silent 3-way boot-merged!
    const localOffline: AtollState = {
      ...base,
      nodes: {
        ...base.nodes,
        'local-card': {
          id: 'local-card',
          type: 'memo',
          x: 200,
          y: 200,
          width: 260,
          height: 140,
          title: 'Added Offline',
        },
      },
    };
    const serverUpdated: AtollState = {
      ...base,
      nodes: {
        ...base.nodes,
        'mobile-card': {
          id: 'mobile-card',
          type: 'memo',
          x: 400,
          y: 100,
          width: 260,
          height: 140,
          title: 'Added From Mobile',
        },
      },
    };

    localAdapter.saveStateSync(localOffline, {
      ownerUid: 'u2',
      baseRevision: 5,
      pendingSync: true,
      contentHash: computeContentHash(localOffline),
      baselineHashes: computeBaselineHashes(base),
      updatedAt: 2000,
    });
    cloudAdapter.docs['u2'] = {
      schemaVersion: 1,
      revision: 6,
      updatedAt: 3000,
      lastUpdatedByDeviceId: 'mobile',
      contentHash: computeContentHash(serverUpdated),
      state: serverUpdated,
    };

    const manager2 = createManager();
    let appState2 = localOffline;
    const outcome2 = await manager2.handleUserAuthenticated('u2', {
      getCurrentState: () => appState2,
      applyState: (s) => {
        appState2 = s;
      },
    });

    expect(outcome2.kind).toBe('boot-merged');
    expect(appState2.nodes['node-Shared']).toBeDefined();
    expect(appState2.nodes['local-card']).toBeDefined();
    expect(appState2.nodes['mobile-card']).toBeDefined();
  });

  it('streams remote onSnapshot changes in real time while protecting actively edited local nodes', async () => {
    const initial: AtollState = {
      currentSubcanvasId: null,
      nodes: {
        'node-A': {
          id: 'node-A',
          type: 'memo',
          x: 100,
          y: 100,
          width: 260,
          height: 140,
          title: 'Card A',
          content: 'Original A',
        },
        'node-B': {
          id: 'node-B',
          type: 'memo',
          x: 400,
          y: 100,
          width: 260,
          height: 140,
          title: 'Card B',
          content: 'Original B',
        },
      },
      edges: {},
      stacks: {},
      vault: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      subcanvases: {},
    };

    cloudAdapter.docs['u1'] = {
      schemaVersion: 1,
      revision: 1,
      updatedAt: 1000,
      lastUpdatedByDeviceId: 'other-pc',
      contentHash: computeContentHash(initial),
      state: initial,
    };

    const manager = createManager();
    let appState = initial;
    await manager.handleUserAuthenticated('u1', {
      getCurrentState: () => appState,
      applyState: (s) => {
        appState = s;
      },
    });
    expect(manager.getCloudSyncState().isRealtimeConnected).toBe(true);

    // User starts actively typing in node-A
    manager.setNodeEditing('node-A', true);
    const localDraftA: AtollState = {
      ...appState,
      nodes: {
        ...appState.nodes,
        'node-A': {
          ...appState.nodes['node-A'],
          content: 'Drafting A right now...',
        },
      },
    };
    appState = localDraftA;
    manager.scheduleSave(localDraftA);

    // Remote device pushes update touching BOTH node-A and node-B!
    const remoteUpdate: AtollState = {
      ...initial,
      nodes: {
        'node-A': {
          ...initial.nodes['node-A'],
          content: 'Remote stale overwrite on A',
        },
        'node-B': {
          ...initial.nodes['node-B'],
          content: 'Remote update on B!',
        },
      },
    };
    cloudAdapter.pushRemoteUpdate('u1', {
      schemaVersion: 1,
      revision: 2,
      updatedAt: 999999, // Even newer timestamp!
      lastUpdatedByDeviceId: 'mobile-device',
      contentHash: computeContentHash(remoteUpdate),
      state: remoteUpdate,
    });

    // node-B updated immediately from stream, while active node-A stays protected!
    expect(appState.nodes['node-B'].content).toBe('Remote update on B!');
    expect(appState.nodes['node-A'].content).toBe('Drafting A right now...');
  });

  it('pauses realtime listener after 5m hidden idle and re-attaches when visible', async () => {
    const initial = makeState('IdleTest');
    cloudAdapter.docs['u1'] = {
      schemaVersion: 1,
      revision: 1,
      updatedAt: 1000,
      lastUpdatedByDeviceId: 'pc',
      contentHash: computeContentHash(initial),
      state: initial,
    };

    const manager = createManager();
    let appState = initial;
    await manager.handleUserAuthenticated('u1', {
      getCurrentState: () => appState,
      applyState: (s) => {
        appState = s;
      },
    });
    expect(manager.getCloudSyncState().isRealtimeConnected).toBe(true);

    mockVisibilityState = 'hidden';
    for (const fn of documentListeners['visibilitychange'] ?? []) fn();

    // Short tab switch (10s) keeps socket open
    await vi.advanceTimersByTimeAsync(10_000);
    expect(manager.getCloudSyncState().isRealtimeConnected).toBe(true);

    // Idle hidden > 5 minutes closes socket
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    expect(manager.getCloudSyncState().isRealtimeConnected).toBe(false);

    // Returning visible re-attaches socket automatically
    mockVisibilityState = 'visible';
    for (const fn of documentListeners['visibilitychange'] ?? []) fn();
    expect(manager.getCloudSyncState().isRealtimeConnected).toBe(true);
  });

  it('blocks sign-out safely when offline with unsynced changes, sends keepalive on pagehide, and auto-flushes on reconnect', async () => {
    const initial = makeState('Initial');
    const manager = createManager('fresh-token-xyz');
    let appState = initial;
    await manager.handleUserAuthenticated('u1', {
      getCurrentState: () => appState,
      applyState: (s) => {
        appState = s;
      },
    });

    onlineFlag = false;
    for (const fn of windowListeners['offline'] ?? []) fn();

    const offlineEdit = makeState('OfflineWork');
    manager.scheduleSave(offlineEdit);
    expect(manager.getCloudSyncState().status).toBe('offline');
    expect(manager.getCloudSyncState().pendingSync).toBe(true);

    const signOutCheck = await manager.prepareSignOut();
    expect(signOutCheck.canSignOutSafely).toBe(false);
    expect(signOutCheck.reason).toBe('offline');
    expect(localAdapter.loadStateSync()?.state.nodes['node-OfflineWork']).toBeDefined();

    for (const fn of windowListeners['pagehide'] ?? []) fn();
    expect(cloudAdapter.keepaliveCalls).toHaveLength(1);
    expect(cloudAdapter.keepaliveCalls[0]).toMatchObject({
      uid: 'u1',
      idToken: 'fresh-token-xyz',
      nextRevision: 2,
      contentHash: computeContentHash(offlineEdit),
    });

    onlineFlag = true;
    for (const fn of windowListeners['online'] ?? []) fn();
    await vi.waitFor(() => {
      expect(manager.getCloudSyncState().status).toBe('cloud-synced');
    });
    expect(cloudAdapter.docs['u1'].revision).toBe(2);
  });
});
