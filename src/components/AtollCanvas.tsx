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

      // 1. Welcome Memo Node
      storeInstance.addNode({
        id: 'seed-memo-1',
        type: 'memo',
        x: centerX - 360,
        y: centerY - 140,
        width: 250,
        height: 140,
        title: '✦ Project Atoll 워크스페이스',
        content: '마찰 없는 즉각적 생각 포착과 실행 샌드박스를 경험해보세요.\n더블클릭으로 텍스트를 바로 편집할 수 있습니다.',
      });

      // 2. Code Sandbox Node
      storeInstance.addNode({
        id: 'seed-code-1',
        type: 'code',
        x: centerX - 60,
        y: centerY - 160,
        width: 300,
        height: 240,
        title: '💻 피보나치 수열 생성기',
        content: `// 10번째 피보나치 수 계산\nfunction fib(n) {\n  return n <= 1 ? n : fib(n - 1) + fib(n - 2);\n}\nconst result = fib(10);\nconsole.log("F(10) =", result);\nreturn { fib10: result };`,
      });

      // 3. Preview Node
      storeInstance.addNode({
        id: 'seed-preview-1',
        type: 'preview',
        x: centerX + 290,
        y: centerY - 120,
        width: 240,
        height: 120,
        title: '🖼️ 실행 결과 프리뷰',
        content: '연결된 코드 샌드박스의 연산 결과가 실시간으로 동기화됩니다.',
      });

      // Add connecting edges
      storeInstance.addEdge({
        id: 'seed-edge-1',
        sourceNodeId: 'seed-memo-1',
        sourcePort: 'right',
        targetNodeId: 'seed-code-1',
        targetPort: 'left',
      });

      storeInstance.addEdge({
        id: 'seed-edge-2',
        sourceNodeId: 'seed-code-1',
        sourcePort: 'right',
        targetNodeId: 'seed-preview-1',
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
          stroke: '#a3e635',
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
      });
    },
    [storeInstance]
  );

  return (
    <div className="w-full h-full bg-[#09090b]">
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
          color="rgba(255, 255, 255, 0.08)"
          variant={BackgroundVariant.Dots}
          gap={24}
          size={1.2}
        />
        <Controls
          className="!bg-zinc-900/90 !border !border-white/15 !rounded-2xl !shadow-2xl !backdrop-blur-2xl overflow-hidden [&>button]:!bg-transparent [&>button]:!border-b [&>button]:!border-white/10 [&>button]:!text-zinc-400 hover:[&>button]:!text-white hover:[&>button]:!bg-white/10 [&>button_svg]:!fill-current !bottom-6 !left-6"
        />
        <MiniMap
          nodeStrokeWidth={3}
          nodeColor={(n: any) => {
            if (n.data?.type === 'code') return '#38bdf8';
            if (n.data?.type === 'preview') return '#c084fc';
            return '#a3e635';
          }}
          maskColor="rgba(9, 9, 11, 0.75)"
          className="!bg-zinc-950/90 !border !border-white/15 !rounded-2xl !shadow-2xl !backdrop-blur-2xl overflow-hidden !bottom-6"
        />
      </ReactFlow>
    </div>
  );
}
