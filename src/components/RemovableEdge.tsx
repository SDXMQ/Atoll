import { useState } from 'react';
import { BaseEdge, EdgeLabelRenderer, EdgeProps, getBezierPath } from '@xyflow/react';
import { X } from 'lucide-react';
import { useAtollStoreInstance } from '../hooks/useAtollStore';
import { toast } from 'sonner';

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
  const [isHovered, setIsHovered] = useState(false);
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    curvature: 0.25,
  });

  const showButton = Boolean(selected || isHovered);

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
      <path
        d={edgePath}
        fill="none"
        stroke="transparent"
        strokeWidth={20}
        className="react-flow__edge-interaction"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      />
      <EdgeLabelRenderer>
        <div
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            pointerEvents: showButton ? 'all' : 'none',
          }}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          className={`nodrag nopan transition-opacity duration-150 ${
            showButton ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              storeInstance.removeEdge(id);
              toast.success('연결선이 끊어졌습니다.', {
                action: {
                  label: '실행 취소',
                  onClick: () => {
                    storeInstance.undo();
                  },
                },
              });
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
