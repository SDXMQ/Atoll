import { CloudOff, Download } from 'lucide-react';
import {
  cancelPendingSignOut,
  confirmForceSignOut,
  usePendingSignOutModal,
} from '../hooks/useAtollStore';
import { Button } from './ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';

export function CloudSyncDialogs() {
  const pendingSignOut = usePendingSignOutModal();

  return (
    <Dialog
      open={pendingSignOut.open}
      onOpenChange={(open) => {
        if (!open) cancelPendingSignOut();
      }}
    >
      <DialogContent className="max-w-sm bg-white border border-[#DDE6ED] shadow-xl rounded-[4px] p-5">
        <DialogHeader>
          <div className="flex items-center gap-2 mb-1">
            <div className="w-7 h-7 rounded-[3px] bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <CloudOff className="w-4 h-4" />
            </div>
            <DialogTitle className="text-sm font-semibold text-[#27374D]">
              클라우드에 저장되지 않은 내용이 있어요
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs text-[#526D82] leading-relaxed">
            오프라인이거나 네트워크 문제로 클라우드 저장에 실패했습니다. 지금 로그아웃하면 저장되지 않은 로컬 작업물이 사라집니다.
          </DialogDescription>
        </DialogHeader>

        <DialogFooter className="flex flex-col sm:flex-col gap-1.5 pt-2">
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={cancelPendingSignOut}
            className="w-full justify-center"
          >
            취소 (계속 작업하기)
          </Button>
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={() => void confirmForceSignOut(true)}
            className="w-full justify-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            JSON 파일로 백업 후 로그아웃
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void confirmForceSignOut(false)}
            className="w-full justify-center text-rose-600 hover:text-rose-700 hover:bg-rose-50"
          >
            저장하지 않고 강제 로그아웃
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
