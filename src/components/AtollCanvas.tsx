import { useState, useCallback, useEffect, useRef } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  Node,
  Edge,
  Connection,
  ConnectionMode,
  BackgroundVariant,
  ReactFlowInstance,
  Viewport,
  ViewportPortal,
} from '@xyflow/react';
import { useAtollStore, useAtollStoreInstance, hasPersistedData } from '../hooks/useAtollStore';
import { CustomNode } from './CustomNode';
import { RemovableEdge } from './RemovableEdge';
import { calculate4WayCenterSnap, areRectsDocked, rerouteEdgesOnDock, Rect } from '../math/docking';
import { PortPosition } from '../state/types';
import { setGlobalFlowInstance } from '../utils/canvasViewport';
import { generateId } from '../utils/id';
import { Map as MapIcon, X } from 'lucide-react';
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

  return {
    x: node.position.x,
    y: node.position.y,
    width: domWidth || node.measured?.width || 260,
    height: domHeight || node.measured?.height || 90,
  };
}

export function AtollCanvas() {
  const store = useAtollStore();
  const storeInstance = useAtollStoreInstance();
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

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

  // Click timing tracking for double-click disconnect drag vs single-click cluster drag
  const clickHistory = useRef<{ id: string; count: number; time: number }>({ id: '', count: 0, time: 0 });
  const isClusterDrag = useRef(true);
  const dragStartPos = useRef<{ x: number; y: number } | null>(null);
  const clusterNodes = useRef<Map<string, { x: number; y: number }>>(new Map());
  const initialDockedPartners = useRef<Set<string>>(new Set());
  const lastDragEndTime = useRef<number>(0);

  // Visual Magnet Snap Ghost Preview state
  const [isMiniMapOpen, setIsMiniMapOpen] = useState(
    typeof window !== 'undefined' && window.innerWidth > 640
  );

  const [snapPreview, setSnapPreview] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
    targetNodeId: string;
    sourceHandle?: PortPosition;
    targetHandle?: PortPosition;
  } | null>(null);

  // Initialize Canvas with Default Blocks only on first visit (no persisted data)
  useEffect(() => {
    if (!hasPersistedData && Object.keys(store.nodes).length === 0) {
      const rootId = generateId('block');
      const childId = generateId('block');

      storeInstance.addNode({
        id: rootId,
        type: 'memo',
        x: 100,
        y: 120,
        width: 260,
        height: 140,
        title: '첫 번째 아이디어 블럭',
        content: '여기에 자유롭게 떠오르는 생각과 스쳐지나가는 아이디어를 메모해보세요.',
      });

      storeInstance.addNode({
        id: childId,
        type: 'code',
        x: 420,
        y: 120,
        width: 260,
        height: 140,
        title: '연결된 파생 아이디어',
        content: '// 블럭을 서로 가까이 가져다대면 스냅되어 하나로 합쳐집니다.\nconsole.log("Atoll Idea Engine Loaded!");',
      });

      storeInstance.addEdge({
        id: generateId('edge'),
        sourceNodeId: rootId,
        sourcePort: 'right',
        targetNodeId: childId,
        targetPort: 'left',
      });
    }
  }, []);

  // Sync from AtollStore to React Flow with Viewport caching per subcanvas
  useEffect(() => {
    const currentSubcanvasId = store.currentSubcanvasId ?? null;
    const currentKey = currentSubcanvasId ?? '__root__';
    const prevKey = prevSubcanvasId.current;
    const isSubcanvasChanged = prevKey !== currentKey;

    // Save previous subcanvas viewport before switching
    if (reactFlowInstance.current && prevKey !== null && isSubcanvasChanged) {
      viewportCache.current[prevKey] = reactFlowInstance.current.getViewport();
    }
    prevSubcanvasId.current = currentKey;

    // Map AtollNodes to React Flow Nodes
    const flowNodes: Node[] = Object.values(store.nodes)
      .filter((n) => (n.subcanvasId ?? null) === currentSubcanvasId)
      .map((n) => ({
        id: n.id,
        position: { x: n.x, y: n.y },
        data: { ...n },
        type: n.type || 'default',
      }));

    // Map AtollEdges to React Flow Edges (Smooth Bezier curves)
    const flowEdges: Edge[] = Object.values(store.edges)
      .filter((e) => (e.subcanvasId ?? null) === currentSubcanvasId)
      .map((e) => ({
        id: e.id,
        source: e.sourceNodeId || e.fromNodeId || '',
        target: e.targetNodeId || e.toNodeId || '',
        sourceHandle: e.sourcePort || e.fromPort,
        targetHandle: e.targetPort || e.toPort,
        type: 'default', // Smooth Bezier Curve
        animated: false,
        style: {
          stroke: '#526D82',
          strokeWidth: 2,
          opacity: 0.9,
        },
      }));

    setNodes(flowNodes);
    setEdges(flowEdges);

    // Restore cached viewport for current subcanvas if available
    if (isSubcanvasChanged && reactFlowInstance.current) {
      const cached = viewportCache.current[currentKey];
      if (cached) {
        reactFlowInstance.current.setViewport(cached, { duration: 150 });
      } else if (flowNodes.length > 0) {
        setTimeout(() => {
          reactFlowInstance.current?.fitView({ padding: 0.25, duration: 200 });
        }, 50);
      }
    }
  }, [store, setNodes, setEdges]);

  // Click handler to accurately register click count for double-click drag
  const onNodeClick = useCallback((_: any, node: Node) => {
    const now = Date.now();
    if (clickHistory.current.id === node.id && now - clickHistory.current.time < 400) {
      clickHistory.current.count += 1;
    } else {
      clickHistory.current = { id: node.id, count: 1, time: now };
    }
    clickHistory.current.time = now;
  }, []);

  // Track single-click cluster drag vs double-click disconnect drag on start
  const onNodeDragStart = useCallback(
    (_: any, draggedNode: Node) => {
      const now = Date.now();
      const wasDouble =
        clickHistory.current.id === draggedNode.id &&
        clickHistory.current.count >= 2 &&
        now - clickHistory.current.time < 500;

      // 역할 교체: 기본 싱글클릭 드래그는 스냅된 덩어리를 함께 이동시키고,
      // 더블클릭 드래그는 스냅을 분리하여 블럭을 단독으로 떼어냄!
      const shouldMoveCluster = !wasDouble;
      isClusterDrag.current = shouldMoveCluster;
      clickHistory.current = { id: '', count: 0, time: 0 };

      // 글로벌 드래그 타임스탬프 갱신 (더블클릭 세부메뉴 오작동 방지)
      if (typeof window !== 'undefined') {
        (window as any).__atoll_last_drag_time = now;
      }

      dragStartPos.current = { x: draggedNode.position.x, y: draggedNode.position.y };
      clusterNodes.current.clear();
      initialDockedPartners.current.clear();

      // 드래그 시작 시점에 맞닿아 있는 파트너 노드들 기억 (분리 드래그 시 자석 재흡착 방지)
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

            // Only physically touching (docked) blocks move together!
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
    },
    [nodes]
  );

  // Synchronized Cluster Drag (Default Single Drag) & Ghost Snap Preview calculation
  const onNodeDrag = useCallback(
    (_: any, draggedNode: Node) => {
      if (typeof window !== 'undefined') {
        (window as any).__atoll_last_drag_time = Date.now();
      }

      // 1. Move docked cluster nodes together in real-time if cluster drag active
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

      // 2. Snap preview detection with static nodes outside the current moving group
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
        // Do not snap to nodes that are currently being dragged
        if (
          (isClusterDrag.current && clusterNodes.current.has(otherNode.id)) ||
          otherNode.id === draggedNode.id
        ) {
          continue;
        }

        // 더블클릭 분리 드래그(!isClusterDrag)일 때는, 원래 붙어있던 파트너와의 재스냅을 억제하여 시원하게 떼어냄!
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

  // Finalize Docking on Drop (Zero edges on snap, pure seamless magnetic docking)
  const onNodeDragStop = useCallback(
    (_: any, draggedNode: Node) => {
      let finalX = draggedNode.position.x;
      let finalY = draggedNode.position.y;

      if (snapPreview) {
        finalX = snapPreview.x;
        finalY = snapPreview.y;

        // 스냅 시 두 블럭 사이에 연결된 직접 엣지는 완전 제거하고, 외곽 접촉선은 자동 재배치
        if (snapPreview.sourceHandle && snapPreview.targetHandle) {
          const allEdges = Object.values(store.edges);
          const { updatedEdges, removedEdgeIds, reroutedCount } = rerouteEdgesOnDock(allEdges, {
            draggedNodeId: draggedNode.id,
            draggedContactPort: snapPreview.sourceHandle,
            targetNodeId: snapPreview.targetNodeId,
            targetContactPort: snapPreview.targetHandle,
          });

          // 1. Remove direct connecting edges between docked blocks
          for (const edgeId of removedEdgeIds) {
            storeInstance.removeEdge(edgeId);
          }

          // 2. Update rerouted outer edges
          if (reroutedCount > 0) {
            for (const edge of updatedEdges) {
              storeInstance.addEdge(edge);
            }
          }
        }
      }

      setSnapPreview(null);

      // Calculate total delta
      const startPos = dragStartPos.current || {
        x: draggedNode.position.x,
        y: draggedNode.position.y,
      };
      const finalDx = finalX - startPos.x;
      const finalDy = finalY - startPos.y;

      // Persist positions to store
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

      if (typeof window !== 'undefined') {
        (window as any).__atoll_last_drag_time = Date.now();
      }
      lastDragEndTime.current = Date.now();

      // 더블클릭 분리 드래그 성공 알림
      if (!isClusterDrag.current && initialDockedPartners.current.size > 0 && (Math.abs(finalDx) > 8 || Math.abs(finalDy) > 8)) {
        toast.success('스냅 블럭이 단독으로 분리되었습니다.');
      }
      initialDockedPartners.current.clear();

      dragStartPos.current = null;
      clusterNodes.current.clear();
      isClusterDrag.current = true;
      clickHistory.current = { id: '', count: 0, time: 0 };
    },
    [snapPreview, store.nodes, store.edges, storeInstance]
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      // Add edge to AtollStore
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

  // Handle keyboard Delete / Backspace node & edge removal with store sync
  const onDelete = useCallback(
    ({ nodes: deletedNodes, edges: deletedEdges }: { nodes?: Node[]; edges?: Edge[] }) => {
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
    },
    [storeInstance]
  );

  const onNodesDelete = useCallback(
    (deletedNodes: Node[]) => {
      for (const n of deletedNodes) {
        storeInstance.removeNode(n.id);
      }
    },
    [storeInstance]
  );

  const onEdgesDelete = useCallback(
    (deletedEdges: Edge[]) => {
      for (const e of deletedEdges) {
        storeInstance.removeEdge(e.id);
      }
    },
    [storeInstance]
  );

  return (
    <div className="w-full h-full bg-[#F8FAFC]">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        connectionMode={ConnectionMode.Loose}
        nodeDragThreshold={4}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={onNodeClick}
        onNodeDragStart={onNodeDragStart}
        onNodeDrag={onNodeDrag}
        onNodeDragStop={onNodeDragStop}
        onConnect={onConnect}
        onDelete={onDelete}
        onNodesDelete={onNodesDelete}
        onEdgesDelete={onEdgesDelete}
        deleteKeyCode={['Backspace', 'Delete']}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        defaultEdgeOptions={{
          type: 'default',
          animated: false,
          style: { stroke: '#526D82', strokeWidth: 2, opacity: 0.9 },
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
          color="rgba(82, 109, 130, 0.20)"
          variant={BackgroundVariant.Dots}
          gap={24}
          size={1.2}
        />

        {/* ViewportPortal: Subtle, Non-Intrusive Ghost Snap Box */}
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
              className="rounded-[3px] border-2 border-dashed border-[#526D82] bg-slate-300/60 shadow-md select-none pointer-events-none transition-opacity duration-75"
            />
          )}
        </ViewportPortal>

        {/* Controls (좌측 하단) */}
        <Controls
          className="!bg-white/95 !border !border-[#DDE6ED] !rounded-[3px] !shadow-2xs overflow-hidden [&>button]:!bg-transparent [&>button]:!border-b [&>button]:!border-[#DDE6ED] [&>button]:!text-[#526D82] hover:[&>button]:!text-[#27374D] hover:[&>button]:!bg-[#DDE6ED]/40 [&>button_svg]:!fill-current !bottom-6 !left-4 sm:!left-6"
        />

        {/* MiniMap Window (보관함 위쪽 우측 정렬) */}
        {isMiniMapOpen && (
          <div className="fixed bottom-16 sm:bottom-20 right-6 z-[410] flex flex-col bg-white/95 backdrop-blur-md border border-[#DDE6ED] rounded-[4px] shadow-xl overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-150 pointer-events-auto">
            <div className="flex items-center justify-between px-2.5 py-1.5 bg-[#F8FAFC] border-b border-[#DDE6ED] text-[11px] font-medium text-[#526D82] select-none">
              <span className="flex items-center gap-1 font-mono text-[#27374D]">
                <MapIcon className="w-3.5 h-3.5 text-[#526D82]" />
                미니맵
              </span>
              <button
                onClick={() => setIsMiniMapOpen(false)}
                className="p-0.5 rounded hover:bg-[#DDE6ED]/60 text-[#9DB2BF] hover:text-[#27374D] transition-colors"
                title="미니맵 닫기"
                aria-label="미니맵 닫기"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-1">
              <MiniMap
                nodeStrokeWidth={2}
                nodeColor={(n: any) => {
                  if (n.data?.type === 'image') return '#526D82';
                  if (n.data?.type === 'video') return '#27374D';
                  if (n.data?.type === 'pdf') return '#9DB2BF';
                  return '#27374D';
                }}
                maskColor="rgba(248, 250, 252, 0.75)"
                className="!relative !inset-auto !m-0 !border !border-[#DDE6ED] !rounded-[2px] !bg-white/80"
                style={{ width: 190, height: 115 }}
              />
            </div>
          </div>
        )}

        {/* MiniMap Toggle Button (보관함 바로 왼쪽) */}
        <button
          onClick={() => setIsMiniMapOpen(!isMiniMapOpen)}
          className={`fixed bottom-6 right-[128px] sm:right-[136px] z-[400] flex items-center justify-center w-9 h-9 rounded-[3px] border shadow-xs transition-all pointer-events-auto ${
            isMiniMapOpen
              ? 'bg-[#27374D] border-[#27374D] text-white shadow-sm'
              : 'bg-white hover:bg-[#DDE6ED]/60 border-[#DDE6ED] text-[#526D82] hover:text-[#27374D] hover:border-[#9DB2BF]'
          }`}
          title={isMiniMapOpen ? '미니맵 닫기' : '미니맵 열기'}
          aria-label="미니맵 토글"
        >
          <MapIcon className="w-4 h-4" />
        </button>
      </ReactFlow>
    </div>
  );
}

