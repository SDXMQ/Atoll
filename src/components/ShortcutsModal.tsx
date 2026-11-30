import { useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { Kbd } from './ui/kbd';
import { Separator } from './ui/separator';
import { Keyboard } from 'lucide-react';
import { isApplePlatform } from '../hooks/useAccessibilityPrefs';

interface ShortcutsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ShortcutsModal({ open, onOpenChange }: ShortcutsModalProps) {
  const shortcuts = useMemo(() => {
    const isApple = isApplePlatform();
    const mod = isApple ? '⌘' : 'Ctrl';
    const alt = isApple ? '⌥' : 'Alt';

    return [
      { keys: [mod, 'S'], desc: '즉시 클라우드 저장' },
      { keys: [mod, 'Z'], desc: '실행 취소 (Undo)' },
      { keys: isApple ? [mod, '⇧', 'Z'] : [mod, 'Y'], desc: '다시 실행 (Redo)' },
      { keys: [mod, 'K'], desc: '검색 / 빠른 캡처' },
      { keys: ['?'], desc: '단축키 안내 열기' },
      { keys: ['Enter'], desc: '입력 저장 / 블럭 편집' },
      { keys: ['Shift', '+', 'Enter'], desc: '본문 줄바꿈' },
      { keys: [alt, '+', 'Tab'], desc: '제목 ↔ 본문 빠른 이동' },
      { keys: ['Double', 'Click'], desc: '하위 페이지 진입' },
      { keys: [`${alt}/Shift`, '+', 'Drag'], desc: '스냅 떼기' },
      { keys: ['Right', 'Click'], desc: '컨텍스트 메뉴 열기' },
      { keys: ['Drag', 'Block'], desc: '스냅 덩어리 함께 이동' },
      { keys: ['+', 'Click'], desc: '4방향 연관 블럭 스냅 생성' },
      { keys: ['Port', 'Drag'], desc: '블럭 간 노드 연결' },
      { keys: ['Space', '+', 'Drag'], desc: '캔버스 이동' },
      { keys: ['ESC'], desc: '닫기 / 편집 취소' },
    ];
  }, []);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm p-5 max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2 mb-1">
            <div className="w-7 h-7 rounded-[4px] bg-[var(--surface-chip)] flex items-center justify-center text-[var(--ink-primary)]">
              <Keyboard className="w-4 h-4" aria-hidden="true" />
            </div>
            <DialogTitle className="text-sm font-semibold">단축키 안내</DialogTitle>
          </div>
          <DialogDescription className="sr-only">
            Atoll 캔버스에서 사용할 수 있는 키보드 단축키 및 포인터 제스처 안내표입니다.
          </DialogDescription>
        </DialogHeader>

        <Separator className="my-1" />

        <div className="py-1">
          <table className="w-full text-xs border-collapse">
            <caption className="sr-only">단축키 안내표</caption>
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-left text-xs text-[var(--ink-primary)]">
                <th scope="col" className="py-2 px-1 font-semibold">
                  동작 설명
                </th>
                <th scope="col" className="py-2 px-1 font-semibold text-right">
                  단축키
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {shortcuts.map((item, idx) => (
                <tr
                  key={idx}
                  className="hover:bg-[var(--surface-hover)] transition-colors"
                >
                  <td className="py-2 px-1 text-[var(--ink-secondary)] text-xs">
                    {item.desc}
                  </td>
                  <td className="py-2 px-1 text-right">
                    <div className="inline-flex items-center justify-end gap-1">
                      {item.keys.map((k, kIdx) => (
                        <Kbd key={kIdx}>{k}</Kbd>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DialogContent>
    </Dialog>
  );
}
