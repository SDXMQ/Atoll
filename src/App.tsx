import { useState } from 'react';
import { AtollCanvas } from './components/AtollCanvas';
import { TopNavbar } from './components/TopNavbar';
import { QuickCaptureBar } from './components/QuickCaptureBar';
import { BalloonVault } from './components/BalloonVault';
import { Toaster } from 'sonner';

export default function App() {
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(true);

  return (
    <div
      className="w-screen h-screen relative overflow-hidden text-white bg-[#09090b] font-sans"
      data-vaul-drawer-wrapper=""
    >
      <TopNavbar onOpenQuickCapture={() => setQuickCaptureOpen(true)} />
      <AtollCanvas />
      <QuickCaptureBar
        open={quickCaptureOpen}
        onOpenChange={setQuickCaptureOpen}
      />
      <BalloonVault />
      <Toaster
        theme="dark"
        position="bottom-left"
        toastOptions={{
          className:
            '!bg-zinc-900/95 !text-white !border-white/10 !backdrop-blur-xl !shadow-2xl !rounded-xl',
        }}
      />
    </div>
  );
}
