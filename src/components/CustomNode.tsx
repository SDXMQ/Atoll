import { Handle, Position } from '@xyflow/react';
import { Lightbulb, Code2, Eye, Archive } from 'lucide-react';
import { useAtollStoreInstance } from '../hooks/useAtollStore';
import { toast } from 'sonner';

export function CustomNode({ id, data }: any) {
  const store = useAtollStoreInstance();

  const getIcon = () => {
    switch (data.type) {
      case 'code':
        return <Code2 className="w-4 h-4 text-cyan-400" />;
      case 'preview':
        return <Eye className="w-4 h-4 text-purple-400" />;
      default:
        return <Lightbulb className="w-4 h-4 text-lime-400" />;
    }
  };

  const handleStash = (e: React.MouseEvent) => {
    e.stopPropagation();
    store.stashToVault(id);
    toast.info('노드가 창고(Vault)에 보관되었습니다.');
  };

  return (
    <div className="group relative min-w-[200px] max-w-[320px] p-4 bg-zinc-900/80 hover:bg-zinc-900/95 border border-white/10 hover:border-lime-400/50 rounded-2xl shadow-2xl backdrop-blur-xl transition-all duration-200">
      {/* 4-way Anchor Ports */}
      <Handle 
        type="target" 
        position={Position.Top} 
        id="top" 
        className="!w-3 !h-3 !bg-lime-400 !border-2 !border-zinc-900 transition-transform group-hover:scale-125" 
      />
      <Handle 
        type="source" 
        position={Position.Right} 
        id="right" 
        className="!w-3 !h-3 !bg-lime-400 !border-2 !border-zinc-900 transition-transform group-hover:scale-125" 
      />
      <Handle 
        type="source" 
        position={Position.Bottom} 
        id="bottom" 
        className="!w-3 !h-3 !bg-lime-400 !border-2 !border-zinc-900 transition-transform group-hover:scale-125" 
      />
      <Handle 
        type="target" 
        position={Position.Left} 
        id="left" 
        className="!w-3 !h-3 !bg-lime-400 !border-2 !border-zinc-900 transition-transform group-hover:scale-125" 
      />

      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-2 pb-2 border-b border-white/5">
        <div className="flex items-center gap-1.5 text-xs text-zinc-400 font-medium">
          {getIcon()}
          <span className="uppercase tracking-wider text-[10px]">{data.type || 'MEMO'}</span>
        </div>
        
        {/* Actions */}
        <button 
          onClick={handleStash}
          title="창고로 보관"
          className="opacity-0 group-hover:opacity-100 p-1 hover:bg-white/10 text-zinc-400 hover:text-lime-400 rounded transition-all"
        >
          <Archive className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Content */}
      <div className="text-white text-sm font-medium leading-snug break-words">
        {data.title || '새로운 아이디어'}
      </div>
    </div>
  );
}
