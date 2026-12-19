import { useCallback, useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

export type OfflineCacheState = 'checking' | 'ready' | 'unsupported';

export type UpdateCheckResult =
  | 'update_ready'
  | 'up_to_date'
  | 'offline'
  | 'unsupported'
  | 'error';

export interface StorageStatus {
  isPersisted: boolean | null;
  usageBytes: number | null;
  quotaBytes: number | null;
  isOnline: boolean;
  offlineCacheState: OfflineCacheState;
  cachedAssetsCount: number;
  needsRefreshForUpdate: boolean;
  isCheckingForUpdates: boolean;
  lastUpdateCheckAt: string | null;
  requestPersistentStorage: () => Promise<boolean>;
  checkForUpdates: () => Promise<UpdateCheckResult>;
  applyUpdate: () => Promise<void>;
  repairAppFiles: () => Promise<void>;
  refreshCacheCheck: () => Promise<void>;
}

const TEN_MINUTES_MS = 10 * 60 * 1000;

export function useOfflineAndStorage(): StorageStatus {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isPersisted, setIsPersisted] = useState<boolean | null>(null);
  const [usageBytes, setUsageBytes] = useState<number | null>(null);
  const [quotaBytes, setQuotaBytes] = useState<number | null>(null);
  const [offlineCacheState, setOfflineCacheState] = useState<OfflineCacheState>('checking');
  const [cachedAssetsCount, setCachedAssetsCount] = useState<number>(0);
  const [needsRefreshForUpdate, setNeedsRefreshForUpdate] = useState(false);
  const [isCheckingForUpdates, setIsCheckingForUpdates] = useState(false);
  const [lastUpdateCheckAt, setLastUpdateCheckAt] = useState<string | null>(null);
  const silentCheckInFlightRef = useRef(false);
  const [updateSWFn, setUpdateSWFn] = useState<((reloadPage?: boolean) => Promise<void>) | null>(
    null
  );

  const inspectCacheAndStorage = useCallback(async () => {
    if (typeof navigator !== 'undefined' && navigator.storage) {
      try {
        if (navigator.storage.persisted) {
          const persisted = await navigator.storage.persisted();
          setIsPersisted(persisted);
        }
        if (navigator.storage.estimate) {
          const estimate = await navigator.storage.estimate();
          setUsageBytes(estimate.usage ?? null);
          setQuotaBytes(estimate.quota ?? null);
        }
      } catch {
        // Ignore storage inspection error in restricted contexts
      }
    }

    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      setOfflineCacheState('unsupported');
      return;
    }

    try {
      let totalEntries = 0;
      if ('caches' in window) {
        const cacheNames = await caches.keys();
        for (const name of cacheNames) {
          const cache = await caches.open(name);
          const keys = await cache.keys();
          totalEntries += keys.length;
        }
      }
      setCachedAssetsCount(totalEntries);

      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.waiting) {
        setNeedsRefreshForUpdate(true);
      }
      if (reg?.active && totalEntries > 0) {
        setOfflineCacheState('ready');
      } else if (reg?.active) {
        setOfflineCacheState('ready');
      }
    } catch {
      // Leave current state
    }
  }, []);

  const requestPersistentStorage = useCallback(async (): Promise<boolean> => {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
      return false;
    }
    try {
      const granted = await navigator.storage.persist();
      setIsPersisted(granted);
      await inspectCacheAndStorage();
      return granted;
    } catch {
      return false;
    }
  }, [inspectCacheAndStorage]);

  const runSilentUpdateCheck = useCallback(async () => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }
    if (!navigator.onLine || silentCheckInFlightRef.current) {
      return;
    }
    silentCheckInFlightRef.current = true;
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) return;
      if (reg.waiting) {
        setNeedsRefreshForUpdate(true);
      }
      await reg.update();
      setLastUpdateCheckAt(new Date().toISOString());
      if (reg.waiting) {
        setNeedsRefreshForUpdate(true);
      }
    } catch {
      // Silent when offline or when update check fails
    } finally {
      silentCheckInFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    // Automatically request persistent storage on load
    if (typeof navigator !== 'undefined' && navigator.storage) {
      navigator.storage
        .persisted?.()
        .then(async (already) => {
          if (already) {
            setIsPersisted(true);
          } else if (navigator.storage.persist) {
            const granted = await navigator.storage.persist();
            setIsPersisted(granted);
          }
        })
        .catch(() => {});
    }

    let removeControllerListener: (() => void) | undefined;
    let removeVisibilityListener: (() => void) | undefined;
    let updateIntervalId: number | undefined;

    if ('serviceWorker' in navigator) {
      const hadControllerAtBoot = Boolean(navigator.serviceWorker.controller);
      const onControllerChange = () => {
        if (hadControllerAtBoot) {
          setNeedsRefreshForUpdate(true);
        }
      };
      navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
      removeControllerListener = () =>
        navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);

      const updateSW = registerSW({
        immediate: true,
        onOfflineReady() {
          setOfflineCacheState('ready');
          void inspectCacheAndStorage();
        },
        onNeedRefresh() {
          setNeedsRefreshForUpdate(true);
        },
        onNeedReload() {
          setNeedsRefreshForUpdate(true);
        },
        onRegisteredSW(_swUrl, registration) {
          if (registration?.waiting) {
            setNeedsRefreshForUpdate(true);
          }
          if (registration?.active) {
            setOfflineCacheState('ready');
          }
          void inspectCacheAndStorage();
          void runSilentUpdateCheck();
        },
        onRegisterError() {
          setOfflineCacheState('unsupported');
        },
      });
      setUpdateSWFn(() => updateSW);

      navigator.serviceWorker.ready
        .then((reg) => {
          if (reg.waiting) {
            setNeedsRefreshForUpdate(true);
          }
          setOfflineCacheState('ready');
          void inspectCacheAndStorage();
          void runSilentUpdateCheck();
        })
        .catch(() => {});

      const onVisibilityChange = () => {
        if (document.visibilityState === 'visible') {
          void runSilentUpdateCheck();
        }
      };
      document.addEventListener('visibilitychange', onVisibilityChange);
      removeVisibilityListener = () =>
        document.removeEventListener('visibilitychange', onVisibilityChange);

      updateIntervalId = window.setInterval(() => {
        void runSilentUpdateCheck();
      }, TEN_MINUTES_MS);
    } else {
      setOfflineCacheState('unsupported');
    }

    void inspectCacheAndStorage();

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      removeControllerListener?.();
      removeVisibilityListener?.();
      if (updateIntervalId !== undefined) {
        window.clearInterval(updateIntervalId);
      }
    };
  }, [inspectCacheAndStorage, runSilentUpdateCheck]);

  const checkForUpdates = useCallback(async (): Promise<UpdateCheckResult> => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return 'unsupported';
    }
    if (!navigator.onLine) {
      return 'offline';
    }

    setIsCheckingForUpdates(true);
    try {
      let reg = await navigator.serviceWorker.getRegistration();
      if (!reg) {
        reg = await Promise.race<ServiceWorkerRegistration | undefined>([
          navigator.serviceWorker.ready.catch(() => undefined),
          new Promise<undefined>((resolve) => window.setTimeout(() => resolve(undefined), 3000)),
        ]);
      }

      if (!reg) {
        return 'unsupported';
      }

      if (reg.waiting) {
        setLastUpdateCheckAt(new Date().toISOString());
        setNeedsRefreshForUpdate(true);
        return 'update_ready';
      }

      let detectedInstalling: ServiceWorker | null = reg.installing ?? null;

      const waitForWorkerReady = (worker: ServiceWorker) =>
        new Promise<boolean>((resolve) => {
          if (worker.state === 'installed' || worker.state === 'activated') {
            resolve(true);
            return;
          }
          if (worker.state === 'redundant') {
            resolve(false);
            return;
          }
          const timeoutId = window.setTimeout(() => {
            worker.removeEventListener('statechange', onStateChange);
            resolve(false);
          }, 10000);
          const onStateChange = () => {
            if (worker.state === 'installed' || worker.state === 'activated') {
              window.clearTimeout(timeoutId);
              worker.removeEventListener('statechange', onStateChange);
              resolve(true);
            } else if (worker.state === 'redundant') {
              window.clearTimeout(timeoutId);
              worker.removeEventListener('statechange', onStateChange);
              resolve(false);
            }
          };
          worker.addEventListener('statechange', onStateChange);
        });

      const onUpdateFound = () => {
        if (reg?.installing) {
          detectedInstalling = reg.installing;
        }
      };
      reg.addEventListener('updatefound', onUpdateFound);

      try {
        await reg.update();
        setLastUpdateCheckAt(new Date().toISOString());
      } finally {
        reg.removeEventListener('updatefound', onUpdateFound);
      }

      if (reg.waiting) {
        setNeedsRefreshForUpdate(true);
        return 'update_ready';
      }

      const workerToWatch = detectedInstalling ?? reg.installing;
      if (workerToWatch) {
        const ready = await waitForWorkerReady(workerToWatch);
        if (ready || reg.waiting) {
          setNeedsRefreshForUpdate(true);
          return 'update_ready';
        }
      }

      await inspectCacheAndStorage();
      return 'up_to_date';
    } catch {
      return typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error';
    } finally {
      setIsCheckingForUpdates(false);
    }
  }, [inspectCacheAndStorage]);

  const applyUpdate = useCallback(async () => {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg?.waiting) {
          let reloaded = false;
          const doReload = () => {
            if (reloaded) return;
            reloaded = true;
            window.location.reload();
          };
          navigator.serviceWorker.addEventListener('controllerchange', doReload, { once: true });
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          if (updateSWFn) {
            void updateSWFn(true).catch(() => {});
          }
          window.setTimeout(doReload, 800);
          return;
        }
      } catch {
        // Fall through to standard reload
      }
    }
    if (updateSWFn) {
      try {
        await updateSWFn(true);
      } catch {
        // Ignore and proceed to reload
      }
    }
    window.location.reload();
  }, [updateSWFn]);

  const repairAppFiles = useCallback(async () => {
    try {
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((reg) => reg.unregister().catch(() => false)));
      }
    } catch {
      // Proceed to clear caches and reload
    }

    try {
      if (typeof window !== 'undefined' && 'caches' in window) {
        const cacheNames = await caches.keys();
        await Promise.all(cacheNames.map((name) => caches.delete(name).catch(() => false)));
      }
    } catch {
      // Proceed to reload
    }

    // Reload without touching IndexedDB, localStorage, or any business data
    window.location.reload();
  }, []);

  return {
    isPersisted,
    usageBytes,
    quotaBytes,
    isOnline,
    offlineCacheState,
    cachedAssetsCount,
    needsRefreshForUpdate,
    isCheckingForUpdates,
    lastUpdateCheckAt,
    requestPersistentStorage,
    checkForUpdates,
    applyUpdate,
    repairAppFiles,
    refreshCacheCheck: inspectCacheAndStorage,
  };
}
