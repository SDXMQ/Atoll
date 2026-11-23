import { doc, getDoc, runTransaction } from 'firebase/firestore';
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

export interface SaveWorkspaceTransactionOptions {
  expectedBaseRevision: number;
  contentHash: string;
  deviceId: string;
  forceOverwrite?: boolean;
}

export interface SaveWorkspaceTransactionResult {
  revision: number;
  updatedAt: number;
  contentHash: string;
  alreadySynced?: boolean;
}

export class FirestoreConflictError extends Error {
  readonly serverDoc: CloudWorkspaceDoc;

  constructor(serverDoc: CloudWorkspaceDoc, message = 'Cloud revision conflict detected') {
    super(message);
    this.name = 'FirestoreConflictError';
    this.serverDoc = serverDoc;
  }
}

export interface CloudSyncAdapter {
  loadWorkspace(uid: string): Promise<CloudWorkspaceDoc | null>;
  saveWorkspaceTransaction(
    uid: string,
    state: AtollState,
    options: SaveWorkspaceTransactionOptions
  ): Promise<SaveWorkspaceTransactionResult>;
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

    const data = snap.data() as Partial<CloudWorkspaceDoc>;
    return {
      schemaVersion:
        typeof data.schemaVersion === 'number' ? data.schemaVersion : CURRENT_STORAGE_VERSION,
      revision: typeof data.revision === 'number' ? data.revision : 1,
      updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : Date.now(),
      lastUpdatedByDeviceId:
        typeof data.lastUpdatedByDeviceId === 'string' ? data.lastUpdatedByDeviceId : '',
      contentHash: typeof data.contentHash === 'string' ? data.contentHash : '',
      state: normalizeLoadedState(data.state),
    };
  }

  async saveWorkspaceTransaction(
    uid: string,
    state: AtollState,
    options: SaveWorkspaceTransactionOptions
  ): Promise<SaveWorkspaceTransactionResult> {
    const db = getFirebaseDb();
    if (!db) {
      throw new Error('Firestore is not configured');
    }

    const docRef = doc(db, 'users', uid, 'workspaces', this.workspaceId);
    const sanitizedState = toSanitizedCloudState(state);
    const now = Date.now();

    return runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);

      if (!snap.exists()) {
        const nextDoc: CloudWorkspaceDoc = {
          schemaVersion: CURRENT_STORAGE_VERSION,
          revision: 1,
          updatedAt: now,
          lastUpdatedByDeviceId: options.deviceId,
          contentHash: options.contentHash,
          state: sanitizedState,
        };
        tx.set(docRef, nextDoc);
        return {
          revision: 1,
          updatedAt: now,
          contentHash: options.contentHash,
        };
      }

      const raw = snap.data() as Partial<CloudWorkspaceDoc>;
      const serverDoc: CloudWorkspaceDoc = {
        schemaVersion:
          typeof raw.schemaVersion === 'number' ? raw.schemaVersion : CURRENT_STORAGE_VERSION,
        revision: typeof raw.revision === 'number' ? raw.revision : 1,
        updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : now,
        lastUpdatedByDeviceId:
          typeof raw.lastUpdatedByDeviceId === 'string' ? raw.lastUpdatedByDeviceId : '',
        contentHash: typeof raw.contentHash === 'string' ? raw.contentHash : '',
        state: normalizeLoadedState(raw.state),
      };

      if (!options.forceOverwrite && serverDoc.revision > options.expectedBaseRevision) {
        if (serverDoc.contentHash && serverDoc.contentHash === options.contentHash) {
          return {
            revision: serverDoc.revision,
            updatedAt: serverDoc.updatedAt,
            contentHash: serverDoc.contentHash,
            alreadySynced: true,
          };
        }
        throw new FirestoreConflictError(serverDoc);
      }

      // CRITICAL: Always compute nextRevision from serverDoc.revision + 1 (including forceOverwrite)
      // to satisfy `request.resource.data.revision == resource.data.revision + 1` in firestore.rules.
      const nextRevision = serverDoc.revision + 1;
      const nextDoc: CloudWorkspaceDoc = {
        schemaVersion: CURRENT_STORAGE_VERSION,
        revision: nextRevision,
        updatedAt: now,
        lastUpdatedByDeviceId: options.deviceId,
        contentHash: options.contentHash,
        state: sanitizedState,
      };

      tx.set(docRef, nextDoc);
      return {
        revision: nextRevision,
        updatedAt: now,
        contentHash: options.contentHash,
      };
    });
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
      revision: params.nextRevision,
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
