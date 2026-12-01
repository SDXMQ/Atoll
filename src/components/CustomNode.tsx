import { useState, useRef, useEffect, useMemo } from 'react';
import { Handle, Position, NodeProps } from '@xyflow/react';
import { Drawer } from 'vaul';
import {
  FileText,
  Code2,
  Archive,
  MoreHorizontal,
  Play,
  Copy,
  Trash2,
  Check,
  Loader2,
  Image as ImageIcon,
  Video,
  FileUp,
  Link as LinkIcon,
  ExternalLink,
  FolderOpen,
  Share2,
  Unlink,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import {
  defaultStorageManager,
  useAtollStore,
  useAtollStoreInstance,
} from '../hooks/useAtollStore';
import {
  isApplePlatform,
  useMediaQuery,
  usePrefersReducedMotion,
} from '../hooks/useAccessibilityPrefs';
import { AtollNode, PortPosition } from '../state/types';
import { areRectsDocked, reflowDockedCluster, Rect } from '../math/docking';
import { getGlobalFlowInstance, setActiveResizingNodeId } from '../utils/canvasViewport';
import { isOversizedDataUrl } from '../storage/contentHash';
import { generateId } from '../utils/id';
import { getSafeYoutubeEmbedUrl, sanitizeHttpUrl } from '../utils/url';
import { runCodeSandbox, ExecutionResult } from '../sandbox/runner';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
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
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from './ui/dropdown-menu';
import { toast } from 'sonner';

const MIN_NODE_WIDTH = 200;
const MAX_NODE_WIDTH = 1200;
const MIN_NODE_HEIGHT = 84;
const MAX_NODE_HEIGHT = 1400;
const EXPANDED_NODE_WIDTH = 560;

function measureDomNodeSize(
  nodeId: string,
  fallbackW: number,
  fallbackH: number,
  cardEl?: HTMLElement | null
): { width: number; height: number } {
  if (typeof document !== 'undefined') {
    const wrapper =
      (cardEl?.closest('.react-flow__node') as HTMLElement | null) ||
      (document.querySelector(`.react-flow__node[data-id="${nodeId}"]`) as HTMLElement | null);
    const targetEl = (wrapper?.querySelector('.group') as HTMLElement | null) || cardEl || wrapper;
    if (targetEl && (targetEl.offsetWidth > 0 || targetEl.offsetHeight > 0)) {
      return {
        width: targetEl.offsetWidth || fallbackW,
        height: targetEl.offsetHeight || fallbackH,
      };
    }
  }
  return { width: fallbackW, height: fallbackH };
}

function collectActiveNodeRects(
  allNodes: Record<string, AtollNode>,
  subcanvasId: string | null | undefined
): Record<string, Rect> {
  const rects: Record<string, Rect> = {};
  const targetSub = subcanvasId ?? null;
  for (const n of Object.values(allNodes)) {
    if ((n.subcanvasId ?? null) !== targetSub) continue;
    const size = measureDomNodeSize(n.id, n.width || (n.type === 'code' ? 280 : 260), n.height || 140);
    rects[n.id] = {
      x: n.x || 0,
      y: n.y || 0,
      width: size.width,
      height: size.height,
    };
  }
  return rects;
}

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

function getNodeTypeLabel(type?: string): string {
  switch (type) {
    case 'image':
      return '이미지';
    case 'video':
      return '영상';
    case 'pdf':
      return '문서';
    case 'code':
      return '코드';
    default:
      return '메모';
  }
}

export function CustomNode({ id, data, selected }: NodeProps) {
  const store = useAtollStore();
  const storeInstance = useAtollStoreInstance();
  const isDesktopViewport = useMediaQuery('(min-width: 640px)', true);
  const prefersReducedMotion = usePrefersReducedMotion();
  const altKeyLabel = useMemo(() => (isApplePlatform() ? '⌥' : 'Alt'), []);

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
  const codeTextareaRef = useRef<HTMLTextAreaElement>(null);

  // Live box resize preview state
  const [liveSize, setLiveSize] = useState<{ width: number; minHeight: number | null } | null>(null);
  const resizeCleanupRef = useRef<(() => void) | null>(null);

  // Click timing debounce ref (단일 클릭 편집 vs 더블클릭 세부페이지 이동 분기)
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Mouse movement tracking for distinguishing still double-click (subpage) vs drag (disconnect)
  const mouseStartPos = useRef<{ x: number; y: number } | null>(null);
  const hasMovedDuringClick = useRef<boolean>(false);

  // Media URL edit state
  const [isEditingMedia, setIsEditingMedia] = useState(false);
  const [mediaUrl, setMediaUrl] = useState(effectiveMediaUrl);
  const mediaInputRef = useRef<HTMLInputElement>(null);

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
    if (isEditingContent && isDesktopViewport && contentTextareaRef.current) {
      contentTextareaRef.current.focus();
      const len = contentTextareaRef.current.value.length;
      contentTextareaRef.current.setSelectionRange(len, len);
    }
  }, [isEditingContent, isDesktopViewport]);

  useEffect(() => {
    if (isEditingMedia && mediaInputRef.current) {
      mediaInputRef.current.focus();
      mediaInputRef.current.select();
    }
  }, [isEditingMedia]);

  useEffect(() => {
    defaultStorageManager.setNodeEditing(
      id,
      isEditingTitle || isEditingContent || isEditingMedia
    );
    return () => {
      defaultStorageManager.setNodeEditing(id, false);
    };
  }, [id, isEditingTitle, isEditingContent, isEditingMedia]);

  useEffect(() => {
    return () => {
      if (clickTimerRef.current) {
        clearTimeout(clickTimerRef.current);
      }
      resizeCleanupRef.current?.();
    };
  }, []);

  const customWidth =
    typeof nodeData.metadata?.customWidth === 'number' ? nodeData.metadata.customWidth : null;
  const customMinHeight =
    typeof nodeData.metadata?.customMinHeight === 'number'
      ? nodeData.metadata.customMinHeight
      : null;
  const boxWidth = liveSize
    ? liveSize.width
    : customWidth !== null
      ? Math.min(MAX_NODE_WIDTH, Math.max(MIN_NODE_WIDTH, customWidth))
      : undefined;
  const boxMinHeight = liveSize
    ? (liveSize.minHeight ?? undefined)
    : customMinHeight !== null
      ? Math.min(MAX_NODE_HEIGHT, Math.max(MIN_NODE_HEIGHT, customMinHeight))
      : undefined;
  const isExpanded =
    Boolean(nodeData.metadata?.isExpanded) || (boxWidth !== undefined && boxWidth >= 480);

  // Auto-grow memo textarea with content without scrolling lock
  useEffect(() => {
    if (!isEditingContent || !isDesktopViewport) return;
    const el = contentTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(68, el.scrollHeight)}px`;
  }, [isEditingContent, isDesktopViewport, content, boxWidth, boxMinHeight]);

  // Auto-grow code sandbox textarea up to sensible viewport cap
  useEffect(() => {
    if (nodeData.type !== 'code') return;
    const el = codeTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const cap = boxMinHeight ? Math.max(420, boxMinHeight - 160) : 420;
    el.style.height = `${Math.min(Math.max(84, el.scrollHeight), cap)}px`;
  }, [nodeData.type, content, boxWidth, boxMinHeight]);

  const syncAcrossSymbolicLinks = (updater: (node: AtollNode) => AtollNode) => {
    storeInstance.batch(() => {
      const latestNodes = storeInstance.getState().nodes;
      const currentSelf = latestNodes[id] ?? nodeData;
      const rootTargetId = currentSelf.isSymbolicLink
        ? (currentSelf.symbolicTargetId || id)
        : id;

      storeInstance.addNode(
        updater({
          ...currentSelf,
          id,
          subcanvasId: currentSelf.subcanvasId ?? null,
        })
      );

      if (currentSelf.isSymbolicLink && currentSelf.symbolicTargetId) {
        const target = latestNodes[currentSelf.symbolicTargetId];
        if (target) {
          storeInstance.addNode(
            updater({
              ...target,
              subcanvasId: target.subcanvasId ?? null,
            })
          );
        }
      }

      for (const other of Object.values(latestNodes)) {
        if (other.id !== id && other.isSymbolicLink && other.symbolicTargetId === rootTargetId) {
          storeInstance.addNode(
            updater({
              ...other,
              subcanvasId: other.subcanvasId ?? null,
            })
          );
        }
      }
    });
  };

  const saveTitle = (overrideTitle?: string) => {
    setIsEditingTitle(false);
    const targetTitle = overrideTitle !== undefined ? overrideTitle : title;
    const trimmed = targetTitle.trim();
    const persistedTitle = nodeData.isSymbolicLink
      ? effectiveTitle
      : (store.nodes[id]?.title ?? nodeData.title ?? '');
    if (trimmed !== persistedTitle) {
      const newTitle = trimmed || '제목 없는 블럭';
      const rootTargetId = nodeData.isSymbolicLink ? (nodeData.symbolicTargetId || id) : id;

      syncAcrossSymbolicLinks((node) => ({
        ...node,
        title: newTitle,
      }));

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
    }
  };

  const handleTitleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;

    // Alt + Tab: 본문으로 빠른 이동 (단독 Tab은 표준 포커스 이동 유지 — HIG Full Keyboard Access)
    if (e.key === 'Tab' && e.altKey) {
      e.preventDefault();
      saveTitle();
      setIsEditingTitle(false);
      if (!nodeData.type || nodeData.type === 'memo') {
        setIsEditingContent(true);
      }
      return;
    }

    // 단독 Enter: 저장 후 편집 종료
    if (e.key === 'Enter') {
      e.preventDefault();
      saveTitle();
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setTitle(effectiveTitle);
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
      return;
    }

    // Alt + Tab: 제목으로 빠른 이동 (단독 Tab은 표준 포커스 이동 유지)
    if (e.key === 'Tab' && e.altKey) {
      e.preventDefault();
      saveContent(content);
      setIsEditingContent(false);
      setIsEditingTitle(true);
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setContent(effectiveContent);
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

    // 더블클릭 후 움직였으면(드래그) 떼어내기 동작이므로 세부메뉴(하위 페이지) 진입 차단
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
      target.closest('.react-flow__handle') ||
      target.closest('[data-resize-handle]')
    ) {
      return;
    }

    // 안 움직인 제자리 더블클릭일 때만 세부페이지(하위 페이지) 진입
    e.stopPropagation();
    handleEnterSubpage(e);
  };

  const saveContent = (newContent: string) => {
    setContent(newContent);
    const persistedContent = nodeData.isSymbolicLink
      ? effectiveContent
      : (store.nodes[id]?.content ?? effectiveContent);
    if (newContent === persistedContent) return;
    syncAcrossSymbolicLinks((node) => ({
      ...node,
      content: newContent,
    }));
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
    syncAcrossSymbolicLinks((node) => ({
      ...node,
      content: trimmedUrl,
      metadata: {
        ...node.metadata,
        mediaUrl: trimmedUrl,
      },
    }));
  };

  const cancelMediaEdit = () => {
    setMediaUrl(effectiveMediaUrl);
    setIsEditingMedia(false);
  };

  const handleMediaInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      saveMediaUrl();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelMediaEdit();
    }
  };

  // Unified 4-Way Directional Docked Creation (Click = Snap Block, Drag = Wire)
  const pointerDownPos = useRef<{ x: number; y: number } | null>(null);

  const handleAnchorPointerDown = (e: React.MouseEvent) => {
    pointerDownPos.current = { x: e.clientX, y: e.clientY };
  };

  const handleSnapCreateDocked = (direction: PortPosition) => {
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
    const newBlockHeight = 84;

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
  };

  const handleAnchorClick = (direction: PortPosition, e: React.MouseEvent) => {
    e.stopPropagation();
    if (pointerDownPos.current) {
      const dx = Math.abs(e.clientX - pointerDownPos.current.x);
      const dy = Math.abs(e.clientY - pointerDownPos.current.y);
      if (dx > 4 || dy > 4) {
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
  };

  // Cross-page Symbolic Link distribution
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
    toast.success(`'${destName}'에 심볼릭 링크를 공유했습니다.`);
  };

  // Enter or Create Nested Subpage for this block
  const handleEnterSubpage = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const subcanvases = store.subcanvases || {};
    const rootTargetId = nodeData.isSymbolicLink ? (nodeData.symbolicTargetId || id) : id;
    const rootTarget = rootTargetId !== id ? store.nodes[rootTargetId] : null;

    let linkedSubId =
      (nodeData.metadata?.childSubcanvasId as string | undefined) ||
      (rootTarget?.metadata?.childSubcanvasId as string | undefined);

    if (!linkedSubId || !subcanvases[linkedSubId]) {
      const candidateSubIds = [
        nodeData.metadata?.childSubcanvasId as string | undefined,
        rootTarget?.metadata?.childSubcanvasId as string | undefined,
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
    } else {
      const subTitle = effectiveTitle || nodeData.title || '하위 페이지';
      const createdId = storeInstance.createSubcanvas(
        subTitle,
        store.currentSubcanvasId ?? null
      );

      storeInstance.addNode({
        ...nodeData,
        id,
        subcanvasId: nodeData.subcanvasId ?? null,
        metadata: {
          ...nodeData.metadata,
          childSubcanvasId: createdId,
        },
      });

      if (nodeData.isSymbolicLink && rootTarget) {
        storeInstance.addNode({
          ...rootTarget,
          subcanvasId: rootTarget.subcanvasId ?? null,
          metadata: {
            ...rootTarget.metadata,
            childSubcanvasId: createdId,
          },
        });
      }

      storeInstance.enterSubcanvas(createdId);
    }
  };

  const handleRunCode = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (isRunning) return;

    saveContent(content);
    setIsRunning(true);
    try {
      const res = await runCodeSandbox(content, { timeoutMs: 3000 });
      setRunResult(res);
      if (!res.success) {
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
    toast.info('블럭을 보관함에 넣었습니다.', {
      action: {
        label: '실행 취소',
        onClick: () => {
          storeInstance.undo();
        },
      },
    });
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
  };

  const handleChangeType = (newType: AtollNode['type']) => {
    setIsEditingMedia(false);
    storeInstance.addNode({
      ...nodeData,
      id,
      type: newType,
    });
  };

  const handleToggleExpand = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const latestNodes = storeInstance.getState().nodes;
    const currentSelf = latestNodes[id] ?? nodeData;
    const currSize = measureDomNodeSize(
      id,
      currentSelf.width || (currentSelf.type === 'code' ? 280 : 260),
      currentSelf.height || 140,
      cardRef.current
    );

    const nextMeta: Record<string, unknown> = { ...(currentSelf.metadata ?? {}) };
    let targetWidth: number;

    if (!isExpanded) {
      targetWidth = Math.min(
        MAX_NODE_WIDTH,
        Math.max(EXPANDED_NODE_WIDTH, Math.round(currSize.width) + 240)
      );
      if (customWidth !== null) {
        nextMeta.prevCustomWidth = customWidth;
      } else {
        delete nextMeta.prevCustomWidth;
      }
      if (customMinHeight !== null) {
        nextMeta.prevCustomMinHeight = customMinHeight;
      } else {
        delete nextMeta.prevCustomMinHeight;
      }
      nextMeta.customWidth = targetWidth;
      nextMeta.isExpanded = true;
    } else {
      const prevW =
        typeof currentSelf.metadata?.prevCustomWidth === 'number'
          ? currentSelf.metadata.prevCustomWidth
          : undefined;
      const prevMinH =
        typeof currentSelf.metadata?.prevCustomMinHeight === 'number'
          ? currentSelf.metadata.prevCustomMinHeight
          : undefined;
      targetWidth = prevW ?? (currentSelf.type === 'code' ? 280 : 260);
      nextMeta.isExpanded = false;
      if (prevW !== undefined) {
        nextMeta.customWidth = prevW;
      } else {
        delete nextMeta.customWidth;
      }
      if (prevMinH !== undefined) {
        nextMeta.customMinHeight = prevMinH;
      } else {
        delete nextMeta.customMinHeight;
      }
      delete nextMeta.prevCustomWidth;
      delete nextMeta.prevCustomMinHeight;
    }

    storeInstance.addNode({
      ...currentSelf,
      id,
      width: targetWidth,
      subcanvasId: currentSelf.subcanvasId ?? null,
      metadata: nextMeta,
    });
  };

  const handleResizeHandleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const currentSelf = storeInstance.getState().nodes[id] ?? nodeData;
    const nextMeta: Record<string, unknown> = { ...(currentSelf.metadata ?? {}) };
    delete nextMeta.customWidth;
    delete nextMeta.customMinHeight;
    delete nextMeta.prevCustomWidth;
    delete nextMeta.prevCustomMinHeight;
    nextMeta.isExpanded = false;

    storeInstance.addNode({
      ...currentSelf,
      id,
      width: currentSelf.type === 'code' ? 280 : 260,
      subcanvasId: currentSelf.subcanvasId ?? null,
      metadata: nextMeta,
    });
  };

  const handleResizePointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    resizeCleanupRef.current?.();

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const latestAllNodes = storeInstance.getState().nodes;
    const currentSelf = latestAllNodes[id] ?? nodeData;

    const startSize = measureDomNodeSize(
      id,
      currentSelf.width || (currentSelf.type === 'code' ? 280 : 260),
      currentSelf.height || 140,
      cardRef.current
    );
    const startW = startSize.width;
    const startH = startSize.height;

    const startRects = collectActiveNodeRects(latestAllNodes, currentSelf.subcanvasId);
    startRects[id] = {
      x: currentSelf.x || 0,
      y: currentSelf.y || 0,
      width: startW,
      height: startH,
    };

    // Protect entire docked cluster from incoming snapshots during live resize
    const clusterIds = new Set<string>([id]);
    const queue = [id];
    const allStartIds = Object.keys(startRects);
    while (queue.length > 0) {
      const currId = queue.shift()!;
      for (const otherId of allStartIds) {
        if (!clusterIds.has(otherId) && areRectsDocked(startRects[currId], startRects[otherId], 6)) {
          clusterIds.add(otherId);
          queue.push(otherId);
        }
      }
    }
    defaultStorageManager.setDraggingNodes(Array.from(clusterIds));
    setActiveResizingNodeId(id);

    const zoom = getGlobalFlowInstance()?.getViewport().zoom || 1;
    let latestW = startW;
    let latestMinH = startH;
    let rafId = 0;

    const applyLiveReflow = () => {
      const flow = getGlobalFlowInstance();
      if (!flow) return;
      const measured = measureDomNodeSize(id, latestW, latestMinH, cardRef.current);
      const actualW = Math.max(latestW, measured.width === startW ? latestW : measured.width);
      const actualH = Math.max(latestMinH, measured.height === startH ? latestMinH : measured.height);
      const moved = reflowDockedCluster(
        id,
        startRects,
        {
          x: startRects[id].x,
          y: startRects[id].y,
          width: actualW,
          height: actualH,
        },
        6
      );

      flow.setNodes((nds) =>
        nds.map((n) => {
          if (moved[n.id]) {
            return { ...n, position: moved[n.id] };
          }
          if (n.id !== id && startRects[n.id]) {
            return { ...n, position: { x: startRects[n.id].x, y: startRects[n.id].y } };
          }
          return n;
        })
      );
    };

    const onPointerMove = (ev: PointerEvent) => {
      latestW = Math.round(
        Math.min(MAX_NODE_WIDTH, Math.max(MIN_NODE_WIDTH, startW + (ev.clientX - startClientX) / zoom))
      );
      latestMinH = Math.round(
        Math.min(MAX_NODE_HEIGHT, Math.max(MIN_NODE_HEIGHT, startH + (ev.clientY - startClientY) / zoom))
      );
      setLiveSize({ width: latestW, minHeight: latestMinH });

      if (typeof requestAnimationFrame === 'function') {
        if (!rafId) {
          rafId = requestAnimationFrame(() => {
            rafId = 0;
            applyLiveReflow();
          });
        }
      } else {
        applyLiveReflow();
      }
    };

    const cleanup = () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
      }
      if (rafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      resizeCleanupRef.current = null;
    };

    const onPointerUp = () => {
      cleanup();

      const finalW = latestW;
      const domH = cardRef.current?.offsetHeight || 0;
      const finalH = domH > 0 ? Math.max(latestMinH, domH) : latestMinH;

      const moved = reflowDockedCluster(
        id,
        startRects,
        {
          x: startRects[id].x,
          y: startRects[id].y,
          width: finalW,
          height: finalH,
        },
        6
      );

      storeInstance.batch(() => {
        const latestNodes = storeInstance.getState().nodes;
        const latestSelf = latestNodes[id] ?? currentSelf;
        storeInstance.addNode({
          ...latestSelf,
          id,
          width: finalW,
          height: finalH,
          subcanvasId: latestSelf.subcanvasId ?? null,
          metadata: {
            ...latestSelf.metadata,
            customWidth: finalW,
            customMinHeight: latestMinH,
            isExpanded: finalW >= 480,
          },
        });

        for (const [neighborId, pos] of Object.entries(moved)) {
          const neighbor = latestNodes[neighborId];
          if (neighbor) {
            storeInstance.addNode({
              ...neighbor,
              x: pos.x,
              y: pos.y,
              subcanvasId: neighbor.subcanvasId ?? null,
            });
          }
        }
      });

      setLiveSize(null);
      setActiveResizingNodeId(null);
      defaultStorageManager.setDraggingNodes([]);
      if (typeof window !== 'undefined') {
        (window as any).__atoll_last_drag_time = Date.now();
      }
    };

    resizeCleanupRef.current = () => {
      cleanup();
      setLiveSize(null);
      setActiveResizingNodeId(null);
      defaultStorageManager.setDraggingNodes([]);
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
    }
  };

  const getNodeIcon = () => {
    switch (nodeData.type) {
      case 'image':
        return <ImageIcon className="w-3.5 h-3.5 text-[var(--ink-secondary)]" aria-hidden="true" />;
      case 'video':
        return <Video className="w-3.5 h-3.5 text-[var(--ink-primary)]" aria-hidden="true" />;
      case 'pdf':
        return <FileUp className="w-3.5 h-3.5 text-[var(--ink-secondary)]" aria-hidden="true" />;
      case 'code':
        return <Code2 className="w-3.5 h-3.5 text-[var(--ink-secondary)]" aria-hidden="true" />;
      default:
        return <FileText className="w-3.5 h-3.5 text-[var(--ink-primary)]" aria-hidden="true" />;
    }
  };

  const safeYoutubeUrl = useMemo(() => getSafeYoutubeEmbedUrl(mediaUrl), [mediaUrl]);
  const safePdfUrl = useMemo(() => sanitizeHttpUrl(mediaUrl), [mediaUrl]);

  const isPlainMemo =
    (!nodeData.type || nodeData.type === 'memo') && !nodeData.isSymbolicLink;

  const currentType = nodeData.type || 'memo';

  const unlinkButton = isDocked ? (
    <button
      type="button"
      onClick={handleSeparateSnap}
      title={`스냅 해제 (또는 ${altKeyLabel} + 드래그)`}
      aria-label="스냅 해제"
      className="hit-target-expand w-7 h-7 rounded-[3px] inline-flex items-center justify-center hover:bg-[var(--danger-soft)] text-[var(--ink-secondary)] hover:text-[var(--danger-ink)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
    >
      <Unlink className="w-3.5 h-3.5" aria-hidden="true" />
    </button>
  ) : null;

  const expandButton = (
    <button
      type="button"
      onClick={handleToggleExpand}
      title={isExpanded ? '원래 크기로 축소' : '박스 확대'}
      aria-label={isExpanded ? '박스 원래 크기로 축소' : '박스 확대'}
      className="hit-target-expand w-7 h-7 rounded-[3px] inline-flex items-center justify-center hover:bg-[var(--surface-hover)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
    >
      {isExpanded ? (
        <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
      ) : (
        <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
      )}
    </button>
  );

  const nodeOptionsMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="hit-target-expand w-7 h-7 rounded-[3px] inline-flex items-center justify-center hover:bg-[var(--surface-hover)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          title="옵션 더보기"
          aria-label="블럭 옵션 더보기"
        >
          <MoreHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel>블럭 관리</DropdownMenuLabel>
        <DropdownMenuItem onClick={handleEnterSubpage}>
          <FolderOpen className="w-3.5 h-3.5 mr-1 text-[var(--ink-primary)]" aria-hidden="true" />
          하위 페이지 열기
        </DropdownMenuItem>
        <DropdownMenuItem onClick={handleCreateSymbolicLink}>
          <LinkIcon className="w-3.5 h-3.5 mr-1 text-[var(--ink-primary)]" aria-hidden="true" />
          심볼릭 링크 복사
        </DropdownMenuItem>
        <DropdownMenuItem onClick={handleSendSymbolicLinkToPage}>
          <Share2 className="w-3.5 h-3.5 mr-1 text-[var(--ink-secondary)]" aria-hidden="true" />
          다른 페이지로 링크 공유
        </DropdownMenuItem>
        <DropdownMenuItem onClick={handleDuplicate}>
          <Copy className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
          독립 복제
        </DropdownMenuItem>
        <DropdownMenuItem onClick={handleStash}>
          <Archive className="w-3.5 h-3.5 mr-1 text-[var(--ink-secondary)]" aria-hidden="true" />
          보관함에 넣기
        </DropdownMenuItem>
        <DropdownMenuItem onClick={handleDisconnectAll}>
          <Unlink className="w-3.5 h-3.5 mr-1 text-[var(--warning-ink)]" aria-hidden="true" />
          연결선 모두 끊기
        </DropdownMenuItem>

        <DropdownMenuSeparator />
        <DropdownMenuLabel>규격 변경</DropdownMenuLabel>
        <div className="grid grid-cols-5 gap-1 px-1.5 py-1">
          {[
            { type: 'memo' as const, label: '텍스트 메모', Icon: FileText },
            { type: 'image' as const, label: '이미지 블럭', Icon: ImageIcon },
            { type: 'video' as const, label: '영상 블럭', Icon: Video },
            { type: 'pdf' as const, label: '문서 블럭', Icon: FileUp },
            { type: 'code' as const, label: 'JS 코드 샌드박스', Icon: Code2 },
          ].map(({ type, label, Icon }) => (
            <DropdownMenuItem
              key={type}
              onClick={() => handleChangeType(type)}
              title={label}
              aria-label={label}
              className={`justify-center p-1.5 h-8 rounded-[4px] ${
                currentType === type
                  ? 'bg-[var(--accent-bg)] text-[var(--accent-fg)] focus:bg-[var(--accent-bg)] focus:text-[var(--accent-fg)]'
                  : 'text-[var(--ink-secondary)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
            </DropdownMenuItem>
          ))}
        </div>

        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={handleDelete}
          className="text-[var(--danger-ink)] focus:bg-[var(--danger-soft)] focus:text-[var(--danger-ink)]"
        >
          <Trash2 className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
          블럭 삭제
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const widthClass =
    boxWidth !== undefined
      ? ''
      : nodeData.type === 'code'
        ? 'w-[280px]'
        : 'min-w-[220px] max-w-[340px]';

  const cardStyle: React.CSSProperties | undefined =
    boxWidth !== undefined || boxMinHeight !== undefined
      ? {
          ...(boxWidth !== undefined ? { width: `${boxWidth}px` } : {}),
          ...(boxMinHeight !== undefined ? { minHeight: `${boxMinHeight}px` } : {}),
        }
      : undefined;

  return (
    <div
      ref={cardRef}
      style={cardStyle}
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
      className={`group relative flex flex-col ${widthClass} p-3.5 bg-[var(--surface-elevated)] border rounded-[4px] shadow-2xs hover:shadow-xs transition-[border-color,box-shadow] duration-150 select-none ${
        selected
          ? 'border-[var(--accent-bg)] ring-2 ring-[var(--accent-soft)]'
          : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
      }`}
    >
      {/* 4-Way Circular Hover Snap/Wire Anchors (Expanded pointer/touch hit region) */}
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
        aria-label="상단 스냅 생성 또는 노드 연결"
        className={`hit-target-expand !w-3.5 !h-3.5 !top-0 !left-1/2 !-translate-x-1/2 !-translate-y-1/2 !transform !rounded-full !bg-[var(--accent-bg)] hover:!bg-[var(--accent-hover)] !border-2 !border-[var(--surface-elevated)] shadow-md hover:shadow-lg ${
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
        aria-label="우측 스냅 생성 또는 노드 연결"
        className={`hit-target-expand !w-3.5 !h-3.5 !top-1/2 !right-0 !left-auto !translate-x-1/2 !-translate-y-1/2 !transform !rounded-full !bg-[var(--accent-bg)] hover:!bg-[var(--accent-hover)] !border-2 !border-[var(--surface-elevated)] shadow-md hover:shadow-lg ${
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
        aria-label="하단 스냅 생성 또는 노드 연결"
        className={`hit-target-expand !w-3.5 !h-3.5 !bottom-0 !top-auto !left-1/2 !-translate-x-1/2 !translate-y-1/2 !transform !rounded-full !bg-[var(--accent-bg)] hover:!bg-[var(--accent-hover)] !border-2 !border-[var(--surface-elevated)] shadow-md hover:shadow-lg ${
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
        aria-label="좌측 스냅 생성 또는 노드 연결"
        className={`hit-target-expand !w-3.5 !h-3.5 !top-1/2 !left-0 !-translate-x-1/2 !-translate-y-1/2 !transform !rounded-full !bg-[var(--accent-bg)] hover:!bg-[var(--accent-hover)] !border-2 !border-[var(--surface-elevated)] shadow-md hover:shadow-lg ${
          selected ? '!opacity-100' : 'opacity-0 group-hover:opacity-100'
        } hover:scale-125 transition-all duration-200 ease-out cursor-pointer z-30`}
      />

      {/* Header Bar */}
      {isPlainMemo ? (
        !isEditingTitle && (
          <div
            className={`absolute top-1.5 right-1.5 z-10 flex items-center gap-0.5 rounded-[4px] bg-[var(--surface-elevated)] transition-opacity duration-150 ${
              selected
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100 has-[[data-state=open]]:opacity-100'
            }`}
          >
            {unlinkButton}
            {expandButton}
            {nodeOptionsMenu}
          </div>
        )
      ) : (
        <div className="flex items-center justify-between gap-2 mb-2 pb-2 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-1.5 flex-wrap">
            {getNodeIcon()}
            <span className="text-[11px] font-medium text-[var(--ink-secondary)]">
              {getNodeTypeLabel(nodeData.type)}
            </span>

            {nodeData.isSymbolicLink && (
              <Badge variant="cyan" className="text-[11px] px-1.5 py-0 gap-0.5">
                <LinkIcon className="w-3 h-3" aria-hidden="true" />
                <span>심볼릭 링크</span>
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-0.5">
            {isDocked && (
              <span
                className={`transition-opacity duration-150 ${
                  selected
                    ? 'opacity-100'
                    : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                }`}
              >
                {unlinkButton}
              </span>
            )}
            <span
              className={`transition-opacity duration-150 ${
                selected || isExpanded
                  ? 'opacity-100'
                  : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
              }`}
            >
              {expandButton}
            </span>
            {nodeOptionsMenu}
          </div>
        </div>
      )}

      {/* Editable Title */}
      <div
        className={`mb-2 ${
          isPlainMemo && !isEditingTitle ? (isDocked ? 'pr-24' : 'pr-16') : ''
        }`}
      >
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
              className="nodrag nopan w-full bg-[var(--surface-canvas)] border border-[var(--focus-ring)] rounded-[3px] px-2 py-1 text-xs text-[var(--ink-primary)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] font-medium cursor-text"
            />
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                saveTitle();
              }}
              className="hit-target-expand w-7 h-7 rounded-[3px] bg-[var(--accent-bg)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] inline-flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              title="저장 (Enter)"
              aria-label="제목 저장"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <h2
            tabIndex={0}
            role="button"
            aria-label={`제목 편집: ${effectiveTitle || '새로운 아이디어'}`}
            onClick={handleTitleClick}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                setIsEditingTitle(true);
              }
            }}
            title="클릭 또는 Enter로 제목 수정 (더블클릭: 하위 페이지)"
            className="nodrag text-[var(--ink-primary)] text-xs font-semibold leading-snug break-words whitespace-pre-wrap cursor-text hover:text-[var(--accent-ink)] transition-colors select-text rounded-[2px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            {effectiveTitle || '새로운 아이디어'}
          </h2>
        )}
      </div>

      {/* Media: Image Block */}
      {nodeData.type === 'image' && (
        <div className="mt-2 space-y-1.5 flex-1 flex flex-col">
          {mediaUrl ? (
            <div
              className={`rounded-[3px] overflow-hidden border border-[var(--border-subtle)] bg-[var(--surface-canvas)] ${
                boxMinHeight !== undefined ? 'flex-1 flex items-center justify-center' : ''
              }`}
            >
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
                className="w-full h-auto block"
                onError={() => {
                  toast.error('이미지를 불러오지 못했습니다.');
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
                ref={mediaInputRef}
                id={`node-image-url-${id}`}
                name="imageMediaUrl"
                type="url"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                onKeyDown={handleMediaInputKeyDown}
                placeholder="https:// 이미지 URL 입력..."
                className="nodrag nopan w-full text-xs p-1.5 bg-[var(--surface-canvas)] text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] border border-[var(--border-subtle)] rounded-[3px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              />
              <button
                type="button"
                onClick={saveMediaUrl}
                className="px-2 min-h-7 rounded-[3px] bg-[var(--accent-bg)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium cursor-pointer shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                저장
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIsEditingMedia(true)}
              className="text-[11px] text-[var(--accent-ink)] hover:underline block cursor-pointer py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-[2px]"
            >
              {mediaUrl ? 'URL 수정' : '+ 이미지 URL 추가'}
            </button>
          )}
        </div>
      )}

      {/* Media: Video Block */}
      {nodeData.type === 'video' && (
        <div className="mt-2 space-y-1.5">
          {safeYoutubeUrl ? (
            <div className="rounded-[3px] overflow-hidden border border-[var(--border-subtle)] aspect-video w-full">
              <iframe
                src={safeYoutubeUrl}
                title={effectiveTitle || '영상'}
                className="w-full h-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          ) : (
            <div className="p-3 bg-[var(--surface-canvas)] rounded-[3px] border border-[var(--border-subtle)] text-center">
              <Video className="w-4 h-4 mx-auto text-[var(--ink-secondary)] mb-1" aria-hidden="true" />
              <div className="text-[11px] text-[var(--ink-secondary)] break-all">
                {mediaUrl ? '유효한 YouTube 링크를 입력해 주세요.' : '영상 링크 없음'}
              </div>
            </div>
          )}

          {isEditingMedia ? (
            <div className="flex items-center gap-1">
              <label htmlFor={`node-video-url-${id}`} className="sr-only">
                영상 URL 입력
              </label>
              <input
                ref={mediaInputRef}
                id={`node-video-url-${id}`}
                name="videoMediaUrl"
                type="url"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                onKeyDown={handleMediaInputKeyDown}
                placeholder="https://youtube.com/..."
                className="nodrag nopan w-full text-xs p-1.5 bg-[var(--surface-canvas)] text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] border border-[var(--border-subtle)] rounded-[3px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              />
              <button
                type="button"
                onClick={saveMediaUrl}
                className="px-2 min-h-7 rounded-[3px] bg-[var(--accent-bg)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium cursor-pointer shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                저장
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIsEditingMedia(true)}
              className="text-[11px] text-[var(--accent-ink)] hover:underline block cursor-pointer py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-[2px]"
            >
              {mediaUrl ? 'URL 수정' : '+ 영상 URL 추가'}
            </button>
          )}
        </div>
      )}

      {/* Media: PDF / Document Block */}
      {nodeData.type === 'pdf' && (
        <div className="mt-2 space-y-1.5">
          <div className="p-2.5 bg-[var(--surface-canvas)] rounded-[3px] border border-[var(--border-subtle)] space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <FileUp className="w-3.5 h-3.5 text-[var(--ink-primary)]" aria-hidden="true" />
                <span className="text-xs font-medium text-[var(--ink-primary)]">
                  문서
                </span>
              </div>
              {safePdfUrl ? (
                <a
                  href={safePdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-[var(--accent-ink)] hover:underline flex items-center gap-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-[2px]"
                >
                  열기 <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              ) : mediaUrl ? (
                <span className="text-[11px] text-[var(--danger-ink)]">유효하지 않은 링크</span>
              ) : null}
            </div>
            <p className="nodrag select-text text-[11px] text-[var(--ink-secondary)] line-clamp-2 break-all">
              {content || mediaUrl || '문서 링크를 입력해 주세요.'}
            </p>
          </div>

          {isEditingMedia ? (
            <div className="flex items-center gap-1">
              <label htmlFor={`node-pdf-url-${id}`} className="sr-only">
                문서 URL 입력
              </label>
              <input
                ref={mediaInputRef}
                id={`node-pdf-url-${id}`}
                name="pdfMediaUrl"
                type="url"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                onKeyDown={handleMediaInputKeyDown}
                placeholder="https:// 문서/PDF URL 입력..."
                className="nodrag nopan w-full text-xs p-1.5 bg-[var(--surface-canvas)] text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] border border-[var(--border-subtle)] rounded-[3px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              />
              <button
                type="button"
                onClick={saveMediaUrl}
                className="px-2 min-h-7 rounded-[3px] bg-[var(--accent-bg)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium cursor-pointer shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                저장
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIsEditingMedia(true)}
              className="text-[11px] text-[var(--accent-ink)] hover:underline block cursor-pointer py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-[2px]"
            >
              {mediaUrl ? 'URL 수정' : '+ 문서 URL 추가'}
            </button>
          )}
        </div>
      )}

      {/* Code Block: Auto-growing Sandbox with Wheel Scroll & Dynamic Snap Reflow */}
      {nodeData.type === 'code' && (
        <div className="mt-2 space-y-2 flex-1 flex flex-col">
          <label htmlFor={`node-code-${id}`} className="sr-only">
            자바스크립트 코드 편집
          </label>
          <textarea
            ref={codeTextareaRef}
            id={`node-code-${id}`}
            name="codeContent"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            onBlur={() => saveContent(content)}
            placeholder="JS 코드 입력..."
            className="nodrag nopan nowheel w-full min-h-[84px] p-2 text-xs font-mono bg-[var(--surface-canvas)] text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] border border-[var(--border-subtle)] rounded-[3px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus:border-[var(--focus-ring)] resize-none overflow-y-auto"
            spellCheck={false}
          />

          <div className="flex items-center justify-between min-h-7">
            <Button
              type="button"
              variant="primary"
              size="xs"
              onClick={handleRunCode}
              disabled={isRunning}
              className="rounded-[3px]"
            >
              {isRunning ? (
                <Loader2 className="w-3 h-3 animate-spin mr-1" aria-hidden="true" />
              ) : (
                <Play className="w-3 h-3 mr-1 fill-current" aria-hidden="true" />
              )}
              {isRunning ? '실행 중' : '실행'}
            </Button>

            {runResult && (
              <Badge
                variant={runResult.success ? 'default' : 'destructive'}
                className="text-[11px] font-mono rounded-[3px]"
              >
                {runResult.success ? `✓ ${runResult.executionTimeMs}ms` : '오류'}
              </Badge>
            )}
          </div>

          <div className="nodrag nopan nowheel select-text p-2 rounded-[3px] bg-[var(--surface-canvas)] border border-[var(--border-subtle)] text-[11px] font-mono min-h-[60px] max-h-[240px] overflow-y-auto space-y-1 text-[var(--ink-secondary)]">
            {!runResult ? (
              <div className="text-[var(--ink-secondary)] italic">실행 결과가 여기에 표시됩니다...</div>
            ) : (
              <>
                {runResult.logs && runResult.logs.length > 0 && (
                  <div className="space-y-0.5 border-b border-[var(--border-subtle)] pb-1">
                    {runResult.logs.map((log, idx) => (
                      <div key={idx} className="text-[var(--ink-secondary)] whitespace-pre-wrap break-all">
                        {log}
                      </div>
                    ))}
                  </div>
                )}
                {runResult.output !== undefined && (
                  <div className="text-[var(--ink-primary)] font-semibold whitespace-pre-wrap break-all">
                    =&gt; {formatSandboxOutput(runResult.output)}
                  </div>
                )}
                {runResult.error && (
                  <div className="text-[var(--danger-ink)] whitespace-pre-wrap break-all">{runResult.error}</div>
                )}
                {runResult.success &&
                  (!runResult.logs || runResult.logs.length === 0) &&
                  runResult.output === undefined && (
                    <div className="text-[var(--ink-secondary)]">=&gt; undefined</div>
                  )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Standard Text Note Block */}
      {(!nodeData.type || nodeData.type === 'memo') && (
        <div className="mt-1 flex-1 flex flex-col">
          {/* Desktop inline editing mode */}
          {isEditingContent && isDesktopViewport ? (
            <div className="relative">
              <label htmlFor={`node-content-${id}`} className="sr-only">
                메모 본문 편집
              </label>
              <textarea
                ref={contentTextareaRef}
                id={`node-content-${id}`}
                name="memoContent"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                onKeyDown={handleContentKeyDown}
                onBlur={() => {
                  saveContent(content);
                  setIsEditingContent(false);
                }}
                rows={3}
                placeholder="메모를 입력해 주세요... (Enter: 줄바꿈, Ctrl/⌘+Enter: 저장)"
                className="nodrag nopan nowheel w-full p-2 pr-9 pb-8 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] bg-[var(--surface-canvas)] border border-[var(--border-subtle)] rounded-[3px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus:border-[var(--focus-ring)] resize-none overflow-hidden cursor-text"
              />
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  saveContent(content);
                  setIsEditingContent(false);
                }}
                className="hit-target-expand absolute bottom-2 right-2 w-6 h-6 rounded-full bg-[var(--accent-bg)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] flex items-center justify-center shadow-2xs transition-transform active:scale-90 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                title="저장 완료 (Ctrl/⌘+Enter)"
                aria-label="메모 저장 완료"
              >
                <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <p
              tabIndex={0}
              role="button"
              aria-label={content ? '메모 본문 편집' : '메모 본문 입력'}
              onClick={handleContentClick}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsEditingContent(true);
                }
              }}
              title="클릭 또는 Enter로 메모 수정 (더블클릭: 하위 페이지)"
              className="nodrag select-text text-[var(--ink-secondary)] text-xs leading-relaxed break-words whitespace-pre-wrap cursor-text hover:text-[var(--ink-primary)] transition-colors min-h-[1.5rem] rounded-[2px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              {content || (
                <span className="text-[var(--ink-secondary)] italic">메모 입력...</span>
              )}
            </p>
          )}

          {/* Mobile bottom sheet (Drawer) editing mode */}
          {isEditingContent && !isDesktopViewport && (() => {
            const persistedTitle = nodeData.isSymbolicLink
              ? effectiveTitle
              : (store.nodes[id]?.title ?? nodeData.title ?? '');
            const persistedContent = nodeData.isSymbolicLink
              ? effectiveContent
              : (store.nodes[id]?.content ?? effectiveContent);
            const commitMobileEdit = () => {
              if (title.trim() !== persistedTitle || content !== persistedContent) {
                storeInstance.batch(() => {
                  saveTitle(title);
                  saveContent(content);
                });
              }
              setIsEditingContent(false);
            };
            return (
              <Drawer.Root
                open={isEditingContent}
                shouldScaleBackground={!prefersReducedMotion}
                onOpenChange={(open) => {
                  if (!open) {
                    commitMobileEdit();
                  }
                }}
              >
                <Drawer.Portal>
                  <Drawer.Overlay className="fixed inset-0 bg-[var(--surface-scrim)] backdrop-blur-xs z-[500]" />
                  <Drawer.Content
                    onPointerDownOutside={(e) => {
                      if ((e.target as HTMLElement | null)?.closest('[data-sonner-toaster], [data-sonner-toast]')) {
                        e.preventDefault();
                      }
                    }}
                    onInteractOutside={(e) => {
                      if ((e.target as HTMLElement | null)?.closest('[data-sonner-toaster], [data-sonner-toast]')) {
                        e.preventDefault();
                      }
                    }}
                    className="bg-[var(--surface-elevated)] text-[var(--ink-primary)] flex flex-col rounded-t-2xl fixed bottom-0 left-0 right-0 z-[510] max-h-[85dvh] h-[65dvh] outline-none border-t border-[var(--border-subtle)] shadow-2xl"
                  >
                    <div className="mx-auto w-10 h-1 rounded-full bg-[var(--border-strong)] my-2.5 shrink-0" />

                    <div className="px-4 pb-[max(1rem,env(safe-area-inset-bottom))] flex-1 flex flex-col w-full overflow-hidden">
                      <div className="flex items-center justify-between gap-3 mb-2.5 shrink-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <div className="w-6 h-6 rounded-[4px] bg-[var(--surface-chip)] flex items-center justify-center text-[var(--ink-primary)] shrink-0">
                            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                          </div>
                          <Drawer.Title className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                            메모 편집
                          </Drawer.Title>
                          <Drawer.Description className="sr-only">
                            모바일 화면에서 메모 제목과 본문을 편집합니다.
                          </Drawer.Description>
                        </div>

                        <button
                          type="button"
                          onClick={commitMobileEdit}
                          className="w-9 h-9 rounded-full bg-[var(--accent-bg)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] flex items-center justify-center shadow-sm active:scale-90 transition-transform shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                          title="작성 완료"
                          aria-label="작성 완료"
                        >
                          <Check className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="mb-2.5 shrink-0">
                        <label htmlFor={`node-mobile-title-${id}`} className="sr-only">
                          모바일 메모 제목 편집
                        </label>
                        <input
                          id={`node-mobile-title-${id}`}
                          name="mobileMemoTitle"
                          type="text"
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          placeholder="제목을 입력해 주세요..."
                          className="w-full min-h-9 px-3 py-1.5 text-sm font-semibold text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] bg-[var(--surface-canvas)] border border-[var(--border-subtle)] rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus:border-[var(--focus-ring)]"
                        />
                      </div>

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
                        }}
                        placeholder="어떤 생각이든 자유롭게 적어보세요... (Enter로 줄바꿈)"
                        className="flex-1 w-full p-3 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] bg-[var(--surface-canvas)] border border-[var(--border-subtle)] rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus:border-[var(--focus-ring)] resize-none leading-relaxed"
                      />
                    </div>
                  </Drawer.Content>
                </Drawer.Portal>
              </Drawer.Root>
            );
          })()}
        </div>
      )}

      {/* Semantic Form Modal for Symbolic Link Cross-Page Sharing */}
      <Dialog open={shareModalOpen} onOpenChange={setShareModalOpen}>
        <DialogContent
          onClick={(e) => e.stopPropagation()}
          className="max-w-xs p-5"
        >
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">
              다른 페이지로 심볼릭 링크 공유
            </DialogTitle>
            <DialogDescription className="sr-only">
              공유할 블럭 이름과 목적지 페이지를 선택해 심볼릭 링크를 생성합니다.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleConfirmSendSymbolicLink} className="space-y-3 mt-1">
            <div className="space-y-1">
              <label
                htmlFor={`symlink-title-${id}`}
                className="block text-xs font-medium text-[var(--ink-primary)]"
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
                className="w-full min-h-9 px-2.5 text-xs text-[var(--ink-primary)] bg-[var(--surface-canvas)] border border-[var(--border-subtle)] rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              />
            </div>

            <fieldset className="border border-[var(--border-subtle)] rounded-[4px] p-2.5 space-y-2 max-h-40 overflow-y-auto">
              <legend className="px-1 text-xs font-medium text-[var(--ink-secondary)]">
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
                  className="accent-[var(--accent-bg)] focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                />
                <label
                  htmlFor={`symlink-target-root-${id}`}
                  className="text-xs text-[var(--ink-primary)] cursor-pointer"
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
                    className="accent-[var(--accent-bg)] focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                  />
                  <label
                    htmlFor={`symlink-target-${id}-${sub.id}`}
                    className="text-xs text-[var(--ink-primary)] cursor-pointer truncate"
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

      {/* Bottom-Right Drag-to-Resize Handle */}
      <button
        type="button"
        data-resize-handle="true"
        onPointerDown={handleResizePointerDown}
        onDoubleClick={handleResizeHandleDoubleClick}
        onClick={(e) => e.stopPropagation()}
        title="드래그하여 크기 조절 (더블클릭: 기본 크기)"
        aria-label="박스 크기 조절"
        className={`nodrag nopan absolute bottom-0.5 right-0.5 w-4 h-4 flex items-end justify-end p-0.5 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-nwse-resize z-20 transition-opacity duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-[2px] ${
          selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
        }`}
      >
        <svg
          width="10"
          height="10"
          viewBox="0 0 10 10"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M9 1L1 9M9 5L5 9"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </div>
  );
}
