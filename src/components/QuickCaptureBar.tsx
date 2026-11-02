import { useState, useEffect } from 'react';
import { Command } from 'cmdk';
import { useAtollStoreInstance } from '../hooks/useAtollStore';
import {
  Sparkles,
  X,
  FileText,
  CornerDownLeft,
  Image as ImageIcon,
  Video,
  FileUp,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { getCurrentViewportCenter } from '../utils/canvasViewport';
import { generateId } from '../utils/id';
import { toast } from 'sonner';
import { Kbd } from './ui/kbd';

interface QuickCaptureBarProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

type CaptureType = 'memo' | 'image' | 'video' | 'pdf';

export function QuickCaptureBar({
  open: controlledOpen,
  onOpenChange,
}: QuickCaptureBarProps) {
  const [internalOpen, setInternalOpen] = useState(false);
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
        // Prevent interrupting user typing in input, textarea, or contentEditable
        const active = document.activeElement;
        const isEditing =
          active &&
          (active.tagName === 'INPUT' ||
            active.tagName === 'TEXTAREA' ||
            (active as HTMLElement).isContentEditable);

        if (!open && isEditing) {
          return;
        }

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
    const rawInput = (forcedTitle || inputValue).trim();
    if (!rawInput) return;

    let typeToUse = forcedType || selectedType;
    let finalTitle = rawInput;
    let mediaUrl: string | undefined = undefined;

    const isUrl = /^https?:\/\//i.test(rawInput) || rawInput.startsWith('data:') || rawInput.startsWith('blob:');

    if (typeToUse !== 'memo') {
      if (isUrl) {
        mediaUrl = rawInput;
        finalTitle =
          typeToUse === 'image'
            ? '이미지 레퍼런스'
            : typeToUse === 'video'
            ? '영상 레퍼런스'
            : '문서 레퍼런스';
      } else {
        // Fall back gracefully to memo block to avoid creating empty media card without URL
        typeToUse = 'memo';
      }
    }

    const { x, y } = getCurrentViewportCenter(20);

    store.addNode({
      id: generateId('block'),
      type: typeToUse as any,
      x,
      y,
      width: typeToUse === 'memo' ? 260 : 300,
      height: typeToUse === 'memo' ? 140 : 200,
      title: finalTitle,
      content: mediaUrl || '',
      metadata: mediaUrl
        ? {
            mediaType: typeToUse,
            mediaUrl,
          }
        : undefined,
      subcanvasId: store.getState().currentSubcanvasId ?? undefined,
    });

    setInputValue('');
    toast.success(`'${finalTitle}' 블럭이 추가되었습니다!`);
    setOpen(false);
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[300] flex items-start justify-center pt-16 sm:pt-24 px-4 bg-[#27374D]/35 backdrop-blur-xs">
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -16 }}
            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            className="w-full max-w-xl"
          >
            <Command
              className="flex flex-col overflow-hidden bg-white border border-[#DDE6ED] rounded-2xl shadow-2xl"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleCapture();
                }
              }}
            >
              {/* Type Switcher Chips */}
              <div className="flex items-center gap-1.5 px-4 pt-3 pb-1 border-b border-[#DDE6ED] bg-[#F8FAFC] overflow-x-auto flex-nowrap whitespace-nowrap scrollbar-hide">
                <span className="text-[10px] text-[#526D82] font-mono mr-1 shrink-0">TYPE:</span>
                <button
                  type="button"
                  onClick={() => setSelectedType('memo')}
                  className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                    selectedType === 'memo'
                      ? 'bg-[#27374D] text-white shadow-xs'
                      : 'text-[#526D82] hover:text-[#27374D] hover:bg-[#DDE6ED]/60'
                  }`}
                >
                  <FileText className="w-3 h-3" />
                  메모
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedType('image')}
                  className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                    selectedType === 'image'
                      ? 'bg-[#27374D] text-white shadow-xs'
                      : 'text-[#526D82] hover:text-[#27374D] hover:bg-[#DDE6ED]/60'
                  }`}
                >
                  <ImageIcon className="w-3 h-3" />
                  이미지
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedType('video')}
                  className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                    selectedType === 'video'
                      ? 'bg-[#27374D] text-white shadow-xs'
                      : 'text-[#526D82] hover:text-[#27374D] hover:bg-[#DDE6ED]/60'
                  }`}
                >
                  <Video className="w-3 h-3" />
                  영상
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedType('pdf')}
                  className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                    selectedType === 'pdf'
                      ? 'bg-[#27374D] text-white shadow-xs'
                      : 'text-[#526D82] hover:text-[#27374D] hover:bg-[#DDE6ED]/60'
                  }`}
                >
                  <FileUp className="w-3 h-3" />
                  PDF / 문서
                </button>
              </div>

              {/* Search / Capture Input */}
              <div className="flex items-center px-4 border-b border-[#DDE6ED]">
                <label htmlFor="quick-capture-input" className="sr-only">
                  빠른 생각 캡처 입력
                </label>
                <Sparkles className="w-4 h-4 text-[#526D82] mr-2 shrink-0" />
                <Command.Input
                  id="quick-capture-input"
                  name="quickCapture"
                  autoFocus
                  value={inputValue}
                  onValueChange={setInputValue}
                  placeholder="방금 무슨 생각 났어?"
                  className="flex-1 h-12 bg-transparent outline-none text-[#27374D] placeholder:text-[#526D82]/70 text-sm font-medium focus-visible:ring-2 focus-visible:ring-[#27374D] rounded-[2px]"
                />
                {inputValue ? (
                  <button
                    onClick={() => handleCapture()}
                    className="flex items-center gap-1 px-2.5 py-1 text-xs bg-[#27374D] text-white font-semibold rounded-lg hover:bg-[#526D82] transition-colors mr-1.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D]"
                  >
                    <span>추가</span>
                    <CornerDownLeft className="w-3 h-3" />
                  </button>
                ) : null}
                <button
                  onClick={() => setOpen(false)}
                  className="p-1 rounded-lg hover:bg-[#DDE6ED]/60 text-[#526D82] hover:text-[#27374D] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D]"
                  title="닫기 (ESC)"
                  aria-label="빠른 캡처 닫기"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Preset Action Suggestions */}
              <Command.List className="p-2 space-y-0.5 max-h-40 overflow-y-auto">
                <Command.Item
                  onSelect={() => handleCapture('memo', '철학적 잡생각: 시간과 선택의 문제')}
                  className="flex items-center justify-between px-2.5 py-1.5 text-xs rounded-lg text-[#526D82] hover:bg-[#DDE6ED]/60 hover:text-[#27374D] cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <FileText className="w-3.5 h-3.5 text-[#27374D]" />
                    <span>철학적 잡생각: 시간과 선택의 문제</span>
                  </div>
                  <Kbd className="hidden sm:inline-block">Enter</Kbd>
                </Command.Item>
              </Command.List>

              {/* Bottom Hotkey Help Bar */}
              <div className="hidden sm:flex px-4 py-2 text-[11px] text-[#526D82] items-center justify-between bg-[#F8FAFC] border-t border-[#DDE6ED]">
                <span className="flex items-center gap-1.5">
                  <Kbd>Enter</Kbd>
                  <span>캔버스에 즉시 저장</span>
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
