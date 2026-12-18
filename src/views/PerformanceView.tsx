import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Coins,
  Eye,
  EyeOff,
  Info,
  Package,
  PiggyBank,
  Plus,
  ShoppingCart,
  Trash2,
  TrendingDown,
  TrendingUp,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  CustomerReturn,
  DashboardDatePreset,
  ExpenseEntry,
  InventoryBatch,
  NavTab,
  OwnerCapitalEntry,
  OwnerWithdrawalEntry,
  Product,
  Sale,
  SalePayment,
  StockAdjustment,
  StockPurchase,
  SupplierPayment,
} from '../types/business';
import {
  addOwnerCapitalEntry,
  addOwnerWithdrawalEntry,
  deleteOwnerWithdrawalEntry,
  updateAppSettings,
} from '../db/database';
import { OfflineChart } from '../components/OfflineChart';
import { resolveDashboardDateRange } from '../utils/dashboard';
import { formatNairobiDate, getNairobiTodayDate } from '../utils/format';
import { formatKsh, parseWholeInt, parseWholeKsh } from '../utils/money';
import {
  computeBusinessPerformanceReport,
  type StockPaceStatus,
} from '../utils/performance';

interface PerformanceViewProps {
  isDark: boolean;
  settings: AppSettings;
  products: Product[];
  purchases: StockPurchase[];
  batches: InventoryBatch[];
  sales: Sale[];
  salePayments: SalePayment[];
  customerReturns: CustomerReturn[];
  expenses: ExpenseEntry[];
  stockAdjustments: StockAdjustment[];
  supplierPayments: SupplierPayment[];
  ownerCapital: OwnerCapitalEntry[];
  ownerWithdrawals?: OwnerWithdrawalEntry[];
  demoRecordsCount: number;
  onNavigate: (tab: NavTab) => void;
  onAddStockPurchase: (productId?: string) => void;
}

const DATE_PRESETS: Array<{ id: DashboardDatePreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'this_week', label: 'This week' },
  { id: 'this_month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
  { id: 'this_year', label: 'This year' },
  { id: 'custom', label: 'Custom range' },
  { id: 'all_time', label: 'All time' },
];

interface MetricInfoProps {
  id: string;
  title: string;
  meaning: string;
  formula: string;
  activeId: string | null;
  onToggle: (id: string) => void;
}

const MetricInfoButton: React.FC<MetricInfoProps> = ({
  id,
  title,
  meaning,
  formula,
  activeId,
  onToggle,
}) => {
  const isOpen = activeId === id;
  return (
    <div className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => onToggle(id)}
        aria-label={`Explain ${title}`}
        aria-expanded={isOpen}
        className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border text-xs transition ${
          isOpen
            ? 'border-emerald-600 bg-emerald-600 text-white'
            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
        }`}
      >
        <Info className="h-3.5 w-3.5" />
      </button>
      {isOpen && (
        <div
          role="region"
          aria-label={`${title} explanation`}
          className="fixed inset-x-4 bottom-24 z-50 mx-auto max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] p-4 shadow-xl lg:absolute lg:inset-x-auto lg:bottom-auto lg:right-0 lg:top-8 lg:w-80"
        >
          <div className="flex items-start justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-900 dark:text-white">{title}</h4>
            <button
              type="button"
              onClick={() => onToggle(id)}
              aria-label="Close explanation"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {meaning}
          </p>
          <div className="mt-2 rounded-lg bg-slate-50 dark:bg-[#0B1528] border border-slate-200/80 dark:border-slate-800 px-2.5 py-2 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-slate-800 dark:text-slate-100">
              How it is calculated:{' '}
            </span>
            {formula}
          </div>
        </div>
      )}
    </div>
  );
};

export const PerformanceView: React.FC<PerformanceViewProps> = ({
  isDark,
  settings,
  products,
  purchases,
  batches,
  sales,
  salePayments,
  customerReturns,
  expenses,
  stockAdjustments,
  supplierPayments,
  ownerCapital,
  ownerWithdrawals = [],
  demoRecordsCount,
  onNavigate,
  onAddStockPurchase,
}) => {
  const today = useMemo(() => getNairobiTodayDate(), []);
  const [preset, setPreset] = useState<DashboardDatePreset>('this_month');
  const [customFrom, setCustomFrom] = useState<string>(() => `${today.slice(0, 7)}-01`);
  const [customTo, setCustomTo] = useState<string>(today);
  const [openInfoId, setOpenInfoId] = useState<string | null>(null);
  const [paceFilter, setPaceFilter] = useState<'all' | StockPaceStatus>('all');
  const [costTrendFilter, setCostTrendFilter] = useState<'all' | 'rising' | 'falling'>('all');

  // Inline first-use setup form state
  const [capitalAmount, setCapitalAmount] = useState('');
  const [capitalDate, setCapitalDate] = useState(today);
  const [capitalNote, setCapitalNote] = useState('Starting business capital');
  const [reserveMonths, setReserveMonths] = useState(
    String(settings.reserveExpenseMonths ?? 1)
  );
  const [reserveExtra, setReserveExtra] = useState(String(settings.reserveExtraAmount ?? 0));
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [setupSavedNotice, setSetupSavedNotice] = useState<string | null>(null);

  // Owner withdrawal inline form state (inside Investment Recovery)
  const [showWithdrawalForm, setShowWithdrawalForm] = useState(false);
  const [withdrawalAmount, setWithdrawalAmount] = useState('');
  const [withdrawalDate, setWithdrawalDate] = useState(today);
  const [withdrawalNote, setWithdrawalNote] = useState('');
  const [withdrawalBusy, setWithdrawalBusy] = useState(false);
  const [withdrawalError, setWithdrawalError] = useState<string | null>(null);
  const [withdrawalNotice, setWithdrawalNotice] = useState<string | null>(null);
  const [confirmDeleteWithdrawalId, setConfirmDeleteWithdrawalId] = useState<string | null>(null);

  const toggleInfo = (id: string) => {
    setOpenInfoId((prev) => (prev === id ? null : id));
  };

  const resolvedRange = useMemo(
    () => resolveDashboardDateRange(preset, customFrom, customTo, today),
    [preset, customFrom, customTo, today]
  );

  const report = useMemo(
    () =>
      computeBusinessPerformanceReport({
        range: resolvedRange,
        products,
        purchases,
        batches,
        sales,
        salePayments,
        customerReturns,
        expenses,
        stockAdjustments,
        supplierPayments,
        ownerCapital,
        ownerWithdrawals,
        settings,
        todayOverride: today,
      }),
    [
      resolvedRange,
      products,
      purchases,
      batches,
      sales,
      salePayments,
      customerReturns,
      expenses,
      stockAdjustments,
      supplierPayments,
      ownerCapital,
      ownerWithdrawals,
      settings,
      today,
    ]
  );

  const sortedOwnerWithdrawals = useMemo(
    () =>
      [...ownerWithdrawals].sort((a, b) => {
        if (a.entryDate !== b.entryDate) return b.entryDate.localeCompare(a.entryDate);
        return b.createdAt.localeCompare(a.createdAt);
      }),
    [ownerWithdrawals]
  );

  const handleAddOwnerWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    setWithdrawalError(null);
    const cleanAmt = parseWholeKsh(withdrawalAmount);
    if (cleanAmt <= 0) {
      setWithdrawalError('Enter a withdrawal amount greater than KSh 0.');
      return;
    }
    setWithdrawalBusy(true);
    try {
      const created = await addOwnerWithdrawalEntry({
        amount: cleanAmt,
        entryDate: withdrawalDate || today,
        note: withdrawalNote.trim() || 'Owner withdrawal',
      });
      setWithdrawalAmount('');
      setWithdrawalNote('');
      setShowWithdrawalForm(false);
      setWithdrawalNotice(
        `Recorded ${created.entryRef} (${formatKsh(created.amount)}). Cash on hand lowered without changing profit.`
      );
      setTimeout(() => setWithdrawalNotice(null), 4000);
    } catch (err) {
      setWithdrawalError(err instanceof Error ? err.message : 'Unable to save owner withdrawal.');
    } finally {
      setWithdrawalBusy(false);
    }
  };

  const showFirstUsePrompt =
    ownerCapital.length === 0 && !settings.performanceSetupPromptDismissed;

  const handleSaveInitialSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError(null);
    setSetupBusy(true);
    try {
      const cleanCap = parseWholeKsh(capitalAmount);
      if (cleanCap > 0) {
        await addOwnerCapitalEntry({
          amount: cleanCap,
          entryDate: capitalDate || today,
          note: capitalNote.trim() || 'Starting business capital',
        });
      }
      await updateAppSettings({
        reserveExpenseMonths: parseWholeInt(reserveMonths, 1),
        reserveExtraAmount: parseWholeKsh(reserveExtra),
        performanceSetupPromptDismissed: true,
      });
      setCapitalAmount('');
      setSetupSavedNotice(
        cleanCap > 0
          ? `Saved ${formatKsh(cleanCap)} owner capital and safety reserve settings.`
          : 'Saved safety reserve settings.'
      );
      setTimeout(() => setSetupSavedNotice(null), 3500);
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : 'Unable to save setup.');
    } finally {
      setSetupBusy(false);
    }
  };

  const handleDismissPrompt = async () => {
    await updateAppSettings({ performanceSetupPromptDismissed: true });
  };

  const filteredVelocityRows = useMemo(() => {
    if (paceFilter === 'all') return report.stockVelocity;
    return report.stockVelocity.filter((row) => row.status === paceFilter);
  }, [report.stockVelocity, paceFilter]);

  const filteredCostTrends = useMemo(() => {
    if (costTrendFilter === 'all') return report.costTrends;
    return report.costTrends.filter((row) => row.direction === costTrendFilter);
  }, [report.costTrends, costTrendFilter]);

  const paceCounts = useMemo(() => {
    const counts = {
      fast_mover: 0,
      slow_mover: 0,
      dead_stock: 0,
      not_enough_data: 0,
      normal: 0,
    };
    for (const r of report.stockVelocity) {
      counts[r.status] += 1;
    }
    return counts;
  }, [report.stockVelocity]);

  const rangeSubtitle = useMemo(() => {
    if (!resolvedRange.startDate && !resolvedRange.endDate) {
      return 'All recorded dates (Africa/Nairobi)';
    }
    if (resolvedRange.startDate === resolvedRange.endDate && resolvedRange.startDate) {
      return formatNairobiDate(resolvedRange.startDate);
    }
    const sLabel = resolvedRange.startDate ? formatNairobiDate(resolvedRange.startDate) : 'Start';
    const eLabel = resolvedRange.endDate ? formatNairobiDate(resolvedRange.endDate) : 'Present';
    return `${sLabel} – ${eLabel}`;
  }, [resolvedRange]);

  const monthlyChartData = useMemo(() => {
    const recent = report.monthlyProfitLoss.months.slice(-12);
    return {
      labels: recent.map((m) => m.label),
      values: recent.map((m) => m.netProfit),
      colors: recent.map((m) => (m.netProfit >= 0 ? '#059669' : '#DC2626')),
    };
  }, [report.monthlyProfitLoss.months]);

  const paceBadge = (status: StockPaceStatus) => {
    switch (status) {
      case 'fast_mover':
        return (
          <span className="inline-flex items-center rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            Fast mover
          </span>
        );
      case 'slow_mover':
        return (
          <span className="inline-flex items-center rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
            Slow mover ({report.slowMoverDays}+d)
          </span>
        );
      case 'dead_stock':
        return (
          <span className="inline-flex items-center rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:text-red-300">
            Dead stock ({report.deadStockDays}+d)
          </span>
        );
      case 'not_enough_data':
        return (
          <span className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
            Not enough data
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300">
            Normal pace
          </span>
        );
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <section className="rounded-2xl bg-[#0B1528] dark:bg-[#111E36] p-5 sm:p-6 text-white border border-slate-800/40">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-300">
              {settings.businessName} · Plain-Language Business Monitor
            </p>
            <h1 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight">
              Business Performance Monitor
            </h1>
            <p className="mt-1 text-xs text-slate-300">
              Showing <span className="font-semibold text-white">{resolvedRange.label}</span> ·{' '}
              {rangeSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {demoRecordsCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  void updateAppSettings({ excludeDemoData: !settings.excludeDemoData })
                }
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition border whitespace-nowrap ${
                  settings.excludeDemoData
                    ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                    : 'border-white/15 bg-white/10 text-white hover:bg-white/15'
                }`}
              >
                {settings.excludeDemoData ? (
                  <>
                    <EyeOff className="h-4 w-4" />
                    <span>Demo Data Hidden</span>
                  </>
                ) : (
                  <>
                    <Eye className="h-4 w-4" />
                    <span>Demo Data Included</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('weekly_summary')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/15 whitespace-nowrap"
            >
              <Calendar className="h-4 w-4 text-emerald-400" />
              <span>Weekly Summary</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Capital &amp; Reserve Settings</span>
            </button>
          </div>
        </div>
      </section>

      {/* Link Card to Weekly Business Summary */}
      <section className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-[#111E36] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
            <Calendar className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Weekly Business Summary
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
              See last week&apos;s profit vs prior week, cash movement, best &amp; slowest items,
              money owed, and shareable summary.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('weekly_summary')}
          className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:opacity-95 whitespace-nowrap"
        >
          <span>Open Weekly Summary</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </section>

      {/* Date Filter Bar */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-3.5 sm:p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
          <Calendar className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>Period Filter (Top Earners)</span>
          <span className="text-slate-400 font-normal">· Week starts Monday (Nairobi)</span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {DATE_PRESETS.map((item) => {
            const active = preset === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPreset(item.id)}
                className={`min-h-[36px] shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                  active
                    ? 'bg-[#0B1528] text-white dark:bg-emerald-600'
                    : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {preset === 'custom' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                From Date
              </label>
              <input
                type="date"
                aria-label="Performance custom start date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                To Date
              </label>
              <input
                type="date"
                aria-label="Performance custom end date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>
        )}
      </section>

      {setupSavedNotice && (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{setupSavedNotice}</span>
        </div>
      )}

      {/* Inline First-Use Setup Prompt (never a blocking arrival popup) */}
      {showFirstUsePrompt && (
        <section className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-[#111E36] p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Set Up Your Invested Capital &amp; Safety Reserve
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Record how much money you put into the business (separate from sales revenue) and
                how many months of expenses to hold back as a safety buffer. You can update these
                anytime in Settings.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleDismissPrompt()}
              className="min-h-[36px] shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Skip for now
            </button>
          </div>

          {setupError && (
            <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
              {setupError}
            </div>
          )}

          <form onSubmit={(e) => void handleSaveInitialSetup(e)} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Money You Put In (KSh)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={capitalAmount}
                  onChange={(e) => setCapitalAmount(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="e.g. 50000"
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] px-3 font-mono tabular-nums text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Date Invested
                </label>
                <input
                  type="date"
                  value={capitalDate}
                  onChange={(e) => setCapitalDate(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] px-3 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Note
                </label>
                <input
                  type="text"
                  value={capitalNote}
                  onChange={(e) => setCapitalNote(e.target.value)}
                  placeholder="Starting capital"
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] px-3 text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Safety Buffer (Months of Operating Expenses)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={reserveMonths}
                  onChange={(e) => setReserveMonths(e.target.value.replace(/[^0-9]/g, ''))}
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] px-3 font-mono tabular-nums text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Extra Fixed Reserve (KSh, optional)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={reserveExtra}
                  onChange={(e) => setReserveExtra(e.target.value.replace(/[^0-9]/g, ''))}
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] px-3 font-mono tabular-nums text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={setupBusy}
                className="min-h-[42px] rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-5 py-2 text-xs font-semibold text-white transition hover:opacity-95 disabled:opacity-50"
              >
                {setupBusy ? 'Saving...' : 'Save Capital & Reserve'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Section 7 (Top of Screen): Insights Panel (Up to 5 Rule-Based Alerts) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Priority Actions &amp; Insights
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Automatic checks run offline on your local records
            </p>
          </div>
          <MetricInfoButton
            id="info-insights"
            title="Priority Actions & Insights"
            meaning="Highlights up to 5 practical things that need your attention right now, such as fast-selling stock running low, slow items tying up cash, or low cash compared to supplier bills."
            formula="Checked using local rules against your stock pace, cash on hand, unpaid supplier bills, selling margins, and monthly profit."
            activeId={openInfoId}
            onToggle={toggleInfo}
          />
        </div>

        {report.alerts.length === 0 ? (
          <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/60 dark:bg-emerald-950/20 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              No urgent issues detected right now. Keep recording sales and expenses to stay on
              track.
            </span>
          </div>
        ) : (
          <div className="space-y-2.5">
            {report.alerts.map((alert) => {
              const style =
                alert.severity === 'critical'
                  ? 'border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/25'
                  : alert.severity === 'warning'
                    ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528]';
              const iconColor =
                alert.severity === 'critical'
                  ? 'text-red-600 dark:text-red-400'
                  : alert.severity === 'warning'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400';

              return (
                <div
                  key={alert.id}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border p-3.5 ${style}`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {alert.severity === 'info' ? (
                      <Info className={`h-4 w-4 shrink-0 mt-0.5 ${iconColor}`} />
                    ) : alert.severity === 'critical' ? (
                      <AlertCircle className={`h-4 w-4 shrink-0 mt-0.5 ${iconColor}`} />
                    ) : (
                      <AlertTriangle className={`h-4 w-4 shrink-0 mt-0.5 ${iconColor}`} />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        {alert.title}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {alert.message}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      alert.productId
                        ? onAddStockPurchase(alert.productId)
                        : onNavigate(alert.targetTab)
                    }
                    className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition whitespace-nowrap"
                  >
                    <span>{alert.actionLabel}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Key Decision Headline Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Safe to Reinvest
            </span>
            <MetricInfoButton
              id="info-safe-reinvest-top"
              title="Safe to Reinvest"
              meaning="How much cash you can safely spend on new stock today without running short on supplier bills or your safety reserve."
              formula="Cash on Hand − Unpaid Supplier Bills − (Reserve Months × Avg Monthly Operating Expenses + Extra Reserve), minimum KSh 0."
              activeId={openInfoId}
              onToggle={toggleInfo}
            />
          </div>
          <div className="mt-1.5 font-mono tabular-nums text-xl font-bold text-emerald-700 dark:text-emerald-400">
            {formatKsh(report.safeToReinvest.safeToReinvest)}
          </div>
          <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-300 font-mono tabular-nums">
            Cash on hand: {formatKsh(report.safeToReinvest.cashOnHand)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              This Month&apos;s Profit/Loss
            </span>
            <MetricInfoButton
              id="info-month-pl-top"
              title="This Month's Profit or Loss"
              meaning="Whether your sales minus stock cost, expenses, and write-offs are positive or negative so far this calendar month."
              formula="Net Sales Revenue − FIFO Cost of Sold Stock − Operating Expenses + Other Income − Other Expenses − Write-offs."
              activeId={openInfoId}
              onToggle={toggleInfo}
            />
          </div>
          <div
            className={`mt-1.5 font-mono tabular-nums text-xl font-bold ${
              report.monthlyProfitLoss.currentMonthNetProfit >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {formatKsh(report.monthlyProfitLoss.currentMonthNetProfit)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Current month (in progress)
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Money Tied Up in Stock
            </span>
            <MetricInfoButton
              id="info-tied-up-top"
              title="Money Tied Up in Stock"
              meaning="Total cash cost currently sitting on your shelves in unsold products, including how much is stuck in slow or dead items."
              formula="Sum of (Remaining Batch Units × Landed Cost per Unit) across all unsold stock."
              activeId={openInfoId}
              onToggle={toggleInfo}
            />
          </div>
          <div className="mt-1.5 font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-white">
            {formatKsh(report.capitalTiedUp.totalInventoryCost)}
          </div>
          <div className="mt-1 text-[11px] text-amber-700 dark:text-amber-400 font-mono tabular-nums">
            {report.capitalTiedUp.slowAndDeadPct}% in slow/dead stock
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {report.investmentRecovery.isCapitalRecovered
                ? 'Capital Recovered'
                : 'Still to Recover'}
            </span>
            <MetricInfoButton
              id="info-recovery-top"
              title="Investment Recovery (Real Cash)"
              meaning="Checks whether the real cash you actually have in hand covers the money you put into the business. Stock on your shelves and unpaid customer balances are not counted until they become cash in hand."
              formula="Money I Have = Cash on Hand. Capital Recovered % = min(100, Money I Have ÷ Owner Capital × 100). Still to Recover = max(0, Owner Capital − Money I Have)."
              activeId={openInfoId}
              onToggle={toggleInfo}
            />
          </div>
          <div
            className={`mt-1.5 font-mono tabular-nums text-xl font-bold ${
              report.investmentRecovery.isCapitalRecovered
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {report.investmentRecovery.totalInvestedCapital === 0
              ? 'Not set'
              : report.investmentRecovery.isCapitalRecovered
                ? formatKsh(report.investmentRecovery.cashAboveCapital)
                : formatKsh(report.investmentRecovery.amountStillToRecover)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {report.investmentRecovery.totalInvestedCapital === 0
              ? 'Add owner capital to track'
              : report.investmentRecovery.isCapitalRecovered
                ? `100% recovered · Cash above capital`
                : `${report.investmentRecovery.recoveryPct}% of ${formatKsh(report.investmentRecovery.totalInvestedCapital)} recovered`}
          </div>
        </div>
      </section>

      {/* SECTION 1: TOP EARNERS */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                1. Top Earners ({resolvedRange.label})
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {report.topEarnersInsight}
            </p>
          </div>
          <MetricInfoButton
            id="info-top-earners"
            title="Top Earners & Return on Stock"
            meaning="Ranks products by how much gross profit they actually made for you after subtracting the FIFO landed cost of the units sold. Return on stock shows how much profit every shilling spent on stock brought back."
            formula="Gross Profit = Net Sales Revenue − FIFO Cost of Sold Units. Return on Stock % = (Gross Profit ÷ FIFO Cost of Sold Units) × 100."
            activeId={openInfoId}
            onToggle={toggleInfo}
          />
        </div>

        {report.topEarners.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Not enough data yet — no sales were recorded in {resolvedRange.label.toLowerCase()}.
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 pr-3 font-semibold">Rank &amp; Product</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Units</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Gross Profit</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Margin</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Profit / Unit</th>
                    <th className="pl-3 py-2.5 font-semibold text-right">Return on Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {report.topEarners.map((row) => (
                    <tr key={row.productId}>
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-bold text-slate-400 w-5">
                            #{row.rank}
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {row.productName}
                          </span>
                          {row.rankTier === 'top3' && (
                            <span className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                              Top 3
                            </span>
                          )}
                          {row.rankTier === 'bottom3' && (
                            <span className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                              Bottom
                            </span>
                          )}
                        </div>
                        <div className="pl-7 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {row.sku} · Sales {formatKsh(row.revenue)}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {row.unitsSold}
                      </td>
                      <td
                        className={`px-3 py-3 text-right font-mono tabular-nums font-bold ${
                          row.grossProfit >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {formatKsh(row.grossProfit)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {row.marginPct}%
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {formatKsh(row.grossProfitPerUnit)}
                      </td>
                      <td
                        className={`pl-3 py-3 text-right font-mono tabular-nums font-semibold ${
                          row.returnOnStockPct >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {row.returnOnStockPct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="md:hidden space-y-2.5">
              {report.topEarners.map((row) => (
                <div
                  key={row.productId}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0B1528] p-3.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-xs font-bold text-slate-400">
                          #{row.rank}
                        </span>
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                          {row.productName}
                        </span>
                        {row.rankTier === 'top3' && (
                          <span className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                            Top 3
                          </span>
                        )}
                        {row.rankTier === 'bottom3' && (
                          <span className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                            Bottom
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {row.unitsSold} sold · Margin {row.marginPct}%
                      </div>
                    </div>
                    <div
                      className={`font-mono tabular-nums text-sm font-bold shrink-0 ${
                        row.grossProfit >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {formatKsh(row.grossProfit)}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-800 text-[11px]">
                    <div className="text-slate-500 dark:text-slate-400">
                      Profit/unit:{' '}
                      <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                        {formatKsh(row.grossProfitPerUnit)}
                      </span>
                    </div>
                    <div className="text-right text-slate-500 dark:text-slate-400">
                      Return on stock:{' '}
                      <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                        {row.returnOnStockPct}%
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* SECTION 2: FASTEST SELLERS & STOCK PACE */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Package className="h-4 w-4 text-[#0B1528] dark:text-emerald-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                2. Fastest Sellers &amp; Stock Pace
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Fast mover: sells out in &le; 14 days · Slow mover: no sale in {report.slowMoverDays}
              + days · Dead stock: no sale in {report.deadStockDays}+ days
            </p>
          </div>
          <MetricInfoButton
            id="info-fastest-sellers"
            title="Fastest Sellers & Stock Pace"
            meaning="Measures how quickly each product sells per week so you know what to restock before running out and what is sitting unsold. Products with less than 7 days of history are marked 'Not enough data'."
            formula="Units/Week = (Net units sold in up to last 30 days ÷ window days) × 7. Days Remaining = Current Stock ÷ Average Daily Sales."
            activeId={openInfoId}
            onToggle={toggleInfo}
          />
        </div>

        {/* Pace Filters */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {(
            [
              { id: 'all', label: `All (${report.stockVelocity.length})` },
              { id: 'fast_mover', label: `Fast (${paceCounts.fast_mover})` },
              { id: 'slow_mover', label: `Slow (${paceCounts.slow_mover})` },
              { id: 'dead_stock', label: `Dead (${paceCounts.dead_stock})` },
              { id: 'not_enough_data', label: `New <7d (${paceCounts.not_enough_data})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPaceFilter(tab.id)}
              className={`min-h-[34px] shrink-0 rounded-xl px-3 py-1 text-xs font-semibold transition whitespace-nowrap ${
                paceFilter === tab.id
                  ? 'bg-[#0B1528] text-white dark:bg-emerald-600'
                  : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] text-slate-700 dark:text-slate-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {filteredVelocityRows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            {report.stockVelocity.length === 0
              ? 'Not enough data yet — add products and stock purchases first.'
              : 'No products match this pace filter.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 pr-3 font-semibold">Product</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Units / Wk</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Stock (+ Transit)</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Days Stock Left</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Last Sold</th>
                  <th className="pl-3 py-2.5 font-semibold text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredVelocityRows.map((row) => (
                  <tr key={row.productId}>
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {row.productName}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {row.sku} · {row.salesHistoryDays}d sales history
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                      {!row.hasEnoughSalesHistory ? '—' : `${row.unitsPerWeek}`}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                      <div>{row.currentStock}</div>
                      {row.unitsInTransit > 0 && (
                        <div className="text-[10px] text-sky-700 dark:text-sky-400">
                          +{row.unitsInTransit} transit
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                      {!row.hasEnoughSalesHistory ? (
                        <span className="font-sans text-[11px] text-slate-500 dark:text-slate-400">
                          Not enough data
                        </span>
                      ) : row.daysOfStockLeftWithTransit === null ? (
                        'No recent sales'
                      ) : (
                        `${row.daysOfStockLeftWithTransit}d`
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {row.daysSinceLastSale === null ? 'Never sold' : `${row.daysSinceLastSale}d ago`}
                    </td>
                    <td className="pl-3 py-3 text-right whitespace-nowrap">
                      {paceBadge(row.status)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* SECTION 3 & SECTION 4 SIDE BY SIDE ON DESKTOP */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* SECTION 3: MONEY TIED UP IN STOCK */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Coins className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  3. Money Tied Up in Stock
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Current stock valued at what it cost you (FIFO landed cost)
              </p>
            </div>
            <MetricInfoButton
              id="info-tied-up"
              title="Money Tied Up in Stock"
              meaning="Shows how your stock money is divided between fast-moving products and slow or dead stock that is locking up your cash."
              formula="Slow & Dead Share % = (Slow Mover Cost + Dead Stock Cost) ÷ Total Inventory Cost × 100."
              activeId={openInfoId}
              onToggle={toggleInfo}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1528] p-3">
              <div className="text-slate-500 dark:text-slate-400">Fast Movers</div>
              <div className="mt-0.5 font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                {formatKsh(report.capitalTiedUp.fastMoverCost)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1528] p-3">
              <div className="text-slate-500 dark:text-slate-400">Normal Pace</div>
              <div className="mt-0.5 font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                {formatKsh(report.capitalTiedUp.normalCost)}
              </div>
            </div>
            <div className="rounded-xl border border-amber-200/70 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20 p-3">
              <div className="text-amber-800 dark:text-amber-300">Slow Movers</div>
              <div className="mt-0.5 font-mono tabular-nums font-bold text-amber-700 dark:text-amber-400">
                {formatKsh(report.capitalTiedUp.slowMoverCost)}
              </div>
            </div>
            <div className="rounded-xl border border-red-200/70 dark:border-red-900/50 bg-red-50/50 dark:bg-red-950/20 p-3">
              <div className="text-red-800 dark:text-red-300">Dead Stock</div>
              <div className="mt-0.5 font-mono tabular-nums font-bold text-red-600 dark:text-red-400">
                {formatKsh(report.capitalTiedUp.deadStockCost)}
              </div>
            </div>
          </div>

          {report.capitalTiedUp.newStockCost > 0 && (
            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between border-t border-slate-100 dark:border-slate-800 pt-2.5">
              <span>New stock (&lt; 7 days history)</span>
              <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                {formatKsh(report.capitalTiedUp.newStockCost)}
              </span>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1528] p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Slow + Dead Stock Share
              </span>
              <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                {report.capitalTiedUp.slowAndDeadPct}% ({formatKsh(report.capitalTiedUp.slowAndDeadCost)})
              </span>
            </div>
          </div>

          {report.capitalTiedUp.affectedProducts.length > 0 ? (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Products Holding Cash (Slow / Dead)
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {report.capitalTiedUp.affectedProducts.map((item) => (
                  <div
                    key={item.productId}
                    className="flex items-center justify-between gap-2 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">
                        {item.productName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        {item.units} units ·{' '}
                        {item.daysSinceLastSale === null
                          ? 'never sold'
                          : `${item.daysSinceLastSale}d since last sale`}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono tabular-nums font-bold text-red-600 dark:text-red-400">
                        {formatKsh(item.stockCostValue)}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {item.status === 'dead_stock' ? 'Dead stock' : 'Slow mover'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-xs text-emerald-700 dark:text-emerald-400">
              No unsold stock is currently stuck in slow-moving or dead-stock categories.
            </p>
          )}
        </section>

        {/* SECTION 4: INVESTMENT RECOVERY */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <PiggyBank className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  4. Investment Recovery
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Real cash on hand compared with the money you put in
              </p>
            </div>
            <MetricInfoButton
              id="info-investment-recovery"
              title="Investment Recovery (Real Cash)"
              meaning="This checks whether the real money you actually hold right now covers all the capital you put into the business. Cash spent on stock, money tied up in orders on the way, and unpaid customer bills are shown separately and not counted until they turn back into cash in hand. Any cash you withdraw as the owner reduces Money I Have, but is not a business expense and never reduces your profit."
              formula="Money I Have (Cash on Hand) = Owner Capital + Customer Payments + Other Income − Supplier & Shipping Payments − Expenses Paid − Customer Refunds − Other Expenses − Owner Withdrawals. Capital Recovered % = min(100, Money I Have ÷ Owner Capital × 100). Still to Recover = max(0, Owner Capital − Money I Have). Sales Needed (estimate) = Still to Recover ÷ Recent Net Margin."
              activeId={openInfoId}
              onToggle={toggleInfo}
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1528] p-3">
              <div className="text-slate-500 dark:text-slate-400">Owner Capital</div>
              <div className="mt-0.5 font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                {formatKsh(report.investmentRecovery.totalInvestedCapital)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1528] p-3">
              <div className="text-slate-500 dark:text-slate-400">Money I Have</div>
              <div
                className={`mt-0.5 font-mono tabular-nums font-bold ${
                  report.investmentRecovery.isCapitalRecovered
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : report.investmentRecovery.moneyIHave < 0
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-slate-900 dark:text-white'
                }`}
              >
                {formatKsh(report.investmentRecovery.moneyIHave)}
              </div>
            </div>
            {report.investmentRecovery.isCapitalRecovered ? (
              <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 p-3">
                <div className="text-emerald-800 dark:text-emerald-300">Cash above your capital</div>
                <div className="mt-0.5 font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                  {formatKsh(report.investmentRecovery.cashAboveCapital)}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1528] p-3">
                <div className="text-slate-500 dark:text-slate-400">Still to Recover</div>
                <div className="mt-0.5 font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                  {formatKsh(report.investmentRecovery.amountStillToRecover)}
                </div>
              </div>
            )}
          </div>

          {/* Progress bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Capital recovered
                </span>
                {report.investmentRecovery.isCapitalRecovered && (
                  <span className="rounded-md border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    Capital recovered
                  </span>
                )}
              </div>
              <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                {report.investmentRecovery.recoveryPct}%
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full bg-emerald-600 transition-all"
                style={{ width: `${report.investmentRecovery.recoveryPct}%` }}
              />
            </div>
          </div>

          {/* Status & Sales Needed Estimate */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1528] p-3.5 space-y-2 text-xs">
            {report.investmentRecovery.isCapitalRecovered ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  Capital recovered
                </span>
                <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                  Cash above your capital: {formatKsh(report.investmentRecovery.cashAboveCapital)}
                </span>
              </div>
            ) : (
              <div className="font-semibold text-slate-900 dark:text-white">
                {report.investmentRecovery.recoveryStatusMessage}
              </div>
            )}
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              {report.investmentRecovery.recoveryExplanation}
            </p>
            {report.investmentRecovery.salesNeededToRecover !== null &&
              report.investmentRecovery.amountStillToRecover > 0 && (
                <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">
                      Sales Needed (Estimate · {report.investmentRecovery.referenceWindowLabel})
                    </div>
                    <div className="font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                      {formatKsh(report.investmentRecovery.salesNeededToRecover)}
                    </div>
                  </div>
                  {report.investmentRecovery.estimatedRecoveryDate && (
                    <div className="text-right">
                      <div className="text-slate-500 dark:text-slate-400">
                        Recovery Date (Estimate)
                      </div>
                      <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatNairobiDate(report.investmentRecovery.estimatedRecoveryDate)} (~
                        {report.investmentRecovery.estimatedMonthsRemaining} mo)
                      </div>
                    </div>
                  )}
                </div>
              )}
          </div>

          {/* Four separate lines clearly labelled as NOT in hand yet */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1528] p-3.5 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Not in hand yet
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Not counted in Money I Have
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-slate-700 dark:text-slate-300">
              <span>Customers still owe you:</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                {formatKsh(report.investmentRecovery.customersStillOwe)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-slate-700 dark:text-slate-300">
              <span>Stock on your shelves (at cost):</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                {formatKsh(report.investmentRecovery.stockOnShelvesCost)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-slate-700 dark:text-slate-300">
              <span>Cash tied up in transit:</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                {formatKsh(report.investmentRecovery.cashTiedUpInTransit)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-slate-700 dark:text-slate-300">
              <span>You still owe suppliers:</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                {formatKsh(report.investmentRecovery.youStillOweSuppliers)}
              </span>
            </div>
          </div>

          {/* Owner Withdrawals (reduces Money I Have / cash on hand only; NOT an expense or profit deduction) */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1528] p-3.5 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-slate-800 dark:text-slate-100">
                  Owner Withdrawals:{' '}
                  <span className="font-mono tabular-nums">
                    {formatKsh(report.investmentRecovery.totalOwnerWithdrawals)}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Reduces cash on hand only — not an expense and does not reduce profit.
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowWithdrawalForm((prev) => !prev);
                  setWithdrawalError(null);
                }}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#0B1528] dark:bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:opacity-95 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{showWithdrawalForm ? 'Close' : 'Record withdrawal'}</span>
              </button>
            </div>

            {withdrawalNotice && (
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                {withdrawalNotice}
              </div>
            )}

            {withdrawalError && (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-[11px] font-medium text-red-700 dark:text-red-300">
                {withdrawalError}
              </div>
            )}

            {showWithdrawalForm && (
              <form
                onSubmit={(e) => void handleAddOwnerWithdrawal(e)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] p-3 space-y-2.5"
              >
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
                      value={withdrawalAmount}
                      onChange={(e) =>
                        setWithdrawalAmount(e.target.value.replace(/[^0-9]/g, ''))
                      }
                      placeholder="e.g. 10000"
                      className="w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] px-3 font-mono tabular-nums text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Date
                    </label>
                    <input
                      type="date"
                      required
                      value={withdrawalDate}
                      onChange={(e) => setWithdrawalDate(e.target.value)}
                      className="w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] px-3 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Note
                  </label>
                  <input
                    type="text"
                    value={withdrawalNote}
                    onChange={(e) => setWithdrawalNote(e.target.value)}
                    placeholder="e.g. Owner personal drawing"
                    className="w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] px-3 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="submit"
                    disabled={withdrawalBusy}
                    className="min-h-[36px] rounded-lg bg-[#0B1528] dark:bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
                  >
                    {withdrawalBusy ? 'Saving...' : 'Save Withdrawal'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowWithdrawalForm(false);
                      setWithdrawalError(null);
                    }}
                    className="min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold text-slate-600 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {sortedOwnerWithdrawals.length > 0 && (
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800 max-h-44 overflow-y-auto border-t border-slate-200/80 dark:border-slate-800 pt-1">
                {sortedOwnerWithdrawals.map((w) => (
                  <div
                    key={w.id}
                    className="flex items-center justify-between gap-2 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">
                        {w.note}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {w.entryRef} · {formatNairobiDate(w.entryDate)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono tabular-nums font-bold text-red-600 dark:text-red-400">
                        − {formatKsh(w.amount)}
                      </span>
                      {confirmDeleteWithdrawalId === w.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              void deleteOwnerWithdrawalEntry(w.id);
                              setConfirmDeleteWithdrawalId(null);
                            }}
                            className="rounded-lg bg-red-600 px-2 py-1 text-[11px] font-semibold text-white"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteWithdrawalId(null)}
                            className="rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteWithdrawalId(w.id)}
                          aria-label={`Remove ${w.entryRef}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/30 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* SECTION 5: MONTHLY PROFIT OR LOSS */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              {report.monthlyProfitLoss.currentMonthNetProfit >= 0 ? (
                <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <TrendingDown className="h-4 w-4 text-red-600 dark:text-red-400" />
              )}
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                5. Monthly Profit or Loss
              </h2>
            </div>
            <p
              className={`mt-1 text-sm font-bold ${
                !report.monthlyProfitLoss.hasData
                  ? 'text-slate-500 dark:text-slate-400'
                  : report.monthlyProfitLoss.currentMonthNetProfit >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
              }`}
            >
              {report.monthlyProfitLoss.currentMonthHeadline}
            </p>
            {report.monthlyProfitLoss.hasData && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Note: the current month is still in progress, so its final profit or loss can change
                as more sales and expenses happen.
              </p>
            )}
          </div>
          <MetricInfoButton
            id="info-monthly-pl"
            title="Monthly Profit or Loss"
            meaning="Shows whether the business made a profit (green) or a loss (red) each calendar month, and how much better or worse each month was compared to the previous month."
            formula="Monthly Net Profit = Gross Profit − Operating Expenses + Other Income − Other Expenses − Damaged/Lost Stock Write-offs."
            activeId={openInfoId}
            onToggle={toggleInfo}
          />
        </div>

        <OfflineChart
          title="Monthly Net Profit / Loss"
          subtitle="Green bars = profit, Red bars = loss (Africa/Nairobi)"
          type="bar"
          labels={monthlyChartData.labels}
          isDark={isDark}
          datasets={[
            {
              label: 'Net Profit / Loss',
              data: monthlyChartData.values,
              backgroundColor: monthlyChartData.colors,
              borderColor: monthlyChartData.colors,
            },
          ]}
          emptyMessage="Not enough data yet — record sales or expenses to see monthly profit and loss."
        />

        {report.monthlyProfitLoss.months.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 pr-3 font-semibold">Month</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Sales</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Expenses</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Net Profit / Loss</th>
                  <th className="pl-3 py-2.5 font-semibold text-right">vs Previous Month</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {[...report.monthlyProfitLoss.months].reverse().map((m) => (
                  <tr key={m.monthKey}>
                    <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {m.label}
                      {m.isIncomplete && (
                        <span className="ml-2 rounded-lg bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                          In progress
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                      {formatKsh(m.revenue)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                      {formatKsh(m.operatingExpenses)}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono tabular-nums font-bold ${
                        m.netProfit >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {formatKsh(m.netProfit)}
                    </td>
                    <td className="pl-3 py-2.5 text-right font-mono tabular-nums">
                      {m.changeFromPrevMonth === null ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <span
                          className={
                            m.changeFromPrevMonth >= 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }
                        >
                          {m.changeFromPrevMonth >= 0 ? '+' : ''}
                          {formatKsh(m.changeFromPrevMonth)}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* SECTION 6: SAFE TO REINVEST & SUGGESTED RESTOCK LIST */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Wallet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                6. Safe to Reinvest &amp; Suggested Restock
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Separates real cash in hand from paper profit so you never overspend
            </p>
          </div>
          <MetricInfoButton
            id="info-safe-reinvest"
            title="Safe to Reinvest"
            meaning="Paper profit does not equal cash in hand (some profit sits in stock or unpaid customer bills, while owner capital increases cash and owner withdrawals lower cash). Safe to Reinvest subtracts unpaid supplier bills and your safety buffer from cash on hand."
            formula="Cash on Hand = Owner Capital + Customer Payments + Other Income − Supplier & Shipping Payments − Operating Expenses − Cash Refunds − Other Expenses − Owner Withdrawals. Safe to Reinvest = max(0, Cash on Hand − Unpaid Supplier Bills − Reserve)."
            activeId={openInfoId}
            onToggle={toggleInfo}
          />
        </div>

        {/* Profit vs Cash Comparison + Waterfall Breakdown */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1528] p-4 space-y-2.5 text-xs">
            <div className="text-xs font-bold text-slate-900 dark:text-white">
              How Cash on Hand is Calculated
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600 dark:text-slate-300">
                + Owner Capital Put In (not revenue)
              </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                {formatKsh(report.safeToReinvest.ownerCapitalIn)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600 dark:text-slate-300">+ Customer Payments Received</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                {formatKsh(report.safeToReinvest.customerPaymentsReceived)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600 dark:text-slate-300">+ Other Income Received</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                {formatKsh(report.safeToReinvest.otherIncomeReceived)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600 dark:text-slate-300">− Supplier Payments Made</span>
              <span className="font-mono tabular-nums font-semibold text-red-600 dark:text-red-400">
                − {formatKsh(report.safeToReinvest.supplierPaymentsMade)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600 dark:text-slate-300">− Operating Expenses Paid</span>
              <span className="font-mono tabular-nums font-semibold text-red-600 dark:text-red-400">
                − {formatKsh(report.safeToReinvest.operatingExpensesPaid)}
              </span>
            </div>
            {(report.safeToReinvest.customerRefundsOut > 0 ||
              report.safeToReinvest.otherExpensesPaid > 0) && (
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-300">
                  − Cash Refunds &amp; Other Expenses
                </span>
                <span className="font-mono tabular-nums font-semibold text-red-600 dark:text-red-400">
                  −{' '}
                  {formatKsh(
                    report.safeToReinvest.customerRefundsOut +
                      report.safeToReinvest.otherExpensesPaid
                  )}
                </span>
              </div>
            )}
            {report.safeToReinvest.ownerWithdrawalsOut > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-300">
                  − Owner Withdrawals (not expense)
                </span>
                <span className="font-mono tabular-nums font-semibold text-red-600 dark:text-red-400">
                  − {formatKsh(report.safeToReinvest.ownerWithdrawalsOut)}
                </span>
              </div>
            )}
            <div className="border-t border-slate-200 dark:border-slate-700 pt-2 flex justify-between font-bold text-slate-900 dark:text-white">
              <span>= Estimated Cash on Hand</span>
              <span className="font-mono tabular-nums">
                {formatKsh(report.safeToReinvest.cashOnHand)}
              </span>
            </div>
            <div className="flex justify-between text-[11px] text-sky-700 dark:text-sky-400 pt-1">
              <span>
                Cash tied up in transit ({report.safeToReinvest.inTransitOrdersCount} order
                {report.safeToReinvest.inTransitOrdersCount === 1 ? '' : 's'})
              </span>
              <span className="font-mono tabular-nums font-semibold">
                {formatKsh(report.safeToReinvest.cashTiedUpInTransit)}
              </span>
            </div>
            <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>All-Time Net Profit (for comparison)</span>
              <span className="font-mono tabular-nums">
                {formatKsh(report.safeToReinvest.totalBusinessNetProfitAllTime)}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/15 p-4 space-y-2.5 text-xs flex flex-col justify-between">
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                Safe to Reinvest Deduction
              </div>
              <div className="flex justify-between">
                <span className="text-slate-700 dark:text-slate-200">Cash on Hand</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                  {formatKsh(report.safeToReinvest.cashOnHand)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-700 dark:text-slate-200">
                  − Unpaid Supplier Balances
                </span>
                <span className="font-mono tabular-nums font-semibold text-red-600 dark:text-red-400">
                  − {formatKsh(report.safeToReinvest.unpaidSupplierBalances)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-700 dark:text-slate-200">
                  − Safety Reserve ({report.safeToReinvest.reserveExpenseMonths} mo ×{' '}
                  {formatKsh(report.safeToReinvest.avgMonthlyOperatingExpenses)} +{' '}
                  {formatKsh(report.safeToReinvest.reserveExtraAmount)} extra)
                </span>
                <span className="font-mono tabular-nums font-semibold text-red-600 dark:text-red-400">
                  − {formatKsh(report.safeToReinvest.totalReserveRequired)}
                </span>
              </div>
            </div>

            <div className="border-t border-emerald-200 dark:border-emerald-900/60 pt-3 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                Safe to Reinvest Now
              </span>
              <span className="font-mono tabular-nums text-xl font-bold text-emerald-700 dark:text-emerald-400">
                {formatKsh(report.safeToReinvest.safeToReinvest)}
              </span>
            </div>
          </div>
        </div>

        {/* Suggested Restock List */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Suggested Restock List
              </h3>
            </div>
            <span className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Suggestion only — not an instruction
            </span>
          </div>

          {report.safeToReinvest.safeToReinvest <= 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Safe to Reinvest is currently KSh 0. Hold off on buying new stock until cash exceeds
              unpaid supplier bills and your safety reserve.
            </p>
          ) : report.safeToReinvest.suggestedRestockItems.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No fast-selling or low-stock products currently need restocking.
            </p>
          ) : (
            <div className="space-y-2.5">
              {report.safeToReinvest.suggestedRestockItems.map((item) => (
                <div
                  key={item.productId}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1528] p-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {item.productName}{' '}
                      <span className="font-mono text-[11px] text-slate-500">({item.sku})</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {item.reason} · In stock: {item.currentStock} · Return on stock:{' '}
                      {item.returnOnStockPct}%
                    </div>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <div className="text-left sm:text-right font-mono tabular-nums">
                      <div className="font-bold text-slate-900 dark:text-white">
                        Buy {item.suggestedQty} × {formatKsh(item.unitLandedCost)} ={' '}
                        {formatKsh(item.estimatedTotalCost)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onAddStockPurchase(item.productId)}
                      className="min-h-[36px] rounded-lg bg-[#0B1528] dark:bg-emerald-600 px-3 text-xs font-semibold text-white whitespace-nowrap hover:opacity-95"
                    >
                      Buy Stock
                    </button>
                  </div>
                </div>
              ))}
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <span>Total Suggested Restock Spend (capped within Safe to Reinvest)</span>
                <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatKsh(report.safeToReinvest.suggestedRestockTotalCost)} /{' '}
                  {formatKsh(report.safeToReinvest.safeToReinvest)}
                </span>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* SECTION 7: REORDER SUGGESTIONS, LEAD TIMES & MULTI-SOURCE COMPARISON */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Truck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                7. Reorder Suggestions &amp; Source Lead Times
              </h2>
              <span className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Suggestions only — estimates
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Calculated offline from your 30-day sales pace, current stock, units in transit, last
              3 arrival times per source, and Safe to Reinvest cap.
            </p>
          </div>
          <MetricInfoButton
            id="info-reorder-suggestions"
            title="Reorder Date & Quantity Suggestions"
            meaning="Helps you plan when to place orders so new stock arrives before shelves go empty. Requires at least 14 days of sales history per product; otherwise shows 'Not enough data'."
            formula="Days Left = (Current Stock + Units in Transit) ÷ 30d Daily Sales. Reorder Date = Today + Days Left − Lead Time − Safety Buffer. Suggested Qty = max(0, Daily Sales × (Lead Time + 30) − Current Stock − Units in Transit), capped by Safe to Reinvest."
            activeId={openInfoId}
            onToggle={toggleInfo}
          />
        </div>

        {/* Source Lead Times & Safety Buffers Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          {(['local', 'import_sea', 'import_air'] as const).map((srcKey) => {
            const info = report.leadTimesBySource[srcKey];
            return (
              <div
                key={srcKey}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1528] p-3 flex items-center justify-between gap-2"
              >
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">{info.label}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {info.isDefault
                      ? 'Default lead time'
                      : `Avg of last ${info.sampleCount} arrival${info.sampleCount === 1 ? '' : 's'} (${info.sampleDays.join(', ')}d)`}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="font-bold text-slate-900 dark:text-white">
                    {info.leadTimeDays}d lead
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    +{info.safetyBufferDays}d buffer
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {report.reorderSuggestions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Add products and sales history to generate reorder suggestions.
          </div>
        ) : (
          <div className="space-y-3">
            {report.reorderSuggestions.map((item) => (
              <div
                key={item.productId}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0B1528]/60 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {item.productName}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {item.sku}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      <span>On hand: {item.currentStock}</span>
                      <span>In transit: {item.unitsInTransit}</span>
                      <span>
                        30d pace:{' '}
                        {item.hasEnoughSalesHistory
                          ? `${Math.round(item.avgDailySales30d * 100) / 100}/day`
                          : `${item.salesHistoryDays}d history (<14d)`}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Days of stock left
                      </div>
                      <div
                        className={`font-mono tabular-nums text-sm font-bold ${
                          !item.hasEnoughSalesHistory
                            ? 'font-sans text-xs font-medium text-slate-500 dark:text-slate-400'
                            : item.daysOfStockLeft !== null && item.daysOfStockLeft <= 14
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {!item.hasEnoughSalesHistory
                          ? 'Not enough data'
                          : item.daysOfStockLeft === null
                            ? 'No recent sales'
                            : `${item.daysOfStockLeft} days`}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onAddStockPurchase(item.productId)}
                      className="min-h-[36px] rounded-lg bg-[#0B1528] dark:bg-emerald-600 px-3 text-xs font-semibold text-white whitespace-nowrap hover:opacity-95"
                    >
                      Buy Stock
                    </button>
                  </div>
                </div>

                {(item.primaryReorderAlertText || item.stockOutAlertText) && (
                  <div className="space-y-1.5">
                    {item.primaryReorderAlertText && (
                      <div className="flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-950 dark:text-amber-200">
                        <Clock className="h-3.5 w-3.5 mt-0.5 shrink-0 text-amber-700 dark:text-amber-400" />
                        <span>{item.primaryReorderAlertText}</span>
                      </div>
                    )}
                    {item.stockOutAlertText && (
                      <div className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs text-red-900 dark:text-red-200">
                        <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0 text-red-600 dark:text-red-400" />
                        <span>{item.stockOutAlertText}</span>
                      </div>
                    )}
                  </div>
                )}

                {item.hasEnoughSalesHistory && item.avgDailySales30d > 0 ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {item.sourceOptions.map((opt) => (
                        <div
                          key={opt.sourceType}
                          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] p-3 text-xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900 dark:text-white">
                              {opt.sourceLabel}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {opt.leadTimeDays}d + {opt.safetyBufferDays}d buf
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500 dark:text-slate-400">
                              Suggested reorder date
                            </span>
                            <span
                              className={`font-mono tabular-nums font-semibold ${
                                opt.isReorderOverdue
                                  ? 'text-red-600 dark:text-red-400'
                                  : opt.isReorderDueSoon
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-slate-900 dark:text-white'
                              }`}
                            >
                              {opt.reorderDate ? formatNairobiDate(opt.reorderDate) : '—'}
                              {opt.isReorderOverdue ? ' (Past due)' : ''}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500 dark:text-slate-400">
                              Suggested qty (cap)
                            </span>
                            <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                              {opt.suggestedQty} units
                            </span>
                          </div>

                          {opt.wasCappedBySafeToReinvest && (
                            <div className="text-[11px] text-amber-700 dark:text-amber-400">
                              Capped by Safe to Reinvest (target: {opt.rawSuggestedQty} units)
                            </div>
                          )}

                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            <span>
                              {opt.lastLandedCostPerUnit > 0
                                ? `Last batch: ${formatKsh(opt.lastLandedCostPerUnit)}/u`
                                : 'No prior batch cost'}
                            </span>
                            {opt.suggestedQty > 0 && opt.lastLandedCostPerUnit > 0 && (
                              <span>Est. {formatKsh(opt.estimatedCost)}</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {item.multiSourceComparison && (
                      <div className="rounded-lg border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/25 px-3 py-2 text-xs text-sky-950 dark:text-sky-200">
                        {item.multiSourceComparison.summaryLabel}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {!item.hasEnoughSalesHistory
                      ? 'Not enough data — record at least 14 days of sales history to estimate a reorder date and suggested quantity.'
                      : 'No sales recorded in the last 30 days, so no reorder is suggested right now.'}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* SECTION 8: BUYING COST TREND (LAST 5 BATCHES PER PRODUCT) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#0B1528] dark:text-emerald-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                8. Buying Cost Trend (Last 5 Batches)
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Landed cost per unit across your most recent 5 batches per product with % change from
              the previous batch
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All (${report.costTrends.length})` },
                {
                  id: 'rising',
                  label: `Rising (${report.costTrends.filter((r) => r.direction === 'rising').length})`,
                },
                {
                  id: 'falling',
                  label: `Falling (${report.costTrends.filter((r) => r.direction === 'falling').length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCostTrendFilter(tab.id)}
                className={`min-h-[34px] rounded-xl px-3 py-1 text-xs font-semibold transition whitespace-nowrap ${
                  costTrendFilter === tab.id
                    ? 'bg-[#0B1528] text-white dark:bg-emerald-600'
                    : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] text-slate-700 dark:text-slate-300'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredCostTrends.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            {report.costTrends.length === 0
              ? 'No arrived purchase batches recorded yet.'
              : 'No products match this cost trend filter.'}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredCostTrends.map((row) => (
              <div
                key={row.productId}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0B1528]/60 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      {row.productName}
                    </span>{' '}
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      ({row.sku})
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
                    <span className="font-bold text-slate-900 dark:text-white">
                      Latest: {formatKsh(row.latestLandedCost)}/u
                    </span>
                    {row.direction === 'rising' && row.latestPctChangeFromPrev !== null && (
                      <span className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:text-red-300">
                        Rising (+{row.latestPctChangeFromPrev}%)
                      </span>
                    )}
                    {row.direction === 'falling' && row.latestPctChangeFromPrev !== null && (
                      <span className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        Falling ({row.latestPctChangeFromPrev}%)
                      </span>
                    )}
                    {row.direction === 'steady' && (
                      <span className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        Steady (0%)
                      </span>
                    )}
                    {row.direction === 'single' && (
                      <span className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        1 batch
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                  {row.batches.map((b) => (
                    <div
                      key={b.batchId}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] p-2.5 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                        <span>{formatNairobiDate(b.purchaseDate)}</span>
                        <span className="font-mono">{b.initialQty}u</span>
                      </div>
                      <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
                        {b.sourceLabel}
                      </div>
                      <div className="font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                        {formatKsh(b.landedCostPerUnit)}
                      </div>
                      <div className="font-mono tabular-nums text-[11px]">
                        {b.pctChangeFromPrev === null ? (
                          <span className="font-sans text-slate-400">First batch</span>
                        ) : b.pctChangeFromPrev > 0 ? (
                          <span className="font-semibold text-red-600 dark:text-red-400">
                            +{b.pctChangeFromPrev}% vs prev
                          </span>
                        ) : b.pctChangeFromPrev < 0 ? (
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            {b.pctChangeFromPrev}% vs prev
                          </span>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400">0% vs prev</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
