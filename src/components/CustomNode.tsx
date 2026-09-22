import { Handle, Position } from '@xyflow/react';

export function CustomNode({ data }: any) {
  return (
    <div className="relative px-4 py-3 bg-zinc-900 border border-zinc-800 rounded-xl shadow-lg backdrop-blur-md">
      {/* 4-way handles */}
      <Handle type="target" position={Position.Top} id="top" className="w-3 h-3 bg-lime-400 border-2 border-zinc-900" />
      <Handle type="source" position={Position.Right} id="right" className="w-3 h-3 bg-lime-400 border-2 border-zinc-900" />
      <Handle type="source" position={Position.Bottom} id="bottom" className="w-3 h-3 bg-lime-400 border-2 border-zinc-900" />
      <Handle type="target" position={Position.Left} id="left" className="w-3 h-3 bg-lime-400 border-2 border-zinc-900" />
      
      <div className="text-white text-sm font-medium">{data.title || 'Untitled Node'}</div>
      <div className="text-zinc-400 text-xs mt-1">{data.type || 'default'}</div>
    </div>
  );
}
