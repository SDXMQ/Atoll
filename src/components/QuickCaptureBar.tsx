import { useState, useEffect, useRef } from 'react';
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
import { isOversizedDataUrl } from '../storage/contentHash';
import { getCurrentViewportCenter } from '../utils/canvasViewport';
import { generateId } from '../utils/id';
import { toast } from 'sonner';
import { Kbd } from './ui/kbd';

interface QuickCaptureBarProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

type CaptureType = 'memo' | 'image' | 'video' | 'pdf';

const CAPTURE_TYPES: Array<{ type: CaptureType; label: string; icon: typeof FileText }> = [
  { type: 'memo', label: '메모', icon: FileText },
  { type: 'image', label: '이미지', icon: ImageIcon },
  { type: 'video', label: '영상', icon: Video },
  { type: 'pdf', label: 'PDF / 문서', icon: FileUp },
];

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
  const inputRef = useRef<HTMLInputElement>(null);
  const store = useAtollStoreInstance();

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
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
      } else if (e.key === 'Escape' && open) {
        setOpen(false);
      }
    };

    document.addEventListener('keydown', down);
    return () => document.removeEventListener('keydown', down);
  }, [open, isControlled]);

  const handleCapture = () => {
    const rawInput = inputValue.trim();
    if (!rawInput) return;

    let typeToUse: CaptureType = selectedType;
    let finalTitle = rawInput;
    let mediaUrl: string | undefined = undefined;

    const isUrl =
      /^https?:\/\//i.test(rawInput) ||
      rawInput.startsWith('data:') ||
      rawInput.startsWith('blob:');

    if (typeToUse !== 'memo') {
      if (isUrl) {
        if (isOversizedDataUrl(rawInput)) {
          toast.error(
            '50KB 이상의 인라인 데이터 URL은 클라우드 저장 한도를 초과할 수 있습니다. 외부 URL을 입력해 주세요.'
          );
          return;
        }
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
      type: typeToUse,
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
    setOpen(false);
  };

  if (!open) return null;

  return (
    <div
      onClick={() => setOpen(false)}
      className="fixed inset-0 z-[300] flex items-start justify-center pt-16 sm:pt-24 px-4 bg-[#27374D]/35 backdrop-blur-xs"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="빠른 생각 캡처"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl animate-in fade-in zoom-in-95 duration-150"
      >
        <div className="flex flex-col overflow-hidden bg-white border border-[#DDE6ED] rounded-[6px] shadow-2xl">
          {/* Type Switcher Chips */}
          <div className="flex items-center gap-1.5 px-4 pt-3 pb-2 border-b border-[#DDE6ED] bg-[#F8FAFC] overflow-x-auto flex-nowrap whitespace-nowrap scrollbar-hide">
            <span className="text-[10px] text-[#526D82] font-mono mr-1 shrink-0">TYPE:</span>
            {CAPTURE_TYPES.map(({ type, label, icon: Icon }) => (
              <button
                key={type}
                type="button"
                onClick={() => setSelectedType(type)}
                className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] text-xs font-medium transition-all ${
                  selectedType === type
                    ? 'bg-[#27374D] text-white shadow-xs'
                    : 'text-[#526D82] hover:text-[#27374D] hover:bg-[#DDE6ED]/60'
                }`}
              >
                <Icon className="w-3 h-3" />
                {label}
              </button>
            ))}
          </div>

          {/* Capture Input */}
          <div className="flex items-center px-4">
            <label htmlFor="quick-capture-input" className="sr-only">
              빠른 생각 캡처 입력
            </label>
            <Sparkles className="w-4 h-4 text-[#526D82] mr-2 shrink-0" />
            <input
              ref={inputRef}
              id="quick-capture-input"
              name="quickCapture"
              type="text"
              autoFocus
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => {
                if (!e.nativeEvent.isComposing && e.key === 'Enter') {
                  e.preventDefault();
                  handleCapture();
                }
              }}
              placeholder={
                selectedType === 'memo'
                  ? '방금 무슨 생각 났어?'
                  : `${CAPTURE_TYPES.find((t) => t.type === selectedType)?.label} URL 입력...`
              }
              className="flex-1 h-12 bg-transparent outline-none text-[#27374D] placeholder:text-[#526D82]/70 text-sm font-medium focus-visible:ring-2 focus-visible:ring-[#27374D] rounded-[2px]"
            />
            {inputValue ? (
              <button
                type="button"
                onClick={handleCapture}
                className="flex items-center gap-1 px-2.5 py-1 text-xs bg-[#27374D] text-white font-semibold rounded-[4px] hover:bg-[#526D82] transition-colors mr-1.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D]"
              >
                <span>추가</span>
                <CornerDownLeft className="w-3 h-3" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 rounded-[4px] hover:bg-[#DDE6ED]/60 text-[#526D82] hover:text-[#27374D] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D]"
              title="닫기 (ESC)"
              aria-label="빠른 캡처 닫기"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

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
        </div>
      </div>
    </div>
  );
}
