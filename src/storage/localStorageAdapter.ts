import { AtollState } from '../state/types';
import { StorageAdapter, StoredAtollPayload, StorageMetadata } from './adapter';

export const ATOLL_STORAGE_KEY = 'atoll_canvas_state_v1';
export const CURRENT_STORAGE_VERSION = 1;

export class LocalStorageAdapter implements StorageAdapter {
  private key: string;

  constructor(key: string = ATOLL_STORAGE_KEY) {
    this.key = key;
  }

  /**
   * Synchronous load helper to avoid layout flash on initial React render.
   */
  loadStateSync(): StoredAtollPayload | null {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }

    try {
      const raw = window.localStorage.getItem(this.key);
      if (!raw) return null;

      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;

      // Handle legacy or plain AtollState payloads gracefully
      if ('state' in parsed && typeof parsed.state === 'object' && parsed.state !== null) {
        const record = parsed as Partial<StoredAtollPayload>;
        return {
          version: typeof record.version === 'number' ? record.version : CURRENT_STORAGE_VERSION,
          updatedAt: typeof record.updatedAt === 'number' ? record.updatedAt : Date.now(),
          hasInitialized: record.hasInitialized ?? true,
          ownerUid: record.ownerUid ?? null,
          baseRevision: typeof record.baseRevision === 'number' ? record.baseRevision : 0,
          pendingSync: Boolean(record.pendingSync),
          contentHash: typeof record.contentHash === 'string' ? record.contentHash : undefined,
          deviceId: typeof record.deviceId === 'string' ? record.deviceId : undefined,
          baselineHashes:
            record.baselineHashes && typeof record.baselineHashes === 'object'
              ? record.baselineHashes
              : undefined,
          state: record.state as AtollState,
        };
      }

      // If stored directly as AtollState without wrapper
      return {
        version: CURRENT_STORAGE_VERSION,
        updatedAt: Date.now(),
        hasInitialized: true,
        ownerUid: null,
        baseRevision: 0,
        pendingSync: false,
        state: parsed as AtollState,
      };
    } catch (err) {
      console.warn('[LocalStorageAdapter] Failed to parse stored state:', err);
      return null;
    }
  }

  async loadState(): Promise<StoredAtollPayload | null> {
    return this.loadStateSync();
  }

  /**
   * Synchronous save helper useful for 0ms L1 caching and beforeunload/pagehide events.
   */
  saveStateSync(state: AtollState, metadata?: Partial<StorageMetadata>): void {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }

    try {
      const payload: StoredAtollPayload = {
        version: metadata?.version ?? CURRENT_STORAGE_VERSION,
        updatedAt: metadata?.updatedAt ?? Date.now(),
        hasInitialized: metadata?.hasInitialized ?? true,
        ...(metadata?.ownerUid !== undefined ? { ownerUid: metadata.ownerUid } : {}),
        ...(metadata?.baseRevision !== undefined ? { baseRevision: metadata.baseRevision } : {}),
        ...(metadata?.pendingSync !== undefined ? { pendingSync: metadata.pendingSync } : {}),
        ...(metadata?.contentHash !== undefined ? { contentHash: metadata.contentHash } : {}),
        ...(metadata?.deviceId !== undefined ? { deviceId: metadata.deviceId } : {}),
        ...(metadata?.baselineHashes !== undefined
          ? { baselineHashes: metadata.baselineHashes }
          : {}),
        state,
      };
      window.localStorage.setItem(this.key, JSON.stringify(payload));
    } catch (err) {
      console.error('[LocalStorageAdapter] Failed to save state to localStorage:', err);
    }
  }

  async saveState(state: AtollState, metadata?: Partial<StorageMetadata>): Promise<void> {
    this.saveStateSync(state, metadata);
  }

  async clearState(): Promise<void> {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    try {
      window.localStorage.removeItem(this.key);
    } catch (err) {
      console.error('[LocalStorageAdapter] Failed to clear localStorage:', err);
    }
  }
}

export const defaultLocalStorageAdapter = new LocalStorageAdapter();
