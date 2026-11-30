import {
  AtollEdge,
  AtollNode,
  AtollState,
  CompoundStack,
  Subcanvas,
} from '../state/types';
import {
  MAX_WORKSPACE_BYTES,
  canonicalStringify,
  computeContentHash,
  estimatePayloadBytes,
  isNodeContentEqual,
  isNonEmptyAtollState,
  sanitizeForFirestore,
} from './contentHash';

const MIG_TAG_REGEX = /mig_[a-z0-9]+_[a-z0-9]+/g;
const MIG_ROOT_SUBCANVAS_REGEX = /^subcanvas-mig_[a-z0-9]+_[a-z0-9]+-root$/;
const MIG_ROOT_SUBCANVAS_SUFFIX_REGEX = /subcanvas-mig_[a-z0-9]+_[a-z0-9]+-root$/;

function extractMigTags(id: string): string[] {
  return id.match(MIG_TAG_REGEX) ?? [];
}

function countMigSegments(id: string): number {
  return (id.match(/mig_/g) ?? []).length;
}

function hasAnyKnownMigTag(id: string, knownTags: Set<string>): boolean {
  if (knownTags.size === 0) return false;
  for (const tag of extractMigTags(id)) {
    if (knownTags.has(tag)) return true;
  }
  return false;
}

function collectMigTagsFromState(state: AtollState): Set<string> {
  const tags = new Set<string>();
  const addFromId = (id: string | undefined | null) => {
    if (!id) return;
    for (const tag of extractMigTags(id)) {
      tags.add(tag);
    }
  };

  for (const [id, node] of Object.entries(state.nodes ?? {})) {
    addFromId(id);
    addFromId(node.subcanvasId);
    if (typeof node.metadata?.childSubcanvasId === 'string') {
      addFromId(node.metadata.childSubcanvasId);
    }
  }
  for (const id of Object.keys(state.subcanvases ?? {})) {
    addFromId(id);
  }
  for (const id of Object.keys(state.edges ?? {})) {
    addFromId(id);
  }
  for (const id of Object.keys(state.stacks ?? {})) {
    addFromId(id);
  }
  for (const item of state.vault ?? []) {
    addFromId(item.id);
    addFromId(item.subcanvasId);
    if (typeof item.metadata?.childSubcanvasId === 'string') {
      addFromId(item.metadata.childSubcanvasId);
    }
  }
  return tags;
}

function isEdgeEqual(a: AtollEdge, b: AtollEdge): boolean {
  const normalize = (e: AtollEdge) => ({
    id: e.id,
    sourceNodeId: e.sourceNodeId ?? e.fromNodeId ?? '',
    targetNodeId: e.targetNodeId ?? e.toNodeId ?? '',
    sourcePort: e.sourcePort ?? e.fromPort ?? null,
    targetPort: e.targetPort ?? e.toPort ?? null,
    subcanvasId: e.subcanvasId ?? null,
  });
  return canonicalStringify(normalize(a)) === canonicalStringify(normalize(b));
}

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
    maxBytes?: number;
  }
): PortalMergeResult {
  const now = options?.now ?? Date.now();
  const maxBytes = options?.maxBytes ?? MAX_WORKSPACE_BYTES;

  if (!isNonEmptyAtollState(guestState)) {
    return {
      status: 'no-diff',
      mergedState: cloudState,
    };
  }

  if (computeContentHash(cloudState) === computeContentHash(guestState)) {
    return {
      status: 'no-diff',
      mergedState: cloudState,
    };
  }

  const rawNodes = guestState.nodes ?? {};
  const rawEdges = guestState.edges ?? {};
  const rawStacks = guestState.stacks ?? {};
  const rawSubs = guestState.subcanvases ?? {};
  const rawVault = Array.isArray(guestState.vault) ? guestState.vault : [];

  const cloudNodes = cloudState.nodes ?? {};
  const cloudEdges = cloudState.edges ?? {};
  const cloudSubs = cloudState.subcanvases ?? {};
  const cloudVaultById: Record<string, AtollNode> = {};
  for (const item of cloudState.vault ?? []) {
    cloudVaultById[item.id] = item;
  }
  const cloudMigTags = collectMigTagsFromState(cloudState);

  // Identify subcanvases that are already in cloud or are nested recursive portal clones
  const excludedSubIds = new Set<string>();
  for (const [subId, sub] of Object.entries(rawSubs)) {
    if (
      hasAnyKnownMigTag(subId, cloudMigTags) ||
      countMigSegments(subId) >= 2 ||
      (MIG_ROOT_SUBCANVAS_SUFFIX_REGEX.test(subId) && Boolean(sub.parentSubcanvasId))
    ) {
      excludedSubIds.add(subId);
    }
  }

  for (const [nodeId, node] of Object.entries(rawNodes)) {
    if (node.metadata?.isImportedPortal !== true) continue;
    const childSubId =
      typeof node.metadata?.childSubcanvasId === 'string'
        ? node.metadata.childSubcanvasId
        : undefined;
    const isAlreadyImportedPortal =
      Boolean(cloudNodes[nodeId]) ||
      hasAnyKnownMigTag(nodeId, cloudMigTags) ||
      countMigSegments(nodeId) >= 2 ||
      Boolean(
        childSubId &&
          (cloudSubs[childSubId] ||
            hasAnyKnownMigTag(childSubId, cloudMigTags) ||
            countMigSegments(childSubId) >= 2)
      );
    if (isAlreadyImportedPortal && childSubId) {
      excludedSubIds.add(childSubId);
    }
  }

  let subChanged = true;
  while (subChanged) {
    subChanged = false;
    for (const [subId, sub] of Object.entries(rawSubs)) {
      if (
        !excludedSubIds.has(subId) &&
        sub.parentSubcanvasId &&
        excludedSubIds.has(sub.parentSubcanvasId)
      ) {
        excludedSubIds.add(subId);
        subChanged = true;
      }
    }
  }

  // Filter guest nodes: keep only genuine guest additions/modifications
  const sourceNodes: Record<string, AtollNode> = {};
  for (const [nodeId, node] of Object.entries(rawNodes)) {
    if (node.subcanvasId && excludedSubIds.has(node.subcanvasId)) {
      continue;
    }
    if (hasAnyKnownMigTag(nodeId, cloudMigTags) || countMigSegments(nodeId) >= 2) {
      continue;
    }
    if (
      node.metadata?.isImportedPortal === true &&
      typeof node.metadata?.childSubcanvasId === 'string' &&
      excludedSubIds.has(node.metadata.childSubcanvasId)
    ) {
      continue;
    }
    if (
      cloudNodes[nodeId] &&
      isNodeContentEqual(node, cloudNodes[nodeId], { ignorePosition: true })
    ) {
      continue;
    }
    sourceNodes[nodeId] = node;
  }

  // Filter guest vault items
  const sourceVault: AtollNode[] = [];
  for (const item of rawVault) {
    if (hasAnyKnownMigTag(item.id, cloudMigTags) || countMigSegments(item.id) >= 2) {
      continue;
    }
    if (
      cloudVaultById[item.id] &&
      isNodeContentEqual(item, cloudVaultById[item.id], { ignorePosition: true })
    ) {
      continue;
    }
    sourceVault.push(item);
  }

  // Collect subcanvases actively referenced by remaining guest nodes or vault items
  const referencedSubIds = new Set<string>();
  const markSubAndAncestors = (subId: string | null | undefined) => {
    let cursor: string | null | undefined = subId;
    const seen = new Set<string>();
    while (cursor && rawSubs[cursor] && !excludedSubIds.has(cursor) && !seen.has(cursor)) {
      seen.add(cursor);
      referencedSubIds.add(cursor);
      cursor = rawSubs[cursor].parentSubcanvasId;
    }
  };

  for (const node of Object.values(sourceNodes)) {
    markSubAndAncestors(node.subcanvasId);
    const explicitChild =
      typeof node.metadata?.childSubcanvasId === 'string'
        ? node.metadata.childSubcanvasId
        : undefined;
    markSubAndAncestors(explicitChild);
    markSubAndAncestors(`subcanvas-${node.id}`);
    markSubAndAncestors(`subcanvas-for-${node.id}`);
  }
  for (const item of sourceVault) {
    markSubAndAncestors(item.subcanvasId);
    const explicitChild =
      typeof item.metadata?.childSubcanvasId === 'string'
        ? item.metadata.childSubcanvasId
        : undefined;
    markSubAndAncestors(explicitChild);
    markSubAndAncestors(`subcanvas-${item.id}`);
    markSubAndAncestors(`subcanvas-for-${item.id}`);
  }

  // Filter guest subcanvases
  const sourceSubs: Record<string, Subcanvas> = {};
  for (const [subId, sub] of Object.entries(rawSubs)) {
    if (excludedSubIds.has(subId)) {
      continue;
    }
    if (cloudSubs[subId] && cloudSubs[subId].title === sub.title && !referencedSubIds.has(subId)) {
      continue;
    }
    sourceSubs[subId] = sub;
  }

  if (
    Object.keys(sourceNodes).length === 0 &&
    sourceVault.length === 0 &&
    Object.keys(sourceSubs).length === 0
  ) {
    return {
      status: 'no-diff',
      mergedState: cloudState,
    };
  }

  // Filter guest edges
  const sourceEdges: Record<string, AtollEdge> = {};
  for (const [edgeId, edge] of Object.entries(rawEdges)) {
    if (edge.subcanvasId && excludedSubIds.has(edge.subcanvasId)) {
      continue;
    }
    if (cloudEdges[edgeId] && isEdgeEqual(edge, cloudEdges[edgeId])) {
      continue;
    }
    const src = edge.sourceNodeId ?? edge.fromNodeId ?? '';
    const tgt = edge.targetNodeId ?? edge.toNodeId ?? '';
    const srcValid = Boolean(sourceNodes[src] || cloudNodes[src]);
    const tgtValid = Boolean(sourceNodes[tgt] || cloudNodes[tgt]);
    if (!srcValid || !tgtValid) {
      continue;
    }
    sourceEdges[edgeId] = edge;
  }

  // Filter guest stacks
  const sourceStacks: Record<string, CompoundStack> = {};
  for (const [stackId, stack] of Object.entries(rawStacks)) {
    const validIds = stack.nodeIds.filter((nId) => Boolean(sourceNodes[nId]));
    if (validIds.length >= 2) {
      sourceStacks[stackId] = { ...stack, nodeIds: validIds };
    }
  }

  const tag = `mig_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const remapId = (oldId: string): string => `${tag}_${oldId}`;

  const containerSubId = `subcanvas-${tag}-root`;
  const containerTitle =
    options?.title?.trim() || `가져온 생각 조각 (${formatDateBadge(now)})`;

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

  if (estimatedBytes > maxBytes) {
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

export interface PortalCleanupResult {
  cleanedState: AtollState;
  removedNodes: number;
  removedSubcanvases: number;
  changed: boolean;
}

/**
 * Cleans up recursively cloned nested `mig_*` portals and orphaned subcanvases
 * belonging to already-deleted guest-import portal nodes while preserving active portals,
 * regular user subcanvases, and any surviving external symbolic links.
 */
export function deduplicateRecursivePortals(state: AtollState): PortalCleanupResult {
  const nodes = state.nodes ?? {};
  const edges = state.edges ?? {};
  const stacks = state.stacks ?? {};
  const subs = state.subcanvases ?? {};
  const vault = Array.isArray(state.vault) ? state.vault : [];

  const removedSubIds = new Set<string>();

  // Step A: Mark nested recursive migration subcanvases
  for (const [subId, sub] of Object.entries(subs)) {
    if (
      countMigSegments(subId) >= 2 ||
      (MIG_ROOT_SUBCANVAS_SUFFIX_REGEX.test(subId) && Boolean(sub.parentSubcanvasId))
    ) {
      removedSubIds.add(subId);
    }
  }

  const propagateDescendantSubs = () => {
    let changed = true;
    while (changed) {
      changed = false;
      for (const [subId, sub] of Object.entries(subs)) {
        if (
          !removedSubIds.has(subId) &&
          sub.parentSubcanvasId &&
          removedSubIds.has(sub.parentSubcanvasId)
        ) {
          removedSubIds.add(subId);
          changed = true;
        }
      }
    }
  };
  propagateDescendantSubs();

  // Step B: Mark orphaned subcanvases of already-deleted guest-import portals
  const activeChildSubRefs = new Set<string>();
  for (const [nodeId, node] of Object.entries(nodes)) {
    if (countMigSegments(nodeId) >= 2) continue;
    if (node.subcanvasId && removedSubIds.has(node.subcanvasId)) continue;
    if (typeof node.metadata?.childSubcanvasId === 'string') {
      activeChildSubRefs.add(node.metadata.childSubcanvasId);
    }
  }
  for (const item of vault) {
    if (typeof item.metadata?.childSubcanvasId === 'string') {
      activeChildSubRefs.add(item.metadata.childSubcanvasId);
    }
  }

  const currentAncestorSubIds = new Set<string>();
  let cursor = state.currentSubcanvasId;
  const visitedCursor = new Set<string>();
  while (cursor && subs[cursor] && !visitedCursor.has(cursor)) {
    visitedCursor.add(cursor);
    currentAncestorSubIds.add(cursor);
    cursor = subs[cursor].parentSubcanvasId ?? null;
  }

  for (const subId of Object.keys(subs)) {
    if (
      MIG_ROOT_SUBCANVAS_REGEX.test(subId) &&
      !activeChildSubRefs.has(subId) &&
      !currentAncestorSubIds.has(subId)
    ) {
      removedSubIds.add(subId);
    }
  }
  propagateDescendantSubs();

  // Step C: Collect all nodes belonging to removed subtrees or nested clones
  const removedNodeIds = new Set<string>();
  for (const [nodeId, node] of Object.entries(nodes)) {
    if (countMigSegments(nodeId) >= 2) {
      removedNodeIds.add(nodeId);
      continue;
    }
    if (node.subcanvasId && removedSubIds.has(node.subcanvasId)) {
      removedNodeIds.add(nodeId);
      continue;
    }
    if (
      node.metadata?.isImportedPortal === true &&
      typeof node.metadata?.childSubcanvasId === 'string' &&
      removedSubIds.has(node.metadata.childSubcanvasId)
    ) {
      removedNodeIds.add(nodeId);
    }
  }

  if (removedNodeIds.size === 0 && removedSubIds.size === 0) {
    return {
      cleanedState: state,
      removedNodes: 0,
      removedSubcanvases: 0,
      changed: false,
    };
  }

  // Step D: Rebuild cleaned state, promoting any surviving external symbolic links
  const nextNodes: Record<string, AtollNode> = {};
  for (const [nodeId, node] of Object.entries(nodes)) {
    if (removedNodeIds.has(nodeId)) {
      continue;
    }
    let nextNode = node;
    if (
      node.isSymbolicLink &&
      node.symbolicTargetId &&
      removedNodeIds.has(node.symbolicTargetId)
    ) {
      const target = nodes[node.symbolicTargetId];
      const mergedMetadata =
        target?.metadata || node.metadata
          ? { ...(node.metadata ?? {}), ...(target?.metadata ?? {}) }
          : undefined;
      if (
        mergedMetadata &&
        typeof mergedMetadata.childSubcanvasId === 'string' &&
        removedSubIds.has(mergedMetadata.childSubcanvasId)
      ) {
        delete mergedMetadata.childSubcanvasId;
      }
      nextNode = {
        ...node,
        title: target?.title !== undefined ? target.title : node.title,
        content: target?.content !== undefined ? target.content : node.content,
        metadata: mergedMetadata,
        isSymbolicLink: false,
        symbolicTargetId: undefined,
      };
    } else if (
      typeof node.metadata?.childSubcanvasId === 'string' &&
      removedSubIds.has(node.metadata.childSubcanvasId)
    ) {
      const nextMeta = { ...node.metadata };
      delete nextMeta.childSubcanvasId;
      nextNode = {
        ...node,
        metadata: nextMeta,
      };
    }
    nextNodes[nodeId] = nextNode;
  }

  const nextEdges: Record<string, AtollEdge> = {};
  for (const [edgeId, edge] of Object.entries(edges)) {
    if (edge.subcanvasId && removedSubIds.has(edge.subcanvasId)) {
      continue;
    }
    const src = edge.sourceNodeId ?? edge.fromNodeId;
    const tgt = edge.targetNodeId ?? edge.toNodeId;
    if ((src && removedNodeIds.has(src)) || (tgt && removedNodeIds.has(tgt))) {
      continue;
    }
    nextEdges[edgeId] = edge;
  }

  const nextStacks: Record<string, CompoundStack> = {};
  for (const [stackId, stack] of Object.entries(stacks)) {
    const validIds = stack.nodeIds.filter((nId) => Boolean(nextNodes[nId]));
    if (validIds.length >= 2) {
      nextStacks[stackId] = { ...stack, nodeIds: validIds };
    } else if (validIds.length === 1 && nextNodes[validIds[0]]) {
      nextNodes[validIds[0]] = {
        ...nextNodes[validIds[0]],
        stackId: undefined,
      };
    }
  }

  const nextSubcanvases: Record<string, Subcanvas> = {};
  for (const [subId, sub] of Object.entries(subs)) {
    if (removedSubIds.has(subId)) {
      continue;
    }
    const parentSubcanvasId =
      sub.parentSubcanvasId && !removedSubIds.has(sub.parentSubcanvasId)
        ? sub.parentSubcanvasId
        : null;
    nextSubcanvases[subId] = {
      ...sub,
      parentSubcanvasId,
      nodeIds: (sub.nodeIds ?? []).filter((nId) => Boolean(nextNodes[nId])),
    };
  }

  const nextCurrentSubId =
    state.currentSubcanvasId && nextSubcanvases[state.currentSubcanvasId]
      ? state.currentSubcanvasId
      : null;

  return {
    cleanedState: {
      currentSubcanvasId: nextCurrentSubId,
      nodes: nextNodes,
      edges: nextEdges,
      stacks: nextStacks,
      vault,
      viewport: state.viewport ?? { x: 0, y: 0, zoom: 1 },
      subcanvases: nextSubcanvases,
    },
    removedNodes: removedNodeIds.size,
    removedSubcanvases: removedSubIds.size,
    changed: true,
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
