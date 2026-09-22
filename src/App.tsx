import { AtollCanvas } from './components/AtollCanvas';
import { QuickCaptureBar } from './components/QuickCaptureBar';
import { BalloonVault } from './components/BalloonVault';
import { Toaster } from 'sonner';

export default function App() {
  return (
    <div className="w-screen h-screen relative overflow-hidden text-white bg-[#09090b] font-sans" data-vaul-drawer-wrapper="">
      <AtollCanvas />
      <QuickCaptureBar />
      <BalloonVault />
      <Toaster theme="dark" position="bottom-left" />
    </div>
  );
}
