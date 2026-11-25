import {
  AtollEdge,
  AtollNode,
  AtollState,
  CompoundStack,
  Subcanvas,
} from '../state/types';
import {
  canonicalStringify,
  computeContentHash,
  hashSerializedString,
} from './contentHash';

export interface BaselineHashes {
  nodes: Record<string, string>;
  edges: Record<string, string>;
  stacks: Record<string, string>;
  subcanvases: Record<string, string>;
  vault: Record<string, string>;
}

function hashNodeCanonical(node: AtollNode): string {
  return hashSerializedString(
    canonicalStringify({
      ...node,
      subcanvasId: node.subcanvasId ?? null,
      parentSubcanvasId: node.parentSubcanvasId ?? null,
      isSymbolicLink: Boolean(node.isSymbolicLink),
    })
  );
}

function hashEdgeCanonical(edge: AtollEdge): string {
  return hashSerializedString(
    canonicalStringify({
      ...edge,
      subcanvasId: edge.subcanvasId ?? null,
    })
  );
}

function hashStackCanonical(stack: CompoundStack): string {
  return hashSerializedString(canonicalStringify(stack));
}

function hashSubcanvasMetaCanonical(sub: Subcanvas): string {
  // Hash structural metadata only; nodeIds are reconciled from merged nodes
  return hashSerializedString(
    canonicalStringify({
      id: sub.id,
      parentSubcanvasId: sub.parentSubcanvasId ?? null,
      title: sub.title,
    })
  );
}

/**
 * Computes a compact per-entity baseline hash map for 3-way offline/concurrent merging.
 */
export function computeBaselineHashes(state: AtollState): BaselineHashes {
  const nodes: Record<string, string> = {};
  for (const [id, node] of Object.entries(state.nodes ?? {})) {
    nodes[id] = hashNodeCanonical(node);
  }

  const edges: Record<string, string> = {};
  for (const [id, edge] of Object.entries(state.edges ?? {})) {
    edges[id] = hashEdgeCanonical(edge);
  }

  const stacks: Record<string, string> = {};
  for (const [id, stack] of Object.entries(state.stacks ?? {})) {
    stacks[id] = hashStackCanonical(stack);
  }

  const subcanvases: Record<string, string> = {};
  for (const [id, sub] of Object.entries(state.subcanvases ?? {})) {
    subcanvases[id] = hashSubcanvasMetaCanonical(sub);
  }

  const vault: Record<string, string> = {};
  for (const item of state.vault ?? []) {
    vault[item.id] = hashNodeCanonical(item);
  }

  return { nodes, edges, stacks, subcanvases, vault };
}

function mergeEntityMap<T>(params: {
  baseHashes: Record<string, string> | null;
  serverMap: Record<string, T>;
  localMap: Record<string, T>;
  hashFn: (item: T) => string;
  preferLocalOnBothModified: boolean;
  protectedIds?: Set<string>;
}): Record<string, T> {
  const {
    baseHashes,
    serverMap,
    localMap,
    hashFn,
    preferLocalOnBothModified,
    protectedIds,
  } = params;

  const allIds = new Set<string>([
    ...Object.keys(serverMap),
    ...Object.keys(localMap),
  ]);
  const merged: Record<string, T> = {};

  for (const id of allIds) {
    const serverItem = serverMap[id];
    const localItem = localMap[id];
    const inServer = serverItem !== undefined;
    const inLocal = localItem !== undefined;
    const isProtected = Boolean(protectedIds?.has(id));

    if (inServer && !inLocal) {
      if (baseHashes && id in baseHashes) {
        // Existed at baseline and local deleted it; preserve only if server edited it
        const serverModified = hashFn(serverItem) !== baseHashes[id];
        if (serverModified) {
          merged[id] = serverItem;
        }
      } else {
        // Newly added on another device
        merged[id] = serverItem;
      }
      continue;
    }

    if (!inServer && inLocal) {
      if (isProtected) {
        merged[id] = localItem;
        continue;
      }
      if (baseHashes && id in baseHashes) {
        // Existed at baseline and server deleted it; preserve only if local edited it
        const localModified = hashFn(localItem) !== baseHashes[id];
        if (localModified) {
          merged[id] = localItem;
        }
      } else {
        // Newly added offline on this device
        merged[id] = localItem;
      }
      continue;
    }

    if (inServer && inLocal) {
      if (isProtected) {
        merged[id] = localItem;
        continue;
      }

      const sHash = hashFn(serverItem);
      const lHash = hashFn(localItem);
      if (sHash === lHash) {
        merged[id] = serverItem;
        continue;
      }

      if (baseHashes && id in baseHashes) {
        const bHash = baseHashes[id];
        const sChanged = sHash !== bHash;
        const lChanged = lHash !== bHash;

        if (!lChanged && sChanged) {
          merged[id] = serverItem;
          continue;
        }
        if (lChanged && !sChanged) {
          merged[id] = localItem;
          continue;
        }
      }

      // Both changed (or no baseline): Last-Write-Wins
      merged[id] = preferLocalOnBothModified ? localItem : serverItem;
    }
  }

  return merged;
}

/**
 * Performs a 3-way entity-level auto-merge between remote server state and local state
 * without requiring user conflict dialogs. Preserves additions from both devices, respects
 * deletions relative to baseline, resolves same-entity concurrent edits via LWW, and
 * protects any nodes currently being typed/dragged by the user.
 */
export function mergeConcurrentStates(params: {
  baseline: BaselineHashes | null;
  serverState: AtollState;
  localState: AtollState;
  serverUpdatedAt: number;
  localUpdatedAt: number;
  protectedNodeIds?: Set<string>;
}): {
  mergedState: AtollState;
  changedRelativeToServer: boolean;
} {
  const {
    baseline,
    serverState,
    localState,
    serverUpdatedAt,
    localUpdatedAt,
    protectedNodeIds,
  } = params;

  const preferLocal = localUpdatedAt >= serverUpdatedAt;

  const mergedNodes = mergeEntityMap({
    baseHashes: baseline?.nodes ?? null,
    serverMap: serverState.nodes ?? {},
    localMap: localState.nodes ?? {},
    hashFn: hashNodeCanonical,
    preferLocalOnBothModified: preferLocal,
    protectedIds: protectedNodeIds,
  });

  const rawEdges = mergeEntityMap({
    baseHashes: baseline?.edges ?? null,
    serverMap: serverState.edges ?? {},
    localMap: localState.edges ?? {},
    hashFn: hashEdgeCanonical,
    preferLocalOnBothModified: preferLocal,
  });

  // Remove orphaned edges whose endpoints no longer exist in mergedNodes
  const mergedEdges: Record<string, AtollEdge> = {};
  for (const [edgeId, edge] of Object.entries(rawEdges)) {
    const src = edge.sourceNodeId ?? edge.fromNodeId ?? '';
    const tgt = edge.targetNodeId ?? edge.toNodeId ?? '';
    if (mergedNodes[src] && mergedNodes[tgt]) {
      mergedEdges[edgeId] = edge;
    }
  }

  // Merge stacks and reconcile membership against mergedNodes
  const rawStacks = mergeEntityMap({
    baseHashes: baseline?.stacks ?? null,
    serverMap: serverState.stacks ?? {},
    localMap: localState.stacks ?? {},
    hashFn: hashStackCanonical,
    preferLocalOnBothModified: preferLocal,
  });

  const mergedStacks: Record<string, CompoundStack> = {};
  for (const [stackId, stack] of Object.entries(rawStacks)) {
    const validIds = stack.nodeIds.filter((nId) => Boolean(mergedNodes[nId]));
    if (validIds.length >= 2) {
      mergedStacks[stackId] = { ...stack, nodeIds: validIds };
    } else if (validIds.length === 1 && mergedNodes[validIds[0]]) {
      mergedNodes[validIds[0]] = {
        ...mergedNodes[validIds[0]],
        stackId: undefined,
      };
    }
  }

  // Merge subcanvases and rebuild nodeIds from mergedNodes
  const rawSubcanvases = mergeEntityMap({
    baseHashes: baseline?.subcanvases ?? null,
    serverMap: serverState.subcanvases ?? {},
    localMap: localState.subcanvases ?? {},
    hashFn: hashSubcanvasMetaCanonical,
    preferLocalOnBothModified: preferLocal,
  });

  const subNodeIdsMap: Record<string, Set<string>> = {};
  for (const subId of Object.keys(rawSubcanvases)) {
    subNodeIdsMap[subId] = new Set<string>();
  }
  for (const node of Object.values(mergedNodes)) {
    if (node.subcanvasId && subNodeIdsMap[node.subcanvasId]) {
      subNodeIdsMap[node.subcanvasId].add(node.id);
    }
  }

  const mergedSubcanvases: Record<string, Subcanvas> = {};
  for (const [subId, sub] of Object.entries(rawSubcanvases)) {
    const validParent =
      sub.parentSubcanvasId && rawSubcanvases[sub.parentSubcanvasId]
        ? sub.parentSubcanvasId
        : null;
    mergedSubcanvases[subId] = {
      ...sub,
      parentSubcanvasId: validParent,
      nodeIds: Array.from(subNodeIdsMap[subId] ?? []),
    };
  }

  // Merge vault items preserving server order + new local additions
  const serverVaultMap: Record<string, AtollNode> = {};
  for (const item of serverState.vault ?? []) {
    serverVaultMap[item.id] = item;
  }
  const localVaultMap: Record<string, AtollNode> = {};
  for (const item of localState.vault ?? []) {
    localVaultMap[item.id] = item;
  }
  const mergedVaultMap = mergeEntityMap({
    baseHashes: baseline?.vault ?? null,
    serverMap: serverVaultMap,
    localMap: localVaultMap,
    hashFn: hashNodeCanonical,
    preferLocalOnBothModified: preferLocal,
  });

  const orderedVault: AtollNode[] = [];
  const seenVaultIds = new Set<string>();
  for (const item of serverState.vault ?? []) {
    if (mergedVaultMap[item.id] && !seenVaultIds.has(item.id)) {
      orderedVault.push(mergedVaultMap[item.id]);
      seenVaultIds.add(item.id);
    }
  }
  for (const item of localState.vault ?? []) {
    if (mergedVaultMap[item.id] && !seenVaultIds.has(item.id)) {
      orderedVault.push(mergedVaultMap[item.id]);
      seenVaultIds.add(item.id);
    }
  }

  const validCurrentSubId =
    localState.currentSubcanvasId && mergedSubcanvases[localState.currentSubcanvasId]
      ? localState.currentSubcanvasId
      : null;

  const mergedState: AtollState = {
    currentSubcanvasId: validCurrentSubId,
    nodes: mergedNodes,
    edges: mergedEdges,
    stacks: mergedStacks,
    vault: orderedVault,
    viewport: localState.viewport ?? serverState.viewport ?? { x: 0, y: 0, zoom: 1 },
    subcanvases: mergedSubcanvases,
  };

  return {
    mergedState,
    changedRelativeToServer: computeContentHash(mergedState) !== computeContentHash(serverState),
  };
}
