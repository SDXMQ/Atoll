import { useState } from 'react';
import {
  Sparkles,
  Lightbulb,
  Code2,
  Eye,
  HelpCircle,
  RotateCcw,
  PlusCircle,
  FolderPlus,
  ChevronRight,
  Home,
  Search,
} from 'lucide-react';
import { useAtollStore, useAtollStoreInstance } from '../hooks/useAtollStore';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Separator } from './ui/separator';
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from './ui/tooltip';
import { ShortcutsModal } from './ShortcutsModal';
import { toast } from 'sonner';

interface TopNavbarProps {
  onOpenQuickCapture?: () => void;
  onOpenLanding?: () => void;
}

export function TopNavbar({ onOpenQuickCapture, onOpenLanding }: TopNavbarProps) {
  const store = useAtollStore();
  const storeInstance = useAtollStoreInstance();
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const activeNodesCount = Object.keys(store.nodes || {}).length;
  const activeEdgesCount = Object.keys(store.edges || {}).length;

  // Breadcrumb hierarchy calculation
  const currentSubId = store.currentSubcanvasId;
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

    const newSubId = `subcanvas-${Date.now()}`;
    // Create subcanvas in store
    const nextSubcanvases = {
      ...store.subcanvases,
      [newSubId]: {
        id: newSubId,
        parentSubcanvasId: store.currentSubcanvasId ?? null,
        title: pageName.trim(),
        nodeIds: [],
      },
    };
    (storeInstance as any).state.subcanvases = nextSubcanvases;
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
    const x = window.innerWidth / 2 - 120 + (Math.random() * 80 - 40);
    const y = window.innerHeight / 2 - 60 + (Math.random() * 80 - 40);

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
      id: `block-${Date.now()}`,
      type,
      x,
      y,
      width: type === 'code' ? 280 : 240,
      height: type === 'code' ? 200 : 120,
      title: defaultTitle,
      content: defaultContent,
    });

    toast.success(`${defaultTitle} 블럭이 생성되었습니다.`);
  };

  const handleClearAll = () => {
    if (activeNodesCount === 0) {
      toast.info('캔버스가 이미 비어 있습니다.');
      return;
    }

    if (window.confirm('캔버스의 모든 블럭과 연결선을 비우시겠습니까?')) {
      const nodeIds = Object.keys(store.nodes);
      for (const id of nodeIds) {
        storeInstance.removeNode(id);
      }
      toast.success('캔버스가 초기화되었습니다.');
    }
  };

  return (
    <TooltipProvider delayDuration={200}>
      <header className="fixed top-3 left-3 right-3 z-40 h-12 px-3 rounded-2xl bg-white/95 border border-[#DDE6ED] shadow-sm backdrop-blur-md flex items-center justify-between select-none">
        {/* Brand & Breadcrumbs */}
        <div className="flex items-center gap-3">
          <div
            onClick={onOpenLanding}
            className="flex items-center gap-2 pr-2.5 border-r border-[#DDE6ED] cursor-pointer hover:opacity-80 transition-opacity"
            title="첫 페이지(생각 포착)로 돌아가기"
          >
            <div className="w-7 h-7 rounded-xl bg-[#27374D] flex items-center justify-center shadow-xs">
              <Sparkles className="w-4 h-4 text-white stroke-[2.2]" />
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-bold tracking-wider text-[#27374D] font-mono leading-tight">
                ATOLL
              </span>
              <span className="text-[9px] text-[#526D82] font-mono">
                IDEA SPACE
              </span>
            </div>
          </div>

          {/* Breadcrumb Hierarchy */}
          <div className="flex items-center gap-1 text-xs text-[#526D82]">
            <button
              onClick={() => handleNavigateToBreadcrumb(null)}
              className={`flex items-center gap-1 px-1.5 py-0.5 rounded-md hover:bg-[#DDE6ED]/60 hover:text-[#27374D] transition-colors ${
                currentSubId === null ? 'font-semibold text-[#27374D]' : ''
              }`}
            >
              <Home className="w-3.5 h-3.5" />
              <span>메인</span>
            </button>

            {breadcrumbs.map((crumb) => (
              <div key={crumb.id} className="flex items-center gap-1">
                <ChevronRight className="w-3 h-3 text-[#9DB2BF]" />
                <button
                  onClick={() => handleNavigateToBreadcrumb(crumb.id)}
                  className={`px-1.5 py-0.5 rounded-md hover:bg-[#DDE6ED]/60 hover:text-[#27374D] transition-colors ${
                    currentSubId === crumb.id ? 'font-semibold text-[#27374D]' : ''
                  }`}
                >
                  {crumb.name}
                </button>
              </div>
            ))}

            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={handleCreateSubpage}
                  className="p-1 rounded-md text-[#526D82] hover:text-[#27374D] hover:bg-[#DDE6ED]/60 ml-0.5"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                </button>
              </TooltipTrigger>
              <TooltipContent>새 하위 페이지 생성</TooltipContent>
            </Tooltip>
          </div>

          {/* Metric Badges */}
          <div className="hidden lg:flex items-center gap-1.5 ml-1">
            <Badge variant="default" className="h-5 px-1.5 font-mono text-[10px]">
              {activeNodesCount} 블럭
            </Badge>
            {activeEdgesCount > 0 && (
              <Badge variant="outline" className="h-5 px-1.5 font-mono text-[10px]">
                {activeEdgesCount} 연결선
              </Badge>
            )}
          </div>
        </div>

        {/* Toolkit & Quick Actions */}
        <div className="flex items-center gap-1.5">
          {/* Landing Capture Button */}
          <Button
            variant="default"
            size="sm"
            onClick={onOpenLanding}
            className="h-7 px-2.5 text-xs text-[#27374D] font-medium"
          >
            <PlusCircle className="w-3.5 h-3.5 mr-1 text-[#526D82]" />
            <span className="hidden sm:inline">생각 포착</span>
          </Button>

          {/* Quick Node Creation Buttons */}
          <div className="flex items-center gap-0.5 bg-[#DDE6ED]/50 p-0.5 rounded-xl border border-[#DDE6ED]">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleAddNode('memo')}
                  className="h-7 px-2 text-xs text-[#27374D]"
                >
                  <Lightbulb className="w-3.5 h-3.5 sm:mr-1 text-[#526D82]" />
                  <span className="hidden md:inline">메모</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>새 메모 블럭 추가</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleAddNode('code')}
                  className="h-7 px-2 text-xs text-[#27374D]"
                >
                  <Code2 className="w-3.5 h-3.5 sm:mr-1 text-[#526D82]" />
                  <span className="hidden md:inline">코드</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>JS 샌드박스 실행 블럭 추가</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleAddNode('preview')}
                  className="h-7 px-2 text-xs text-[#27374D]"
                >
                  <Eye className="w-3.5 h-3.5 sm:mr-1 text-[#526D82]" />
                  <span className="hidden md:inline">프리뷰</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>결과 프리뷰 블럭 추가</TooltipContent>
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

          <Separator orientation="vertical" className="h-5 mx-0.5" />

          {/* Clear Canvas */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={handleClearAll}
                className="text-[#526D82] hover:text-rose-600 hover:bg-rose-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>캔버스 비우기</TooltipContent>
          </Tooltip>

          {/* Shortcuts Guide Button */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setShortcutsOpen(true)}
                className="text-[#526D82] hover:text-[#27374D]"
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
