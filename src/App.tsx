import { AtollCanvas } from './components/AtollCanvas';
import { QuickCaptureBar } from './components/QuickCaptureBar';
import { BalloonVault } from './components/BalloonVault';
import { Toaster } from 'sonner';

export default function App() {
  return (
    <div className="w-full h-full text-white bg-black font-sans" vaul-drawer-wrapper="">
      <AtollCanvas />
      <QuickCaptureBar />
      <BalloonVault />
      <Toaster theme="dark" position="bottom-left" />
    </div>
  );
}
