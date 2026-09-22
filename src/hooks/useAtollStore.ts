import { useSyncExternalStore } from 'react';
import { AtollStore } from '../state/store';
import { AtollState } from '../state/types';

// Global singleton instance for the app
export const globalStore = new AtollStore();

export function useAtollStore(): AtollState {
  return useSyncExternalStore(
    (onStoreChange) => globalStore.subscribe(onStoreChange),
    () => globalStore.getState()
  );
}

export function useAtollStoreInstance(): AtollStore {
  return globalStore;
}
