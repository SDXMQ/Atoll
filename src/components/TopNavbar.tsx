import { useState } from 'react';
import {
  Sparkles,
  Lightbulb,
  Code2,
  Eye,
  HelpCircle,
  PlusCircle,
  FolderPlus,
  ChevronRight,
  Home,
  Search,
  Check,
  AlertTriangle,
  LogIn,
  LogOut,
  RefreshCw,
  Download,
} from 'lucide-react';
import {
  defaultStorageManager,
  exportWorkspaceJsonBackup,
  loginWithGoogle,
  requestSignOut,
  setConflictModalOpen,
  useAtollStore,
  useAtollStoreInstance,
  useAuthState,
  useCloudSyncState,
} from '../hooks/useAtollStore';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Separator } from './ui/separator';
import {
  Dialog,
  DialogContent,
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
import { getCurrentViewportCenter } from '../utils/canvasViewport';
import { generateId } from '../utils/id';
import { toast } from 'sonner';

interface TopNavbarProps {
  onOpenQuickCapture?: () => void;
  onOpenLanding?: () => void;
}

export function TopNavbar({ onOpenQuickCapture, onOpenLanding }: TopNavbarProps) {
  const store = useAtollStore();
  const storeInstance = useAtollStoreInstance();
  const cloudSync = useCloudSyncState();
  const authState = useAuthState();
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [subpageModalOpen, setSubpageModalOpen] = useState(false);
  const [subpageTitle, setSubpageTitle] = useState('새 아이디어 공간');
  const [subpageParentMode, setSubpageParentMode] = useState<'current' | 'root'>('current');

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
    toast.success(`'${trimmed}' 하위 페이지로 이동했습니다.`);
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

  const handleAddNode = (type: 'memo' | 'code' | 'preview') => {
    const { x, y } = getCurrentViewportCenter(40);

    const defaultTitle =
      type === 'memo'
        ? '새 메모'
        : type === 'code'
        ? 'JS 코드 샌드박스'
        : '결과 프리뷰';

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
      height: type === 'code' ? 200 : 120,
      title: defaultTitle,
      content: defaultContent,
      subcanvasId: currentSubId ?? undefined,
    });

    toast.success(`${defaultTitle} 블럭이 생성되었습니다.`);
  };


  return (
    <TooltipProvider delayDuration={200}>
      <header className="fixed top-3 left-3 right-3 z-40 h-11 px-3 rounded-[4px] bg-white/95 border border-[#DDE6ED] shadow-2xs backdrop-blur-md flex items-center justify-between select-none">
        {/* Brand & Breadcrumbs */}
        <div className="flex items-center gap-3">
          <div
            onClick={onOpenLanding}
            className="flex items-center gap-1.5 pr-2.5 border-r border-[#DDE6ED] cursor-pointer hover:opacity-80 transition-opacity"
            title="첫 화면"
          >
            <div className="w-6 h-6 rounded-[2px] bg-[#27374D] flex items-center justify-center text-white">
              <Sparkles className="w-3.5 h-3.5" />
            </div>
            <h1 className="text-xs font-bold tracking-wider text-[#27374D] font-mono m-0">
              ATOLL
            </h1>
          </div>

          {/* Breadcrumb Hierarchy */}
          <nav
            aria-label="캔버스 경로 탐색"
            className="flex items-center gap-1 text-xs text-[#526D82] overflow-x-auto max-w-[42vw] sm:max-w-[40vw] scrollbar-hide whitespace-nowrap shrink"
          >
            <ol className="flex items-center gap-1 list-none m-0 p-0">
              <li className="flex items-center shrink-0">
                <button
                  onClick={() => handleNavigateToBreadcrumb(null)}
                  className={`flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] hover:bg-[#DDE6ED]/60 hover:text-[#27374D] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D] ${
                    currentSubId === null ? 'font-semibold text-[#27374D]' : ''
                  }`}
                  title="메인 캔버스"
                >
                  <Home className="w-3.5 h-3.5 shrink-0" />
                  <span className={currentSubId !== null ? 'hidden sm:inline' : ''}>메인</span>
                </button>
              </li>

              {breadcrumbs.map((crumb) => (
                <li key={crumb.id} className="flex items-center gap-1 shrink-0">
                  <ChevronRight className="w-3 h-3 text-[#526D82] shrink-0" aria-hidden="true" />
                  <button
                    onClick={() => handleNavigateToBreadcrumb(crumb.id)}
                    className={`px-1.5 py-0.5 rounded-[2px] hover:bg-[#DDE6ED]/60 hover:text-[#27374D] transition-colors max-w-[100px] sm:max-w-[150px] truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D] ${
                      currentSubId === crumb.id ? 'font-semibold text-[#27374D] bg-[#DDE6ED]/50' : ''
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
                  onClick={handleOpenCreateSubpage}
                  aria-label="새 하위 페이지 생성"
                  className="p-1 rounded-[2px] text-[#526D82] hover:text-[#27374D] hover:bg-[#DDE6ED]/60 ml-0.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D]"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                </button>
              </TooltipTrigger>
              <TooltipContent>새 하위 페이지</TooltipContent>
            </Tooltip>
          </nav>

          {/* Metric Badges & Persistence Status */}
          <dl className="hidden lg:flex items-center gap-2 ml-1 m-0">
            <div className="flex items-center">
              <dt className="sr-only">활성 블럭 수</dt>
              <dd className="m-0">
                <Badge variant="default" className="h-5 px-1.5 font-mono text-[10px] rounded-[2px]">
                  {activeNodesCount} 블럭
                </Badge>
              </dd>
            </div>

            <div className="flex items-center gap-1 text-[10px] font-mono text-[#526D82]">
              <dt className="sr-only">저장 동기화 상태</dt>
              <dd className="m-0">
                {!authState.user ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="flex items-center gap-1 text-[#526D82] cursor-default">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#526D82]" />
                        로컬 저장됨
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      이 브라우저에 저장됨 • 로그인하면 클라우드에 영구 보관됩니다
                    </TooltipContent>
                  </Tooltip>
                ) : cloudSync.status === 'syncing' ? (
                  <span className="flex items-center gap-1 text-sky-700">
                    <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-pulse" />
                    동기화 중...
                  </span>
                ) : cloudSync.status === 'cloud-synced' ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="flex items-center gap-1 text-emerald-700 cursor-default">
                        <Check className="w-3 h-3 text-emerald-600 stroke-[2.5]" />
                        클라우드 동기화됨
                        {cloudSync.isNearCapacity && (
                          <AlertTriangle className="w-3 h-3 text-amber-600 ml-0.5" />
                        )}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      {cloudSync.isNearCapacity
                        ? `문서 용량(${Math.round(cloudSync.estimatedDocBytes / 1024)}KB)이 한도에 근접했습니다. 보관함 정리를 권장합니다.`
                        : `클라우드에 안전하게 저장됨 (Rev #${cloudSync.baseRevision})`}
                    </TooltipContent>
                  </Tooltip>
                ) : cloudSync.status === 'offline' ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="flex items-center gap-1 text-amber-700 cursor-default">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                        오프라인 (로컬 보관 중)
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>인터넷 연결 시 자동 동기화됩니다</TooltipContent>
                  </Tooltip>
                ) : cloudSync.status === 'conflict' ? (
                  <button
                    type="button"
                    onClick={() => setConflictModalOpen(true)}
                    className="flex items-center gap-1 text-amber-800 bg-amber-100/80 hover:bg-amber-200/80 px-1.5 py-0.5 rounded-[2px] border border-amber-300 cursor-pointer transition-colors"
                  >
                    <AlertTriangle className="w-3 h-3 text-amber-700" />
                    동기화 충돌
                  </button>
                ) : cloudSync.status === 'error' ? (
                  <button
                    type="button"
                    onClick={() => void defaultStorageManager.flushToCloud({ manual: true })}
                    title={cloudSync.lastError || '클릭하여 다시 동기화'}
                    className="flex items-center gap-1 text-rose-600 hover:underline cursor-pointer"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                    동기화 오류
                  </button>
                ) : (
                  <span className="flex items-center gap-1 text-[#526D82]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#526D82]" />
                    로컬 저장됨
                  </span>
                )}
              </dd>
            </div>
          </dl>
        </div>

        {/* Toolkit & Quick Actions */}
        <div className="flex items-center gap-1">
          {/* Quick Capture Trigger Button */}
          <Button
            variant="default"
            size="sm"
            onClick={onOpenQuickCapture}
            className="h-7 px-2 text-xs text-[#27374D] font-medium rounded-[2px]"
          >
            <PlusCircle className="w-3.5 h-3.5 mr-1 text-[#526D82]" />
            <span>생각</span>
          </Button>

          {/* Quick Node Creation Buttons */}
          <div className="hidden sm:flex items-center gap-0.5 bg-[#DDE6ED]/40 p-0.5 rounded-[2px] border border-[#DDE6ED]">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleAddNode('memo')}
                  className="h-6 px-1.5 text-xs text-[#27374D] rounded-[2px]"
                >
                  <Lightbulb className="w-3.5 h-3.5 text-[#526D82]" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>메모</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleAddNode('code')}
                  className="h-6 px-1.5 text-xs text-[#27374D] rounded-[2px]"
                >
                  <Code2 className="w-3.5 h-3.5 text-[#526D82]" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>코드</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleAddNode('preview')}
                  className="h-6 px-1.5 text-xs text-[#27374D] rounded-[2px]"
                >
                  <Eye className="w-3.5 h-3.5 text-[#526D82]" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>프리뷰</TooltipContent>
            </Tooltip>
          </div>

          {/* Quick Capture (Cmd+K) */}
          {onOpenQuickCapture && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={onOpenQuickCapture}
                  className="text-[#526D82] hover:text-[#27374D]"
                >
                  <Search className="w-3.5 h-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>빠른 검색 / 캡처 (⌘K)</TooltipContent>
            </Tooltip>
          )}

          <Separator orientation="vertical" className="hidden sm:block h-5 mx-0.5" />

          {/* Shortcuts Guide Button */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setShortcutsOpen(true)}
                className="hidden sm:inline-flex text-[#526D82] hover:text-[#27374D]"
              >
                <HelpCircle className="w-3.5 h-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>단축키 가이드</TooltipContent>
          </Tooltip>

          {/* Google Account / Cloud Sync Dropdown */}
          {authState.user ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-1.5 gap-1.5 text-xs text-[#27374D] rounded-[2px] border border-[#DDE6ED] hover:bg-[#DDE6ED]/50"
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
                    <span className="w-4 h-4 rounded-full bg-[#27374D] text-white text-[10px] font-bold flex items-center justify-center">
                      {(authState.user.displayName || authState.user.email || 'U')[0].toUpperCase()}
                    </span>
                  )}
                  <span className="hidden md:inline max-w-[90px] truncate font-medium">
                    {authState.user.displayName || authState.user.email || '내 계정'}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="normal-case font-normal">
                  <div className="font-semibold text-[#27374D] text-xs truncate">
                    {authState.user.displayName || 'Google 사용자'}
                  </div>
                  <div className="text-[10px] text-[#526D82] truncate">
                    {authState.user.email}
                  </div>
                  <div className="text-[10px] font-mono text-[#526D82] mt-1">
                    Revision #{cloudSync.baseRevision} •{' '}
                    {Math.max(1, Math.round(cloudSync.estimatedDocBytes / 1024))}KB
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
                  <RefreshCw className="w-3.5 h-3.5" />
                  지금 클라우드 동기화 (⌘S)
                </DropdownMenuItem>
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
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="default"
                  size="sm"
                  disabled={authState.loading}
                  onClick={() => void loginWithGoogle()}
                  className="h-7 px-2 gap-1 text-xs text-[#27374D] rounded-[2px]"
                >
                  <LogIn className="w-3.5 h-3.5 text-[#526D82]" />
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
        <DialogContent className="max-w-xs bg-white border border-[#DDE6ED] shadow-md rounded-[4px] p-5">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold text-[#27374D]">
              새 하위 페이지 생성
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleConfirmCreateSubpage} className="space-y-3 mt-1">
            <div className="space-y-1">
              <label
                htmlFor="subpage-title"
                className="block text-xs font-medium text-[#27374D]"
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
                className="w-full h-8 px-2.5 text-xs text-[#27374D] bg-[#F8FAFC] border border-[#DDE6ED] rounded-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D]"
              />
            </div>

            <fieldset className="border border-[#DDE6ED] rounded-[3px] p-2.5 space-y-1.5">
              <legend className="px-1 text-[11px] font-medium text-[#526D82]">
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
                  className="accent-[#27374D] focus-visible:ring-2 focus-visible:ring-[#27374D]"
                />
                <label
                  htmlFor="subpage-target-current"
                  className="text-xs text-[#27374D] cursor-pointer"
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
                  className="accent-[#27374D] focus-visible:ring-2 focus-visible:ring-[#27374D]"
                />
                <label
                  htmlFor="subpage-target-root"
                  className="text-xs text-[#27374D] cursor-pointer"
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
