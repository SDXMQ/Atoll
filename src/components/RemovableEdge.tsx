import { BaseEdge, EdgeLabelRenderer, EdgeProps, getSmoothStepPath } from '@xyflow/react';
import { X } from 'lucide-react';
import { useAtollStoreInstance } from '../hooks/useAtollStore';

export function RemovableEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style = {},
  markerEnd,
  selected,
}: EdgeProps) {
  const storeInstance = useAtollStoreInstance();
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 6,
    offset: 12,
  });

  return (
    <>
      <BaseEdge
        path={edgePath}
        markerEnd={markerEnd}
        style={{
          ...style,
          stroke: selected ? '#27374D' : style.stroke || '#526D82',
          strokeWidth: selected ? 2.5 : style.strokeWidth || 2,
        }}
      />
      <EdgeLabelRenderer>
        <div
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            pointerEvents: 'all',
          }}
          className="nodrag nopan"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              storeInstance.removeEdge(id);
            }}
            title="연결 끊기"
            className="w-4 h-4 rounded-full bg-white border border-[#DDE6ED] hover:border-rose-400 hover:bg-rose-50 text-[#526D82] hover:text-rose-600 flex items-center justify-center transition-transform hover:scale-110 shadow-2xs cursor-pointer"
          >
            <X className="w-2.5 h-2.5 stroke-[2.5]" />
          </button>
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
