import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { Kbd } from './ui/kbd';
import { Separator } from './ui/separator';
import { Keyboard } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const SHORTCUTS = [
  { keys: ['⌘/Ctrl', 'S'], desc: '즉시 클라우드 저장' },
  { keys: ['⌘/Ctrl', 'Z'], desc: '실행 취소 (Undo)' },
  { keys: ['⌘/Ctrl', '⇧', 'Z'], desc: '다시 실행 (Redo)' },
  { keys: ['Enter'], desc: '생각 저장 / 입력 컨펌' },
  { keys: ['Shift', '+', 'Enter'], desc: '본문 줄바꿈' },
  { keys: ['Tab', '/', 'Alt+Tab'], desc: '제목 ↔ 본문 이동' },
  { keys: ['Double', 'Click'], desc: '하위 페이지 진입' },
  { keys: ['Alt/Shift', '+', 'Drag'], desc: '스냅 떼기' },
  { keys: ['Click'], desc: '블럭 내용 편집' },
  { keys: ['Drag', 'Block'], desc: '스냅 덩어리 함께 이동' },
  { keys: ['Drag', 'Near'], desc: '블럭 간 자석 스냅 도킹' },
  { keys: ['+', 'Click'], desc: '4방향 연관 블럭 스냅 생성' },
  { keys: ['Port', 'Drag'], desc: '블럭 간 노드 연결' },
  { keys: ['⌘', 'K'], desc: '검색 / 캡처' },
  { keys: ['ESC'], desc: '닫기' },
  { keys: ['Space', '+', 'Drag'], desc: '캔버스 이동' },
];

export function ShortcutsModal({ open, onOpenChange }: ShortcutsModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xs bg-white border border-[#DDE6ED] shadow-md rounded-[4px] p-5">
        <DialogHeader>
          <div className="flex items-center gap-2 mb-1">
            <div className="w-6 h-6 rounded-[2px] bg-[#DDE6ED] flex items-center justify-center text-[#27374D]">
              <Keyboard className="w-3.5 h-3.5" />
            </div>
            <DialogTitle className="text-sm font-semibold text-[#27374D]">단축키 안내</DialogTitle>
          </div>
        </DialogHeader>

        <Separator className="my-1" />

        <div className="py-1">
          <table className="w-full text-xs border-collapse">
            <caption className="sr-only">단축키 안내표</caption>
            <thead>
              <tr className="border-b border-[#DDE6ED] text-left text-[11px] text-[#27374D]">
                <th scope="col" className="py-1.5 px-1 font-semibold">
                  동작 설명
                </th>
                <th scope="col" className="py-1.5 px-1 font-semibold text-right">
                  단축키
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DDE6ED]/50">
              {SHORTCUTS.map((item, idx) => (
                <tr
                  key={idx}
                  className="hover:bg-[#DDE6ED]/40 transition-colors"
                >
                  <td className="py-1.5 px-1 text-[#526D82] text-[11px]">
                    {item.desc}
                  </td>
                  <td className="py-1.5 px-1 text-right">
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
