import { useState } from 'react';
import {
  Sparkles,
  Lightbulb,
  Code2,
  Eye,
  HelpCircle,
  RotateCcw,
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
}

export function TopNavbar({ onOpenQuickCapture }: TopNavbarProps) {
  const store = useAtollStore();
  const storeInstance = useAtollStoreInstance();
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const activeNodesCount = Object.keys(store.nodes || {}).length;
  const activeEdgesCount = Object.keys(store.edges || {}).length;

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
      id: `node-${Date.now()}`,
      type,
      x,
      y,
      width: type === 'code' ? 280 : 240,
      height: type === 'code' ? 200 : 120,
      title: defaultTitle,
      content: defaultContent,
    });

    toast.success(`${defaultTitle} 카드가 생성되었습니다.`);
  };

  const handleClearAll = () => {
    if (activeNodesCount === 0) {
      toast.info('캔버스가 이미 비어 있습니다.');
      return;
    }

    if (window.confirm('캔버스의 모든 노드와 연결선을 비우시겠습니까?')) {
      const nodeIds = Object.keys(store.nodes);
      for (const id of nodeIds) {
        storeInstance.removeNode(id);
      }
      toast.success('캔버스가 초기화되었습니다.');
    }
  };

  return (
    <TooltipProvider delayDuration={200}>
      <header className="fixed top-3 left-3 right-3 z-40 h-12 px-3 rounded-2xl bg-zinc-950/75 border border-white/10 shadow-2xl backdrop-blur-2xl flex items-center justify-between select-none">
        {/* Brand & Live Counter */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 pr-2 border-r border-white/10">
            <div className="w-7 h-7 rounded-xl bg-gradient-to-br from-lime-400 to-emerald-500 flex items-center justify-center shadow-md shadow-lime-400/20">
              <Sparkles className="w-4 h-4 text-zinc-950 stroke-[2.5]" />
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-black tracking-widest text-white leading-none font-mono">
                ATOLL
              </span>
              <span className="text-[9px] text-zinc-400 tracking-wider font-mono">
                CANVAS OS
              </span>
            </div>
          </div>

          {/* Breadcrumb Context */}
          <div className="hidden sm:flex items-center gap-1.5 text-xs text-zinc-400">
            <span className="text-zinc-500">/</span>
            <span className="text-zinc-200 font-medium">Root Workspace</span>
          </div>

          {/* Live Metric Badges */}
          <div className="flex items-center gap-1.5">
            <Badge variant="lime" className="h-5 px-1.5 font-mono">
              {activeNodesCount} 노드
            </Badge>
            {activeEdgesCount > 0 && (
              <Badge variant="cyan" className="h-5 px-1.5 font-mono hidden md:inline-flex">
                {activeEdgesCount} 엣지
              </Badge>
            )}
          </div>
        </div>

        {/* Toolkit & Quick Actions */}
        <div className="flex items-center gap-1.5">
          {/* Node Creation Buttons */}
          <div className="flex items-center gap-1 bg-zinc-900/60 p-0.5 rounded-xl border border-white/5">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleAddNode('memo')}
                  className="h-7 px-2.5 text-xs text-lime-400 hover:text-lime-300 hover:bg-lime-400/10"
                >
                  <Lightbulb className="w-3.5 h-3.5 mr-1" />
                  <span className="hidden sm:inline">메모</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>새 메모 카드 추가</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleAddNode('code')}
                  className="h-7 px-2.5 text-xs text-cyan-400 hover:text-cyan-300 hover:bg-cyan-400/10"
                >
                  <Code2 className="w-3.5 h-3.5 mr-1" />
                  <span className="hidden sm:inline">코드</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>JS 샌드박스 실행 노드 추가</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleAddNode('preview')}
                  className="h-7 px-2.5 text-xs text-purple-400 hover:text-purple-300 hover:bg-purple-400/10"
                >
                  <Eye className="w-3.5 h-3.5 mr-1" />
                  <span className="hidden sm:inline">프리뷰</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>결과 프리뷰 카드 추가</TooltipContent>
            </Tooltip>
          </div>

          <Separator orientation="vertical" className="h-5 mx-0.5" />

          {/* Quick Capture Trigger */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="glass"
                size="sm"
                onClick={onOpenQuickCapture}
                className="h-7 px-2.5 text-xs border-lime-400/20 text-zinc-300 hover:text-lime-300"
              >
                <Search className="w-3.5 h-3.5 mr-1 text-lime-400" />
                <span className="hidden md:inline">캡처</span>
                <span className="font-mono text-[10px] text-zinc-500 ml-1">⌘K</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>아이디어 퀵 캡처 바 열기 (⌘K)</TooltipContent>
          </Tooltip>

          {/* Clear Canvas */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={handleClearAll}
                className="text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10"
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
                className="text-zinc-400 hover:text-white"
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
