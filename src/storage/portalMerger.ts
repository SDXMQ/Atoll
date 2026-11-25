import {
  AtollEdge,
  AtollNode,
  AtollState,
  CompoundStack,
  Subcanvas,
} from '../state/types';
import {
  MAX_SAFE_DOC_BYTES,
  estimatePayloadBytes,
  isNonEmptyAtollState,
  sanitizeForFirestore,
} from './contentHash';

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
 * Merges a pre-login guest workspace (`guestState`) into an existing `cloudState`
 * inside an isolated root subcanvas + portal node placed in non-overlapping free space.
 */
export function mergeGuestIntoCloudPortal(
  cloudState: AtollState,
  guestState: AtollState,
  options?: {
    title?: string;
    now?: number;
  }
): PortalMergeResult {
  const now = options?.now ?? Date.now();

  if (!isNonEmptyAtollState(guestState)) {
    return {
      status: 'no-diff',
      mergedState: cloudState,
    };
  }

  const tag = `mig_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const remapId = (oldId: string): string => `${tag}_${oldId}`;

  const containerSubId = `subcanvas-${tag}-root`;
  const containerTitle =
    options?.title?.trim() || `가져온 생각 조각 (${formatDateBadge(now)})`;

  const sourceNodes = guestState.nodes ?? {};
  const sourceEdges = guestState.edges ?? {};
  const sourceStacks = guestState.stacks ?? {};
  const sourceSubs = guestState.subcanvases ?? {};
  const sourceVault = Array.isArray(guestState.vault) ? guestState.vault : [];

  const sourceNodeIds = new Set(Object.keys(sourceNodes));
  const sourceSubIds = new Set(Object.keys(sourceSubs));
  const sourceStackIds = new Set(Object.keys(sourceStacks));

  const nextNodes: Record<string, AtollNode> = { ...(cloudState.nodes ?? {}) };
  const nextEdges: Record<string, AtollEdge> = { ...(cloudState.edges ?? {}) };
  const nextStacks: Record<string, CompoundStack> = { ...(cloudState.stacks ?? {}) };
  const nextSubcanvases: Record<string, Subcanvas> = { ...(cloudState.subcanvases ?? {}) };
  const nextVault: AtollNode[] = [...(cloudState.vault ?? [])];

  // 1. Register the isolation container subcanvas directly under root
  nextSubcanvases[containerSubId] = {
    id: containerSubId,
    parentSubcanvasId: null,
    title: containerTitle,
    nodeIds: [],
  };

  // 2. Remap all guest subcanvases and re-parent top-level ones under containerSubId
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

  // 3. Remap all guest nodes and deep references (symbolicTargetId, childSubcanvasId, stackId)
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

    nextNodes[newNodeId] = {
      ...node,
      id: newNodeId,
      subcanvasId: targetSubId,
      parentSubcanvasId: newParentSubId,
      ...(newStackId !== undefined ? { stackId: newStackId } : { stackId: undefined }),
      ...(newSymbolicTargetId !== undefined ? { symbolicTargetId: newSymbolicTargetId } : {}),
      ...(nextMetadata !== undefined ? { metadata: nextMetadata } : {}),
    };

    if (!subNodeIdSets[targetSubId]) {
      subNodeIdSets[targetSubId] = new Set<string>();
    }
    subNodeIdSets[targetSubId].add(newNodeId);
  }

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

  nextNodes[portalNodeId] = {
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
      importedAt: now,
    },
  };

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
      backupState: guestState,
      backupJson: JSON.stringify(sanitizeForFirestore(guestState), null, 2),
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
 * Triggers a client-side JSON file download for emergency backups.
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
