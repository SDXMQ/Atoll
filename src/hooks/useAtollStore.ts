import { useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { AtollStore } from '../state/store';
import { AtollState } from '../state/types';
import { defaultLocalStorageAdapter } from '../storage/localStorageAdapter';
import {
  CloudSyncStateSnapshot,
  ConflictResolveStrategy,
  SaveStatus,
  defaultStorageManager,
} from '../storage/storageManager';
import { defaultFirestoreWorkspaceAdapter } from '../storage/firestoreAdapter';
import { downloadStateBackupJson } from '../storage/portalMerger';
import { isFirebaseConfigured } from '../firebase/config';
import {
  AuthStateSnapshot,
  AuthUserInfo,
  getCachedIdToken,
  refreshIdTokenIfNeeded,
  signInWithGoogle,
  signOutFirebase,
  subscribeAuthState,
} from '../firebase/auth';

// Attempt synchronous hydration from browser cache on module load (0ms L1 restore)
const initialPayload = defaultLocalStorageAdapter.loadStateSync();
export const hasPersistedData = initialPayload !== null;

// Global singleton instance for the app
export const globalStore = new AtollStore(initialPayload?.state);

// Configure Write-Behind L1/L2 pipeline on defaultStorageManager
defaultStorageManager.configureCloudSync({
  immediateLocalSync: true,
  cloudAdapter: isFirebaseConfigured ? defaultFirestoreWorkspaceAdapter : null,
  cloudDebounceMs: 3000,
  cloudMaxWaitMs: 30000,
  getIdToken: getCachedIdToken,
  refreshIdTokenIfNeeded: () => refreshIdTokenIfNeeded(),
});

// Cached snapshots for React 19 useSyncExternalStore stability
let cachedSnapshot: AtollState = globalStore.getState();
let cachedCloudSnapshot: CloudSyncStateSnapshot = defaultStorageManager.getCloudSyncState();
let cachedAuthSnapshot: AuthStateSnapshot = {
  user: null,
  loading: isFirebaseConfigured,
  isConfigured: isFirebaseConfigured,
};

defaultStorageManager.subscribeCloudState((nextSnapshot) => {
  cachedCloudSnapshot = nextSnapshot;
});

// Listen to all changes in globalStore and schedule auto-save
globalStore.subscribe((state) => {
  cachedSnapshot = state;
  defaultStorageManager.scheduleSave(state);
});

// Pending UI modal states (outside React tree so TopNavbar, LandingCapture & App share state)
export interface PendingSignOutPromptState {
  open: boolean;
  reason?: 'offline' | 'error' | 'conflict';
}

let pendingSignOutState: PendingSignOutPromptState = { open: false };
let conflictModalOpenState = false;
const uiPromptListeners = new Set<() => void>();
const authListeners = new Set<() => void>();

function notifyUiPromptListeners(): void {
  for (const listener of uiPromptListeners) {
    listener();
  }
}

function setPendingSignOutState(next: PendingSignOutPromptState): void {
  pendingSignOutState = next;
  notifyUiPromptListeners();
}

export function setConflictModalOpen(open: boolean): void {
  conflictModalOpenState = open;
  notifyUiPromptListeners();
}

function applyHydratedCloudState(nextState: AtollState): void {
  globalStore.hydrate(nextState);
  globalStore.clearHistory();
  cachedSnapshot = globalStore.getState();
}

function resetLocalWorkspaceState(): void {
  globalStore.resetToDefault();
  globalStore.clearHistory();
  cachedSnapshot = globalStore.getState();
}

// Subscribe to Firebase Auth ID token/session changes once in browser runtime
let lastProcessedUid: string | null = null;
let isAuthSubscriptionBootstrapped = false;

function ensureAuthSubscription(): void {
  if (isAuthSubscriptionBootstrapped || typeof window === 'undefined') {
    return;
  }
  isAuthSubscriptionBootstrapped = true;

  subscribeAuthState((snapshot) => {
    cachedAuthSnapshot = snapshot;
    for (const listener of authListeners) {
      listener();
    }

    const nextUid = snapshot.user?.uid ?? null;

    if (nextUid && nextUid !== lastProcessedUid) {
      lastProcessedUid = nextUid;
      void defaultStorageManager
        .handleUserAuthenticated(nextUid, {
          getCurrentState: () => globalStore.getState(),
          applyState: applyHydratedCloudState,
        })
        .then((outcome) => {
          if (outcome.kind === 'guest-promoted') {
            toast.success('작업하던 내용을 클라우드에 안전하게 연동했습니다.');
          } else if (outcome.kind === 'guest-portal-merged') {
            toast.success(
              `기존 클라우드 작업과 합치고, 게스트 작업(${outcome.importedNodeCount}개 블럭)을 포털 섬으로 보관했습니다.`,
              {
                duration: 8000,
                action: {
                  label: '포털로 이동',
                  onClick: () => {
                    globalStore.enterSubcanvas(outcome.containerSubcanvasId);
                  },
                },
              }
            );
          } else if (outcome.kind === 'boot-conflict-merged') {
            toast.warning(
              `다른 기기의 최신 변경을 반영하고, 미동기화 블럭(${outcome.importedNodeCount}개)을 '동기화 충돌 백업' 포털에 보관했습니다.`,
              {
                duration: 9000,
                action: {
                  label: '백업 포털 열기',
                  onClick: () => {
                    globalStore.enterSubcanvas(outcome.containerSubcanvasId);
                  },
                },
              }
            );
          } else if (
            outcome.kind === 'boot-conflict-oversize' ||
            outcome.kind === 'guest-merge-oversize'
          ) {
            toast.warning(
              '문서 용량 한도(900KB)를 초과해 자동 병합 대신 로컬 작업물을 JSON 파일로 백업 다운로드했습니다.',
              { duration: 9000 }
            );
          } else if (outcome.kind === 'boot-recovered') {
            toast.success('미전송 로컬 작업물을 클라우드에 안전하게 복구 저장했습니다.');
          }
        })
        .catch((err) => {
          console.error('[useAtollStore] Auth workspace sync failed:', err);
          toast.error('클라우드 작업 공간을 불러오는 중 오류가 발생했습니다.');
        });
    } else if (!nextUid && lastProcessedUid !== null) {
      lastProcessedUid = null;
      if (defaultStorageManager.getCloudSyncState().uid !== null) {
        void defaultStorageManager.completeSignOutReset({
          resetStore: resetLocalWorkspaceState,
        });
      }
    }
  });
}

ensureAuthSubscription();

export function useAtollStore(): AtollState {
  return useSyncExternalStore(
    (onStoreChange) => {
      return globalStore.subscribe(() => {
        onStoreChange();
      });
    },
    () => cachedSnapshot
  );
}

export function useAtollStoreInstance(): AtollStore {
  return globalStore;
}

/**
 * Hook to observe the legacy auto-save persistence status (idle, saving, saved, error).
 */
export function useStorageStatus(): SaveStatus {
  return useSyncExternalStore(
    (onStoreChange) => {
      return defaultStorageManager.subscribeStatus(() => {
        onStoreChange();
      });
    },
    () => defaultStorageManager.getStatus()
  );
}

/**
 * Hook to observe full L1/L2 cloud synchronization state (status, revision, capacity, conflict).
 */
export function useCloudSyncState(): CloudSyncStateSnapshot {
  return useSyncExternalStore(
    (onStoreChange) => {
      return defaultStorageManager.subscribeCloudState(() => {
        onStoreChange();
      });
    },
    () => cachedCloudSnapshot
  );
}

export function useAuthState(): AuthStateSnapshot {
  return useSyncExternalStore(
    (onStoreChange) => {
      authListeners.add(onStoreChange);
      return () => {
        authListeners.delete(onStoreChange);
      };
    },
    () => cachedAuthSnapshot
  );
}

export function useAuthUser(): AuthUserInfo | null {
  return useAuthState().user;
}

export function usePendingSignOutModal(): PendingSignOutPromptState {
  return useSyncExternalStore(
    (onStoreChange) => {
      uiPromptListeners.add(onStoreChange);
      return () => {
        uiPromptListeners.delete(onStoreChange);
      };
    },
    () => pendingSignOutState
  );
}

export function useConflictModalOpen(): boolean {
  return useSyncExternalStore(
    (onStoreChange) => {
      uiPromptListeners.add(onStoreChange);
      return () => {
        uiPromptListeners.delete(onStoreChange);
      };
    },
    () => conflictModalOpenState
  );
}

export async function loginWithGoogle(): Promise<void> {
  const res = await signInWithGoogle();
  if (res.ok) {
    toast.success(`${res.user.displayName || res.user.email || 'Google 계정'}으로 로그인했습니다.`);
    return;
  }

  if (res.code === 'cancelled') {
    return;
  }

  if (res.code === 'popup-blocked') {
    toast.error(res.message, {
      duration: 10000,
      action: {
        label: '팝업 다시 시도',
        onClick: () => {
          void loginWithGoogle();
        },
      },
    });
    return;
  }

  if (res.code === 'unauthorized-domain') {
    toast.error(res.message, { duration: 10000 });
    return;
  }

  toast.error(res.message);
}

export async function requestSignOut(): Promise<void> {
  const check = await defaultStorageManager.prepareSignOut();
  if (check.canSignOutSafely) {
    lastProcessedUid = null;
    await signOutFirebase();
    await defaultStorageManager.completeSignOutReset({
      resetStore: resetLocalWorkspaceState,
    });
    toast.success('안전하게 로그아웃되었습니다.');
    return;
  }

  setPendingSignOutState({
    open: true,
    reason: check.reason,
  });
}

export function cancelPendingSignOut(): void {
  setPendingSignOutState({ open: false });
}

export async function confirmForceSignOut(downloadBackupFirst: boolean): Promise<void> {
  if (downloadBackupFirst) {
    downloadStateBackupJson(globalStore.getState(), 'atoll-unsynced-backup');
  }
  setPendingSignOutState({ open: false });
  lastProcessedUid = null;
  await signOutFirebase();
  await defaultStorageManager.completeSignOutReset({
    resetStore: resetLocalWorkspaceState,
  });
  toast.info(
    downloadBackupFirst
      ? '로컬 JSON 백업 다운로드 후 로그아웃했습니다.'
      : '저장되지 않은 변경분을 버리고 로그아웃했습니다.'
  );
}

export async function resolveCloudConflict(strategy: ConflictResolveStrategy): Promise<void> {
  const res = await defaultStorageManager.resolveConflict(strategy, {
    applyState: applyHydratedCloudState,
  });

  if (!res.ok) {
    toast.error(res.message);
    return;
  }

  setConflictModalOpen(false);

  if (res.usedOversizeFallback) {
    toast.warning(
      '문서 용량 한도(900KB)를 초과해 로컬 작업물을 JSON 백업으로 다운로드한 뒤 클라우드 최신본을 적용했습니다.',
      { duration: 8000 }
    );
    return;
  }

  if (res.strategy === 'portal-merge' && res.containerSubcanvasId) {
    toast.success(
      `클라우드 최신본(Rev #${res.revision})을 반영하고 내 변경분(${res.importedNodeCount ?? 0}개 블럭)을 백업 포털에 보관했습니다.`,
      {
        duration: 8000,
        action: {
          label: '백업 포털 열기',
          onClick: () => {
            globalStore.enterSubcanvas(res.containerSubcanvasId!);
          },
        },
      }
    );
    return;
  }

  if (res.strategy === 'download-and-accept-cloud') {
    toast.success(`로컬 백업 JSON을 다운로드하고 클라우드 최신본(Rev #${res.revision})을 불러왔습니다.`);
    return;
  }

  toast.success(`현재 화면 상태로 클라우드(Rev #${res.revision})를 업데이트했습니다.`);
}

export function exportWorkspaceJsonBackup(): void {
  const ok = downloadStateBackupJson(globalStore.getState(), 'atoll-workspace-backup');
  if (ok) {
    toast.success('현재 캔버스를 JSON 파일로 백업했습니다.');
  } else {
    toast.error('JSON 백업 파일을 생성할 수 없습니다.');
  }
}

export { defaultStorageManager };
