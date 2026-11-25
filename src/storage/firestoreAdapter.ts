import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { firebaseProjectId, getFirebaseDb } from '../firebase/config';
import { AtollState } from '../state/types';
import { CURRENT_STORAGE_VERSION } from './localStorageAdapter';
import { sanitizeForFirestore } from './contentHash';
import { sendFirestoreKeepalivePatch } from './restKeepalive';

export interface CloudWorkspaceDoc {
  schemaVersion: number;
  revision: number;
  updatedAt: number;
  lastUpdatedByDeviceId: string;
  contentHash: string;
  state: AtollState;
}

export interface SaveWorkspaceOptions {
  revision: number;
  updatedAt?: number;
  contentHash: string;
  deviceId: string;
}

export interface SaveWorkspaceResult {
  revision: number;
  updatedAt: number;
  contentHash: string;
}

export interface CloudSyncAdapter {
  loadWorkspace(uid: string): Promise<CloudWorkspaceDoc | null>;
  saveWorkspace(
    uid: string,
    state: AtollState,
    options: SaveWorkspaceOptions
  ): Promise<SaveWorkspaceResult>;
  subscribeWorkspace(
    uid: string,
    callbacks: {
      onDoc: (doc: CloudWorkspaceDoc | null) => void;
      onError: (err: Error) => void;
    }
  ): () => void;
  flushViaKeepalive?(params: {
    uid: string;
    idToken: string;
    state: AtollState;
    nextRevision: number;
    contentHash: string;
    deviceId: string;
  }): boolean;
}

function normalizeLoadedState(rawState: Partial<AtollState> | undefined): AtollState {
  return {
    currentSubcanvasId: rawState?.currentSubcanvasId || null,
    nodes: rawState?.nodes ?? {},
    edges: rawState?.edges ?? {},
    stacks: rawState?.stacks ?? {},
    vault: Array.isArray(rawState?.vault) ? rawState.vault : [],
    viewport: rawState?.viewport ?? { x: 0, y: 0, zoom: 1 },
    subcanvases: rawState?.subcanvases ?? {},
  };
}

function toSanitizedCloudState(state: AtollState): AtollState {
  return sanitizeForFirestore({
    currentSubcanvasId: state.currentSubcanvasId || null,
    nodes: state.nodes ?? {},
    edges: state.edges ?? {},
    stacks: state.stacks ?? {},
    vault: Array.isArray(state.vault) ? state.vault : [],
    viewport: state.viewport ?? { x: 0, y: 0, zoom: 1 },
    subcanvases: state.subcanvases ?? {},
  });
}

function toCloudWorkspaceDoc(raw: Partial<CloudWorkspaceDoc>): CloudWorkspaceDoc {
  return {
    schemaVersion:
      typeof raw.schemaVersion === 'number' ? raw.schemaVersion : CURRENT_STORAGE_VERSION,
    revision: typeof raw.revision === 'number' && raw.revision >= 1 ? raw.revision : 1,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
    lastUpdatedByDeviceId:
      typeof raw.lastUpdatedByDeviceId === 'string' ? raw.lastUpdatedByDeviceId : '',
    contentHash: typeof raw.contentHash === 'string' ? raw.contentHash : '',
    state: normalizeLoadedState(raw.state),
  };
}

export class FirestoreWorkspaceAdapter implements CloudSyncAdapter {
  private workspaceId: string;

  constructor(workspaceId: string = 'default') {
    this.workspaceId = workspaceId;
  }

  async loadWorkspace(uid: string): Promise<CloudWorkspaceDoc | null> {
    const db = getFirebaseDb();
    if (!db) {
      throw new Error('Firestore is not configured');
    }

    const docRef = doc(db, 'users', uid, 'workspaces', this.workspaceId);
    const snap = await getDoc(docRef);
    if (!snap.exists()) {
      return null;
    }

    return toCloudWorkspaceDoc(snap.data() as Partial<CloudWorkspaceDoc>);
  }

  /**
   * Direct single-write persistence using `setDoc` (0 transaction Reads).
   */
  async saveWorkspace(
    uid: string,
    state: AtollState,
    options: SaveWorkspaceOptions
  ): Promise<SaveWorkspaceResult> {
    const db = getFirebaseDb();
    if (!db) {
      throw new Error('Firestore is not configured');
    }

    const docRef = doc(db, 'users', uid, 'workspaces', this.workspaceId);
    const now = options.updatedAt ?? Date.now();
    const revision = Math.max(1, Math.floor(options.revision));

    const nextDoc: CloudWorkspaceDoc = {
      schemaVersion: CURRENT_STORAGE_VERSION,
      revision,
      updatedAt: now,
      lastUpdatedByDeviceId: options.deviceId,
      contentHash: options.contentHash,
      state: toSanitizedCloudState(state),
    };

    await setDoc(docRef, nextDoc);
    return {
      revision,
      updatedAt: now,
      contentHash: options.contentHash,
    };
  }

  /**
   * Subscribes to live server snapshot updates for real-time cross-device streaming.
   * Ignores local pending-write echoes (`hasPendingWrites`).
   */
  subscribeWorkspace(
    uid: string,
    callbacks: {
      onDoc: (doc: CloudWorkspaceDoc | null) => void;
      onError: (err: Error) => void;
    }
  ): () => void {
    const db = getFirebaseDb();
    if (!db) {
      return () => {};
    }

    const docRef = doc(db, 'users', uid, 'workspaces', this.workspaceId);
    return onSnapshot(
      docRef,
      (snap) => {
        if (snap.metadata.hasPendingWrites) {
          return;
        }
        if (!snap.exists()) {
          callbacks.onDoc(null);
          return;
        }
        callbacks.onDoc(toCloudWorkspaceDoc(snap.data() as Partial<CloudWorkspaceDoc>));
      },
      (err) => {
        callbacks.onError(err instanceof Error ? err : new Error(String(err)));
      }
    );
  }

  flushViaKeepalive(params: {
    uid: string;
    idToken: string;
    state: AtollState;
    nextRevision: number;
    contentHash: string;
    deviceId: string;
  }): boolean {
    if (!firebaseProjectId) {
      return false;
    }

    const docPayload: CloudWorkspaceDoc = {
      schemaVersion: CURRENT_STORAGE_VERSION,
      revision: Math.max(1, Math.floor(params.nextRevision)),
      updatedAt: Date.now(),
      lastUpdatedByDeviceId: params.deviceId,
      contentHash: params.contentHash,
      state: toSanitizedCloudState(params.state),
    };

    return sendFirestoreKeepalivePatch({
      projectId: firebaseProjectId,
      uid: params.uid,
      idToken: params.idToken,
      doc: docPayload as unknown as Record<string, unknown>,
      workspaceId: this.workspaceId,
    });
  }
}

export const defaultFirestoreWorkspaceAdapter = new FirestoreWorkspaceAdapter();
