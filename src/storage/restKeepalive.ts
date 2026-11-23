import { KEEPALIVE_MAX_BYTES, sanitizeForFirestore } from './contentHash';

export type FirestoreRestValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { stringValue: string }
  | { arrayValue: { values: FirestoreRestValue[] } }
  | { mapValue: { fields: Record<string, FirestoreRestValue> } };

export interface FirestoreRestDocument {
  fields: Record<string, FirestoreRestValue>;
}

/**
 * Converts a JavaScript value into Firestore REST API v1 Typed Value format.
 * CRITICAL: Safe integers MUST serialize as `{ integerValue: String(val) }` (string, not JSON number).
 */
export function toFirestoreRestValue(value: unknown): FirestoreRestValue {
  if (value === null || value === undefined) {
    return { nullValue: null };
  }

  if (typeof value === 'boolean') {
    return { booleanValue: value };
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return { doubleValue: 0 };
    }
    if (Number.isSafeInteger(value)) {
      return { integerValue: String(value) };
    }
    return { doubleValue: value };
  }

  if (typeof value === 'string') {
    return { stringValue: value };
  }

  if (Array.isArray(value)) {
    return {
      arrayValue: {
        values: value.map((item) =>
          item === undefined || typeof item === 'function' || typeof item === 'symbol'
            ? { nullValue: null }
            : toFirestoreRestValue(item)
        ),
      },
    };
  }

  if (typeof value === 'object') {
    const fields: Record<string, FirestoreRestValue> = {};
    const record = value as Record<string, unknown>;
    for (const key of Object.keys(record)) {
      const prop = record[key];
      if (prop === undefined || typeof prop === 'function' || typeof prop === 'symbol') {
        continue;
      }
      fields[key] = toFirestoreRestValue(prop);
    }
    return { mapValue: { fields } };
  }

  return { stringValue: String(value) };
}

/**
 * Converts a plain document object into a Firestore REST API Document `{ fields: ... }`.
 */
export function toFirestoreRestDocument(doc: Record<string, unknown>): FirestoreRestDocument {
  const sanitized = sanitizeForFirestore(doc);
  const fields: Record<string, FirestoreRestValue> = {};
  for (const key of Object.keys(sanitized)) {
    const prop = sanitized[key];
    if (prop === undefined || typeof prop === 'function' || typeof prop === 'symbol') {
      continue;
    }
    fields[key] = toFirestoreRestValue(prop);
  }
  return { fields };
}

/**
 * Builds the Firestore REST API v1 document URL WITHOUT `updateMask`
 * so a PATCH replaces the entire single document cleanly without leaving stale fields.
 */
export function buildFirestoreDocumentUrl(
  projectId: string,
  uid: string,
  workspaceId: string = 'default'
): string {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/users/${encodeURIComponent(uid)}/workspaces/${encodeURIComponent(
    workspaceId
  )}`;
}

export interface SendKeepalivePatchParams {
  projectId: string;
  uid: string;
  idToken: string;
  doc: Record<string, unknown>;
  workspaceId?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Sends a non-blocking `fetch(..., { method: 'PATCH', keepalive: true })` request
 * if and only if the serialized Firestore REST payload is <= 60KB (browser keepalive safe limit).
 * Returns `true` if dispatched, `false` if gated/skipped.
 */
export function sendFirestoreKeepalivePatch(params: SendKeepalivePatchParams): boolean {
  const { projectId, uid, idToken, doc, workspaceId = 'default', fetchImpl } = params;
  if (!projectId || !uid || !idToken) {
    return false;
  }

  const fetcher = fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  if (!fetcher) {
    return false;
  }

  try {
    const restDoc = toFirestoreRestDocument(doc);
    const body = JSON.stringify(restDoc);
    const byteLength = new TextEncoder().encode(body).length;

    if (byteLength > KEEPALIVE_MAX_BYTES) {
      return false;
    }

    const url = buildFirestoreDocumentUrl(projectId, uid, workspaceId);
    void Promise.resolve(
      fetcher(url, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body,
        keepalive: true,
      })
    ).catch(() => {
      // Unload / offline errors are safely recovered on next boot via L1 pendingSync
    });

    return true;
  } catch {
    return false;
  }
}
