import { useCallback, useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

export type OfflineCacheState = 'checking' | 'ready' | 'unsupported';

export interface StorageStatus {
  isPersisted: boolean | null;
  usageBytes: number | null;
  quotaBytes: number | null;
  isOnline: boolean;
  offlineCacheState: OfflineCacheState;
  cachedAssetsCount: number;
  needsRefreshForUpdate: boolean;
  requestPersistentStorage: () => Promise<boolean>;
  applyUpdate: () => Promise<void>;
  refreshCacheCheck: () => Promise<void>;
}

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

    if ('serviceWorker' in navigator) {
      const updateSW = registerSW({
        immediate: true,
        onOfflineReady() {
          setOfflineCacheState('ready');
          void inspectCacheAndStorage();
        },
        onNeedRefresh() {
          setNeedsRefreshForUpdate(true);
        },
        onRegisteredSW(_swUrl, registration) {
          if (registration?.active) {
            setOfflineCacheState('ready');
          }
          void inspectCacheAndStorage();
        },
        onRegisterError() {
          setOfflineCacheState('unsupported');
        },
      });
      setUpdateSWFn(() => updateSW);

      navigator.serviceWorker.ready
        .then(() => {
          setOfflineCacheState('ready');
          void inspectCacheAndStorage();
        })
        .catch(() => {});
    } else {
      setOfflineCacheState('unsupported');
    }

    void inspectCacheAndStorage();

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [inspectCacheAndStorage]);

  const applyUpdate = useCallback(async () => {
    if (updateSWFn) {
      await updateSWFn(true);
    } else {
      window.location.reload();
    }
  }, [updateSWFn]);

  return {
    isPersisted,
    usageBytes,
    quotaBytes,
    isOnline,
    offlineCacheState,
    cachedAssetsCount,
    needsRefreshForUpdate,
    requestPersistentStorage,
    applyUpdate,
    refreshCacheCheck: inspectCacheAndStorage,
  };
}
