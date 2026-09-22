import { useState, useRef, useEffect } from 'react';
import { Handle, Position, NodeProps } from '@xyflow/react';
import {
  Lightbulb,
  Code2,
  Eye,
  Archive,
  MoreHorizontal,
  Play,
  Copy,
  Trash2,
  Check,
  Edit3,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { useAtollStoreInstance } from '../hooks/useAtollStore';
import { AtollNode } from '../state/types';
import { runCodeSandbox, ExecutionResult } from '../sandbox/runner';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from './ui/dropdown-menu';
import { toast } from 'sonner';

export function CustomNode({ id, data, selected }: NodeProps) {
  const store = useAtollStoreInstance();
  const nodeData = data as unknown as AtollNode;

  // Title edit state
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [title, setTitle] = useState(nodeData.title || '');
  const titleInputRef = useRef<HTMLInputElement>(null);

  // Content edit state
  const [isEditingContent, setIsEditingContent] = useState(false);
  const [content, setContent] = useState(
    nodeData.content ||
      (nodeData.type === 'code'
        ? `// 즉시 실행 가능한 JavaScript\nconst sum = [1, 2, 3, 4, 5].reduce((a, b) => a + b, 0);\nconsole.log("계산 결과:", sum);\nreturn sum;`
        : '')
  );

  // Code runner state
  const [isRunning, setIsRunning] = useState(false);
  const [runResult, setRunResult] = useState<ExecutionResult | null>(null);

  useEffect(() => {
    setTitle(nodeData.title || '');
  }, [nodeData.title]);

  useEffect(() => {
    if (nodeData.content !== undefined) {
      setContent(nodeData.content);
    }
  }, [nodeData.content]);

  useEffect(() => {
    if (isEditingTitle && titleInputRef.current) {
      titleInputRef.current.focus();
      titleInputRef.current.select();
    }
  }, [isEditingTitle]);

  const saveTitle = () => {
    setIsEditingTitle(false);
    if (title.trim() !== nodeData.title) {
      store.addNode({
        ...nodeData,
        id,
        title: title.trim() || '제목 없는 카드',
      });
      toast.success('제목이 변경되었습니다.');
    }
  };

  const saveContent = (newContent: string) => {
    setContent(newContent);
    store.addNode({
      ...nodeData,
      id,
      content: newContent,
    });
  };

  const handleRunCode = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (isRunning) return;

    setIsRunning(true);
    try {
      const res = await runCodeSandbox(content, { timeoutMs: 3000 });
      setRunResult(res);
      if (res.success) {
        toast.success(`코드 실행 성공 (${res.executionTimeMs}ms)`);
      } else {
        toast.error(`코드 실행 에러: ${res.error}`);
      }
    } catch (err: any) {
      toast.error(`샌드박스 실행 실패: ${err?.message || err}`);
    } finally {
      setIsRunning(false);
    }
  };

  const handleStash = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    store.stashToVault(id);
    toast.info('노드가 창고(Vault)에 보관되었습니다.');
  };

  const handleDelete = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    store.removeNode(id);
    toast.success('노드가 삭제되었습니다.');
  };

  const handleDuplicate = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const newId = `node-${Date.now()}`;
    store.addNode({
      ...nodeData,
      id: newId,
      x: (nodeData.x || 100) + 30,
      y: (nodeData.y || 100) + 30,
      title: `${nodeData.title || '노드'} (복사본)`,
    });
    toast.success('노드가 복제되었습니다.');
  };

  const handleChangeType = (newType: AtollNode['type']) => {
    store.addNode({
      ...nodeData,
      id,
      type: newType,
    });
    toast.info(`카드 형식이 '${newType}'(으)로 변경되었습니다.`);
  };

  const getNodeIcon = () => {
    switch (nodeData.type) {
      case 'code':
        return <Code2 className="w-3.5 h-3.5 text-cyan-400" />;
      case 'preview':
        return <Eye className="w-3.5 h-3.5 text-purple-400" />;
      case 'capsule':
      case 'subcanvas':
        return <Sparkles className="w-3.5 h-3.5 text-amber-400" />;
      default:
        return <Lightbulb className="w-3.5 h-3.5 text-lime-400" />;
    }
  };

  const getBadgeVariant = () => {
    switch (nodeData.type) {
      case 'code':
        return 'cyan';
      case 'preview':
        return 'purple';
      case 'capsule':
      case 'subcanvas':
        return 'amber';
      default:
        return 'lime';
    }
  };

  return (
    <div
      className={`group relative min-w-[220px] max-w-[340px] p-4 bg-zinc-900/85 hover:bg-zinc-900/95 border rounded-2xl shadow-2xl backdrop-blur-2xl transition-all duration-200 select-none ${
        selected
          ? 'border-lime-400/80 ring-2 ring-lime-400/40 shadow-lime-400/10'
          : 'border-white/10 hover:border-white/20'
      }`}
    >
      {/* 4-way 10px Anchor Ports */}
      <Handle
        type="target"
        position={Position.Top}
        id="top"
        className="!w-3 !h-3 !bg-lime-400 !border-2 !border-zinc-900 transition-transform group-hover:scale-125 hover:!bg-lime-300 shadow-sm"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="right"
        className="!w-3 !h-3 !bg-lime-400 !border-2 !border-zinc-900 transition-transform group-hover:scale-125 hover:!bg-lime-300 shadow-sm"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="bottom"
        className="!w-3 !h-3 !bg-lime-400 !border-2 !border-zinc-900 transition-transform group-hover:scale-125 hover:!bg-lime-300 shadow-sm"
      />
      <Handle
        type="target"
        position={Position.Left}
        id="left"
        className="!w-3 !h-3 !bg-lime-400 !border-2 !border-zinc-900 transition-transform group-hover:scale-125 hover:!bg-lime-300 shadow-sm"
      />

      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2 mb-2.5 pb-2 border-b border-white/5">
        <div className="flex items-center gap-1.5">
          {getNodeIcon()}
          <Badge variant={getBadgeVariant()} className="text-[10px] px-1.5 py-0 font-mono uppercase">
            {nodeData.type || 'memo'}
          </Badge>
        </div>

        {/* Action Dropdown Menu */}
        <div className="flex items-center gap-0.5">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="p-1 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white transition-colors opacity-70 group-hover:opacity-100"
                title="옵션 더보기"
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              <DropdownMenuLabel>노드 액션</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => setIsEditingTitle(true)}>
                <Edit3 className="w-3.5 h-3.5 mr-1 text-zinc-400" />
                제목 변경
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleDuplicate}>
                <Copy className="w-3.5 h-3.5 mr-1 text-zinc-400" />
                노드 복제
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleStash}>
                <Archive className="w-3.5 h-3.5 mr-1 text-lime-400" />
                창고에 보관
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>타입 변환</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => handleChangeType('memo')}>
                <Lightbulb className="w-3.5 h-3.5 mr-1 text-lime-400" />
                메모 타입
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleChangeType('code')}>
                <Code2 className="w-3.5 h-3.5 mr-1 text-cyan-400" />
                코드 타입
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleChangeType('preview')}>
                <Eye className="w-3.5 h-3.5 mr-1 text-purple-400" />
                프리뷰 타입
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={handleDelete}
                className="text-rose-400 focus:bg-rose-500/15 focus:text-rose-300"
              >
                <Trash2 className="w-3.5 h-3.5 mr-1 text-rose-400" />
                노드 삭제
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Editable Title */}
      <div className="mb-2">
        {isEditingTitle ? (
          <div className="flex items-center gap-1">
            <input
              ref={titleInputRef}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') saveTitle();
                if (e.key === 'Escape') setIsEditingTitle(false);
              }}
              onBlur={saveTitle}
              className="w-full bg-zinc-950/80 border border-lime-400/50 rounded px-2 py-0.5 text-xs text-white outline-none font-medium"
            />
            <button
              onClick={saveTitle}
              className="p-1 rounded bg-lime-400/20 text-lime-400 hover:bg-lime-400/30"
            >
              <Check className="w-3 h-3" />
            </button>
          </div>
        ) : (
          <h4
            onDoubleClick={() => setIsEditingTitle(true)}
            title="더블클릭하여 제목 수정"
            className="text-white text-xs font-semibold leading-snug break-words cursor-text hover:text-lime-300 transition-colors"
          >
            {nodeData.title || '새로운 아이디어'}
          </h4>
        )}
      </div>

      {/* Code Type: Interactive JS Sandbox */}
      {nodeData.type === 'code' && (
        <div className="mt-2 space-y-2">
          <div className="relative">
            <textarea
              value={content}
              onChange={(e) => saveContent(e.target.value)}
              placeholder="자바스크립트 코드를 입력하세요..."
              rows={4}
              className="w-full p-2 text-[11px] font-mono bg-zinc-950/90 text-cyan-200/90 border border-white/10 rounded-xl outline-none focus:border-cyan-400/50 resize-y transition-colors leading-relaxed selection:bg-cyan-500/30"
              spellCheck={false}
            />
          </div>

          <div className="flex items-center justify-between">
            <Button
              variant="lime"
              size="xs"
              onClick={handleRunCode}
              disabled={isRunning}
              className="h-6 px-2 text-[11px] font-semibold"
            >
              {isRunning ? (
                <Loader2 className="w-3 h-3 animate-spin mr-1" />
              ) : (
                <Play className="w-3 h-3 mr-1 fill-current" />
              )}
              {isRunning ? '실행 중...' : '돌려보기'}
            </Button>

            {runResult && (
              <Badge
                variant={runResult.success ? 'lime' : 'destructive'}
                className="h-5 text-[10px] font-mono"
              >
                {runResult.success
                  ? `✓ ${runResult.executionTimeMs}ms`
                  : '실패'}
              </Badge>
            )}
          </div>

          {/* Console / Output logs */}
          {runResult && (
            <div className="p-2 rounded-xl bg-zinc-950/90 border border-white/5 text-[10px] font-mono max-h-24 overflow-y-auto space-y-1">
              {runResult.logs.length > 0 && (
                <div className="text-zinc-400 space-y-0.5">
                  {runResult.logs.map((log, lIdx) => (
                    <div key={lIdx} className="break-all">{log}</div>
                  ))}
                </div>
              )}
              {runResult.output !== undefined && (
                <div className="text-emerald-400 font-semibold border-t border-white/5 pt-1">
                  =&gt; {JSON.stringify(runResult.output)}
                </div>
              )}
              {runResult.error && (
                <div className="text-rose-400 font-semibold">{runResult.error}</div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Memo Type: Editable Markdown Note */}
      {nodeData.type !== 'code' && nodeData.type !== 'preview' && (
        <div className="mt-1">
          {isEditingContent ? (
            <textarea
              autoFocus
              value={content}
              onChange={(e) => saveContent(e.target.value)}
              onBlur={() => setIsEditingContent(false)}
              rows={3}
              placeholder="메모 내용을 입력하세요..."
              className="w-full p-1.5 text-xs text-zinc-200 bg-zinc-950/70 border border-white/10 rounded-lg outline-none focus:border-lime-400/50 resize-y"
            />
          ) : (
            <p
              onClick={() => setIsEditingContent(true)}
              className="text-zinc-400 text-xs leading-relaxed break-words cursor-text hover:text-zinc-200 transition-colors min-h-[1.5rem]"
            >
              {content || (
                <span className="text-zinc-600 italic">클릭하여 메모 추가...</span>
              )}
            </p>
          )}
        </div>
      )}

      {/* Preview Type: Visual output container */}
      {nodeData.type === 'preview' && (
        <div className="mt-2 p-3 rounded-xl bg-purple-950/20 border border-purple-500/20 text-center">
          <div className="text-xs text-purple-300 font-medium mb-1">
            프리뷰 캔버스
          </div>
          <div className="text-[11px] text-zinc-400">
            {nodeData.content || '렌더링된 결과물이 여기에 표시됩니다.'}
          </div>
        </div>
      )}
    </div>
  );
}
