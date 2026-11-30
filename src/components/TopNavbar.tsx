import { useMemo, useState } from 'react';
import {
  Sparkles,
  Lightbulb,
  Code2,
  HelpCircle,
  Search,
  FolderPlus,
  ChevronRight,
  Home,
  AlertTriangle,
  LogIn,
  LogOut,
  RefreshCw,
  Download,
  Undo2,
  Redo2,
  Map as MapIcon,
  Package2,
  MoreHorizontal,
  CloudOff,
  Layers,
} from 'lucide-react';
import {
  defaultStorageManager,
  exportWorkspaceJsonBackup,
  loginWithGoogle,
  requestSignOut,
  useAtollStore,
  useAtollStoreInstance,
  useAuthState,
  useCloudSyncState,
} from '../hooks/useAtollStore';
import { isApplePlatform } from '../hooks/useAccessibilityPrefs';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Separator } from './ui/separator';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from './ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from './ui/tooltip';
import { ShortcutsModal } from './ShortcutsModal';
import {
  findNonOverlappingPosition,
  getCurrentViewportCenter,
} from '../utils/canvasViewport';
import { generateId } from '../utils/id';
import { toast } from 'sonner';

function formatCapacityLabel(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))}KB`;
}

export interface TopNavbarProps {
  onOpenQuickCapture?: () => void;
  onOpenLanding?: () => void;
  isMiniMapOpen?: boolean;
  onToggleMiniMap?: () => void;
  isVaultOpen?: boolean;
  onToggleVault?: () => void;
  shortcutsOpen?: boolean;
  onShortcutsOpenChange?: (open: boolean) => void;
}

export function TopNavbar({
  onOpenQuickCapture,
  onOpenLanding,
  isMiniMapOpen = false,
  onToggleMiniMap,
  isVaultOpen = false,
  onToggleVault,
  shortcutsOpen: controlledShortcutsOpen,
  onShortcutsOpenChange,
}: TopNavbarProps) {
  const store = useAtollStore();
  const storeInstance = useAtollStoreInstance();
  const cloudSync = useCloudSyncState();
  const authState = useAuthState();

  const [internalShortcutsOpen, setInternalShortcutsOpen] = useState(false);
  const isShortcutsControlled = controlledShortcutsOpen !== undefined;
  const shortcutsOpen = isShortcutsControlled ? controlledShortcutsOpen : internalShortcutsOpen;
  const setShortcutsOpen = (next: boolean) => {
    if (!isShortcutsControlled) {
      setInternalShortcutsOpen(next);
    }
    onShortcutsOpenChange?.(next);
  };

  const [subpageModalOpen, setSubpageModalOpen] = useState(false);
  const [subpageTitle, setSubpageTitle] = useState('새 아이디어 공간');
  const [subpageParentMode, setSubpageParentMode] = useState<'current' | 'root'>('current');

  const isApple = useMemo(() => isApplePlatform(), []);
  const modKey = isApple ? '⌘' : 'Ctrl+';
  const redoLabel = isApple ? '⌘⇧Z' : 'Ctrl+Y';

  const canUndo = storeInstance.canUndo();
  const canRedo = storeInstance.canRedo();

  const vaultCount = Array.isArray(store.vault)
    ? store.vault.length
    : Object.values(store.vault || {}).length;

  // Breadcrumb hierarchy calculation
  const currentSubId = store.currentSubcanvasId;
  const activeNodesCount = Object.values(store.nodes || {}).filter(
    (n) => (n.subcanvasId ?? null) === (currentSubId ?? null)
  ).length;
  const subcanvases = store.subcanvases || {};

  const breadcrumbs = [];
  let curr = currentSubId;
  while (curr && subcanvases[curr]) {
    breadcrumbs.unshift({
      id: curr,
      name: subcanvases[curr].title || '하위 페이지',
    });
    curr = subcanvases[curr].parentSubcanvasId ?? null;
  }

  const handleOpenCreateSubpage = () => {
    setSubpageTitle('새 아이디어 공간');
    setSubpageParentMode('current');
    setSubpageModalOpen(true);
  };

  const handleConfirmCreateSubpage = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = subpageTitle.trim();
    if (!trimmed) return;

    const parentId =
      subpageParentMode === 'root' ? null : (store.currentSubcanvasId ?? null);
    const newSubId = storeInstance.createSubcanvas(trimmed, parentId);
    storeInstance.enterSubcanvas(newSubId);
    setSubpageModalOpen(false);
  };

  const handleNavigateToBreadcrumb = (subId: string | null) => {
    if (subId === null) {
      while (storeInstance.getState().currentSubcanvasId !== null) {
        storeInstance.exitToParentSubcanvas();
      }
    } else {
      storeInstance.enterSubcanvas(subId);
    }
  };

  const handleAddNode = (type: 'memo' | 'code') => {
    const activeNodes = Object.values(store.nodes || {}).filter(
      (n) => (n.subcanvasId ?? null) === (currentSubId ?? null)
    );
    const { x, y } = findNonOverlappingPosition(
      getCurrentViewportCenter(20),
      activeNodes
    );
    const defaultTitle = type === 'memo' ? '새 메모' : 'JS 코드 샌드박스';
    const defaultContent =
      type === 'code'
        ? `// 즉시 실행 가능한 JavaScript\nconst msg = "Hello Atoll!";\nconsole.log(msg);\nreturn msg;`
        : '';

    storeInstance.addNode({
      id: generateId('block'),
      type,
      x,
      y,
      width: type === 'code' ? 280 : 240,
      height: type === 'code' ? 268 : 120,
      title: defaultTitle,
      content: defaultContent,
      subcanvasId: currentSubId ?? undefined,
    });
  };

  return (
    <TooltipProvider delayDuration={200}>
      <header className="glass-surface fixed top-[max(0.75rem,env(safe-area-inset-top))] left-[max(0.75rem,env(safe-area-inset-left))] right-[max(0.75rem,env(safe-area-inset-right))] z-40 min-h-11 py-1 px-2 sm:px-3 rounded-[6px] bg-[var(--surface-chrome)] border border-[var(--border-subtle)] shadow-xs backdrop-blur-md flex items-center justify-between gap-1.5 sm:gap-2 select-none">
        {/* Leading: Brand, Breadcrumbs & Sync Status */}
        <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 flex-1">
          <h1 className="m-0 pr-1.5 sm:pr-2 border-r border-[var(--border-subtle)] shrink-0">
            <button
              type="button"
              onClick={onOpenLanding}
              className="flex items-center gap-1.5 min-h-7 px-1 rounded-[4px] cursor-pointer hover:bg-[var(--surface-hover)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              title="첫 화면 열기"
              aria-label="첫 화면 열기"
            >
              <span className="w-6 h-6 rounded-[4px] bg-[var(--accent-bg)] flex items-center justify-center text-[var(--accent-fg)]">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
              <span className="text-xs font-bold tracking-wider text-[var(--ink-primary)] font-mono">
                ATOLL
              </span>
            </button>
          </h1>

          {/* Breadcrumb Hierarchy */}
          <nav
            aria-label="캔버스 경로 탐색"
            className="flex items-center gap-0.5 sm:gap-1 text-xs text-[var(--ink-secondary)] min-w-0 flex-1 whitespace-nowrap"
          >
            <ol className="flex items-center gap-0.5 list-none m-0 p-0 overflow-x-auto min-w-0 scrollbar-hide">
              <li className="flex items-center shrink-0">
                <button
                  type="button"
                  onClick={() => handleNavigateToBreadcrumb(null)}
                  className={`flex items-center gap-1 px-1.5 min-h-7 rounded-[4px] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                    currentSubId === null ? 'font-semibold text-[var(--ink-primary)]' : ''
                  }`}
                  title="메인 캔버스"
                >
                  <Home className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">메인</span>
                </button>
              </li>

              {breadcrumbs.map((crumb) => (
                <li key={crumb.id} className="flex items-center gap-0.5 shrink-0">
                  <ChevronRight className="w-3 h-3 text-[var(--ink-secondary)] shrink-0" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => handleNavigateToBreadcrumb(crumb.id)}
                    className={`px-1.5 min-h-7 rounded-[4px] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] transition-colors max-w-[92px] sm:max-w-[140px] truncate cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                      currentSubId === crumb.id ? 'font-semibold text-[var(--ink-primary)] bg-[var(--surface-chip)]' : ''
                    }`}
                    title={crumb.name}
                  >
                    {crumb.name}
                  </button>
                </li>
              ))}
            </ol>

            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={handleOpenCreateSubpage}
                  aria-label="새 하위 페이지 생성"
                  className="hit-target-expand w-7 h-7 rounded-[4px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] ml-0.5 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                >
                  <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </TooltipTrigger>
              <TooltipContent>새 하위 페이지</TooltipContent>
            </Tooltip>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="하위 페이지 목록"
                  title="하위 페이지 목록"
                  className="hit-target-expand w-7 h-7 rounded-[4px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                >
                  <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-52 max-h-64 overflow-y-auto">
                <DropdownMenuLabel>페이지 이동</DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => handleNavigateToBreadcrumb(null)}
                  className={currentSubId === null ? 'font-semibold text-[var(--ink-primary)] bg-[var(--surface-chip)]' : ''}
                >
                  <Home className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">메인 캔버스</span>
                </DropdownMenuItem>
                {Object.values(subcanvases).length > 0 ? (
                  <>
                    <DropdownMenuSeparator />
                    {Object.values(subcanvases).map((sub) => (
                      <DropdownMenuItem
                        key={sub.id}
                        onClick={() => handleNavigateToBreadcrumb(sub.id)}
                        className={currentSubId === sub.id ? 'font-semibold text-[var(--ink-primary)] bg-[var(--surface-chip)]' : ''}
                      >
                        <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{sub.title || '하위 페이지'}</span>
                      </DropdownMenuItem>
                    ))}
                  </>
                ) : (
                  <div className="px-2.5 py-1.5 text-[11px] text-[var(--ink-secondary)]">
                    생성된 하위 페이지가 없습니다
                  </div>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </nav>

          {/* Semantic Metric & Persistence Status (Visible across narrow & wide screens) */}
          <dl className="flex items-center gap-2 m-0 shrink-0">
            <div className="sr-only">
              <dt>활성 블럭 수</dt>
              <dd>{activeNodesCount} 블럭</dd>
            </div>

            <div className="flex items-center gap-1 text-[11px] font-mono text-[var(--ink-secondary)]">
              <dt className="sr-only">저장 동기화 상태</dt>
              <dd className="m-0">
                {!authState.user ? (
                  <span className="sr-only">로컬 저장됨</span>
                ) : cloudSync.status === 'syncing' ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="flex items-center gap-1 text-[var(--info-ink)]" aria-label="클라우드 동기화 중">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        <span className="hidden lg:inline">동기화 중...</span>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>클라우드 동기화 중...</TooltipContent>
                  </Tooltip>
                ) : cloudSync.status === 'cloud-synced' && cloudSync.isNearCapacity ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span
                        className="flex items-center gap-1 text-[var(--warning-ink)] cursor-default"
                        aria-label="문서 용량 주의"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                        <span className="hidden lg:inline">용량 주의</span>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      {`문서 용량(${formatCapacityLabel(cloudSync.estimatedDocBytes)})이 한도에 근접했습니다. 보관함 정리를 권장합니다.`}
                    </TooltipContent>
                  </Tooltip>
                ) : cloudSync.status === 'offline' ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span
                        className="flex items-center gap-1 text-[var(--warning-ink)] cursor-default"
                        aria-label="오프라인 상태"
                      >
                        <CloudOff className="w-3.5 h-3.5" aria-hidden="true" />
                        <span className="hidden lg:inline">오프라인</span>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>오프라인 (로컬 보관 중) • 인터넷 연결 시 자동 동기화됩니다</TooltipContent>
                  </Tooltip>
                ) : cloudSync.status === 'error' ? (
                  <button
                    type="button"
                    onClick={() => void defaultStorageManager.flushToCloud({ manual: true })}
                    title={cloudSync.lastError || '클릭하여 다시 동기화'}
                    className="flex items-center gap-1 text-[var(--danger-ink)] hover:underline min-h-7 px-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-[3px]"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">동기화 오류</span>
                  </button>
                ) : (
                  <span className="sr-only">
                    {cloudSync.status === 'cloud-synced' ? '클라우드 동기화됨' : '로컬 저장됨'}
                  </span>
                )}
              </dd>
            </div>
          </dl>
        </div>

        {/* Trailing: Toolkit, Undo/Redo, Vault, MiniMap & Account */}
        <div className="flex items-center gap-1 shrink-0">
          {/* Primary Action: Search & Quick Capture */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="primary"
                size="xs"
                onClick={onOpenQuickCapture}
                className="px-2 sm:px-2.5 text-xs font-medium rounded-[4px]"
                aria-label="검색 및 빠른 캡처 열기"
              >
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">검색 · 추가</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>{`검색 / 빠른 캡처 (${modKey}K)`}</TooltipContent>
          </Tooltip>

          {/* Contiguous Quick Block Creation Bar (sm+) */}
          <div className="hidden sm:inline-flex items-center bg-[var(--surface-chip)] p-0.5 rounded-[4px] border border-[var(--border-subtle)]">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => handleAddNode('memo')}
                  className="rounded-[3px]"
                  aria-label="메모 블럭 추가"
                >
                  <Lightbulb className="w-3.5 h-3.5" aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>메모 추가</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => handleAddNode('code')}
                  className="rounded-[3px]"
                  aria-label="코드 블럭 추가"
                >
                  <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>코드 블럭 추가</TooltipContent>
            </Tooltip>
          </div>

          {/* Contiguous Undo / Redo Bar (md+, also available in mobile overflow menu) */}
          <div className="hidden md:inline-flex items-center bg-[var(--surface-chip)] p-0.5 rounded-[4px] border border-[var(--border-subtle)]">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={!canUndo}
                  onClick={() => storeInstance.undo()}
                  className="rounded-[3px]"
                  aria-label="실행 취소"
                >
                  <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{`실행 취소 (${modKey}Z)`}</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={!canRedo}
                  onClick={() => storeInstance.redo()}
                  className="rounded-[3px]"
                  aria-label="다시 실행"
                >
                  <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{`다시 실행 (${redoLabel})`}</TooltipContent>
            </Tooltip>
          </div>

          <Separator orientation="vertical" className="hidden sm:block h-5 mx-0.5" />

          {/* Vault Toggle (Moved from bottom edge to TopNavbar per strict macOS HIG) */}
          {onToggleVault && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  aria-pressed={isVaultOpen}
                  aria-label={`보관함 (${vaultCount}개)`}
                  onClick={onToggleVault}
                  className={`px-2 gap-1.5 rounded-[4px] border ${
                    isVaultOpen
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)] border-[var(--border-strong)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-elevated)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <Package2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden md:inline">보관함</span>
                  {vaultCount > 0 && (
                    <Badge variant="default" className="px-1.5 py-0 text-[11px] font-mono rounded-[3px]">
                      {vaultCount}
                    </Badge>
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{`보관함 (${vaultCount}개)`}</TooltipContent>
            </Tooltip>
          )}

          {/* MiniMap Toggle (Moved from bottom edge to TopNavbar per strict macOS HIG) */}
          {onToggleMiniMap && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-pressed={isMiniMapOpen}
                  aria-label="미니맵 토글"
                  onClick={onToggleMiniMap}
                  className={`hidden sm:inline-flex rounded-[4px] ${
                    isMiniMapOpen
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                      : ''
                  }`}
                >
                  <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{isMiniMapOpen ? '미니맵 닫기' : '미니맵 열기'}</TooltipContent>
            </Tooltip>
          )}

          {/* Shortcuts Guide Button (md+) */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setShortcutsOpen(true)}
                aria-label="단축키 가이드"
                className="hidden md:inline-flex rounded-[4px]"
              >
                <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>단축키 가이드 (?)</TooltipContent>
          </Tooltip>

          {/* Narrow-Screen Overflow Menu (md:hidden) — Preserves 100% functionality across all size classes */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="도구 더보기 메뉴"
                className="md:hidden rounded-[4px]"
              >
                <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuLabel>편집 및 도구</DropdownMenuLabel>
              <DropdownMenuItem
                disabled={!canUndo}
                onClick={() => storeInstance.undo()}
              >
                <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                실행 취소
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!canRedo}
                onClick={() => storeInstance.redo()}
              >
                <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
                다시 실행
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => handleAddNode('memo')}>
                <Lightbulb className="w-3.5 h-3.5" aria-hidden="true" />
                메모 블럭 추가
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleAddNode('code')}>
                <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                코드 블럭 추가
              </DropdownMenuItem>
              {onToggleMiniMap && (
                <DropdownMenuItem onClick={onToggleMiniMap}>
                  <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
                  {isMiniMapOpen ? '미니맵 닫기' : '미니맵 열기'}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setShortcutsOpen(true)}>
                <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                단축키 가이드
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Google Account / Cloud Sync Dropdown */}
          {authState.user ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  className="px-1.5 gap-1.5 text-xs text-[var(--ink-primary)] rounded-[4px] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-hover)]"
                  aria-label="계정 및 클라우드 동기화 메뉴"
                >
                  {authState.user.photoURL ? (
                    <img
                      src={authState.user.photoURL}
                      alt={authState.user.displayName || '프로필'}
                      className="w-4 h-4 rounded-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="w-4 h-4 rounded-full bg-[var(--accent-bg)] text-[var(--accent-fg)] text-[11px] font-bold flex items-center justify-center">
                      {(authState.user.displayName || authState.user.email || 'U')[0].toUpperCase()}
                    </span>
                  )}
                  <span className="hidden lg:inline max-w-[90px] truncate font-medium">
                    {authState.user.displayName || authState.user.email || '내 계정'}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="normal-case font-normal">
                  <div className="font-semibold text-[var(--ink-primary)] text-xs truncate">
                    {authState.user.displayName || 'Google 사용자'}
                  </div>
                  <div className="text-[11px] text-[var(--ink-secondary)] truncate">
                    {authState.user.email}
                  </div>
                  <div className="text-[11px] font-mono text-[var(--ink-secondary)] mt-1">
                    버전 #{cloudSync.baseRevision} • {formatCapacityLabel(cloudSync.estimatedDocBytes)}
                    {cloudSync.isChunked ? ' • 분할 저장' : ''}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => {
                    void defaultStorageManager.flushToCloud({ manual: true }).then((res) => {
                      if (res.ok) toast.success('클라우드에 저장되었습니다.');
                      else if (res.message) toast.warning(res.message);
                    });
                  }}
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  {`지금 클라우드 동기화 (${modKey}S)`}
                </DropdownMenuItem>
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
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="default"
                  size="xs"
                  disabled={authState.loading}
                  onClick={() => void loginWithGoogle()}
                  aria-label="Google 로그인"
                  className="px-2 gap-1 text-xs rounded-[4px]"
                >
                  <LogIn className="w-3.5 h-3.5 text-[var(--ink-secondary)]" aria-hidden="true" />
                  <span className="hidden sm:inline">로그인</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Google 로그인으로 클라우드 동기화</TooltipContent>
            </Tooltip>
          )}
        </div>
      </header>

      {/* Shortcuts Modal */}
      <ShortcutsModal open={shortcutsOpen} onOpenChange={setShortcutsOpen} />

      {/* Semantic Form Modal for Subpage Creation */}
      <Dialog open={subpageModalOpen} onOpenChange={setSubpageModalOpen}>
        <DialogContent className="max-w-xs p-5">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">
              새 하위 페이지 생성
            </DialogTitle>
            <DialogDescription className="sr-only">
              새 하위 페이지의 이름과 생성 위치를 지정합니다.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleConfirmCreateSubpage} className="space-y-3 mt-1">
            <div className="space-y-1">
              <label
                htmlFor="subpage-title"
                className="block text-xs font-medium text-[var(--ink-primary)]"
              >
                하위 페이지 이름
              </label>
              <input
                id="subpage-title"
                name="title"
                type="text"
                required
                value={subpageTitle}
                onChange={(e) => setSubpageTitle(e.target.value)}
                placeholder="새 아이디어 공간"
                className="w-full min-h-9 px-2.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] bg-[var(--surface-canvas)] border border-[var(--border-subtle)] rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              />
            </div>

            <fieldset className="border border-[var(--border-subtle)] rounded-[4px] p-2.5 space-y-2">
              <legend className="px-1 text-xs font-medium text-[var(--ink-secondary)]">
                생성 위치 선택
              </legend>
              <div className="flex items-center gap-2">
                <input
                  id="subpage-target-current"
                  type="radio"
                  name="targetPage"
                  value="current"
                  checked={subpageParentMode === 'current'}
                  onChange={() => setSubpageParentMode('current')}
                  className="accent-[var(--accent-bg)] focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                />
                <label
                  htmlFor="subpage-target-current"
                  className="text-xs text-[var(--ink-primary)] cursor-pointer"
                >
                  현재 페이지 하위에 생성
                </label>
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="subpage-target-root"
                  type="radio"
                  name="targetPage"
                  value="root"
                  checked={subpageParentMode === 'root'}
                  onChange={() => setSubpageParentMode('root')}
                  className="accent-[var(--accent-bg)] focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                />
                <label
                  htmlFor="subpage-target-root"
                  className="text-xs text-[var(--ink-primary)] cursor-pointer"
                >
                  메인 캔버스(Root) 직속 생성
                </label>
              </div>
            </fieldset>

            <DialogFooter className="flex justify-end gap-1.5 pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSubpageModalOpen(false)}
              >
                취소
              </Button>
              <Button type="submit" variant="primary" size="sm">
                생성 및 이동
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  );
}
