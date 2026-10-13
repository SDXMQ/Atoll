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
} from 'lucide-react';
import { useAtollStore, useAtollStoreInstance, useStorageStatus } from '../hooks/useAtollStore';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Separator } from './ui/separator';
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
  const storageStatus = useStorageStatus();
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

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

  const handleCreateSubpage = () => {
    const pageName = prompt('새 하위 페이지 이름을 입력하세요:', '새 아이디어 공간');
    if (!pageName?.trim()) return;

    const newSubId = storeInstance.createSubcanvas(pageName.trim(), store.currentSubcanvasId ?? null);
    storeInstance.enterSubcanvas(newSubId);
    toast.success(`'${pageName.trim()}' 하위 페이지로 이동했습니다.`);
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
            <span className="text-xs font-bold tracking-wider text-[#27374D] font-mono">
              ATOLL
            </span>
          </div>

          {/* Breadcrumb Hierarchy */}
          <div className="flex items-center gap-1 text-xs text-[#526D82] overflow-x-auto max-w-[42vw] sm:max-w-[40vw] scrollbar-hide whitespace-nowrap shrink">
            <button
              onClick={() => handleNavigateToBreadcrumb(null)}
              className={`flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] hover:bg-[#DDE6ED]/60 hover:text-[#27374D] transition-colors shrink-0 ${
                currentSubId === null ? 'font-semibold text-[#27374D]' : ''
              }`}
              title="메인 캔버스"
            >
              <Home className="w-3.5 h-3.5 shrink-0" />
              <span className={currentSubId !== null ? 'hidden sm:inline' : ''}>메인</span>
            </button>

            {breadcrumbs.map((crumb) => (
              <div key={crumb.id} className="flex items-center gap-1 shrink-0">
                <ChevronRight className="w-3 h-3 text-[#9DB2BF] shrink-0" />
                <button
                  onClick={() => handleNavigateToBreadcrumb(crumb.id)}
                  className={`px-1.5 py-0.5 rounded-[2px] hover:bg-[#DDE6ED]/60 hover:text-[#27374D] transition-colors max-w-[100px] sm:max-w-[150px] truncate ${
                    currentSubId === crumb.id ? 'font-semibold text-[#27374D] bg-[#DDE6ED]/50' : ''
                  }`}
                  title={crumb.name}
                >
                  {crumb.name}
                </button>
              </div>
            ))}

            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={handleCreateSubpage}
                  className="p-1 rounded-[2px] text-[#526D82] hover:text-[#27374D] hover:bg-[#DDE6ED]/60 ml-0.5 shrink-0"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                </button>
              </TooltipTrigger>
              <TooltipContent>새 하위 페이지</TooltipContent>
            </Tooltip>
          </div>

          {/* Metric Badges & Persistence Status */}
          <div className="hidden lg:flex items-center gap-2 ml-1">
            <Badge variant="default" className="h-5 px-1.5 font-mono text-[10px] rounded-[2px]">
              {activeNodesCount} 블럭
            </Badge>

            <div className="flex items-center gap-1 text-[10px] font-mono text-[#526D82]">
              {storageStatus === 'saving' ? (
                <span className="flex items-center gap-1 text-amber-600">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                  저장 중
                </span>
              ) : storageStatus === 'saved' ? (
                <span className="flex items-center gap-1 text-emerald-600">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  저장됨
                </span>
              ) : storageStatus === 'error' ? (
                <span className="flex items-center gap-1 text-rose-600">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                  저장 오류
                </span>
              ) : (
                <span className="flex items-center gap-1 text-[#9DB2BF]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#9DB2BF]" />
                  캐시 동기화
                </span>
              )}
            </div>
          </div>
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
        </div>
      </header>

      {/* Shortcuts Modal */}
      <ShortcutsModal open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </TooltipProvider>
  );
}
