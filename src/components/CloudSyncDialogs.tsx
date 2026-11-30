import { AlertTriangle, CloudOff, Download, GitMerge, UploadCloud } from 'lucide-react';
import {
  cancelPendingSignOut,
  confirmForceSignOut,
  resolveCloudConflict,
  setConflictModalOpen,
  useCloudSyncState,
  useConflictModalOpen,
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
  const cloudSync = useCloudSyncState();
  const conflictModalOpen = useConflictModalOpen();
  const pendingSignOut = usePendingSignOutModal();

  const hasActiveConflict = cloudSync.status === 'conflict' && cloudSync.conflict !== null;
  const serverRevision = cloudSync.conflict?.serverDoc.revision ?? 0;

  return (
    <>
      {/* Non-disruptive floating banner when a background conflict is detected */}
      {hasActiveConflict && !conflictModalOpen && (
        <div
          role="status"
          aria-live="polite"
          className="glass-surface fixed top-[calc(max(0.75rem,env(safe-area-inset-top))+3.5rem)] left-1/2 -translate-x-1/2 z-[450] flex items-center gap-3 px-3.5 py-2 rounded-[6px] bg-[var(--warning-soft)] border border-[var(--warning-border)] shadow-lg backdrop-blur-md text-xs text-[var(--ink-primary)] max-w-[92vw]"
        >
          <AlertTriangle className="w-4 h-4 text-[var(--warning-ink)] shrink-0" aria-hidden="true" />
          <span className="truncate">
            다른 기기에서 수정된 최신 내용(버전 #{serverRevision})이 감지되었습니다.
          </span>
          <Button
            type="button"
            variant="primary"
            size="xs"
            onClick={() => setConflictModalOpen(true)}
            className="shrink-0"
          >
            충돌 해결하기
          </Button>
        </div>
      )}

      {/* Multi-device Revision Conflict Resolution Modal */}
      <Dialog
        open={hasActiveConflict && conflictModalOpen}
        onOpenChange={(open) => setConflictModalOpen(open)}
      >
        <DialogContent className="max-w-md p-5">
          <DialogHeader>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-7 h-7 rounded-[4px] bg-[var(--warning-soft)] text-[var(--warning-ink)] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" aria-hidden="true" />
              </div>
              <DialogTitle className="text-sm font-semibold">
                다중 기기 동기화 충돌 감지 (버전 #{serverRevision})
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs leading-relaxed">
              다른 기기에서 먼저 저장된 최신 버전이 있습니다. 작업 중인 현재 내용을 잃지 않도록 원하는 처리 방식을 선택해 주세요.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 my-1">
            <button
              type="button"
              onClick={() => void resolveCloudConflict('portal-merge')}
              className="w-full text-left p-3 rounded-[5px] border border-[var(--accent-bg)] bg-[var(--accent-soft)] hover:bg-[var(--surface-hover)] transition-colors flex items-start gap-2.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              <GitMerge className="w-4 h-4 text-[var(--accent-ink)] mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <div className="text-xs font-semibold text-[var(--ink-primary)]">
                  안전 병합 (추천)
                </div>
                <p className="text-xs text-[var(--ink-secondary)] mt-0.5 leading-snug">
                  클라우드 최신본을 불러오면서, 현재 기기에서 변경된 블럭만 추출해 ‘동기화 충돌 백업’ 포털 섬으로 안전하게 보관합니다.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => void resolveCloudConflict('download-and-accept-cloud')}
              className="w-full text-left p-3 rounded-[5px] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-hover)] transition-colors flex items-start gap-2.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              <Download className="w-4 h-4 text-[var(--ink-secondary)] mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <div className="text-xs font-semibold text-[var(--ink-primary)]">
                  JSON 백업 다운로드 후 클라우드 최신본 불러오기
                </div>
                <p className="text-xs text-[var(--ink-secondary)] mt-0.5 leading-snug">
                  현재 화면을 내 PC에 JSON 파일로 먼저 저장한 뒤, 클라우드의 최신 상태로 전환합니다.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => void resolveCloudConflict('force-overwrite')}
              className="w-full text-left p-3 rounded-[5px] border border-[var(--danger-border)] bg-[var(--danger-soft)] hover:opacity-90 transition-opacity flex items-start gap-2.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              <UploadCloud className="w-4 h-4 text-[var(--danger-ink)] mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <div className="text-xs font-semibold text-[var(--danger-ink)]">
                  내 현재 화면으로 클라우드 강제 덮어쓰기
                </div>
                <p className="text-xs text-[var(--danger-ink)] mt-0.5 leading-snug">
                  다른 기기에서 저장된 최신 변경사항을 덮어쓰고 현재 화면을 기준으로 클라우드를 갱신합니다.
                </p>
              </div>
            </button>
          </div>

          <DialogFooter className="pt-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setConflictModalOpen(false)}
            >
              나중에 결정
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Offline / Unsynced Sign-out Protection Dialog */}
      <Dialog
        open={pendingSignOut.open}
        onOpenChange={(open) => {
          if (!open) cancelPendingSignOut();
        }}
      >
        <DialogContent className="max-w-sm p-5">
          <DialogHeader>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-7 h-7 rounded-[4px] bg-[var(--warning-soft)] text-[var(--warning-ink)] flex items-center justify-center shrink-0">
                <CloudOff className="w-4 h-4" aria-hidden="true" />
              </div>
              <DialogTitle className="text-sm font-semibold">
                클라우드에 저장되지 않은 내용이 있어요
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs leading-relaxed">
              {pendingSignOut.reason === 'conflict'
                ? '다중 기기 충돌 상태여서 변경사항이 클라우드에 반영되지 않았습니다. 지금 로그아웃하면 미저장 작업물이 사라집니다.'
                : '오프라인이거나 네트워크 문제로 클라우드 저장에 실패했습니다. 지금 로그아웃하면 저장되지 않은 로컬 작업물이 사라집니다.'}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="flex flex-col sm:flex-col gap-1.5 pt-2 sm:space-x-0">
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
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              JSON 파일로 백업 후 로그아웃
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => void confirmForceSignOut(false)}
              className="w-full justify-center"
            >
              저장하지 않고 강제 로그아웃
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
