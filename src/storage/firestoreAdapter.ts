import { collection, doc, getDoc, getDocs, onSnapshot, setDoc, writeBatch } from 'firebase/firestore';
import { firebaseProjectId, getFirebaseDb } from '../firebase/config';
import { AtollState } from '../state/types';
import { CURRENT_STORAGE_VERSION } from './localStorageAdapter';
import {
  CHUNK_MAX_BYTES,
  INLINE_DOC_MAX_BYTES,
  MAX_WORKSPACE_CHUNKS,
  estimatePayloadBytes,
  sanitizeForFirestore,
  splitUtf8SafeChunks,
} from './contentHash';
import { sendFirestoreKeepalivePatch } from './restKeepalive';

export interface CloudWorkspaceDoc {
  schemaVersion: number;
  revision: number;
  updatedAt: number;
  lastUpdatedByDeviceId: string;
  contentHash: string;
  state: AtollState;
  storageMode?: 'inline' | 'chunked';
  chunkCount?: number;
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
  storageMode?: 'inline' | 'chunked';
  chunkCount?: number;
}

interface ChunkedWorkspaceManifest {
  schemaVersion: number;
  storageMode: 'chunked';
  revision: number;
  updatedAt: number;
  lastUpdatedByDeviceId: string;
  contentHash: string;
  chunkSetId: string;
  chunkCount: number;
  totalBytes: number;
}

interface WorkspaceChunkRecord {
  chunkSetId: string;
  index: number;
  chunkCount: number;
  revision: number;
  data: string;
  updatedAt: number;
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
  private knownActiveChunkSet: Map<string, { chunkSetId: string; chunkCount: number }> = new Map();
  private lastSavedChunkCache: { uid: string; chunkSetId: string; doc: CloudWorkspaceDoc } | null = null;

  constructor(workspaceId: string = 'default') {
    this.workspaceId = workspaceId;
  }

  private async loadChunkedWorkspaceDoc(
    db: NonNullable<ReturnType<typeof getFirebaseDb>>,
    uid: string,
    manifestRaw: Record<string, unknown>,
    retryCount: number
  ): Promise<CloudWorkspaceDoc | null> {
    const chunkSetId = typeof manifestRaw.chunkSetId === 'string' ? manifestRaw.chunkSetId : '';
    const chunkCount =
      typeof manifestRaw.chunkCount === 'number' &&
      Number.isInteger(manifestRaw.chunkCount) &&
      manifestRaw.chunkCount >= 1 &&
      manifestRaw.chunkCount <= MAX_WORKSPACE_CHUNKS
        ? manifestRaw.chunkCount
        : 0;

    if (!chunkSetId || chunkCount === 0) {
      throw new Error('클라우드 분할 문서 메타데이터가 올바르지 않습니다.');
    }

    const chunkRefs = Array.from({ length: chunkCount }, (_, idx) =>
      doc(db, 'users', uid, 'workspaces', this.workspaceId, 'chunks', `${chunkSetId}_${idx}`)
    );
    const chunkSnaps = await Promise.all(chunkRefs.map((ref) => getDoc(ref)));

    const parts: string[] = [];
    let mismatchOrMissing = false;
    for (let idx = 0; idx < chunkSnaps.length; idx++) {
      const chunkSnap = chunkSnaps[idx];
      if (!chunkSnap.exists()) {
        mismatchOrMissing = true;
        break;
      }
      const chunkData = chunkSnap.data() as Partial<WorkspaceChunkRecord>;
      if (chunkData.chunkSetId !== chunkSetId || typeof chunkData.data !== 'string') {
        mismatchOrMissing = true;
        break;
      }
      parts.push(chunkData.data);
    }

    if (mismatchOrMissing) {
      if (retryCount < 1) {
        const freshSnap = await getDoc(doc(db, 'users', uid, 'workspaces', this.workspaceId));
        if (!freshSnap.exists()) {
          this.knownActiveChunkSet.delete(uid);
          return null;
        }
        const freshRaw = freshSnap.data() as Record<string, unknown>;
        if (freshRaw.storageMode !== 'chunked') {
          this.knownActiveChunkSet.delete(uid);
          return {
            ...toCloudWorkspaceDoc(freshRaw as Partial<CloudWorkspaceDoc>),
            storageMode: 'inline',
          };
        }
        return this.loadChunkedWorkspaceDoc(db, uid, freshRaw, retryCount + 1);
      }
      throw new Error('클라우드 분할 문서 조각을 불러오지 못했습니다.');
    }

    let parsedState: Partial<AtollState>;
    try {
      parsedState = JSON.parse(parts.join('')) as Partial<AtollState>;
    } catch {
      throw new Error('클라우드 분할 문서 JSON 파싱에 실패했습니다.');
    }

    this.knownActiveChunkSet.set(uid, { chunkSetId, chunkCount });

    return {
      schemaVersion: typeof manifestRaw.schemaVersion === 'number' ? manifestRaw.schemaVersion : 2,
      revision:
        typeof manifestRaw.revision === 'number' && manifestRaw.revision >= 1
          ? manifestRaw.revision
          : 1,
      updatedAt: typeof manifestRaw.updatedAt === 'number' ? manifestRaw.updatedAt : Date.now(),
      lastUpdatedByDeviceId:
        typeof manifestRaw.lastUpdatedByDeviceId === 'string'
          ? manifestRaw.lastUpdatedByDeviceId
          : '',
      contentHash: typeof manifestRaw.contentHash === 'string' ? manifestRaw.contentHash : '',
      state: normalizeLoadedState(parsedState),
      storageMode: 'chunked',
      chunkCount,
    };
  }

  private async cleanupPreviousChunks(
    db: NonNullable<ReturnType<typeof getFirebaseDb>>,
    uid: string,
    activeChunkSetId: string | null,
    prevChunkSet: { chunkSetId: string; chunkCount: number } | undefined,
    now: number
  ): Promise<void> {
    try {
      const refsToDelete = new Map<string, ReturnType<typeof doc>>();

      if (prevChunkSet && prevChunkSet.chunkSetId !== activeChunkSetId) {
        for (let i = 0; i < prevChunkSet.chunkCount; i++) {
          const id = `${prevChunkSet.chunkSetId}_${i}`;
          refsToDelete.set(
            id,
            doc(db, 'users', uid, 'workspaces', this.workspaceId, 'chunks', id)
          );
        }
      }

      const chunksCol = collection(db, 'users', uid, 'workspaces', this.workspaceId, 'chunks');
      const snap = await getDocs(chunksCol);
      for (const chunkDoc of snap.docs) {
        const data = chunkDoc.data() as Partial<WorkspaceChunkRecord>;
        const docChunkSetId = typeof data.chunkSetId === 'string' ? data.chunkSetId : null;
        if (activeChunkSetId !== null && docChunkSetId === activeChunkSetId) {
          continue;
        }
        const docUpdatedAt = typeof data.updatedAt === 'number' ? data.updatedAt : 0;
        const isOldPrevSet = Boolean(prevChunkSet && docChunkSetId === prevChunkSet.chunkSetId);
        const isExpiredStale = docUpdatedAt < now - 60_000;
        if (activeChunkSetId === null || isOldPrevSet || isExpiredStale) {
          refsToDelete.set(chunkDoc.id, chunkDoc.ref);
        }
      }

      const refs = Array.from(refsToDelete.values());
      const DELETE_BATCH_LIMIT = 400;
      for (let start = 0; start < refs.length; start += DELETE_BATCH_LIMIT) {
        const batch = writeBatch(db);
        const end = Math.min(start + DELETE_BATCH_LIMIT, refs.length);
        for (let i = start; i < end; i++) {
          batch.delete(refs[i]);
        }
        await batch.commit();
      }
    } catch (err) {
      console.warn('[FirestoreWorkspaceAdapter] Chunk cleanup skipped:', err);
    }
  }

  async loadWorkspace(uid: string): Promise<CloudWorkspaceDoc | null> {
    const db = getFirebaseDb();
    if (!db) {
      throw new Error('Firestore is not configured');
    }

    const docRef = doc(db, 'users', uid, 'workspaces', this.workspaceId);
    const snap = await getDoc(docRef);
    if (!snap.exists()) {
      this.knownActiveChunkSet.delete(uid);
      return null;
    }

    const raw = snap.data() as Record<string, unknown>;
    if (raw.storageMode === 'chunked') {
      return this.loadChunkedWorkspaceDoc(db, uid, raw, 0);
    }

    this.knownActiveChunkSet.delete(uid);
    return {
      ...toCloudWorkspaceDoc(raw as Partial<CloudWorkspaceDoc>),
      storageMode: 'inline',
    };
  }

  /**
   * Persists workspace state transparently:
   * - Inline mode (<= 750KB): direct single-doc `setDoc` with the legacy 6-field schema
   * - Chunked mode (> 750KB): Copy-on-Write chunk batches followed by manifest `setDoc`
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
    const sanitizedState = toSanitizedCloudState(state);

    const inlineDoc: CloudWorkspaceDoc = {
      schemaVersion: CURRENT_STORAGE_VERSION,
      revision,
      updatedAt: now,
      lastUpdatedByDeviceId: options.deviceId,
      contentHash: options.contentHash,
      state: sanitizedState,
    };

    const inlineBytes = estimatePayloadBytes(inlineDoc);

    if (inlineBytes <= INLINE_DOC_MAX_BYTES) {
      await setDoc(docRef, inlineDoc);
      if (this.lastSavedChunkCache?.uid === uid) {
        this.lastSavedChunkCache = null;
      }
      const prevChunkSet = this.knownActiveChunkSet.get(uid);
      if (prevChunkSet) {
        this.knownActiveChunkSet.delete(uid);
        void this.cleanupPreviousChunks(db, uid, null, prevChunkSet, now);
      }
      return {
        revision,
        updatedAt: now,
        contentHash: options.contentHash,
        storageMode: 'inline',
      };
    }

    const stateJson = JSON.stringify(sanitizedState);
    const utf8TotalBytes = new TextEncoder().encode(stateJson).length;
    const chunks = splitUtf8SafeChunks(stateJson, CHUNK_MAX_BYTES);

    if (chunks.length > MAX_WORKSPACE_CHUNKS) {
      throw new Error(
        `작업 공간 크기(${Math.round(utf8TotalBytes / (1024 * 1024))}MB)가 서버 분할 한도(${MAX_WORKSPACE_CHUNKS}개 조각)를 초과했습니다.`
      );
    }

    const chunkSetId = `r${revision}_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const CHUNKS_PER_BATCH = 8;

    for (let start = 0; start < chunks.length; start += CHUNKS_PER_BATCH) {
      const batch = writeBatch(db);
      const end = Math.min(start + CHUNKS_PER_BATCH, chunks.length);
      for (let idx = start; idx < end; idx++) {
        const chunkRef = doc(
          db,
          'users',
          uid,
          'workspaces',
          this.workspaceId,
          'chunks',
          `${chunkSetId}_${idx}`
        );
        const chunkPayload: WorkspaceChunkRecord = {
          chunkSetId,
          index: idx,
          chunkCount: chunks.length,
          revision,
          data: chunks[idx],
          updatedAt: now,
        };
        batch.set(chunkRef, chunkPayload);
      }
      await batch.commit();
    }

    const manifestDoc: ChunkedWorkspaceManifest = {
      schemaVersion: 2,
      storageMode: 'chunked',
      revision,
      updatedAt: now,
      lastUpdatedByDeviceId: options.deviceId,
      contentHash: options.contentHash,
      chunkSetId,
      chunkCount: chunks.length,
      totalBytes: utf8TotalBytes,
    };

    await setDoc(docRef, manifestDoc);

    const assembledDoc: CloudWorkspaceDoc = {
      schemaVersion: 2,
      revision,
      updatedAt: now,
      lastUpdatedByDeviceId: options.deviceId,
      contentHash: options.contentHash,
      state: normalizeLoadedState(sanitizedState),
      storageMode: 'chunked',
      chunkCount: chunks.length,
    };
    this.lastSavedChunkCache = { uid, chunkSetId, doc: assembledDoc };

    const prevChunkSet = this.knownActiveChunkSet.get(uid);
    this.knownActiveChunkSet.set(uid, { chunkSetId, chunkCount: chunks.length });
    void this.cleanupPreviousChunks(db, uid, chunkSetId, prevChunkSet, now);

    return {
      revision,
      updatedAt: now,
      contentHash: options.contentHash,
      storageMode: 'chunked',
      chunkCount: chunks.length,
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
    let snapshotSeq = 0;
    let disposed = false;

    const unsub = onSnapshot(
      docRef,
      (snap) => {
        if (disposed || snap.metadata.hasPendingWrites) {
          return;
        }
        const seq = ++snapshotSeq;
        if (!snap.exists()) {
          this.knownActiveChunkSet.delete(uid);
          callbacks.onDoc(null);
          return;
        }
        const raw = snap.data() as Record<string, unknown>;
        if (raw.storageMode !== 'chunked') {
          this.knownActiveChunkSet.delete(uid);
          callbacks.onDoc({
            ...toCloudWorkspaceDoc(raw as Partial<CloudWorkspaceDoc>),
            storageMode: 'inline',
          });
          return;
        }

        const chunkSetId = typeof raw.chunkSetId === 'string' ? raw.chunkSetId : '';
        if (
          chunkSetId &&
          this.lastSavedChunkCache?.uid === uid &&
          this.lastSavedChunkCache.chunkSetId === chunkSetId
        ) {
          callbacks.onDoc(this.lastSavedChunkCache.doc);
          return;
        }

        void this.loadChunkedWorkspaceDoc(db, uid, raw, 0)
          .then((assembled) => {
            if (disposed || seq !== snapshotSeq) {
              return;
            }
            callbacks.onDoc(assembled);
          })
          .catch((err) => {
            if (disposed || seq !== snapshotSeq) {
              return;
            }
            callbacks.onError(err instanceof Error ? err : new Error(String(err)));
          });
      },
      (err) => {
        if (disposed) {
          return;
        }
        callbacks.onError(err instanceof Error ? err : new Error(String(err)));
      }
    );

    return () => {
      disposed = true;
      unsub();
    };
  }

  flushViaKeepalive(params: {
    uid: string;
    idToken: string;
    state: AtollState;
    nextRevision: number;
    contentHash: string;
    deviceId: string;
  }): boolean {
    if (!firebaseProjectId || this.knownActiveChunkSet.has(params.uid)) {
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
