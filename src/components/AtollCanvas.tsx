import { useCallback, useEffect } from 'react';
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
} from '@xyflow/react';
import { useAtollStore, useAtollStoreInstance } from '../hooks/useAtollStore';
import { CustomNode } from './CustomNode';
import { calculateAABBDockSnap, Rect } from '../math/docking';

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
const edgeTypes = {};

export function AtollCanvas() {
  const store = useAtollStore();
  const storeInstance = useAtollStoreInstance();
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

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
        content: '블럭을 서로 가까이 드래그하면 자석처럼 스냅 결합됩니다.',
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

  // Sync from AtollStore to React Flow
  useEffect(() => {
    const currentSubcanvasId = store.currentSubcanvasId ?? null;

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
        animated: true,
        style: {
          stroke: '#526D82',
          strokeWidth: 2,
          opacity: 0.85,
        },
      }));

    setNodes(flowNodes);
    setEdges(flowEdges);
  }, [store, setNodes, setEdges]);

  // AABB Magnet Docking Snap on Node Drag
  const onNodeDrag = useCallback(
    (_: any, draggedNode: Node) => {
      const dragRect: Rect = {
        x: draggedNode.position.x,
        y: draggedNode.position.y,
        width: (draggedNode.style?.width as number) || (draggedNode.data?.width as number) || 260,
        height: (draggedNode.style?.height as number) || (draggedNode.data?.height as number) || 140,
      };

      for (const otherNode of nodes) {
        if (otherNode.id === draggedNode.id) continue;
        const targetRect: Rect = {
          x: otherNode.position.x,
          y: otherNode.position.y,
          width: (otherNode.style?.width as number) || (otherNode.data?.width as number) || 260,
          height: (otherNode.style?.height as number) || (otherNode.data?.height as number) || 140,
        };

        const snap = calculateAABBDockSnap(dragRect, targetRect, 28);
        if (snap.isSnapped) {
          draggedNode.position.x = snap.snappedX;
          draggedNode.position.y = snap.snappedY;
          break;
        }
      }
    },
    [nodes]
  );

  // Finalize AABB Magnet Docking Snap on Node Drag Stop
  const onNodeDragStop = useCallback(
    (_: any, draggedNode: Node) => {
      const dragRect: Rect = {
        x: draggedNode.position.x,
        y: draggedNode.position.y,
        width: (draggedNode.style?.width as number) || (draggedNode.data?.width as number) || 260,
        height: (draggedNode.style?.height as number) || (draggedNode.data?.height as number) || 140,
      };

      let finalX = draggedNode.position.x;
      let finalY = draggedNode.position.y;

      for (const otherNode of nodes) {
        if (otherNode.id === draggedNode.id) continue;
        const targetRect: Rect = {
          x: otherNode.position.x,
          y: otherNode.position.y,
          width: (otherNode.style?.width as number) || (otherNode.data?.width as number) || 260,
          height: (otherNode.style?.height as number) || (otherNode.data?.height as number) || 140,
        };

        const snap = calculateAABBDockSnap(dragRect, targetRect, 28);
        if (snap.isSnapped) {
          finalX = snap.snappedX;
          finalY = snap.snappedY;
          break;
        }
      }

      // Persist to store
      const existing = store.nodes[draggedNode.id];
      if (existing) {
        storeInstance.addNode({
          ...existing,
          x: finalX,
          y: finalY,
        });
      }
    },
    [nodes, store.nodes, storeInstance]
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

  return (
    <div className="w-full h-full bg-[#F8FAFC]">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeDrag={onNodeDrag}
        onNodeDragStop={onNodeDragStop}
        onConnect={onConnect}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        snapToGrid={true}
        snapGrid={[12, 12]}
        fitView
      >
        <Background
          color="rgba(82, 109, 130, 0.20)"
          variant={BackgroundVariant.Dots}
          gap={24}
          size={1.2}
        />
        <Controls
          className="!bg-white/95 !border !border-[#DDE6ED] !rounded-lg !shadow-2xs overflow-hidden [&>button]:!bg-transparent [&>button]:!border-b [&>button]:!border-[#DDE6ED] [&>button]:!text-[#526D82] hover:[&>button]:!text-[#27374D] hover:[&>button]:!bg-[#DDE6ED]/40 [&>button_svg]:!fill-current !bottom-6 !left-6"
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
          className="!bg-white/95 !border !border-[#DDE6ED] !rounded-lg !shadow-2xs overflow-hidden !bottom-6"
        />
      </ReactFlow>
    </div>
  );
}
