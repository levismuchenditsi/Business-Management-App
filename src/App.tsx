import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BarChart3,
  BookOpen,
  Boxes,
  Calculator,
  Calendar,
  ClipboardList,
  Download,
  LayoutDashboard,
  LineChart,
  Lock,
  Moon,
  Package,
  Plus,
  ReceiptText,
  Settings as SettingsIcon,
  ShoppingBag,
  Sun,
  TrendingUp,
  WifiOff,
  X,
} from 'lucide-react';
import {
  acceptPriceChangeFromReminder,
  db,
  DEFAULT_SETTINGS,
  dismissPriceChangeReminder,
  ensureDefaultExpenseCategories,
  ensureDefaultSettings,
  exportBackupPayload,
  keepCurrentPriceFromReminder,
  updateAppSettings,
} from './db/database';
import type {
  EntryKind,
  ExpenseEntry,
  NavTab,
  PriceChangeReminder,
  Product,
  Sale,
  StockPurchase,
} from './types/business';
import { useOfflineAndStorage } from './hooks/useOfflineAndStorage';
import { formatKsh } from './utils/money';
import { PWAInstallButton } from './components/PWAInstallButton';
import { LockScreen } from './components/LockScreen';
import { ProductFormModal } from './components/ProductFormModal';
import { StockPurchaseModal } from './components/StockPurchaseModal';
import { SaleFormModal } from './components/SaleFormModal';
import { ReceivePaymentModal } from './components/ReceivePaymentModal';
import { CustomerReturnModal } from './components/CustomerReturnModal';
import { StockAdjustmentModal } from './components/StockAdjustmentModal';
import { PhysicalStockCountModal } from './components/PhysicalStockCountModal';
import { ExpenseFormModal } from './components/ExpenseFormModal';
import { ExpenseCategoriesModal } from './components/ExpenseCategoriesModal';
import { SupplierPaymentModal } from './components/SupplierPaymentModal';
import { QuickAddSheet } from './components/QuickAddSheet';
import { DashboardView } from './views/DashboardView';
import { PerformanceView } from './views/PerformanceView';
import { ProductsView } from './views/ProductsView';
import { InventoryView } from './views/InventoryView';
import { PricingCalculatorView } from './views/PricingCalculatorView';
import { SalesView } from './views/SalesView';
import { ExpensesView } from './views/ExpensesView';
import { LedgerView } from './views/LedgerView';
import { ReportsView } from './views/ReportsView';
import { SettingsView } from './views/SettingsView';
import { WeeklySummaryView } from './views/WeeklySummaryView';
import { OrdersView } from './views/OrdersView';
import { formatNairobiDate, getNairobiTodayDate } from './utils/format';
import { addDaysYmd, filterBusinessDataForDemoMode } from './utils/performance';
import { computeBackupReminderStatus } from './utils/security';
import {
  getCurrentWeekStart,
  getLastCompletedWeekStart,
  isNairobiMonday,
} from './utils/weeklySummary';

const BOTTOM_NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'performance', label: 'Performance', icon: LineChart },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'orders', label: 'Orders', icon: ClipboardList },
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'sales', label: 'Sales', icon: ShoppingBag },
  { id: 'expenses', label: 'Expenses', icon: ReceiptText },
  { id: 'ledger', label: 'Ledger', icon: BookOpen },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];

const SIDEBAR_NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'weekly_summary', label: 'Weekly Summary', icon: Calendar },
  { id: 'performance', label: 'Performance', icon: LineChart },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'orders', label: 'Orders', icon: ClipboardList },
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'pricing', label: 'Pricing Calculator', icon: Calculator },
  { id: 'sales', label: 'Sales', icon: ShoppingBag },
  { id: 'expenses', label: 'Expenses', icon: ReceiptText },
  { id: 'ledger', label: 'Ledger', icon: BookOpen },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [productToEdit, setProductToEdit] = useState<Product | null>(null);
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [preselectedProductId, setPreselectedProductId] = useState<string | null>(null);
  const [purchaseToEdit, setPurchaseToEdit] = useState<StockPurchase | null>(null);
  const [calculatorProductId, setCalculatorProductId] = useState<string | null>(null);
  const [saleModalOpen, setSaleModalOpen] = useState(false);
  const [saleToEdit, setSaleToEdit] = useState<Sale | null>(null);
  const [saleForPayment, setSaleForPayment] = useState<Sale | null>(null);
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [returnInitialSaleId, setReturnInitialSaleId] = useState<string | null>(null);
  const [adjustmentModalOpen, setAdjustmentModalOpen] = useState(false);
  const [adjustmentProductId, setAdjustmentProductId] = useState<string | null>(null);
  const [stockCountModalOpen, setStockCountModalOpen] = useState(false);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expenseToEdit, setExpenseToEdit] = useState<ExpenseEntry | null>(null);
  const [expenseInitialKind, setExpenseInitialKind] = useState<EntryKind>('operating_expense');
  const [categoriesModalOpen, setCategoriesModalOpen] = useState(false);
  const [purchaseForPayment, setPurchaseForPayment] = useState<StockPurchase | null>(null);

  const storageStatus = useOfflineAndStorage();
  const autoReloadTriggeredRef = useRef(false);

  const hasOpenForm =
    saleModalOpen ||
    purchaseModalOpen ||
    expenseModalOpen ||
    productModalOpen ||
    saleForPayment !== null ||
    returnModalOpen ||
    adjustmentModalOpen ||
    stockCountModalOpen ||
    purchaseForPayment !== null ||
    categoriesModalOpen;

  const { needsRefreshForUpdate, applyUpdate } = storageStatus;

  useEffect(() => {
    if (!needsRefreshForUpdate || hasOpenForm || autoReloadTriggeredRef.current) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (autoReloadTriggeredRef.current) return;
      autoReloadTriggeredRef.current = true;
      void applyUpdate();
    }, 300);
    return () => window.clearTimeout(timer);
  }, [needsRefreshForUpdate, applyUpdate, hasOpenForm]);

  const products = useLiveQuery(() => db.products.toArray(), [], []);
  const purchases = useLiveQuery(() => db.purchases.toArray(), [], []);
  const batches = useLiveQuery(() => db.batches.toArray(), [], []);
  const sales = useLiveQuery(() => db.sales.toArray(), [], []);
  const salePayments = useLiveQuery(() => db.salePayments.toArray(), [], []);
  const saleReversals = useLiveQuery(() => db.saleReversals.toArray(), [], []);
  const customerReturns = useLiveQuery(() => db.customerReturns.toArray(), [], []);
  const stockAdjustments = useLiveQuery(() => db.stockAdjustments.toArray(), [], []);
  const stockCounts = useLiveQuery(() => db.stockCounts.toArray(), [], []);
  const expenseCategories = useLiveQuery(() => db.expenseCategories.toArray(), [], []);
  const expenses = useLiveQuery(() => db.expenses.toArray(), [], []);
  const expenseReversals = useLiveQuery(() => db.expenseReversals.toArray(), [], []);
  const supplierPayments = useLiveQuery(() => db.supplierPayments.toArray(), [], []);
  const ownerCapital = useLiveQuery(() => db.ownerCapital.toArray(), [], []);
  const ownerWithdrawals = useLiveQuery(() => db.ownerWithdrawals.toArray(), [], []);
  const priceChangeReminders = useLiveQuery(() => db.priceChangeReminders.toArray(), [], []);
  const settingsRecord = useLiveQuery(() => db.settings.get('default'), [], undefined);
  const isSettingsLoaded = settingsRecord !== undefined;
  const settings = useMemo(
    () => (settingsRecord ? { ...DEFAULT_SETTINGS, ...settingsRecord } : DEFAULT_SETTINGS),
    [settingsRecord]
  );

  const [isLocked, setIsLocked] = useState(false);
  const initialLockCheckedRef = useRef(false);
  const lastActivityRef = useRef<number>(Date.now());
  const [backupReminderDismissed, setBackupReminderDismissed] = useState(false);
  const [priceUpdateNotice, setPriceUpdateNotice] = useState<string | null>(null);

  const demoRecordsCount =
    products.filter((r) => r.isDemo).length +
    purchases.filter((r) => r.isDemo).length +
    batches.filter((r) => r.isDemo).length +
    sales.filter((r) => r.isDemo).length +
    salePayments.filter((r) => r.isDemo).length +
    saleReversals.filter((r) => r.isDemo).length +
    customerReturns.filter((r) => r.isDemo).length +
    stockAdjustments.filter((r) => r.isDemo).length +
    stockCounts.filter((r) => r.isDemo).length +
    expenses.filter((r) => r.isDemo).length +
    expenseReversals.filter((r) => r.isDemo).length +
    supplierPayments.filter((r) => r.isDemo).length +
    ownerCapital.filter((r) => r.isDemo).length +
    ownerWithdrawals.filter((r) => r.isDemo).length +
    priceChangeReminders.filter((r) => r.isDemo).length;

  const activeData = useMemo(
    () =>
      filterBusinessDataForDemoMode(
        {
          products,
          purchases,
          batches,
          sales,
          salePayments,
          saleReversals,
          customerReturns,
          stockAdjustments,
          stockCounts,
          expenses,
          expenseReversals,
          supplierPayments,
          ownerCapital,
          ownerWithdrawals,
        },
        Boolean(settings.excludeDemoData)
      ),
    [
      products,
      purchases,
      batches,
      sales,
      salePayments,
      saleReversals,
      customerReturns,
      stockAdjustments,
      stockCounts,
      expenses,
      expenseReversals,
      supplierPayments,
      ownerCapital,
      ownerWithdrawals,
      settings.excludeDemoData,
    ]
  );

  useEffect(() => {
    void ensureDefaultSettings();
    void ensureDefaultExpenseCategories();
  }, []);

  // Lock immediately on open if PIN protection is configured
  useEffect(() => {
    if (!isSettingsLoaded || initialLockCheckedRef.current) return;
    initialLockCheckedRef.current = true;
    if (settings.pinEnabled && settings.pinHash && settings.pinSalt) {
      setIsLocked(true);
    }
  }, [isSettingsLoaded, settings.pinEnabled, settings.pinHash, settings.pinSalt]);

  // Auto-lock after inactivity or returning to the app after the idle timeout
  useEffect(() => {
    if (!settings.pinEnabled || !settings.pinHash || !settings.pinSalt) {
      setIsLocked(false);
      return;
    }

    const minutes = settings.inactivityLockMinutes ?? 5;
    if (minutes <= 0) return;
    const timeoutMs = minutes * 60_000;

    const markActive = () => {
      lastActivityRef.current = Date.now();
    };

    const checkIdle = () => {
      if (!isLocked && Date.now() - lastActivityRef.current >= timeoutMs) {
        setIsLocked(true);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkIdle();
      }
    };

    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart', 'scroll'];
    for (const ev of events) {
      window.addEventListener(ev, markActive, { passive: true });
    }
    document.addEventListener('visibilitychange', handleVisibility);
    const interval = window.setInterval(checkIdle, 15_000);

    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, markActive);
      }
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(interval);
    };
  }, [settings.pinEnabled, settings.pinHash, settings.pinSalt, settings.inactivityLockMinutes, isLocked]);

  useEffect(() => {
    const isDark = settings.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#070E1B' : '#0B1528');
    }
  }, [settings.theme]);

  const toggleTheme = () => {
    void updateAppSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' });
  };

  const hasBusinessData =
    products.length > 0 ||
    purchases.length > 0 ||
    sales.length > 0 ||
    expenses.length > 0;

  const nairobiToday = getNairobiTodayDate();
  const currentWeekMonday = getCurrentWeekStart(nairobiToday);
  const lastCompletedMonday = getLastCompletedWeekStart(nairobiToday);
  const mondayReady = isNairobiMonday(nairobiToday);
  const showMondayBanner =
    isSettingsLoaded &&
    mondayReady &&
    hasBusinessData &&
    settings.mondayBannerDismissedForWeek !== currentWeekMonday;

  // Optional Monday browser notification when user explicitly opted in and browser supports it
  useEffect(() => {
    if (
      !isSettingsLoaded ||
      !mondayReady ||
      !hasBusinessData ||
      !settings.weeklyNotificationEnabled ||
      settings.weeklyNotificationLastSentWeek === currentWeekMonday
    ) {
      return;
    }
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
    if (Notification.permission !== 'granted') return;

    void updateAppSettings({ weeklyNotificationLastSentWeek: currentWeekMonday }).then(() => {
      try {
        new Notification(settings.businessName || 'My Business Manager', {
          body: 'Your weekly summary is ready.',
          icon: '/pwa-192x192.png',
        });
      } catch {
        // Ignore browser notification errors in restricted contexts
      }
    });
  }, [
    isSettingsLoaded,
    mondayReady,
    hasBusinessData,
    settings.weeklyNotificationEnabled,
    settings.weeklyNotificationLastSentWeek,
    settings.businessName,
    currentWeekMonday,
  ]);

  const backupReminderStatus = useMemo(
    () => computeBackupReminderStatus(settings, hasBusinessData),
    [settings, hasBusinessData]
  );

  const handleQuickExportBackup = async () => {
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
    setBackupReminderDismissed(false);
  };

  const visiblePriceChangeReminders = useMemo(() => {
    const activeProductIds = new Set(activeData.products.map((p) => p.id));
    const activeSaleIds = new Set(
      activeData.sales.filter((s) => s.status === 'active').map((s) => s.id)
    );
    return priceChangeReminders
      .filter((r) => activeProductIds.has(r.productId) && activeSaleIds.has(r.saleId))
      .sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''));
  }, [priceChangeReminders, activeData.products, activeData.sales]);

  const handleUpdatePriceFromReminder = async (reminder: PriceChangeReminder) => {
    await acceptPriceChangeFromReminder(reminder);
    setPriceUpdateNotice(
      `Updated selling price for ${reminder.productName} to ${formatKsh(reminder.suggestedPrice)}.`
    );
  };

  const handleKeepCurrentPriceFromReminder = async (reminder: PriceChangeReminder) => {
    await keepCurrentPriceFromReminder(reminder);
    setPriceUpdateNotice(
      `Kept selling price for ${reminder.productName} at ${formatKsh(reminder.currentSellingPrice)}.`
    );
  };

  const handleDismissPriceReminder = async (reminderId: string) => {
    await dismissPriceChangeReminder(reminderId);
  };

  const openNewProduct = () => {
    setProductToEdit(null);
    setProductModalOpen(true);
  };

  const openEditProduct = (product: Product) => {
    setProductToEdit(product);
    setProductModalOpen(true);
  };

  const openStockPurchase = (productId?: string) => {
    setPurchaseToEdit(null);
    setPreselectedProductId(productId ?? null);
    setPurchaseModalOpen(true);
  };

  const openEditPurchase = (purchase: StockPurchase) => {
    setPreselectedProductId(null);
    setPurchaseToEdit(purchase);
    setPurchaseModalOpen(true);
  };

  const openPricingForProduct = (productId: string) => {
    setCalculatorProductId(productId);
    setActiveTab('pricing');
  };

  const openNewSale = () => {
    setSaleToEdit(null);
    setSaleModalOpen(true);
  };

  const openEditSale = (sale: Sale) => {
    setSaleToEdit(sale);
    setSaleModalOpen(true);
  };

  const openCustomerReturn = (sale?: Sale) => {
    setReturnInitialSaleId(sale?.id ?? null);
    setReturnModalOpen(true);
  };

  const openStockAdjustment = (productId?: string) => {
    setAdjustmentProductId(productId ?? null);
    setAdjustmentModalOpen(true);
  };

  const openPhysicalCount = () => {
    setStockCountModalOpen(true);
  };

  const openNewExpense = (kind: EntryKind = 'operating_expense') => {
    setExpenseToEdit(null);
    setExpenseInitialKind(kind);
    setExpenseModalOpen(true);
  };

  const openEditExpense = (entry: ExpenseEntry) => {
    setExpenseToEdit(entry);
    setExpenseInitialKind(entry.entryKind);
    setExpenseModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#070E1B] dark:text-slate-100 lg:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 bg-[#0B1528] text-white border-r border-slate-800/80 z-30">
        <div className="flex h-16 items-center gap-3 px-5 border-b border-white/10">
          <img
            src="/icon.svg"
            alt="My Business Manager"
            className="h-8 w-8 rounded-lg shrink-0"
          />
          <span className="text-sm font-bold tracking-tight whitespace-nowrap truncate">
            {settings.businessName}
          </span>
        </div>

        <div className="p-4">
          <button
            type="button"
            onClick={() => setQuickAddOpen(true)}
            className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" />
            <span>Quick Add</span>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 space-y-1">
          {SIDEBAR_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full min-h-[44px] items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition whitespace-nowrap ${
                  active
                    ? 'bg-white/12 text-white font-semibold'
                    : 'text-slate-300 hover:bg-white/6 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                  />
                  <span>{item.label}</span>
                </span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-300">
              {storageStatus.offlineCacheState === 'ready'
                ? 'Offline ready'
                : 'Preparing cache...'}
            </span>
            <div className="flex items-center gap-1.5">
              {settings.pinEnabled && (
                <button
                  type="button"
                  onClick={() => setIsLocked(true)}
                  aria-label="Lock app"
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-slate-200 hover:bg-white/15 transition"
                >
                  <Lock className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle light or dark theme"
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-slate-200 hover:bg-white/15 transition"
              >
                {settings.theme === 'dark' ? (
                  <Sun className="h-4 w-4" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
          <PWAInstallButton compact />
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/95 dark:bg-[#0B1528]/95 backdrop-blur-md px-4 lg:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/icon.svg"
            alt="My Business Manager"
            className="h-7 w-7 rounded-lg shrink-0"
          />
          <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-white truncate">
            {settings.businessName}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <PWAInstallButton compact />
          {settings.pinEnabled && (
            <button
              type="button"
              onClick={() => setIsLocked(true)}
              aria-label="Lock app"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              <Lock className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('pricing')}
            aria-label="Open Pricing Calculator"
            className={`flex h-10 w-10 items-center justify-center rounded-xl transition ${
              activeTab === 'pricing'
                ? 'bg-[#0B1528] text-white dark:bg-emerald-600'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Calculator className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            {settings.theme === 'dark' ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 lg:pl-64 pb-24 lg:pb-10">
        {!storageStatus.isOnline && (
          <div className="bg-amber-600 px-4 py-1.5 text-center text-xs font-medium text-white flex items-center justify-center gap-2">
            <WifiOff className="h-3.5 w-3.5" />
            <span>Offline Mode — All data is saved locally on your device.</span>
          </div>
        )}

        <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
          {visiblePriceChangeReminders.length > 0 && (
            <div className="mb-5 space-y-2.5">
              {visiblePriceChangeReminders.map((reminder) => (
                <div
                  key={reminder.id}
                  role="status"
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-amber-300 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/35 px-4 py-3.5 text-xs shadow-xs"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <TrendingUp className="h-4 w-4 text-amber-700 dark:text-amber-400 mt-0.5 shrink-0" />
                    <div className="space-y-1">
                      <div className="font-bold text-amber-950 dark:text-amber-200">
                        Price-Change Reminder · {reminder.saleRef}
                      </div>
                      <p className="text-amber-900 dark:text-amber-200 leading-relaxed">
                        Your old stock of <strong>{reminder.productName}</strong> is finished. New
                        stock costs{' '}
                        <strong className="font-mono tabular-nums">
                          {formatKsh(reminder.newLandedCostPerUnit)}
                        </strong>{' '}
                        per unit. Suggested price at your target markup is{' '}
                        <strong className="font-mono tabular-nums">
                          {formatKsh(reminder.suggestedPrice)}
                        </strong>
                        . Update the selling price?
                      </p>
                      <div className="text-[11px] text-amber-800/90 dark:text-amber-300/90 font-mono tabular-nums">
                        Current selling price: {formatKsh(reminder.currentSellingPrice)} · Target
                        markup: {reminder.targetMarkupPct}%
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleUpdatePriceFromReminder(reminder)}
                      className="inline-flex min-h-[38px] items-center justify-center rounded-lg bg-[#0B1528] dark:bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:opacity-95 transition whitespace-nowrap"
                    >
                      Update price
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleKeepCurrentPriceFromReminder(reminder)}
                      className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-[#111E36] px-3.5 text-xs font-semibold text-amber-950 dark:text-amber-200 hover:bg-amber-100/60 dark:hover:bg-amber-900/30 transition whitespace-nowrap"
                    >
                      Keep current price
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDismissPriceReminder(reminder.id)}
                      aria-label="Dismiss price-change reminder"
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {priceUpdateNotice && (
            <div className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-xs font-medium text-emerald-900 dark:text-emerald-200">
              <span>{priceUpdateNotice}</span>
              <button
                type="button"
                onClick={() => setPriceUpdateNotice(null)}
                aria-label="Dismiss price update notice"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {showMondayBanner && activeTab !== 'weekly_summary' && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-xs">
              <div className="flex items-start gap-2.5">
                <Calendar className="h-4 w-4 text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0" />
                <div className="space-y-0.5">
                  <div className="font-bold text-emerald-950 dark:text-emerald-200">
                    Your weekly summary is ready.
                  </div>
                  <div className="text-emerald-800 dark:text-emerald-300">
                    Review {formatNairobiDate(lastCompletedMonday)} –{' '}
                    {formatNairobiDate(addDaysYmd(lastCompletedMonday, 6))} in plain language.
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('weekly_summary')}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  <span>Open Weekly Summary</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void updateAppSettings({ mondayBannerDismissedForWeek: currentWeekMonday })
                  }
                  aria-label="Dismiss weekly summary banner"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {storageStatus.needsRefreshForUpdate && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-xs">
              <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                New version ready
              </span>
              <button
                type="button"
                onClick={() => void storageStatus.applyUpdate()}
                className="min-h-[36px] rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 transition"
              >
                Reload
              </button>
            </div>
          )}

          {backupReminderStatus.shouldRemind && !backupReminderDismissed && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs">
              <div className="space-y-0.5">
                <div className="font-semibold text-amber-900 dark:text-amber-200">
                  Backup Reminder ({backupReminderStatus.lastBackupLabel})
                </div>
                <div className="text-amber-800 dark:text-amber-300">
                  {backupReminderStatus.daysSinceBackup === null
                    ? 'You have business data stored on this device with no backup exported yet.'
                    : `It has been ${backupReminderStatus.daysSinceBackup} days since your last JSON backup.`}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleQuickExportBackup()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0B1528] dark:bg-emerald-600 px-3 text-xs font-semibold text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export Backup</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className="min-h-[36px] rounded-lg border border-amber-300 dark:border-amber-800 px-3 text-xs font-semibold text-amber-900 dark:text-amber-200"
                >
                  Settings
                </button>
                <button
                  type="button"
                  onClick={() => setBackupReminderDismissed(true)}
                  aria-label="Dismiss backup reminder"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
          {activeTab === 'dashboard' && (
            <DashboardView
              businessName={settings.businessName}
              isDark={settings.theme === 'dark'}
              products={activeData.products}
              batches={activeData.batches}
              purchases={activeData.purchases}
              sales={activeData.sales}
              salePayments={activeData.salePayments}
              customerReturns={activeData.customerReturns}
              expenses={activeData.expenses}
              stockAdjustments={activeData.stockAdjustments}
              supplierPayments={activeData.supplierPayments}
              onNavigate={setActiveTab}
              onAddProduct={openNewProduct}
              onAddStockPurchase={openStockPurchase}
              onAddSale={openNewSale}
            />
          )}

          {activeTab === 'weekly_summary' && (
            <WeeklySummaryView
              settings={settings}
              products={activeData.products}
              purchases={activeData.purchases}
              batches={activeData.batches}
              sales={activeData.sales}
              salePayments={activeData.salePayments}
              customerReturns={activeData.customerReturns}
              expenses={activeData.expenses}
              stockAdjustments={activeData.stockAdjustments}
              supplierPayments={activeData.supplierPayments}
              ownerCapital={activeData.ownerCapital}
              ownerWithdrawals={activeData.ownerWithdrawals ?? []}
              demoRecordsCount={demoRecordsCount}
              onNavigate={setActiveTab}
              onAddStockPurchase={openStockPurchase}
            />
          )}

          {activeTab === 'performance' && (
            <PerformanceView
              isDark={settings.theme === 'dark'}
              settings={settings}
              products={activeData.products}
              purchases={activeData.purchases}
              batches={activeData.batches}
              sales={activeData.sales}
              salePayments={activeData.salePayments}
              customerReturns={activeData.customerReturns}
              expenses={activeData.expenses}
              stockAdjustments={activeData.stockAdjustments}
              supplierPayments={activeData.supplierPayments}
              ownerCapital={activeData.ownerCapital}
              ownerWithdrawals={activeData.ownerWithdrawals ?? []}
              demoRecordsCount={demoRecordsCount}
              onNavigate={setActiveTab}
              onAddStockPurchase={openStockPurchase}
            />
          )}

          {activeTab === 'products' && (
            <ProductsView
              products={activeData.products}
              batches={activeData.batches}
              onAddProduct={openNewProduct}
              onEditProduct={openEditProduct}
              onRestockProduct={openStockPurchase}
              onCalculateProduct={openPricingForProduct}
            />
          )}

          {activeTab === 'orders' && (
            <OrdersView
              purchases={activeData.purchases}
              supplierPayments={activeData.supplierPayments}
              stockAdjustments={activeData.stockAdjustments}
              onAddStockPurchase={() => openStockPurchase()}
              onEditPurchase={openEditPurchase}
              onPaySupplier={(purchase) => setPurchaseForPayment(purchase)}
            />
          )}

          {activeTab === 'inventory' && (
            <InventoryView
              products={activeData.products}
              batches={activeData.batches}
              purchases={activeData.purchases}
              sales={activeData.sales}
              saleReversals={activeData.saleReversals}
              customerReturns={activeData.customerReturns}
              stockAdjustments={activeData.stockAdjustments}
              stockCounts={activeData.stockCounts}
              supplierPayments={activeData.supplierPayments}
              onAddStockPurchase={openStockPurchase}
              onEditPurchase={openEditPurchase}
              onOpenStockAdjustment={openStockAdjustment}
              onOpenPhysicalCount={openPhysicalCount}
              onOpenCustomerReturn={() => openCustomerReturn()}
              onPaySupplier={(purchase) => setPurchaseForPayment(purchase)}
              onOpenOrders={() => setActiveTab('orders')}
            />
          )}

          {activeTab === 'pricing' && (
            <PricingCalculatorView
              products={activeData.products}
              batches={activeData.batches}
              initialProductId={calculatorProductId}
            />
          )}

          {activeTab === 'sales' && (
            <SalesView
              sales={activeData.sales}
              salePayments={activeData.salePayments}
              saleReversals={activeData.saleReversals}
              customerReturns={activeData.customerReturns}
              onNewSale={openNewSale}
              onEditSale={openEditSale}
              onReceivePayment={(sale) => setSaleForPayment(sale)}
              onRecordReturn={(sale) => openCustomerReturn(sale)}
            />
          )}

          {activeTab === 'expenses' && (
            <ExpensesView
              expenses={activeData.expenses}
              expenseCategories={expenseCategories}
              expenseReversals={activeData.expenseReversals}
              purchases={activeData.purchases}
              supplierPayments={activeData.supplierPayments}
              sales={activeData.sales}
              customerReturns={activeData.customerReturns}
              stockAdjustments={activeData.stockAdjustments}
              onAddExpense={openNewExpense}
              onEditExpense={openEditExpense}
              onManageCategories={() => setCategoriesModalOpen(true)}
              onPaySupplier={(purchase) => setPurchaseForPayment(purchase)}
              onOpenLedger={() => setActiveTab('ledger')}
            />
          )}

          {activeTab === 'ledger' && (
            <LedgerView
              purchases={activeData.purchases}
              sales={activeData.sales}
              salePayments={activeData.salePayments}
              saleReversals={activeData.saleReversals}
              customerReturns={activeData.customerReturns}
              stockAdjustments={activeData.stockAdjustments}
              expenses={activeData.expenses}
              expenseReversals={activeData.expenseReversals}
              expenseCategories={expenseCategories}
              supplierPayments={activeData.supplierPayments}
              ownerCapital={activeData.ownerCapital}
              ownerWithdrawals={activeData.ownerWithdrawals ?? []}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsView
              businessName={settings.businessName}
              products={activeData.products}
              purchases={activeData.purchases}
              batches={activeData.batches}
              sales={activeData.sales}
              salePayments={activeData.salePayments}
              customerReturns={activeData.customerReturns}
              stockAdjustments={activeData.stockAdjustments}
              expenses={activeData.expenses}
              expenseCategories={expenseCategories}
              supplierPayments={activeData.supplierPayments}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              storageStatus={storageStatus}
              productsCount={products.length}
              purchasesCount={purchases.length}
              batchesCount={batches.length}
              salesCount={sales.length}
              returnsCount={customerReturns.length}
              adjustmentsCount={stockAdjustments.length}
              expensesCount={expenses.length}
              supplierPaymentsCount={supplierPayments.length}
              ownerCapitalEntries={ownerCapital}
              ownerWithdrawalsCount={ownerWithdrawals.length}
              demoRecordsCount={demoRecordsCount}
              onLockNow={() => setIsLocked(true)}
            />
          )}
        </div>
      </main>

      {/* Floating "+" Action Button */}
      <button
        type="button"
        onClick={() => setQuickAddOpen(true)}
        aria-label="Add sale, expense, or stock purchase"
        className="fixed bottom-20 right-4 lg:bottom-8 lg:right-8 z-40 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0B1528] dark:bg-emerald-600 text-white shadow-lg shadow-slate-900/20 transition hover:scale-[1.03] active:scale-[0.96]"
      >
        <Plus className="h-6 w-6" />
      </button>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Primary bottom navigation"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B1528]/95 backdrop-blur-md pb-safe lg:hidden"
      >
        <div className="flex items-stretch overflow-x-auto no-scrollbar md:grid md:grid-cols-10 h-16">
          {BOTTOM_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex min-w-[60px] flex-1 shrink-0 flex-col items-center justify-center gap-1 px-1.5 transition whitespace-nowrap ${
                  active
                    ? 'text-[#0B1528] dark:text-emerald-400 font-semibold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="text-[10px] tracking-tight leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals & Action Sheets */}
      <QuickAddSheet
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        onAddSale={openNewSale}
        onAddStockPurchase={() => openStockPurchase()}
        onAddProduct={openNewProduct}
        onAddExpense={() => openNewExpense('operating_expense')}
        onOpenCustomerReturn={() => openCustomerReturn()}
        onOpenStockAdjustment={() => openStockAdjustment()}
        onOpenPhysicalCount={openPhysicalCount}
        onOpenCalculator={() => setActiveTab('pricing')}
        onOpenLedger={() => setActiveTab('ledger')}
        onOpenOrders={() => setActiveTab('orders')}
      />

      <ProductFormModal
        open={productModalOpen}
        productToEdit={productToEdit}
        batches={activeData.batches}
        defaultMarkupPct={settings.defaultMarkupPct}
        onClose={() => setProductModalOpen(false)}
      />

      <StockPurchaseModal
        open={purchaseModalOpen}
        products={activeData.products}
        purchases={activeData.purchases}
        supplierPayments={activeData.supplierPayments}
        settings={settings}
        preselectedProductId={preselectedProductId}
        purchaseToEdit={purchaseToEdit}
        onClose={() => {
          setPurchaseModalOpen(false);
          setPurchaseToEdit(null);
        }}
        onOpenAddProduct={openNewProduct}
      />

      <SaleFormModal
        open={saleModalOpen}
        products={activeData.products}
        batches={activeData.batches}
        saleToEdit={saleToEdit}
        onClose={() => setSaleModalOpen(false)}
        onSaved={(_savedSale, reminders) => {
          if (reminders.length > 0) {
            setPriceUpdateNotice(null);
          }
          setActiveTab('sales');
        }}
      />

      <ReceivePaymentModal
        sale={saleForPayment}
        customerReturns={activeData.customerReturns}
        onClose={() => setSaleForPayment(null)}
      />

      <CustomerReturnModal
        open={returnModalOpen}
        sales={activeData.sales}
        customerReturns={activeData.customerReturns}
        initialSaleId={returnInitialSaleId}
        onClose={() => setReturnModalOpen(false)}
      />

      <StockAdjustmentModal
        open={adjustmentModalOpen}
        products={activeData.products}
        batches={activeData.batches}
        preselectedProductId={adjustmentProductId}
        onClose={() => setAdjustmentModalOpen(false)}
      />

      <PhysicalStockCountModal
        open={stockCountModalOpen}
        products={activeData.products}
        batches={activeData.batches}
        onClose={() => setStockCountModalOpen(false)}
      />

      <ExpenseFormModal
        open={expenseModalOpen}
        categories={expenseCategories}
        entryToEdit={expenseToEdit}
        initialEntryKind={expenseInitialKind}
        onClose={() => setExpenseModalOpen(false)}
        onOpenManageCategories={() => setCategoriesModalOpen(true)}
        onSaved={() => setActiveTab('expenses')}
      />

      <ExpenseCategoriesModal
        open={categoriesModalOpen}
        categories={expenseCategories}
        onClose={() => setCategoriesModalOpen(false)}
      />

      <SupplierPaymentModal
        purchase={purchaseForPayment}
        supplierPayments={activeData.supplierPayments}
        onClose={() => setPurchaseForPayment(null)}
      />

      {!isSettingsLoaded && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-[#0B1528] text-white">
          <div className="text-xs font-medium text-slate-300">Loading local records...</div>
        </div>
      )}

      {isLocked && settings.pinEnabled && settings.pinHash && settings.pinSalt && (
        <LockScreen
          businessName={settings.businessName}
          pinHash={settings.pinHash}
          pinSalt={settings.pinSalt}
          pinLength={settings.pinLength ?? 4}
          biometricEnabled={settings.biometricEnabled}
          biometricCredentialId={settings.biometricCredentialId}
          onUnlocked={() => {
            lastActivityRef.current = Date.now();
            setIsLocked(false);
          }}
        />
      )}
    </div>
  );
}
