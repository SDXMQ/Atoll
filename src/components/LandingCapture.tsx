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
import {
  findNonOverlappingPosition,
  getCurrentViewportCenter,
} from "../utils/canvasViewport";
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

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function LandingCapture({ onDismiss }: LandingCaptureProps) {
  const store = useAtollStoreInstance();
  const authState = useAuthState();
  const cloudSync = useCloudSyncState();
  const [content, setContent] = useState("");
  const [attachedMedia, setAttachedMedia] = useState<AttachedMedia | null>(
    null,
  );
  const dialogRef = useRef<HTMLElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const ignoreNextEscapeRef = useRef(false);

  const dismissWithFocusRestore = () => {
    const target = previouslyFocusedRef.current;
    onDismiss();
    if (target) {
      requestAnimationFrame(() => {
        if (target.isConnected && typeof target.focus === "function") {
          target.focus();
        }
      });
    }
  };

  useEffect(() => {
    const active = document.activeElement as HTMLElement | null;
    if (active && !dialogRef.current?.contains(active)) {
      previouslyFocusedRef.current = active;
    }
    textareaRef.current?.focus();
  }, []);

  // Keyboard focus trap + Escape dismissal (HIG Full Keyboard Access & Modality)
  useEffect(() => {
    const handleDialogKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Yield to open Radix popovers/menus (including menus closed synchronously by Radix on Escape)
        if (
          ignoreNextEscapeRef.current ||
          document.querySelector('[role="menu"][data-state="open"]')
        ) {
          ignoreNextEscapeRef.current = false;
          return;
        }
        e.preventDefault();
        dismissWithFocusRestore();
        return;
      }

      if (e.key === "Tab" && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        ).filter((el) => el.offsetParent !== null);

        if (focusables.length === 0) return;

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (e.shiftKey) {
          if (!active || active === first || !dialogRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (!active || active === last || !dialogRef.current.contains(active)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    window.addEventListener("keydown", handleDialogKeyDown);
    return () => window.removeEventListener("keydown", handleDialogKeyDown);
  }, [onDismiss]);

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
      toast.error("내용을 입력해 주세요.");
      return;
    }

    if (urlToUse && isOversizedDataUrl(urlToUse)) {
      toast.error(
        "50KB 이상의 인라인 데이터 URL은 클라우드 저장 한도를 초과할 수 있습니다. 외부 이미지 URL을 입력해 주세요.",
      );
      return;
    }

    const stateSnap = store.getState();
    const currentSubId = stateSnap.currentSubcanvasId ?? null;
    const activeNodes = Object.values(stateSnap.nodes).filter(
      (n) => (n.subcanvasId ?? null) === currentSubId,
    );
    const baseCenter = getCurrentViewportCenter(16);
    const { x: spawnX, y: spawnY } = findNonOverlappingPosition(
      baseCenter,
      activeNodes,
    );

    let nodeType: "memo" | "image" | "video" | "pdf" = "memo";
    const lines = textToUse.split(/\r?\n/);
    const firstLine = (lines[0] || "").trim();
    const restContent = lines.slice(1).join("\n").trim();
    let title = firstLine || "새 아이디어";
    let nodeContent = restContent;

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
      id: generateId("block"),
      type: nodeType,
      x: spawnX,
      y: spawnY,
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
      subcanvasId: currentSubId ?? undefined,
    });

    dismissWithFocusRestore();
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
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="landing-hero-title"
      className="fixed inset-0 z-[600] flex items-center justify-center bg-[var(--surface-canvas)] text-[var(--ink-primary)] animate-in fade-in duration-200"
    >
      {/* Safe-area-aware Top Bar */}
      <div className="absolute top-[max(1.5rem,env(safe-area-inset-top))] left-[max(1.5rem,env(safe-area-inset-left))] right-[max(1.5rem,env(safe-area-inset-right))] flex items-center justify-between pointer-events-auto select-none">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-[6px] bg-[var(--accent-bg)] flex items-center justify-center text-[var(--accent-fg)] shadow-xs">
            <Sparkles className="w-4 h-4" aria-hidden="true" />
          </div>
          <span className="font-mono text-sm font-bold tracking-widest text-[var(--ink-primary)]">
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
                  aria-label="계정 메뉴"
                  className="text-xs text-[var(--ink-primary)] gap-1.5 rounded-full px-2.5 py-1.5 border border-[var(--border-subtle)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-hover)]"
                >
                  {authState.user.photoURL ? (
                    <img
                      src={authState.user.photoURL}
                      alt={authState.user.displayName || "프로필"}
                      className="w-4 h-4 rounded-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="w-4 h-4 rounded-full bg-[var(--accent-bg)] text-[var(--accent-fg)] text-[11px] font-bold flex items-center justify-center">
                      {(authState.user.displayName || authState.user.email || "U")[0].toUpperCase()}
                    </span>
                  )}
                  <span className="hidden sm:inline max-w-[110px] truncate">
                    {authState.user.displayName || authState.user.email}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-52 z-[700]"
                onEscapeKeyDown={() => {
                  ignoreNextEscapeRef.current = true;
                  setTimeout(() => {
                    ignoreNextEscapeRef.current = false;
                  }, 0);
                }}
              >
                <DropdownMenuLabel className="normal-case font-normal">
                  <div className="font-semibold text-[var(--ink-primary)] text-xs truncate">
                    {authState.user.displayName || "Google 사용자"}
                  </div>
                  <div className="text-[11px] text-[var(--ink-secondary)] truncate">
                    {authState.user.email}
                  </div>
                  <div className="text-[11px] font-mono text-[var(--ink-secondary)] mt-1">
                    버전 #{cloudSync.baseRevision}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={exportWorkspaceJsonBackup}>
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  JSON 백업 내보내기
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => void requestSignOut()}
                  className="text-[var(--danger-ink)] focus:bg-[var(--danger-soft)] focus:text-[var(--danger-ink)]"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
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
              className="text-xs gap-1.5 rounded-full px-3 py-1.5"
            >
              <LogIn className="w-3.5 h-3.5 text-[var(--ink-secondary)]" aria-hidden="true" />
              <span>Google 로그인</span>
            </Button>
          )}

          <Button
            variant="ghost"
            size="sm"
            onClick={dismissWithFocusRestore}
            className="text-xs sm:text-sm gap-1.5 rounded-full px-3.5 py-1.5"
          >
            <span>캔버스로 이동</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Centered Capture Area */}
      <div className="w-full max-w-2xl mx-auto flex flex-col items-center justify-center px-4 -mt-6 sm:-mt-10 max-h-[85vh] overflow-y-auto">
        <h2
          id="landing-hero-title"
          className="text-5xl sm:text-6xl md:text-8xl font-mono font-bold tracking-tight text-[var(--ink-primary)] mb-2.5 text-center select-none shrink-0"
        >
          Atoll
        </h2>
        <p className="text-sm sm:text-base text-[var(--ink-secondary)] text-center mb-8 sm:mb-10 font-sans shrink-0">
          어떤 생각이든 자유롭게 기록하고 연결하세요
        </p>

        {/* Rounded Input Capsule Box */}
        <div className="w-full bg-[var(--surface-elevated)] rounded-[28px] border border-[var(--border-subtle)] shadow-sm hover:shadow focus-within:shadow-md focus-within:border-[var(--focus-ring)] transition-all px-3.5 sm:px-5 py-2.5 sm:py-3 flex flex-col gap-2 shrink-0">
          {attachedMedia && (
            <div className="flex items-center gap-2 px-3 py-2 bg-[var(--surface-canvas)] border border-[var(--border-subtle)] rounded-xl text-xs sm:text-sm">
              {attachedMedia.type === "image" && (
                <ImageIcon className="w-4 h-4 text-[var(--ink-secondary)] shrink-0" aria-hidden="true" />
              )}
              {attachedMedia.type === "video" && (
                <Video className="w-4 h-4 text-[var(--ink-secondary)] shrink-0" aria-hidden="true" />
              )}
              {attachedMedia.type === "pdf" && (
                <FileUp className="w-4 h-4 text-[var(--ink-secondary)] shrink-0" aria-hidden="true" />
              )}

              <label htmlFor="landing-media-url" className="sr-only">
                첨부 미디어 URL 입력
              </label>
              <input
                ref={mediaInputRef}
                id="landing-media-url"
                name="mediaUrl"
                type="url"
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
                className="flex-1 bg-transparent border-none outline-none text-xs sm:text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-[3px]"
              />

              <button
                type="button"
                onClick={() => setAttachedMedia(null)}
                className="hit-target-expand w-7 h-7 rounded-full text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                title="첨부 취소"
                aria-label="첨부 취소"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Inline Input Row */}
          <div
            className={`flex w-full gap-2.5 sm:gap-3 ${
              content.includes("\n") ? "items-end" : "items-center"
            }`}
          >
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="w-10 h-10 rounded-full shrink-0 border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] flex items-center justify-center transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                  title="멀티미디어 추가"
                  aria-label="멀티미디어 추가"
                >
                  <Plus className="w-5 h-5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="w-48 z-[700]"
                onEscapeKeyDown={() => {
                  ignoreNextEscapeRef.current = true;
                  setTimeout(() => {
                    ignoreNextEscapeRef.current = false;
                  }, 0);
                }}
              >
                <DropdownMenuItem
                  onClick={() => setAttachedMedia({ type: "image", url: "" })}
                  className="py-2 text-xs sm:text-sm"
                >
                  <ImageIcon className="w-4 h-4 mr-2 text-[var(--ink-secondary)]" aria-hidden="true" />
                  <span>이미지 추가</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setAttachedMedia({ type: "video", url: "" })}
                  className="py-2 text-xs sm:text-sm"
                >
                  <Video className="w-4 h-4 mr-2 text-[var(--ink-secondary)]" aria-hidden="true" />
                  <span>유튜브 영상 추가</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setAttachedMedia({ type: "pdf", url: "" })}
                  className="py-2 text-xs sm:text-sm"
                >
                  <FileUp className="w-4 h-4 mr-2 text-[var(--ink-secondary)]" aria-hidden="true" />
                  <span>문서 / PDF 추가</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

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
                  ? "아이디어에 대한 메모나 설명을 덧붙여 보세요..."
                  : "어떤 생각이든 자유롭게 적어보세요..."
              }
              rows={1}
              style={{ minHeight: "32px", height: "32px" }}
              className="flex-1 resize-none py-0.5 px-2 text-base sm:text-lg text-[var(--ink-primary)] bg-transparent border-none outline-none leading-7 placeholder:text-[var(--ink-secondary)] max-h-48 overflow-y-auto block focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-[3px]"
            />

            <button
              type="button"
              disabled={!canSubmit}
              onClick={handleSubmit}
              className={`w-10 h-10 rounded-full shrink-0 flex items-center justify-center transition-all shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                canSubmit
                  ? "bg-[var(--accent-bg)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] cursor-pointer"
                  : "bg-[var(--surface-chip)] text-[var(--ink-secondary)] cursor-not-allowed opacity-70"
              }`}
              title="아이디어 기록 (Enter)"
              aria-label="아이디어 기록"
            >
              <ArrowUp className="w-5 h-5 stroke-[2.5]" />
            </button>
          </div>
        </div>

        {/* Keyboard shortcut guide */}
        <div className="hidden sm:flex items-center gap-1.5 mt-8 sm:mt-9 text-xs text-[var(--ink-secondary)] font-mono select-none shrink-0">
          <Kbd className="px-1.5 py-0.5">Enter</Kbd>
          <span>새 블럭 생성</span>
          <span className="mx-1" aria-hidden="true">•</span>
          <Kbd className="px-1.5 py-0.5">Shift + Enter</Kbd>
          <span>줄바꿈</span>
          <span className="mx-1" aria-hidden="true">•</span>
          <Kbd className="px-1.5 py-0.5">ESC</Kbd>
          <span>캔버스로 이동</span>
        </div>
      </div>

      {/* Safe-area-aware Bottom Caption */}
      <div className="absolute bottom-[max(1.5rem,env(safe-area-inset-bottom))] left-0 right-0 text-center text-xs text-[var(--ink-secondary)] font-mono pointer-events-none select-none">
        Atoll • Spatial Idea Canvas
      </div>
    </section>
  );
}
