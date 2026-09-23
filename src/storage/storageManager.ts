import { AtollState } from '../state/types';
import { StorageAdapter } from './adapter';
import { defaultLocalStorageAdapter, LocalStorageAdapter } from './localStorageAdapter';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export type SaveStatusListener = (status: SaveStatus) => void;

export class StorageManager {
  private adapter: StorageAdapter;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingState: AtollState | null = null;
  private statusListeners: Set<SaveStatusListener> = new Set();
  private currentStatus: SaveStatus = 'idle';
  private debounceMs: number;
  private isUnloadRegistered = false;

  constructor(adapter: StorageAdapter = defaultLocalStorageAdapter, debounceMs = 400) {
    this.adapter = adapter;
    this.debounceMs = debounceMs;
    this.registerUnloadHandler();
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

  subscribeStatus(listener: SaveStatusListener): () => void {
    this.statusListeners.add(listener);
    listener(this.currentStatus);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  private setStatus(status: SaveStatus): void {
    this.currentStatus = status;
    for (const listener of this.statusListeners) {
      listener(status);
    }
  }

  /**
   * Schedules a debounced save of the state.
   */
  scheduleSave(state: AtollState): void {
    this.pendingState = state;
    this.setStatus('saving');

    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }

    this.debounceTimer = setTimeout(() => {
      this.flush();
    }, this.debounceMs);
  }

  /**
   * Immediately saves any pending state.
   */
  flush(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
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
      // If adapter supports synchronous save (like LocalStorageAdapter), use it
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

  private registerUnloadHandler(): void {
    if (typeof window === 'undefined' || this.isUnloadRegistered) return;

    window.addEventListener('beforeunload', () => {
      this.flush();
    });
    this.isUnloadRegistered = true;
  }
}

export const defaultStorageManager = new StorageManager();
