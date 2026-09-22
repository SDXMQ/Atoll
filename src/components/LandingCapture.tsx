import { useState, useRef, useEffect } from 'react';
import {
  Sparkles,
  ArrowRight,
  FileText,
  Image as ImageIcon,
  Video,
  FileUp,
  CornerDownLeft,
} from 'lucide-react';
import { useAtollStoreInstance } from '../hooks/useAtollStore';
import { Button } from './ui/button';
import { Kbd } from './ui/kbd';
import { toast } from 'sonner';

interface LandingCaptureProps {
  onDismiss: () => void;
}

type MediaTab = 'text' | 'image' | 'video' | 'pdf';

export function LandingCapture({ onDismiss }: LandingCaptureProps) {
  const store = useAtollStoreInstance();
  const [activeTab, setActiveTab] = useState<MediaTab>('text');
  const [content, setContent] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    textareaRef.current?.focus();
  }, [activeTab]);

  const handleSubmit = () => {
    const textToUse = content.trim();
    const urlToUse = mediaUrl.trim();

    if (!textToUse && !urlToUse) {
      toast.error('내용을 입력해주세요.');
      return;
    }

    const centerX = window.innerWidth > 900 ? window.innerWidth / 2 - 140 : 250;
    const centerY = window.innerHeight > 600 ? window.innerHeight / 2 - 100 : 200;

    let nodeType: any = 'memo';
    let title = textToUse || '새 아이디어';
    let nodeContent = textToUse;

    if (activeTab === 'image') {
      nodeType = 'image';
      title = textToUse || '이미지 레퍼런스';
      nodeContent = urlToUse;
    } else if (activeTab === 'video') {
      nodeType = 'video';
      title = textToUse || '영상 레퍼런스';
      nodeContent = urlToUse;
    } else if (activeTab === 'pdf') {
      nodeType = 'pdf';
      title = textToUse || '문서 레퍼런스';
      nodeContent = urlToUse;
    }

    store.addNode({
      id: `block-${Date.now()}`,
      type: nodeType,
      x: centerX + (Math.random() * 40 - 20),
      y: centerY + (Math.random() * 40 - 20),
      width: activeTab === 'text' ? 260 : 300,
      height: activeTab === 'text' ? 140 : 220,
      title,
      content: nodeContent,
      metadata: {
        mediaType: activeTab,
        mediaUrl: urlToUse,
      },
    });

    toast.success('아이디어가 저장되었습니다.');
    onDismiss();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-between p-6 bg-[#F8FAFC] text-[#27374D] select-none animate-in fade-in duration-200">
      {/* Top Header */}
      <div className="w-full max-w-xl flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-[2px] bg-[#27374D] flex items-center justify-center text-white">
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
          className="text-xs text-[#526D82] hover:text-[#27374D] gap-1 rounded-[2px]"
        >
          <span>캔버스 이동</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Button>
      </div>

      {/* Main Thought Entry Box */}
      <div className="w-full max-w-lg flex flex-col my-auto">
        <div className="mb-4">
          <h1 className="text-xl font-bold tracking-tight text-[#27374D]">
            생각 기록
          </h1>
        </div>

        <div className="bg-white rounded-[3px] p-4 border border-[#DDE6ED] shadow-xs space-y-3">
          {/* Tabs */}
          <div className="flex items-center gap-1 p-0.5 bg-[#DDE6ED]/60 rounded-[2px] w-fit">
            <button
              type="button"
              onClick={() => setActiveTab('text')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-[2px] text-xs font-medium transition-all ${
                activeTab === 'text'
                  ? 'bg-white text-[#27374D] shadow-2xs'
                  : 'text-[#526D82] hover:text-[#27374D]'
              }`}
            >
              <FileText className="w-3 h-3" />
              <span>메모</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('image')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-[2px] text-xs font-medium transition-all ${
                activeTab === 'image'
                  ? 'bg-white text-[#27374D] shadow-2xs'
                  : 'text-[#526D82] hover:text-[#27374D]'
              }`}
            >
              <ImageIcon className="w-3 h-3" />
              <span>이미지</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('video')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-[2px] text-xs font-medium transition-all ${
                activeTab === 'video'
                  ? 'bg-white text-[#27374D] shadow-2xs'
                  : 'text-[#526D82] hover:text-[#27374D]'
              }`}
            >
              <Video className="w-3 h-3" />
              <span>영상</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pdf')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-[2px] text-xs font-medium transition-all ${
                activeTab === 'pdf'
                  ? 'bg-white text-[#27374D] shadow-2xs'
                  : 'text-[#526D82] hover:text-[#27374D]'
              }`}
            >
              <FileUp className="w-3 h-3" />
              <span>문서</span>
            </button>
          </div>

          {/* Input Area */}
          {activeTab === 'text' && (
            <textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="스쳐가는 생각을 자유롭게 적어보세요..."
              rows={4}
              className="w-full resize-none p-2.5 text-xs text-[#27374D] bg-[#F8FAFC] border border-[#DDE6ED] rounded-[2px] outline-none focus:border-[#526D82] focus:bg-white leading-relaxed placeholder:text-[#9DB2BF]"
            />
          )}

          {activeTab === 'image' && (
            <div className="space-y-2">
              <input
                type="text"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="이미지 URL..."
                className="w-full p-2 text-xs text-[#27374D] bg-[#F8FAFC] border border-[#DDE6ED] rounded-[2px] outline-none focus:border-[#526D82]"
              />
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="메모 (선택)"
                rows={2}
                className="w-full resize-none p-2 text-xs text-[#27374D] bg-[#F8FAFC] border border-[#DDE6ED] rounded-[2px] outline-none focus:border-[#526D82]"
              />
            </div>
          )}

          {activeTab === 'video' && (
            <div className="space-y-2">
              <input
                type="text"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="YouTube URL..."
                className="w-full p-2 text-xs text-[#27374D] bg-[#F8FAFC] border border-[#DDE6ED] rounded-[2px] outline-none focus:border-[#526D82]"
              />
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="메모 (선택)"
                rows={2}
                className="w-full resize-none p-2 text-xs text-[#27374D] bg-[#F8FAFC] border border-[#DDE6ED] rounded-[2px] outline-none focus:border-[#526D82]"
              />
            </div>
          )}

          {activeTab === 'pdf' && (
            <div className="space-y-2">
              <input
                type="text"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="문서 링크 URL..."
                className="w-full p-2 text-xs text-[#27374D] bg-[#F8FAFC] border border-[#DDE6ED] rounded-[2px] outline-none focus:border-[#526D82]"
              />
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="제목/설명 (선택)"
                rows={2}
                className="w-full resize-none p-2 text-xs text-[#27374D] bg-[#F8FAFC] border border-[#DDE6ED] rounded-[2px] outline-none focus:border-[#526D82]"
              />
            </div>
          )}

          {/* Action Footer */}
          <div className="flex items-center justify-between pt-1">
            <span className="text-[10px] text-[#526D82] flex items-center gap-1 font-mono">
              <Kbd>Enter</Kbd>
              <span>저장</span>
            </span>

            <Button
              variant="primary"
              size="sm"
              onClick={handleSubmit}
              className="h-7 px-3 text-xs font-medium rounded-[2px]"
            >
              <span>기록</span>
              <CornerDownLeft className="w-3 h-3 ml-1" />
            </Button>
          </div>
        </div>
      </div>

      <div className="text-[10px] text-[#9DB2BF] font-mono">
        Atoll
      </div>
    </div>
  );
}
