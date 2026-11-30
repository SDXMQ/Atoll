import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { AtollState } from '../src/state/types';
import { CHUNK_MAX_BYTES, computeContentHash } from '../src/storage/contentHash';

type StoredEntry = { path: string; id: string; data: Record<string, unknown> };

const mockState = vi.hoisted(() => ({
  store: new Map<string, StoredEntry>(),
  ops: [] as Array<{ op: 'setDoc' | 'batchCommit' | 'getDoc'; paths: string[] }>,
  snapshotCallback: null as null | ((snap: any) => void),
  snapshotErrorCallback: null as null | ((err: Error) => void),
  failSetDocOnce: false,
  onManifestGetDoc: null as null | ((path: string) => void),
  onChunkGetDoc: null as null | ((path: string, callCount: number) => Promise<void> | void),
  chunkGetDocCount: 0,
}));

vi.mock('../src/firebase/config', () => ({
  firebaseProjectId: 'test-project',
  getFirebaseDb: () => ({ __mockDb: true }),
}));

vi.mock('firebase/firestore', () => {
  const doc = (_dbOrRef: any, ...segments: string[]) => {
    const path = segments.join('/');
    return {
      __type: 'docRef',
      path,
      id: segments[segments.length - 1],
    };
  };

  const collection = (_db: any, ...segments: string[]) => ({
    __type: 'colRef',
    path: segments.join('/'),
  });

  const getDoc = async (ref: { path: string; id: string }) => {
    mockState.ops.push({ op: 'getDoc', paths: [ref.path] });
    if (ref.path.includes('/chunks/')) {
      mockState.chunkGetDocCount += 1;
      if (mockState.onChunkGetDoc) {
        await mockState.onChunkGetDoc(ref.path, mockState.chunkGetDocCount);
      }
    } else if (mockState.onManifestGetDoc) {
      mockState.onManifestGetDoc(ref.path);
    }

    const entry = mockState.store.get(ref.path);
    return {
      id: ref.id,
      exists: () => Boolean(entry),
      data: () => (entry ? structuredClone(entry.data) : undefined),
    };
  };

  const getDocs = async (colRef: { path: string }) => {
    const prefix = `${colRef.path}/`;
    const docs: any[] = [];
    for (const [path, entry] of mockState.store.entries()) {
      if (path.startsWith(prefix) && !path.slice(prefix.length).includes('/')) {
        docs.push({
          id: entry.id,
          ref: { __type: 'docRef', path, id: entry.id },
          data: () => structuredClone(entry.data),
        });
      }
    }
    return { docs };
  };

  const setDoc = async (ref: { path: string; id: string }, data: Record<string, unknown>) => {
    if (mockState.failSetDocOnce) {
      mockState.failSetDocOnce = false;
      throw new Error('Injected manifest setDoc failure');
    }
    mockState.ops.push({ op: 'setDoc', paths: [ref.path] });
    mockState.store.set(ref.path, {
      path: ref.path,
      id: ref.id,
      data: structuredClone(data),
    });
  };

  const writeBatch = () => {
    const queued: Array<
      | { kind: 'set'; ref: { path: string; id: string }; data: Record<string, unknown> }
      | { kind: 'delete'; ref: { path: string; id: string } }
    > = [];
    return {
      set(ref: { path: string; id: string }, data: Record<string, unknown>) {
        queued.push({ kind: 'set', ref, data });
      },
      delete(ref: { path: string; id: string }) {
        queued.push({ kind: 'delete', ref });
      },
      async commit() {
        mockState.ops.push({
          op: 'batchCommit',
          paths: queued.map((q) => q.ref.path),
        });
        for (const item of queued) {
          if (item.kind === 'set') {
            mockState.store.set(item.ref.path, {
              path: item.ref.path,
              id: item.ref.id,
              data: structuredClone(item.data),
            });
          } else {
            mockState.store.delete(item.ref.path);
          }
        }
      },
    };
  };

  const onSnapshot = (
    _ref: any,
    onNext: (snap: any) => void,
    onError: (err: Error) => void
  ) => {
    mockState.snapshotCallback = onNext;
    mockState.snapshotErrorCallback = onError;
    return () => {
      mockState.snapshotCallback = null;
      mockState.snapshotErrorCallback = null;
    };
  };

  return {
    doc,
    collection,
    getDoc,
    getDocs,
    setDoc,
    writeBatch,
    onSnapshot,
  };
});

import { FirestoreWorkspaceAdapter } from '../src/storage/firestoreAdapter';

function makeStateWithSize(contentChar: string, byteSize: number): AtollState {
  return {
    currentSubcanvasId: null,
    nodes: {
      n1: {
        id: 'n1',
        type: 'memo',
        x: 100,
        y: 200,
        width: 260,
        height: 140,
        title: '한글 테스트 🚀',
        content: contentChar.repeat(byteSize),
      },
    },
    edges: {},
    stacks: {},
    vault: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    subcanvases: {},
  };
}

describe('FirestoreWorkspaceAdapter - transparent inline & Copy-on-Write chunked sharding', () => {
  beforeEach(() => {
    mockState.store.clear();
    mockState.ops = [];
    mockState.snapshotCallback = null;
    mockState.snapshotErrorCallback = null;
    mockState.failSetDocOnce = false;
    mockState.onManifestGetDoc = null;
    mockState.onChunkGetDoc = null;
    mockState.chunkGetDocCount = 0;
  });

  it('uses legacy 6-field inline mode when payload <= 750KB', async () => {
    const adapter = new FirestoreWorkspaceAdapter('default');
    const state = makeStateWithSize('a', 10_000);
    const hash = computeContentHash(state);

    const saveRes = await adapter.saveWorkspace('u1', state, {
      revision: 1,
      contentHash: hash,
      deviceId: 'dev-1',
    });

    expect(saveRes.storageMode).toBe('inline');
    const docEntry = mockState.store.get('users/u1/workspaces/default');
    expect(docEntry).toBeDefined();
    expect(Object.keys(docEntry!.data).sort()).toEqual([
      'contentHash',
      'lastUpdatedByDeviceId',
      'revision',
      'schemaVersion',
      'state',
      'updatedAt',
    ]);
    expect(mockState.ops.some((o) => o.op === 'batchCommit')).toBe(false);

    const loaded = await adapter.loadWorkspace('u1');
    expect(loaded?.storageMode).toBe('inline');
    expect(loaded?.state.nodes.n1.content).toHaveLength(10_000);
  });

  it('switches to Copy-on-Write chunked mode (>750KB), writing chunks before manifest and reassembling identically', async () => {
    const adapter = new FirestoreWorkspaceAdapter('default');
    // ~1.35MB with Korean 3-byte chars mixed in
    const state: AtollState = {
      currentSubcanvasId: null,
      nodes: {
        n1: {
          id: 'n1',
          type: 'memo',
          x: 10,
          y: 20,
          width: 260,
          height: 140,
          title: '대용량 노트 🌟',
          content: '가나다라'.repeat(110_000), // 440k chars * 3 bytes = 1.32MB UTF-8
        },
      },
      edges: {},
      stacks: {},
      vault: [],
      viewport: { x: 1, y: 2, zoom: 1 },
      subcanvases: {},
    };
    const hash = computeContentHash(state);

    const saveRes = await adapter.saveWorkspace('u1', state, {
      revision: 2,
      contentHash: hash,
      deviceId: 'dev-1',
    });

    expect(saveRes.storageMode).toBe('chunked');
    expect(saveRes.chunkCount).toBeGreaterThanOrEqual(3);

    // Chunks must be committed BEFORE manifest setDoc
    const batchIndex = mockState.ops.findIndex((o) => o.op === 'batchCommit');
    const manifestSetIndex = mockState.ops.findIndex(
      (o) => o.op === 'setDoc' && o.paths[0] === 'users/u1/workspaces/default'
    );
    expect(batchIndex).toBeGreaterThanOrEqual(0);
    expect(manifestSetIndex).toBeGreaterThan(batchIndex);

    const manifest = mockState.store.get('users/u1/workspaces/default')!.data;
    expect(Object.keys(manifest).sort()).toEqual([
      'chunkCount',
      'chunkSetId',
      'contentHash',
      'lastUpdatedByDeviceId',
      'revision',
      'schemaVersion',
      'storageMode',
      'totalBytes',
      'updatedAt',
    ]);
    expect(manifest.storageMode).toBe('chunked');

    // Verify each chunk complies with UTF-8 size budget and exact 6 fields
    const chunkEntries = Array.from(mockState.store.entries()).filter(([p]) =>
      p.startsWith('users/u1/workspaces/default/chunks/')
    );
    expect(chunkEntries).toHaveLength(saveRes.chunkCount!);
    const encoder = new TextEncoder();
    for (const [, chunkEntry] of chunkEntries) {
      expect(Object.keys(chunkEntry.data).sort()).toEqual([
        'chunkCount',
        'chunkSetId',
        'data',
        'index',
        'revision',
        'updatedAt',
      ]);
      expect(encoder.encode(chunkEntry.data.data as string).length).toBeLessThanOrEqual(
        CHUNK_MAX_BYTES
      );
    }

    const loaded = await adapter.loadWorkspace('u1');
    expect(loaded?.storageMode).toBe('chunked');
    expect(loaded?.chunkCount).toBe(saveRes.chunkCount);
    expect(loaded?.state).toEqual(state);
  });

  it('uses echo cache on subscribeWorkspace, assembles remote chunked updates, ignores out-of-order snapshots, and cleans up chunks when shrinking back to inline', async () => {
    const adapter = new FirestoreWorkspaceAdapter('default');
    const bigState = makeStateWithSize('X', 1_200_000);
    const saveRes = await adapter.saveWorkspace('u1', bigState, {
      revision: 3,
      contentHash: computeContentHash(bigState),
      deviceId: 'dev-1',
    });

    const receivedDocs: any[] = [];
    const errors: Error[] = [];
    adapter.subscribeWorkspace('u1', {
      onDoc: (d) => receivedDocs.push(d),
      onError: (e) => errors.push(e),
    });

    const manifest = mockState.store.get('users/u1/workspaces/default')!.data;
    // 1. Echo snapshot matching just-saved chunkSetId -> 0 chunk getDocs!
    mockState.ops = [];
    mockState.snapshotCallback?.({
      metadata: { hasPendingWrites: false },
      exists: () => true,
      data: () => structuredClone(manifest),
    });
    expect(receivedDocs).toHaveLength(1);
    expect(receivedDocs[0].state.nodes.n1.content).toHaveLength(1_200_000);
    expect(mockState.ops.filter((o) => o.op === 'getDoc')).toHaveLength(0);

    // 2. Out-of-order snapshot handling: remote chunked snapshot #1 stalls while inline snapshot #2 arrives
    const remoteAdapter = new FirestoreWorkspaceAdapter('default');
    const remoteState = makeStateWithSize('R', 1_250_000);
    await remoteAdapter.saveWorkspace('u1', remoteState, {
      revision: 4,
      contentHash: computeContentHash(remoteState),
      deviceId: 'dev-remote',
    });
    const remoteManifest = mockState.store.get('users/u1/workspaces/default')!.data;

    const pendingChunkResolvers: Array<() => void> = [];
    mockState.onChunkGetDoc = () =>
      new Promise<void>((resolve) => {
        pendingChunkResolvers.push(resolve);
      });

    // Deliver remote chunked snapshot first (stalls awaiting chunks)
    mockState.snapshotCallback?.({
      metadata: { hasPendingWrites: false },
      exists: () => true,
      data: () => structuredClone(remoteManifest),
    });

    // Newer inline snapshot arrives before stalled chunk load finishes
    const newerInlineState = makeStateWithSize('N', 100);
    mockState.snapshotCallback?.({
      metadata: { hasPendingWrites: false },
      exists: () => true,
      data: () => ({
        schemaVersion: 1,
        revision: 5,
        updatedAt: Date.now(),
        lastUpdatedByDeviceId: 'dev-remote',
        contentHash: computeContentHash(newerInlineState),
        state: newerInlineState,
      }),
    });

    await new Promise((r) => setTimeout(r, 10));
    while (pendingChunkResolvers.length > 0) {
      pendingChunkResolvers.shift()?.();
    }
    await new Promise((r) => setTimeout(r, 10));

    // Only the newer inline snapshot (#2) should have been delivered after the echo
    expect(errors).toHaveLength(0);
    expect(receivedDocs).toHaveLength(2);
    expect(receivedDocs[1].state.nodes.n1.content).toHaveLength(100);

    // 3. Shrinking workspace back <= 750KB switches back to inline and cleans up previous chunks
    mockState.onChunkGetDoc = null;
    await adapter.saveWorkspace('u1', makeStateWithSize('S', 500), {
      revision: 6,
      contentHash: computeContentHash(makeStateWithSize('S', 500)),
      deviceId: 'dev-1',
    });
    await new Promise((r) => setTimeout(r, 10));

    const remainingChunks = Array.from(mockState.store.keys()).filter((p) =>
      p.startsWith('users/u1/workspaces/default/chunks/')
    );
    expect(saveRes.chunkCount).toBeGreaterThanOrEqual(2);
    expect(remainingChunks).toHaveLength(0);
  });
});
