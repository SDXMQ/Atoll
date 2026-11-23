import { useState, useEffect } from 'react';
import { AtollCanvas } from './components/AtollCanvas';
import { TopNavbar } from './components/TopNavbar';
import { QuickCaptureBar } from './components/QuickCaptureBar';
import { BalloonVault } from './components/BalloonVault';
import { LandingCapture } from './components/LandingCapture';
import { MobileFAB } from './components/MobileFAB';
import { CloudSyncDialogs } from './components/CloudSyncDialogs';
import { defaultStorageManager, useAtollStoreInstance } from './hooks/useAtollStore';
import { Toaster, toast } from 'sonner';

export default function App() {
  const [showLanding, setShowLanding] = useState(true);
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const storeInstance = useAtollStoreInstance();

  // Global Keyboard Shortcuts (Save: Cmd/Ctrl+S, Undo: Cmd/Ctrl+Z, Redo: Cmd/Ctrl+Shift+Z or Ctrl+Y)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isMac =
        typeof navigator !== 'undefined' &&
        /Mac|iPod|iPhone|iPad/.test(navigator.platform);
      const isCmdOrCtrl = isMac ? e.metaKey : e.ctrlKey;

      // Cmd/Ctrl + S works even when focus is inside an active input/textarea
      if (isCmdOrCtrl && e.key.toLowerCase() === 's') {
        e.preventDefault();
        const activeEl = document.activeElement as HTMLElement | null;
        if (
          activeEl &&
          (activeEl.tagName === 'INPUT' ||
            activeEl.tagName === 'TEXTAREA' ||
            activeEl.isContentEditable)
        ) {
          activeEl.blur();
        }

        // Yield 1 macrotask so React onBlur commit & store subscription complete first
        setTimeout(() => {
          void defaultStorageManager.flushToCloud({ manual: true }).then((res) => {
            if (res.ok) {
              if (res.mode === 'cloud') {
                toast.success('클라우드에 저장되었습니다.');
              } else {
                toast.success('로컬 브라우저에 저장되었습니다.');
              }
            } else if (res.reason === 'offline') {
              toast.warning('오프라인 상태입니다. 로컬에 보관되었으며 연결 시 자동 동기화됩니다.');
            } else if (res.reason === 'conflict') {
              toast.warning('동기화 충돌을 먼저 해결해 주세요.');
            } else if (res.message) {
              toast.error(res.message);
            }
          });
        }, 0);
        return;
      }

      // Do not hijack undo/redo when user is typing in form inputs, textareas, or contentEditable
      const active = document.activeElement;
      const isEditing =
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          (active as HTMLElement).isContentEditable);

      if (isEditing) {
        return;
      }

      if (isCmdOrCtrl && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          e.preventDefault();
          if (storeInstance.redo()) {
            toast.info('다시 실행했습니다.');
          }
        } else {
          e.preventDefault();
          if (storeInstance.undo()) {
            toast.info('작업을 취소했습니다.');
          }
        }
      } else if (isCmdOrCtrl && e.key.toLowerCase() === 'y' && !isMac) {
        e.preventDefault();
        if (storeInstance.redo()) {
          toast.info('다시 실행했습니다.');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [storeInstance]);

  return (
    <div
      className="w-screen h-dvh relative overflow-hidden text-[#27374D] bg-[#F8FAFC] font-sans select-none"
      data-vaul-drawer-wrapper=""
    >
      {/* 2 & 3. Idea Canvas & Subpage View */}
      <TopNavbar
        onOpenQuickCapture={() => setQuickCaptureOpen(true)}
        onOpenLanding={() => setShowLanding(true)}
      />
      <CloudSyncDialogs />
      <AtollCanvas />
      <QuickCaptureBar
        open={quickCaptureOpen}
        onOpenChange={setQuickCaptureOpen}
      />
      <BalloonVault />
      <MobileFAB />

      {/* 1. Initial Thought Capture Landing View */}
      {showLanding && (
        <LandingCapture onDismiss={() => setShowLanding(false)} />
      )}

      {/* 4. Semantic Footer Landmark */}
      <footer className="sr-only">
        <p>Atoll Spatial Idea Canvas — 아이디어 기록 및 공간 구조화 캔버스. Made by natetv07@gmail.com.</p>
      </footer>

      <Toaster
        theme="light"
        position="top-right"
        toastOptions={{
          className:
            '!bg-white !text-[#27374D] !border-[#DDE6ED] !shadow-xl !rounded-[4px] !text-xs',
        }}
      />
    </div>
  );
}
