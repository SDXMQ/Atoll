import { useState, useRef, useEffect } from 'react';
import {
  Sparkles,
  ArrowRight,
  ArrowUp,
  Plus,
  Image as ImageIcon,
  Video,
  FileUp,
  X,
} from 'lucide-react';
import { useAtollStoreInstance } from '../hooks/useAtollStore';
import { Button } from './ui/button';
import { Kbd } from './ui/kbd';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { getCurrentViewportCenter } from '../utils/canvasViewport';
import { toast } from 'sonner';

interface LandingCaptureProps {
  onDismiss: () => void;
}

type MediaType = 'image' | 'video' | 'pdf';

interface AttachedMedia {
  type: MediaType;
  url: string;
}

export function LandingCapture({ onDismiss }: LandingCaptureProps) {
  const store = useAtollStoreInstance();
  const [content, setContent] = useState('');
  const [attachedMedia, setAttachedMedia] = useState<AttachedMedia | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  useEffect(() => {
    if (attachedMedia && !attachedMedia.url) {
      mediaInputRef.current?.focus();
    }
  }, [attachedMedia]);

  const handleSubmit = () => {
    const textToUse = content.trim();
    const urlToUse = attachedMedia?.url?.trim() || '';

    if (!textToUse && !urlToUse) {
      toast.error('내용을 입력해주세요.');
      return;
    }

    const { x: centerX, y: centerY } = getCurrentViewportCenter(20);

    let nodeType: 'memo' | 'image' | 'video' | 'pdf' = 'memo';
    let title = textToUse || '새 아이디어';
    let nodeContent = textToUse;

    if (attachedMedia) {
      if (attachedMedia.type === 'image') {
        nodeType = 'image';
        title = textToUse || '이미지 레퍼런스';
        nodeContent = urlToUse;
      } else if (attachedMedia.type === 'video') {
        nodeType = 'video';
        title = textToUse || '영상 레퍼런스';
        nodeContent = urlToUse;
      } else if (attachedMedia.type === 'pdf') {
        nodeType = 'pdf';
        title = textToUse || '문서 레퍼런스';
        nodeContent = urlToUse;
      }
    }

    store.addNode({
      id: `block-${Date.now()}`,
      type: nodeType,
      x: centerX + (Math.random() * 40 - 20),
      y: centerY + (Math.random() * 40 - 20),
      width: nodeType === 'memo' ? 260 : 300,
      height: nodeType === 'memo' ? 140 : 220,
      title,
      content: nodeContent,
      metadata: attachedMedia
        ? {
            mediaType: attachedMedia.type,
            mediaUrl: urlToUse,
          }
        : undefined,
    });

    toast.success('새 아이디어가 캔버스에 추가되었습니다.');
    onDismiss();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const canSubmit = Boolean(content.trim() || attachedMedia?.url?.trim());

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-between p-6 bg-[#F8FAFC] text-[#27374D] select-none animate-in fade-in duration-200">
      {/* Top Header */}
      <div className="w-full flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-[4px] bg-[#27374D] flex items-center justify-center text-white shadow-xs">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <span className="font-mono text-xs font-bold tracking-widest text-[#27374D]">
            ATOLL
          </span>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={onDismiss}
          className="text-xs text-[#526D82] hover:text-[#27374D] gap-1.5 rounded-full px-3"
        >
          <span>캔버스 이동</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Button>
      </div>

      {/* Main Centered Section (ChatGPT Style) */}
      <div className="w-full max-w-2xl mx-auto flex flex-col items-center my-auto px-4">
        {/* Atoll Hero Typography */}
        <h1 className="text-4xl sm:text-5xl font-mono font-bold tracking-tight text-[#27374D] mb-2 text-center select-none">
          Atoll
        </h1>
        <p className="text-xs sm:text-sm text-[#526D82] text-center mb-8 font-sans">
          어떤 생각이든 자유롭게 기록하고 연결하세요
        </p>

        {/* Rounded Input Capsule Box */}
        <div className="w-full bg-white rounded-2xl sm:rounded-3xl border border-[#DDE6ED] shadow-sm hover:shadow focus-within:shadow-md focus-within:border-[#526D82] transition-all p-3 sm:p-4 flex flex-col gap-2.5">
          {/* Attached Media Section */}
          {attachedMedia && (
            <div className="flex items-center gap-2 px-3 py-2 bg-[#F8FAFC] border border-[#DDE6ED] rounded-xl text-xs">
              {attachedMedia.type === 'image' && (
                <ImageIcon className="w-4 h-4 text-[#526D82] shrink-0" />
              )}
              {attachedMedia.type === 'video' && (
                <Video className="w-4 h-4 text-[#526D82] shrink-0" />
              )}
              {attachedMedia.type === 'pdf' && (
                <FileUp className="w-4 h-4 text-[#526D82] shrink-0" />
              )}

              <input
                ref={mediaInputRef}
                type="text"
                value={attachedMedia.url}
                onChange={(e) =>
                  setAttachedMedia({ ...attachedMedia, url: e.target.value })
                }
                onKeyDown={handleKeyDown}
                placeholder={
                  attachedMedia.type === 'image'
                    ? '이미지 URL 입력...'
                    : attachedMedia.type === 'video'
                    ? 'YouTube URL 입력...'
                    : '문서/PDF 링크 입력...'
                }
                className="flex-1 bg-transparent border-none outline-none text-xs text-[#27374D] placeholder:text-[#9DB2BF]"
              />

              <button
                type="button"
                onClick={() => setAttachedMedia(null)}
                className="p-1 rounded-full text-[#9DB2BF] hover:text-[#27374D] hover:bg-[#DDE6ED]/50 transition-colors"
                title="첨부 취소"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Textarea */}
          <textarea
            ref={textareaRef}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              attachedMedia
                ? '아이디어에 대한 메모나 설명을 덧붙여보세요...'
                : '아이디어나 메모를 적어보세요...'
            }
            rows={2}
            className="w-full resize-none px-1 py-1 text-sm sm:text-base text-[#27374D] bg-transparent border-none outline-none leading-relaxed placeholder:text-[#9DB2BF]"
          />

          {/* Bottom Toolbar: Plus menu (left) & Send button (right) */}
          <div className="flex items-center justify-between pt-1 border-t border-[#DDE6ED]/60">
            {/* Left: + Button for Multimedia */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="w-8 h-8 rounded-full border border-[#DDE6ED] hover:border-[#526D82] text-[#526D82] hover:text-[#27374D] hover:bg-[#F8FAFC] flex items-center justify-center transition-all cursor-pointer"
                  title="멀티미디어 추가"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-44">
                <DropdownMenuItem
                  onClick={() => setAttachedMedia({ type: 'image', url: '' })}
                  className="cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4 mr-2 text-[#526D82]" />
                  <span>이미지 추가</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setAttachedMedia({ type: 'video', url: '' })}
                  className="cursor-pointer"
                >
                  <Video className="w-4 h-4 mr-2 text-[#526D82]" />
                  <span>유튜브 영상 추가</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setAttachedMedia({ type: 'pdf', url: '' })}
                  className="cursor-pointer"
                >
                  <FileUp className="w-4 h-4 mr-2 text-[#526D82]" />
                  <span>문서 / PDF 추가</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Right: Circular Send Button */}
            <button
              type="button"
              disabled={!canSubmit}
              onClick={handleSubmit}
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-all shadow-xs ${
                canSubmit
                  ? 'bg-[#27374D] text-white hover:bg-[#526D82] cursor-pointer'
                  : 'bg-[#DDE6ED] text-[#9DB2BF] cursor-not-allowed opacity-60'
              }`}
              title="아이디어 기록 (Enter)"
            >
              <ArrowUp className="w-4 h-4 stroke-[2.5]" />
            </button>
          </div>
        </div>

        {/* Keyboard shortcut guide */}
        <div className="flex items-center gap-1.5 mt-3 text-[11px] text-[#9DB2BF] font-mono select-none">
          <Kbd className="px-1.5 py-0.5 text-[10px]">Enter</Kbd>
          <span>새 블럭 생성</span>
          <span className="mx-1">•</span>
          <Kbd className="px-1.5 py-0.5 text-[10px]">Shift + Enter</Kbd>
          <span>줄바꿈</span>
        </div>
      </div>

      {/* Footer Branding */}
      <div className="w-full text-center text-[10px] text-[#9DB2BF] font-mono">
        Atoll • Spatial Idea Canvas
      </div>
    </div>
  );
}
