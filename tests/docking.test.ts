import { describe, it, expect } from 'vitest';
import {
  calculateAABBDockSnap,
  calculate4WayCenterSnap,
  areRectsDocked,
  getDockSide,
  reflowDockedCluster,
  rerouteEdgesOnDock,
  getBestAvailableOuterPort,
  Rect,
} from '../src/math/docking';
import type { AtollEdge } from '../src/state/types';

describe('AABB Magnet Dock Snap Math (calculateAABBDockSnap)', () => {
  const target: Rect = { x: 100, y: 100, width: 200, height: 100 };

  describe('Threshold Boundaries & Proximity Detection', () => {
    it('returns isSnapped: false when distance exceeds default threshold (28px)', () => {
      const drag: Rect = { x: 100, y: 230, width: 200, height: 100 };
      const result = calculateAABBDockSnap(drag, target, 28);

      expect(result.isSnapped).toBe(false);
      expect(result.snappedX).toBe(100);
      expect(result.snappedY).toBe(230);
      expect(result.side).toBeUndefined();
      expect(result.guideline).toBeUndefined();
    });

    it('snaps when distance is exactly equal to threshold (28px boundary)', () => {
      const drag: Rect = { x: 100, y: 228, width: 200, height: 100 };
      const result = calculateAABBDockSnap(drag, target, 28);

      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('bottom');
      expect(result.snappedY).toBe(200);
    });

    it('snaps when distance is strictly within threshold (< 28px)', () => {
      const drag: Rect = { x: 100, y: 215, width: 200, height: 100 };
      const result = calculateAABBDockSnap(drag, target, 28);

      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('bottom');
      expect(result.snappedY).toBe(200);
    });

    it('respects a custom threshold argument', () => {
      const drag: Rect = { x: 100, y: 215, width: 200, height: 100 };
      const resultFail = calculateAABBDockSnap(drag, target, 10);
      expect(resultFail.isSnapped).toBe(false);

      const resultPass = calculateAABBDockSnap(drag, target, 20);
      expect(resultPass.isSnapped).toBe(true);
    });
  });

  describe('4-Directional Docking Sides', () => {
    it('snaps to BOTTOM when approaching target bottom edge', () => {
      const drag: Rect = { x: 100, y: 210, width: 200, height: 100 };
      const result = calculateAABBDockSnap(drag, target);

      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('bottom');
      expect(result.snappedY).toBe(target.y + target.height); // 200
    });

    it('snaps to TOP when approaching target top edge', () => {
      const drag: Rect = { x: 100, y: -8, width: 200, height: 100 };
      const result = calculateAABBDockSnap(drag, target);

      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('top');
      expect(result.snappedY).toBe(target.y - drag.height); // 0
    });

    it('snaps to RIGHT when approaching target right edge', () => {
      const drag: Rect = { x: 310, y: 100, width: 150, height: 100 };
      const result = calculateAABBDockSnap(drag, target);

      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('right');
      expect(result.snappedX).toBe(target.x + target.width); // 300
    });

    it('snaps to LEFT when approaching target left edge', () => {
      const drag: Rect = { x: -60, y: 100, width: 150, height: 100 };
      const result = calculateAABBDockSnap(drag, target);

      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('left');
      expect(result.snappedX).toBe(target.x - drag.width); // -50
    });
  });

  describe('Horizontal & Vertical Alignments (start, center, end)', () => {
    it('snaps to START alignment on vertical docking', () => {
      const drag: Rect = { x: 105, y: 210, width: 100, height: 100 };
      const result = calculateAABBDockSnap(drag, target);

      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('bottom');
      expect(result.alignment).toBe('start');
      expect(result.snappedX).toBe(target.x); // 100
      expect(result.snappedY).toBe(200);
    });

    it('snaps to CENTER alignment on vertical docking', () => {
      const drag: Rect = { x: 135, y: 210, width: 120, height: 100 };
      const result = calculateAABBDockSnap(drag, target);

      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('bottom');
      expect(result.alignment).toBe('center');
      expect(result.snappedX).toBe(target.x + (target.width - drag.width) / 2); // 140
    });

    it('snaps to END alignment on vertical docking', () => {
      const drag: Rect = { x: 145, y: 210, width: 150, height: 100 };
      const result = calculateAABBDockSnap(drag, target);

      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('bottom');
      expect(result.alignment).toBe('end');
      expect(result.snappedX).toBe(target.x + target.width - drag.width); // 150
    });

    it('retains drag X when overlapping horizontally but no alignment matches', () => {
      const drag: Rect = { x: 140, y: 210, width: 220, height: 100 };
      const result = calculateAABBDockSnap(drag, target);

      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('bottom');
      expect(result.alignment).toBeUndefined();
      expect(result.snappedX).toBe(140);
    });

    it('snaps to START alignment on horizontal right docking', () => {
      const drag: Rect = { x: 310, y: 105, width: 100, height: 40 };
      const result = calculateAABBDockSnap(drag, target);

      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('right');
      expect(result.alignment).toBe('start');
      expect(result.snappedY).toBe(target.y); // 100
    });

    it('snaps to CENTER alignment on horizontal left docking', () => {
      const drag: Rect = { x: -70, y: 124, width: 150, height: 60 };
      const result = calculateAABBDockSnap(drag, target);

      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('left');
      expect(result.alignment).toBe('center');
      expect(result.snappedY).toBe(target.y + (target.height - drag.height) / 2); // 120
    });
  });

  describe('Lime Guideline Coordinates', () => {
    it('generates horizontal guideline for bottom docking with 12px extensions', () => {
      const drag: Rect = { x: 100, y: 210, width: 200, height: 100 };
      const result = calculateAABBDockSnap(drag, target);

      expect(result.guideline).toBeDefined();
      expect(result.guideline?.y1).toBe(200);
      expect(result.guideline?.y2).toBe(200);
      expect(result.guideline?.x1).toBe(100 - 12); // 88
      expect(result.guideline?.x2).toBe(300 + 12); // 312
    });

    it('generates vertical guideline for right docking with 12px extensions', () => {
      const drag: Rect = { x: 310, y: 100, width: 100, height: 100 };
      const result = calculateAABBDockSnap(drag, target);

      expect(result.guideline).toBeDefined();
      expect(result.guideline?.x1).toBe(300);
      expect(result.guideline?.x2).toBe(300);
      expect(result.guideline?.y1).toBe(100 - 12); // 88
      expect(result.guideline?.y2).toBe(200 + 12); // 212
    });
  });

  describe('Arbitration & Boundary Edge Cases', () => {
    it('does not dock vertically if horizontal projection is disjoint (> threshold)', () => {
      const drag: Rect = { x: 400, y: 210, width: 100, height: 100 };
      const result = calculateAABBDockSnap(drag, target);

      expect(result.isSnapped).toBe(false);
    });

    it('works correctly in negative coordinate spaces', () => {
      const negTarget: Rect = { x: -300, y: -200, width: 100, height: 80 };
      const negDrag: Rect = { x: -305, y: -110, width: 100, height: 80 };
      const result = calculateAABBDockSnap(negDrag, negTarget);

      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('bottom');
      expect(result.snappedX).toBe(-300);
      expect(result.snappedY).toBe(-120);
    });
  });

  describe('Physical Edge Contact Detection (areRectsDocked)', () => {
    const base: Rect = { x: 100, y: 100, width: 200, height: 100 };

    it('returns true when right edge touches within tolerance', () => {
      const rightNeighbor: Rect = { x: 300, y: 100, width: 150, height: 100 };
      expect(areRectsDocked(base, rightNeighbor, 4)).toBe(true);
    });

    it('returns true when bottom edge touches within tolerance', () => {
      const bottomNeighbor: Rect = { x: 100, y: 200, width: 200, height: 120 };
      expect(areRectsDocked(base, bottomNeighbor, 4)).toBe(true);
    });

    it('returns true when left edge touches within tolerance', () => {
      const leftNeighbor: Rect = { x: -50, y: 100, width: 150, height: 100 };
      expect(areRectsDocked(base, leftNeighbor, 4)).toBe(true);
    });

    it('returns true when top edge touches within tolerance', () => {
      const topNeighbor: Rect = { x: 100, y: 0, width: 200, height: 100 };
      expect(areRectsDocked(base, topNeighbor, 4)).toBe(true);
    });

    it('returns false when separated by a distance (e.g., node wires across distance)', () => {
      const distantNode: Rect = { x: 350, y: 100, width: 150, height: 100 };
      expect(areRectsDocked(base, distantNode, 4)).toBe(false);
    });

    it('returns false when adjacent along X but vertically completely disjoint', () => {
      const disjointY: Rect = { x: 300, y: 500, width: 150, height: 100 };
      expect(areRectsDocked(base, disjointY, 4)).toBe(false);
    });
  });

  describe('Strict 4-Way Centered Magnet Snap (calculate4WayCenterSnap)', () => {
    const target: Rect = { x: 100, y: 100, width: 200, height: 100 };
    const drag: Rect = { x: 0, y: 0, width: 120, height: 60 };

    it('snaps strictly to RIGHT CENTER: target.x + target.width and vertically centered', () => {
      // Approach right face
      const moving = { ...drag, x: 310, y: 115 };
      const res = calculate4WayCenterSnap(moving, target, 40);

      expect(res.isSnapped).toBe(true);
      expect(res.side).toBe('right');
      expect(res.alignment).toBe('center');
      expect(res.snappedX).toBe(target.x + target.width); // 300
      expect(res.snappedY).toBe(target.y + (target.height - drag.height) / 2); // 100 + (100 - 60)/2 = 120
    });

    it('snaps strictly to LEFT CENTER: target.x - drag.width and vertically centered', () => {
      // Approach left face
      const moving = { ...drag, x: -30, y: 125 };
      const res = calculate4WayCenterSnap(moving, target, 40);

      expect(res.isSnapped).toBe(true);
      expect(res.side).toBe('left');
      expect(res.alignment).toBe('center');
      expect(res.snappedX).toBe(target.x - drag.width); // 100 - 120 = -20
      expect(res.snappedY).toBe(target.y + (target.height - drag.height) / 2); // 120
    });

    it('snaps strictly to BOTTOM CENTER: target.y + target.height and horizontally centered', () => {
      // Approach bottom face
      const moving = { ...drag, x: 135, y: 210 };
      const res = calculate4WayCenterSnap(moving, target, 40);

      expect(res.isSnapped).toBe(true);
      expect(res.side).toBe('bottom');
      expect(res.alignment).toBe('center');
      expect(res.snappedX).toBe(target.x + (target.width - drag.width) / 2); // 100 + (200 - 120)/2 = 140
      expect(res.snappedY).toBe(target.y + target.height); // 200
    });

    it('snaps strictly to TOP CENTER: target.y - drag.height and horizontally centered', () => {
      // Approach top face
      const moving = { ...drag, x: 145, y: 30 };
      const res = calculate4WayCenterSnap(moving, target, 40);

      expect(res.isSnapped).toBe(true);
      expect(res.side).toBe('top');
      expect(res.alignment).toBe('center');
      expect(res.snappedX).toBe(target.x + (target.width - drag.width) / 2); // 140
      expect(res.snappedY).toBe(target.y - drag.height); // 100 - 60 = 40
    });

    it('does not snap when distance exceeds threshold', () => {
      const farAway = { ...drag, x: 500, y: 500 };
      const res = calculate4WayCenterSnap(farAway, target, 40);
      expect(res.isSnapped).toBe(false);
    });
  });

  describe('Edge Auto-Rerouting on Docking (rerouteEdgesOnDock)', () => {
    describe('getBestAvailableOuterPort', () => {
      it('chooses top when horizontal contact occurs and top is free', () => {
        const port = getBestAvailableOuterPort('right', new Set());
        expect(port).toBe('top');
      });

      it('chooses bottom when horizontal contact occurs and top is already occupied', () => {
        const port = getBestAvailableOuterPort('right', new Set(['top']));
        expect(port).toBe('bottom');
      });

      it('chooses opposite side (left) when horizontal contact occurs and both top & bottom are occupied', () => {
        const port = getBestAvailableOuterPort('right', new Set(['top', 'bottom']));
        expect(port).toBe('left');
      });

      it('chooses right when vertical contact occurs and right is free', () => {
        const port = getBestAvailableOuterPort('bottom', new Set());
        expect(port).toBe('right');
      });

      it('chooses left when vertical contact occurs and right is occupied', () => {
        const port = getBestAvailableOuterPort('bottom', new Set(['right']));
        expect(port).toBe('left');
      });

      it('chooses opposite side (top) when vertical contact occurs and both right & left are occupied', () => {
        const port = getBestAvailableOuterPort('bottom', new Set(['right', 'left']));
        expect(port).toBe('top');
      });
    });

    describe('rerouteEdgesOnDock Execution', () => {
      it('reroutes edge trapped on target right face and dragged left face smoothly to outer ports', () => {
        const edges: AtollEdge[] = [
          // Trapped edge on targetNode right port
          {
            id: 'edge-1',
            sourceNodeId: 'node-target',
            sourcePort: 'right',
            targetNodeId: 'node-other-1',
            targetPort: 'left',
          },
          // Trapped edge on draggedNode left port
          {
            id: 'edge-2',
            sourceNodeId: 'node-other-2',
            sourcePort: 'right',
            targetNodeId: 'node-dragged',
            targetPort: 'left',
          },
          // Unrelated edge
          {
            id: 'edge-3',
            sourceNodeId: 'node-unrelated',
            sourcePort: 'bottom',
            targetNodeId: 'node-other-3',
            targetPort: 'top',
          },
        ];

        const { updatedEdges, reroutedCount } = rerouteEdgesOnDock(edges, {
          targetNodeId: 'node-target',
          targetContactPort: 'right',
          draggedNodeId: 'node-dragged',
          draggedContactPort: 'left',
        });

        expect(reroutedCount).toBe(2);

        const edge1 = updatedEdges.find((e) => e.id === 'edge-1');
        expect(edge1?.sourcePort).toBe('top'); // Moved out of right to top!
        expect(edge1?.targetPort).toBe('left');

        const edge2 = updatedEdges.find((e) => e.id === 'edge-2');
        expect(edge2?.targetPort).toBe('top'); // Moved out of left to top!
        expect(edge2?.sourcePort).toBe('right');

        const edge3 = updatedEdges.find((e) => e.id === 'edge-3');
        expect(edge3?.sourcePort).toBe('bottom');
        expect(edge3?.targetPort).toBe('top');
      });

      it('returns 0 reroutedCount and leaves edges untouched when no edges occupy contact ports', () => {
        const edges: AtollEdge[] = [
          {
            id: 'edge-1',
            sourceNodeId: 'node-target',
            sourcePort: 'top',
            targetNodeId: 'node-other',
            targetPort: 'bottom',
          },
        ];

        const { updatedEdges, reroutedCount } = rerouteEdgesOnDock(edges, {
          targetNodeId: 'node-target',
          targetContactPort: 'right',
          draggedNodeId: 'node-dragged',
          draggedContactPort: 'left',
        });

        expect(reroutedCount).toBe(0);
        expect(updatedEdges[0].sourcePort).toBe('top');
      });

      it('removes any direct edge between the two docking blocks upon docking', () => {
        const edges: AtollEdge[] = [
          {
            id: 'edge-direct-1',
            sourceNodeId: 'node-target',
            sourcePort: 'right',
            targetNodeId: 'node-dragged',
            targetPort: 'left',
          },
          {
            id: 'edge-external',
            sourceNodeId: 'node-target',
            sourcePort: 'left',
            targetNodeId: 'node-other',
            targetPort: 'right',
          },
        ];

        const { updatedEdges, removedEdgeIds, reroutedCount } = rerouteEdgesOnDock(edges, {
          targetNodeId: 'node-target',
          targetContactPort: 'right',
          draggedNodeId: 'node-dragged',
          draggedContactPort: 'left',
        });

        expect(removedEdgeIds).toEqual(['edge-direct-1']);
        expect(updatedEdges.length).toBe(1);
        expect(updatedEdges[0].id).toBe('edge-external');
      });
    });
  });

  describe('Dynamic Cluster Reflow on Box Resize (getDockSide & reflowDockedCluster)', () => {
    it('pushes bottom-docked neighbor down and re-centers right/left neighbors vertically when height grows', () => {
      const prevRects: Record<string, Rect> = {
        center: { x: 200, y: 200, width: 260, height: 120 },
        bottom: { x: 200, y: 320, width: 260, height: 100 },
        right: { x: 460, y: 220, width: 200, height: 80 }, // vertically centered at y = 200 + (120-80)/2 = 220
        left: { x: 0, y: 220, width: 200, height: 80 },
      };

      expect(getDockSide(prevRects.center, prevRects.bottom)).toBe('bottom');
      expect(getDockSide(prevRects.center, prevRects.right)).toBe('right');
      expect(getDockSide(prevRects.center, prevRects.left)).toBe('left');

      const moved = reflowDockedCluster('center', prevRects, {
        x: 200,
        y: 200,
        width: 260,
        height: 220, // +100px taller
      });

      expect(moved.bottom).toEqual({ x: 200, y: 420 }); // 200 + 220
      expect(moved.right).toEqual({ x: 460, y: 270 }); // 200 + (220 - 80) / 2
      expect(moved.left).toEqual({ x: 0, y: 270 });
    });

    it('pulls bottom-docked neighbor back up flush when height shrinks', () => {
      const prevRects: Record<string, Rect> = {
        center: { x: 100, y: 100, width: 260, height: 240 },
        bottom: { x: 100, y: 340, width: 260, height: 100 },
      };

      const moved = reflowDockedCluster('center', prevRects, {
        x: 100,
        y: 100,
        width: 260,
        height: 140,
      });

      expect(moved.bottom).toEqual({ x: 100, y: 240 });
    });

    it('pushes/pulls right-docked neighbor and re-centers top/bottom neighbors horizontally when width changes', () => {
      const prevRects: Record<string, Rect> = {
        center: { x: 200, y: 200, width: 260, height: 140 },
        right: { x: 460, y: 220, width: 200, height: 100 },
        top: { x: 230, y: 100, width: 200, height: 100 }, // centered: 200 + (260-200)/2 = 230
        bottom: { x: 230, y: 340, width: 200, height: 100 },
      };

      const grown = reflowDockedCluster('center', prevRects, {
        x: 200,
        y: 200,
        width: 460,
        height: 140,
      });
      expect(grown.right).toEqual({ x: 660, y: 220 });
      expect(grown.top).toEqual({ x: 330, y: 100 }); // 200 + (460 - 200) / 2
      expect(grown.bottom).toEqual({ x: 330, y: 340 });

      const prevGrown: Record<string, Rect> = {
        center: { x: 200, y: 200, width: 460, height: 140 },
        right: { x: 660, y: 220, width: 200, height: 100 },
        top: { x: 330, y: 100, width: 200, height: 100 },
        bottom: { x: 330, y: 340, width: 200, height: 100 },
      };
      const shrunk = reflowDockedCluster('center', prevGrown, {
        x: 200,
        y: 200,
        width: 260,
        height: 140,
      });
      expect(shrunk.right).toEqual({ x: 460, y: 220 });
      expect(shrunk.top).toEqual({ x: 230, y: 100 });
      expect(shrunk.bottom).toEqual({ x: 230, y: 340 });
    });

    it('propagates transitively through multi-hop chains (A -> B -> C) without overlap or detachment', () => {
      const prevRects: Record<string, Rect> = {
        a: { x: 0, y: 0, width: 200, height: 100 },
        b: { x: 0, y: 100, width: 200, height: 100 },
        c: { x: 0, y: 200, width: 200, height: 100 },
        d: { x: 200, y: 200, width: 200, height: 100 },
      };

      const moved = reflowDockedCluster('a', prevRects, {
        x: 0,
        y: 0,
        width: 300,
        height: 180,
      });

      expect(moved.b).toEqual({ x: 50, y: 180 });
      expect(moved.c).toEqual({ x: 50, y: 280 });
      expect(moved.d).toEqual({ x: 250, y: 280 });
    });

    it('terminates cleanly on a closed 2x2 docked grid and leaves undocked blocks untouched', () => {
      const prevRects: Record<string, Rect> = {
        tl: { x: 0, y: 0, width: 200, height: 100 },
        tr: { x: 200, y: 0, width: 200, height: 100 },
        bl: { x: 0, y: 100, width: 200, height: 100 },
        br: { x: 200, y: 100, width: 200, height: 100 },
        far: { x: 900, y: 900, width: 260, height: 140 },
      };

      const moved = reflowDockedCluster('tl', prevRects, {
        x: 0,
        y: 0,
        width: 280,
        height: 160,
      });

      expect(moved.tr).toEqual({ x: 280, y: 30 });
      expect(moved.bl).toEqual({ x: 40, y: 160 });
      // `tr` is visited before `bl` in BFS, so `br` stays flush below `tr` without overlapping `tl` or `bl`
      expect(moved.br).toEqual({ x: 280, y: 130 });
      expect(moved.far).toBeUndefined();
    });
  });
});


