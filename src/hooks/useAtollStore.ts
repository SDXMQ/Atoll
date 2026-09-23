import { useSyncExternalStore } from 'react';
import { AtollStore } from '../state/store';
import { AtollState } from '../state/types';
import { defaultLocalStorageAdapter } from '../storage/localStorageAdapter';
import { defaultStorageManager, SaveStatus } from '../storage/storageManager';

// Attempt synchronous hydration from browser cache on module load
const initialPayload = defaultLocalStorageAdapter.loadStateSync();
export const hasPersistedData = initialPayload !== null;

// Global singleton instance for the app
export const globalStore = new AtollStore(initialPayload?.state);

// Keep initial snapshot in sync
let cachedSnapshot: AtollState = globalStore.getState();

// Listen to all changes in globalStore and schedule auto-save
globalStore.subscribe((state) => {
  cachedSnapshot = state;
  defaultStorageManager.scheduleSave(state);
});

export function useAtollStore(): AtollState {
  return useSyncExternalStore(
    (onStoreChange) => {
      return globalStore.subscribe(() => {
        onStoreChange();
      });
    },
    () => cachedSnapshot
  );
}

export function useAtollStoreInstance(): AtollStore {
  return globalStore;
}

/**
 * Hook to observe the auto-save persistence status (idle, saving, saved, error).
 */
export function useStorageStatus(): SaveStatus {
  return useSyncExternalStore(
    (onStoreChange) => {
      return defaultStorageManager.subscribeStatus(() => {
        onStoreChange();
      });
    },
    () => defaultStorageManager.getStatus()
  );
}

export { defaultStorageManager };
