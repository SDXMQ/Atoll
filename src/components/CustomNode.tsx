import { useState, useRef, useEffect, useMemo } from 'react';
import { Handle, Position, NodeProps } from '@xyflow/react';
import { Drawer } from 'vaul';
import {
  FileText,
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
  Image as ImageIcon,
  Video,
  FileUp,
  Link as LinkIcon,
  ExternalLink,
  FolderOpen,
  Share2,
  Unlink,
} from 'lucide-react';
import { useAtollStore, useAtollStoreInstance } from '../hooks/useAtollStore';
import { AtollNode, PortPosition } from '../state/types';
import { areRectsDocked, Rect } from '../math/docking';
import { isOversizedDataUrl } from '../storage/contentHash';
import { generateId } from '../utils/id';
import { runCodeSandbox, ExecutionResult } from '../sandbox/runner';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from './ui/dialog';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from './ui/dropdown-menu';
import { toast } from 'sonner';

function formatSandboxOutput(val: unknown): string {
  if (val === undefined) return 'undefined';
  if (typeof val === 'bigint') return `${val.toString()}n`;
  if (typeof val === 'string') return `"${val}"`;
  try {
    return JSON.stringify(val, (_, v) => (typeof v === 'bigint' ? `${v.toString()}n` : v));
  } catch {
    return String(val);
  }
}

export function CustomNode({ id, data, selected }: NodeProps) {
  const store = useAtollStore();
  const storeInstance = useAtollStoreInstance();
  const nodeData = data as unknown as AtollNode;
  const targetNode =
    nodeData.isSymbolicLink && nodeData.symbolicTargetId
      ? store.nodes[nodeData.symbolicTargetId]
      : null;
  const effectiveTitle =
    nodeData.isSymbolicLink && targetNode?.title !== undefined
      ? targetNode.title
      : nodeData.title || '';
  const effectiveContent =
    nodeData.isSymbolicLink && targetNode?.content !== undefined
      ? targetNode.content
      : nodeData.content || '';
  const effectiveMediaUrl =
    nodeData.isSymbolicLink && targetNode
      ? ((targetNode.metadata?.mediaUrl as string) || targetNode.content || '')
      : ((nodeData.metadata?.mediaUrl as string) || nodeData.content || '');

  // Title edit state
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [title, setTitle] = useState(effectiveTitle);
  const titleInputRef = useRef<HTMLInputElement>(null);

  // Content edit state
  const [isEditingContent, setIsEditingContent] = useState(false);
  const [content, setContent] = useState(effectiveContent);
  const contentTextareaRef = useRef<HTMLTextAreaElement>(null);

  // Click timing debounce ref (단일 클릭 편집 vs 더블클릭 세부페이지 이동 분기)
  const clickTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Mouse movement tracking for distinguishing still double-click (subpage) vs drag (disconnect)
  const mouseStartPos = useRef<{ x: number; y: number } | null>(null);
  const hasMovedDuringClick = useRef<boolean>(false);

  // Media URL edit state
  const [isEditingMedia, setIsEditingMedia] = useState(false);
  const [mediaUrl, setMediaUrl] = useState(effectiveMediaUrl);

  // Cross-page Symbolic Link Share Modal state
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareLinkTitle, setShareLinkTitle] = useState(effectiveTitle || '아이디어 블럭');
  const [shareTargetPageId, setShareTargetPageId] = useState<string>('__root__');

  // Code runner state
  const [isRunning, setIsRunning] = useState(false);
  const [runResult, setRunResult] = useState<ExecutionResult | null>(null);

  // Card DOM ref to accurately measure rendered card dimensions
  const cardRef = useRef<HTMLDivElement>(null);

  // Check if this block is physically docked/touching another block on the canvas
  const isDocked = useMemo(() => {
    let currentW = nodeData.width || 260;
    let currentH = nodeData.height || 140;

    if (typeof document !== 'undefined') {
      const el =
        (cardRef.current?.closest('.react-flow__node') as HTMLElement | null) ||
        (document.querySelector(`.react-flow__node[data-id="${id}"]`) as HTMLElement | null);
      if (el) {
        currentW = el.offsetWidth || currentW;
        currentH = el.offsetHeight || currentH;
      }
    }

    const currRect: Rect = {
      x: nodeData.x || 0,
      y: nodeData.y || 0,
      width: currentW,
      height: currentH,
    };

    for (const other of Object.values(store.nodes)) {
      if (other.id === id || (other.subcanvasId ?? null) !== (nodeData.subcanvasId ?? null)) continue;

      let otherW = other.width || 260;
      let otherH = other.height || 140;
      if (typeof document !== 'undefined') {
        const otherEl = document.querySelector(`.react-flow__node[data-id="${other.id}"]`) as HTMLElement | null;
        if (otherEl) {
          otherW = otherEl.offsetWidth || otherW;
          otherH = otherEl.offsetHeight || otherH;
        }
      }

      const otherRect: Rect = {
        x: other.x || 0,
        y: other.y || 0,
        width: otherW,
        height: otherH,
      };
      if (areRectsDocked(currRect, otherRect, 6)) {
        return true;
      }
    }
    return false;
  }, [store.nodes, id, nodeData.x, nodeData.y, nodeData.width, nodeData.height, nodeData.subcanvasId, content, title]);

  const handleSeparateSnap = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    storeInstance.addNode({
      ...nodeData,
      id,
      x: (nodeData.x || 0) + 36,
      y: (nodeData.y || 0) + 36,
    });
    toast.success('스냅이 분리되었습니다.');
  };

  useEffect(() => {
    setTitle(effectiveTitle);
  }, [effectiveTitle]);

  useEffect(() => {
    setContent(effectiveContent);
  }, [effectiveContent]);

  useEffect(() => {
    setMediaUrl(effectiveMediaUrl);
  }, [effectiveMediaUrl]);

  useEffect(() => {
    if (isEditingTitle && titleInputRef.current) {
      titleInputRef.current.focus();
      titleInputRef.current.select();
    }
  }, [isEditingTitle]);

  useEffect(() => {
    if (isEditingContent && contentTextareaRef.current) {
      contentTextareaRef.current.focus();
      const len = contentTextareaRef.current.value.length;
      contentTextareaRef.current.setSelectionRange(len, len);
    }
  }, [isEditingContent]);

  useEffect(() => {
    return () => {
      if (clickTimerRef.current) {
        clearTimeout(clickTimerRef.current);
      }
    };
  }, []);

  const saveTitle = (overrideTitle?: string) => {
    setIsEditingTitle(false);
    const targetTitle = overrideTitle !== undefined ? overrideTitle : title;
    if (targetTitle.trim() !== nodeData.title) {
      const newTitle = targetTitle.trim() || '제목 없는 블럭';
      const rootTargetId = nodeData.isSymbolicLink ? (nodeData.symbolicTargetId || id) : id;

      storeInstance.addNode({
        ...nodeData,
        id,
        subcanvasId: nodeData.subcanvasId ?? null,
        title: newTitle,
      });

      // Synchronize symbolic links if this is target or link
      if (nodeData.isSymbolicLink && nodeData.symbolicTargetId) {
        const target = store.nodes[nodeData.symbolicTargetId];
        if (target) {
          storeInstance.addNode({
            ...target,
            subcanvasId: target.subcanvasId ?? null,
            title: newTitle,
          });
        }
      }

      // Synchronize all other symbolic links referencing rootTargetId
      for (const other of Object.values(store.nodes)) {
        if (other.id !== id && other.isSymbolicLink && other.symbolicTargetId === rootTargetId) {
          storeInstance.addNode({
            ...other,
            subcanvasId: other.subcanvasId ?? null,
            title: newTitle,
          });
        }
      }

      // If this block is linked to a subcanvas, keep subcanvas title synchronized
      const candidateSubIds = [
        nodeData.metadata?.childSubcanvasId as string | undefined,
        `subcanvas-${id}`,
        `subcanvas-for-${id}`,
        ...(nodeData.isSymbolicLink && rootTargetId !== id
          ? [
              store.nodes[rootTargetId]?.metadata?.childSubcanvasId as string | undefined,
              `subcanvas-${rootTargetId}`,
              `subcanvas-for-${rootTargetId}`,
            ]
          : []),
      ].filter(Boolean) as string[];

      for (const childSubId of candidateSubIds) {
        if (store.subcanvases?.[childSubId]) {
          storeInstance.renameSubcanvas(childSubId, newTitle);
          break;
        }
      }

      toast.success('제목이 수정되었습니다.');
    }
  };

  const handleTitleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;

    // Tab 또는 Alt+Tab: 본문으로 이동
    if (e.key === 'Tab') {
      e.preventDefault();
      saveTitle();
      setIsEditingTitle(false);
      if (!nodeData.type || nodeData.type === 'memo') {
        setIsEditingContent(true);
      }
      return;
    }

    // 단독 Enter: 바로 입력 컨펌 (저장 후 편집 종료)
    if (e.key === 'Enter') {
      e.preventDefault();
      saveTitle();
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setIsEditingTitle(false);
      return;
    }
  };

  const handleContentKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;

    // Shift + Enter: 줄바꿈 허용 (기본 동작)
    if (e.key === 'Enter' && e.shiftKey) {
      return;
    }

    // Ctrl + Enter 또는 Cmd + Enter: 저장 후 편집 종료
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      saveContent(content);
      setIsEditingContent(false);
      toast.success('메모가 저장되었습니다.');
      return;
    }

    // Tab 또는 Alt+Tab 또는 Shift+Tab: 제목으로 이동
    if (e.key === 'Tab') {
      e.preventDefault();
      saveContent(content);
      setIsEditingContent(false);
      setIsEditingTitle(true);
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setIsEditingContent(false);
      return;
    }
  };

  const handleTitleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (clickTimerRef.current) {
      clearTimeout(clickTimerRef.current);
    }
    clickTimerRef.current = setTimeout(() => {
      setIsEditingTitle(true);
      clickTimerRef.current = null;
    }, 220);
  };

  const handleContentClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (clickTimerRef.current) {
      clearTimeout(clickTimerRef.current);
    }
    clickTimerRef.current = setTimeout(() => {
      setIsEditingContent(true);
      clickTimerRef.current = null;
    }, 220);
  };

  const handleCardDoubleClick = (e: React.MouseEvent) => {
    if (clickTimerRef.current) {
      clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }

    if (isEditingTitle || isEditingContent) return;

    // 더블클릭 후 움직였으면(드래그) 떼어내기 동작이므로 세부메뉴(하위 페이지) 진입 차단!
    if (hasMovedDuringClick.current) {
      return;
    }
    if (typeof window !== 'undefined' && (window as any).__atoll_last_drag_time) {
      if (Date.now() - (window as any).__atoll_last_drag_time < 400) {
        return;
      }
    }

    const target = e.target as HTMLElement;
    if (
      target.closest('input') ||
      target.closest('textarea') ||
      target.closest('button') ||
      target.closest('.react-flow__handle')
    ) {
      return;
    }

    // 안 움직인 제자리 더블클릭일 때만 세부페이지(하위 페이지) 진입!
    e.stopPropagation();
    handleEnterSubpage(e);
  };

  const saveContent = (newContent: string) => {
    setContent(newContent);
    const rootTargetId = nodeData.isSymbolicLink ? (nodeData.symbolicTargetId || id) : id;

    storeInstance.addNode({
      ...nodeData,
      id,
      subcanvasId: nodeData.subcanvasId ?? null,
      content: newContent,
    });

    if (nodeData.isSymbolicLink && nodeData.symbolicTargetId) {
      const target = store.nodes[nodeData.symbolicTargetId];
      if (target) {
        storeInstance.addNode({
          ...target,
          subcanvasId: target.subcanvasId ?? null,
          content: newContent,
        });
      }
    }

    for (const other of Object.values(store.nodes)) {
      if (other.id !== id && other.isSymbolicLink && other.symbolicTargetId === rootTargetId) {
        storeInstance.addNode({
          ...other,
          subcanvasId: other.subcanvasId ?? null,
          content: newContent,
        });
      }
    }
  };

  const saveMediaUrl = () => {
    const trimmedUrl = mediaUrl.trim();
    if (trimmedUrl && isOversizedDataUrl(trimmedUrl)) {
      toast.error(
        '50KB 이상의 인라인 데이터 URL은 클라우드 저장 한도를 초과할 수 있습니다. 외부 이미지 URL을 입력해 주세요.'
      );
      return;
    }

    setIsEditingMedia(false);
    const rootTargetId = nodeData.isSymbolicLink ? (nodeData.symbolicTargetId || id) : id;

    storeInstance.addNode({
      ...nodeData,
      id,
      subcanvasId: nodeData.subcanvasId ?? null,
      content: mediaUrl,
      metadata: {
        ...nodeData.metadata,
        mediaUrl,
      },
    });

    if (nodeData.isSymbolicLink && nodeData.symbolicTargetId) {
      const target = store.nodes[nodeData.symbolicTargetId];
      if (target) {
        storeInstance.addNode({
          ...target,
          subcanvasId: target.subcanvasId ?? null,
          content: mediaUrl,
          metadata: {
            ...target.metadata,
            mediaUrl,
          },
        });
      }
    }

    for (const other of Object.values(store.nodes)) {
      if (other.id !== id && other.isSymbolicLink && other.symbolicTargetId === rootTargetId) {
        storeInstance.addNode({
          ...other,
          subcanvasId: other.subcanvasId ?? null,
          content: mediaUrl,
          metadata: {
            ...other.metadata,
            mediaUrl,
          },
        });
      }
    }

    toast.success('미디어 링크가 업데이트되었습니다.');
  };

  // Unified 4-Way Directional Docked Creation (Click = Snap Block, Drag = Wire)
  const pointerDownPos = useRef<{ x: number; y: number } | null>(null);

  const handleAnchorPointerDown = (e: React.MouseEvent) => {
    pointerDownPos.current = { x: e.clientX, y: e.clientY };
  };

  const handleSnapCreateDocked = (direction: PortPosition) => {
    // Measure current rendered DOM card dimensions
    let currentWidth = cardRef.current?.offsetWidth || nodeData.width || 260;
    let currentHeight = cardRef.current?.offsetHeight || nodeData.height || 84;

    if (typeof document !== 'undefined') {
      const el = document.querySelector(`.react-flow__node[data-id="${id}"]`) as HTMLElement | null;
      if (el) {
        currentWidth = el.offsetWidth || currentWidth;
        currentHeight = el.offsetHeight || currentHeight;
      }
    }

    const newBlockWidth = 260;
    const newBlockHeight = 84; // Standard empty memo height

    let nextX = nodeData.x;
    let nextY = nodeData.y;

    if (direction === 'right') {
      nextX = nodeData.x + currentWidth;
      nextY = nodeData.y + (currentHeight - newBlockHeight) / 2;
    } else if (direction === 'left') {
      nextX = nodeData.x - newBlockWidth;
      nextY = nodeData.y + (currentHeight - newBlockHeight) / 2;
    } else if (direction === 'bottom') {
      nextX = nodeData.x + (currentWidth - newBlockWidth) / 2;
      nextY = nodeData.y + currentHeight;
    } else if (direction === 'top') {
      nextX = nodeData.x + (currentWidth - newBlockWidth) / 2;
      nextY = nodeData.y - newBlockHeight;
    }

    const newNodeId = generateId('block');
    const newTitle = `연관: ${nodeData.title || '아이디어'}`;

    // 딱 맞닿는 합체(스냅) 블럭 생성 (중간 와이어 없이 완벽 0px 틈새 도킹)
    storeInstance.addNode({
      id: newNodeId,
      type: 'memo',
      x: nextX,
      y: nextY,
      width: newBlockWidth,
      height: newBlockHeight,
      title: newTitle,
      content: '',
      subcanvasId: nodeData.subcanvasId,
    });

    toast.success(`'${direction}' 방향으로 합체 블럭이 생성되었습니다!`);
  };

  const handleAnchorClick = (direction: PortPosition, e: React.MouseEvent) => {
    e.stopPropagation();
    if (pointerDownPos.current) {
      const dx = Math.abs(e.clientX - pointerDownPos.current.x);
      const dy = Math.abs(e.clientY - pointerDownPos.current.y);
      if (dx > 4 || dy > 4) {
        // 드래그 제스처인 경우 클릭 무시 (와이어 연결에 양보)
        return;
      }
    }
    handleSnapCreateDocked(direction);
  };

  // Create Symbolic Link (current canvas)
  const handleCreateSymbolicLink = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const linkId = generateId('symlink');
    const targetId = nodeData.isSymbolicLink ? (nodeData.symbolicTargetId || id) : id;

    storeInstance.addNode({
      ...nodeData,
      id: linkId,
      subcanvasId: store.currentSubcanvasId ?? null,
      x: (nodeData.x || 100) + 40,
      y: (nodeData.y || 100) + 40,
      title: nodeData.title,
      isSymbolicLink: true,
      symbolicTargetId: targetId,
    });

    toast.success('심볼릭 링크 블럭이 생성되었습니다. (내용이 원본과 실시간 동기화됩니다)');
  };

  // Cross-page Symbolic Link distribution (다중 소속성 보장)
  const handleSendSymbolicLinkToPage = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setShareLinkTitle(effectiveTitle || nodeData.title || '아이디어 블럭');
    setShareTargetPageId('__root__');
    setShareModalOpen(true);
  };

  const handleConfirmSendSymbolicLink = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const subcanvases = store.subcanvases || {};
    const destSubId =
      shareTargetPageId === '__root__'
        ? null
        : (subcanvases[shareTargetPageId]?.id ?? null);
    const destName =
      shareTargetPageId === '__root__'
        ? '메인 페이지'
        : (subcanvases[shareTargetPageId]?.title || '하위 페이지');

    const linkId = generateId('symlink');
    const targetId = nodeData.isSymbolicLink ? (nodeData.symbolicTargetId || id) : id;
    const finalTitle = shareLinkTitle.trim() || nodeData.title || '아이디어 블럭';

    storeInstance.addNode({
      ...nodeData,
      id: linkId,
      subcanvasId: destSubId,
      x: 200 + Math.random() * 80,
      y: 150 + Math.random() * 80,
      title: finalTitle,
      isSymbolicLink: true,
      symbolicTargetId: targetId,
    });

    setShareModalOpen(false);
    toast.success(`'${destName}'에 심볼릭 링크가 성공적으로 공유되었습니다!`);
  };

  // Enter or Create Nested Subpage for this block
  const handleEnterSubpage = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const subcanvases = store.subcanvases || {};
    const rootTargetId = nodeData.isSymbolicLink ? (nodeData.symbolicTargetId || id) : id;
    const targetNode = rootTargetId !== id ? store.nodes[rootTargetId] : null;

    // 1. Check explicitly linked childSubcanvasId in metadata (current or root target)
    let linkedSubId =
      (nodeData.metadata?.childSubcanvasId as string | undefined) ||
      (targetNode?.metadata?.childSubcanvasId as string | undefined);

    // 2. Fallback check by deterministic subcanvas ID
    if (!linkedSubId || !subcanvases[linkedSubId]) {
      const candidateSubIds = [
        nodeData.metadata?.childSubcanvasId as string | undefined,
        targetNode?.metadata?.childSubcanvasId as string | undefined,
        `subcanvas-${id}`,
        `subcanvas-for-${id}`,
        ...(rootTargetId !== id
          ? [`subcanvas-${rootTargetId}`, `subcanvas-for-${rootTargetId}`]
          : []),
      ].filter(Boolean) as string[];

      for (const cand of candidateSubIds) {
        if (subcanvases[cand]) {
          linkedSubId = cand;
          break;
        }
      }
    }

    if (linkedSubId && subcanvases[linkedSubId]) {
      storeInstance.enterSubcanvas(linkedSubId);
      toast.success(`'${subcanvases[linkedSubId].title}' 하위 페이지로 이동했습니다.`);
    } else {
      const subTitle = effectiveTitle || nodeData.title || '하위 페이지';
      const createdId = storeInstance.createSubcanvas(
        subTitle,
        store.currentSubcanvasId ?? null
      );

      // Persist childSubcanvasId in node metadata
      storeInstance.addNode({
        ...nodeData,
        id,
        subcanvasId: nodeData.subcanvasId ?? null,
        metadata: {
          ...nodeData.metadata,
          childSubcanvasId: createdId,
        },
      });

      if (nodeData.isSymbolicLink && targetNode) {
        storeInstance.addNode({
          ...targetNode,
          subcanvasId: targetNode.subcanvasId ?? null,
          metadata: {
            ...targetNode.metadata,
            childSubcanvasId: createdId,
          },
        });
      }

      storeInstance.enterSubcanvas(createdId);
      toast.success(`'${subTitle}' 공간으로 진입했습니다.`);
    }
  };

  const handleRunCode = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (isRunning) return;

    setIsRunning(true);
    try {
      const res = await runCodeSandbox(content, { timeoutMs: 3000 });
      setRunResult(res);
      if (res.success) {
        toast.success(`실행 완료 (${res.executionTimeMs}ms)`);
      } else {
        toast.error(`실행 오류: ${res.error}`);
      }
    } catch (err: any) {
      toast.error(`샌드박스 오류: ${err?.message || err}`);
    } finally {
      setIsRunning(false);
    }
  };

  const handleStash = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    storeInstance.stashToVault(id);
    toast.info('블럭이 창고(Vault)에 보관되었습니다.');
  };

  const handleDisconnectAll = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const allEdges = Object.values(store.edges);
    const related = allEdges.filter(
      (edge) =>
        edge.sourceNodeId === id ||
        edge.targetNodeId === id ||
        edge.fromNodeId === id ||
        edge.toNodeId === id
    );

    if (related.length === 0) {
      toast.info('연결된 선이 없습니다.');
      return;
    }

    storeInstance.batch(() => {
      for (const edge of related) {
        storeInstance.removeEdge(edge.id);
      }
    });
    toast.success(`${related.length}개의 연결선이 끊어졌습니다.`, {
      action: {
        label: '실행 취소',
        onClick: () => {
          storeInstance.undo();
        },
      },
    });
  };

  const handleDelete = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    storeInstance.removeNode(id);
    toast.success('블럭이 삭제되었습니다.', {
      action: {
        label: '실행 취소',
        onClick: () => {
          storeInstance.undo();
        },
      },
    });
  };

  const handleDuplicate = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const newId = generateId('block');
    storeInstance.addNode({
      ...nodeData,
      id: newId,
      x: (nodeData.x || 100) + 30,
      y: (nodeData.y || 100) + 30,
      title: `${nodeData.title || '블럭'} (복사본)`,
      isSymbolicLink: false,
      symbolicTargetId: undefined,
    });
    toast.success('블럭이 복제되었습니다.');
  };

  const handleChangeType = (newType: AtollNode['type']) => {
    storeInstance.addNode({
      ...nodeData,
      id,
      type: newType,
    });
    toast.info(`블럭 형식이 '${newType}'(으)로 변경되었습니다.`);
  };

  const getNodeIcon = () => {
    switch (nodeData.type) {
      case 'image':
        return <ImageIcon className="w-3.5 h-3.5 text-[#526D82]" />;
      case 'video':
        return <Video className="w-3.5 h-3.5 text-[#27374D]" />;
      case 'pdf':
        return <FileUp className="w-3.5 h-3.5 text-[#526D82]" />;
      case 'code':
        return <Code2 className="w-3.5 h-3.5 text-[#526D82]" />;
      case 'preview':
        return <Eye className="w-3.5 h-3.5 text-[#526D82]" />;
      default:
        return <FileText className="w-3.5 h-3.5 text-[#27374D]" />;
    }
  };

  const getYoutubeEmbedUrl = (url?: string) => {
    if (!url) return null;
    try {
      if (url.includes('youtube.com/watch?v=')) {
        const id = url.split('v=')[1]?.split('&')[0];
        return `https://www.youtube.com/embed/${id}`;
      }
      if (url.includes('youtu.be/')) {
        const id = url.split('youtu.be/')[1]?.split('?')[0];
        return `https://www.youtube.com/embed/${id}`;
      }
    } catch {
      return null;
    }
    return null;
  };

  return (
    <div
      ref={cardRef}
      onPointerDown={(e) => {
        mouseStartPos.current = { x: e.clientX, y: e.clientY };
        hasMovedDuringClick.current = false;
      }}
      onPointerMove={(e) => {
        if (mouseStartPos.current) {
          const dx = Math.abs(e.clientX - mouseStartPos.current.x);
          const dy = Math.abs(e.clientY - mouseStartPos.current.y);
          if (dx > 5 || dy > 5) {
            hasMovedDuringClick.current = true;
          }
        }
      }}
      onDoubleClick={handleCardDoubleClick}
      className={`group relative min-w-[220px] max-w-[340px] p-3.5 bg-white border rounded-[3px] shadow-2xs hover:shadow-xs transition-[border-color,box-shadow] duration-150 select-none ${
        selected
          ? 'border-[#27374D] ring-2 ring-[#27374D]/20'
          : 'border-[#DDE6ED] hover:border-[#9DB2BF]'
      }`}
    >
      {/* 4-Way Circular Hover Snap/Wire Anchors (Centered on each edge, hidden until hover, floating on mouseover) */}
      {/* TOP */}
      <Handle
        type="target"
        position={Position.Top}
        id="top"
        className="!w-5 !h-5 !top-0 !left-1/2 !-translate-x-1/2 !-translate-y-1/2 !transform !rounded-full !bg-transparent !border-none !opacity-0 z-20"
      />
      <Handle
        type="source"
        position={Position.Top}
        id="top"
        onPointerDown={handleAnchorPointerDown}
        onClick={(e) => handleAnchorClick('top', e)}
        title="클릭: 상단 스냅 | 드래그: 노드 연결"
        className={`!w-3.5 !h-3.5 !top-0 !left-1/2 !-translate-x-1/2 !-translate-y-1/2 !transform !rounded-full !bg-[#27374D] hover:!bg-[#526D82] !border-2 !border-white shadow-md hover:shadow-lg ${
          selected ? '!opacity-100' : 'opacity-0 group-hover:opacity-100'
        } hover:scale-125 transition-all duration-200 ease-out cursor-pointer z-30`}
      />

      {/* RIGHT */}
      <Handle
        type="target"
        position={Position.Right}
        id="right"
        className="!w-5 !h-5 !top-1/2 !right-0 !left-auto !translate-x-1/2 !-translate-y-1/2 !transform !rounded-full !bg-transparent !border-none !opacity-0 z-20"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="right"
        onPointerDown={handleAnchorPointerDown}
        onClick={(e) => handleAnchorClick('right', e)}
        title="클릭: 우측 스냅 | 드래그: 노드 연결"
        className={`!w-3.5 !h-3.5 !top-1/2 !right-0 !left-auto !translate-x-1/2 !-translate-y-1/2 !transform !rounded-full !bg-[#27374D] hover:!bg-[#526D82] !border-2 !border-white shadow-md hover:shadow-lg ${
          selected ? '!opacity-100' : 'opacity-0 group-hover:opacity-100'
        } hover:scale-125 transition-all duration-200 ease-out cursor-pointer z-30`}
      />

      {/* BOTTOM */}
      <Handle
        type="target"
        position={Position.Bottom}
        id="bottom"
        className="!w-5 !h-5 !bottom-0 !top-auto !left-1/2 !-translate-x-1/2 !translate-y-1/2 !transform !rounded-full !bg-transparent !border-none !opacity-0 z-20"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="bottom"
        onPointerDown={handleAnchorPointerDown}
        onClick={(e) => handleAnchorClick('bottom', e)}
        title="클릭: 하단 스냅 | 드래그: 노드 연결"
        className={`!w-3.5 !h-3.5 !bottom-0 !top-auto !left-1/2 !-translate-x-1/2 !translate-y-1/2 !transform !rounded-full !bg-[#27374D] hover:!bg-[#526D82] !border-2 !border-white shadow-md hover:shadow-lg ${
          selected ? '!opacity-100' : 'opacity-0 group-hover:opacity-100'
        } hover:scale-125 transition-all duration-200 ease-out cursor-pointer z-30`}
      />

      {/* LEFT */}
      <Handle
        type="target"
        position={Position.Left}
        id="left"
        className="!w-5 !h-5 !top-1/2 !left-0 !-translate-x-1/2 !-translate-y-1/2 !transform !rounded-full !bg-transparent !border-none !opacity-0 z-20"
      />
      <Handle
        type="source"
        position={Position.Left}
        id="left"
        onPointerDown={handleAnchorPointerDown}
        onClick={(e) => handleAnchorClick('left', e)}
        title="클릭: 좌측 스냅 | 드래그: 노드 연결"
        className={`!w-3.5 !h-3.5 !top-1/2 !left-0 !-translate-x-1/2 !-translate-y-1/2 !transform !rounded-full !bg-[#27374D] hover:!bg-[#526D82] !border-2 !border-white shadow-md hover:shadow-lg ${
          selected ? '!opacity-100' : 'opacity-0 group-hover:opacity-100'
        } hover:scale-125 transition-all duration-200 ease-out cursor-pointer z-30`}
      />

      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2 mb-2 pb-2 border-b border-[#DDE6ED]">
        <div className="flex items-center gap-1.5 flex-wrap">
          {getNodeIcon()}
          <span className="text-[10px] font-mono font-medium uppercase text-[#526D82]">
            {nodeData.type || 'memo'}
          </span>

          {/* Symbolic Link Badge */}
          {nodeData.isSymbolicLink && (
            <Badge variant="cyan" className="text-[9px] px-1 py-0 gap-0.5">
              <LinkIcon className="w-2.5 h-2.5" />
              <span>심볼릭 링크</span>
            </Badge>
          )}

          {/* Snap Docked Disconnect Button */}
          {isDocked && (
            <button
              onClick={handleSeparateSnap}
              title="클릭하여 스냅 분리 (또는 Alt/Shift + 드래그하여 분리)"
              className="flex items-center gap-1 text-[9px] font-mono px-1.5 py-0.5 rounded-[2px] bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 border border-slate-200 hover:border-rose-300 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D]"
            >
              <Unlink className="w-2.5 h-2.5" />
              <span>스냅 해제</span>
            </button>
          )}
        </div>

        {/* Header Actions: Dropdown Menu */}
        <div className="flex items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="p-1 rounded-[2px] hover:bg-[#DDE6ED]/60 text-[#526D82] hover:text-[#27374D] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D]"
                title="옵션 더보기"
                aria-label="블럭 옵션 더보기"
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuLabel>블럭 관리</DropdownMenuLabel>
              <DropdownMenuItem onClick={handleEnterSubpage}>
                <FolderOpen className="w-3.5 h-3.5 mr-1 text-[#27374D]" />
                하위 페이지 열기
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setIsEditingTitle(true)}>
                <Edit3 className="w-3.5 h-3.5 mr-1" />
                제목 수정
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleCreateSymbolicLink}>
                <LinkIcon className="w-3.5 h-3.5 mr-1 text-[#27374D]" />
                심볼릭 링크 복사
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleSendSymbolicLinkToPage}>
                <Share2 className="w-3.5 h-3.5 mr-1 text-[#526D82]" />
                다른 페이지로 링크 공유
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleDuplicate}>
                <Copy className="w-3.5 h-3.5 mr-1" />
                독립 복제
              </DropdownMenuItem>
              {isDocked && (
                <DropdownMenuItem onClick={handleSeparateSnap}>
                  <Unlink className="w-3.5 h-3.5 mr-1 text-rose-500" />
                  스냅 분리 (밀어내기)
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={handleStash}>
                <Archive className="w-3.5 h-3.5 mr-1 text-[#526D82]" />
                창고에 보관
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleDisconnectAll}>
                <Unlink className="w-3.5 h-3.5 mr-1 text-amber-600" />
                연결선 모두 끊기
              </DropdownMenuItem>

              <DropdownMenuSeparator />
              <DropdownMenuLabel>규격 변경</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => handleChangeType('memo')}>
                <FileText className="w-3.5 h-3.5 mr-1" />
                텍스트 메모
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleChangeType('image')}>
                <ImageIcon className="w-3.5 h-3.5 mr-1" />
                이미지 블럭
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleChangeType('video')}>
                <Video className="w-3.5 h-3.5 mr-1" />
                영상 블럭
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleChangeType('pdf')}>
                <FileUp className="w-3.5 h-3.5 mr-1" />
                PDF 문서 블럭
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleChangeType('code')}>
                <Code2 className="w-3.5 h-3.5 mr-1" />
                JS 코드 샌드박스
              </DropdownMenuItem>

              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={handleDelete}
                className="text-rose-600 focus:bg-rose-50 focus:text-rose-700"
              >
                <Trash2 className="w-3.5 h-3.5 mr-1" />
                블럭 삭제
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Editable Title */}
      <div className="mb-2">
        {isEditingTitle ? (
          <div className="flex items-center gap-1">
            <label htmlFor={`node-title-${id}`} className="sr-only">
              블럭 제목 편집
            </label>
            <input
              ref={titleInputRef}
              id={`node-title-${id}`}
              name="nodeTitle"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={handleTitleKeyDown}
              onBlur={() => saveTitle()}
              className="nodrag nopan w-full bg-[#F8FAFC] border border-[#27374D] rounded-[2px] px-2 py-0.5 text-xs text-[#27374D] outline-none focus-visible:ring-2 focus-visible:ring-[#27374D] font-medium cursor-text"
            />
            <button
              onClick={() => saveTitle()}
              className="p-1 rounded-[2px] bg-[#27374D] text-white hover:bg-[#526D82] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D]"
              title="저장 (Enter)"
              aria-label="제목 저장"
            >
              <Check className="w-3 h-3" />
            </button>
          </div>
        ) : (
          <h2
            onClick={handleTitleClick}
            title="클릭하여 제목 수정 (더블클릭: 세부페이지)"
            className="nodrag text-[#27374D] text-xs font-semibold leading-snug break-words whitespace-pre-wrap cursor-text hover:text-[#526D82] transition-colors select-text"
          >
            {nodeData.title || '새로운 아이디어'}
          </h2>
        )}
      </div>

      {/* Media: Image Block */}
      {nodeData.type === 'image' && (
        <div className="mt-2 space-y-1.5">
          {mediaUrl ? (
            <div className="rounded-[2px] overflow-hidden border border-[#DDE6ED] max-h-36 bg-[#F8FAFC]">
              <img
                src={mediaUrl}
                alt={(() => {
                  const rawAlt =
                    (nodeData.metadata?.altText as string | undefined) ||
                    effectiveTitle ||
                    '';
                  const isGeneric =
                    !rawAlt.trim() ||
                    ['이미지', '이미지 레퍼런스', '새로운 아이디어', '새 아이디어'].includes(
                      rawAlt.trim()
                    );
                  return isGeneric
                    ? '사용자가 추가한 캔버스 참고 이미지'
                    : `${rawAlt.trim()} - 사용자가 추가한 캔버스 참고 이미지`;
                })()}
                className="w-full h-full object-cover"
                onError={() => {
                  toast.error('이미지 로드 실패');
                }}
              />
            </div>
          ) : null}

          {isEditingMedia ? (
            <div className="flex items-center gap-1">
              <label htmlFor={`node-image-url-${id}`} className="sr-only">
                이미지 URL 입력
              </label>
              <input
                id={`node-image-url-${id}`}
                name="imageMediaUrl"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                placeholder="URL 입력..."
                className="w-full text-[11px] p-1.5 bg-[#F8FAFC] border border-[#DDE6ED] rounded-[2px] outline-none focus-visible:ring-2 focus-visible:ring-[#27374D]"
              />
              <button
                onClick={saveMediaUrl}
                className="p-1 rounded-[2px] bg-[#27374D] text-white text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D]"
              >
                저장
              </button>
            </div>
          ) : (
            <button
              onClick={() => setIsEditingMedia(true)}
              className="text-[10px] text-[#526D82] hover:text-[#27374D] underline block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D] rounded-[2px]"
            >
              {mediaUrl ? 'URL 수정' : '+ 이미지 URL'}
            </button>
          )}
        </div>
      )}

      {/* Media: Video Block */}
      {nodeData.type === 'video' && (
        <div className="mt-2 space-y-1.5">
          {getYoutubeEmbedUrl(mediaUrl) ? (
            <div className="rounded-[2px] overflow-hidden border border-[#DDE6ED] aspect-video w-full">
              <iframe
                src={getYoutubeEmbedUrl(mediaUrl)!}
                title={nodeData.title || '영상'}
                className="w-full h-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          ) : (
            <div className="p-3 bg-[#F8FAFC] rounded-[2px] border border-[#DDE6ED] text-center">
              <Video className="w-4 h-4 mx-auto text-[#526D82] mb-1" />
              <div className="text-[10px] text-[#526D82] break-all">
                {mediaUrl || '영상 링크 없음'}
              </div>
            </div>
          )}

          {isEditingMedia ? (
            <div className="flex items-center gap-1">
              <label htmlFor={`node-video-url-${id}`} className="sr-only">
                영상 URL 입력
              </label>
              <input
                id={`node-video-url-${id}`}
                name="videoMediaUrl"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                placeholder="YouTube URL..."
                className="nodrag nopan w-full text-[11px] p-1.5 bg-[#F8FAFC] border border-[#DDE6ED] rounded-[2px] outline-none focus-visible:ring-2 focus-visible:ring-[#27374D]"
              />
              <button
                onClick={saveMediaUrl}
                className="p-1 rounded-[2px] bg-[#27374D] text-white text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D]"
              >
                저장
              </button>
            </div>
          ) : (
            <button
              onClick={() => setIsEditingMedia(true)}
              className="text-[10px] text-[#526D82] hover:text-[#27374D] underline block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D] rounded-[2px]"
            >
              {mediaUrl ? 'URL 수정' : '+ 영상 URL'}
            </button>
          )}
        </div>
      )}

      {/* Media: PDF / Document Block */}
      {nodeData.type === 'pdf' && (
        <div className="mt-2 p-2 bg-[#F8FAFC] rounded-[2px] border border-[#DDE6ED] space-y-1">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1">
              <FileUp className="w-3.5 h-3.5 text-[#27374D]" />
              <span className="text-[11px] font-medium text-[#27374D]">
                문서
              </span>
            </div>
            {mediaUrl && (
              <a
                href={mediaUrl}
                target="_blank"
                rel="noreferrer"
                className="text-[10px] text-[#526D82] hover:text-[#27374D] flex items-center gap-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D] rounded-[2px]"
              >
                열기 <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
          <p className="nodrag select-text text-[11px] text-[#526D82] line-clamp-2">
            {content || mediaUrl || '문서 링크를 입력하세요.'}
          </p>
        </div>
      )}

      {/* Code Block: Sandbox */}
      {nodeData.type === 'code' && (
        <div className="mt-2 space-y-2">
          <label htmlFor={`node-code-${id}`} className="sr-only">
            자바스크립트 코드 편집
          </label>
          <textarea
            id={`node-code-${id}`}
            name="codeContent"
            value={content}
            onChange={(e) => saveContent(e.target.value)}
            placeholder="JS 코드..."
            rows={3}
            className="nodrag nopan w-full p-2 text-[11px] font-mono bg-[#F8FAFC] text-[#27374D] border border-[#DDE6ED] rounded-[2px] outline-none focus-visible:ring-2 focus-visible:ring-[#27374D] focus:border-[#526D82] resize-y"
            spellCheck={false}
          />

          <div className="flex items-center justify-between">
            <Button
              variant="primary"
              size="xs"
              onClick={handleRunCode}
              disabled={isRunning}
              className="h-6 px-2 text-[11px] rounded-[2px]"
            >
              {isRunning ? (
                <Loader2 className="w-3 h-3 animate-spin mr-1" />
              ) : (
                <Play className="w-3 h-3 mr-1 fill-current" />
              )}
              {isRunning ? '실행 중' : '실행'}
            </Button>

            {runResult && (
              <Badge
                variant={runResult.success ? 'default' : 'destructive'}
                className="h-5 text-[10px] font-mono rounded-[2px]"
              >
                {runResult.success ? `✓ ${runResult.executionTimeMs}ms` : '오류'}
              </Badge>
            )}
          </div>

          {runResult && (
            <div className="nodrag nopan select-text p-2 rounded-[2px] bg-[#F8FAFC] border border-[#DDE6ED] text-[10px] font-mono max-h-28 overflow-y-auto space-y-1 text-[#526D82]">
              {runResult.logs && runResult.logs.length > 0 && (
                <div className="space-y-0.5 border-b border-[#DDE6ED] pb-1">
                  {runResult.logs.map((log, idx) => (
                    <div key={idx} className="text-[#526D82] whitespace-pre-wrap break-all">
                      {log}
                    </div>
                  ))}
                </div>
              )}
              {runResult.output !== undefined && (
                <div className="text-[#27374D] font-semibold whitespace-pre-wrap break-all">
                  =&gt; {formatSandboxOutput(runResult.output)}
                </div>
              )}
              {runResult.error && (
                <div className="text-rose-600 whitespace-pre-wrap break-all">{runResult.error}</div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Standard Text Note Block */}
      {(!nodeData.type || nodeData.type === 'memo') && (
        <div className="mt-1">
          {/* PC 인라인 편집 모드 */}
          {isEditingContent && typeof window !== 'undefined' && window.innerWidth >= 640 ? (
            <div className="relative">
              <label htmlFor={`node-content-${id}`} className="sr-only">
                메모 본문 편집
              </label>
              <textarea
                ref={contentTextareaRef}
                id={`node-content-${id}`}
                name="memoContent"
                value={content}
                onChange={(e) => saveContent(e.target.value)}
                onKeyDown={handleContentKeyDown}
                onBlur={() => setIsEditingContent(false)}
                rows={3}
                placeholder="메모를 입력하세요... (Enter: 줄바꿈, Ctrl+Enter: 저장)"
                className="nodrag nopan w-full p-2 pr-8 text-xs text-[#27374D] bg-[#F8FAFC] border border-[#DDE6ED] rounded-[2px] outline-none focus-visible:ring-2 focus-visible:ring-[#27374D] focus:border-[#526D82] resize-y cursor-text"
              />
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  saveContent(content);
                  setIsEditingContent(false);
                  toast.success('메모가 저장되었습니다.');
                }}
                className="absolute bottom-2 right-2 w-5 h-5 rounded-full bg-[#27374D] hover:bg-[#526D82] text-white flex items-center justify-center shadow-2xs transition-transform active:scale-90 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D]"
                title="저장 완료 (Ctrl+Enter)"
                aria-label="메모 저장 완료"
              >
                <Check className="w-3 h-3 stroke-[2.5]" />
              </button>
            </div>
          ) : (
            <p
              onClick={handleContentClick}
              title="클릭하여 메모 수정 (더블클릭: 세부페이지)"
              className="nodrag select-text text-[#526D82] text-xs leading-relaxed break-words whitespace-pre-wrap cursor-text hover:text-[#27374D] transition-colors min-h-[1.5rem]"
            >
              {content || (
                <span className="text-[#526D82] italic">메모 입력...</span>
              )}
            </p>
          )}

          {/* 모바일 바텀 시트 (Drawer) 편집 모드 */}
          {isEditingContent && typeof window !== 'undefined' && window.innerWidth < 640 && (
            <Drawer.Root
              open={isEditingContent}
              onOpenChange={(open) => {
                if (!open) {
                  saveContent(content);
                  setIsEditingContent(false);
                }
              }}
            >
              <Drawer.Portal>
                <Drawer.Overlay className="fixed inset-0 bg-[#27374D]/35 backdrop-blur-xs z-[500]" />
                <Drawer.Content className="bg-white flex flex-col rounded-t-2xl fixed bottom-0 left-0 right-0 z-[510] max-h-[85dvh] h-[60dvh] outline-none border-t border-[#DDE6ED] shadow-2xl">
                  {/* 드래그 핸들 */}
                  <div className="mx-auto w-10 h-1 rounded-full bg-[#DDE6ED] my-2.5 shrink-0" />

                  <div className="px-4 pb-4 flex-1 flex flex-col w-full overflow-hidden">
                    {/* 상단 헤더: 라벨 + 우측 원형 체크 버튼 */}
                    <div className="flex items-center justify-between gap-3 mb-2.5 shrink-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <div className="w-5 h-5 rounded-[3px] bg-[#DDE6ED] flex items-center justify-center text-[#27374D] shrink-0">
                          <FileText className="w-3 h-3" />
                        </div>
                        <h2 className="text-xs font-semibold text-[#27374D] truncate">
                          {nodeData.title || '메모 편집'}
                        </h2>
                      </div>

                      {/* 요청하신 우측 원형 체크 버튼 */}
                      <button
                        type="button"
                        onClick={() => {
                          saveContent(content);
                          setIsEditingContent(false);
                          toast.success('메모가 저장되었습니다.');
                        }}
                        className="w-8 h-8 rounded-full bg-[#27374D] hover:bg-[#526D82] text-white flex items-center justify-center shadow-sm active:scale-90 transition-transform shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D]"
                        title="작성 완료"
                        aria-label="작성 완료"
                      >
                        <Check className="w-4 h-4 stroke-[2.5]" />
                      </button>
                    </div>

                    {/* 모바일 텍스트에리어: 엔터키로 편하게 줄바꿈 가능 */}
                    <label htmlFor={`node-mobile-content-${id}`} className="sr-only">
                      모바일 메모 본문 편집
                    </label>
                    <textarea
                      id={`node-mobile-content-${id}`}
                      name="mobileMemoContent"
                      autoFocus
                      value={content}
                      onChange={(e) => {
                        setContent(e.target.value);
                        saveContent(e.target.value);
                      }}
                      placeholder="어떤 생각이든 자유롭게 적어보세요... (Enter로 줄바꿈)"
                      className="flex-1 w-full p-3 text-sm text-[#27374D] bg-[#F8FAFC] border border-[#DDE6ED] rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[#27374D] focus:border-[#526D82] resize-none leading-relaxed"
                    />
                  </div>
                </Drawer.Content>
              </Drawer.Portal>
            </Drawer.Root>
          )}
        </div>
      )}

      {/* Semantic Form Modal for Symbolic Link Cross-Page Sharing */}
      <Dialog open={shareModalOpen} onOpenChange={setShareModalOpen}>
        <DialogContent
          onClick={(e) => e.stopPropagation()}
          className="max-w-xs bg-white border border-[#DDE6ED] shadow-md rounded-[4px] p-5"
        >
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold text-[#27374D]">
              다른 페이지로 심볼릭 링크 공유
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleConfirmSendSymbolicLink} className="space-y-3 mt-1">
            <div className="space-y-1">
              <label
                htmlFor={`symlink-title-${id}`}
                className="block text-xs font-medium text-[#27374D]"
              >
                공유할 블럭 이름
              </label>
              <input
                id={`symlink-title-${id}`}
                name="title"
                type="text"
                required
                value={shareLinkTitle}
                onChange={(e) => setShareLinkTitle(e.target.value)}
                className="w-full h-8 px-2.5 text-xs text-[#27374D] bg-[#F8FAFC] border border-[#DDE6ED] rounded-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D]"
              />
            </div>

            <fieldset className="border border-[#DDE6ED] rounded-[3px] p-2.5 space-y-1.5 max-h-40 overflow-y-auto">
              <legend className="px-1 text-[11px] font-medium text-[#526D82]">
                목적지 페이지 선택
              </legend>
              <div className="flex items-center gap-2">
                <input
                  id={`symlink-target-root-${id}`}
                  type="radio"
                  name="targetPage"
                  value="__root__"
                  checked={shareTargetPageId === '__root__'}
                  onChange={() => setShareTargetPageId('__root__')}
                  className="accent-[#27374D] focus-visible:ring-2 focus-visible:ring-[#27374D]"
                />
                <label
                  htmlFor={`symlink-target-root-${id}`}
                  className="text-xs text-[#27374D] cursor-pointer"
                >
                  메인 페이지 (Root)
                </label>
              </div>
              {Object.values(store.subcanvases || {}).map((sub) => (
                <div key={sub.id} className="flex items-center gap-2">
                  <input
                    id={`symlink-target-${id}-${sub.id}`}
                    type="radio"
                    name="targetPage"
                    value={sub.id}
                    checked={shareTargetPageId === sub.id}
                    onChange={() => setShareTargetPageId(sub.id)}
                    className="accent-[#27374D] focus-visible:ring-2 focus-visible:ring-[#27374D]"
                  />
                  <label
                    htmlFor={`symlink-target-${id}-${sub.id}`}
                    className="text-xs text-[#27374D] cursor-pointer truncate"
                  >
                    {sub.title || '하위 페이지'}
                  </label>
                </div>
              ))}
            </fieldset>

            <DialogFooter className="flex justify-end gap-1.5 pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShareModalOpen(false)}
              >
                취소
              </Button>
              <Button type="submit" variant="primary" size="sm">
                링크 공유
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
