import { useState } from 'react';
import { AtollCanvas } from './components/AtollCanvas';
import { TopNavbar } from './components/TopNavbar';
import { QuickCaptureBar } from './components/QuickCaptureBar';
import { BalloonVault } from './components/BalloonVault';
import { LandingCapture } from './components/LandingCapture';
import { MobileFAB } from './components/MobileFAB';
import { Toaster } from 'sonner';

export default function App() {
  const [showLanding, setShowLanding] = useState(true);
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);

  return (
    <div
      className="w-screen h-dvh relative overflow-hidden text-[#27374D] bg-[#F8FAFC] font-sans select-none"
      data-vaul-drawer-wrapper=""
    >
      {/* 1. Initial Thought Capture Landing View */}
      {showLanding ? (
        <LandingCapture onDismiss={() => setShowLanding(false)} />
      ) : (
        <>
          {/* 2 & 3. Idea Canvas & Subpage View */}
          <TopNavbar
            onOpenQuickCapture={() => setQuickCaptureOpen(true)}
            onOpenLanding={() => setShowLanding(true)}
          />
          <AtollCanvas />
          <QuickCaptureBar
            open={quickCaptureOpen}
            onOpenChange={setQuickCaptureOpen}
          />
          <BalloonVault />
          <MobileFAB />
        </>
      )}

      <Toaster
        theme="light"
        position="top-right"
        toastOptions={{
          className:
            '!bg-white !text-[#27374D] !border-[#DDE6ED] !shadow-xl !rounded-xl !text-xs',
        }}
      />
    </div>
  );
}
