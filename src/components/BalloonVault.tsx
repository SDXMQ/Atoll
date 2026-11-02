import { useState, useMemo } from 'react';
import { Drawer } from 'vaul';
import {
  Package2,
  Archive,
  Search,
  RotateCcw,
  Trash2,
  FileText,
  Code2,
  Eye,
  Inbox,
  Image as ImageIcon,
  Video,
  FileUp,
} from 'lucide-react';
import { useAtollStore, useAtollStoreInstance } from '../hooks/useAtollStore';
import { AtollNode } from '../state/types';
import { getCurrentViewportCenter } from '../utils/canvasViewport';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Badge } from './ui/badge';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import { toast } from 'sonner';

export function BalloonVault() {
  const storeState = useAtollStore();
  const storeInstance = useAtollStoreInstance();

  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('all');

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
    toast.success(`'${node.title || '블럭'}'이 캔버스로 복원되었습니다!`);
  };

  const handlePermanentlyDelete = (nodeId: string) => {
    storeInstance.removeFromVault(nodeId);
    toast.success('보관함에서 영구 삭제되었습니다.');
  };

  const getNodeIcon = (type?: string) => {
    switch (type) {
      case 'image':
        return <ImageIcon className="w-3.5 h-3.5 text-[#526D82]" />;
      case 'video':
        return <Video className="w-3.5 h-3.5 text-[#27374D]" />;
      case 'pdf':
        return <FileUp className="w-3.5 h-3.5 text-[#526D82]" />;
      case 'code':
        return <Code2 className="w-3.5 h-3.5 text-[#526D82]" />;
      case 'preview':
        return <Eye className="w-3.5 h-3.5 text-[#9DB2BF]" />;
      default:
        return <FileText className="w-3.5 h-3.5 text-[#27374D]" />;
    }
  };

  return (
    <Drawer.Root direction="bottom" shouldScaleBackground>
      <Drawer.Trigger asChild>
        <button
          aria-label="보관함"
          title="보관함"
          className="fixed bottom-6 right-6 z-[400] px-3 h-9 bg-white hover:bg-[#DDE6ED]/60 rounded-[3px] shadow-xs border border-[#DDE6ED] flex items-center gap-1.5 transition-all duration-150 active:scale-95 text-[#27374D] group select-none hover:border-[#9DB2BF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D]"
        >
          <div className="w-5 h-5 rounded-[2px] bg-[#DDE6ED] flex items-center justify-center text-[#27374D]">
            <Package2 className="w-3 h-3" />
          </div>
          <span className="text-xs font-medium">보관함</span>
          {vaultList.length > 0 && (
            <Badge variant="lime" className="h-4 px-1 font-mono text-[9px] rounded-[2px]">
              {vaultList.length}
            </Badge>
          )}
        </button>
      </Drawer.Trigger>

      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 bg-[#27374D]/30 backdrop-blur-xs z-[500]" />
        <Drawer.Content className="bg-white flex flex-col rounded-t-[4px] h-[50dvh] sm:h-[60vh] max-h-[600px] fixed bottom-0 left-0 right-0 z-[510] outline-none border-t border-[#DDE6ED] shadow-xl">
          {/* Grab Handle */}
          <div className="mx-auto w-10 h-1 rounded-full bg-[#DDE6ED] my-2.5" />

          <div className="px-6 pb-6 flex-1 flex flex-col max-w-4xl mx-auto w-full overflow-hidden">
            {/* Header Title */}
            <div className="flex items-center justify-between gap-4 mb-3">
              <Drawer.Title className="font-semibold text-sm text-[#27374D] flex items-center gap-1.5">
                <Archive className="w-4 h-4 text-[#27374D]" />
                보관함
              </Drawer.Title>

              <Badge variant="outline" className="text-[11px] px-2 py-0.5 rounded-[2px]">
                {vaultList.length}개
              </Badge>
            </div>

            {/* Controls Bar: Search & Filter Tabs */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 mb-3">
              <div className="relative flex-1 max-w-sm shrink-0">
                <label htmlFor="vault-search-input" className="sr-only">
                  보관함 블럭 검색
                </label>
                <Search className="w-3.5 h-3.5 text-[#526D82] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  id="vault-search-input"
                  name="vaultSearch"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="검색..."
                  className="pl-8 h-8 text-xs bg-[#F8FAFC] border-[#DDE6ED] rounded-[2px]"
                />
              </div>

              <Tabs value={activeTab} onValueChange={setActiveTab} className="overflow-x-auto scrollbar-hide">
                <TabsList className="h-9 w-max">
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
                  <div className="w-12 h-12 rounded-[4px] bg-[#F8FAFC] border border-[#DDE6ED] flex items-center justify-center text-[#526D82] mb-3">
                    <Inbox className="w-6 h-6" />
                  </div>
                  <h3 className="text-sm font-semibold text-[#27374D] mb-1">
                    {searchQuery ? '검색 결과가 없습니다' : '보관함이 비어 있습니다'}
                  </h3>
                  <p className="text-xs text-[#526D82] max-w-xs leading-relaxed">
                    {searchQuery
                      ? '다른 검색어로 다시 시도해보세요.'
                      : '블럭의 옵션 메뉴에서 [창고에 보관]을 눌러 보관할 수 있습니다.'}
                  </p>
                </div>
              ) : (
                <ul className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 list-none m-0 p-0">
                  {filteredNodes.map((node) => (
                    <li
                      key={node.id}
                      className="p-3 bg-[#F8FAFC] hover:bg-white rounded-[3px] border border-[#DDE6ED] hover:border-[#9DB2BF] transition-all duration-150 flex flex-col justify-between shadow-2xs hover:shadow-xs"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1 mb-1.5">
                          <div className="flex items-center gap-1">
                            {getNodeIcon(node.type)}
                            <span className="text-[10px] font-mono uppercase text-[#526D82]">
                              {node.type || 'memo'}
                            </span>
                          </div>
                        </div>

                        <h3 className="text-xs font-semibold text-[#27374D] mb-1 line-clamp-1">
                          {node.title || '새 블럭'}
                        </h3>

                        {node.content && (
                          <p className="text-[11px] text-[#526D82] line-clamp-2 leading-relaxed mb-2">
                            {node.content}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-1.5 border-t border-[#DDE6ED] mt-1">
                        <Button
                          variant="primary"
                          size="xs"
                          onClick={() => handleRestore(node)}
                          className="h-6 px-2 text-[10px] rounded-[2px]"
                        >
                          <RotateCcw className="w-3 h-3 mr-1" />
                          복원
                        </Button>

                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => handlePermanentlyDelete(node.id)}
                          title="영구 삭제"
                          aria-label="영구 삭제"
                          className="text-[#526D82] hover:text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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
  );
}
