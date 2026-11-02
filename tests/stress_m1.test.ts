import { describe, it, expect } from 'vitest';
import {
  calculateAABBDockSnap,
  Rect,
  DockSide,
  Alignment,
} from '../src/math/docking';

describe('Empirical Stress Harness: src/math/docking.ts', () => {
  const targetRect: Rect = { x: 200, y: 150, width: 300, height: 200 };

  // =========================================================================
  // 1. Exact 28px Threshold Boundaries (28.000 vs 28.001)
  // =========================================================================
  describe('Boundary Threshold: 28.000 vs 28.001 on all 4 directions', () => {
    const W = 100;
    const H = 80;

    describe('BOTTOM boundary', () => {
      it('snaps at bottom distance 27.999', () => {
        const drag: Rect = { x: 200, y: targetRect.y + targetRect.height + 27.999, width: W, height: H };
        const result = calculateAABBDockSnap(drag, targetRect);
        expect(result.isSnapped).toBe(true);
        expect(result.side).toBe('bottom');
        expect(result.snappedY).toBe(targetRect.y + targetRect.height);
      });

      it('snaps at bottom distance exactly 28.000', () => {
        const drag: Rect = { x: 200, y: targetRect.y + targetRect.height + 28.000, width: W, height: H };
        const result = calculateAABBDockSnap(drag, targetRect);
        expect(result.isSnapped).toBe(true);
        expect(result.side).toBe('bottom');
        expect(result.snappedY).toBe(targetRect.y + targetRect.height);
      });

      it('does NOT snap at bottom distance 28.001', () => {
        const drag: Rect = { x: 200, y: targetRect.y + targetRect.height + 28.001, width: W, height: H };
        const result = calculateAABBDockSnap(drag, targetRect);
        expect(result.isSnapped).toBe(false);
      });

      it('snaps when penetrating target bottom edge by 28.000', () => {
        const drag: Rect = { x: 200, y: targetRect.y + targetRect.height - 28.000, width: W, height: H };
        const result = calculateAABBDockSnap(drag, targetRect);
        expect(result.isSnapped).toBe(true);
        expect(result.side).toBe('bottom');
      });

      it('does NOT snap when penetrating target bottom edge by 28.001', () => {
        // Provided it does not trigger TOP docking
        // targetRect.y + targetRect.height - 28.001 = 350 - 28.001 = 321.999
        // drag bottom = 321.999 + 80 = 401.999. target.y = 150. Top dist = 401.999 - 150 = 251.999 (no top snap)
        const drag: Rect = { x: 200, y: targetRect.y + targetRect.height - 28.001, width: W, height: H };
        const result = calculateAABBDockSnap(drag, targetRect);
        expect(result.isSnapped).toBe(false);
      });
    });

    describe('TOP boundary', () => {
      it('snaps at top distance exactly 28.000', () => {
        // dragRect bottom is targetRect.y - 28.000 -> dragRect.y = targetRect.y - H - 28.000
        const drag: Rect = { x: 200, y: targetRect.y - H - 28.000, width: W, height: H };
        const result = calculateAABBDockSnap(drag, targetRect);
        expect(result.isSnapped).toBe(true);
        expect(result.side).toBe('top');
        expect(result.snappedY).toBe(targetRect.y - H);
      });

      it('does NOT snap at top distance 28.001', () => {
        const drag: Rect = { x: 200, y: targetRect.y - H - 28.001, width: W, height: H };
        const result = calculateAABBDockSnap(drag, targetRect);
        expect(result.isSnapped).toBe(false);
      });
    });

    describe('RIGHT boundary', () => {
      it('snaps at right distance exactly 28.000', () => {
        const drag: Rect = { x: targetRect.x + targetRect.width + 28.000, y: 200, width: W, height: H };
        const result = calculateAABBDockSnap(drag, targetRect);
        expect(result.isSnapped).toBe(true);
        expect(result.side).toBe('right');
        expect(result.snappedX).toBe(targetRect.x + targetRect.width);
      });

      it('does NOT snap at right distance 28.001', () => {
        const drag: Rect = { x: targetRect.x + targetRect.width + 28.001, y: 200, width: W, height: H };
        const result = calculateAABBDockSnap(drag, targetRect);
        expect(result.isSnapped).toBe(false);
      });
    });

    describe('LEFT boundary', () => {
      it('snaps at left distance exactly 28.000', () => {
        const drag: Rect = { x: targetRect.x - W - 28.000, y: 200, width: W, height: H };
        const result = calculateAABBDockSnap(drag, targetRect);
        expect(result.isSnapped).toBe(true);
        expect(result.side).toBe('left');
        expect(result.snappedX).toBe(targetRect.x - W);
      });

      it('does NOT snap at left distance 28.001', () => {
        const drag: Rect = { x: targetRect.x - W - 28.001, y: 200, width: W, height: H };
        const result = calculateAABBDockSnap(drag, targetRect);
        expect(result.isSnapped).toBe(false);
      });
    });

    describe('Alignment boundary threshold (28.000 vs 28.001)', () => {
      it('snaps to START alignment at offset 28.000, but not at 28.001', () => {
        // Dock to bottom, offset X by 28.000 from target.x
        const dragPass: Rect = { x: targetRect.x + 28.000, y: targetRect.y + targetRect.height + 10, width: 80, height: 60 };
        const resPass = calculateAABBDockSnap(dragPass, targetRect);
        expect(resPass.alignment).toBe('start');
        expect(resPass.snappedX).toBe(targetRect.x);

        const dragFail: Rect = { x: targetRect.x + 28.001, y: targetRect.y + targetRect.height + 10, width: 80, height: 60 };
        const resFail = calculateAABBDockSnap(dragFail, targetRect);
        // Should not be start alignment (could be center/end or undefined)
        expect(resFail.alignment).not.toBe('start');
      });

      it('snaps to END alignment at offset 28.000, but not at 28.001', () => {
        const expectedX = targetRect.x + targetRect.width - 80;
        const dragPass: Rect = { x: expectedX - 28.000, y: targetRect.y + targetRect.height + 10, width: 80, height: 60 };
        const resPass = calculateAABBDockSnap(dragPass, targetRect);
        expect(resPass.alignment).toBe('end');
        expect(resPass.snappedX).toBe(expectedX);

        const dragFail: Rect = { x: expectedX - 28.001, y: targetRect.y + targetRect.height + 10, width: 80, height: 60 };
        const resFail = calculateAABBDockSnap(dragFail, targetRect);
        expect(resFail.alignment).not.toBe('end');
      });

      it('snaps to CENTER alignment at offset 28.000, but not at 28.001', () => {
        const expectedX = targetRect.x + (targetRect.width - 80) / 2;
        const dragPass: Rect = { x: expectedX + 28.000, y: targetRect.y + targetRect.height + 10, width: 80, height: 60 };
        const resPass = calculateAABBDockSnap(dragPass, targetRect);
        expect(resPass.alignment).toBe('center');
        expect(resPass.snappedX).toBe(expectedX);

        const dragFail: Rect = { x: expectedX + 28.001, y: targetRect.y + targetRect.height + 10, width: 80, height: 60 };
        const resFail = calculateAABBDockSnap(dragFail, targetRect);
        expect(resFail.alignment).not.toBe('center');
      });
    });
  });

  // =========================================================================
  // 2. 4-Direction Snaps x 3 Alignments Matrix (12 Combinations)
  // =========================================================================
  describe('Full 4x3 Snap Matrix (12 combinations)', () => {
    const target: Rect = { x: 100, y: 100, width: 200, height: 160 };
    const dragW = 100;
    const dragH = 80;

    const directions: DockSide[] = ['bottom', 'top', 'right', 'left'];
    const alignments: Alignment[] = ['start', 'center', 'end'];

    directions.forEach((side) => {
      alignments.forEach((align) => {
        it(`correctly snaps: side=${side}, alignment=${align}`, () => {
          let testX = 0;
          let testY = 0;
          let expectedSnapX = 0;
          let expectedSnapY = 0;

          // Compute exact snapped target positions
          if (side === 'bottom') {
            testY = target.y + target.height + 10;
            expectedSnapY = target.y + target.height;
            if (align === 'start') {
              testX = target.x + 5;
              expectedSnapX = target.x;
            } else if (align === 'center') {
              testX = target.x + (target.width - dragW) / 2 + 5;
              expectedSnapX = target.x + (target.width - dragW) / 2;
            } else {
              testX = target.x + target.width - dragW - 5;
              expectedSnapX = target.x + target.width - dragW;
            }
          } else if (side === 'top') {
            testY = target.y - dragH - 10;
            expectedSnapY = target.y - dragH;
            if (align === 'start') {
              testX = target.x + 5;
              expectedSnapX = target.x;
            } else if (align === 'center') {
              testX = target.x + (target.width - dragW) / 2 + 5;
              expectedSnapX = target.x + (target.width - dragW) / 2;
            } else {
              testX = target.x + target.width - dragW - 5;
              expectedSnapX = target.x + target.width - dragW;
            }
          } else if (side === 'right') {
            testX = target.x + target.width + 10;
            expectedSnapX = target.x + target.width;
            if (align === 'start') {
              testY = target.y + 5;
              expectedSnapY = target.y;
            } else if (align === 'center') {
              testY = target.y + (target.height - dragH) / 2 + 5;
              expectedSnapY = target.y + (target.height - dragH) / 2;
            } else {
              testY = target.y + target.height - dragH - 5;
              expectedSnapY = target.y + target.height - dragH;
            }
          } else if (side === 'left') {
            testX = target.x - dragW - 10;
            expectedSnapX = target.x - dragW;
            if (align === 'start') {
              testY = target.y + 5;
              expectedSnapY = target.y;
            } else if (align === 'center') {
              testY = target.y + (target.height - dragH) / 2 + 5;
              expectedSnapY = target.y + (target.height - dragH) / 2;
            } else {
              testY = target.y + target.height - dragH - 5;
              expectedSnapY = target.y + target.height - dragH;
            }
          }

          const result = calculateAABBDockSnap({ x: testX, y: testY, width: dragW, height: dragH }, target);

          expect(result.isSnapped).toBe(true);
          expect(result.side).toBe(side);
          expect(result.alignment).toBe(align);
          expect(result.snappedX).toBe(expectedSnapX);
          expect(result.snappedY).toBe(expectedSnapY);
          expect(result.guideline).toBeDefined();

          if (side === 'bottom' || side === 'top') {
            // Horizontal guideline
            const seamY = side === 'bottom' ? target.y + target.height : target.y;
            expect(result.guideline?.y1).toBe(seamY);
            expect(result.guideline?.y2).toBe(seamY);
            expect(result.guideline?.x1).toBe(Math.min(expectedSnapX, target.x) - 12);
            expect(result.guideline?.x2).toBe(Math.max(expectedSnapX + dragW, target.x + target.width) + 12);
          } else {
            // Vertical guideline
            const seamX = side === 'right' ? target.x + target.width : target.x;
            expect(result.guideline?.x1).toBe(seamX);
            expect(result.guideline?.x2).toBe(seamX);
            expect(result.guideline?.y1).toBe(Math.min(expectedSnapY, target.y) - 12);
            expect(result.guideline?.y2).toBe(Math.max(expectedSnapY + dragH, target.y + target.height) + 12);
          }
        });
      });
    });
  });

  // =========================================================================
  // 3. Guideline Calculations: Varying Sizes & Negative Coordinates
  // =========================================================================
  describe('Guideline calculations with extreme sizes and negative coordinates', () => {
    it('handles giant drag rectangle docking to small target', () => {
      const smallTarget: Rect = { x: 50, y: 50, width: 20, height: 20 };
      const giantDrag: Rect = { x: 0, y: 75, width: 800, height: 500 };

      const result = calculateAABBDockSnap(giantDrag, smallTarget);
      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('bottom');
      expect(result.guideline).toBeDefined();
      expect(result.guideline?.x1).toBe(-12);
      expect(result.guideline?.x2).toBe(800 + 12);
      expect(result.guideline?.y1).toBe(70);
      expect(result.guideline?.y2).toBe(70);
    });

    it('handles small drag rectangle docking to giant target', () => {
      const giantTarget: Rect = { x: 100, y: 100, width: 1000, height: 800 };
      const smallDrag: Rect = { x: 1105, y: 105, width: 30, height: 30 };

      const result = calculateAABBDockSnap(smallDrag, giantTarget);
      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('right');
      expect(result.snappedX).toBe(1100);
      expect(result.guideline?.x1).toBe(1100);
      expect(result.guideline?.x2).toBe(1100);
      expect(result.guideline?.y1).toBe(100 - 12);
      expect(result.guideline?.y2).toBe(900 + 12);
    });

    it('operates identically in deeply negative coordinate quadrant', () => {
      const negTarget: Rect = { x: -800, y: -600, width: 200, height: 150 };
      // Right edge is -600, bottom edge is -450
      const negDrag: Rect = { x: -800, y: -435, width: 120, height: 90 };

      const result = calculateAABBDockSnap(negDrag, negTarget);
      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('bottom');
      expect(result.snappedY).toBe(-450);
      expect(result.snappedX).toBe(-800); // start alignment
      expect(result.guideline?.y1).toBe(-450);
      expect(result.guideline?.y2).toBe(-450);
      expect(result.guideline?.x1).toBe(-800 - 12); // -812
      expect(result.guideline?.x2).toBe(-600 + 12); // -588
    });

    it('correctly handles rectangles that cross origin (x=0, y=0)', () => {
      const crossTarget: Rect = { x: -100, y: -50, width: 200, height: 100 }; // spans [-100, 100], [-50, 50]
      const crossDrag: Rect = { x: 105, y: -10, width: 80, height: 40 };

      const result = calculateAABBDockSnap(crossDrag, crossTarget);
      expect(result.isSnapped).toBe(true);
      expect(result.side).toBe('right');
      expect(result.snappedX).toBe(100);
      expect(result.guideline?.x1).toBe(100);
      expect(result.guideline?.x2).toBe(100);
      expect(result.guideline?.y1).toBe(-50 - 12);
      expect(result.guideline?.y2).toBe(50 + 12);
    });
  });

  // =========================================================================
  // 4. Docking Arbitration Tie-Breaking & Secondary Overlap Threshold
  // =========================================================================
  describe('Docking Arbitration & Secondary Overlap Threshold', () => {
    const target: Rect = { x: 100, y: 100, width: 200, height: 200 };

    it('breaks ties deterministically favoring bottom > top > right > left when scores match', () => {
      const drag: Rect = { x: 310, y: 310, width: 200, height: 200 };
      const res = calculateAABBDockSnap(drag, target);

      expect(res.isSnapped).toBe(true);
      expect(res.side).toBe('bottom');
    });

    it('honors secondary horizontal projection detachment boundary: 28.000 vs 28.001', () => {
      const dragSnap: Rect = { x: 328.000, y: 310, width: 50, height: 50 };
      const resSnap = calculateAABBDockSnap(dragSnap, target);
      expect(resSnap.isSnapped).toBe(true);
      expect(resSnap.side).toBe('bottom');

      const dragNoSnap: Rect = { x: 328.001, y: 310, width: 50, height: 50 };
      const resNoSnap = calculateAABBDockSnap(dragNoSnap, target);
      expect(resNoSnap.isSnapped).toBe(false);
    });
  });
});

