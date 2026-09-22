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
        title: '✦ 스쳐가는 생각의 시작',
        content: '각 블럭의 상하좌우 (+) 버튼을 누르면 연관된 생각이 스냅 연결됩니다.\n멀리 있는 블럭은 점을 드래그해 연결하세요.',
      });

      // 2. Image Media Reference Block
      storeInstance.addNode({
        id: 'seed-img-1',
        type: 'image',
        x: centerX - 70,
        y: centerY - 160,
        width: 280,
        height: 220,
        title: '🖼️ 바다와 수평선 레퍼런스',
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
        title: '💡 연결된 고찰',
        content: '여러 형식(글, 이미지, 영상, PDF)의 생각이 하나의 맥락으로 이어집니다.',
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
        onConnect={onConnect}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        fitView
      >
        <Background
          color="rgba(82, 109, 130, 0.20)"
          variant={BackgroundVariant.Dots}
          gap={24}
          size={1.2}
        />
        <Controls
          className="!bg-white/95 !border !border-[#DDE6ED] !rounded-2xl !shadow-md overflow-hidden [&>button]:!bg-transparent [&>button]:!border-b [&>button]:!border-[#DDE6ED] [&>button]:!text-[#526D82] hover:[&>button]:!text-[#27374D] hover:[&>button]:!bg-[#DDE6ED]/50 [&>button_svg]:!fill-current !bottom-6 !left-6"
        />
        <MiniMap
          nodeStrokeWidth={3}
          nodeColor={(n: any) => {
            if (n.data?.type === 'image') return '#526D82';
            if (n.data?.type === 'video') return '#27374D';
            if (n.data?.type === 'pdf') return '#9DB2BF';
            return '#27374D';
          }}
          maskColor="rgba(248, 250, 252, 0.75)"
          className="!bg-white/95 !border !border-[#DDE6ED] !rounded-2xl !shadow-md overflow-hidden !bottom-6"
        />
      </ReactFlow>
    </div>
  );
}
