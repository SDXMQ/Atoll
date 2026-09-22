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
  { keys: ['⌘', 'K'], desc: '아이디어 퀵 캡처 바 열기 / 닫기' },
  { keys: ['ESC'], desc: '열린 모달 / 캡처 바 닫기' },
  { keys: ['Enter'], desc: '캡처 바에서 입력 내용 캔버스 사출' },
  { keys: ['Space', '+', 'Drag'], desc: '캔버스 무한 팬 이동' },
  { keys: ['Wheel'], desc: '캔버스 줌 인 / 줌 아웃' },
  { keys: ['Double', 'Click'], desc: '노드 타이틀 및 본문 인라인 편집' },
];

export function ShortcutsModal({ open, onOpenChange }: ShortcutsModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2 mb-1">
            <div className="w-8 h-8 rounded-xl bg-lime-400/10 border border-lime-400/30 flex items-center justify-center text-lime-400">
              <Keyboard className="w-4 h-4" />
            </div>
            <div>
              <DialogTitle>키보드 단축키 가이드</DialogTitle>
              <DialogDescription>
                Project Atoll 워크스페이스를 마찰 없이 조작하는 단축키 목록입니다.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <Separator className="my-1" />

        <div className="flex flex-col gap-2.5 py-1">
          {SHORTCUTS.map((item, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between text-xs py-1 px-1.5 rounded-lg hover:bg-white/5 transition-colors"
            >
              <span className="text-zinc-300 font-medium">{item.desc}</span>
              <div className="flex items-center gap-1">
                {item.keys.map((k, kIdx) => (
                  <Kbd key={kIdx}>{k}</Kbd>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-2 p-3 rounded-xl bg-zinc-950/60 border border-white/5 text-[11px] text-zinc-400 leading-relaxed">
          💡 <strong className="text-zinc-200">Tip:</strong> 노드의 상하좌우 라임색 포트를 드래그하여 다른 노드의 포트로 연결선을 만들 수 있습니다.
        </div>
      </DialogContent>
    </Dialog>
  );
}
