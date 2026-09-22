import { useState, useEffect } from 'react';
import { Command } from 'cmdk';
import { useAtollStoreInstance } from '../hooks/useAtollStore';
import { Sparkles, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'sonner';

export function QuickCaptureBar() {
  const [open, setOpen] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const store = useAtollStoreInstance();

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((open) => !open);
      }
    };

    document.addEventListener('keydown', down);
    return () => document.removeEventListener('keydown', down);
  }, []);

  const handleCapture = () => {
    if (!inputValue.trim()) return;
    
    store.addNode({
      id: `node-${Date.now()}`,
      type: 'memo',
      x: window.innerWidth / 2 - 100,
      y: window.innerHeight / 2 - 50,
      width: 200,
      height: 100,
      title: inputValue,
    });
    
    setInputValue('');
    setOpen(false);
    toast.success('아이디어가 캡처되었습니다.');
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div 
          initial={{ opacity: 0, scale: 0.95, y: -20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: -20 }}
          transition={{ type: "spring", stiffness: 300, damping: 25 }}
          className="fixed top-24 left-1/2 -translate-x-1/2 w-full max-w-lg z-[300]"
        >
          <Command 
            className="flex flex-col overflow-hidden bg-zinc-900/90 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                handleCapture();
              }
            }}
          >
            <div className="flex items-center px-4 border-b border-white/10">
              <Sparkles className="w-5 h-5 text-lime-400 mr-2" />
              <Command.Input 
                autoFocus
                value={inputValue}
                onValueChange={setInputValue}
                placeholder="방금 무슨 생각 났어?"
                className="flex-1 h-14 bg-transparent outline-none text-white placeholder:text-zinc-500 text-lg"
              />
              <button onClick={() => setOpen(false)} className="p-1 rounded-md hover:bg-white/10 text-zinc-400">
                <X className="w-5 h-5" />
              </button>
            </div>
          </Command>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
