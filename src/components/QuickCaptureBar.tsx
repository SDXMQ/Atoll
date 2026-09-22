import { useState, useEffect } from 'react';
import { Command } from 'cmdk';
import { useAtollStoreInstance } from '../hooks/useAtollStore';
import { Sparkles, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'sonner';

interface QuickCaptureBarProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function QuickCaptureBar({ open: controlledOpen, onOpenChange }: QuickCaptureBarProps) {
  const [internalOpen, setInternalOpen] = useState(true);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;

  const setOpen = (newOpen: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof newOpen === 'function' ? newOpen(open) : newOpen;
    if (!isControlled) {
      setInternalOpen(resolved);
    }
    onOpenChange?.(resolved);
  };

  const [inputValue, setInputValue] = useState('');
  const store = useAtollStoreInstance();

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('keydown', down);
    return () => document.removeEventListener('keydown', down);
  }, [open, isControlled]);

  const handleCapture = () => {
    if (!inputValue.trim()) return;
    
    store.addNode({
      id: `node-${Date.now()}`,
      type: 'memo',
      x: window.innerWidth / 2 - 120 + (Math.random() * 40 - 20),
      y: window.innerHeight / 2 - 60 + (Math.random() * 40 - 20),
      width: 240,
      height: 120,
      title: inputValue.trim(),
    });
    
    setInputValue('');
    toast.success(`'${inputValue.trim()}' 카드가 캔버스에 추가되었습니다!`);
  };

  return (
    <>
      {/* Floating Trigger when collapsed */}
      {!open && (
        <motion.button
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          onClick={() => setOpen(true)}
          className="fixed top-6 left-1/2 -translate-x-1/2 z-[200] px-4 py-2 bg-zinc-900/80 hover:bg-zinc-800/90 text-zinc-300 hover:text-white border border-white/10 rounded-full shadow-lg backdrop-blur-md flex items-center gap-2 text-sm transition-all"
        >
          <Sparkles className="w-4 h-4 text-lime-400" />
          <span>아이디어 캡처</span>
          <kbd className="px-1.5 py-0.5 text-xs bg-white/10 rounded text-zinc-400 font-mono">⌘K</kbd>
        </motion.button>
      )}

      {/* Expanded QuickCapture Bar */}
      <AnimatePresence>
        {open && (
          <motion.div 
            initial={{ opacity: 0, scale: 0.95, y: -20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -20 }}
            transition={{ type: "spring", stiffness: 350, damping: 26 }}
            className="fixed top-20 left-1/2 -translate-x-1/2 w-full max-w-lg px-4 z-[300]"
          >
            <Command 
              className="flex flex-col overflow-hidden bg-zinc-900/95 backdrop-blur-2xl border border-white/15 rounded-2xl shadow-2xl ring-1 ring-white/10"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleCapture();
                }
              }}
            >
              <div className="flex items-center px-4 border-b border-white/10">
                <Sparkles className="w-5 h-5 text-lime-400 mr-2 shrink-0 animate-pulse" />
                <Command.Input 
                  autoFocus
                  value={inputValue}
                  onValueChange={setInputValue}
                  placeholder="방금 무슨 생각 났어? (Enter로 추가)"
                  className="flex-1 h-14 bg-transparent outline-none text-white placeholder:text-zinc-500 text-base"
                />
                {inputValue ? (
                  <button 
                    onClick={handleCapture} 
                    className="px-2.5 py-1 text-xs bg-lime-400 text-black font-semibold rounded-md hover:bg-lime-300 transition-colors mr-1"
                  >
                    추가
                  </button>
                ) : null}
                <button 
                  onClick={() => setOpen(false)} 
                  className="p-1.5 rounded-md hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
                  title="닫기 (ESC)"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="px-4 py-2 text-xs text-zinc-500 flex items-center justify-between bg-zinc-950/40">
                <span>Enter를 눌러 캔버스에 즉시 착지</span>
                <span className="font-mono text-zinc-600">ESC 닫기</span>
              </div>
            </Command>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
