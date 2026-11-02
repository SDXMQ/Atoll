import { useState } from 'react';
import { Plus, FileText, Code2, Eye } from 'lucide-react';
import { useAtollStoreInstance } from '../hooks/useAtollStore';
import { getCurrentViewportCenter } from '../utils/canvasViewport';
import { generateId } from '../utils/id';
import { toast } from 'sonner';

export function MobileFAB() {
  const storeInstance = useAtollStoreInstance();
  const [isOpen, setIsOpen] = useState(false);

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
      subcanvasId: storeInstance.getState().currentSubcanvasId ?? undefined,
    });

    toast.success(`${defaultTitle} 블럭이 생성되었습니다.`);
    setIsOpen(false);
  };

  return (
    <div className="fixed bottom-[88px] right-6 sm:hidden z-[450] flex flex-col items-end gap-3">
      {isOpen && (
        <ul className="flex flex-col gap-2 mb-1 list-none m-0 p-0 animate-in slide-in-from-bottom-4 fade-in duration-200">
          <li>
            <button
              onClick={() => handleAddNode('preview')}
              className="flex items-center justify-center w-10 h-10 rounded-full bg-white border border-[#DDE6ED] shadow-sm text-[#526D82] active:bg-[#DDE6ED]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D]"
              aria-label="프리뷰 추가"
            >
              <Eye className="w-4 h-4" />
            </button>
          </li>
          <li>
            <button
              onClick={() => handleAddNode('code')}
              className="flex items-center justify-center w-10 h-10 rounded-full bg-white border border-[#DDE6ED] shadow-sm text-[#526D82] active:bg-[#DDE6ED]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D]"
              aria-label="코드 추가"
            >
              <Code2 className="w-4 h-4" />
            </button>
          </li>
          <li>
            <button
              onClick={() => handleAddNode('memo')}
              className="flex items-center justify-center w-10 h-10 rounded-full bg-white border border-[#DDE6ED] shadow-sm text-[#526D82] active:bg-[#DDE6ED]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D]"
              aria-label="메모 추가"
            >
              <FileText className="w-4 h-4" />
            </button>
          </li>
        </ul>
      )}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`flex items-center justify-center w-12 h-12 rounded-full shadow-lg transition-transform duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27374D] ${
          isOpen ? 'bg-[#526D82] text-white rotate-45' : 'bg-[#27374D] text-white'
        }`}
        aria-label="노드 추가 메뉴"
      >
        <Plus className="w-6 h-6" />
      </button>
    </div>
  );
}
