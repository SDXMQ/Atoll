import { useSyncExternalStore } from 'react';
import { AtollStore } from '../state/store';
import { AtollState } from '../state/types';

// Global singleton instance for the app
export const globalStore = new AtollStore();

let cachedSnapshot: AtollState = globalStore.getState();

export function useAtollStore(): AtollState {
  return useSyncExternalStore(
    (onStoreChange) => {
      return globalStore.subscribe(() => {
        cachedSnapshot = globalStore.getState();
        onStoreChange();
      });
    },
    () => cachedSnapshot
  );
}

export function useAtollStoreInstance(): AtollStore {
  return globalStore;
}
