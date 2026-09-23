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
      if ('state' in parsed && typeof parsed.state === 'object') {
        return parsed as StoredAtollPayload;
      }

      // If stored directly as AtollState without wrapper
      return {
        version: CURRENT_STORAGE_VERSION,
        updatedAt: Date.now(),
        hasInitialized: true,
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
   * Synchronous save helper useful for beforeunload events.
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
