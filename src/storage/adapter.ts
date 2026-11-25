import { AtollState } from '../state/types';
import { BaselineHashes } from './stateMerger';

export interface StorageMetadata {
  version: number;
  updatedAt: number;
  hasInitialized: boolean;
  ownerUid?: string | null;
  baseRevision?: number;
  pendingSync?: boolean;
  contentHash?: string;
  deviceId?: string;
  baselineHashes?: BaselineHashes;
}

export interface StoredAtollPayload {
  version: number;
  updatedAt: number;
  hasInitialized: boolean;
  ownerUid?: string | null;
  baseRevision?: number;
  pendingSync?: boolean;
  contentHash?: string;
  deviceId?: string;
  baselineHashes?: BaselineHashes;
  state: AtollState;
}

/**
 * StorageAdapter
 * Common persistence contract for browser cache (LocalStorage/IndexedDB)
 * and cloud databases (Firebase Firestore).
 */
export interface StorageAdapter {
  /**
   * Loads persisted state and metadata from storage.
   * Returns null if no record exists.
   */
  loadState(): Promise<StoredAtollPayload | null>;

  /**
   * Saves active canvas state and metadata to storage.
   */
  saveState(state: AtollState, metadata?: Partial<StorageMetadata>): Promise<void>;

  /**
   * Clears persisted state from storage.
   */
  clearState(): Promise<void>;
}
