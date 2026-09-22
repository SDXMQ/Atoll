import { Drawer } from 'vaul';
import { Package2, Archive } from 'lucide-react';
import { useAtollStore } from '../hooks/useAtollStore';

export function BalloonVault() {
  const storeState = useAtollStore();

  return (
    <Drawer.Root direction="bottom" shouldScaleBackground>
      <Drawer.Trigger asChild>
        <button 
          aria-label="보관함 열기"
          title="보관함 (Vault)"
          className="fixed bottom-8 right-8 z-[400] px-4 h-12 bg-zinc-800/90 hover:bg-zinc-700/90 backdrop-blur-xl rounded-full shadow-2xl border border-white/15 flex items-center gap-2 transition-all hover:scale-105 active:scale-95 text-white"
        >
          <Package2 className="w-5 h-5 text-lime-400" />
          <span className="text-sm font-medium pr-1">창고</span>
        </button>
      </Drawer.Trigger>
      
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 bg-black/40 z-[500]" />
        <Drawer.Content className="bg-zinc-900 flex flex-col rounded-t-[20px] h-[50vh] mt-24 fixed bottom-0 left-0 right-0 z-[510] outline-none border-t border-white/10">
          <div className="p-4 bg-zinc-900 rounded-t-[20px] flex-1">
            <div className="mx-auto w-12 h-1.5 flex-shrink-0 rounded-full bg-zinc-700 mb-8" />
            <div className="max-w-md mx-auto">
              <Drawer.Title className="font-bold text-xl mb-4 text-white flex items-center">
                <Archive className="mr-2 w-5 h-5 text-lime-400" />
                보관함 (Vault)
              </Drawer.Title>
              <Drawer.Description className="text-zinc-400 mb-6">
                여기에 숨겨둔 노드들을 확인하세요.
              </Drawer.Description>
              
              <div className="grid grid-cols-2 gap-4">
                {Object.values(storeState.vault || {}).length === 0 ? (
                  <div className="col-span-2 text-center text-zinc-600 py-8">
                    보관함이 비어있습니다.
                  </div>
                ) : (
                  Object.values(storeState.vault).map(node => (
                    <div key={node.id} className="p-3 bg-zinc-800 rounded-xl border border-white/5">
                      {node.title || 'Untitled Node'}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
