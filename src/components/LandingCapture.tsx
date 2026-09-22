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
      toast.error('내용이나 링크를 입력해주세요.');
      return;
    }

    const centerX = window.innerWidth > 900 ? window.innerWidth / 2 - 140 : 250;
    const centerY = window.innerHeight > 600 ? window.innerHeight / 2 - 100 : 200;

    let nodeType: any = 'memo';
    let title = textToUse || '새로운 아이디어';
    let nodeContent = textToUse;

    if (activeTab === 'image') {
      nodeType = 'image';
      title = textToUse || '이미지 레퍼런스';
      nodeContent = urlToUse;
    } else if (activeTab === 'video') {
      nodeType = 'video';
      title = textToUse || '영상 클립';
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

    toast.success('아이디어가 캔버스에 블럭으로 저장되었습니다!');
    onDismiss();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-between p-6 bg-[#F8FAFC] text-[#27374D] select-none animate-in fade-in duration-300">
      {/* Top Header */}
      <div className="w-full max-w-2xl flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-xl bg-[#27374D] flex items-center justify-center text-white shadow-xs">
            <Sparkles className="w-4 h-4 text-[#DDE6ED]" />
          </div>
          <span className="font-mono text-xs font-bold tracking-widest text-[#27374D]">
            ATOLL
          </span>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={onDismiss}
          className="text-xs text-[#526D82] hover:text-[#27374D] gap-1.5"
        >
          <span>캔버스로 바로가기</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Button>
      </div>

      {/* Main Minimal Thought Entry Card */}
      <div className="w-full max-w-xl flex flex-col my-auto">
        <div className="text-center mb-6">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#27374D] mb-2 font-sans">
            방금 무슨 생각이 스쳐 지나갔나요?
          </h1>
          <p className="text-xs sm:text-sm text-[#526D82]">
            곧 사라질지도 모르는 영감을 메모하듯, 말하듯 편하게 작성해보세요.
          </p>
        </div>

        {/* Media Type Selector Tabs */}
        <div className="bg-white rounded-2xl p-5 border border-[#DDE6ED] shadow-xl space-y-4">
          <div className="flex items-center gap-1.5 p-1 bg-[#DDE6ED]/60 rounded-xl w-fit">
            <button
              type="button"
              onClick={() => setActiveTab('text')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                activeTab === 'text'
                  ? 'bg-white text-[#27374D] shadow-xs'
                  : 'text-[#526D82] hover:text-[#27374D]'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>생각 메모</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('image')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                activeTab === 'image'
                  ? 'bg-white text-[#27374D] shadow-xs'
                  : 'text-[#526D82] hover:text-[#27374D]'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>이미지</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('video')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                activeTab === 'video'
                  ? 'bg-white text-[#27374D] shadow-xs'
                  : 'text-[#526D82] hover:text-[#27374D]'
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              <span>영상</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pdf')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                activeTab === 'pdf'
                  ? 'bg-white text-[#27374D] shadow-xs'
                  : 'text-[#526D82] hover:text-[#27374D]'
              }`}
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>PDF / 문서</span>
            </button>
          </div>

          {/* Input Area by Tab */}
          {activeTab === 'text' && (
            <textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="예: 시간은 과연 선형적일까? 아니면 모든 순간이 동시에 존재할까?"
              rows={4}
              className="w-full resize-none p-3 text-sm text-[#27374D] bg-[#F8FAFC] border border-[#DDE6ED] rounded-xl outline-none focus:border-[#526D82] focus:bg-white transition-colors leading-relaxed placeholder:text-[#9DB2BF]"
            />
          )}

          {activeTab === 'image' && (
            <div className="space-y-2">
              <input
                type="text"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="이미지 웹 주소(URL) 입력..."
                className="w-full p-2.5 text-xs text-[#27374D] bg-[#F8FAFC] border border-[#DDE6ED] rounded-xl outline-none focus:border-[#526D82] focus:bg-white"
              />
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="이미지에 대한 짧은 생각이나 캡션 (선택)"
                rows={2}
                className="w-full resize-none p-2.5 text-xs text-[#27374D] bg-[#F8FAFC] border border-[#DDE6ED] rounded-xl outline-none focus:border-[#526D82] focus:bg-white"
              />
              <div className="flex items-center gap-2 pt-1">
                <span className="text-[11px] text-[#526D82]">예시:</span>
                <button
                  type="button"
                  onClick={() =>
                    setMediaUrl(
                      'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=600&q=80'
                    )
                  }
                  className="text-[11px] text-[#27374D] underline hover:text-[#526D82]"
                >
                  바다 풍경
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setMediaUrl(
                      'https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=600&q=80'
                    )
                  }
                  className="text-[11px] text-[#27374D] underline hover:text-[#526D82]"
                >
                  우주와 은하
                </button>
              </div>
            </div>
          )}

          {activeTab === 'video' && (
            <div className="space-y-2">
              <input
                type="text"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="YouTube 또는 영상 링크 (예: https://www.youtube.com/watch?v=...)"
                className="w-full p-2.5 text-xs text-[#27374D] bg-[#F8FAFC] border border-[#DDE6ED] rounded-xl outline-none focus:border-[#526D82] focus:bg-white"
              />
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="영상에 대한 짧은 생각 메모 (선택)"
                rows={2}
                className="w-full resize-none p-2.5 text-xs text-[#27374D] bg-[#F8FAFC] border border-[#DDE6ED] rounded-xl outline-none focus:border-[#526D82] focus:bg-white"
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
                placeholder="PDF 또는 문서 웹 링크 URL..."
                className="w-full p-2.5 text-xs text-[#27374D] bg-[#F8FAFC] border border-[#DDE6ED] rounded-xl outline-none focus:border-[#526D82] focus:bg-white"
              />
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="문서 제목 또는 요약 메모"
                rows={2}
                className="w-full resize-none p-2.5 text-xs text-[#27374D] bg-[#F8FAFC] border border-[#DDE6ED] rounded-xl outline-none focus:border-[#526D82] focus:bg-white"
              />
            </div>
          )}

          {/* Action Footer */}
          <div className="flex items-center justify-between pt-2 border-t border-[#DDE6ED]">
            <span className="text-[11px] text-[#526D82] flex items-center gap-1.5">
              <Kbd>Enter</Kbd>
              <span>입력 즉시 블럭으로 저장</span>
            </span>

            <Button
              variant="primary"
              size="sm"
              onClick={handleSubmit}
              className="h-8 px-4 text-xs font-semibold rounded-xl"
            >
              <span>캔버스에 펼치기</span>
              <CornerDownLeft className="w-3 h-3 ml-1" />
            </Button>
          </div>
        </div>
      </div>

      {/* Bottom Footer */}
      <div className="text-[11px] text-[#9DB2BF] font-mono">
        Project Atoll · 마찰 없는 생각 포착 & 아이디어 캔버스
      </div>
    </div>
  );
}
