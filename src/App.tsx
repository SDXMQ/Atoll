import { useState, useEffect } from 'react';
import { AtollCanvas } from './components/AtollCanvas';
import { TopNavbar } from './components/TopNavbar';
import { QuickCaptureBar } from './components/QuickCaptureBar';
import { BalloonVault } from './components/BalloonVault';
import { LandingCapture } from './components/LandingCapture';
import { CloudSyncDialogs } from './components/CloudSyncDialogs';
import {
  defaultStorageManager,
  hasPersistedData,
  useAtollStoreInstance,
} from './hooks/useAtollStore';
import {
  isApplePlatform,
  useMediaQuery,
  usePrefersDarkMode,
} from './hooks/useAccessibilityPrefs';
import { Toaster, toast } from 'sonner';

export default function App() {
  const [showLanding, setShowLanding] = useState(!hasPersistedData);
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [isMiniMapOpen, setIsMiniMapOpen] = useState(false);
  const [isVaultOpen, setIsVaultOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const storeInstance = useAtollStoreInstance();
  const prefersDarkMode = usePrefersDarkMode();
  const isDesktopViewport = useMediaQuery('(min-width: 640px)', true);

  // Global Keyboard Shortcuts (Save: Cmd/Ctrl+S, Undo/Redo, Help: ?)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isMac = isApplePlatform();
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
            } else if (res.message) {
              toast.error(res.message);
            }
          });
        }, 0);
        return;
      }

      // Do not hijack canvas shortcuts when user is typing in form inputs, textareas, or contentEditable
      const active = document.activeElement;
      const isEditing =
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          (active as HTMLElement).isContentEditable);

      if (isEditing) {
        return;
      }

      if (e.key === '?' && !e.metaKey && !e.ctrlKey && !e.altKey && !showLanding && !quickCaptureOpen) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      if (isCmdOrCtrl && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          e.preventDefault();
          storeInstance.redo();
        } else {
          e.preventDefault();
          storeInstance.undo();
        }
      } else if (isCmdOrCtrl && e.key.toLowerCase() === 'y' && !isMac) {
        e.preventDefault();
        storeInstance.redo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [storeInstance, showLanding, quickCaptureOpen]);

  return (
    <>
      <div
        className="w-screen h-dvh relative overflow-hidden text-[var(--ink-primary)] bg-[var(--surface-canvas)] font-sans"
        data-vaul-drawer-wrapper=""
      >
        {/* Background workspace isolated via inert while full-screen LandingCapture modal is open */}
        <div className="w-full h-full" inert={showLanding ? true : undefined}>
          <TopNavbar
            onOpenQuickCapture={() => setQuickCaptureOpen(true)}
            onOpenLanding={() => setShowLanding(true)}
            isMiniMapOpen={isMiniMapOpen}
            onToggleMiniMap={() => setIsMiniMapOpen((prev) => !prev)}
            isVaultOpen={isVaultOpen}
            onToggleVault={() => setIsVaultOpen((prev) => !prev)}
            shortcutsOpen={shortcutsOpen}
            onShortcutsOpenChange={setShortcutsOpen}
          />
          <CloudSyncDialogs />
          <AtollCanvas
            isMiniMapOpen={isMiniMapOpen}
            onMiniMapOpenChange={setIsMiniMapOpen}
            onOpenQuickCapture={() => setQuickCaptureOpen(true)}
          />
          <QuickCaptureBar
            open={quickCaptureOpen}
            onOpenChange={setQuickCaptureOpen}
          />
          <BalloonVault
            open={isVaultOpen}
            onOpenChange={setIsVaultOpen}
          />

          {/* Semantic Footer Landmark */}
          <footer className="sr-only">
            <p>Atoll Spatial Idea Canvas — 아이디어 기록 및 공간 구조화 캔버스. Made by natetv07@gmail.com.</p>
          </footer>
        </div>

        {/* Initial Thought Capture Landing Modal */}
        {showLanding && (
          <LandingCapture onDismiss={() => setShowLanding(false)} />
        )}
      </div>

      <Toaster
        theme={prefersDarkMode ? 'dark' : 'light'}
        position={isDesktopViewport ? 'bottom-center' : 'top-center'}
        offset={isDesktopViewport ? undefined : { top: 68 }}
        mobileOffset={{ top: 68 }}
        visibleToasts={2}
        duration={5000}
        toastOptions={{
          className:
            'glass-surface !bg-[var(--surface-chrome)] !backdrop-blur-md !text-[var(--ink-primary)] !border-[var(--border-subtle)] !shadow-md !rounded-[6px] !text-xs !py-2.5 !px-3.5',
        }}
      />
    </>
  );
}
