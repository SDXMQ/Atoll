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
          stroke: selected ? 'var(--edge-selected)' : style.stroke || 'var(--edge-stroke)',
          strokeWidth: selected ? 2.5 : style.strokeWidth || 2,
        }}
      />
      <path
        d={edgePath}
        fill="none"
        stroke="transparent"
        strokeWidth={24}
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
            aria-label="연결 끊기"
            className="hit-target-expand w-5 h-5 rounded-full bg-[var(--surface-elevated)] border border-[var(--border-strong)] hover:border-[var(--danger-border)] hover:bg-[var(--danger-soft)] text-[var(--ink-secondary)] hover:text-[var(--danger-ink)] flex items-center justify-center transition-transform hover:scale-110 shadow-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            <X className="w-3 h-3 stroke-[2.5]" aria-hidden="true" />
          </button>
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
