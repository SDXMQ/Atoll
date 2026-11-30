import { describe, it, expect, vi } from 'vitest';
import {
  KEEPALIVE_MAX_BYTES,
  computeContentHash,
  isNodeContentEqual,
  sanitizeForFirestore,
  splitUtf8SafeChunks,
} from '../src/storage/contentHash';
import {
  buildFirestoreDocumentUrl,
  sendFirestoreKeepalivePatch,
  toFirestoreRestDocument,
} from '../src/storage/restKeepalive';
import { AtollNode, AtollState } from '../src/state/types';

function makeBaseState(): AtollState {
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
        title: 'First Note',
        content: 'Hello Atoll',
      },
    },
    edges: {},
    stacks: {},
    vault: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    subcanvases: {
      s1: {
        id: 's1',
        parentSubcanvasId: null,
        title: 'Sub 1',
        nodeIds: [],
      },
    },
  };
}

describe('contentHash, sanitization & Firestore REST keepalive', () => {
  it('ignores viewport and currentSubcanvasId changes in computeContentHash', () => {
    const base = makeBaseState();
    const h1 = computeContentHash(base);

    const movedViewport: AtollState = {
      ...base,
      viewport: { x: 450, y: -320, zoom: 1.75 },
      currentSubcanvasId: 's1',
    };
    const h2 = computeContentHash(movedViewport);

    expect(h2).toBe(h1);
  });

  it('detects content edits and produces identical hash again after Undo', () => {
    const base = makeBaseState();
    const hOriginal = computeContentHash(base);

    const edited: AtollState = {
      ...base,
      nodes: {
        ...base.nodes,
        n1: {
          ...base.nodes.n1,
          content: 'Edited content',
        },
      },
    };
    const hEdited = computeContentHash(edited);
    expect(hEdited).not.toBe(hOriginal);

    const undone: AtollState = {
      ...edited,
      nodes: {
        ...edited.nodes,
        n1: {
          ...edited.nodes.n1,
          content: 'Hello Atoll',
        },
      },
    };
    expect(computeContentHash(undone)).toBe(hOriginal);
  });

  it('compares all top-level AtollNode properties including custom fields in isNodeContentEqual', () => {
    const nodeA: AtollNode & { mediaUrl?: string } = {
      id: 'n1',
      type: 'image',
      x: 10,
      y: 20,
      width: 300,
      height: 220,
      title: 'Ref',
      content: 'https://example.com/a.png',
      subcanvasId: undefined,
      mediaUrl: 'https://example.com/a.png',
    };

    const nodeNullSub: AtollNode & { mediaUrl?: string } = {
      ...nodeA,
      subcanvasId: null,
    };
    expect(isNodeContentEqual(nodeA, nodeNullSub)).toBe(true);

    const nodeMoved: AtollNode & { mediaUrl?: string } = {
      ...nodeA,
      x: 500,
      y: 600,
    };
    expect(isNodeContentEqual(nodeA, nodeMoved, { ignorePosition: true })).toBe(true);
    expect(isNodeContentEqual(nodeA, nodeMoved, { ignorePosition: false })).toBe(false);

    const nodeCustomChanged: AtollNode & { mediaUrl?: string } = {
      ...nodeA,
      mediaUrl: 'https://example.com/b.png',
    };
    expect(isNodeContentEqual(nodeA, nodeCustomChanged, { ignorePosition: true })).toBe(false);
  });

  it('sanitizeForFirestore strips undefined properties and normalizes non-finite numbers', () => {
    const input = {
      a: 1,
      b: undefined,
      c: NaN,
      d: Infinity,
      arr: [1, undefined, -Infinity, { nested: undefined, ok: 'yes' }],
    };

    const sanitized = sanitizeForFirestore(input);
    expect('b' in sanitized).toBe(false);
    expect(sanitized.c).toBe(0);
    expect(sanitized.d).toBe(0);
    expect(sanitized.arr).toEqual([1, null, 0, { ok: 'yes' }]);
    // Original object untouched
    expect(input.b).toBeUndefined();
    expect(Number.isNaN(input.c)).toBe(true);
  });

  it('toFirestoreRestDocument serializes safe integers as integerValue string and floats as doubleValue', () => {
    const restDoc = toFirestoreRestDocument({
      revision: 6,
      updatedAt: 1732345678901,
      zoom: 1.25,
      active: true,
      deletedAt: null,
      ignored: undefined,
      tags: ['alpha', 42],
      nested: { x: 10, y: -5.5 },
    });

    expect(restDoc.fields.revision).toEqual({ integerValue: '6' });
    expect(typeof (restDoc.fields.revision as { integerValue: string }).integerValue).toBe('string');
    expect(restDoc.fields.updatedAt).toEqual({ integerValue: '1732345678901' });
    expect(restDoc.fields.zoom).toEqual({ doubleValue: 1.25 });
    expect(restDoc.fields.active).toEqual({ booleanValue: true });
    expect(restDoc.fields.deletedAt).toEqual({ nullValue: null });
    expect('ignored' in restDoc.fields).toBe(false);
    expect(restDoc.fields.tags).toEqual({
      arrayValue: {
        values: [{ stringValue: 'alpha' }, { integerValue: '42' }],
      },
    });
    expect(restDoc.fields.nested).toEqual({
      mapValue: {
        fields: {
          x: { integerValue: '10' },
          y: { doubleValue: -5.5 },
        },
      },
    });
  });

  it('buildFirestoreDocumentUrl omits updateMask query parameter', () => {
    const url = buildFirestoreDocumentUrl('atoll-proj', 'user-123');
    expect(url).toBe(
      'https://firestore.googleapis.com/v1/projects/atoll-proj/databases/(default)/documents/users/user-123/workspaces/default'
    );
    expect(url.includes('updateMask')).toBe(false);
  });

  it('sendFirestoreKeepalivePatch dispatches under 60KB and gates payloads over 60KB', () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true });

    const smallOk = sendFirestoreKeepalivePatch({
      projectId: 'proj-1',
      uid: 'u1',
      idToken: 'tok-abc',
      doc: {
        schemaVersion: 1,
        revision: 6,
        updatedAt: Date.now(),
        lastUpdatedByDeviceId: 'dev-1',
        contentHash: 'fnv1a_1234',
        state: makeBaseState(),
      },
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    expect(smallOk).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = mockFetch.mock.calls[0];
    expect(calledUrl).not.toContain('updateMask');
    expect(init.method).toBe('PATCH');
    expect(init.keepalive).toBe(true);
    expect(init.headers.Authorization).toBe('Bearer tok-abc');

    mockFetch.mockClear();

    const oversizedText = 'x'.repeat(KEEPALIVE_MAX_BYTES + 1000);
    const largeOk = sendFirestoreKeepalivePatch({
      projectId: 'proj-1',
      uid: 'u1',
      idToken: 'tok-abc',
      doc: {
        schemaVersion: 1,
        revision: 6,
        updatedAt: Date.now(),
        lastUpdatedByDeviceId: 'dev-1',
        contentHash: 'fnv1a_big',
        state: {
          ...makeBaseState(),
          nodes: {
            huge: {
              id: 'huge',
              type: 'memo',
              x: 0,
              y: 0,
              width: 260,
              height: 140,
              content: oversizedText,
            },
          },
        },
      },
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    expect(largeOk).toBe(false);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('splitUtf8SafeChunks splits ASCII, Korean, and 4-byte emoji without breaking UTF-8 byte limits or surrogate pairs', () => {
    expect(splitUtf8SafeChunks('', 10)).toEqual(['']);
    expect(() => splitUtf8SafeChunks('abc', 3)).toThrow(RangeError);

    const mixed = 'A한글🚀B가나다🌊C';
    const chunks = splitUtf8SafeChunks(mixed, 6);
    const encoder = new TextEncoder();

    for (const chunk of chunks) {
      expect(encoder.encode(chunk).length).toBeLessThanOrEqual(6);
      // Verify no lone surrogates were created
      expect(chunk).toBe(new TextDecoder().decode(encoder.encode(chunk)));
    }
    expect(chunks.join('')).toBe(mixed);

    // Exact 4-byte boundary split with 4-byte emojis
    const emojiStream = '🚀🌊✨🔥';
    const emojiChunks = splitUtf8SafeChunks(emojiStream, 4);
    expect(emojiChunks).toEqual(['🚀', '🌊', '✨', '🔥']);
  });
});
