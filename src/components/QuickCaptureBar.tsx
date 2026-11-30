import { useState, useEffect, useMemo, useRef } from 'react';
import { useAtollStore, useAtollStoreInstance } from '../hooks/useAtollStore';
import { isApplePlatform, usePrefersReducedMotion } from '../hooks/useAccessibilityPrefs';
import {
  Sparkles,
  X,
  FileText,
  Code2,
  CornerDownLeft,
  Image as ImageIcon,
  Video,
  FileUp,
  Search,
  ArrowUpRight,
} from 'lucide-react';
import { AtollNode } from '../state/types';
import { isOversizedDataUrl } from '../storage/contentHash';
import {
  findNonOverlappingPosition,
  focusNodeInViewport,
  getCurrentViewportCenter,
} from '../utils/canvasViewport';
import { generateId } from '../utils/id';
import { toast } from 'sonner';
import { Kbd } from './ui/kbd';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from './ui/dialog';

interface QuickCaptureBarProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

type CaptureType = 'memo' | 'code' | 'image' | 'video' | 'pdf';

const CAPTURE_TYPES: Array<{ type: CaptureType; label: string; icon: typeof FileText }> = [
  { type: 'memo', label: '메모', icon: FileText },
  { type: 'code', label: '코드', icon: Code2 },
  { type: 'image', label: '이미지', icon: ImageIcon },
  { type: 'video', label: '영상', icon: Video },
  { type: 'pdf', label: '문서', icon: FileUp },
];

const DEFAULT_CODE_TEMPLATE = `// 즉시 실행 가능한 JavaScript\nconst msg = "Hello Atoll!";\nconsole.log(msg);\nreturn msg;`;

function getNodeTypeIcon(type?: string) {
  switch (type) {
    case 'code':
      return <Code2 className="w-3.5 h-3.5 text-[var(--ink-secondary)] shrink-0" aria-hidden="true" />;
    case 'image':
      return <ImageIcon className="w-3.5 h-3.5 text-[var(--ink-secondary)] shrink-0" aria-hidden="true" />;
    case 'video':
      return <Video className="w-3.5 h-3.5 text-[var(--ink-secondary)] shrink-0" aria-hidden="true" />;
    case 'pdf':
      return <FileUp className="w-3.5 h-3.5 text-[var(--ink-secondary)] shrink-0" aria-hidden="true" />;
    default:
      return <FileText className="w-3.5 h-3.5 text-[var(--ink-secondary)] shrink-0" aria-hidden="true" />;
  }
}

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
  const [activeResultIndex, setActiveResultIndex] = useState<number>(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const storeState = useAtollStore();
  const store = useAtollStoreInstance();
  const prefersReducedMotion = usePrefersReducedMotion();
  const modKey = useMemo(() => (isApplePlatform() ? '⌘' : 'Ctrl'), []);

  // Reset highlighted search row whenever query or open state changes
  useEffect(() => {
    setActiveResultIndex(-1);
  }, [inputValue, open]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) {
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
      }
    };

    document.addEventListener('keydown', down);
    return () => document.removeEventListener('keydown', down);
  }, [open, isControlled]);

  // Real-time search across all active blocks (root + all subcanvases)
  const searchResults = useMemo(() => {
    const q = inputValue.trim().toLowerCase();
    if (!q) return [];

    const subcanvases = storeState.subcanvases || {};
    const allNodes = Object.values(storeState.nodes || {});

    const scored = allNodes
      .map((node) => {
        const titleText = (node.title || '').toLowerCase();
        const contentText = (node.content || '').toLowerCase();
        const titleMatches = titleText.includes(q);
        const contentMatches = contentText.includes(q);
        if (!titleMatches && !contentMatches) return null;

        const locationName = node.subcanvasId
          ? (subcanvases[node.subcanvasId]?.title || '하위 페이지')
          : '메인';
        const score = titleMatches ? (titleText.startsWith(q) ? 3 : 2) : 1;
        return { node, locationName, score };
      })
      .filter((item): item is { node: AtollNode; locationName: string; score: number } => item !== null)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);

    return scored;
  }, [inputValue, storeState.nodes, storeState.subcanvases]);

  const handleJumpToNode = (targetNode: AtollNode) => {
    const targetSubId = targetNode.subcanvasId ?? null;
    const currentSubId = store.getState().currentSubcanvasId ?? null;

    if (targetSubId !== currentSubId) {
      if (targetSubId === null) {
        while (store.getState().currentSubcanvasId !== null) {
          store.exitToParentSubcanvas();
        }
      } else {
        store.enterSubcanvas(targetSubId);
      }
    }

    setInputValue('');
    setOpen(false);

    // Wait a tick for subcanvas React Flow nodes/viewport to settle before centering
    setTimeout(() => {
      focusNodeInViewport(targetNode, {
        duration: prefersReducedMotion ? 0 : 220,
      });
    }, 80);
  };

  const handleCapture = () => {
    const rawInput = inputValue.trim();
    if (!rawInput) return;

    let typeToUse: CaptureType = selectedType;
    let finalTitle = rawInput;
    let finalContent = '';
    let mediaUrl: string | undefined = undefined;

    const isUrl =
      /^https?:\/\//i.test(rawInput) ||
      rawInput.startsWith('data:') ||
      rawInput.startsWith('blob:');

    if (typeToUse === 'code') {
      finalTitle = rawInput;
      finalContent = DEFAULT_CODE_TEMPLATE;
    } else if (typeToUse !== 'memo') {
      if (isUrl) {
        if (isOversizedDataUrl(rawInput)) {
          toast.error(
            '50KB 이상의 인라인 데이터 URL은 클라우드 저장 한도를 초과할 수 있습니다. 외부 URL을 입력해 주세요.'
          );
          return;
        }
        mediaUrl = rawInput;
        finalContent = rawInput;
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

    const stateSnap = store.getState();
    const currentSubId = stateSnap.currentSubcanvasId ?? null;
    const activeNodes = Object.values(stateSnap.nodes).filter(
      (n) => (n.subcanvasId ?? null) === currentSubId
    );
    const { x, y } = findNonOverlappingPosition(
      getCurrentViewportCenter(20),
      activeNodes
    );

    store.addNode({
      id: generateId('block'),
      type: typeToUse,
      x,
      y,
      width: typeToUse === 'code' ? 280 : typeToUse === 'memo' ? 260 : 300,
      height: typeToUse === 'code' ? 268 : typeToUse === 'memo' ? 140 : 200,
      title: finalTitle,
      content: finalContent,
      metadata: mediaUrl
        ? {
            mediaType: typeToUse,
            mediaUrl,
          }
        : undefined,
      subcanvasId: currentSubId ?? undefined,
    });

    setInputValue('');
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        hideCloseButton
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          inputRef.current?.focus();
        }}
        className="top-16 sm:top-24 translate-y-0 p-0 max-w-xl gap-0 overflow-hidden bg-[var(--surface-elevated)] border-[var(--border-subtle)] rounded-[8px] shadow-2xl data-[state=open]:slide-in-from-top-2 data-[state=closed]:slide-out-to-top-2"
      >
        <DialogTitle className="sr-only">검색 및 빠른 생각 캡처</DialogTitle>
        <DialogDescription className="sr-only">
          새 블럭을 빠르게 생성하거나 기존 캔버스와 하위 페이지의 블럭을 검색해 바로 이동할 수 있습니다.
        </DialogDescription>

        <div className="flex flex-col overflow-hidden">
          {/* Type Switcher Chips */}
          <div className="flex items-center gap-1.5 px-4 pt-3 pb-2 border-b border-[var(--border-subtle)] bg-[var(--surface-canvas)] overflow-x-auto flex-nowrap whitespace-nowrap scrollbar-hide">
            <span className="text-[11px] text-[var(--ink-secondary)] font-medium mr-1 shrink-0 select-none">
              유형
            </span>
            {CAPTURE_TYPES.map(({ type, label, icon: Icon }) => (
              <button
                key={type}
                type="button"
                aria-pressed={selectedType === type}
                onClick={() => setSelectedType(type)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 min-h-7 rounded-[4px] text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                  selectedType === type
                    ? 'bg-[var(--accent-bg)] text-[var(--accent-fg)] shadow-xs'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>

          {/* Search & Capture Input */}
          <div className="flex items-center px-4 gap-2">
            <label htmlFor="quick-capture-input" className="sr-only">
              검색 또는 빠른 생각 캡처 입력
            </label>
            {searchResults.length > 0 ? (
              <Search className="w-4 h-4 text-[var(--accent-ink)] shrink-0" aria-hidden="true" />
            ) : (
              <Sparkles className="w-4 h-4 text-[var(--ink-secondary)] shrink-0" aria-hidden="true" />
            )}
            <input
              ref={inputRef}
              id="quick-capture-input"
              name="quickCapture"
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;

                if (e.key === 'ArrowDown' && searchResults.length > 0) {
                  e.preventDefault();
                  setActiveResultIndex((prev) =>
                    prev < searchResults.length - 1 ? prev + 1 : -1
                  );
                  return;
                }

                if (e.key === 'ArrowUp' && searchResults.length > 0) {
                  e.preventDefault();
                  setActiveResultIndex((prev) =>
                    prev > -1 ? prev - 1 : searchResults.length - 1
                  );
                  return;
                }

                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (activeResultIndex >= 0 && searchResults[activeResultIndex]) {
                    handleJumpToNode(searchResults[activeResultIndex].node);
                  } else {
                    handleCapture();
                  }
                }
              }}
              placeholder={
                selectedType === 'memo'
                  ? '어떤 생각이든 적거나 기존 블럭을 검색하세요...'
                  : selectedType === 'code'
                    ? '새 코드 블럭 제목을 입력하거나 검색하세요...'
                    : `${CAPTURE_TYPES.find((t) => t.type === selectedType)?.label} URL 입력 또는 블럭 검색...`
              }
              className="flex-1 h-12 bg-transparent outline-none text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] text-sm font-medium focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-[3px] px-1"
            />
            {inputValue ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setInputValue('');
                    inputRef.current?.focus();
                  }}
                  aria-label="입력 지우기"
                  title="입력 지우기"
                  className="hit-target-expand w-7 h-7 rounded-[4px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleCapture}
                  className="flex items-center gap-1 px-2.5 min-h-7 text-xs bg-[var(--accent-bg)] text-[var(--accent-fg)] font-semibold rounded-[4px] hover:bg-[var(--accent-hover)] transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                >
                  <span>추가</span>
                  <CornerDownLeft className="w-3 h-3" aria-hidden="true" />
                </button>
              </>
            ) : null}
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="hit-target-expand w-7 h-7 rounded-[4px] inline-flex items-center justify-center hover:bg-[var(--surface-hover)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              title="닫기 (ESC)"
              aria-label="빠른 캡처 닫기"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Live Search Results */}
          {searchResults.length > 0 && (
            <div className="border-t border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-2 py-2 max-h-60 overflow-y-auto">
              <div className="px-2 pb-1 text-[11px] font-medium text-[var(--ink-secondary)] flex items-center justify-between">
                <span>기존 블럭 검색 결과 ({searchResults.length})</span>
                <span className="font-mono text-[11px]">↑↓ 이동 • Enter 이동</span>
              </div>
              <ul className="space-y-0.5 list-none m-0 p-0" role="listbox" aria-label="기존 블럭 검색 결과">
                {searchResults.map(({ node, locationName }, idx) => {
                  const isHighlighted = activeResultIndex === idx;
                  return (
                    <li key={node.id} role="option" aria-selected={isHighlighted}>
                      <button
                        type="button"
                        onClick={() => handleJumpToNode(node)}
                        onMouseEnter={() => setActiveResultIndex(idx)}
                        className={`w-full text-left px-2.5 py-2 rounded-[4px] flex items-center justify-between gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                          isHighlighted
                            ? 'bg-[var(--accent-soft)] text-[var(--ink-primary)]'
                            : 'hover:bg-[var(--surface-hover)] text-[var(--ink-primary)]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {getNodeTypeIcon(node.type)}
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">
                              {node.title || '제목 없는 블럭'}
                            </div>
                            {node.content && (
                              <div className="text-[11px] text-[var(--ink-secondary)] truncate">
                                {node.content}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0 text-[11px] text-[var(--ink-secondary)]">
                          <span className="px-1.5 py-0.5 rounded-[3px] bg-[var(--surface-chip)] max-w-[96px] truncate">
                            {locationName}
                          </span>
                          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Bottom Hotkey Help Bar */}
          <div className="hidden sm:flex px-4 py-2 text-[11px] text-[var(--ink-secondary)] items-center justify-between bg-[var(--surface-canvas)] border-t border-[var(--border-subtle)] select-none">
            <span className="flex items-center gap-1.5">
              <Kbd>Enter</Kbd>
              <span>{activeResultIndex >= 0 ? '선택한 블럭으로 이동' : '캔버스에 즉시 저장'}</span>
            </span>
            <span className="flex items-center gap-2">
              <span className="flex items-center gap-1">
                <Kbd>{modKey}</Kbd>
                <Kbd>K</Kbd>
                <span>열기/닫기</span>
              </span>
              <span className="flex items-center gap-1">
                <Kbd>ESC</Kbd>
                <span>닫기</span>
              </span>
            </span>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
