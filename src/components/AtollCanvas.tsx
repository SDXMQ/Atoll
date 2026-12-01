import { useState, useCallback, useEffect, useRef } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  Node,
  NodeChange,
  Edge,
  Connection,
  ConnectionMode,
  BackgroundVariant,
  ReactFlowInstance,
  Viewport,
  ViewportPortal,
} from '@xyflow/react';
import {
  defaultStorageManager,
  useAtollStore,
  useAtollStoreInstance,
} from '../hooks/useAtollStore';
import { usePrefersDarkMode, usePrefersReducedMotion } from '../hooks/useAccessibilityPrefs';
import { CustomNode } from './CustomNode';
import { RemovableEdge } from './RemovableEdge';
import {
  calculate4WayCenterSnap,
  areRectsDocked,
  reflowDockedCluster,
  rerouteEdgesOnDock,
  Rect,
} from '../math/docking';
import { AtollNode, PortPosition } from '../state/types';
import { getActiveResizingNodeId, setGlobalFlowInstance } from '../utils/canvasViewport';
import { generateId } from '../utils/id';
import {
  Archive,
  Code2,
  Copy,
  FolderOpen,
  Lightbulb,
  Link as LinkIcon,
  Map as MapIcon,
  Maximize2,
  Search,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

const nodeTypes = {
  default: CustomNode,
  memo: CustomNode,
  code: CustomNode,
  preview: CustomNode,
  card: CustomNode,
  image: CustomNode,
  video: CustomNode,
  pdf: CustomNode,
};

const edgeTypes = {
  default: RemovableEdge,
  smoothstep: RemovableEdge,
};

export interface AtollCanvasProps {
  isMiniMapOpen?: boolean;
  onMiniMapOpenChange?: (open: boolean) => void;
  onOpenQuickCapture?: () => void;
}

type CanvasContextMenuState =
  | { kind: 'pane'; clientX: number; clientY: number }
  | { kind: 'node'; clientX: number; clientY: number; nodeId: string }
  | { kind: 'edge'; clientX: number; clientY: number; edgeId: string };

function getNodeRect(node: Node): Rect {
  let domWidth: number | undefined;
  let domHeight: number | undefined;

  if (typeof document !== 'undefined') {
    const nodeEl = document.querySelector(`.react-flow__node[data-id="${node.id}"]`) as HTMLElement | null;
    if (nodeEl) {
      const card = (nodeEl.querySelector('.group') as HTMLElement | null) || nodeEl;
      domWidth = card.offsetWidth;
      domHeight = card.offsetHeight;
    }
  }

  const nodeData = node.data as Partial<AtollNode> | undefined;
  return {
    x: node.position.x,
    y: node.position.y,
    width: domWidth || node.measured?.width || nodeData?.width || 260,
    height: domHeight || node.measured?.height || nodeData?.height || 90,
  };
}

export function AtollCanvas({
  isMiniMapOpen: controlledMiniMapOpen,
  onMiniMapOpenChange,
  onOpenQuickCapture,
}: AtollCanvasProps = {}) {
  const store = useAtollStore();
  const storeInstance = useAtollStoreInstance();
  const prefersReducedMotion = usePrefersReducedMotion();
  const prefersDarkMode = usePrefersDarkMode();
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  // Controlled/uncontrolled MiniMap visibility (top navbar controls it in App.tsx)
  const [internalMiniMapOpen, setInternalMiniMapOpen] = useState(false);
  const isMiniMapControlled = controlledMiniMapOpen !== undefined;
  const isMiniMapOpen = isMiniMapControlled ? controlledMiniMapOpen : internalMiniMapOpen;
  const setMiniMapOpen = (next: boolean) => {
    if (!isMiniMapControlled) {
      setInternalMiniMapOpen(next);
    }
    onMiniMapOpenChange?.(next);
  };

  // Context menu state (Right-click / Touch-and-hold)
  const [contextMenu, setContextMenu] = useState<CanvasContextMenuState | null>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);

  // Viewport caching per subcanvas to preserve viewpoint upon return
  const reactFlowInstance = useRef<ReactFlowInstance | null>(null);
  const viewportCache = useRef<Record<string, Viewport>>((() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('atoll_viewport_cache');
        if (raw) return JSON.parse(raw);
      } catch {}
    }
    return {};
  })());
  const prevSubcanvasId = useRef<string | null>(null);

  // Cluster drag vs Alt modifier snap disconnect drag tracking
  const isClusterDrag = useRef(true);
  const dragStartPos = useRef<{ x: number; y: number } | null>(null);
  const clusterNodes = useRef<Map<string, { x: number; y: number }>>(new Map());
  const initialDockedPartners = useRef<Set<string>>(new Set());
  const nodeDimensionsRef = useRef<Map<string, { width: number; height: number }>>(new Map());
  const isDraggingRef = useRef<boolean>(false);

  const [snapPreview, setSnapPreview] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
    targetNodeId: string;
    sourceHandle?: PortPosition;
    targetHandle?: PortPosition;
  } | null>(null);

  // Clean up globalFlowInstance and drag protection when unmounted
  useEffect(() => {
    return () => {
      setGlobalFlowInstance(null);
      defaultStorageManager.setDraggingNodes([]);
    };
  }, []);

  // Dismiss context menu on outside click, Escape, or window resize
  useEffect(() => {
    if (!contextMenu) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as HTMLElement | null)) {
        setContextMenu(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setContextMenu(null);
      }
    };
    const handleResize = () => setContextMenu(null);

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [contextMenu]);

  // Sync from AtollStore to React Flow with Viewport caching per subcanvas
  useEffect(() => {
    const currentSubcanvasId = store.currentSubcanvasId ?? null;
    const currentKey = currentSubcanvasId ?? '__root__';
    const prevKey = prevSubcanvasId.current;
    const isSubcanvasChanged = prevKey !== currentKey;

    if (reactFlowInstance.current && prevKey !== null && isSubcanvasChanged) {
      viewportCache.current[prevKey] = reactFlowInstance.current.getViewport();
    }
    if (isSubcanvasChanged) {
      nodeDimensionsRef.current.clear();
    }
    prevSubcanvasId.current = currentKey;

    const flowNodes: Node[] = Object.values(store.nodes)
      .filter((n) => (n.subcanvasId ?? null) === currentSubcanvasId)
      .map((n) => ({
        id: n.id,
        position: { x: n.x, y: n.y },
        data: { ...n },
        type: n.type || 'default',
      }));

    const activeNodeIds = new Set(flowNodes.map((n) => n.id));
    for (const cachedId of nodeDimensionsRef.current.keys()) {
      if (!activeNodeIds.has(cachedId)) {
        nodeDimensionsRef.current.delete(cachedId);
      }
    }

    const flowEdges: Edge[] = Object.values(store.edges)
      .filter((e) => (e.subcanvasId ?? null) === currentSubcanvasId)
      .map((e) => ({
        id: e.id,
        source: e.sourceNodeId || e.fromNodeId || '',
        target: e.targetNodeId || e.toNodeId || '',
        sourceHandle: e.sourcePort || e.fromPort,
        targetHandle: e.targetPort || e.toPort,
        type: 'default',
        animated: false,
        style: {
          stroke: 'var(--edge-stroke)',
          strokeWidth: 2,
          opacity: 0.9,
        },
      }));

    setNodes(flowNodes);
    setEdges(flowEdges);

    let timer: ReturnType<typeof setTimeout> | null = null;
    const transitionDuration = prefersReducedMotion ? 0 : 150;
    const fitDuration = prefersReducedMotion ? 0 : 200;

    if (isSubcanvasChanged && reactFlowInstance.current) {
      const cached = viewportCache.current[currentKey];
      if (cached) {
        reactFlowInstance.current.setViewport(cached, { duration: transitionDuration });
      } else if (flowNodes.length > 0) {
        timer = setTimeout(() => {
          reactFlowInstance.current?.fitView({ padding: 0.25, duration: fitDuration });
        }, 50);
      } else {
        reactFlowInstance.current.setViewport({ x: 0, y: 0, zoom: 1 }, { duration: transitionDuration });
      }
    }

    return () => {
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, [store, setNodes, setEdges, prefersReducedMotion]);

  // Reflow docked neighbor blocks fluidly whenever a block's rendered dimensions change
  const handleNodesChange = useCallback(
    (changes: NodeChange[]) => {
      onNodesChange(changes);

      const dimensionUpdates: Record<
        string,
        { width: number; height: number; prevWidth: number; prevHeight: number }
      > = {};

      for (const change of changes) {
        if (change.type !== 'dimensions' || !change.dimensions) continue;
        const nextW = Math.round(change.dimensions.width);
        const nextH = Math.round(change.dimensions.height);
        if (!Number.isFinite(nextW) || !Number.isFinite(nextH) || nextW <= 0 || nextH <= 0) {
          continue;
        }

        const prev = nodeDimensionsRef.current.get(change.id);
        nodeDimensionsRef.current.set(change.id, { width: nextW, height: nextH });

        if (!prev) continue;
        if (Math.abs(nextW - prev.width) < 2 && Math.abs(nextH - prev.height) < 2) continue;
        if (isDraggingRef.current || getActiveResizingNodeId() === change.id) continue;

        dimensionUpdates[change.id] = {
          width: nextW,
          height: nextH,
          prevWidth: prev.width,
          prevHeight: prev.height,
        };
      }

      const changedIds = Object.keys(dimensionUpdates);
      if (changedIds.length === 0) return;

      const currentState = storeInstance.getState();
      const activeSubId = currentState.currentSubcanvasId ?? null;
      const activeNodes = Object.values(currentState.nodes).filter(
        (n) => (n.subcanvasId ?? null) === activeSubId
      );

      const geometryUpdates: Record<
        string,
        Partial<Pick<AtollNode, 'x' | 'y' | 'width' | 'height'>>
      > = {};

      for (const changedId of changedIds) {
        const target = currentState.nodes[changedId];
        if (!target || (target.subcanvasId ?? null) !== activeSubId) continue;

        const { width: nextW, height: nextH, prevWidth, prevHeight } = dimensionUpdates[changedId];
        const prevRects: Record<string, Rect> = {};

        for (const n of activeNodes) {
          const pendingPatch = geometryUpdates[n.id];
          const baseX = pendingPatch?.x ?? n.x;
          const baseY = pendingPatch?.y ?? n.y;
          if (n.id === changedId) {
            prevRects[n.id] = { x: baseX, y: baseY, width: prevWidth, height: prevHeight };
            continue;
          }

          let w = pendingPatch?.width ?? nodeDimensionsRef.current.get(n.id)?.width;
          let h = pendingPatch?.height ?? nodeDimensionsRef.current.get(n.id)?.height;
          if ((!w || !h) && typeof document !== 'undefined') {
            const el = document.querySelector(`.react-flow__node[data-id="${n.id}"]`) as HTMLElement | null;
            if (el) {
              const card = (el.querySelector('.group') as HTMLElement | null) || el;
              w = w || card.offsetWidth;
              h = h || card.offsetHeight;
            }
          }
          prevRects[n.id] = {
            x: baseX,
            y: baseY,
            width: w || n.width || 260,
            height: h || n.height || 90,
          };
        }

        const moved = reflowDockedCluster(
          changedId,
          prevRects,
          { x: prevRects[changedId].x, y: prevRects[changedId].y, width: nextW, height: nextH },
          6
        );

        if (Object.keys(moved).length > 0) {
          geometryUpdates[changedId] = {
            ...geometryUpdates[changedId],
            width: nextW,
            height: nextH,
          };
          for (const [mId, pos] of Object.entries(moved)) {
            geometryUpdates[mId] = {
              ...geometryUpdates[mId],
              x: pos.x,
              y: pos.y,
            };
          }
        }
      }

      if (Object.keys(geometryUpdates).length > 0) {
        storeInstance.updateNodeGeometrySilently?.(geometryUpdates);
      }
    },
    [onNodesChange, storeInstance]
  );

  // Track cluster drag vs Alt modifier snap disconnect drag on start
  const onNodeDragStart = useCallback(
    (event: any, draggedNode: Node) => {
      isDraggingRef.current = true;
      setContextMenu(null);
      const isModifierPressed = Boolean(event?.altKey);
      const shouldMoveCluster = !isModifierPressed;
      isClusterDrag.current = shouldMoveCluster;

      dragStartPos.current = { x: draggedNode.position.x, y: draggedNode.position.y };
      clusterNodes.current.clear();
      initialDockedPartners.current.clear();

      const currentNodes = nodes;
      const currNode = currentNodes.find((n) => n.id === draggedNode.id);
      if (currNode) {
        const currRect = getNodeRect(currNode);
        for (const other of currentNodes) {
          if (other.id === draggedNode.id) continue;
          const otherRect = getNodeRect(other);
          if (areRectsDocked(currRect, otherRect, 6)) {
            initialDockedPartners.current.add(other.id);
          }
        }
      }

      if (shouldMoveCluster) {
        const visited = new Set<string>([draggedNode.id]);
        const queue = [draggedNode.id];

        while (queue.length > 0) {
          const currId = queue.shift()!;
          const currentNode = currentNodes.find((n) => n.id === currId);
          if (!currentNode) continue;

          const currRect = getNodeRect(currentNode);

          for (const other of currentNodes) {
            if (visited.has(other.id)) continue;
            const otherRect = getNodeRect(other);

            if (areRectsDocked(currRect, otherRect, 6)) {
              visited.add(other.id);
              queue.push(other.id);
            }
          }
        }

        if (visited.size > 1) {
          for (const id of visited) {
            const n = currentNodes.find((node) => node.id === id);
            if (n) {
              clusterNodes.current.set(id, { x: n.position.x, y: n.position.y });
            }
          }
        }
      }

      defaultStorageManager.setDraggingNodes(
        clusterNodes.current.size > 0
          ? Array.from(clusterNodes.current.keys())
          : [draggedNode.id]
      );
    },
    [nodes]
  );

  // Synchronized Cluster Drag & Ghost Snap Preview calculation
  const onNodeDrag = useCallback(
    (_: any, draggedNode: Node) => {
      if (typeof window !== 'undefined') {
        (window as any).__atoll_last_drag_time = Date.now();
      }

      if (isClusterDrag.current && dragStartPos.current && clusterNodes.current.size > 1) {
        const dx = draggedNode.position.x - dragStartPos.current.x;
        const dy = draggedNode.position.y - dragStartPos.current.y;

        setNodes((nds) =>
          nds.map((n) => {
            if (n.id === draggedNode.id) return n;
            const init = clusterNodes.current.get(n.id);
            if (init) {
              return {
                ...n,
                position: { x: init.x + dx, y: init.y + dy },
              };
            }
            return n;
          })
        );
      }

      const dragRect = getNodeRect(draggedNode);
      const currentZoom = reactFlowInstance.current?.getViewport().zoom || 1;
      const dynamicThreshold = Math.max(16, 42 / currentZoom);

      let candidate: {
        x: number;
        y: number;
        width: number;
        height: number;
        targetNodeId: string;
        sourceHandle?: PortPosition;
        targetHandle?: PortPosition;
      } | null = null;
      let minDistanceSq = Infinity;

      for (const otherNode of nodes) {
        if (
          (isClusterDrag.current && clusterNodes.current.has(otherNode.id)) ||
          otherNode.id === draggedNode.id
        ) {
          continue;
        }

        if (!isClusterDrag.current && initialDockedPartners.current.has(otherNode.id)) {
          continue;
        }

        const targetRect = getNodeRect(otherNode);
        const snap = calculate4WayCenterSnap(dragRect, targetRect, dynamicThreshold);
        if (snap.isSnapped) {
          const dragCenterX = dragRect.x + dragRect.width / 2;
          const dragCenterY = dragRect.y + dragRect.height / 2;
          const targetCenterX = targetRect.x + targetRect.width / 2;
          const targetCenterY = targetRect.y + targetRect.height / 2;
          const distSq = (dragCenterX - targetCenterX) ** 2 + (dragCenterY - targetCenterY) ** 2;

          if (distSq < minDistanceSq) {
            minDistanceSq = distSq;

            let sourcePort: PortPosition = 'left';
            let targetPort: PortPosition = 'right';

            if (snap.side === 'right') {
              sourcePort = 'left';
              targetPort = 'right';
            } else if (snap.side === 'left') {
              sourcePort = 'right';
              targetPort = 'left';
            } else if (snap.side === 'bottom') {
              sourcePort = 'top';
              targetPort = 'bottom';
            } else if (snap.side === 'top') {
              sourcePort = 'bottom';
              targetPort = 'top';
            }

            candidate = {
              x: snap.snappedX,
              y: snap.snappedY,
              width: dragRect.width,
              height: dragRect.height,
              targetNodeId: otherNode.id,
              sourceHandle: sourcePort,
              targetHandle: targetPort,
            };
          }
        }
      }

      setSnapPreview(candidate);
    },
    [nodes, setNodes]
  );

  // Finalize Docking on Drop
  const onNodeDragStop = useCallback(
    (_: any, draggedNode: Node) => {
      let finalX = draggedNode.position.x;
      let finalY = draggedNode.position.y;

      if (snapPreview) {
        finalX = snapPreview.x;
        finalY = snapPreview.y;
      }

      const startPos = dragStartPos.current || {
        x: draggedNode.position.x,
        y: draggedNode.position.y,
      };
      const finalDx = finalX - startPos.x;
      const finalDy = finalY - startPos.y;

      storeInstance.batch(() => {
        if (snapPreview) {
          if (snapPreview.sourceHandle && snapPreview.targetHandle) {
            const allEdges = Object.values(store.edges);
            const { updatedEdges, removedEdgeIds, reroutedCount } = rerouteEdgesOnDock(allEdges, {
              draggedNodeId: draggedNode.id,
              draggedContactPort: snapPreview.sourceHandle,
              targetNodeId: snapPreview.targetNodeId,
              targetContactPort: snapPreview.targetHandle,
            });

            for (const edgeId of removedEdgeIds) {
              storeInstance.removeEdge(edgeId);
            }

            if (reroutedCount > 0) {
              for (const edge of updatedEdges) {
                storeInstance.addEdge(edge);
              }
            }
          }
        }

        if (isClusterDrag.current && clusterNodes.current.size > 1) {
          for (const [id, initPos] of clusterNodes.current.entries()) {
            const existing = store.nodes[id];
            if (existing) {
              storeInstance.addNode({
                ...existing,
                x: initPos.x + finalDx,
                y: initPos.y + finalDy,
              });
            }
          }
        } else {
          const existing = store.nodes[draggedNode.id];
          if (existing) {
            storeInstance.addNode({
              ...existing,
              x: finalX,
              y: finalY,
            });
          }
        }
      });

      setSnapPreview(null);

      const hasMoved = Math.abs(finalDx) > 5 || Math.abs(finalDy) > 5;
      if (typeof window !== 'undefined' && hasMoved) {
        (window as any).__atoll_last_drag_time = Date.now();
      }
      initialDockedPartners.current.clear();

      dragStartPos.current = null;
      clusterNodes.current.clear();
      isClusterDrag.current = true;
      isDraggingRef.current = false;
      defaultStorageManager.setDraggingNodes([]);
    },
    [snapPreview, store.nodes, store.edges, storeInstance]
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      storeInstance.addEdge({
        id: generateId('edge'),
        sourceNodeId: connection.source,
        sourcePort: connection.sourceHandle as any,
        targetNodeId: connection.target,
        targetPort: connection.targetHandle as any,
        subcanvasId: store.currentSubcanvasId ?? undefined,
      });
    },
    [storeInstance, store.currentSubcanvasId]
  );

  const onDelete = useCallback(
    ({ nodes: deletedNodes, edges: deletedEdges }: { nodes?: Node[]; edges?: Edge[] }) => {
      storeInstance.batch(() => {
        if (deletedNodes) {
          for (const n of deletedNodes) {
            storeInstance.removeNode(n.id);
          }
        }
        if (deletedEdges) {
          for (const e of deletedEdges) {
            storeInstance.removeEdge(e.id);
          }
        }
      });
    },
    [storeInstance]
  );

  // Context Menu Handlers (HIG Pointing devices & Gestures)
  const onPaneContextMenu = useCallback((event: MouseEvent | React.MouseEvent) => {
    event.preventDefault();
    setContextMenu({
      kind: 'pane',
      clientX: event.clientX,
      clientY: event.clientY,
    });
  }, []);

  const onNodeContextMenu = useCallback((event: React.MouseEvent, node: Node) => {
    event.preventDefault();
    setContextMenu({
      kind: 'node',
      clientX: event.clientX,
      clientY: event.clientY,
      nodeId: node.id,
    });
  }, []);

  const onEdgeContextMenu = useCallback((event: React.MouseEvent, edge: Edge) => {
    event.preventDefault();
    setContextMenu({
      kind: 'edge',
      clientX: event.clientX,
      clientY: event.clientY,
      edgeId: edge.id,
    });
  }, []);

  const handleCreateNodeAtContext = (type: 'memo' | 'code') => {
    if (!contextMenu || contextMenu.kind !== 'pane') return;
    const flowPos = reactFlowInstance.current?.screenToFlowPosition({
      x: contextMenu.clientX,
      y: contextMenu.clientY,
    }) ?? { x: 200, y: 160 };

    storeInstance.addNode({
      id: generateId('block'),
      type,
      x: Math.round(flowPos.x),
      y: Math.round(flowPos.y),
      width: type === 'code' ? 280 : 240,
      height: type === 'code' ? 268 : 120,
      title: type === 'memo' ? '새 메모' : 'JS 코드 샌드박스',
      content:
        type === 'code'
          ? `// 즉시 실행 가능한 JavaScript\nconst msg = "Hello Atoll!";\nconsole.log(msg);\nreturn msg;`
          : '',
      subcanvasId: store.currentSubcanvasId ?? undefined,
    });
    setContextMenu(null);
  };

  const handleContextOpenSubpage = (nodeId: string) => {
    const nodeData = store.nodes[nodeId];
    if (!nodeData) return;

    const subcanvases = store.subcanvases || {};
    const rootTargetId = nodeData.isSymbolicLink ? (nodeData.symbolicTargetId || nodeId) : nodeId;
    const rootTarget = rootTargetId !== nodeId ? store.nodes[rootTargetId] : null;
    const candidateSubIds = [
      nodeData.metadata?.childSubcanvasId as string | undefined,
      rootTarget?.metadata?.childSubcanvasId as string | undefined,
      `subcanvas-${nodeId}`,
      `subcanvas-for-${nodeId}`,
    ].filter(Boolean) as string[];

    const existingSubId = candidateSubIds.find((cand) => Boolean(subcanvases[cand]));
    if (existingSubId) {
      storeInstance.enterSubcanvas(existingSubId);
    } else {
      const createdId = storeInstance.createSubcanvas(
        nodeData.title || '하위 페이지',
        store.currentSubcanvasId ?? null
      );
      storeInstance.addNode({
        ...nodeData,
        id: nodeId,
        subcanvasId: nodeData.subcanvasId ?? null,
        metadata: { ...nodeData.metadata, childSubcanvasId: createdId },
      });
      storeInstance.enterSubcanvas(createdId);
    }
    setContextMenu(null);
  };

  // Clamp context menu coordinates inside viewport
  const menuPositionStyle = (() => {
    if (!contextMenu) return undefined;
    const menuW = 200;
    const menuH = 260;
    const winW = typeof window !== 'undefined' ? window.innerWidth : 1200;
    const winH = typeof window !== 'undefined' ? window.innerHeight : 800;
    const left = Math.max(12, Math.min(contextMenu.clientX, winW - menuW - 12));
    const top = Math.max(12, Math.min(contextMenu.clientY, winH - menuH - 12));
    return { left, top };
  })();

  const contextNode = contextMenu?.kind === 'node' ? store.nodes[contextMenu.nodeId] : null;
  const isContextNodeDocked = (() => {
    if (!contextNode) return false;
    const currFlowNode = nodes.find((n) => n.id === contextNode.id);
    if (!currFlowNode) return false;
    const currRect = getNodeRect(currFlowNode);
    for (const other of nodes) {
      if (other.id === contextNode.id) continue;
      if (areRectsDocked(currRect, getNodeRect(other), 6)) {
        return true;
      }
    }
    return false;
  })();

  return (
    <main className="w-full h-full bg-[var(--surface-canvas)]" aria-label="아이디어 캔버스 작업 영역">
      <ReactFlow
        colorMode={prefersDarkMode ? 'dark' : 'light'}
        nodes={nodes}
        edges={edges}
        connectionMode={ConnectionMode.Loose}
        nodeDragThreshold={4}
        onNodesChange={handleNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeDragStart={onNodeDragStart}
        onNodeDrag={onNodeDrag}
        onNodeDragStop={onNodeDragStop}
        onConnect={onConnect}
        onDelete={onDelete}
        onPaneClick={() => setContextMenu(null)}
        onPaneContextMenu={onPaneContextMenu}
        onNodeContextMenu={onNodeContextMenu}
        onEdgeContextMenu={onEdgeContextMenu}
        deleteKeyCode={['Backspace', 'Delete']}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        defaultEdgeOptions={{
          type: 'default',
          animated: false,
          style: { stroke: 'var(--edge-stroke)', strokeWidth: 2, opacity: 0.9 },
        }}
        onInit={(instance) => {
          reactFlowInstance.current = instance;
          setGlobalFlowInstance(instance);
          const currentKey = store.currentSubcanvasId ?? '__root__';
          const cached = viewportCache.current[currentKey];
          if (cached) {
            instance.setViewport(cached);
          } else if (
            currentKey === '__root__' &&
            store.viewport &&
            (store.viewport.x !== 0 || store.viewport.y !== 0 || store.viewport.zoom !== 1)
          ) {
            instance.setViewport(store.viewport);
          } else {
            instance.fitView({ padding: 0.25 });
          }
        }}
        onMoveStart={() => setContextMenu(null)}
        onMoveEnd={(_, viewport) => {
          const currentKey = store.currentSubcanvasId ?? '__root__';
          viewportCache.current[currentKey] = viewport;
          if (typeof window !== 'undefined') {
            try {
              localStorage.setItem('atoll_viewport_cache', JSON.stringify(viewportCache.current));
            } catch {}
          }
          if (currentKey === '__root__') {
            storeInstance.setViewport(viewport);
          }
        }}
        snapToGrid={false}
        fitView={false}
      >
        <Background
          color="var(--canvas-dot)"
          variant={BackgroundVariant.Dots}
          gap={24}
          size={1.2}
        />

        {/* Ghost Snap Box */}
        <ViewportPortal>
          {snapPreview && (
            <div
              style={{
                position: 'absolute',
                transform: `translate(${snapPreview.x}px, ${snapPreview.y}px)`,
                width: `${snapPreview.width}px`,
                height: `${snapPreview.height}px`,
                zIndex: 99999,
                pointerEvents: 'none',
              }}
              className="rounded-[3px] border-2 border-dashed border-[var(--snap-border)] bg-[var(--snap-fill)] shadow-sm select-none pointer-events-none transition-opacity duration-75"
            />
          )}
        </ViewportPortal>

        {/* Subtle Zoom Controls (Bottom-Left with Safe Area padding) */}
        <Controls
          className="glass-surface !bg-[var(--surface-chrome)] !border !border-[var(--border-subtle)] !rounded-[6px] !shadow-xs overflow-hidden [&>button]:!bg-transparent [&>button]:!border-b [&>button]:!border-[var(--border-subtle)] [&>button]:!text-[var(--ink-secondary)] hover:[&>button]:!text-[var(--ink-primary)] hover:[&>button]:!bg-[var(--surface-hover)] [&>button_svg]:!fill-current !bottom-[max(1.25rem,env(safe-area-inset-bottom))] !left-[max(1rem,env(safe-area-inset-left))]"
        />

        {/* MiniMap Floating Panel (Top-Right below TopNavbar per macOS HIG) */}
        {isMiniMapOpen && (
          <div className="glass-surface fixed top-[calc(max(0.75rem,env(safe-area-inset-top))+3.5rem)] right-[max(0.75rem,env(safe-area-inset-right))] z-[410] flex flex-col bg-[var(--surface-chrome)] backdrop-blur-md border border-[var(--border-subtle)] rounded-[6px] shadow-xl overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150 pointer-events-auto">
            <div className="flex items-center justify-between px-2.5 py-1.5 bg-[var(--surface-canvas)] border-b border-[var(--border-subtle)] text-xs font-medium text-[var(--ink-secondary)] select-none">
              <span className="flex items-center gap-1.5 font-mono text-[var(--ink-primary)]">
                <MapIcon className="w-3.5 h-3.5 text-[var(--ink-secondary)]" aria-hidden="true" />
                미니맵
              </span>
              <button
                type="button"
                onClick={() => setMiniMapOpen(false)}
                className="hit-target-expand w-6 h-6 rounded-[3px] inline-flex items-center justify-center hover:bg-[var(--surface-hover)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                title="미니맵 닫기"
                aria-label="미니맵 닫기"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-1.5">
              <MiniMap
                nodeStrokeWidth={2}
                nodeColor={(n: any) => {
                  const type = n.data?.type;
                  if (type === 'code') return prefersDarkMode ? '#CBD5E1' : '#526D82';
                  if (type === 'image') return prefersDarkMode ? '#2DD4BF' : '#0F766E';
                  if (type === 'video') return prefersDarkMode ? '#FBBF24' : '#B45309';
                  if (type === 'pdf') return prefersDarkMode ? '#C084FC' : '#7C3AED';
                  return prefersDarkMode ? '#94A3B8' : '#27374D';
                }}
                maskColor="var(--minimap-mask)"
                className="!relative !inset-auto !m-0 !border !border-[var(--border-subtle)] !rounded-[4px] !bg-[var(--surface-elevated)]"
                style={{ width: 204, height: 124 }}
              />
            </div>
          </div>
        )}

        {/* Standalone fallback MiniMap button only when uncontrolled */}
        {!isMiniMapControlled && (
          <button
            type="button"
            onClick={() => setMiniMapOpen(!isMiniMapOpen)}
            className={`fixed top-[calc(max(0.75rem,env(safe-area-inset-top))+3.5rem)] right-[max(0.75rem,env(safe-area-inset-right))] z-[400] flex items-center justify-center w-9 h-9 rounded-[6px] border shadow-xs transition-all pointer-events-auto cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
              isMiniMapOpen
                ? 'bg-[var(--accent-bg)] border-[var(--accent-bg)] text-[var(--accent-fg)] shadow-sm'
                : 'bg-[var(--surface-elevated)] hover:bg-[var(--surface-hover)] border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
            }`}
            title={isMiniMapOpen ? '미니맵 닫기' : '미니맵 열기'}
            aria-label="미니맵 토글"
          >
            <MapIcon className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </ReactFlow>

      {/* Canvas / Block / Edge Context Menu */}
      {contextMenu && menuPositionStyle && (
        <div
          ref={contextMenuRef}
          role="menu"
          aria-label="컨텍스트 메뉴"
          style={menuPositionStyle}
          className="fixed z-[560] min-w-[196px] rounded-[6px] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] text-[var(--ink-primary)] p-1 shadow-xl select-none animate-in fade-in-80 duration-100"
        >
          {contextMenu.kind === 'pane' && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => handleCreateNodeAtContext('memo')}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[4px] text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <Lightbulb className="w-3.5 h-3.5 text-[var(--ink-secondary)]" aria-hidden="true" />
                여기에 메모 추가
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => handleCreateNodeAtContext('code')}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[4px] text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <Code2 className="w-3.5 h-3.5 text-[var(--ink-secondary)]" aria-hidden="true" />
                여기에 코드 블럭 추가
              </button>
              {onOpenQuickCapture && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setContextMenu(null);
                    onOpenQuickCapture();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[4px] text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                >
                  <Search className="w-3.5 h-3.5 text-[var(--ink-secondary)]" aria-hidden="true" />
                  검색 / 빠른 캡처 열기
                </button>
              )}
              <div className="my-1 h-px bg-[var(--border-subtle)]" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  reactFlowInstance.current?.fitView({
                    padding: 0.25,
                    duration: prefersReducedMotion ? 0 : 200,
                  });
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[4px] text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <Maximize2 className="w-3.5 h-3.5 text-[var(--ink-secondary)]" aria-hidden="true" />
                전체 화면 맞춤
              </button>
            </>
          )}

          {contextMenu.kind === 'node' && contextNode && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => handleContextOpenSubpage(contextNode.id)}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[4px] text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[var(--ink-secondary)]" aria-hidden="true" />
                하위 페이지 열기
              </button>
              {isContextNodeDocked && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    storeInstance.addNode({
                      ...contextNode,
                      x: (contextNode.x || 0) + 36,
                      y: (contextNode.y || 0) + 36,
                    });
                    setContextMenu(null);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[4px] text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                >
                  <Unlink className="w-3.5 h-3.5 text-[var(--ink-secondary)]" aria-hidden="true" />
                  스냅 해제
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const linkId = generateId('symlink');
                  const targetId = contextNode.isSymbolicLink
                    ? (contextNode.symbolicTargetId || contextNode.id)
                    : contextNode.id;
                  storeInstance.addNode({
                    ...contextNode,
                    id: linkId,
                    subcanvasId: store.currentSubcanvasId ?? null,
                    x: (contextNode.x || 100) + 40,
                    y: (contextNode.y || 100) + 40,
                    isSymbolicLink: true,
                    symbolicTargetId: targetId,
                  });
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[4px] text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <LinkIcon className="w-3.5 h-3.5 text-[var(--ink-secondary)]" aria-hidden="true" />
                심볼릭 링크 복사
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  storeInstance.addNode({
                    ...contextNode,
                    id: generateId('block'),
                    x: (contextNode.x || 100) + 30,
                    y: (contextNode.y || 100) + 30,
                    title: `${contextNode.title || '블럭'} (복사본)`,
                    isSymbolicLink: false,
                    symbolicTargetId: undefined,
                  });
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[4px] text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <Copy className="w-3.5 h-3.5 text-[var(--ink-secondary)]" aria-hidden="true" />
                독립 복제
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  storeInstance.stashToVault(contextNode.id);
                  toast.info('블럭을 보관함에 넣었습니다.', {
                    action: {
                      label: '실행 취소',
                      onClick: () => storeInstance.undo(),
                    },
                  });
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[4px] text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <Archive className="w-3.5 h-3.5 text-[var(--ink-secondary)]" aria-hidden="true" />
                보관함에 넣기
              </button>
              <div className="my-1 h-px bg-[var(--border-subtle)]" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  storeInstance.removeNode(contextNode.id);
                  toast.success('블럭이 삭제되었습니다.', {
                    action: {
                      label: '실행 취소',
                      onClick: () => storeInstance.undo(),
                    },
                  });
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[4px] text-xs font-medium text-[var(--danger-ink)] hover:bg-[var(--danger-soft)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                블럭 삭제
              </button>
            </>
          )}

          {contextMenu.kind === 'edge' && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                storeInstance.removeEdge(contextMenu.edgeId);
                toast.success('연결선이 끊어졌습니다.', {
                  action: {
                    label: '실행 취소',
                    onClick: () => storeInstance.undo(),
                  },
                });
                setContextMenu(null);
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[4px] text-xs font-medium text-[var(--danger-ink)] hover:bg-[var(--danger-soft)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              <Unlink className="w-3.5 h-3.5" aria-hidden="true" />
              연결 끊기
            </button>
          )}
        </div>
      )}
    </main>
  );
}
