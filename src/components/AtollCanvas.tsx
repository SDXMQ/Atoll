import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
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
  BackgroundVariant,
  ReactFlowInstance,
  Viewport,
} from '@xyflow/react';
import { useAtollStore, useAtollStoreInstance } from '../hooks/useAtollStore';
import { CustomNode } from './CustomNode';
import { RemovableEdge } from './RemovableEdge';
import { calculateAABBDockSnap, Rect } from '../math/docking';
import { PortPosition } from '../state/types';

function SnapPreviewNode({ data }: any) {
  return (
    <div
      className="w-full h-full rounded-[3px] border-2 border-dashed border-[#27374D] bg-[#9DB2BF]/50 pointer-events-none transition-all duration-75 shadow-md flex items-center justify-center select-none"
      style={{
        width: data?.width || 260,
        height: data?.height || 140,
      }}
    >
      <div className="bg-white/95 border border-[#526D82] text-[#27374D] text-[10px] font-mono font-bold px-2 py-0.5 rounded-[2px] shadow-xs">
        스냅 결합
      </div>
    </div>
  );
}

const nodeTypes = {
  default: CustomNode,
  memo: CustomNode,
  code: CustomNode,
  preview: CustomNode,
  card: CustomNode,
  image: CustomNode,
  video: CustomNode,
  pdf: CustomNode,
  snapPreview: SnapPreviewNode,
};
const edgeTypes = {
  default: RemovableEdge,
  smoothstep: RemovableEdge,
};

export function AtollCanvas() {
  const store = useAtollStore();
  const storeInstance = useAtollStoreInstance();
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  // Viewport caching per subcanvas to preserve viewpoint upon return
  const reactFlowInstance = useRef<ReactFlowInstance | null>(null);
  const viewportCache = useRef<Record<string, Viewport>>({});
  const prevSubcanvasId = useRef<string | null>(null);

  // Docked cluster dragging tracking
  const dragStartPos = useRef<{ x: number; y: number } | null>(null);
  const clusterNodes = useRef<Map<string, { x: number; y: number }>>(new Map());

  // Snap preview ghost state
  const [snapPreview, setSnapPreview] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
    targetNodeId: string;
    sourceHandle?: PortPosition;
    targetHandle?: PortPosition;
  } | null>(null);

  // Seed default onboarding nodes if canvas is completely empty on mount
  useEffect(() => {
    const existingNodeCount = Object.keys(store.nodes || {}).length;
    if (existingNodeCount === 0) {
      const centerX = window.innerWidth > 900 ? window.innerWidth / 2 : 450;
      const centerY = window.innerHeight > 600 ? window.innerHeight / 2 : 300;

      // 1. Welcome Memo Block
      storeInstance.addNode({
        id: 'seed-memo-1',
        type: 'memo',
        x: centerX - 380,
        y: centerY - 140,
        width: 250,
        height: 140,
        title: '생각의 시작',
        content: '블럭을 서로 가까이 드래그하면 회색 박스로 위치가 안내되며 결합됩니다.',
      });

      // 2. Image Media Reference Block
      storeInstance.addNode({
        id: 'seed-img-1',
        type: 'image',
        x: centerX - 70,
        y: centerY - 160,
        width: 280,
        height: 220,
        title: '바다 풍경',
        content: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=600&q=80',
        metadata: {
          mediaType: 'image',
          mediaUrl: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=600&q=80',
        },
      });

      // 3. Sub-Idea Result Block
      storeInstance.addNode({
        id: 'seed-memo-2',
        type: 'memo',
        x: centerX + 270,
        y: centerY - 120,
        width: 240,
        height: 120,
        title: '연결된 생각',
        content: '여러 형태의 생각이 하나의 흐름으로 연결됩니다.',
      });

      // Connecting edges
      storeInstance.addEdge({
        id: 'seed-edge-1',
        sourceNodeId: 'seed-memo-1',
        sourcePort: 'right',
        targetNodeId: 'seed-img-1',
        targetPort: 'left',
      });

      storeInstance.addEdge({
        id: 'seed-edge-2',
        sourceNodeId: 'seed-img-1',
        sourcePort: 'right',
        targetNodeId: 'seed-memo-2',
        targetPort: 'left',
      });
    }
  }, []);

  // Sync from AtollStore to React Flow with Viewport caching per subcanvas
  useEffect(() => {
    const currentSubcanvasId = store.currentSubcanvasId ?? null;
    const currentKey = currentSubcanvasId ?? '__root__';
    const prevKey = prevSubcanvasId.current;

    // Save previous subcanvas viewport before switching
    if (reactFlowInstance.current && prevKey !== null && prevKey !== currentKey) {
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
        style: { width: n.width, height: n.height },
      }));

    // Map AtollEdges to React Flow Edges
    const flowEdges: Edge[] = Object.values(store.edges)
      .filter((e) => (e.subcanvasId ?? null) === currentSubcanvasId)
      .map((e) => ({
        id: e.id,
        source: e.sourceNodeId || e.fromNodeId || '',
        target: e.targetNodeId || e.toNodeId || '',
        sourceHandle: e.sourcePort || e.fromPort,
        targetHandle: e.targetPort || e.toPort,
        type: 'smoothstep',
        animated: false,
        pathOptions: { borderRadius: 6, offset: 12 },
        style: {
          stroke: '#526D82',
          strokeWidth: 2,
          opacity: 0.9,
        },
      }));

    setNodes(flowNodes);
    setEdges(flowEdges);

    // Restore cached viewport for current subcanvas if available
    if (reactFlowInstance.current) {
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

  // Track cluster on drag start
  const onNodeDragStart = useCallback(
    (_: any, draggedNode: Node) => {
      dragStartPos.current = { x: draggedNode.position.x, y: draggedNode.position.y };
      clusterNodes.current.clear();

      // Find all connected nodes in the current subcanvas cluster via BFS
      const visited = new Set<string>([draggedNode.id]);
      const queue = [draggedNode.id];

      while (queue.length > 0) {
        const currId = queue.shift()!;
        for (const e of edges) {
          let neighbor: string | null = null;
          if (e.source === currId) neighbor = e.target;
          else if (e.target === currId) neighbor = e.source;

          if (neighbor && !visited.has(neighbor)) {
            visited.add(neighbor);
            queue.push(neighbor);
          }
        }
      }

      // Record initial positions of all cluster members
      for (const id of visited) {
        const n = nodes.find((node) => node.id === id);
        if (n) {
          clusterNodes.current.set(id, { x: n.position.x, y: n.position.y });
        }
      }
    },
    [edges, nodes]
  );

  // Synchronized Cluster Drag & Ghost Snap Preview calculation
  const onNodeDrag = useCallback(
    (_: any, draggedNode: Node) => {
      // 1. Move connected cluster nodes together in real-time
      if (dragStartPos.current && clusterNodes.current.size > 1) {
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

      // 2. Snap preview detection with nodes outside the dragging cluster
      const dragWidth =
        (draggedNode.style?.width as number) || (draggedNode.data?.width as number) || 260;
      const dragHeight =
        (draggedNode.style?.height as number) || (draggedNode.data?.height as number) || 140;

      const dragRect: Rect = {
        x: draggedNode.position.x,
        y: draggedNode.position.y,
        width: dragWidth,
        height: dragHeight,
      };

      let candidate: {
        x: number;
        y: number;
        width: number;
        height: number;
        targetNodeId: string;
        sourceHandle?: PortPosition;
        targetHandle?: PortPosition;
      } | null = null;

      for (const otherNode of nodes) {
        // Do not snap to nodes that are already within the same dragging cluster
        if (
          clusterNodes.current.has(otherNode.id) ||
          otherNode.id === draggedNode.id ||
          otherNode.id === '__snap_preview__'
        ) {
          continue;
        }

        const targetRect: Rect = {
          x: otherNode.position.x,
          y: otherNode.position.y,
          width: (otherNode.style?.width as number) || (otherNode.data?.width as number) || 260,
          height: (otherNode.style?.height as number) || (otherNode.data?.height as number) || 140,
        };

        const snap = calculateAABBDockSnap(dragRect, targetRect, 48);
        if (snap.isSnapped) {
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
            width: dragWidth,
            height: dragHeight,
            targetNodeId: otherNode.id,
            sourceHandle: sourcePort,
            targetHandle: targetPort,
          };
          break;
        }
      }

      setSnapPreview(candidate);
    },
    [nodes, setNodes]
  );

  // Finalize Docking and persist all cluster members on Drop
  const onNodeDragStop = useCallback(
    (_: any, draggedNode: Node) => {
      let finalX = draggedNode.position.x;
      let finalY = draggedNode.position.y;

      if (snapPreview) {
        finalX = snapPreview.x;
        finalY = snapPreview.y;

        // Auto-connect edge between docked nodes if not already connected
        const existingEdge = Object.values(store.edges).find(
          (e) =>
            (e.sourceNodeId === snapPreview.targetNodeId && e.targetNodeId === draggedNode.id) ||
            (e.sourceNodeId === draggedNode.id && e.targetNodeId === snapPreview.targetNodeId)
        );

        if (!existingEdge && snapPreview.sourceHandle && snapPreview.targetHandle) {
          storeInstance.addEdge({
            id: `edge-dock-${Date.now()}`,
            sourceNodeId: snapPreview.targetNodeId,
            sourcePort: snapPreview.targetHandle,
            targetNodeId: draggedNode.id,
            targetPort: snapPreview.sourceHandle,
            subcanvasId: store.currentSubcanvasId ?? undefined,
          });
        }
      }

      setSnapPreview(null);

      // Calculate total delta for the entire cluster
      const startPos = dragStartPos.current || {
        x: draggedNode.position.x,
        y: draggedNode.position.y,
      };
      const finalDx = finalX - startPos.x;
      const finalDy = finalY - startPos.y;

      // Persist all cluster members to store with their updated positions
      if (clusterNodes.current.size > 1) {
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

      dragStartPos.current = null;
      clusterNodes.current.clear();
    },
    [snapPreview, store.nodes, store.edges, store.currentSubcanvasId, storeInstance]
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      // Add edge to AtollStore
      storeInstance.addEdge({
        id: `edge-${Date.now()}`,
        sourceNodeId: connection.source,
        sourcePort: connection.sourceHandle as any,
        targetNodeId: connection.target,
        targetPort: connection.targetHandle as any,
        subcanvasId: store.currentSubcanvasId ?? undefined,
      });
    },
    [storeInstance, store.currentSubcanvasId]
  );

  // Handle keyboard Delete / Backspace edge removal
  const onDelete = useCallback(
    ({ edges: deletedEdges }: { edges: Edge[] }) => {
      for (const e of deletedEdges) {
        storeInstance.removeEdge(e.id);
      }
    },
    [storeInstance]
  );

  // Combine actual nodes with the ghost snap preview node
  const renderNodes = useMemo(() => {
    if (!snapPreview) return nodes;
    const ghostNode: Node = {
      id: '__snap_preview__',
      type: 'snapPreview',
      position: { x: snapPreview.x, y: snapPreview.y },
      data: { width: snapPreview.width, height: snapPreview.height },
      style: { width: snapPreview.width, height: snapPreview.height, pointerEvents: 'none' },
      selectable: false,
      draggable: false,
      zIndex: 1000,
    };
    return [...nodes, ghostNode];
  }, [nodes, snapPreview]);

  return (
    <div className="w-full h-full bg-[#F8FAFC]">
      <ReactFlow
        nodes={renderNodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeDragStart={onNodeDragStart}
        onNodeDrag={onNodeDrag}
        onNodeDragStop={onNodeDragStop}
        onConnect={onConnect}
        onDelete={onDelete}
        deleteKeyCode={['Backspace', 'Delete']}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        defaultEdgeOptions={{
          type: 'smoothstep',
          animated: false,
          style: { stroke: '#526D82', strokeWidth: 2, opacity: 0.9 },
        }}
        onInit={(instance) => {
          reactFlowInstance.current = instance;
          const currentKey = store.currentSubcanvasId ?? '__root__';
          const cached = viewportCache.current[currentKey];
          if (cached) {
            instance.setViewport(cached);
          } else {
            instance.fitView({ padding: 0.25 });
          }
        }}
        onMoveEnd={(_, viewport) => {
          const currentKey = store.currentSubcanvasId ?? '__root__';
          viewportCache.current[currentKey] = viewport;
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
        <Controls
          className="!bg-white/95 !border !border-[#DDE6ED] !rounded-[3px] !shadow-2xs overflow-hidden [&>button]:!bg-transparent [&>button]:!border-b [&>button]:!border-[#DDE6ED] [&>button]:!text-[#526D82] hover:[&>button]:!text-[#27374D] hover:[&>button]:!bg-[#DDE6ED]/40 [&>button_svg]:!fill-current !bottom-6 !left-6"
        />
        <MiniMap
          nodeStrokeWidth={2}
          nodeColor={(n: any) => {
            if (n.data?.type === 'image') return '#526D82';
            if (n.data?.type === 'video') return '#27374D';
            if (n.data?.type === 'pdf') return '#9DB2BF';
            return '#27374D';
          }}
          maskColor="rgba(248, 250, 252, 0.75)"
          className="!bg-white/95 !border !border-[#DDE6ED] !rounded-[3px] !shadow-2xs overflow-hidden !bottom-6"
        />
      </ReactFlow>
    </div>
  );
}
