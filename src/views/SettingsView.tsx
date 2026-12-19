import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Database,
  Download,
  Fingerprint,
  HardDrive,
  KeyRound,
  Lock,
  Moon,
  PiggyBank,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { AppSettings, OwnerCapitalEntry } from '../types/business';
import {
  addOwnerCapitalEntry,
  clearAllBusinessData,
  deleteOwnerCapitalEntry,
  exportBackupPayload,
  loadDemonstrationData,
  removeDemonstrationData,
  restoreBackupPayload,
  updateAppSettings,
  validateBackupJson,
  type BackupPreviewSummary,
} from '../db/database';
import type { StorageStatus } from '../hooks/useOfflineAndStorage';
import { PWAInstallButton } from '../components/PWAInstallButton';
import {
  formatNairobiDate,
  formatNairobiDateTime,
  getNairobiTodayDate,
} from '../utils/format';
import { formatKsh, MARKUP_PRESETS, parseWholeInt, parseWholeKsh } from '../utils/money';
import {
  computeBackupReminderStatus,
  generateSaltHex,
  hashPinWithSalt,
  isPlatformBiometricSupported,
  isValidPinFormat,
  registerLocalBiometricCredential,
  verifyPinAgainstHash,
} from '../utils/security';

interface SettingsViewProps {
  settings: AppSettings;
  storageStatus: StorageStatus;
  productsCount: number;
  purchasesCount: number;
  batchesCount: number;
  salesCount: number;
  returnsCount: number;
  adjustmentsCount: number;
  expensesCount: number;
  supplierPaymentsCount: number;
  ownerCapitalEntries: OwnerCapitalEntry[];
  ownerWithdrawalsCount?: number;
  demoRecordsCount: number;
  onLockNow?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  storageStatus,
  productsCount,
  purchasesCount,
  batchesCount,
  salesCount,
  returnsCount,
  adjustmentsCount,
  expensesCount,
  supplierPaymentsCount,
  ownerCapitalEntries,
  ownerWithdrawalsCount = 0,
  demoRecordsCount,
  onLockNow,
}) => {
  const [businessName, setBusinessName] = useState(settings.businessName);
  const [defaultMarkup, setDefaultMarkup] = useState(String(settings.defaultMarkupPct));
  const [importSeaLeadDays, setImportSeaLeadDays] = useState(
    String(settings.importSeaLeadDays ?? 45)
  );
  const [importAirLeadDays, setImportAirLeadDays] = useState(
    String(settings.importAirLeadDays ?? 14)
  );
  const [importSafetyBufferDays, setImportSafetyBufferDays] = useState(
    String(settings.importSafetyBufferDays ?? 14)
  );
  const [localSafetyBufferDays, setLocalSafetyBufferDays] = useState(
    String(settings.localSafetyBufferDays ?? 3)
  );
  const [profileSaved, setProfileSaved] = useState(false);

  const [restorePreview, setRestorePreview] = useState<BackupPreviewSummary | null>(null);
  const [backupMessage, setBackupMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [demoMessage, setDemoMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [demoBusy, setDemoBusy] = useState(false);
  const [confirmRemoveDemo, setConfirmRemoveDemo] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Security & App Lock state
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [pinMode, setPinMode] = useState<'idle' | 'setup' | 'change' | 'disable'>('idle');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [securityBusy, setSecurityBusy] = useState(false);
  const [securityMessage, setSecurityMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Owner Capital & Reserve Settings state
  const [capAmount, setCapAmount] = useState('');
  const [capDate, setCapDate] = useState(() => getNairobiTodayDate());
  const [capNote, setCapNote] = useState('');
  const [capBusy, setCapBusy] = useState(false);
  const [capMessage, setCapMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmDeleteCapId, setConfirmDeleteCapId] = useState<string | null>(null);

  const [reserveMonths, setReserveMonths] = useState(
    String(settings.reserveExpenseMonths ?? 1)
  );
  const [reserveExtra, setReserveExtra] = useState(String(settings.reserveExtraAmount ?? 0));
  const [slowMoverDays, setSlowMoverDays] = useState(String(settings.slowMoverDays ?? 30));
  const [deadStockDays, setDeadStockDays] = useState(String(settings.deadStockDays ?? 60));
  const [reserveSaved, setReserveSaved] = useState(false);
  const [notifFeedback, setNotifFeedback] = useState<string | null>(null);
  const [updateCheckMessage, setUpdateCheckMessage] = useState<string | null>(null);
  const [confirmRepair, setConfirmRepair] = useState(false);
  const [repairing, setRepairing] = useState(false);

  const notificationsSupported =
    typeof window !== 'undefined' && typeof Notification !== 'undefined';

  const appVersionLabel = useMemo(() => {
    const raw = typeof __APP_BUILD_TIME__ === 'string' ? __APP_BUILD_TIME__ : '';
    if (!raw) return '—';
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return raw;
    const formatted = new Intl.DateTimeFormat('en-KE', {
      timeZone: 'Africa/Nairobi',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(parsed);
    return `${formatted} EAT`;
  }, []);

  const lastCheckedLabel = useMemo(() => {
    if (!storageStatus.lastUpdateCheckAt) return 'Not checked yet';
    const parsed = new Date(storageStatus.lastUpdateCheckAt);
    if (Number.isNaN(parsed.getTime())) return '—';
    const formatted = new Intl.DateTimeFormat('en-KE', {
      timeZone: 'Africa/Nairobi',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(parsed);
    return `${formatted} EAT`;
  }, [storageStatus.lastUpdateCheckAt]);

  const handleConfirmRepair = async () => {
    setRepairing(true);
    await storageStatus.repairAppFiles();
  };

  const handleCheckForUpdates = async () => {
    setUpdateCheckMessage(null);
    const result = await storageStatus.checkForUpdates();
    if (result === 'up_to_date') {
      setUpdateCheckMessage('You are running the latest version.');
    } else if (result === 'offline') {
      setUpdateCheckMessage('You are offline. Connect to the internet to check for updates.');
    } else if (result === 'unsupported') {
      setUpdateCheckMessage('App update checking is unavailable in this browser.');
    } else if (result === 'error') {
      setUpdateCheckMessage('Could not check for updates right now. Try again.');
    }
  };

  useEffect(() => {
    void isPlatformBiometricSupported().then((ok) => setBiometricSupported(ok));
  }, []);

  const hasBusinessData =
    productsCount > 0 ||
    purchasesCount > 0 ||
    salesCount > 0 ||
    expensesCount > 0;

  const backupStatus = useMemo(
    () => computeBackupReminderStatus(settings, hasBusinessData),
    [settings, hasBusinessData]
  );

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSea = Math.max(1, parseWholeInt(importSeaLeadDays, 45));
    const cleanAir = Math.max(1, parseWholeInt(importAirLeadDays, 14));
    const cleanImportBuf = Math.max(0, parseWholeInt(importSafetyBufferDays, 14));
    const cleanLocalBuf = Math.max(0, parseWholeInt(localSafetyBufferDays, 3));
    setImportSeaLeadDays(String(cleanSea));
    setImportAirLeadDays(String(cleanAir));
    setImportSafetyBufferDays(String(cleanImportBuf));
    setLocalSafetyBufferDays(String(cleanLocalBuf));
    await updateAppSettings({
      businessName: businessName.trim() || 'My Business Manager',
      defaultMarkupPct: parseWholeInt(defaultMarkup, 0),
      importSeaLeadDays: cleanSea,
      importAirLeadDays: cleanAir,
      importSafetyBufferDays: cleanImportBuf,
      localSafetyBufferDays: cleanLocalBuf,
    });
    setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 2500);
  };

  const handleThemeToggle = async (theme: 'light' | 'dark') => {
    await updateAppSettings({ theme });
  };

  const handleExportBackup = async () => {
    try {
      const payload = await exportBackupPayload();
      const jsonString = JSON.stringify(payload, null, 2);
      const blob = new Blob([jsonString], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `my-business-manager-backup-${getNairobiTodayDate()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setBackupMessage({
        type: 'success',
        text: `Exported ${payload.data.products.length} products, ${payload.data.purchases.length} purchases, ${payload.data.batches.length} batches, ${payload.data.sales?.length ?? 0} sales, ${payload.data.customerReturns?.length ?? 0} returns, ${payload.data.stockAdjustments?.length ?? 0} adjustments, and ${payload.data.expenses?.length ?? 0} expenses.`,
      });
    } catch (err) {
      setBackupMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to export backup.',
      });
    }
  };

  const handleBackupFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const summary = validateBackupJson(text);
      setRestorePreview(summary);
      setBackupMessage(null);
    } catch (err) {
      setRestorePreview(null);
      setBackupMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Invalid backup file.',
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!restorePreview) return;
    try {
      await restoreBackupPayload(restorePreview.payload);
      setBusinessName(
        restorePreview.payload.data.settings[0]?.businessName ?? 'My Business Manager'
      );
      setDefaultMarkup(
        String(restorePreview.payload.data.settings[0]?.defaultMarkupPct ?? 100)
      );
      setReserveMonths(
        String(restorePreview.payload.data.settings[0]?.reserveExpenseMonths ?? 1)
      );
      setReserveExtra(
        String(restorePreview.payload.data.settings[0]?.reserveExtraAmount ?? 0)
      );
      setSlowMoverDays(String(restorePreview.payload.data.settings[0]?.slowMoverDays ?? 30));
      setDeadStockDays(String(restorePreview.payload.data.settings[0]?.deadStockDays ?? 60));
      setImportSeaLeadDays(
        String(restorePreview.payload.data.settings[0]?.importSeaLeadDays ?? 45)
      );
      setImportAirLeadDays(
        String(restorePreview.payload.data.settings[0]?.importAirLeadDays ?? 14)
      );
      setImportSafetyBufferDays(
        String(restorePreview.payload.data.settings[0]?.importSafetyBufferDays ?? 14)
      );
      setLocalSafetyBufferDays(
        String(restorePreview.payload.data.settings[0]?.localSafetyBufferDays ?? 3)
      );
      setBackupMessage({
        type: 'success',
        text: `Restored ${restorePreview.productsCount} products, ${restorePreview.purchasesCount} purchases, ${restorePreview.batchesCount} batches, ${restorePreview.salesCount} sales, ${restorePreview.returnsCount} returns, ${restorePreview.adjustmentsCount} adjustments, ${restorePreview.expensesCount} expenses, and ${restorePreview.ownerCapitalCount} capital entries.`,
      });
      setRestorePreview(null);
    } catch (err) {
      setBackupMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Restore failed.',
      });
    }
  };

  const handleClearAll = async () => {
    await clearAllBusinessData();
    setConfirmClear(false);
    setBackupMessage({
      type: 'success',
      text: 'All local business records were cleared from this device.',
    });
  };

  const handleLoadDemoData = async () => {
    setDemoBusy(true);
    setDemoMessage(null);
    try {
      const res = await loadDemonstrationData();
      setConfirmRemoveDemo(false);
      setDemoMessage({
        type: 'success',
        text: `Loaded ${res.productsCount} demo products, ${res.purchasesCount} purchases, ${res.salesCount} sales, and ${res.expensesCount} expenses. Your own business records remain untouched.`,
      });
    } catch (err) {
      setDemoMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load demonstration data.',
      });
    } finally {
      setDemoBusy(false);
    }
  };

  const handleRemoveDemoData = async () => {
    setDemoBusy(true);
    setDemoMessage(null);
    try {
      const res = await removeDemonstrationData();
      setConfirmRemoveDemo(false);
      setDemoMessage({
        type: 'success',
        text: `Removed ${res.removedCount} tagged demonstration records. All real business data was preserved.`,
      });
    } catch (err) {
      setDemoMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to remove demonstration data.',
      });
    } finally {
      setDemoBusy(false);
    }
  };

  const resetPinForm = () => {
    setPinMode('idle');
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecurityMessage(null);
    setSecurityBusy(true);
    try {
      if (pinMode === 'change' || pinMode === 'disable') {
        const currentOk = await verifyPinAgainstHash(
          currentPin,
          settings.pinSalt,
          settings.pinHash
        );
        if (!currentOk) {
          setSecurityMessage({ type: 'error', text: 'Current PIN is incorrect.' });
          return;
        }
      }

      if (pinMode === 'disable') {
        await updateAppSettings({
          pinEnabled: false,
          pinHash: undefined,
          pinSalt: undefined,
          pinLength: undefined,
          biometricEnabled: false,
          biometricCredentialId: undefined,
        });
        resetPinForm();
        setSecurityMessage({
          type: 'success',
          text: 'App PIN lock and biometric unlock have been disabled.',
        });
        return;
      }

      if (!isValidPinFormat(newPin)) {
        setSecurityMessage({
          type: 'error',
          text: 'PIN must be 4 to 6 numeric digits.',
        });
        return;
      }
      if (newPin !== confirmPin) {
        setSecurityMessage({
          type: 'error',
          text: 'New PIN and confirmation do not match.',
        });
        return;
      }

      const salt = generateSaltHex(16);
      const hash = await hashPinWithSalt(newPin, salt);
      await updateAppSettings({
        pinEnabled: true,
        pinHash: hash,
        pinSalt: salt,
        pinLength: newPin.length,
        inactivityLockMinutes: settings.inactivityLockMinutes ?? 5,
      });
      resetPinForm();
      setSecurityMessage({
        type: 'success',
        text: `App PIN lock (${newPin.length} digits) is now active on this device.`,
      });
    } catch (err) {
      setSecurityMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to update PIN settings.',
      });
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleToggleBiometric = async () => {
    if (!settings.pinEnabled) return;
    setSecurityMessage(null);
    setSecurityBusy(true);
    try {
      if (settings.biometricEnabled) {
        await updateAppSettings({
          biometricEnabled: false,
          biometricCredentialId: undefined,
        });
        setSecurityMessage({
          type: 'success',
          text: 'Biometric unlock disabled. PIN lock remains active.',
        });
      } else {
        const credId = await registerLocalBiometricCredential(settings.businessName);
        await updateAppSettings({
          biometricEnabled: true,
          biometricCredentialId: credId,
        });
        setSecurityMessage({
          type: 'success',
          text: 'Biometric unlock enabled for this device.',
        });
      }
    } catch (err) {
      setSecurityMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not configure biometric unlock on this browser.',
      });
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleAddOwnerCapital = async (e: React.FormEvent) => {
    e.preventDefault();
    setCapMessage(null);
    setCapBusy(true);
    try {
      const cleanAmt = parseWholeKsh(capAmount);
      if (cleanAmt <= 0) {
        setCapMessage({ type: 'error', text: 'Enter a valid capital amount greater than KSh 0.' });
        return;
      }
      const created = await addOwnerCapitalEntry({
        amount: cleanAmt,
        entryDate: capDate || getNairobiTodayDate(),
        note: capNote.trim() || 'Owner capital investment',
      });
      setCapAmount('');
      setCapNote('');
      setCapMessage({
        type: 'success',
        text: `Recorded ${created.entryRef} (${formatKsh(created.amount)}) as owner capital.`,
      });
    } catch (err) {
      setCapMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to record owner capital.',
      });
    } finally {
      setCapBusy(false);
    }
  };

  const handleSaveReserveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSlow = Math.max(7, parseWholeInt(slowMoverDays, 30));
    const cleanDead = Math.max(cleanSlow + 1, parseWholeInt(deadStockDays, 60));
    setSlowMoverDays(String(cleanSlow));
    setDeadStockDays(String(cleanDead));
    await updateAppSettings({
      reserveExpenseMonths: parseWholeInt(reserveMonths, 1),
      reserveExtraAmount: parseWholeKsh(reserveExtra),
      slowMoverDays: cleanSlow,
      deadStockDays: cleanDead,
      performanceSetupPromptDismissed: true,
    });
    setReserveSaved(true);
    setTimeout(() => setReserveSaved(false), 2500);
  };

  const totalOwnerCapital = useMemo(
    () => ownerCapitalEntries.reduce((acc, c) => acc + c.amount, 0),
    [ownerCapitalEntries]
  );

  const sortedOwnerCapital = useMemo(
    () => [...ownerCapitalEntries].sort((a, b) => b.entryDate.localeCompare(a.entryDate)),
    [ownerCapitalEntries]
  );

  const formatBytes = (bytes: number | null) => {
    if (bytes === null) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Settings</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Offline cache, persistent local storage, JSON backup &amp; preferences
        </p>
      </div>

      {/* Offline Ready & Persistent Storage */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                storageStatus.offlineCacheState === 'ready'
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
              }`}
            >
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {storageStatus.offlineCacheState === 'ready'
                  ? 'Offline ready'
                  : storageStatus.offlineCacheState === 'checking'
                    ? 'Caching app files...'
                    : 'Offline caching unavailable in this browser'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {storageStatus.offlineCacheState === 'ready'
                  ? `All app files precached locally (${storageStatus.cachedAssetsCount} cached entries)`
                  : 'Service worker precaches HTML, JS, CSS, fonts, and icons'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => void storageStatus.refreshCacheCheck()}
              aria-label="Recheck offline cache"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B1528] px-4 py-3 text-xs">
          <div className="space-y-1">
            <div>
              <div className="text-slate-500 dark:text-slate-400">App version</div>
              <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                {appVersionLabel}
              </div>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Last checked:{' '}
              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                {lastCheckedLabel}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={storageStatus.isCheckingForUpdates}
              onClick={() => void handleCheckForUpdates()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${storageStatus.isCheckingForUpdates ? 'animate-spin' : ''}`}
              />
              <span>{storageStatus.isCheckingForUpdates ? 'Checking...' : 'Check for updates'}</span>
            </button>

            <button
              type="button"
              disabled={repairing}
              onClick={() => setConfirmRepair(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition disabled:opacity-50 whitespace-nowrap"
            >
              <span>Repair app files (keeps your data)</span>
            </button>
          </div>
        </div>

        {confirmRepair && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 space-y-3 text-xs">
            <p className="text-amber-900 dark:text-amber-200 leading-relaxed">
              This refreshes the app&apos;s files. Your records are not deleted. Export a backup
              first if you haven&apos;t recently.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={repairing}
                onClick={() => setConfirmRepair(false)}
                className="min-h-[36px] rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-[#111E36] px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={repairing}
                onClick={() => void handleConfirmRepair()}
                className="min-h-[36px] rounded-lg bg-[#0B1528] dark:bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {repairing ? 'Repairing...' : 'Continue'}
              </button>
            </div>
          </div>
        )}

        {updateCheckMessage && !storageStatus.needsRefreshForUpdate && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1528] px-4 py-2.5 text-xs text-slate-700 dark:text-slate-200">
            {updateCheckMessage}
          </div>
        )}

        {storageStatus.needsRefreshForUpdate && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 px-4 py-3">
            <span className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
              New version ready
            </span>
            <button
              type="button"
              onClick={() => void storageStatus.applyUpdate()}
              className="min-h-[36px] rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 transition"
            >
              Reload
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-slate-100 dark:border-slate-800 pt-4 text-xs">
          <div className="flex items-center gap-2.5">
            {storageStatus.isOnline ? (
              <Wifi className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <WifiOff className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            )}
            <div>
              <div className="text-slate-500 dark:text-slate-400">Connection</div>
              <div className="font-semibold text-slate-900 dark:text-white">
                {storageStatus.isOnline ? 'Online' : 'Offline Mode'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <ShieldCheck
              className={`h-4 w-4 shrink-0 ${
                storageStatus.isPersisted
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-400'
              }`}
            />
            <div>
              <div className="text-slate-500 dark:text-slate-400">Persistent Storage</div>
              <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                <span>
                  {storageStatus.isPersisted === true
                    ? 'Protected'
                    : storageStatus.isPersisted === false
                      ? 'Standard'
                      : 'Checking...'}
                </span>
                {storageStatus.isPersisted === false && (
                  <button
                    type="button"
                    onClick={() => void storageStatus.requestPersistentStorage()}
                    className="text-emerald-700 dark:text-emerald-400 underline"
                  >
                    Request
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <HardDrive className="h-4 w-4 shrink-0 text-slate-400" />
            <div>
              <div className="text-slate-500 dark:text-slate-400">Device Storage Used</div>
              <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                {formatBytes(storageStatus.usageBytes)}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Theme & Business Preferences */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Appearance &amp; Defaults
          </h2>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              Theme Mode
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void handleThemeToggle('light')}
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border text-xs font-semibold transition ${
                  settings.theme === 'light'
                    ? 'border-[#0B1528] bg-[#0B1528] text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Sun className="h-4 w-4" />
                <span>Light Mode</span>
              </button>

              <button
                type="button"
                onClick={() => void handleThemeToggle('dark')}
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border text-xs font-semibold transition ${
                  settings.theme === 'dark'
                    ? 'border-emerald-500 bg-emerald-600 text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Moon className="h-4 w-4" />
                <span>Dark Mode</span>
              </button>
            </div>
          </div>

          <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-3.5 pt-1">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Business Name
              </label>
              <input
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Default Target Markup % for New Products
              </label>
              <div className="flex items-center gap-2">
                <select
                  value={
                    MARKUP_PRESETS.includes(
                      parseWholeInt(defaultMarkup, 0) as (typeof MARKUP_PRESETS)[number]
                    )
                      ? String(parseWholeInt(defaultMarkup, 0))
                      : 'custom'
                  }
                  onChange={(e) => {
                    if (e.target.value !== 'custom') setDefaultMarkup(e.target.value);
                  }}
                  className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                >
                  {MARKUP_PRESETS.map((p) => (
                    <option key={p} value={p}>
                      {p}%
                    </option>
                  ))}
                  <option value="custom">Custom</option>
                </select>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={defaultMarkup}
                  onChange={(e) => setDefaultMarkup(e.target.value.replace(/[^0-9]/g, ''))}
                  className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Import Lead Days (Sea)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  step={1}
                  value={importSeaLeadDays}
                  onChange={(e) => setImportSeaLeadDays(e.target.value.replace(/[^0-9]/g, ''))}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Import Lead Days (Air)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  step={1}
                  value={importAirLeadDays}
                  onChange={(e) => setImportAirLeadDays(e.target.value.replace(/[^0-9]/g, ''))}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Safety Buffer — Imports (days)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={importSafetyBufferDays}
                  onChange={(e) =>
                    setImportSafetyBufferDays(e.target.value.replace(/[^0-9]/g, ''))
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Safety Buffer — Local (days)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={localSafetyBufferDays}
                  onChange={(e) =>
                    setLocalSafetyBufferDays(e.target.value.replace(/[^0-9]/g, ''))
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Currency: KSh · Timezone: Africa/Nairobi
              </span>
              <button
                type="submit"
                className="min-h-[42px] rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:opacity-95 whitespace-nowrap"
              >
                {profileSaved ? 'Saved' : 'Save Defaults'}
              </button>
            </div>
          </form>
        </section>

        {/* JSON Backup Export & Restore */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <Database className="h-5 w-5 text-[#0B1528] dark:text-emerald-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                JSON Backup &amp; Restore
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {productsCount} products · {purchasesCount} purchases · {batchesCount} batches ·{' '}
                {salesCount} sales · {returnsCount} returns · {adjustmentsCount} adjustments ·{' '}
                {expensesCount} expenses · {supplierPaymentsCount} supplier pmts ·{' '}
                {ownerCapitalEntries.length} capital entries · {ownerWithdrawalsCount} owner withdrawals
              </p>
            </div>
          </div>

          {/* Last Backup Date & Reminder Frequency */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1528] p-3 text-xs">
            <div>
              <div className="text-slate-500 dark:text-slate-400">Last Backup Exported</div>
              <div className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                {backupStatus.lastBackupLabel}
                {backupStatus.daysSinceBackup !== null && (
                  <span className="ml-1.5 font-mono text-[11px] font-normal text-slate-500 dark:text-slate-400">
                    ({backupStatus.daysSinceBackup}d ago)
                  </span>
                )}
              </div>
              {backupStatus.shouldRemind && (
                <div className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                  <Bell className="h-3 w-3" />
                  <span>Backup reminder due</span>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="backup-reminder-select"
                className="block text-slate-500 dark:text-slate-400 mb-1"
              >
                Backup Reminder
              </label>
              <select
                id="backup-reminder-select"
                value={String(backupStatus.reminderDays)}
                onChange={(e) =>
                  void updateAppSettings({
                    backupReminderDays: Number.parseInt(e.target.value, 10),
                  })
                }
                className="w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-2.5 text-xs font-semibold text-slate-900 dark:text-white"
              >
                <option value="3">Every 3 days</option>
                <option value="7">Every 7 days (default)</option>
                <option value="14">Every 14 days</option>
                <option value="30">Every 30 days</option>
                <option value="0">Reminders off</option>
              </select>
            </div>
          </div>

          {backupMessage && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                backupMessage.type === 'success'
                  ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                  : 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300'
              }`}
            >
              {backupMessage.text}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => void handleExportBackup()}
              className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:opacity-95"
            >
              <Download className="h-4 w-4" />
              <span>Export JSON Backup</span>
            </button>

            <label className="flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
              <Upload className="h-4 w-4" />
              <span>Restore from JSON</span>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={(e) => void handleBackupFileSelected(e)}
                className="sr-only"
              />
            </label>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Includes all products, product images, stock purchases, FIFO batches, sales, returns,
            adjustments, expenses, receipt photos, and settings in one versioned JSON file.
          </p>

          {restorePreview && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                  Confirm Backup Restore
                </div>
                <span className="font-mono text-[11px] text-amber-800 dark:text-amber-300">
                  Schema v{restorePreview.schemaVersion}
                </span>
              </div>
              <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                Backup exported {formatNairobiDateTime(restorePreview.exportedAt)} containing{' '}
                <strong className="font-mono">{restorePreview.productsCount}</strong> products,{' '}
                <strong className="font-mono">{restorePreview.purchasesCount}</strong> purchases,{' '}
                <strong className="font-mono">{restorePreview.batchesCount}</strong> batches,{' '}
                <strong className="font-mono">{restorePreview.salesCount}</strong> sales,{' '}
                <strong className="font-mono">{restorePreview.returnsCount}</strong> returns,{' '}
                <strong className="font-mono">{restorePreview.adjustmentsCount}</strong>{' '}
                adjustments, <strong className="font-mono">{restorePreview.expensesCount}</strong>{' '}
                expenses,{' '}
                <strong className="font-mono">{restorePreview.supplierPaymentsCount}</strong>{' '}
                supplier payments,{' '}
                <strong className="font-mono">{restorePreview.ownerCapitalCount}</strong> owner
                capital entries, and{' '}
                <strong className="font-mono">{restorePreview.ownerWithdrawalsCount}</strong> owner
                withdrawals.
              </p>
              <p className="text-xs text-amber-900 dark:text-amber-200">
                Media included:{' '}
                <strong className="font-mono">{restorePreview.productImagesCount}</strong> product
                image(s) and{' '}
                <strong className="font-mono">{restorePreview.receiptPhotosCount}</strong> receipt
                photo(s).
                {restorePreview.excludedMediaCount > 0 && (
                  <span className="block mt-1 font-semibold text-red-700 dark:text-red-300">
                    Warning: {restorePreview.excludedMediaCount} invalid media attachment(s) were
                    excluded for safety.
                  </span>
                )}
              </p>
              <p className="text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                Restoring permanently replaces all current data on this device.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleConfirmRestore()}
                  className="min-h-[40px] rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  Replace &amp; Restore
                </button>
                <button
                  type="button"
                  onClick={() => setRestorePreview(null)}
                  className="min-h-[40px] rounded-xl border border-amber-300 dark:border-amber-800 px-4 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:underline"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear all local business data</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3">
                <span className="text-xs font-medium text-red-800 dark:text-red-300">
                  Erase all products, purchases, sales, and expenses?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleClearAll()}
                    className="min-h-[36px] rounded-lg bg-red-600 px-3 text-xs font-semibold text-white"
                  >
                    Yes, Erase
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="min-h-[36px] rounded-lg border border-red-200 dark:border-red-800 px-3 text-xs font-semibold text-red-700 dark:text-red-300"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Security & App Lock */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Lock className="h-5 w-5 text-[#0B1528] dark:text-emerald-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Security &amp; App PIN Lock
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Optional 4 to 6 digit PIN stored hashed locally on your device. Locks on app open
                and after inactivity.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`font-mono text-xs font-semibold px-2.5 py-1 rounded-lg ${
                settings.pinEnabled
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {settings.pinEnabled ? `PIN On (${settings.pinLength ?? 4} digits)` : 'PIN Off'}
            </span>
            {settings.pinEnabled && onLockNow && (
              <button
                type="button"
                onClick={onLockNow}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0B1528] dark:bg-emerald-600 px-3 text-xs font-semibold text-white"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Lock Now</span>
              </button>
            )}
          </div>
        </div>

        {securityMessage && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              securityMessage.type === 'success'
                ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                : 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300'
            }`}
          >
            {securityMessage.text}
          </div>
        )}

        {pinMode === 'idle' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              {!settings.pinEnabled ? (
                <button
                  type="button"
                  onClick={() => {
                    setSecurityMessage(null);
                    setPinMode('setup');
                  }}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  <KeyRound className="h-4 w-4" />
                  <span>Enable PIN Lock</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setSecurityMessage(null);
                      setPinMode('change');
                    }}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <KeyRound className="h-4 w-4" />
                    <span>Change PIN</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSecurityMessage(null);
                      setPinMode('disable');
                    }}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-red-200 dark:border-red-900/60 px-4 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <span>Disable PIN Lock</span>
                  </button>
                </>
              )}
            </div>

            {settings.pinEnabled && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-slate-100 dark:border-slate-800 pt-4">
                <div>
                  <label
                    htmlFor="inactivity-lock-select"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Auto-Lock After Inactivity
                  </label>
                  <select
                    id="inactivity-lock-select"
                    value={String(settings.inactivityLockMinutes ?? 5)}
                    onChange={(e) =>
                      void updateAppSettings({
                        inactivityLockMinutes: Number.parseInt(e.target.value, 10),
                      })
                    }
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3 text-xs font-semibold text-slate-900 dark:text-white"
                  >
                    <option value="1">After 1 minute</option>
                    <option value="5">After 5 minutes (default)</option>
                    <option value="10">After 10 minutes</option>
                    <option value="15">After 15 minutes</option>
                    <option value="30">After 30 minutes</option>
                    <option value="0">Only when opening app</option>
                  </select>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Biometric Unlock (WebAuthn)
                  </div>
                  {biometricSupported ? (
                    <button
                      type="button"
                      disabled={securityBusy}
                      onClick={() => void handleToggleBiometric()}
                      className={`flex w-full min-h-[42px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold transition ${
                        settings.biometricEnabled
                          ? 'border-emerald-500 bg-emerald-600 text-white'
                          : 'border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Fingerprint className="h-4 w-4" />
                      <span>
                        {settings.biometricEnabled
                          ? 'Biometric Unlock Enabled'
                          : 'Enable Biometric Unlock'}
                      </span>
                    </button>
                  ) : (
                    <div className="flex min-h-[42px] items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1528] px-3 text-[11px] text-slate-500 dark:text-slate-400">
                      Biometric platform unlock is not supported in this browser.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <form
            onSubmit={(e) => void handleSavePin(e)}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] p-4 space-y-3"
          >
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              {pinMode === 'setup'
                ? 'Set 4 to 6 Digit App PIN'
                : pinMode === 'change'
                  ? 'Change App PIN'
                  : 'Confirm Disable App PIN Lock'}
            </div>

            {(pinMode === 'change' || pinMode === 'disable') && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Current PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={currentPin}
                  onChange={(e) => setCurrentPin(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="Enter current PIN"
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 font-mono text-sm tracking-widest text-slate-900 dark:text-white"
                />
              </div>
            )}

            {pinMode !== 'disable' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    New PIN (4–6 digits)
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="4 to 6 digits"
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 font-mono text-sm tracking-widest text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Confirm New PIN
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="Re-enter PIN"
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 font-mono text-sm tracking-widest text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={securityBusy}
                className={`min-h-[40px] rounded-xl px-4 text-xs font-semibold text-white disabled:opacity-50 ${
                  pinMode === 'disable'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-[#0B1528] dark:bg-emerald-600'
                }`}
              >
                {pinMode === 'disable' ? 'Confirm Disable PIN' : 'Save PIN'}
              </button>
              <button
                type="button"
                onClick={resetPinForm}
                className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Owner Capital & Safety Reserve Settings */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <PiggyBank className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Owner Capital &amp; Safety Reserve
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Money you put into the business increases cash and invested capital — it is never
                counted as sales revenue or profit.
              </p>
            </div>
          </div>

          <span className="font-mono tabular-nums text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
            Total Put In: {formatKsh(totalOwnerCapital)}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Add Owner Capital Entry */}
          <div className="space-y-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1528] p-4">
            <div className="text-xs font-bold text-slate-900 dark:text-white">
              Record Money Put Into Business
            </div>

            {capMessage && (
              <div
                className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                  capMessage.type === 'success'
                    ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                    : 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300'
                }`}
              >
                {capMessage.text}
              </div>
            )}

            <form onSubmit={(e) => void handleAddOwnerCapital(e)} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Amount (KSh)
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    required
                    value={capAmount}
                    onChange={(e) => setCapAmount(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="e.g. 50000"
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 font-mono tabular-nums text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={capDate}
                    onChange={(e) => setCapDate(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 text-xs text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Note
                </label>
                <input
                  type="text"
                  value={capNote}
                  onChange={(e) => setCapNote(e.target.value)}
                  placeholder="e.g. Startup cash or M-Pesa top-up"
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <button
                type="submit"
                disabled={capBusy}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:opacity-95 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                <span>Add Owner Capital</span>
              </button>
            </form>

            {sortedOwnerCapital.length > 0 && (
              <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Recorded Capital Entries
                </div>
                <div className="divide-y divide-slate-200/70 dark:divide-slate-800 max-h-48 overflow-y-auto">
                  {sortedOwnerCapital.map((cap) => (
                    <div
                      key={cap.id}
                      className="flex items-center justify-between gap-2 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-white truncate">
                          {cap.note}
                          {cap.isDemo && (
                            <span className="ml-1.5 rounded bg-slate-200 dark:bg-slate-800 px-1 py-0.5 text-[10px] text-slate-600 dark:text-slate-300">
                              Demo
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {cap.entryRef} · {formatNairobiDate(cap.entryDate)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                          {formatKsh(cap.amount)}
                        </span>
                        {confirmDeleteCapId === cap.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                void deleteOwnerCapitalEntry(cap.id);
                                setConfirmDeleteCapId(null);
                              }}
                              className="rounded-lg bg-red-600 px-2 py-1 text-[11px] font-semibold text-white"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCapId(null)}
                              className="rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCapId(cap.id)}
                            aria-label={`Remove ${cap.entryRef}`}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/30 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Reserve & Stock Pace Thresholds */}
          <form
            onSubmit={(e) => void handleSaveReserveSettings(e)}
            className="space-y-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1528] p-4 flex flex-col justify-between"
          >
            <div className="space-y-3">
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                Reserve &amp; Stock Pace Rules
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Months of Operating Expenses Reserve
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    value={reserveMonths}
                    onChange={(e) => setReserveMonths(e.target.value.replace(/[^0-9]/g, ''))}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 font-mono tabular-nums text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Extra Fixed Reserve (KSh)
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    value={reserveExtra}
                    onChange={(e) => setReserveExtra(e.target.value.replace(/[^0-9]/g, ''))}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 font-mono tabular-nums text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Slow Mover Threshold (Days w/o Sale)
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={7}
                    step={1}
                    value={slowMoverDays}
                    onChange={(e) => setSlowMoverDays(e.target.value.replace(/[^0-9]/g, ''))}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 font-mono tabular-nums text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Dead Stock Threshold (Days w/o Sale)
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={14}
                    step={1}
                    value={deadStockDays}
                    onChange={(e) => setDeadStockDays(e.target.value.replace(/[^0-9]/g, ''))}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 font-mono tabular-nums text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Used by Safe to Reinvest &amp; Stock Pace
              </span>
              <button
                type="submit"
                className="min-h-[40px] rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:opacity-95 whitespace-nowrap"
              >
                {reserveSaved ? 'Saved' : 'Save Rules'}
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Demonstration Data */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Demonstration Data
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sample Kenyan retail products, FIFO batches, sales, returns, expenses, and capital
                tagged so removal never touches your real records.
              </p>
            </div>
          </div>

          <span
            className={`font-mono tabular-nums text-xs font-semibold px-2.5 py-1 rounded-lg ${
              demoRecordsCount > 0
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {demoRecordsCount > 0 ? `${demoRecordsCount} demo records active` : 'No demo data loaded'}
          </span>
        </div>

        {demoRecordsCount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1528] p-3 text-xs">
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">
                Exclude demo data from calculations &amp; screens
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Hide sample records temporarily without deleting them from local storage.
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                void updateAppSettings({ excludeDemoData: !settings.excludeDemoData })
              }
              className={`min-h-[38px] rounded-xl px-3.5 text-xs font-semibold transition ${
                settings.excludeDemoData
                  ? 'bg-amber-600 text-white'
                  : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] text-slate-800 dark:text-slate-200'
              }`}
            >
              {settings.excludeDemoData ? 'Demo Data Excluded' : 'Demo Data Included'}
            </button>
          </div>
        )}

        {demoMessage && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              demoMessage.type === 'success'
                ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                : 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300'
            }`}
          >
            {demoMessage.text}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={demoBusy}
            onClick={() => void handleLoadDemoData()}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:opacity-95 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            <span>Load demonstration data</span>
          </button>

          {!confirmRemoveDemo ? (
            <button
              type="button"
              disabled={demoBusy || demoRecordsCount === 0}
              onClick={() => setConfirmRemoveDemo(true)}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-red-200 dark:border-red-900/60 px-4 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition disabled:opacity-40"
            >
              <Trash2 className="h-4 w-4" />
              <span>Remove all demonstration data</span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3 py-2">
              <span className="text-xs font-medium text-red-800 dark:text-red-300">
                Remove only tagged demonstration records?
              </span>
              <button
                type="button"
                disabled={demoBusy}
                onClick={() => void handleRemoveDemoData()}
                className="min-h-[34px] rounded-lg bg-red-600 px-3 text-xs font-semibold text-white"
              >
                Confirm Remove
              </button>
              <button
                type="button"
                onClick={() => setConfirmRemoveDemo(false)}
                className="min-h-[34px] rounded-lg border border-red-200 dark:border-red-800 px-3 text-xs font-semibold text-red-700 dark:text-red-300"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Weekly Summary Reminder & Optional Browser Notifications */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Bell className="h-5 w-5 text-[#0B1528] dark:text-emerald-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Weekly Summary Reminder
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                On Mondays (Africa/Nairobi), opening the app shows a dismissible banner:
                &ldquo;Your weekly summary is ready.&rdquo;
              </p>
            </div>
          </div>

          {notificationsSupported && (
            <button
              type="button"
              onClick={async () => {
                setNotifFeedback(null);
                if (settings.weeklyNotificationEnabled) {
                  await updateAppSettings({ weeklyNotificationEnabled: false });
                  setNotifFeedback('Optional Monday browser notification turned off.');
                  return;
                }
                try {
                  const permission =
                    Notification.permission === 'granted'
                      ? 'granted'
                      : await Notification.requestPermission();
                  if (permission === 'granted') {
                    await updateAppSettings({ weeklyNotificationEnabled: true });
                    setNotifFeedback(
                      'Optional Monday browser notification enabled when opening the app.'
                    );
                  } else {
                    await updateAppSettings({ weeklyNotificationEnabled: false });
                    setNotifFeedback(
                      'Notification permission was not granted. The in-app Monday banner will still appear.'
                    );
                  }
                } catch {
                  setNotifFeedback(
                    'Browser notifications are unavailable here. The in-app Monday banner will still appear.'
                  );
                }
              }}
              className={`min-h-[40px] rounded-xl px-4 py-2 text-xs font-semibold transition whitespace-nowrap ${
                settings.weeklyNotificationEnabled
                  ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                  : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {settings.weeklyNotificationEnabled
                ? 'Browser Notification On'
                : 'Enable Monday Notification'}
            </button>
          )}
        </div>

        <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          {notificationsSupported
            ? 'Note: Offline PWAs cannot schedule background push notifications reliably, so browser notifications may not always appear when the app is closed. The in-app Monday banner is always your reliable reminder.'
            : 'Browser notifications are not supported in this browser, so the in-app Monday banner is used whenever you open the app on Mondays.'}
        </p>

        {notifFeedback && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] px-3 py-2 text-xs text-slate-700 dark:text-slate-200">
            {notifFeedback}
          </div>
        )}
      </section>

      {/* Android PWA Installation Instructions */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-2.5">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
          Install on Android Phone
        </h2>
        <ol className="space-y-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          <li>
            1. Build the production bundle with <code className="font-mono">npm run build</code>{' '}
            and deploy the generated <code className="font-mono">dist/</code> folder to any HTTPS
            static host (such as Cloudflare Pages, Netlify, Vercel, or GitHub Pages).
          </li>
          <li>
            2. Open the HTTPS URL once in Chrome on your Android phone and wait a few seconds until
            Settings shows <strong>Offline ready</strong>.
          </li>
          <li>
            3. Tap <strong>Install App</strong> above (or Chrome Menu → Add to Home screen →
            Install) to run offline with zero internet required.
          </li>
        </ol>
      </section>
    </div>
  );
};
