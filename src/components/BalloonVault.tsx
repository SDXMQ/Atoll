import { useState, useMemo, useRef } from 'react';
import { Drawer } from 'vaul';
import {
  Package2,
  Archive,
  Search,
  RotateCcw,
  Trash2,
  FileText,
  Code2,
  Inbox,
  Image as ImageIcon,
  Video,
  FileUp,
  X,
  AlertTriangle,
} from 'lucide-react';
import { useAtollStore, useAtollStoreInstance } from '../hooks/useAtollStore';
import { usePrefersReducedMotion } from '../hooks/useAccessibilityPrefs';
import { AtollNode } from '../state/types';
import { getCurrentViewportCenter } from '../utils/canvasViewport';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Badge } from './ui/badge';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { toast } from 'sonner';

export interface BalloonVaultProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

function getTypeLabel(type?: string): string {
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

export function BalloonVault({
  open: controlledOpen,
  onOpenChange,
}: BalloonVaultProps = {}) {
  const storeState = useAtollStore();
  const storeInstance = useAtollStoreInstance();
  const prefersReducedMotion = usePrefersReducedMotion();

  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = (next: boolean) => {
    if (!isControlled) {
      setInternalOpen(next);
    }
    onOpenChange?.(next);
  };

  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('all');
  const [pendingDeleteNode, setPendingDeleteNode] = useState<AtollNode | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const vaultList: AtollNode[] = Array.isArray(storeState.vault)
    ? storeState.vault
    : Object.values(storeState.vault || {});

  const filteredNodes = useMemo(() => {
    return vaultList.filter((node) => {
      const matchesSearch =
        (node.title || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (node.content || '').toLowerCase().includes(searchQuery.toLowerCase());

      const matchesTab =
        activeTab === 'all' ||
        (activeTab === 'memo' && (node.type === 'memo' || !node.type)) ||
        (activeTab === 'image' && node.type === 'image') ||
        (activeTab === 'video' && node.type === 'video') ||
        (activeTab === 'pdf' && node.type === 'pdf') ||
        (activeTab === 'code' && node.type === 'code');

      return matchesSearch && matchesTab;
    });
  }, [vaultList, searchQuery, activeTab]);

  const handleRestore = (node: AtollNode) => {
    const { x, y } = getCurrentViewportCenter(20);
    storeInstance.restoreFromVault(node.id, { x, y });
    toast.success('블럭을 캔버스로 복원했습니다.');
  };

  const handleConfirmDelete = () => {
    if (!pendingDeleteNode) return;
    const targetId = pendingDeleteNode.id;
    setPendingDeleteNode(null);
    storeInstance.removeFromVault(targetId);
    toast.success('보관함에서 삭제되었습니다.', {
      action: {
        label: '실행 취소',
        onClick: () => {
          storeInstance.undo();
        },
      },
    });
  };

  const getNodeIcon = (type?: string) => {
    switch (type) {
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

  return (
    <>
      <Drawer.Root
        open={open}
        onOpenChange={setOpen}
        direction="bottom"
        shouldScaleBackground={!prefersReducedMotion}
      >
        {/* Only render fallback trigger if rendered standalone outside App/TopNavbar */}
        {!isControlled && (
          <Drawer.Trigger asChild>
            <button
              type="button"
              aria-label="보관함"
              title="보관함"
              className="fixed top-[calc(max(0.75rem,env(safe-area-inset-top))+3.5rem)] right-[max(0.75rem,env(safe-area-inset-right))] z-[400] px-3 h-9 bg-[var(--surface-elevated)] hover:bg-[var(--surface-hover)] rounded-[6px] shadow-xs border border-[var(--border-subtle)] flex items-center gap-1.5 transition-all duration-150 active:scale-95 text-[var(--ink-primary)] select-none hover:border-[var(--border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] cursor-pointer"
            >
              <Package2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="text-xs font-medium">보관함</span>
              {vaultList.length > 0 && (
                <Badge variant="default" className="px-1.5 py-0 font-mono text-[11px] rounded-[3px]">
                  {vaultList.length}
                </Badge>
              )}
            </button>
          </Drawer.Trigger>
        )}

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
            className="bg-[var(--surface-elevated)] text-[var(--ink-primary)] flex flex-col rounded-t-xl h-[55dvh] sm:h-[60vh] max-h-[600px] fixed bottom-0 left-0 right-0 z-[510] outline-none border-t border-[var(--border-subtle)] shadow-xl"
          >
            {/* Grab Handle */}
            <div className="mx-auto w-10 h-1 rounded-full bg-[var(--border-strong)] my-2.5 shrink-0" />

            <div className="px-5 sm:px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] flex-1 flex flex-col max-w-4xl mx-auto w-full overflow-hidden">
              {/* Header Title */}
              <div className="flex items-center justify-between gap-4 mb-3">
                <Drawer.Title className="font-semibold text-sm text-[var(--ink-primary)] flex items-center gap-1.5">
                  <Archive className="w-4 h-4 text-[var(--ink-primary)]" aria-hidden="true" />
                  보관함
                </Drawer.Title>
                <Drawer.Description className="sr-only">
                  보관된 아이디어 블럭을 검색, 필터링, 복원하거나 삭제할 수 있습니다.
                </Drawer.Description>

                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-[11px] px-2 py-0.5 rounded-[3px]">
                    {vaultList.length}개
                  </Badge>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="보관함 닫기"
                    title="닫기"
                    className="hit-target-expand w-7 h-7 rounded-[4px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Controls Bar: Search with Clear Button & Filter Tabs */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 mb-3">
                <div className="relative flex-1 max-w-sm shrink-0">
                  <label htmlFor="vault-search-input" className="sr-only">
                    보관함 블럭 검색
                  </label>
                  <Search
                    className="w-3.5 h-3.5 text-[var(--ink-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <Input
                    ref={searchInputRef}
                    id="vault-search-input"
                    name="vaultSearch"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="보관함 검색..."
                    className="pl-8 pr-8 min-h-9 text-xs bg-[var(--surface-canvas)]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        searchInputRef.current?.focus();
                      }}
                      aria-label="검색어 지우기"
                      title="검색어 지우기"
                      className="hit-target-expand absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full inline-flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <Tabs value={activeTab} onValueChange={setActiveTab} className="overflow-x-auto scrollbar-hide">
                  <TabsList className="min-h-9 w-max">
                    <TabsTrigger value="all">전체</TabsTrigger>
                    <TabsTrigger value="memo">메모</TabsTrigger>
                    <TabsTrigger value="code">코드</TabsTrigger>
                    <TabsTrigger value="image">이미지</TabsTrigger>
                    <TabsTrigger value="video">영상</TabsTrigger>
                    <TabsTrigger value="pdf">문서</TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>

              {/* Vault Item Grid */}
              <div className="flex-1 overflow-y-auto pr-1">
                {filteredNodes.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center py-12">
                    <div className="w-12 h-12 rounded-[6px] bg-[var(--surface-canvas)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--ink-secondary)] mb-3">
                      <Inbox className="w-6 h-6" aria-hidden="true" />
                    </div>
                    <h3 className="text-sm font-semibold text-[var(--ink-primary)] mb-1">
                      {searchQuery ? '검색 결과가 없습니다' : '보관함이 비어 있습니다'}
                    </h3>
                    <p className="text-xs text-[var(--ink-secondary)] max-w-xs leading-relaxed">
                      {searchQuery
                        ? '다른 검색어로 다시 시도해 보세요.'
                        : '블럭의 옵션 메뉴에서 [보관함에 넣기]를 눌러 보관할 수 있습니다.'}
                    </p>
                  </div>
                ) : (
                  <ul className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 list-none m-0 p-0">
                    {filteredNodes.map((node) => (
                      <li
                        key={node.id}
                        className="p-3 bg-[var(--surface-canvas)] hover:bg-[var(--surface-elevated)] rounded-[4px] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] transition-all duration-150 flex flex-col justify-between shadow-2xs hover:shadow-xs"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1 mb-1.5">
                            <div className="flex items-center gap-1.5">
                              {getNodeIcon(node.type)}
                              <span className="text-[11px] font-medium text-[var(--ink-secondary)]">
                                {getTypeLabel(node.type)}
                              </span>
                            </div>
                          </div>

                          <h3 className="select-text text-xs font-semibold text-[var(--ink-primary)] mb-1 line-clamp-1">
                            {node.title || '새 블럭'}
                          </h3>

                          {node.content && (
                            <p className="select-text text-xs text-[var(--ink-secondary)] line-clamp-2 leading-relaxed mb-2">
                              {node.content}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)] mt-1">
                          <Button
                            type="button"
                            variant="primary"
                            size="xs"
                            onClick={() => handleRestore(node)}
                            className="text-xs rounded-[3px]"
                          >
                            <RotateCcw className="w-3 h-3 mr-1" aria-hidden="true" />
                            복원
                          </Button>

                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => setPendingDeleteNode(node)}
                            title="영구 삭제"
                            aria-label={`'${node.title || '새 블럭'}' 영구 삭제`}
                            className="text-[var(--ink-secondary)] hover:text-[var(--danger-ink)] hover:bg-[var(--danger-soft)]"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>

      {/* Permanent Delete Confirmation Dialog (HIG Modality & Cognitive Accessibility) */}
      <Dialog
        open={pendingDeleteNode !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setPendingDeleteNode(null);
        }}
      >
        <DialogContent className="max-w-xs p-5 z-[600]">
          <DialogHeader>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-7 h-7 rounded-[4px] bg-[var(--danger-soft)] text-[var(--danger-ink)] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" aria-hidden="true" />
              </div>
              <DialogTitle className="text-sm font-semibold">
                보관함에서 영구 삭제할까요?
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs leading-relaxed">
              {`'${pendingDeleteNode?.title || '새 블럭'}' 블럭을 보관함에서 제거합니다. 삭제 직후 토스트의 실행 취소 또는 단축키로 되돌릴 수 있습니다.`}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="flex justify-end gap-1.5 pt-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setPendingDeleteNode(null)}
            >
              취소
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={handleConfirmDelete}
            >
              영구 삭제
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
