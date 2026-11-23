import { AtollState } from '../state/types';
import { StorageAdapter, StorageMetadata, StoredAtollPayload } from './adapter';
import {
  CURRENT_STORAGE_VERSION,
  defaultLocalStorageAdapter,
  LocalStorageAdapter,
} from './localStorageAdapter';
import {
  MAX_SAFE_DOC_BYTES,
  WARN_DOC_BYTES,
  computeContentHash,
  estimatePayloadBytes,
  isNonEmptyAtollState,
} from './contentHash';
import {
  CloudSyncAdapter,
  CloudWorkspaceDoc,
  FirestoreConflictError,
} from './firestoreAdapter';
import {
  downloadStateBackupJson,
  mergeIntoPortalSubcanvas,
} from './portalMerger';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export type SaveStatusListener = (status: SaveStatus) => void;

export type CloudSyncStatus =
  | 'local-saved'
  | 'syncing'
  | 'cloud-synced'
  | 'offline'
  | 'conflict'
  | 'error';

export interface CloudSyncStateSnapshot {
  status: CloudSyncStatus;
  isCloudEnabled: boolean;
  uid: string | null;
  baseRevision: number;
  pendingSync: boolean;
  estimatedDocBytes: number;
  isNearCapacity: boolean;
  lastSyncedAt: number | null;
  conflict: {
    serverDoc: CloudWorkspaceDoc;
    localState: AtollState;
  } | null;
  lastError: string | null;
}

export type CloudSyncListener = (snapshot: CloudSyncStateSnapshot) => void;

export interface StorageManagerOptions {
  immediateLocalSync?: boolean;
  cloudAdapter?: CloudSyncAdapter | null;
  cloudDebounceMs?: number;
  cloudMaxWaitMs?: number;
  getIdToken?: () => string | null;
  refreshIdTokenIfNeeded?: () => Promise<string | null>;
  isOnline?: () => boolean;
}

export type FlushResult =
  | { ok: true; mode: 'local' | 'cloud'; skipped?: boolean; revision?: number }
  | {
      ok: false;
      reason: 'offline' | 'conflict' | 'oversize' | 'error';
      message?: string;
    };

export type AuthSyncOutcome =
  | { kind: 'cloud-loaded'; revision: number }
  | { kind: 'cloud-initialized'; revision: number }
  | { kind: 'boot-recovered'; revision: number }
  | { kind: 'boot-self-sync-confirmed'; revision: number }
  | {
      kind: 'boot-conflict-merged';
      revision: number;
      portalNodeId: string;
      containerSubcanvasId: string;
      importedNodeCount: number;
    }
  | { kind: 'boot-conflict-oversize'; revision: number; backupJson: string }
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

export type ConflictResolveStrategy =
  | 'portal-merge'
  | 'download-and-accept-cloud'
  | 'force-overwrite';

export type ConflictResolveOutcome =
  | {
      ok: true;
      strategy: ConflictResolveStrategy;
      revision: number;
      portalNodeId?: string;
      containerSubcanvasId?: string;
      importedNodeCount?: number;
      usedOversizeFallback?: boolean;
    }
  | {
      ok: false;
      message: string;
    };

const DEVICE_ID_STORAGE_KEY = 'atoll_device_id';
const MAX_BACKOFF_RETRIES = 3;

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

  // Dual L1/L2 Write-Behind cloud sync state
  private immediateLocalSync: boolean;
  private cloudAdapter: CloudSyncAdapter | null;
  private cloudDebounceMs: number;
  private cloudMaxWaitMs: number;
  private getIdToken?: () => string | null;
  private refreshIdTokenIfNeeded?: () => Promise<string | null>;
  private isOnlineCheck?: () => boolean;

  private deviceId: string;
  private activeUid: string | null = null;
  private baseRevision = 0;
  private pendingSync = false;
  private lastSyncedContentHash: string | null = null;
  private latestState: AtollState | null = null;
  private lastSyncedAt: number | null = null;
  private estimatedDocBytes = 0;
  private cloudStatus: CloudSyncStatus = 'local-saved';
  private lastError: string | null = null;
  private conflictState: {
    serverDoc: CloudWorkspaceDoc;
    localState: AtollState;
  } | null = null;

  private cloudDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private cloudMaxWaitTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryAttempt = 0;
  private inFlightFlush: Promise<FlushResult> | null = null;
  private suppressScheduleDepth = 0;
  private deferredAuthHooks: {
    getCurrentState: () => AtollState;
    applyState: (state: AtollState) => void;
  } | null = null;

  // Event handler refs for clean teardown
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
    this.cloudDebounceMs = options?.cloudDebounceMs ?? 3000;
    this.cloudMaxWaitMs = options?.cloudMaxWaitMs ?? 30000;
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
        this.estimatedDocBytes = estimatePayloadBytes(initial.state);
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
      isNearCapacity: this.estimatedDocBytes >= WARN_DOC_BYTES,
      lastSyncedAt: this.lastSyncedAt,
      conflict: this.conflictState,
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
      revision: this.baseRevision + 1,
      updatedAt: Date.now(),
      lastUpdatedByDeviceId: this.deviceId,
      contentHash: newHash,
      state,
    });

    // Guest mode: 0ms synchronous L1 save only
    if (!this.activeUid) {
      this.saveL1Sync(state, {
        ownerUid: null,
        baseRevision: 0,
        pendingSync: false,
        contentHash: newHash,
        deviceId: this.deviceId,
      });
      this.pendingSync = false;
      this.setStatus('saved');
      this.setCloudStatus('local-saved');
      return;
    }

    // Logged-in cloud mode: compare pure content hash (ignores viewport / currentSubcanvasId)
    const contentChanged = newHash !== this.lastSyncedContentHash;
    if (!contentChanged) {
      this.saveL1Sync(state, {
        ownerUid: this.activeUid,
        baseRevision: this.baseRevision,
        pendingSync: false,
        contentHash: newHash,
        deviceId: this.deviceId,
      });
      this.clearCloudTimers();
      this.pendingSync = false;

      if (!this.conflictState) {
        this.setStatus('saved');
        this.setCloudStatus(this.isCurrentlyOnline() ? 'cloud-synced' : 'offline');
      } else {
        this.emitCloudState();
      }
      return;
    }

    // Content changed: immediate 0ms L1 save with pendingSync = true
    this.pendingSync = true;
    this.saveL1Sync(state, {
      ownerUid: this.activeUid,
      baseRevision: this.baseRevision,
      pendingSync: true,
      contentHash: newHash,
      deviceId: this.deviceId,
    });

    if (this.refreshIdTokenIfNeeded) {
      void this.refreshIdTokenIfNeeded();
    }

    if (this.conflictState) {
      this.emitCloudState();
      return;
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

  /**
   * Immediately flushes any pending L1 state synchronously (used in legacy mode & unload).
   */
  flush(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

    if (this.immediateLocalSync || this.activeUid !== null) {
      if (this.latestState) {
        const hash = computeContentHash(this.latestState);
        this.saveL1Sync(this.latestState, {
          ownerUid: this.activeUid,
          baseRevision: this.baseRevision,
          pendingSync: this.activeUid ? this.pendingSync : false,
          contentHash: hash,
          deviceId: this.deviceId,
        });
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
   * Flushes pending local content changes to Firestore inside an optimistic-locking transaction.
   */
  async flushToCloud(options?: {
    manual?: boolean;
    forceOverwrite?: boolean;
  }): Promise<FlushResult> {
    this.clearCloudTimers();

    if (this.inFlightFlush) {
      if (options?.manual || options?.forceOverwrite) {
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

    if (this.conflictState && !options?.forceOverwrite) {
      return {
        ok: false,
        reason: 'conflict',
        message: '해결되지 않은 다중 기기 충돌이 있습니다.',
      };
    }

    const stateToSave =
      options?.forceOverwrite && this.conflictState
        ? this.conflictState.localState
        : this.latestState ?? this.loadL1Sync()?.state ?? null;

    if (!stateToSave) {
      this.pendingSync = false;
      this.setStatus('saved');
      this.setCloudStatus('cloud-synced');
      return { ok: true, mode: 'cloud', skipped: true };
    }

    const hashToSave = computeContentHash(stateToSave);

    if (!this.pendingSync && !options?.forceOverwrite && hashToSave === this.lastSyncedContentHash) {
      this.setStatus('saved');
      this.setCloudStatus('cloud-synced');
      return { ok: true, mode: 'cloud', skipped: true, revision: this.baseRevision };
    }

    if (!this.isCurrentlyOnline()) {
      this.setCloudStatus('offline', '오프라인 상태입니다. 인터넷에 연결되면 자동으로 동기화됩니다.');
      return { ok: false, reason: 'offline', message: '오프라인 상태입니다.' };
    }

    const docEstimate = estimatePayloadBytes({
      schemaVersion: CURRENT_STORAGE_VERSION,
      revision: this.baseRevision + 1,
      updatedAt: Date.now(),
      lastUpdatedByDeviceId: this.deviceId,
      contentHash: hashToSave,
      state: stateToSave,
    });
    this.estimatedDocBytes = docEstimate;

    if (docEstimate > MAX_SAFE_DOC_BYTES) {
      const msg = `문서 용량(${Math.round(docEstimate / 1024)}KB)이 안전 한도(900KB)를 초과했습니다. 보관함(Vault)을 정리하거나 JSON 백업을 이용해 주세요.`;
      this.setStatus('error');
      this.setCloudStatus('error', msg);
      return { ok: false, reason: 'oversize', message: msg };
    }

    const uid = this.activeUid;
    const cloudAdapter = this.cloudAdapter;
    const expectedBaseRevision = this.baseRevision;

    this.setStatus('saving');
    this.setCloudStatus('syncing');

    const executeFlush = async (): Promise<FlushResult> => {
      try {
        const res = await cloudAdapter.saveWorkspaceTransaction(uid, stateToSave, {
          expectedBaseRevision,
          contentHash: hashToSave,
          deviceId: this.deviceId,
          forceOverwrite: options?.forceOverwrite,
        });

        this.retryAttempt = 0;
        this.conflictState = null;
        this.baseRevision = res.revision;
        this.lastSyncedContentHash = res.contentHash || hashToSave;
        this.lastSyncedAt = res.updatedAt;

        const currentLatestHash = this.latestState
          ? computeContentHash(this.latestState)
          : hashToSave;
        const editedDuringFlight = currentLatestHash !== hashToSave;

        if (editedDuringFlight && this.latestState) {
          this.pendingSync = true;
          this.saveL1Sync(this.latestState, {
            ownerUid: uid,
            baseRevision: this.baseRevision,
            pendingSync: true,
            contentHash: currentLatestHash,
            deviceId: this.deviceId,
          });
          this.setCloudStatus(this.isCurrentlyOnline() ? 'local-saved' : 'offline');
          this.scheduleCloudCommitTimers();
        } else {
          this.pendingSync = false;
          this.saveL1Sync(stateToSave, {
            ownerUid: uid,
            baseRevision: this.baseRevision,
            pendingSync: false,
            contentHash: this.lastSyncedContentHash,
            deviceId: this.deviceId,
          });
          this.setStatus('saved');
          this.setCloudStatus('cloud-synced');
        }

        return { ok: true, mode: 'cloud', revision: res.revision };
      } catch (err: unknown) {
        if (err instanceof FirestoreConflictError) {
          // Self-conflict guard: if server already has identical content hash, treat as synced
          if (err.serverDoc.contentHash && err.serverDoc.contentHash === hashToSave) {
            this.retryAttempt = 0;
            this.conflictState = null;
            this.baseRevision = err.serverDoc.revision;
            this.lastSyncedContentHash = err.serverDoc.contentHash;
            this.lastSyncedAt = err.serverDoc.updatedAt;
            this.pendingSync = false;
            this.saveL1Sync(stateToSave, {
              ownerUid: uid,
              baseRevision: this.baseRevision,
              pendingSync: false,
              contentHash: this.lastSyncedContentHash,
              deviceId: this.deviceId,
            });
            this.setStatus('saved');
            this.setCloudStatus('cloud-synced');
            return { ok: true, mode: 'cloud', revision: err.serverDoc.revision };
          }

          this.conflictState = {
            serverDoc: err.serverDoc,
            localState: stateToSave,
          };
          this.setStatus('error');
          this.setCloudStatus(
            'conflict',
            `다른 기기에서 수정된 최신 버전(Revision #${err.serverDoc.revision})이 감지되었습니다.`
          );
          return {
            ok: false,
            reason: 'conflict',
            message: '다중 기기 동기화 충돌이 감지되었습니다.',
          };
        }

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
    const delayMs = Math.pow(2, this.retryAttempt) * 1000; // 1s -> 2s -> 4s
    this.retryAttempt += 1;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
    }
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.pendingSync && !this.conflictState && this.activeUid) {
        void this.flushToCloud();
      }
    }, delayMs);
  }

  /**
   * Executes the 3-way login & boot auto-recovery pipeline when a Google user authenticates.
   */
  async handleUserAuthenticated(
    uid: string,
    hooks: {
      getCurrentState: () => AtollState;
      applyState: (state: AtollState) => void;
    }
  ): Promise<AuthSyncOutcome> {
    this.clearCloudTimers();
    this.activeUid = uid;
    this.conflictState = null;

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
      }
      this.setCloudStatus('offline', '오프라인 상태여서 클라우드 확인을 대기 중입니다.');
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
      pending: boolean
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
      this.pendingSync = pending;
      this.estimatedDocBytes = estimatePayloadBytes(normalizedState);
      this.lastSyncedAt = Date.now();

      this.saveL1Sync(normalizedState, {
        ownerUid: uid,
        baseRevision: revision,
        pendingSync: pending,
        contentHash,
        deviceId: this.deviceId,
      });

      this.runWithoutTracking(() => {
        hooks.applyState(normalizedState);
      });

      this.setStatus(pending ? 'saving' : 'saved');
      this.setCloudStatus(pending ? 'local-saved' : 'cloud-synced');
    };

    // Branch 1: Boot Auto-Recovery for the SAME user with unsynced local mutations
    if (l1Payload && l1Payload.ownerUid === uid && l1Payload.pendingSync) {
      const localState = l1Payload.state;
      const localBaseRevision = l1Payload.baseRevision ?? 0;
      const localHash = l1Payload.contentHash ?? computeContentHash(localState);

      if (!serverDoc || serverDoc.revision <= localBaseRevision) {
        const res = await this.cloudAdapter.saveWorkspaceTransaction(uid, localState, {
          expectedBaseRevision: serverDoc?.revision ?? 0,
          contentHash: localHash,
          deviceId: this.deviceId,
        });
        applyAndRecord(localState, res.revision, res.contentHash || localHash, false);
        return { kind: 'boot-recovered', revision: res.revision };
      }

      // CRITICAL: Check contentHash first to avoid false self-conflict after successful keepalive PATCH
      if (serverDoc.contentHash && serverDoc.contentHash === localHash) {
        applyAndRecord(localState, serverDoc.revision, serverDoc.contentHash, false);
        return { kind: 'boot-self-sync-confirmed', revision: serverDoc.revision };
      }

      // True multi-device conflict at boot -> Diff-only lossless portal merge
      const mergeRes = mergeIntoPortalSubcanvas(serverDoc.state, localState, {
        mode: 'conflict-diff',
      });

      if (mergeRes.status === 'no-diff') {
        const serverHash = serverDoc.contentHash || computeContentHash(serverDoc.state);
        applyAndRecord(serverDoc.state, serverDoc.revision, serverHash, false);
        return { kind: 'cloud-loaded', revision: serverDoc.revision };
      }

      if (mergeRes.status === 'oversize') {
        downloadStateBackupJson(localState, 'atoll-conflict-backup');
        const serverHash = serverDoc.contentHash || computeContentHash(serverDoc.state);
        applyAndRecord(serverDoc.state, serverDoc.revision, serverHash, false);
        return {
          kind: 'boot-conflict-oversize',
          revision: serverDoc.revision,
          backupJson: mergeRes.backupJson,
        };
      }

      const mergedHash = computeContentHash(mergeRes.mergedState);
      const res = await this.cloudAdapter.saveWorkspaceTransaction(uid, mergeRes.mergedState, {
        expectedBaseRevision: serverDoc.revision,
        contentHash: mergedHash,
        deviceId: this.deviceId,
      });
      applyAndRecord(mergeRes.mergedState, res.revision, mergedHash, false);
      return {
        kind: 'boot-conflict-merged',
        revision: res.revision,
        portalNodeId: mergeRes.portalNodeId,
        containerSubcanvasId: mergeRes.containerSubcanvasId,
        importedNodeCount: mergeRes.importedNodeCount,
      };
    }

    // Branch 2: Pure Guest Data (ownerUid === null) present
    const isPureGuestOwner = l1Payload === null || l1Payload.ownerUid === null || l1Payload.ownerUid === undefined;
    const guestState = l1Payload?.state ?? currentStoreState;

    if (isPureGuestOwner && isNonEmptyAtollState(guestState)) {
      if (!serverDoc || !isNonEmptyAtollState(serverDoc.state)) {
        // Auto-promote guest workspace to cloud
        const guestHash = computeContentHash(guestState);
        const res = await this.cloudAdapter.saveWorkspaceTransaction(uid, guestState, {
          expectedBaseRevision: serverDoc?.revision ?? 0,
          contentHash: guestHash,
          deviceId: this.deviceId,
        });
        applyAndRecord(guestState, res.revision, guestHash, false);
        return { kind: 'guest-promoted', revision: res.revision };
      }

      // Both guest and cloud have data -> Lossless Portal Isolation Merge
      const mergeRes = mergeIntoPortalSubcanvas(serverDoc.state, guestState, {
        mode: 'guest-import',
      });

      if (mergeRes.status === 'oversize') {
        downloadStateBackupJson(guestState, 'atoll-guest-backup');
        const serverHash = serverDoc.contentHash || computeContentHash(serverDoc.state);
        applyAndRecord(serverDoc.state, serverDoc.revision, serverHash, false);
        return {
          kind: 'guest-merge-oversize',
          revision: serverDoc.revision,
          backupJson: mergeRes.backupJson,
        };
      }

      if (mergeRes.status === 'merged') {
        const mergedHash = computeContentHash(mergeRes.mergedState);
        const res = await this.cloudAdapter.saveWorkspaceTransaction(uid, mergeRes.mergedState, {
          expectedBaseRevision: serverDoc.revision,
          contentHash: mergedHash,
          deviceId: this.deviceId,
        });
        applyAndRecord(mergeRes.mergedState, res.revision, mergedHash, false);
        return {
          kind: 'guest-portal-merged',
          revision: res.revision,
          portalNodeId: mergeRes.portalNodeId,
          containerSubcanvasId: mergeRes.containerSubcanvasId,
          importedNodeCount: mergeRes.importedNodeCount,
        };
      }
    }

    // Branch 3: Cloud load (local empty, synced same user, or isolated different ownerUid)
    if (serverDoc) {
      const serverHash = serverDoc.contentHash || computeContentHash(serverDoc.state);
      // Preserve local viewport & currentSubcanvasId if same user and still valid
      const canKeepLocalView =
        l1Payload?.ownerUid === uid &&
        l1Payload.baseRevision === serverDoc.revision &&
        l1Payload.state;

      const stateToLoad: AtollState = canKeepLocalView
        ? {
            ...serverDoc.state,
            viewport: l1Payload.state.viewport ?? serverDoc.state.viewport,
            currentSubcanvasId:
              l1Payload.state.currentSubcanvasId &&
              serverDoc.state.subcanvases?.[l1Payload.state.currentSubcanvasId]
                ? l1Payload.state.currentSubcanvasId
                : null,
          }
        : serverDoc.state;

      applyAndRecord(stateToLoad, serverDoc.revision, serverHash, false);
      return { kind: 'cloud-loaded', revision: serverDoc.revision };
    }

    // Branch 4: Both local and cloud empty -> initialize workspace document at revision 1
    const cleanState = createEmptyAtollState();
    const cleanHash = computeContentHash(cleanState);
    const res = await this.cloudAdapter.saveWorkspaceTransaction(uid, cleanState, {
      expectedBaseRevision: 0,
      contentHash: cleanHash,
      deviceId: this.deviceId,
    });
    applyAndRecord(cleanState, res.revision, cleanHash, false);
    return { kind: 'cloud-initialized', revision: res.revision };
  }

  /**
   * Resolves an active multi-device revision conflict after user confirmation.
   */
  async resolveConflict(
    strategy: ConflictResolveStrategy,
    hooks: { applyState: (state: AtollState) => void }
  ): Promise<ConflictResolveOutcome> {
    if (!this.conflictState || !this.activeUid || !this.cloudAdapter) {
      return { ok: false, message: '해결할 충돌 상태가 없습니다.' };
    }

    const { serverDoc, localState } = this.conflictState;
    const uid = this.activeUid;

    if (strategy === 'download-and-accept-cloud') {
      downloadStateBackupJson(localState, 'atoll-conflict-backup');
      const serverHash = serverDoc.contentHash || computeContentHash(serverDoc.state);
      this.conflictState = null;
      this.latestState = serverDoc.state;
      this.baseRevision = serverDoc.revision;
      this.lastSyncedContentHash = serverHash;
      this.pendingSync = false;
      this.estimatedDocBytes = estimatePayloadBytes(serverDoc.state);
      this.saveL1Sync(serverDoc.state, {
        ownerUid: uid,
        baseRevision: serverDoc.revision,
        pendingSync: false,
        contentHash: serverHash,
        deviceId: this.deviceId,
      });
      this.runWithoutTracking(() => {
        hooks.applyState(serverDoc.state);
      });
      this.setStatus('saved');
      this.setCloudStatus('cloud-synced');
      return {
        ok: true,
        strategy,
        revision: serverDoc.revision,
      };
    }

    if (strategy === 'force-overwrite') {
      const res = await this.flushToCloud({ manual: true, forceOverwrite: true });
      if (!res.ok) {
        return {
          ok: false,
          message: res.message || '강제 덮어쓰기에 실패했습니다.',
        };
      }
      return {
        ok: true,
        strategy,
        revision: res.revision ?? this.baseRevision,
      };
    }

    // Default: 'portal-merge' (Diff-only lossless backup portal)
    const mergeRes = mergeIntoPortalSubcanvas(serverDoc.state, localState, {
      mode: 'conflict-diff',
    });

    if (mergeRes.status === 'no-diff') {
      const serverHash = serverDoc.contentHash || computeContentHash(serverDoc.state);
      this.conflictState = null;
      this.latestState = serverDoc.state;
      this.baseRevision = serverDoc.revision;
      this.lastSyncedContentHash = serverHash;
      this.pendingSync = false;
      this.saveL1Sync(serverDoc.state, {
        ownerUid: uid,
        baseRevision: serverDoc.revision,
        pendingSync: false,
        contentHash: serverHash,
        deviceId: this.deviceId,
      });
      this.runWithoutTracking(() => {
        hooks.applyState(serverDoc.state);
      });
      this.setStatus('saved');
      this.setCloudStatus('cloud-synced');
      return { ok: true, strategy, revision: serverDoc.revision };
    }

    if (mergeRes.status === 'oversize') {
      downloadStateBackupJson(localState, 'atoll-conflict-backup');
      const serverHash = serverDoc.contentHash || computeContentHash(serverDoc.state);
      this.conflictState = null;
      this.latestState = serverDoc.state;
      this.baseRevision = serverDoc.revision;
      this.lastSyncedContentHash = serverHash;
      this.pendingSync = false;
      this.saveL1Sync(serverDoc.state, {
        ownerUid: uid,
        baseRevision: serverDoc.revision,
        pendingSync: false,
        contentHash: serverHash,
        deviceId: this.deviceId,
      });
      this.runWithoutTracking(() => {
        hooks.applyState(serverDoc.state);
      });
      this.setStatus('saved');
      this.setCloudStatus('cloud-synced');
      return {
        ok: true,
        strategy,
        revision: serverDoc.revision,
        usedOversizeFallback: true,
      };
    }

    const mergedHash = computeContentHash(mergeRes.mergedState);
    try {
      this.setCloudStatus('syncing');
      const commitRes = await this.cloudAdapter.saveWorkspaceTransaction(
        uid,
        mergeRes.mergedState,
        {
          expectedBaseRevision: serverDoc.revision,
          contentHash: mergedHash,
          deviceId: this.deviceId,
        }
      );

      this.conflictState = null;
      this.latestState = mergeRes.mergedState;
      this.baseRevision = commitRes.revision;
      this.lastSyncedContentHash = mergedHash;
      this.pendingSync = false;
      this.lastSyncedAt = commitRes.updatedAt;
      this.estimatedDocBytes = estimatePayloadBytes(mergeRes.mergedState);

      this.saveL1Sync(mergeRes.mergedState, {
        ownerUid: uid,
        baseRevision: commitRes.revision,
        pendingSync: false,
        contentHash: mergedHash,
        deviceId: this.deviceId,
      });

      this.runWithoutTracking(() => {
        hooks.applyState(mergeRes.mergedState);
      });

      this.setStatus('saved');
      this.setCloudStatus('cloud-synced');
      return {
        ok: true,
        strategy,
        revision: commitRes.revision,
        portalNodeId: mergeRes.portalNodeId,
        containerSubcanvasId: mergeRes.containerSubcanvasId,
        importedNodeCount: mergeRes.importedNodeCount,
      };
    } catch (err) {
      if (err instanceof FirestoreConflictError) {
        this.conflictState = {
          serverDoc: err.serverDoc,
          localState,
        };
        this.setCloudStatus('conflict', '병합 중 또 다른 기기의 최신 변경이 감지되었습니다. 다시 선택해 주세요.');
        return { ok: false, message: '병합 중 새로운 변경이 감지되어 다시 확인이 필요합니다.' };
      }
      const msg = err instanceof Error ? err.message : '충돌 병합 저장에 실패했습니다.';
      this.setCloudStatus('error', msg);
      return { ok: false, message: msg };
    }
  }

  /**
   * Attempts to flush pending local mutations before sign-out.
   * Never clears local data if cloud commit fails (protects against offline data loss).
   */
  async prepareSignOut(): Promise<{
    canSignOutSafely: boolean;
    reason?: 'offline' | 'error' | 'conflict';
  }> {
    if (!this.activeUid || (!this.pendingSync && !this.conflictState)) {
      return { canSignOutSafely: true };
    }

    if (this.conflictState) {
      return { canSignOutSafely: false, reason: 'conflict' };
    }

    const res = await this.flushToCloud({ manual: true });
    if (res.ok) {
      return { canSignOutSafely: true };
    }

    if (res.reason === 'conflict') {
      return { canSignOutSafely: false, reason: 'conflict' };
    }
    if (res.reason === 'offline') {
      return { canSignOutSafely: false, reason: 'offline' };
    }
    return { canSignOutSafely: false, reason: 'error' };
  }

  /**
   * Clears cloud session state, L1 localStorage, and resets the store to an empty guest workspace.
   */
  async completeSignOutReset(hooks: { resetStore: () => void }): Promise<void> {
    this.clearCloudTimers();
    this.activeUid = null;
    this.deferredAuthHooks = null;
    this.baseRevision = 0;
    this.pendingSync = false;
    this.lastSyncedContentHash = null;
    this.latestState = null;
    this.lastSyncedAt = null;
    this.estimatedDocBytes = 0;
    this.conflictState = null;
    this.retryAttempt = 0;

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
      !this.conflictState &&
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
        nextRevision: this.baseRevision + 1,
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
        if (this.activeUid && this.pendingSync && !this.conflictState) {
          void this.flushToCloud();
        }
      } else if (document.visibilityState === 'visible') {
        if (this.activeUid && this.refreshIdTokenIfNeeded) {
          void this.refreshIdTokenIfNeeded();
        }
      }
    };
    this.handleOnlineRef = () => {
      if (!this.activeUid) return;
      if (this.deferredAuthHooks || (this.pendingSync && !this.conflictState)) {
        void this.flushToCloud();
      } else if (!this.conflictState) {
        this.setCloudStatus('cloud-synced');
      }
    };
    this.handleOfflineRef = () => {
      if (this.activeUid && !this.conflictState) {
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
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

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
  cloudDebounceMs: 3000,
  cloudMaxWaitMs: 30000,
});
