import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from './ui/dialog';
import { Kbd } from './ui/kbd';
import { Separator } from './ui/separator';
import { Keyboard } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const SHORTCUTS = [
  { keys: ['Enter'], desc: '첫 화면에서 입력한 생각 캔버스에 블럭으로 즉시 저장' },
  { keys: ['+', 'Button'], desc: '블럭의 상하좌우 포트에서 연관 블럭 스냅 생성' },
  { keys: ['Port', 'Drag'], desc: '동떨어진 블럭 간 3차 베지어 노드식 배선 연결' },
  { keys: ['Double', 'Click'], desc: '블럭 제목 및 내용 즉시 인라인 수정' },
  { keys: ['⌘', 'K'], desc: '아이디어 빠른 검색 / 캡처 바 열기' },
  { keys: ['ESC'], desc: '열린 모달 / 캡처 창 닫기' },
  { keys: ['Space', '+', 'Drag'], desc: '캔버스 무한 공간 팬 이동' },
  { keys: ['Wheel'], desc: '캔버스 부드러운 줌 인 / 줌 아웃' },
];

export function ShortcutsModal({ open, onOpenChange }: ShortcutsModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-white border border-[#DDE6ED] shadow-xl">
        <DialogHeader>
          <div className="flex items-center gap-2 mb-1">
            <div className="w-8 h-8 rounded-xl bg-[#DDE6ED] flex items-center justify-center text-[#27374D]">
              <Keyboard className="w-4 h-4" />
            </div>
            <div>
              <DialogTitle className="text-[#27374D]">키보드 & 마우스 안내</DialogTitle>
              <DialogDescription className="text-[#526D82]">
                생각을 자유롭게 확장하고 연결하는 인터랙션 단축키입니다.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <Separator className="my-1" />

        <div className="flex flex-col gap-2 py-1">
          {SHORTCUTS.map((item, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between text-xs py-1 px-1.5 rounded-lg hover:bg-[#DDE6ED]/50 transition-colors"
            >
              <span className="text-[#27374D] font-medium">{item.desc}</span>
              <div className="flex items-center gap-1">
                {item.keys.map((k, kIdx) => (
                  <Kbd key={kIdx}>{k}</Kbd>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-2 p-3 rounded-xl bg-[#F8FAFC] border border-[#DDE6ED] text-[11px] text-[#526D82] leading-relaxed">
          💡 <strong className="text-[#27374D]">Tip:</strong> 블럭의 모서리 포트에 마우스를 올리면 나타나는 <strong className="text-[#27374D]">[+]</strong> 버튼을 누르면 해당 방향으로 바로 연관 아이디어가 스냅되어 생성됩니다.
        </div>
      </DialogContent>
    </Dialog>
  );
}
