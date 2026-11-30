import { AtollNode, AtollState } from '../state/types';

export const MAX_SAFE_DOC_BYTES = 900_000;
export const WARN_DOC_BYTES = 800_000;
export const INLINE_DOC_MAX_BYTES = 750_000;
export const CHUNK_MAX_BYTES = 550_000;
export const MAX_WORKSPACE_CHUNKS = 50;
export const MAX_WORKSPACE_BYTES = CHUNK_MAX_BYTES * MAX_WORKSPACE_CHUNKS;
export const WARN_WORKSPACE_BYTES = 20_000_000;
export const KEEPALIVE_MAX_BYTES = 60_000;
export const MAX_INLINE_DATA_URL_BYTES = 50_000;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Recursively sanitizes data for Firestore storage:
 * - Strips keys whose values are `undefined` (or functions/symbols)
 * - Replaces `undefined` array elements with `null`
 * - Replaces non-finite numbers (`NaN`, `Infinity`, `-Infinity`) with `0`
 * - Does not mutate the original input
 */
export function sanitizeForFirestore<T>(value: T): T {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : 0) as unknown as T;
  }

  if (typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => {
      if (item === undefined || typeof item === 'function' || typeof item === 'symbol') {
        return null;
      }
      return sanitizeForFirestore(item);
    }) as unknown as T;
  }

  if (typeof value === 'object') {
    if (value instanceof Date) {
      return value.getTime() as unknown as T;
    }
    const result: Record<string, unknown> = {};
    const record = value as Record<string, unknown>;
    for (const key of Object.keys(record)) {
      const prop = record[key];
      if (prop === undefined || typeof prop === 'function' || typeof prop === 'symbol') {
        continue;
      }
      result[key] = sanitizeForFirestore(prop);
    }
    return result as unknown as T;
  }

  return value;
}

function serializeCanonical(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    return JSON.stringify(Number.isFinite(value) ? value : 0);
  }
  if (typeof value === 'string') return JSON.stringify(value);

  if (Array.isArray(value)) {
    const items = value.map((item) => {
      if (item === undefined || typeof item === 'function' || typeof item === 'symbol') {
        return 'null';
      }
      return serializeCanonical(item);
    });
    return `[${items.join(',')}]`;
  }

  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    const parts: string[] = [];
    for (const key of keys) {
      const prop = record[key];
      if (prop === undefined || typeof prop === 'function' || typeof prop === 'symbol') {
        continue;
      }
      parts.push(`${JSON.stringify(key)}:${serializeCanonical(prop)}`);
    }
    return `{${parts.join(',')}}`;
  }

  return 'null';
}

/**
 * Deterministic JSON serialization with lexicographically sorted object keys
 * and omitted undefined properties.
 */
export function canonicalStringify(value: unknown): string {
  const sanitized = sanitizeForFirestore(value);
  return serializeCanonical(sanitized);
}

/**
 * Extracts pure workspace content excluding transient camera/navigation view state
 * (`viewport` and `currentSubcanvasId`).
 */
export function extractContentSlice(state: AtollState) {
  return {
    nodes: state.nodes ?? {},
    edges: state.edges ?? {},
    stacks: state.stacks ?? {},
    vault: Array.isArray(state.vault) ? state.vault : [],
    subcanvases: state.subcanvases ?? {},
  };
}

/**
 * Computes a fast dual 32-bit FNV-1a hash + UTF-8 byte length for any already-serialized string.
 */
export function hashSerializedString(serialized: string): string {
  const bytes = new TextEncoder().encode(serialized);

  // Dual 32-bit FNV-1a hashes (forward + salted stride) for 64-bit collision resistance
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const fnvPrime = 0x01000193;

  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    h1 ^= b;
    h1 = Math.imul(h1, fnvPrime) >>> 0;

    h2 ^= b ^ ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }

  const hex1 = h1.toString(16).padStart(8, '0');
  const hex2 = h2.toString(16).padStart(8, '0');
  return `fnv1a_${hex1}_${hex2}_${bytes.length}`;
}

/**
 * Computes a fast deterministic hash over pure content state (excluding viewport & currentSubcanvasId).
 */
export function computeContentHash(state: AtollState): string {
  return hashSerializedString(canonicalStringify(extractContentSlice(state)));
}

/**
 * Compares ALL top-level properties (plus nested metadata) of two AtollNodes canonically.
 * Normalizes `subcanvasId` and `parentSubcanvasId` null/undefined equivalence while catching
 * every custom or dynamic top-level field (e.g., `mediaUrl`, `codeOutput`, `width`, `height`, etc.).
 */
export function isNodeContentEqual(
  a: AtollNode,
  b: AtollNode,
  options?: { ignorePosition?: boolean }
): boolean {
  const normalize = (node: AtollNode): Record<string, unknown> => {
    const copy: Record<string, unknown> = {
      ...node,
      subcanvasId: node.subcanvasId ?? null,
      parentSubcanvasId: node.parentSubcanvasId ?? null,
      isSymbolicLink: Boolean(node.isSymbolicLink),
    };
    if (options?.ignorePosition) {
      copy.x = 0;
      copy.y = 0;
    }
    return copy;
  };

  return canonicalStringify(normalize(a)) === canonicalStringify(normalize(b));
}

/**
 * Splits a string into chunks each <= `maxChunkBytes` in UTF-8 without splitting
 * multi-byte UTF-8 characters or UTF-16 surrogate pairs.
 */
export function splitUtf8SafeChunks(
  text: string,
  maxChunkBytes: number = CHUNK_MAX_BYTES
): string[] {
  if (!Number.isFinite(maxChunkBytes) || maxChunkBytes < 4) {
    throw new RangeError('maxChunkBytes must be at least 4 bytes');
  }
  if (text.length === 0) {
    return [''];
  }

  const chunks: string[] = [];
  let chunkStart = 0;
  let chunkBytes = 0;
  let i = 0;

  while (i < text.length) {
    const cp = text.codePointAt(i)!;
    const step = cp > 0xffff ? 2 : 1;
    const cpBytes = cp <= 0x7f ? 1 : cp <= 0x7ff ? 2 : cp <= 0xffff ? 3 : 4;

    if (chunkBytes + cpBytes > maxChunkBytes && i > chunkStart) {
      chunks.push(text.slice(chunkStart, i));
      chunkStart = i;
      chunkBytes = 0;
    }

    chunkBytes += cpBytes;
    i += step;
  }

  if (chunkStart < text.length) {
    chunks.push(text.slice(chunkStart));
  }

  return chunks;
}

/**
 * Estimates UTF-8 JSON byte length of a Firestore-sanitized payload.
 */
export function estimatePayloadBytes(payload: unknown): number {
  const json = JSON.stringify(sanitizeForFirestore(payload));
  if (!json) return 0;
  return new TextEncoder().encode(json).length;
}

/**
 * Checks whether a URL is an inline `data:` URI exceeding the safe byte budget.
 */
export function isOversizedDataUrl(
  url: string,
  maxBytes: number = MAX_INLINE_DATA_URL_BYTES
): boolean {
  const trimmed = url.trim();
  if (!/^data:/i.test(trimmed)) {
    return false;
  }
  return new TextEncoder().encode(trimmed).length > maxBytes;
}

/**
 * Determines whether an AtollState contains any user-created content
 * (nodes, vault items, or subcanvases).
 */
export function isNonEmptyAtollState(state: AtollState | null | undefined): boolean {
  if (!state || typeof state !== 'object') return false;
  const nodeCount = Object.keys(state.nodes ?? {}).length;
  const vaultCount = Array.isArray(state.vault) ? state.vault.length : 0;
  const subcanvasCount = Object.keys(state.subcanvases ?? {}).length;
  return nodeCount > 0 || vaultCount > 0 || subcanvasCount > 0;
}

export function isPlainObjectValue(value: unknown): value is Record<string, unknown> {
  return isPlainObject(value);
}
