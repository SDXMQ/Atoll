import { useState, useEffect } from 'react';
import { Command } from 'cmdk';
import { useAtollStoreInstance } from '../hooks/useAtollStore';
import {
  Sparkles,
  X,
  Lightbulb,
  Code2,
  Eye,
  CornerDownLeft,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'sonner';
import { Kbd } from './ui/kbd';

interface QuickCaptureBarProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

type CaptureType = 'memo' | 'code' | 'preview';

export function QuickCaptureBar({
  open: controlledOpen,
  onOpenChange,
}: QuickCaptureBarProps) {
  const [internalOpen, setInternalOpen] = useState(true);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;

  const setOpen = (newOpen: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof newOpen === 'function' ? newOpen(open) : newOpen;
    if (!isControlled) {
      setInternalOpen(resolved);
    }
    onOpenChange?.(resolved);
  };

  const [inputValue, setInputValue] = useState('');
  const [selectedType, setSelectedType] = useState<CaptureType>('memo');
  const store = useAtollStoreInstance();

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('keydown', down);
    return () => document.removeEventListener('keydown', down);
  }, [open, isControlled]);

  const handleCapture = (forcedType?: CaptureType, forcedTitle?: string) => {
    const titleToUse = (forcedTitle || inputValue).trim();
    if (!titleToUse) return;

    const typeToUse = forcedType || selectedType;
    const x = window.innerWidth / 2 - 120 + (Math.random() * 60 - 30);
    const y = window.innerHeight / 2 - 60 + (Math.random() * 60 - 30);

    const defaultContent =
      typeToUse === 'code'
        ? `// 즉시 실행 가능한 JavaScript\nconst title = "${titleToUse}";\nconsole.log("실행 중:", title);\nreturn { status: "ok", title };`
        : '';

    store.addNode({
      id: `node-${Date.now()}`,
      type: typeToUse,
      x,
      y,
      width: typeToUse === 'code' ? 280 : 240,
      height: typeToUse === 'code' ? 200 : 120,
      title: titleToUse,
      content: defaultContent,
    });

    setInputValue('');
    toast.success(`'${titleToUse}' (${typeToUse}) 카드가 캔버스에 추가되었습니다!`);
    setOpen(false);
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[300] flex items-start justify-center pt-24 px-4 bg-black/40 backdrop-blur-xs">
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -16 }}
            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            className="w-full max-w-xl"
          >
            <Command
              className="flex flex-col overflow-hidden bg-zinc-900/95 backdrop-blur-2xl border border-white/15 rounded-2xl shadow-2xl ring-1 ring-white/10"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleCapture();
                }
              }}
            >
              {/* Type Switcher Chips */}
              <div className="flex items-center gap-1.5 px-4 pt-3 pb-1 border-b border-white/5 bg-zinc-950/40">
                <span className="text-[10px] text-zinc-400 font-mono mr-1">TYPE:</span>
                <button
                  type="button"
                  onClick={() => setSelectedType('memo')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                    selectedType === 'memo'
                      ? 'bg-lime-400 text-zinc-950 font-semibold shadow-sm'
                      : 'text-zinc-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <Lightbulb className="w-3 h-3" />
                  메모
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedType('code')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                    selectedType === 'code'
                      ? 'bg-cyan-400 text-zinc-950 font-semibold shadow-sm'
                      : 'text-zinc-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <Code2 className="w-3 h-3" />
                  코드 샌드박스
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedType('preview')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                    selectedType === 'preview'
                      ? 'bg-purple-400 text-zinc-950 font-semibold shadow-sm'
                      : 'text-zinc-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <Eye className="w-3 h-3" />
                  프리뷰
                </button>
              </div>

              {/* Search / Capture Input */}
              <div className="flex items-center px-4 border-b border-white/10">
                <Sparkles className="w-5 h-5 text-lime-400 mr-2 shrink-0 animate-pulse" />
                <Command.Input
                  autoFocus
                  value={inputValue}
                  onValueChange={setInputValue}
                  placeholder={
                    selectedType === 'code'
                      ? '실행할 코드 아이디어 제목 입력...'
                      : '방금 무슨 생각 났어? (Enter로 사출)'
                  }
                  className="flex-1 h-14 bg-transparent outline-none text-white placeholder:text-zinc-500 text-sm md:text-base font-medium"
                />
                {inputValue ? (
                  <button
                    onClick={() => handleCapture()}
                    className="flex items-center gap-1 px-2.5 py-1 text-xs bg-lime-400 text-black font-semibold rounded-lg hover:bg-lime-300 transition-colors mr-1.5"
                  >
                    <span>추가</span>
                    <CornerDownLeft className="w-3 h-3" />
                  </button>
                ) : null}
                <button
                  onClick={() => setOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
                  title="닫기 (ESC)"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Quick Preset Action Suggestions */}
              <Command.List className="p-2 space-y-1 max-h-48 overflow-y-auto">
                <div className="text-[10px] text-zinc-500 font-mono px-2 py-1 uppercase tracking-wider">
                  빠른 템플릿 생성
                </div>
                <Command.Item
                  onSelect={() => handleCapture('memo', '오늘의 핵심 아이디어')}
                  className="flex items-center justify-between px-2.5 py-2 text-xs rounded-xl text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <Lightbulb className="w-3.5 h-3.5 text-lime-400" />
                    <span>💡 [메모] 오늘의 핵심 아이디어</span>
                  </div>
                  <Kbd>Enter</Kbd>
                </Command.Item>

                <Command.Item
                  onSelect={() => handleCapture('code', '피보나치 수열 알고리즘')}
                  className="flex items-center justify-between px-2.5 py-2 text-xs rounded-xl text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <Code2 className="w-3.5 h-3.5 text-cyan-400" />
                    <span>💻 [코드] 피보나치 수열 알고리즘</span>
                  </div>
                  <Kbd>Enter</Kbd>
                </Command.Item>

                <Command.Item
                  onSelect={() => handleCapture('preview', 'UI 인터랙션 결과')}
                  className="flex items-center justify-between px-2.5 py-2 text-xs rounded-xl text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <Eye className="w-3.5 h-3.5 text-purple-400" />
                    <span>🖼️ [프리뷰] UI 인터랙션 결과</span>
                  </div>
                  <Kbd>Enter</Kbd>
                </Command.Item>
              </Command.List>

              {/* Bottom Hotkey Help Bar */}
              <div className="px-4 py-2 text-[11px] text-zinc-500 flex items-center justify-between bg-zinc-950/60 border-t border-white/5">
                <span className="flex items-center gap-1.5">
                  <Kbd>Enter</Kbd>
                  <span>캔버스에 즉시 사출 착지</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <Kbd>ESC</Kbd>
                  <span>닫기</span>
                </span>
              </div>
            </Command>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
