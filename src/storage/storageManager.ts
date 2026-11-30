import { AtollState } from '../state/types';
import { StorageAdapter, StorageMetadata, StoredAtollPayload } from './adapter';
import {
  CURRENT_STORAGE_VERSION,
  defaultLocalStorageAdapter,
  LocalStorageAdapter,
} from './localStorageAdapter';
import {
  INLINE_DOC_MAX_BYTES,
  MAX_WORKSPACE_BYTES,
  WARN_WORKSPACE_BYTES,
  computeContentHash,
  estimatePayloadBytes,
  isNonEmptyAtollState,
} from './contentHash';
import { CloudSyncAdapter, CloudWorkspaceDoc } from './firestoreAdapter';
import { deduplicateRecursivePortals, mergeGuestIntoCloudPortal } from './portalMerger';
import {
  BaselineHashes,
  computeBaselineHashes,
  mergeConcurrentStates,
} from './stateMerger';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export type SaveStatusListener = (status: SaveStatus) => void;

export type CloudSyncStatus =
  | 'local-saved'
  | 'syncing'
  | 'cloud-synced'
  | 'offline'
  | 'error';

export interface CloudSyncStateSnapshot {
  status: CloudSyncStatus;
  isCloudEnabled: boolean;
  uid: string | null;
  baseRevision: number;
  pendingSync: boolean;
  estimatedDocBytes: number;
  isNearCapacity: boolean;
  isChunked: boolean;
  lastSyncedAt: number | null;
  isRealtimeConnected: boolean;
  lastError: string | null;
}

export type CloudSyncListener = (snapshot: CloudSyncStateSnapshot) => void;

export interface StorageManagerOptions {
  immediateLocalSync?: boolean;
  cloudAdapter?: CloudSyncAdapter | null;
  cloudDebounceMs?: number;
  cloudMaxWaitMs?: number;
  hiddenIdleTimeoutMs?: number;
  getIdToken?: () => string | null;
  refreshIdTokenIfNeeded?: () => Promise<string | null>;
  isOnline?: () => boolean;
}

export type FlushResult =
  | { ok: true; mode: 'local' | 'cloud'; skipped?: boolean; revision?: number }
  | {
      ok: false;
      reason: 'offline' | 'oversize' | 'error';
      message?: string;
    };

export type AuthSyncOutcome =
  | {
      kind: 'cloud-loaded';
      revision: number;
      cleanedDuplicates?: { removedNodes: number; removedSubcanvases: number };
    }
  | { kind: 'cloud-initialized'; revision: number }
  | { kind: 'boot-recovered'; revision: number }
  | { kind: 'boot-self-sync-confirmed'; revision: number }
  | { kind: 'boot-merged'; revision: number }
  | { kind: 'guest-promoted'; revision: number }
  | {
      kind: 'guest-portal-merged';
      revision: number;
      portalNodeId: string;
      containerSubcanvasId: string;
      importedNodeCount: number;
    }
  | { kind: 'guest-merge-oversize'; revision: number; backupJson: string }
  | { kind: 'offline-deferred'; reason: string };

export interface AuthSyncHooks {
  getCurrentState: () => AtollState;
  applyState: (state: AtollState) => void;
}

const DEVICE_ID_STORAGE_KEY = 'atoll_device_id';
const MAX_BACKOFF_RETRIES = 3;
const DEFAULT_HIDDEN_IDLE_TIMEOUT_MS = 5 * 60 * 1000;

function createEmptyAtollState(): AtollState {
  return {
    currentSubcanvasId: null,
    nodes: {},
    edges: {},
    stacks: {},
    vault: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    subcanvases: {},
  };
}

function getOrCreateDeviceId(): string {
  const fallback = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
      if (existing) return existing;
      window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, fallback);
    }
  } catch {
    // Ignore storage restriction errors
  }
  return fallback;
}

export class StorageManager {
  private adapter: StorageAdapter;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingState: AtollState | null = null;
  private statusListeners: Set<SaveStatusListener> = new Set();
  private cloudListeners: Set<CloudSyncListener> = new Set();
  private currentStatus: SaveStatus = 'idle';
  private debounceMs: number;

  // Dual L1/L2 Real-Time Streaming pipeline
  private immediateLocalSync: boolean;
  private cloudAdapter: CloudSyncAdapter | null;
  private cloudDebounceMs: number;
  private cloudMaxWaitMs: number;
  private hiddenIdleTimeoutMs: number;
  private getIdToken?: () => string | null;
  private refreshIdTokenIfNeeded?: () => Promise<string | null>;
  private isOnlineCheck?: () => boolean;

  private deviceId: string;
  private activeUid: string | null = null;
  private baseRevision = 0;
  private pendingSync = false;
  private lastSyncedContentHash: string | null = null;
  private baselineHashes: BaselineHashes | null = null;
  private latestState: AtollState | null = null;
  private localContentUpdatedAt = 0;
  private lastSyncedAt: number | null = null;
  private estimatedDocBytes = 0;
  private isChunkedStorage = false;
  private cachedL1OwnerUid: string | null = null;
  private cachedL1ContentHash: string | null = null;
  private cloudStatus: CloudSyncStatus = 'local-saved';
  private lastError: string | null = null;

  private editingNodeIds: Set<string> = new Set();
  private draggingNodeIds: Set<string> = new Set();
  private authHooks: AuthSyncHooks | null = null;
  private deferredAuthHooks: AuthSyncHooks | null = null;
  private snapshotUnsubscribe: (() => void) | null = null;
  private isRealtimeConnected = false;

  private cloudDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private cloudMaxWaitTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private hiddenIdleTimer: ReturnType<typeof setTimeout> | null = null;
  private retryAttempt = 0;
  private inFlightFlush: Promise<FlushResult> | null = null;
  private inFlightAuth: { uid: string; promise: Promise<AuthSyncOutcome> } | null = null;
  private suppressScheduleDepth = 0;

  private isLifecycleRegistered = false;
  private handleBeforeUnloadRef: (() => void) | null = null;
  private handlePageHideRef: (() => void) | null = null;
  private handleVisibilityChangeRef: (() => void) | null = null;
  private handleOnlineRef: (() => void) | null = null;
  private handleOfflineRef: (() => void) | null = null;

  constructor(
    adapter: StorageAdapter = defaultLocalStorageAdapter,
    debounceMs = 400,
    options?: StorageManagerOptions
  ) {
    this.adapter = adapter;
    this.debounceMs = debounceMs;
    this.immediateLocalSync = Boolean(options?.immediateLocalSync);
    this.cloudAdapter = options?.cloudAdapter ?? null;
    this.cloudDebounceMs = options?.cloudDebounceMs ?? 2000;
    this.cloudMaxWaitMs = options?.cloudMaxWaitMs ?? 20000;
    this.hiddenIdleTimeoutMs = options?.hiddenIdleTimeoutMs ?? DEFAULT_HIDDEN_IDLE_TIMEOUT_MS;
    this.getIdToken = options?.getIdToken;
    this.refreshIdTokenIfNeeded = options?.refreshIdTokenIfNeeded;
    this.isOnlineCheck = options?.isOnline;
    this.deviceId = getOrCreateDeviceId();

    if (this.immediateLocalSync) {
      const initial = this.loadL1Sync();
      if (initial) {
        this.latestState = initial.state;
        this.baseRevision = initial.baseRevision ?? 0;
        this.pendingSync = Boolean(initial.pendingSync);
        this.baselineHashes = initial.baselineHashes ?? null;
        this.localContentUpdatedAt = initial.updatedAt ?? 0;
        this.estimatedDocBytes = estimatePayloadBytes(initial.state);
        this.cachedL1OwnerUid = initial.ownerUid ?? null;
        this.cachedL1ContentHash = initial.contentHash ?? computeContentHash(initial.state);
        this.isChunkedStorage = this.estimatedDocBytes > INLINE_DOC_MAX_BYTES;
      }
    }

    this.registerLifecycleHandlers();
  }

  configureCloudSync(options: Partial<StorageManagerOptions>): void {
    if (options.immediateLocalSync !== undefined) {
      this.immediateLocalSync = options.immediateLocalSync;
    }
    if (options.cloudAdapter !== undefined) {
      this.cloudAdapter = options.cloudAdapter;
    }
    if (options.cloudDebounceMs !== undefined) {
      this.cloudDebounceMs = options.cloudDebounceMs;
    }
    if (options.cloudMaxWaitMs !== undefined) {
      this.cloudMaxWaitMs = options.cloudMaxWaitMs;
    }
    if (options.hiddenIdleTimeoutMs !== undefined) {
      this.hiddenIdleTimeoutMs = options.hiddenIdleTimeoutMs;
    }
    if (options.getIdToken !== undefined) {
      this.getIdToken = options.getIdToken;
    }
    if (options.refreshIdTokenIfNeeded !== undefined) {
      this.refreshIdTokenIfNeeded = options.refreshIdTokenIfNeeded;
    }
    if (options.isOnline !== undefined) {
      this.isOnlineCheck = options.isOnline;
    }
    this.emitCloudState();
  }

  setAdapter(newAdapter: StorageAdapter): void {
    this.flush();
    this.adapter = newAdapter;
  }

  getAdapter(): StorageAdapter {
    return this.adapter;
  }

  getStatus(): SaveStatus {
    return this.currentStatus;
  }

  getCloudSyncState(): CloudSyncStateSnapshot {
    return {
      status: this.cloudStatus,
      isCloudEnabled: Boolean(this.cloudAdapter),
      uid: this.activeUid,
      baseRevision: this.baseRevision,
      pendingSync: this.pendingSync,
      estimatedDocBytes: this.estimatedDocBytes,
      isNearCapacity: this.estimatedDocBytes >= WARN_WORKSPACE_BYTES,
      isChunked: this.isChunkedStorage || this.estimatedDocBytes > INLINE_DOC_MAX_BYTES,
      lastSyncedAt: this.lastSyncedAt,
      isRealtimeConnected: this.isRealtimeConnected,
      lastError: this.lastError,
    };
  }

  subscribeStatus(listener: SaveStatusListener): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  subscribeCloudState(listener: CloudSyncListener): () => void {
    this.cloudListeners.add(listener);
    return () => {
      this.cloudListeners.delete(listener);
    };
  }

  /**
   * Tracks nodes currently being edited in inputs/textareas so incoming real-time snapshots
   * never overwrite an active cursor/draft.
   */
  setNodeEditing(nodeId: string, active: boolean): void {
    if (active) {
      this.editingNodeIds.add(nodeId);
    } else {
      this.editingNodeIds.delete(nodeId);
    }
  }

  /**
   * Tracks nodes currently being dragged so incoming snapshots don't snap them back mid-drag.
   */
  setDraggingNodes(nodeIds: string[]): void {
    this.draggingNodeIds = new Set(nodeIds);
  }

  private getProtectedNodeIds(): Set<string> {
    const combined = new Set<string>(this.editingNodeIds);
    for (const id of this.draggingNodeIds) {
      combined.add(id);
    }
    return combined;
  }

  runWithoutTracking<T>(fn: () => T): T {
    this.suppressScheduleDepth += 1;
    try {
      return fn();
    } finally {
      this.suppressScheduleDepth -= 1;
    }
  }

  private setStatus(status: SaveStatus): void {
    this.currentStatus = status;
    for (const listener of this.statusListeners) {
      listener(status);
    }
  }

  private setCloudStatus(status: CloudSyncStatus, errorMessage: string | null = null): void {
    this.cloudStatus = status;
    this.lastError = errorMessage;
    this.emitCloudState();
  }

  private emitCloudState(): void {
    const snapshot = this.getCloudSyncState();
    for (const listener of this.cloudListeners) {
      listener(snapshot);
    }
  }

  private isCurrentlyOnline(): boolean {
    if (this.isOnlineCheck) {
      return this.isOnlineCheck();
    }
    if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
      return navigator.onLine;
    }
    return true;
  }

  private loadL1Sync(): StoredAtollPayload | null {
    if (this.adapter instanceof LocalStorageAdapter) {
      return this.adapter.loadStateSync();
    }
    return null;
  }

  private saveL1Sync(state: AtollState, metadata: Partial<StorageMetadata>): void {
    if (this.adapter instanceof LocalStorageAdapter) {
      this.adapter.saveStateSync(state, metadata);
      return;
    }
    void this.adapter.saveState(state, metadata).catch((err) => {
      console.error('[StorageManager] L1 save failed:', err);
    });
  }

  private clearCloudTimers(): void {
    if (this.cloudDebounceTimer) {
      clearTimeout(this.cloudDebounceTimer);
      this.cloudDebounceTimer = null;
    }
    if (this.cloudMaxWaitTimer) {
      clearTimeout(this.cloudMaxWaitTimer);
      this.cloudMaxWaitTimer = null;
    }
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private unsubscribeRealtime(): void {
    if (this.snapshotUnsubscribe) {
      this.snapshotUnsubscribe();
      this.snapshotUnsubscribe = null;
    }
    if (this.isRealtimeConnected) {
      this.isRealtimeConnected = false;
      this.emitCloudState();
    }
  }

  private attachRealtimeListener(): void {
    if (!this.activeUid || !this.cloudAdapter || this.snapshotUnsubscribe) {
      return;
    }

    const uid = this.activeUid;
    this.isRealtimeConnected = true;
    this.emitCloudState();

    this.snapshotUnsubscribe = this.cloudAdapter.subscribeWorkspace(uid, {
      onDoc: (serverDoc) => {
        this.handleRemoteSnapshot(serverDoc);
      },
      onError: (err) => {
        console.warn('[StorageManager] Realtime snapshot listener error:', err);
        this.isRealtimeConnected = false;
        if (!this.isCurrentlyOnline()) {
          this.setCloudStatus('offline', '오프라인 상태입니다. 연결 시 자동 동기화됩니다.');
        } else {
          this.emitCloudState();
        }
      },
    });
  }

  private handleRemoteSnapshot(serverDoc: CloudWorkspaceDoc | null): void {
    if (!this.activeUid || !this.authHooks || !serverDoc) {
      return;
    }

    // Echo suppression: ignore snapshots caused by this device or matching already-synced hash
    if (serverDoc.lastUpdatedByDeviceId === this.deviceId) {
      this.baseRevision = Math.max(this.baseRevision, serverDoc.revision);
      this.lastSyncedAt = serverDoc.updatedAt;
      return;
    }

    const serverHash = serverDoc.contentHash || computeContentHash(serverDoc.state);
    if (!this.pendingSync && serverHash === this.lastSyncedContentHash) {
      this.baseRevision = Math.max(this.baseRevision, serverDoc.revision);
      this.baselineHashes = computeBaselineHashes(serverDoc.state);
      this.lastSyncedAt = serverDoc.updatedAt;
      return;
    }

    const currentLocal = this.latestState ?? this.authHooks.getCurrentState();
    const protectedIds = this.getProtectedNodeIds();
    const localRevChanged = Math.max(this.baseRevision, serverDoc.revision);

    // Pure clean remote update when local has no pending edits and no protected nodes
    if (!this.pendingSync && protectedIds.size === 0) {
      const nextState: AtollState = {
        ...serverDoc.state,
        viewport: currentLocal.viewport ?? serverDoc.state.viewport,
        currentSubcanvasId:
          currentLocal.currentSubcanvasId &&
          serverDoc.state.subcanvases?.[currentLocal.currentSubcanvasId]
            ? currentLocal.currentSubcanvasId
            : null,
      };

      this.latestState = nextState;
      this.baseRevision = localRevChanged;
      this.lastSyncedContentHash = serverHash;
      this.baselineHashes = computeBaselineHashes(serverDoc.state);
      this.lastSyncedAt = serverDoc.updatedAt;
      this.estimatedDocBytes = estimatePayloadBytes(nextState);
      this.isChunkedStorage =
        serverDoc.storageMode === 'chunked' || this.estimatedDocBytes > INLINE_DOC_MAX_BYTES;
      this.cachedL1OwnerUid = this.activeUid;
      this.cachedL1ContentHash = serverHash;

      this.saveL1Sync(nextState, {
        ownerUid: this.activeUid,
        baseRevision: this.baseRevision,
        pendingSync: false,
        contentHash: serverHash,
        deviceId: this.deviceId,
        baselineHashes: this.baselineHashes,
      });

      this.runWithoutTracking(() => {
        this.authHooks?.applyState(nextState);
      });

      this.setStatus('saved');
      this.setCloudStatus('cloud-synced');
      return;
    }

    // Concurrent edits or active node editing: 3-way auto-merge + protect active nodes
    const { mergedState, changedRelativeToServer } = mergeConcurrentStates({
      baseline: this.baselineHashes,
      serverState: serverDoc.state,
      localState: currentLocal,
      serverUpdatedAt: serverDoc.updatedAt,
      localUpdatedAt: this.localContentUpdatedAt || Date.now(),
      protectedNodeIds: protectedIds,
    });

    const mergedHash = computeContentHash(mergedState);
    const localHash = computeContentHash(currentLocal);

    this.baseRevision = localRevChanged;
    this.baselineHashes = computeBaselineHashes(serverDoc.state);
    this.lastSyncedAt = serverDoc.updatedAt;

    if (mergedHash !== localHash) {
      this.latestState = mergedState;
      this.estimatedDocBytes = estimatePayloadBytes(mergedState);
      this.runWithoutTracking(() => {
        this.authHooks?.applyState(mergedState);
      });
    }

    this.isChunkedStorage =
      serverDoc.storageMode === 'chunked' || this.estimatedDocBytes > INLINE_DOC_MAX_BYTES;
    this.cachedL1OwnerUid = this.activeUid;
    this.cachedL1ContentHash = !changedRelativeToServer ? serverHash : mergedHash;

    if (!changedRelativeToServer) {
      this.lastSyncedContentHash = serverHash;
      this.pendingSync = false;
      this.clearCloudTimers();
      this.saveL1Sync(mergedState, {
        ownerUid: this.activeUid,
        baseRevision: this.baseRevision,
        pendingSync: false,
        contentHash: serverHash,
        deviceId: this.deviceId,
        baselineHashes: this.baselineHashes,
      });
      this.setStatus('saved');
      this.setCloudStatus('cloud-synced');
    } else {
      this.pendingSync = true;
      this.saveL1Sync(mergedState, {
        ownerUid: this.activeUid,
        baseRevision: this.baseRevision,
        pendingSync: true,
        contentHash: mergedHash,
        deviceId: this.deviceId,
        baselineHashes: this.baselineHashes,
      });
      this.setCloudStatus(this.isCurrentlyOnline() ? 'local-saved' : 'offline');
      if (!this.cloudDebounceTimer) {
        this.scheduleCloudCommitTimers();
      }
    }
  }

  /**
   * Preserves an existing authenticated L1 cache ownerUid while Firebase Auth is still resolving
   * on startup so pre-auth viewport/UI saves never demote cloud data into a guest workspace.
   */
  private savePreAuthL1State(state: AtollState, newHash: string): boolean {
    const existingL1 = this.loadL1Sync();
    const preservedOwnerUid = existingL1?.ownerUid ?? this.cachedL1OwnerUid ?? null;
    if (preservedOwnerUid === null) {
      return false;
    }

    const existingHash =
      existingL1?.contentHash ??
      this.cachedL1ContentHash ??
      (existingL1?.state ? computeContentHash(existingL1.state) : null);
    const contentMutated = existingHash !== null && newHash !== existingHash;
    const nextPendingSync = Boolean(existingL1?.pendingSync || this.pendingSync || contentMutated);
    const recordedHash = contentMutated ? newHash : (existingHash ?? newHash);

    this.saveL1Sync(state, {
      ownerUid: preservedOwnerUid,
      baseRevision: existingL1?.baseRevision ?? this.baseRevision,
      pendingSync: nextPendingSync,
      contentHash: recordedHash,
      deviceId: this.deviceId,
      baselineHashes: existingL1?.baselineHashes ?? this.baselineHashes ?? undefined,
      updatedAt: contentMutated ? Date.now() : (existingL1?.updatedAt ?? Date.now()),
    });

    this.pendingSync = nextPendingSync;
    this.cachedL1OwnerUid = preservedOwnerUid;
    this.cachedL1ContentHash = recordedHash;
    return true;
  }

  /**
   * Schedules persistence for a state change.
   * Preserves legacy single-adapter debouncing when `immediateLocalSync` is false and no user is signed in.
   */
  scheduleSave(state: AtollState): void {
    if (this.suppressScheduleDepth > 0) {
      return;
    }

    const useDualL1 = this.immediateLocalSync || this.activeUid !== null;

    if (!useDualL1) {
      this.pendingState = state;
      this.setStatus('saving');

      if (this.debounceTimer) {
        clearTimeout(this.debounceTimer);
      }

      this.debounceTimer = setTimeout(() => {
        this.flush();
      }, this.debounceMs);
      return;
    }

    this.latestState = state;
    const newHash = computeContentHash(state);
    this.estimatedDocBytes = estimatePayloadBytes({
      schemaVersion: CURRENT_STORAGE_VERSION,
      revision: Math.max(1, this.baseRevision + 1),
      updatedAt: Date.now(),
      lastUpdatedByDeviceId: this.deviceId,
      contentHash: newHash,
      state,
    });

    if (!this.activeUid) {
      if (!this.savePreAuthL1State(state, newHash)) {
        this.saveL1Sync(state, {
          ownerUid: null,
          baseRevision: 0,
          pendingSync: false,
          contentHash: newHash,
          deviceId: this.deviceId,
        });
        this.pendingSync = false;
        this.cachedL1OwnerUid = null;
        this.cachedL1ContentHash = newHash;
      }
      this.setStatus('saved');
      this.setCloudStatus('local-saved');
      return;
    }

    // Logged-in mode: only content changes trigger cloud writes
    const contentChanged = newHash !== this.lastSyncedContentHash;
    if (!contentChanged) {
      this.saveL1Sync(state, {
        ownerUid: this.activeUid,
        baseRevision: this.baseRevision,
        pendingSync: false,
        contentHash: newHash,
        deviceId: this.deviceId,
        baselineHashes: this.baselineHashes ?? undefined,
      });
      this.cachedL1OwnerUid = this.activeUid;
      this.cachedL1ContentHash = newHash;
      this.clearCloudTimers();
      this.pendingSync = false;
      this.setStatus('saved');
      this.setCloudStatus(this.isCurrentlyOnline() ? 'cloud-synced' : 'offline');
      return;
    }

    // Content changed: 0ms L1 write + schedule 2s cloud write
    const now = Date.now();
    this.localContentUpdatedAt = now;
    this.pendingSync = true;
    this.saveL1Sync(state, {
      ownerUid: this.activeUid,
      baseRevision: this.baseRevision,
      pendingSync: true,
      contentHash: newHash,
      deviceId: this.deviceId,
      baselineHashes: this.baselineHashes ?? undefined,
      updatedAt: now,
    });
    this.cachedL1OwnerUid = this.activeUid;
    this.cachedL1ContentHash = newHash;

    if (this.refreshIdTokenIfNeeded) {
      void this.refreshIdTokenIfNeeded();
    }

    this.setStatus('saving');
    this.setCloudStatus(this.isCurrentlyOnline() ? 'local-saved' : 'offline');
    this.scheduleCloudCommitTimers();
  }

  private scheduleCloudCommitTimers(): void {
    if (this.cloudDebounceTimer) {
      clearTimeout(this.cloudDebounceTimer);
    }

    this.cloudDebounceTimer = setTimeout(() => {
      this.cloudDebounceTimer = null;
      void this.flushToCloud();
    }, this.cloudDebounceMs);

    if (!this.cloudMaxWaitTimer) {
      this.cloudMaxWaitTimer = setTimeout(() => {
        this.cloudMaxWaitTimer = null;
        void this.flushToCloud();
      }, this.cloudMaxWaitMs);
    }
  }

  flush(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

    if (this.immediateLocalSync || this.activeUid !== null) {
      if (this.latestState) {
        const hash = computeContentHash(this.latestState);
        if (!this.activeUid) {
          if (!this.savePreAuthL1State(this.latestState, hash)) {
            this.saveL1Sync(this.latestState, {
              ownerUid: null,
              baseRevision: this.baseRevision,
              pendingSync: false,
              contentHash: hash,
              deviceId: this.deviceId,
            });
            this.cachedL1OwnerUid = null;
            this.cachedL1ContentHash = hash;
          }
        } else {
          this.saveL1Sync(this.latestState, {
            ownerUid: this.activeUid,
            baseRevision: this.baseRevision,
            pendingSync: this.pendingSync,
            contentHash: hash,
            deviceId: this.deviceId,
            baselineHashes: this.baselineHashes ?? undefined,
          });
          this.cachedL1OwnerUid = this.activeUid;
          this.cachedL1ContentHash = hash;
        }
      }
      if (!this.activeUid) {
        this.setStatus('saved');
      }
      return;
    }

    if (!this.pendingState) {
      if (this.currentStatus === 'saving') {
        this.setStatus('saved');
      }
      return;
    }

    const stateToSave = this.pendingState;
    this.pendingState = null;

    try {
      if (this.adapter instanceof LocalStorageAdapter) {
        this.adapter.saveStateSync(stateToSave);
        this.setStatus('saved');
      } else {
        this.adapter
          .saveState(stateToSave)
          .then(() => {
            this.setStatus('saved');
          })
          .catch((err) => {
            console.error('[StorageManager] Save failed:', err);
            this.setStatus('error');
          });
      }
    } catch (err) {
      console.error('[StorageManager] Synchronous save failed:', err);
      this.setStatus('error');
    }
  }

  /**
   * Flushes pending local content changes to Firestore via direct `setDoc` (0 transaction Reads).
   */
  async flushToCloud(options?: { manual?: boolean }): Promise<FlushResult> {
    this.clearCloudTimers();

    if (this.inFlightFlush) {
      if (options?.manual) {
        await this.inFlightFlush;
      } else {
        return this.inFlightFlush;
      }
    }

    if (this.deferredAuthHooks && this.activeUid && this.cloudAdapter) {
      const hooks = this.deferredAuthHooks;
      this.deferredAuthHooks = null;
      const authRes = await this.handleUserAuthenticated(this.activeUid, hooks);
      if (authRes.kind === 'offline-deferred') {
        return { ok: false, reason: 'offline', message: authRes.reason };
      }
      return {
        ok: true,
        mode: 'cloud',
        revision: this.baseRevision,
      };
    }

    if (!this.activeUid || !this.cloudAdapter) {
      this.flush();
      return { ok: true, mode: 'local' };
    }

    const stateToSave = this.latestState ?? this.loadL1Sync()?.state ?? null;

    if (!stateToSave) {
      this.pendingSync = false;
      this.setStatus('saved');
      this.setCloudStatus('cloud-synced');
      return { ok: true, mode: 'cloud', skipped: true };
    }

    const hashToSave = computeContentHash(stateToSave);

    if (!this.pendingSync && hashToSave === this.lastSyncedContentHash) {
      this.setStatus('saved');
      this.setCloudStatus('cloud-synced');
      return { ok: true, mode: 'cloud', skipped: true, revision: this.baseRevision };
    }

    if (!this.isCurrentlyOnline()) {
      this.setCloudStatus('offline', '오프라인 상태입니다. 인터넷에 연결되면 자동으로 동기화됩니다.');
      return { ok: false, reason: 'offline', message: '오프라인 상태입니다.' };
    }

    const nextRevision = Math.max(1, this.baseRevision + 1);
    const docEstimate = estimatePayloadBytes({
      schemaVersion: CURRENT_STORAGE_VERSION,
      revision: nextRevision,
      updatedAt: Date.now(),
      lastUpdatedByDeviceId: this.deviceId,
      contentHash: hashToSave,
      state: stateToSave,
    });
    this.estimatedDocBytes = docEstimate;

    if (docEstimate > MAX_WORKSPACE_BYTES) {
      const msg = `작업 공간 용량(${Math.round(docEstimate / (1024 * 1024))}MB)이 최대 한도를 초과했습니다. 불필요한 블럭이나 보관함을 정리해 주세요.`;
      this.setStatus('error');
      this.setCloudStatus('error', msg);
      return { ok: false, reason: 'oversize', message: msg };
    }

    const uid = this.activeUid;
    const cloudAdapter = this.cloudAdapter;
    const writeTimestamp = Date.now();

    this.setStatus('saving');
    this.setCloudStatus('syncing');

    const executeFlush = async (): Promise<FlushResult> => {
      try {
        const res = await cloudAdapter.saveWorkspace(uid, stateToSave, {
          revision: nextRevision,
          updatedAt: writeTimestamp,
          contentHash: hashToSave,
          deviceId: this.deviceId,
        });

        this.retryAttempt = 0;
        this.baseRevision = res.revision;
        this.lastSyncedContentHash = res.contentHash || hashToSave;
        this.baselineHashes = computeBaselineHashes(stateToSave);
        this.lastSyncedAt = res.updatedAt;
        this.isChunkedStorage =
          res.storageMode === 'chunked' || docEstimate > INLINE_DOC_MAX_BYTES;

        const currentLatestHash = this.latestState
          ? computeContentHash(this.latestState)
          : hashToSave;
        const editedDuringFlight = currentLatestHash !== hashToSave;

        if (editedDuringFlight && this.latestState) {
          this.pendingSync = true;
          this.cachedL1OwnerUid = uid;
          this.cachedL1ContentHash = currentLatestHash;
          this.saveL1Sync(this.latestState, {
            ownerUid: uid,
            baseRevision: this.baseRevision,
            pendingSync: true,
            contentHash: currentLatestHash,
            deviceId: this.deviceId,
            baselineHashes: this.baselineHashes,
          });
          this.setCloudStatus(this.isCurrentlyOnline() ? 'local-saved' : 'offline');
          this.scheduleCloudCommitTimers();
        } else {
          this.pendingSync = false;
          this.cachedL1OwnerUid = uid;
          this.cachedL1ContentHash = this.lastSyncedContentHash;
          this.saveL1Sync(stateToSave, {
            ownerUid: uid,
            baseRevision: this.baseRevision,
            pendingSync: false,
            contentHash: this.lastSyncedContentHash,
            deviceId: this.deviceId,
            baselineHashes: this.baselineHashes,
          });
          this.setStatus('saved');
          this.setCloudStatus('cloud-synced');
        }

        return { ok: true, mode: 'cloud', revision: res.revision };
      } catch (err: unknown) {
        if (!this.isCurrentlyOnline()) {
          this.setCloudStatus('offline', '오프라인 상태로 로컬에 안전하게 보관 중입니다.');
          return { ok: false, reason: 'offline', message: '오프라인 상태입니다.' };
        }

        const errMsg = err instanceof Error ? err.message : '클라우드 저장에 실패했습니다.';
        this.setStatus('error');
        this.setCloudStatus('error', errMsg);
        this.scheduleExponentialBackoffRetry();
        return { ok: false, reason: 'error', message: errMsg };
      }
    };

    const promise = executeFlush().finally(() => {
      if (this.inFlightFlush === promise) {
        this.inFlightFlush = null;
      }
    });

    this.inFlightFlush = promise;
    return promise;
  }

  private scheduleExponentialBackoffRetry(): void {
    if (this.retryAttempt >= MAX_BACKOFF_RETRIES || !this.isCurrentlyOnline() || !this.activeUid) {
      return;
    }
    const delayMs = Math.pow(2, this.retryAttempt) * 1000;
    this.retryAttempt += 1;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
    }
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.pendingSync && this.activeUid) {
        void this.flushToCloud();
      }
    }, delayMs);
  }

  /**
   * Executes login / boot sync (with pre-login guest portal isolation & 3-way offline auto-merge)
   * and attaches the real-time `onSnapshot` listener.
   */
  async handleUserAuthenticated(uid: string, hooks: AuthSyncHooks): Promise<AuthSyncOutcome> {
    if (this.inFlightAuth && this.inFlightAuth.uid === uid) {
      return this.inFlightAuth.promise;
    }

    const promise = this.runHandleUserAuthenticated(uid, hooks).finally(() => {
      if (this.inFlightAuth?.promise === promise) {
        this.inFlightAuth = null;
      }
    });
    this.inFlightAuth = { uid, promise };
    return promise;
  }

  private async runHandleUserAuthenticated(
    uid: string,
    hooks: AuthSyncHooks
  ): Promise<AuthSyncOutcome> {
    this.clearCloudTimers();
    this.unsubscribeRealtime();
    this.activeUid = uid;
    this.authHooks = hooks;

    if (!this.cloudAdapter) {
      this.setCloudStatus('local-saved');
      return { kind: 'offline-deferred', reason: 'Cloud adapter not configured' };
    }

    const l1Payload = this.loadL1Sync();
    const currentStoreState = hooks.getCurrentState();

    if (!this.isCurrentlyOnline()) {
      this.deferredAuthHooks = hooks;
      if (l1Payload?.ownerUid === uid) {
        this.baseRevision = l1Payload.baseRevision ?? 0;
        this.pendingSync = Boolean(l1Payload.pendingSync);
        this.baselineHashes = l1Payload.baselineHashes ?? null;
        this.cachedL1OwnerUid = uid;
        this.cachedL1ContentHash = l1Payload.contentHash ?? null;
      }
      this.setCloudStatus('offline', '오프라인 상태여서 클라우드 연결을 대기 중입니다.');
      return { kind: 'offline-deferred', reason: 'Offline' };
    }

    this.setCloudStatus('syncing');

    let serverDoc: CloudWorkspaceDoc | null = null;
    try {
      serverDoc = await this.cloudAdapter.loadWorkspace(uid);
    } catch (err) {
      this.deferredAuthHooks = hooks;
      const msg = err instanceof Error ? err.message : '클라우드 조회 실패';
      this.setCloudStatus(this.isCurrentlyOnline() ? 'error' : 'offline', msg);
      return { kind: 'offline-deferred', reason: msg };
    }

    this.deferredAuthHooks = null;

    const applyAndRecord = (
      stateToApply: AtollState,
      revision: number,
      contentHash: string,
      baselineState: AtollState,
      pending: boolean,
      isChunked?: boolean
    ) => {
      const normalizedState: AtollState = {
        ...stateToApply,
        currentSubcanvasId:
          stateToApply.currentSubcanvasId &&
          stateToApply.subcanvases?.[stateToApply.currentSubcanvasId]
            ? stateToApply.currentSubcanvasId
            : null,
      };
      this.latestState = normalizedState;
      this.baseRevision = revision;
      this.lastSyncedContentHash = contentHash;
      this.baselineHashes = computeBaselineHashes(baselineState);
      this.pendingSync = pending;
      this.estimatedDocBytes = estimatePayloadBytes(normalizedState);
      this.isChunkedStorage =
        Boolean(isChunked) || this.estimatedDocBytes > INLINE_DOC_MAX_BYTES;
      this.cachedL1OwnerUid = uid;
      this.cachedL1ContentHash = contentHash;
      this.lastSyncedAt = Date.now();

      this.saveL1Sync(normalizedState, {
        ownerUid: uid,
        baseRevision: revision,
        pendingSync: pending,
        contentHash,
        deviceId: this.deviceId,
        baselineHashes: this.baselineHashes,
      });

      this.runWithoutTracking(() => {
        hooks.applyState(normalizedState);
      });

      this.setStatus(pending ? 'saving' : 'saved');
      this.setCloudStatus(pending ? 'local-saved' : 'cloud-synced');
    };

    const serverCleanup = serverDoc ? deduplicateRecursivePortals(serverDoc.state) : null;
    const effectiveServerState = serverCleanup ? serverCleanup.cleanedState : null;
    const effectiveServerHash = effectiveServerState
      ? serverCleanup?.changed
        ? computeContentHash(effectiveServerState)
        : serverDoc!.contentHash || computeContentHash(effectiveServerState)
      : '';

    // Branch 1: Returning same user with offline/unsynced local mutations
    if (l1Payload && l1Payload.ownerUid === uid && l1Payload.pendingSync) {
      const localState = l1Payload.state;
      const localHash = l1Payload.contentHash ?? computeContentHash(localState);

      if (!serverDoc || !effectiveServerState) {
        const res = await this.cloudAdapter.saveWorkspace(uid, localState, {
          revision: 1,
          contentHash: localHash,
          deviceId: this.deviceId,
        });
        applyAndRecord(
          localState,
          res.revision,
          localHash,
          localState,
          false,
          res.storageMode === 'chunked'
        );
        this.attachRealtimeListener();
        return { kind: 'boot-recovered', revision: res.revision };
      }

      const rawServerHash = serverDoc.contentHash || computeContentHash(serverDoc.state);

      // Keepalive REST PATCH already succeeded before tab closed
      if (rawServerHash === localHash) {
        if (serverCleanup?.changed) {
          const res = await this.cloudAdapter.saveWorkspace(uid, effectiveServerState, {
            revision: serverDoc.revision + 1,
            contentHash: effectiveServerHash,
            deviceId: this.deviceId,
          });
          applyAndRecord(
            effectiveServerState,
            res.revision,
            effectiveServerHash,
            effectiveServerState,
            false,
            res.storageMode === 'chunked'
          );
          this.attachRealtimeListener();
          return { kind: 'boot-self-sync-confirmed', revision: res.revision };
        }
        applyAndRecord(
          localState,
          serverDoc.revision,
          effectiveServerHash,
          serverDoc.state,
          false,
          serverDoc.storageMode === 'chunked'
        );
        this.attachRealtimeListener();
        return { kind: 'boot-self-sync-confirmed', revision: serverDoc.revision };
      }

      const cleanLocalState = serverCleanup?.changed
        ? deduplicateRecursivePortals(localState).cleanedState
        : localState;
      const cleanLocalHash = computeContentHash(cleanLocalState);

      // If no other device edited since our baseRevision, simply upload our offline edits
      if (serverDoc.revision <= (l1Payload.baseRevision ?? 0)) {
        const res = await this.cloudAdapter.saveWorkspace(uid, cleanLocalState, {
          revision: serverDoc.revision + 1,
          contentHash: cleanLocalHash,
          deviceId: this.deviceId,
        });
        applyAndRecord(
          cleanLocalState,
          res.revision,
          cleanLocalHash,
          cleanLocalState,
          false,
          res.storageMode === 'chunked'
        );
        this.attachRealtimeListener();
        return { kind: 'boot-recovered', revision: res.revision };
      }

      // Both devices changed while offline -> silent 3-way node-level auto-merge + LWW (zero modals!)
      const { mergedState, changedRelativeToServer } = mergeConcurrentStates({
        baseline: l1Payload.baselineHashes ?? null,
        serverState: effectiveServerState,
        localState: cleanLocalState,
        serverUpdatedAt: serverDoc.updatedAt,
        localUpdatedAt: l1Payload.updatedAt || Date.now(),
      });

      if (!changedRelativeToServer) {
        if (serverCleanup?.changed) {
          const res = await this.cloudAdapter.saveWorkspace(uid, effectiveServerState, {
            revision: serverDoc.revision + 1,
            contentHash: effectiveServerHash,
            deviceId: this.deviceId,
          });
          applyAndRecord(
            effectiveServerState,
            res.revision,
            effectiveServerHash,
            effectiveServerState,
            false,
            res.storageMode === 'chunked'
          );
          this.attachRealtimeListener();
          return {
            kind: 'cloud-loaded',
            revision: res.revision,
            cleanedDuplicates: {
              removedNodes: serverCleanup.removedNodes,
              removedSubcanvases: serverCleanup.removedSubcanvases,
            },
          };
        }
        applyAndRecord(
          mergedState,
          serverDoc.revision,
          effectiveServerHash,
          effectiveServerState,
          false,
          serverDoc.storageMode === 'chunked'
        );
        this.attachRealtimeListener();
        return { kind: 'cloud-loaded', revision: serverDoc.revision };
      }

      const mergedHash = computeContentHash(mergedState);
      const res = await this.cloudAdapter.saveWorkspace(uid, mergedState, {
        revision: serverDoc.revision + 1,
        contentHash: mergedHash,
        deviceId: this.deviceId,
      });
      applyAndRecord(
        mergedState,
        res.revision,
        mergedHash,
        mergedState,
        false,
        res.storageMode === 'chunked'
      );
      this.attachRealtimeListener();
      return { kind: 'boot-merged', revision: res.revision };
    }

    // Branch 2: Pure Guest Data (ownerUid === null) created before signing in
    const isPureGuestOwner =
      l1Payload === null || l1Payload.ownerUid === null || l1Payload.ownerUid === undefined;
    const guestState = l1Payload?.state ?? currentStoreState;

    if (isPureGuestOwner && isNonEmptyAtollState(guestState)) {
      if (!serverDoc || !effectiveServerState || !isNonEmptyAtollState(effectiveServerState)) {
        const guestHash = computeContentHash(guestState);
        const res = await this.cloudAdapter.saveWorkspace(uid, guestState, {
          revision: (serverDoc?.revision ?? 0) + 1,
          contentHash: guestHash,
          deviceId: this.deviceId,
        });
        applyAndRecord(
          guestState,
          res.revision,
          guestHash,
          guestState,
          false,
          res.storageMode === 'chunked'
        );
        this.attachRealtimeListener();
        return { kind: 'guest-promoted', revision: res.revision };
      }

      // Both guest and cloud have data -> isolate genuinely new guest blocks into '가져온 생각 조각' portal
      const mergeRes = mergeGuestIntoCloudPortal(effectiveServerState, guestState);

      if (mergeRes.status === 'oversize') {
        if (serverCleanup?.changed) {
          const res = await this.cloudAdapter.saveWorkspace(uid, effectiveServerState, {
            revision: serverDoc.revision + 1,
            contentHash: effectiveServerHash,
            deviceId: this.deviceId,
          });
          applyAndRecord(
            effectiveServerState,
            res.revision,
            effectiveServerHash,
            effectiveServerState,
            false,
            res.storageMode === 'chunked'
          );
          this.attachRealtimeListener();
          return {
            kind: 'guest-merge-oversize',
            revision: res.revision,
            backupJson: mergeRes.backupJson,
          };
        }
        applyAndRecord(
          effectiveServerState,
          serverDoc.revision,
          effectiveServerHash,
          effectiveServerState,
          false,
          serverDoc.storageMode === 'chunked'
        );
        this.attachRealtimeListener();
        return {
          kind: 'guest-merge-oversize',
          revision: serverDoc.revision,
          backupJson: mergeRes.backupJson,
        };
      }

      if (mergeRes.status === 'merged') {
        const mergedHash = computeContentHash(mergeRes.mergedState);
        const res = await this.cloudAdapter.saveWorkspace(uid, mergeRes.mergedState, {
          revision: serverDoc.revision + 1,
          contentHash: mergedHash,
          deviceId: this.deviceId,
        });
        applyAndRecord(
          mergeRes.mergedState,
          res.revision,
          mergedHash,
          mergeRes.mergedState,
          false,
          res.storageMode === 'chunked'
        );
        this.attachRealtimeListener();
        return {
          kind: 'guest-portal-merged',
          revision: res.revision,
          portalNodeId: mergeRes.portalNodeId,
          containerSubcanvasId: mergeRes.containerSubcanvasId,
          importedNodeCount: mergeRes.importedNodeCount,
        };
      }
      // mergeRes.status === 'no-diff': fall through to Branch 3 (load cloud cleanly without cloning)
    }

    // Branch 3: Cloud load (local empty, synced same user, no-diff guest, or isolated different ownerUid)
    if (serverDoc && effectiveServerState) {
      const canKeepLocalView =
        l1Payload?.ownerUid === uid &&
        l1Payload.baseRevision === serverDoc.revision &&
        l1Payload.state;

      const stateToLoad: AtollState = canKeepLocalView
        ? {
            ...effectiveServerState,
            viewport: l1Payload.state.viewport ?? effectiveServerState.viewport,
            currentSubcanvasId:
              l1Payload.state.currentSubcanvasId &&
              effectiveServerState.subcanvases?.[l1Payload.state.currentSubcanvasId]
                ? l1Payload.state.currentSubcanvasId
                : null,
          }
        : effectiveServerState;

      if (serverCleanup?.changed) {
        const res = await this.cloudAdapter.saveWorkspace(uid, effectiveServerState, {
          revision: serverDoc.revision + 1,
          contentHash: effectiveServerHash,
          deviceId: this.deviceId,
        });
        applyAndRecord(
          stateToLoad,
          res.revision,
          effectiveServerHash,
          effectiveServerState,
          false,
          res.storageMode === 'chunked'
        );
        this.attachRealtimeListener();
        return {
          kind: 'cloud-loaded',
          revision: res.revision,
          cleanedDuplicates: {
            removedNodes: serverCleanup.removedNodes,
            removedSubcanvases: serverCleanup.removedSubcanvases,
          },
        };
      }

      applyAndRecord(
        stateToLoad,
        serverDoc.revision,
        effectiveServerHash,
        effectiveServerState,
        false,
        serverDoc.storageMode === 'chunked'
      );
      this.attachRealtimeListener();
      return { kind: 'cloud-loaded', revision: serverDoc.revision };
    }

    // Branch 4: Both local and cloud empty -> initialize workspace document at revision 1
    const cleanState = createEmptyAtollState();
    const cleanHash = computeContentHash(cleanState);
    const res = await this.cloudAdapter.saveWorkspace(uid, cleanState, {
      revision: 1,
      contentHash: cleanHash,
      deviceId: this.deviceId,
    });
    applyAndRecord(
      cleanState,
      res.revision,
      cleanHash,
      cleanState,
      false,
      res.storageMode === 'chunked'
    );
    this.attachRealtimeListener();
    return { kind: 'cloud-initialized', revision: res.revision };
  }

  /**
   * Attempts to flush pending local mutations before sign-out.
   */
  async prepareSignOut(): Promise<{
    canSignOutSafely: boolean;
    reason?: 'offline' | 'error';
  }> {
    if (!this.activeUid || !this.pendingSync) {
      return { canSignOutSafely: true };
    }

    const res = await this.flushToCloud({ manual: true });
    if (res.ok) {
      return { canSignOutSafely: true };
    }

    if (res.reason === 'offline') {
      return { canSignOutSafely: false, reason: 'offline' };
    }
    return { canSignOutSafely: false, reason: 'error' };
  }

  /**
   * Unsubscribes realtime stream, clears session & L1 storage, and resets store to empty guest state.
   */
  async completeSignOutReset(hooks: { resetStore: () => void }): Promise<void> {
    this.clearCloudTimers();
    if (this.hiddenIdleTimer) {
      clearTimeout(this.hiddenIdleTimer);
      this.hiddenIdleTimer = null;
    }
    this.unsubscribeRealtime();
    this.activeUid = null;
    this.authHooks = null;
    this.deferredAuthHooks = null;
    this.baseRevision = 0;
    this.pendingSync = false;
    this.lastSyncedContentHash = null;
    this.baselineHashes = null;
    this.latestState = null;
    this.localContentUpdatedAt = 0;
    this.lastSyncedAt = null;
    this.estimatedDocBytes = 0;
    this.isChunkedStorage = false;
    this.cachedL1OwnerUid = null;
    this.cachedL1ContentHash = null;
    this.retryAttempt = 0;
    this.editingNodeIds.clear();
    this.draggingNodeIds.clear();

    await this.adapter.clearState();

    this.runWithoutTracking(() => {
      hooks.resetStore();
    });

    this.setStatus('idle');
    this.setCloudStatus('local-saved');
  }

  private handleUnloadKeepalive(): void {
    this.flush();

    if (
      this.activeUid &&
      this.pendingSync &&
      this.cloudAdapter?.flushViaKeepalive &&
      this.latestState
    ) {
      const idToken = this.getIdToken?.() ?? null;
      if (!idToken) return;

      const hash = computeContentHash(this.latestState);
      this.cloudAdapter.flushViaKeepalive({
        uid: this.activeUid,
        idToken,
        state: this.latestState,
        nextRevision: Math.max(1, this.baseRevision + 1),
        contentHash: hash,
        deviceId: this.deviceId,
      });
    }
  }

  private registerLifecycleHandlers(): void {
    if (typeof window === 'undefined' || this.isLifecycleRegistered) return;

    this.handleBeforeUnloadRef = () => {
      this.handleUnloadKeepalive();
    };
    this.handlePageHideRef = () => {
      this.handleUnloadKeepalive();
    };
    this.handleVisibilityChangeRef = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'hidden') {
        this.flush();
        if (this.activeUid && this.pendingSync) {
          void this.flushToCloud();
        }
        // Pause realtime WebSocket after prolonged idle in background to save reconnect Reads
        if (this.activeUid && this.hiddenIdleTimeoutMs > 0 && !this.hiddenIdleTimer) {
          this.hiddenIdleTimer = setTimeout(() => {
            this.hiddenIdleTimer = null;
            this.unsubscribeRealtime();
          }, this.hiddenIdleTimeoutMs);
        }
      } else if (document.visibilityState === 'visible') {
        if (this.hiddenIdleTimer) {
          clearTimeout(this.hiddenIdleTimer);
          this.hiddenIdleTimer = null;
        }
        if (this.activeUid && this.refreshIdTokenIfNeeded) {
          void this.refreshIdTokenIfNeeded();
        }
        if (this.activeUid && this.cloudAdapter && !this.snapshotUnsubscribe && this.isCurrentlyOnline()) {
          this.attachRealtimeListener();
        }
      }
    };
    this.handleOnlineRef = () => {
      if (!this.activeUid) return;
      if (this.deferredAuthHooks || this.pendingSync) {
        void this.flushToCloud();
      } else {
        this.setCloudStatus('cloud-synced');
      }
      if (this.cloudAdapter && !this.snapshotUnsubscribe) {
        this.attachRealtimeListener();
      }
    };
    this.handleOfflineRef = () => {
      if (this.activeUid) {
        this.setCloudStatus('offline', '오프라인 상태입니다. 변경사항은 로컬에 안전하게 보관됩니다.');
      }
    };

    if (typeof window.addEventListener === 'function') {
      window.addEventListener('beforeunload', this.handleBeforeUnloadRef);
      window.addEventListener('pagehide', this.handlePageHideRef);
      window.addEventListener('online', this.handleOnlineRef);
      window.addEventListener('offline', this.handleOfflineRef);
    }

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', this.handleVisibilityChangeRef);
    }

    this.isLifecycleRegistered = true;
  }

  destroy(): void {
    this.clearCloudTimers();
    if (this.hiddenIdleTimer) {
      clearTimeout(this.hiddenIdleTimer);
      this.hiddenIdleTimer = null;
    }
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    this.unsubscribeRealtime();

    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      if (this.handleBeforeUnloadRef) {
        window.removeEventListener('beforeunload', this.handleBeforeUnloadRef);
      }
      if (this.handlePageHideRef) {
        window.removeEventListener('pagehide', this.handlePageHideRef);
      }
      if (this.handleOnlineRef) {
        window.removeEventListener('online', this.handleOnlineRef);
      }
      if (this.handleOfflineRef) {
        window.removeEventListener('offline', this.handleOfflineRef);
      }
    }

    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      if (this.handleVisibilityChangeRef) {
        document.removeEventListener('visibilitychange', this.handleVisibilityChangeRef);
      }
    }

    this.isLifecycleRegistered = false;
  }
}

export const defaultStorageManager = new StorageManager(defaultLocalStorageAdapter, 400, {
  immediateLocalSync: true,
  cloudDebounceMs: 2000,
  cloudMaxWaitMs: 20000,
});
