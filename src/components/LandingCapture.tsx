import { useState, useRef, useEffect } from "react";
import {
  Sparkles,
  ArrowRight,
  ArrowUp,
  Plus,
  Image as ImageIcon,
  Video,
  FileUp,
  X,
  LogIn,
  LogOut,
  Download,
} from "lucide-react";
import {
  exportWorkspaceJsonBackup,
  loginWithGoogle,
  requestSignOut,
  useAtollStoreInstance,
  useAuthState,
  useCloudSyncState,
} from "../hooks/useAtollStore";
import { isOversizedDataUrl } from "../storage/contentHash";
import { Button } from "./ui/button";
import { Kbd } from "./ui/kbd";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { getCurrentViewportCenter } from "../utils/canvasViewport";
import { generateId } from "../utils/id";
import { toast } from "sonner";

interface LandingCaptureProps {
  onDismiss: () => void;
}

type MediaType = "image" | "video" | "pdf";

interface AttachedMedia {
  type: MediaType;
  url: string;
}

export function LandingCapture({ onDismiss }: LandingCaptureProps) {
  const store = useAtollStoreInstance();
  const authState = useAuthState();
  const cloudSync = useCloudSyncState();
  const [content, setContent] = useState("");
  const [attachedMedia, setAttachedMedia] = useState<AttachedMedia | null>(
    null,
  );
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      const hasMultipleLines = content.includes("\n");
      if (!hasMultipleLines && textareaRef.current.scrollHeight <= 44) {
        textareaRef.current.style.height = "32px";
      } else {
        textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
      }
    }
  }, [content]);

  useEffect(() => {
    if (attachedMedia && !attachedMedia.url) {
      mediaInputRef.current?.focus();
    }
  }, [attachedMedia]);

  const handleSubmit = () => {
    const textToUse = content.trim();
    const urlToUse = attachedMedia?.url?.trim() || "";

    if (!textToUse && !urlToUse) {
      toast.error("내용을 입력해주세요.");
      return;
    }

    if (urlToUse && isOversizedDataUrl(urlToUse)) {
      toast.error(
        "50KB 이상의 인라인 데이터 URL은 클라우드 저장 한도를 초과할 수 있습니다. 외부 이미지 URL을 입력해 주세요."
      );
      return;
    }

    const { x: centerX, y: centerY } = getCurrentViewportCenter(20);

    let nodeType: "memo" | "image" | "video" | "pdf" = "memo";
    let title = textToUse || "새 아이디어";
    let nodeContent = textToUse;

    if (attachedMedia) {
      if (attachedMedia.type === "image") {
        nodeType = "image";
        title = textToUse || "이미지 레퍼런스";
        nodeContent = urlToUse;
      } else if (attachedMedia.type === "video") {
        nodeType = "video";
        title = textToUse || "영상 레퍼런스";
        nodeContent = urlToUse;
      } else if (attachedMedia.type === "pdf") {
        nodeType = "pdf";
        title = textToUse || "문서 레퍼런스";
        nodeContent = urlToUse;
      }
    }

    store.addNode({
      id: generateId('block'),
      type: nodeType,
      x: centerX + (Math.random() * 40 - 20),
      y: centerY + (Math.random() * 40 - 20),
      width: nodeType === "memo" ? 260 : 300,
      height: nodeType === "memo" ? 140 : 220,
      title,
      content: nodeContent,
      metadata: attachedMedia
        ? {
            mediaType: attachedMedia.type,
            mediaUrl: urlToUse,
            altText:
              attachedMedia.type === "image"
                ? textToUse || "사용자가 추가한 캔버스 참고 이미지"
                : undefined,
          }
        : undefined,
    });

    toast.success("새 아이디어가 캔버스에 추가되었습니다.");
    onDismiss();
  };

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>,
  ) => {
    if (e.nativeEvent.isComposing) return;

    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const canSubmit = Boolean(content.trim() || attachedMedia?.url?.trim());

  return (
    <section
      role="dialog"
      aria-modal="true"
      aria-labelledby="landing-hero-title"
      className="fixed inset-0 z-[600] flex items-center justify-center bg-[#F8FAFC] text-[#27374D] select-none animate-in fade-in duration-200"
    >
      {/* Absolute Top Bar */}
      <div className="absolute top-6 left-6 right-6 flex items-center justify-between pointer-events-auto">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-[6px] bg-[#27374D] flex items-center justify-center text-white shadow-xs">
            <Sparkles className="w-4 h-4" />
          </div>
          <span className="font-mono text-sm font-bold tracking-widest text-[#27374D]">
            ATOLL
          </span>
        </div>

        <div className="flex items-center gap-2">
          {authState.user ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-xs text-[#27374D] gap-1.5 rounded-full px-2.5 py-1.5 border border-[#DDE6ED] bg-white/80 hover:bg-white"
                >
                  {authState.user.photoURL ? (
                    <img
                      src={authState.user.photoURL}
                      alt={authState.user.displayName || "프로필"}
                      className="w-4 h-4 rounded-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="w-4 h-4 rounded-full bg-[#27374D] text-white text-[10px] font-bold flex items-center justify-center">
                      {(authState.user.displayName || authState.user.email || "U")[0].toUpperCase()}
                    </span>
                  )}
                  <span className="hidden sm:inline max-w-[110px] truncate">
                    {authState.user.displayName || authState.user.email}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52 z-[700]">
                <DropdownMenuLabel className="normal-case font-normal">
                  <div className="font-semibold text-[#27374D] text-xs truncate">
                    {authState.user.displayName || "Google 사용자"}
                  </div>
                  <div className="text-[10px] text-[#526D82] truncate">
                    {authState.user.email}
                  </div>
                  <div className="text-[10px] font-mono text-[#526D82] mt-1">
                    Revision #{cloudSync.baseRevision}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={exportWorkspaceJsonBackup}>
                  <Download className="w-3.5 h-3.5" />
                  JSON 백업 내보내기
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => void requestSignOut()}
                  className="text-rose-600 focus:bg-rose-50 focus:text-rose-700"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  로그아웃
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button
              variant="default"
              size="sm"
              disabled={authState.loading}
              onClick={() => void loginWithGoogle()}
              className="text-xs text-[#27374D] gap-1.5 rounded-full px-3 py-1.5 bg-white border border-[#DDE6ED] hover:bg-[#F8FAFC]"
            >
              <LogIn className="w-3.5 h-3.5 text-[#526D82]" />
              <span>Google 로그인</span>
            </Button>
          )}

          <Button
            variant="ghost"
            size="sm"
            onClick={onDismiss}
            className="text-xs sm:text-sm text-[#526D82] hover:text-[#27374D] gap-1.5 rounded-full px-3.5 py-1.5 focus-visible:ring-2 focus-visible:ring-[#27374D]"
          >
            <span>캔버스 이동</span>
            <ArrowRight className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Centered Section (ChatGPT Style Visual Center) */}
      <div className="w-full max-w-2xl mx-auto flex flex-col items-center justify-center px-4 -mt-6 sm:-mt-10 max-h-[85vh] overflow-y-auto">
        {/* Atoll Hero Typography - Enlarged */}
        <h2
          id="landing-hero-title"
          className="text-5xl sm:text-6xl md:text-9xl font-mono font-bold tracking-tight text-[#27374D] mb-2.5 text-center select-none shrink-0"
        >
          Atoll
        </h2>
        <p className="text-sm sm:text-base text-[#526D82] text-center mb-8 sm:mb-10 font-sans shrink-0">
          어떤 생각이든 자유롭게 기록하고 연결하세요
        </p>

        {/* Rounded Input Capsule Box */}
        <div className="w-full bg-white rounded-[28px] border border-[#DDE6ED] shadow-sm hover:shadow focus-within:shadow-md focus-within:border-[#526D82] transition-all px-3.5 sm:px-5 py-2.5 sm:py-3 flex flex-col gap-2 shrink-0">
          {/* Attached Media Section */}
          {attachedMedia && (
            <div className="flex items-center gap-2 px-3 py-2 bg-[#F8FAFC] border border-[#DDE6ED] rounded-xl text-xs sm:text-sm">
              {attachedMedia.type === "image" && (
                <ImageIcon className="w-4 h-4 text-[#526D82] shrink-0" />
              )}
              {attachedMedia.type === "video" && (
                <Video className="w-4 h-4 text-[#526D82] shrink-0" />
              )}
              {attachedMedia.type === "pdf" && (
                <FileUp className="w-4 h-4 text-[#526D82] shrink-0" />
              )}

              <label htmlFor="landing-media-url" className="sr-only">
                첨부 미디어 URL 입력
              </label>
              <input
                ref={mediaInputRef}
                id="landing-media-url"
                name="mediaUrl"
                type="text"
                value={attachedMedia.url}
                onChange={(e) =>
                  setAttachedMedia({ ...attachedMedia, url: e.target.value })
                }
                onKeyDown={handleKeyDown}
                placeholder={
                  attachedMedia.type === "image"
                    ? "이미지 URL 입력..."
                    : attachedMedia.type === "video"
                      ? "YouTube URL 입력..."
                      : "문서/PDF 링크 입력..."
                }
                className="flex-1 bg-transparent border-none outline-none text-xs sm:text-sm text-[#27374D] placeholder:text-[#526D82]/70 focus-visible:ring-2 focus-visible:ring-[#27374D] rounded-[2px]"
              />

              <button
                type="button"
                onClick={() => setAttachedMedia(null)}
                className="p-1 rounded-full text-[#526D82] hover:text-[#27374D] hover:bg-[#DDE6ED]/50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D]"
                title="첨부 취소"
                aria-label="첨부 취소"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Inline Input Row: [+] Button, Auto-expanding Textarea, Send Button */}
          <div
            className={`flex w-full gap-2.5 sm:gap-3 ${
              content.includes("\n") ? "items-end" : "items-center"
            }`}
          >
            {/* Left: + Button for Multimedia */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="w-10 h-10 rounded-full shrink-0 border border-[#DDE6ED] hover:border-[#526D82] text-[#526D82] hover:text-[#27374D] hover:bg-[#F8FAFC] flex items-center justify-center transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D]"
                  title="멀티미디어 추가"
                  aria-label="멀티미디어 추가"
                >
                  <Plus className="w-5 h-5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-48">
                <DropdownMenuItem
                  onClick={() => setAttachedMedia({ type: "image", url: "" })}
                  className="cursor-pointer py-2 text-xs sm:text-sm"
                >
                  <ImageIcon className="w-4 h-4 mr-2 text-[#526D82]" />
                  <span>이미지 추가</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setAttachedMedia({ type: "video", url: "" })}
                  className="cursor-pointer py-2 text-xs sm:text-sm"
                >
                  <Video className="w-4 h-4 mr-2 text-[#526D82]" />
                  <span>유튜브 영상 추가</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setAttachedMedia({ type: "pdf", url: "" })}
                  className="cursor-pointer py-2 text-xs sm:text-sm"
                >
                  <FileUp className="w-4 h-4 mr-2 text-[#526D82]" />
                  <span>문서 / PDF 추가</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Center: Auto-expanding Textarea */}
            <label htmlFor="landing-thought-input" className="sr-only">
              새 아이디어 내용 입력
            </label>
            <textarea
              ref={textareaRef}
              id="landing-thought-input"
              name="thoughtContent"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                attachedMedia
                  ? "아이디어에 대한 메모나 설명을 덧붙여보세요..."
                  : "어떤 생각이든 자유롭게 적어보세요..."
              }
              rows={1}
              style={{ minHeight: "32px", height: "32px" }}
              className="flex-1 resize-none py-0.5 px-2 text-base sm:text-lg text-[#27374D] bg-transparent border-none outline-none leading-7 placeholder:text-[#526D82]/70 max-h-48 overflow-y-auto block focus-visible:ring-2 focus-visible:ring-[#27374D] rounded-[3px]"
            />

            {/* Right: Circular Send Button */}
            <button
              type="button"
              disabled={!canSubmit}
              onClick={handleSubmit}
              className={`w-10 h-10 rounded-full shrink-0 flex items-center justify-center transition-all shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D] ${
                canSubmit
                  ? "bg-[#27374D] text-white hover:bg-[#526D82] cursor-pointer"
                  : "bg-[#DDE6ED] text-[#526D82] cursor-not-allowed opacity-60"
              }`}
              title="아이디어 기록 (Enter)"
              aria-label="아이디어 기록"
            >
              <ArrowUp className="w-5 h-5 stroke-[2.5]" />
            </button>
          </div>
        </div>

        {/* Keyboard shortcut guide */}
        <div className="hidden sm:flex items-center gap-1.5 mt-8 sm:mt-9 text-xs text-[#526D82] font-mono select-none shrink-0">
          <Kbd className="px-1.5 py-0.5 text-[11px]">Enter</Kbd>
          <span>새 블럭 생성</span>
          <span className="mx-1">•</span>
          <Kbd className="px-1.5 py-0.5 text-[11px]">Shift + Enter</Kbd>
          <span>줄바꿈</span>
        </div>
      </div>

      {/* Absolute Bottom Caption */}
      <div className="absolute bottom-6 left-0 right-0 text-center text-xs text-[#526D82] font-mono pointer-events-none">
        Atoll • Spatial Idea Canvas
      </div>
    </section>
  );
}
