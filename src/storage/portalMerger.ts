import {
  AtollEdge,
  AtollNode,
  AtollState,
  CompoundStack,
  Subcanvas,
} from '../state/types';
import {
  MAX_SAFE_DOC_BYTES,
  canonicalStringify,
  estimatePayloadBytes,
  isNodeContentEqual,
  isNonEmptyAtollState,
  sanitizeForFirestore,
} from './contentHash';

export type PortalMergeMode = 'guest-import' | 'conflict-diff';

export type PortalMergeResult =
  | {
      status: 'merged';
      mergedState: AtollState;
      portalNodeId: string;
      containerSubcanvasId: string;
      importedNodeCount: number;
      estimatedBytes: number;
    }
  | {
      status: 'no-diff';
      mergedState: AtollState;
    }
  | {
      status: 'oversize';
      cloudState: AtollState;
      backupState: AtollState;
      backupJson: string;
      estimatedBytes: number;
    };

function formatDateBadge(timestamp: number): string {
  const d = new Date(timestamp);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${min}`;
}

/**
 * Extracts only the added or modified nodes, edges, stacks, subcanvases, and vault items
 * in `localState` relative to `cloudState` so conflict backups never duplicate unchanged canvas data.
 */
export function extractChangedDiffState(
  cloudState: AtollState,
  localState: AtollState
): AtollState {
  const cloudNodes = cloudState.nodes ?? {};
  const localNodes = localState.nodes ?? {};
  const cloudEdges = cloudState.edges ?? {};
  const localEdges = localState.edges ?? {};
  const localStacks = localState.stacks ?? {};
  const cloudSubs = cloudState.subcanvases ?? {};
  const localSubs = localState.subcanvases ?? {};

  const diffNodes: Record<string, AtollNode> = {};

  // Pass 1: added or semantically modified nodes (ignoring x, y)
  for (const [id, localNode] of Object.entries(localNodes)) {
    const cloudNode = cloudNodes[id];
    if (!cloudNode || !isNodeContentEqual(localNode, cloudNode, { ignorePosition: true })) {
      diffNodes[id] = localNode;
    }
  }

  // Pass 2: fallback for position-only edits if no content/new nodes differed
  if (Object.keys(diffNodes).length === 0) {
    for (const [id, localNode] of Object.entries(localNodes)) {
      const cloudNode = cloudNodes[id];
      if (cloudNode && !isNodeContentEqual(localNode, cloudNode, { ignorePosition: false })) {
        diffNodes[id] = localNode;
      }
    }
  }

  const diffNodeIds = new Set(Object.keys(diffNodes));

  // Collect edges belonging to diffNodes or newly added/modified touching at least one diffNode
  const diffEdges: Record<string, AtollEdge> = {};
  for (const [edgeId, localEdge] of Object.entries(localEdges)) {
    const src = localEdge.sourceNodeId ?? localEdge.fromNodeId ?? '';
    const tgt = localEdge.targetNodeId ?? localEdge.toNodeId ?? '';
    const bothInDiff = diffNodeIds.has(src) && diffNodeIds.has(tgt);
    const touchesDiff = diffNodeIds.has(src) || diffNodeIds.has(tgt);
    const cloudEdge = cloudEdges[edgeId];
    const edgeChanged =
      !cloudEdge || canonicalStringify(localEdge) !== canonicalStringify(cloudEdge);

    if (bothInDiff || (touchesDiff && edgeChanged)) {
      diffEdges[edgeId] = localEdge;
    }
  }

  // Collect stacks referencing any diffNode
  const diffStacks: Record<string, CompoundStack> = {};
  for (const [stackId, stack] of Object.entries(localStacks)) {
    const keptNodeIds = stack.nodeIds.filter((nId) => diffNodeIds.has(nId));
    if (keptNodeIds.length > 0) {
      diffStacks[stackId] = {
        ...stack,
        nodeIds: keptNodeIds,
      };
    }
  }

  // Collect changed/new subcanvases and ancestor chains of diffNodes
  const diffSubcanvases: Record<string, Subcanvas> = {};
  const includeSubWithAncestors = (startSubId: string | null | undefined) => {
    let curr = startSubId ?? null;
    const visited = new Set<string>();
    while (curr && localSubs[curr] && !visited.has(curr)) {
      visited.add(curr);
      if (!diffSubcanvases[curr]) {
        const sub = localSubs[curr];
        diffSubcanvases[curr] = {
          ...sub,
          nodeIds: sub.nodeIds.filter((nId) => diffNodeIds.has(nId)),
        };
      }
      curr = localSubs[curr].parentSubcanvasId ?? null;
    }
  };

  for (const [subId, localSub] of Object.entries(localSubs)) {
    const cloudSub = cloudSubs[subId];
    if (
      !cloudSub ||
      localSub.title !== cloudSub.title ||
      (localSub.parentSubcanvasId ?? null) !== (cloudSub.parentSubcanvasId ?? null)
    ) {
      includeSubWithAncestors(subId);
    }
  }

  for (const node of Object.values(diffNodes)) {
    if (node.subcanvasId) {
      includeSubWithAncestors(node.subcanvasId);
    }
    const explicitChild =
      typeof node.metadata?.childSubcanvasId === 'string'
        ? node.metadata.childSubcanvasId
        : undefined;
    for (const cand of [explicitChild, `subcanvas-${node.id}`, `subcanvas-for-${node.id}`]) {
      if (cand && localSubs[cand]) {
        includeSubWithAncestors(cand);
      }
    }
  }

  // Collect new or changed vault items
  const cloudVaultMap = new Map<string, AtollNode>();
  for (const item of cloudState.vault ?? []) {
    cloudVaultMap.set(item.id, item);
  }
  const diffVault: AtollNode[] = [];
  for (const item of localState.vault ?? []) {
    const cloudItem = cloudVaultMap.get(item.id);
    if (!cloudItem || !isNodeContentEqual(item, cloudItem)) {
      diffVault.push(item);
    }
  }

  return {
    currentSubcanvasId: null,
    nodes: diffNodes,
    edges: diffEdges,
    stacks: diffStacks,
    vault: diffVault,
    viewport: localState.viewport ?? { x: 0, y: 0, zoom: 1 },
    subcanvases: diffSubcanvases,
  };
}

/**
 * Merges `incomingState` (guest workspace or local conflict diff) into `cloudState`
 * inside an isolated root subcanvas + portal node placed in non-overlapping free space.
 */
export function mergeIntoPortalSubcanvas(
  cloudState: AtollState,
  incomingState: AtollState,
  options: {
    mode: PortalMergeMode;
    title?: string;
    now?: number;
  }
): PortalMergeResult {
  const now = options.now ?? Date.now();
  const sourceSlice =
    options.mode === 'conflict-diff'
      ? extractChangedDiffState(cloudState, incomingState)
      : incomingState;

  if (!isNonEmptyAtollState(sourceSlice)) {
    return {
      status: 'no-diff',
      mergedState: cloudState,
    };
  }

  const prefix = options.mode === 'guest-import' ? 'mig' : 'bak';
  const tag = `${prefix}_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const remapId = (oldId: string): string => `${tag}_${oldId}`;

  const containerSubId = `subcanvas-${tag}-root`;
  const defaultTitle =
    options.mode === 'guest-import'
      ? `가져온 생각 조각 (${formatDateBadge(now)})`
      : `동기화 충돌 백업 (${formatDateBadge(now)})`;
  const containerTitle = options.title?.trim() || defaultTitle;

  const sourceNodes = sourceSlice.nodes ?? {};
  const sourceEdges = sourceSlice.edges ?? {};
  const sourceStacks = sourceSlice.stacks ?? {};
  const sourceSubs = sourceSlice.subcanvases ?? {};
  const sourceVault = Array.isArray(sourceSlice.vault) ? sourceSlice.vault : [];

  const sourceNodeIds = new Set(Object.keys(sourceNodes));
  const sourceSubIds = new Set(Object.keys(sourceSubs));
  const sourceStackIds = new Set(Object.keys(sourceStacks));

  // Build cloned base collections from cloudState
  const nextNodes: Record<string, AtollNode> = { ...(cloudState.nodes ?? {}) };
  const nextEdges: Record<string, AtollEdge> = { ...(cloudState.edges ?? {}) };
  const nextStacks: Record<string, CompoundStack> = { ...(cloudState.stacks ?? {}) };
  const nextSubcanvases: Record<string, Subcanvas> = { ...(cloudState.subcanvases ?? {}) };
  const nextVault: AtollNode[] = [...(cloudState.vault ?? [])];

  // 1. Register the isolation container subcanvas directly under root (parentSubcanvasId: null)
  const containerNodeIds: string[] = [];
  nextSubcanvases[containerSubId] = {
    id: containerSubId,
    parentSubcanvasId: null,
    title: containerTitle,
    nodeIds: containerNodeIds,
  };

  // 2. Remap all source subcanvases and re-parent top-level ones under containerSubId
  const subNodeIdSets: Record<string, Set<string>> = {
    [containerSubId]: new Set<string>(),
  };

  for (const [oldSubId, sub] of Object.entries(sourceSubs)) {
    const newSubId = remapId(oldSubId);
    const newParentSubId =
      sub.parentSubcanvasId && sourceSubIds.has(sub.parentSubcanvasId)
        ? remapId(sub.parentSubcanvasId)
        : containerSubId;

    const remappedMemberIds = (sub.nodeIds ?? [])
      .filter((nId) => sourceNodeIds.has(nId))
      .map(remapId);

    subNodeIdSets[newSubId] = new Set(remappedMemberIds);
    nextSubcanvases[newSubId] = {
      id: newSubId,
      parentSubcanvasId: newParentSubId,
      title: sub.title,
      nodeIds: remappedMemberIds,
    };
  }

  // 3. Remap all source nodes and deep references (symbolicTargetId, childSubcanvasId, stackId)
  for (const [oldNodeId, node] of Object.entries(sourceNodes)) {
    const newNodeId = remapId(oldNodeId);
    const hasMappedSub = Boolean(node.subcanvasId && sourceSubIds.has(node.subcanvasId));
    const targetSubId = hasMappedSub ? remapId(node.subcanvasId as string) : containerSubId;

    const newParentSubId =
      node.parentSubcanvasId && sourceSubIds.has(node.parentSubcanvasId)
        ? remapId(node.parentSubcanvasId)
        : null;

    const newStackId =
      node.stackId && sourceStackIds.has(node.stackId) ? remapId(node.stackId) : undefined;

    let newSymbolicTargetId = node.symbolicTargetId;
    if (node.isSymbolicLink && node.symbolicTargetId) {
      if (sourceNodeIds.has(node.symbolicTargetId)) {
        newSymbolicTargetId = remapId(node.symbolicTargetId);
      } else if (cloudState.nodes?.[node.symbolicTargetId]) {
        newSymbolicTargetId = node.symbolicTargetId;
      }
    }

    const explicitChildSubId =
      typeof node.metadata?.childSubcanvasId === 'string'
        ? node.metadata.childSubcanvasId
        : undefined;
    const matchedLocalChildSubId = [
      explicitChildSubId,
      `subcanvas-${oldNodeId}`,
      `subcanvas-for-${oldNodeId}`,
    ].find((cand): cand is string => Boolean(cand && sourceSubIds.has(cand)));

    let nextMetadata = node.metadata ? { ...node.metadata } : undefined;
    if (matchedLocalChildSubId) {
      nextMetadata = {
        ...(nextMetadata ?? {}),
        childSubcanvasId: remapId(matchedLocalChildSubId),
      };
    }

    const remappedNode: AtollNode = {
      ...node,
      id: newNodeId,
      subcanvasId: targetSubId,
      parentSubcanvasId: newParentSubId,
      ...(newStackId !== undefined ? { stackId: newStackId } : { stackId: undefined }),
      ...(newSymbolicTargetId !== undefined ? { symbolicTargetId: newSymbolicTargetId } : {}),
      ...(nextMetadata !== undefined ? { metadata: nextMetadata } : {}),
    };

    nextNodes[newNodeId] = remappedNode;
    if (!subNodeIdSets[targetSubId]) {
      subNodeIdSets[targetSubId] = new Set<string>();
    }
    subNodeIdSets[targetSubId].add(newNodeId);
  }

  // Sync remapped nodeIds back onto each subcanvas
  for (const [subId, idSet] of Object.entries(subNodeIdSets)) {
    if (nextSubcanvases[subId]) {
      nextSubcanvases[subId] = {
        ...nextSubcanvases[subId],
        nodeIds: Array.from(idSet),
      };
    }
  }

  // 4. Remap edges
  const remapEndpoint = (id: string | undefined): string | undefined => {
    if (!id) return id;
    return sourceNodeIds.has(id) ? remapId(id) : id;
  };

  for (const [oldEdgeId, edge] of Object.entries(sourceEdges)) {
    const newEdgeId = remapId(oldEdgeId);
    const newSubId =
      edge.subcanvasId && sourceSubIds.has(edge.subcanvasId)
        ? remapId(edge.subcanvasId)
        : containerSubId;

    nextEdges[newEdgeId] = {
      ...edge,
      id: newEdgeId,
      sourceNodeId: remapEndpoint(edge.sourceNodeId),
      targetNodeId: remapEndpoint(edge.targetNodeId),
      fromNodeId: remapEndpoint(edge.fromNodeId),
      toNodeId: remapEndpoint(edge.toNodeId),
      subcanvasId: newSubId,
    };
  }

  // 5. Remap stacks
  for (const [oldStackId, stack] of Object.entries(sourceStacks)) {
    const newStackId = remapId(oldStackId);
    nextStacks[newStackId] = {
      ...stack,
      id: newStackId,
      nodeIds: stack.nodeIds.filter((nId) => sourceNodeIds.has(nId)).map(remapId),
    };
  }

  // 6. Remap vault items
  for (const item of sourceVault) {
    const newItemId = remapId(item.id);
    const newSubId =
      item.subcanvasId && sourceSubIds.has(item.subcanvasId)
        ? remapId(item.subcanvasId)
        : undefined;
    let newSymbolicTargetId = item.symbolicTargetId;
    if (item.isSymbolicLink && item.symbolicTargetId && sourceNodeIds.has(item.symbolicTargetId)) {
      newSymbolicTargetId = remapId(item.symbolicTargetId);
    }

    const explicitChildSubId =
      typeof item.metadata?.childSubcanvasId === 'string'
        ? item.metadata.childSubcanvasId
        : undefined;
    const matchedChildSubId = [
      explicitChildSubId,
      `subcanvas-${item.id}`,
      `subcanvas-for-${item.id}`,
    ].find((cand): cand is string => Boolean(cand && sourceSubIds.has(cand)));

    const nextItemMeta = matchedChildSubId
      ? { ...(item.metadata ?? {}), childSubcanvasId: remapId(matchedChildSubId) }
      : item.metadata;

    nextVault.push({
      ...item,
      id: newItemId,
      subcanvasId: newSubId,
      stackId: undefined,
      ...(newSymbolicTargetId !== undefined ? { symbolicTargetId: newSymbolicTargetId } : {}),
      ...(nextItemMeta !== undefined ? { metadata: nextItemMeta } : {}),
    });
  }

  // 7. Compute non-overlapping Bounding Box coordinate on the cloud root canvas
  const cloudRootNodes = Object.values(cloudState.nodes ?? {}).filter(
    (n) => (n.subcanvasId ?? null) === null
  );

  let safeX = 120;
  let safeY = 120;
  if (cloudRootNodes.length > 0) {
    const maxRight = Math.max(
      ...cloudRootNodes.map(
        (n) =>
          (Number.isFinite(n.x) ? n.x : 0) +
          (Number.isFinite(n.width) && n.width > 0 ? n.width : 260)
      )
    );
    const minTop = Math.min(...cloudRootNodes.map((n) => (Number.isFinite(n.y) ? n.y : 0)));
    safeX = maxRight + 120;
    safeY = minTop;
  }

  const importedNodeCount = Object.keys(sourceNodes).length;
  const portalNodeId = `portal-${tag}`;
  const vaultNotice =
    sourceVault.length > 0 ? ` (창고 블럭 ${sourceVault.length}개도 함께 보관됨)` : '';

  const portalNode: AtollNode = {
    id: portalNodeId,
    type: 'memo',
    x: safeX,
    y: safeY,
    width: 280,
    height: 148,
    title: `📦 ${containerTitle}`,
    content: `총 ${importedNodeCount}개의 블럭이 안전하게 격리 보관되어 있습니다.${vaultNotice}\n더블클릭하여 공간으로 들어가거나 심볼릭 링크로 꺼내 쓰세요.`,
    subcanvasId: undefined,
    metadata: {
      childSubcanvasId: containerSubId,
      isImportedPortal: true,
      mergeMode: options.mode,
      importedAt: now,
    },
  };

  nextNodes[portalNodeId] = portalNode;

  const validCurrentSubId =
    cloudState.currentSubcanvasId && nextSubcanvases[cloudState.currentSubcanvasId]
      ? cloudState.currentSubcanvasId
      : null;

  const mergedState: AtollState = {
    currentSubcanvasId: validCurrentSubId,
    nodes: nextNodes,
    edges: nextEdges,
    stacks: nextStacks,
    vault: nextVault,
    viewport: cloudState.viewport ?? { x: 0, y: 0, zoom: 1 },
    subcanvases: nextSubcanvases,
  };

  // Check Firestore 900KB guardrail including envelope metadata overhead
  const estimatedBytes = estimatePayloadBytes({
    schemaVersion: 1,
    revision: 1,
    updatedAt: now,
    lastUpdatedByDeviceId: 'size-check',
    contentHash: 'fnv1a_00000000_00000000_0',
    state: mergedState,
  });

  if (estimatedBytes > MAX_SAFE_DOC_BYTES) {
    return {
      status: 'oversize',
      cloudState,
      backupState: incomingState,
      backupJson: JSON.stringify(sanitizeForFirestore(incomingState), null, 2),
      estimatedBytes,
    };
  }

  return {
    status: 'merged',
    mergedState,
    portalNodeId,
    containerSubcanvasId: containerSubId,
    importedNodeCount,
    estimatedBytes,
  };
}

/**
 * Triggers a client-side JSON file download for local/conflict emergency backups.
 */
export function downloadStateBackupJson(
  stateOrJson: AtollState | string,
  filenamePrefix: string = 'atoll-backup'
): boolean {
  if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
    return false;
  }

  try {
    const json =
      typeof stateOrJson === 'string'
        ? stateOrJson
        : JSON.stringify(sanitizeForFirestore(stateOrJson), null, 2);

    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
      d.getDate()
    ).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(
      d.getMinutes()
    ).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`;

    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filenamePrefix}-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch (err) {
    console.error('[portalMerger] Failed to trigger backup JSON download:', err);
    return false;
  }
}
