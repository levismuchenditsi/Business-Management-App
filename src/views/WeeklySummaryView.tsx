import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  Banknote,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Flame,
  Hourglass,
  LineChart,
  ListChecks,
  PiggyBank,
  Share2,
  TrendingDown,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { MetricInfoButton } from '../components/MetricInfoButton';
import { updateAppSettings } from '../db/database';
import type {
  AppSettings,
  CustomerReturn,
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
import { exportWeeklySummaryPdf, buildWeeklySummaryPdfDoc } from '../utils/exporters';
import { formatNairobiDate, getNairobiTodayDate } from '../utils/format';
import { formatKsh } from '../utils/money';
import { addDaysYmd } from '../utils/performance';
import {
  buildWeeklySummaryShareText,
  computeWeeklySummaryReport,
  DEFAULT_WEEKLY_SHARE_OPTIONS,
  getCurrentWeekStart,
  getLastCompletedWeekStart,
  type WeeklySummaryShareOptions,
} from '../utils/weeklySummary';

interface WeeklySummaryViewProps {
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

export const WeeklySummaryView: React.FC<WeeklySummaryViewProps> = ({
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
  const currentWeekStart = useMemo(() => getCurrentWeekStart(today), [today]);
  const lastCompletedWeekStart = useMemo(() => getLastCompletedWeekStart(today), [today]);

  // Default view: last completed week (Mon 00:00 to Sun 23:59 Africa/Nairobi)
  const [selectedWeekStart, setSelectedWeekStart] = useState<string>(lastCompletedWeekStart);
  const [openInfoId, setOpenInfoId] = useState<string | null>(null);

  // Share Preview Modal State
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareOptions, setShareOptions] = useState<WeeklySummaryShareOptions>(
    DEFAULT_WEEKLY_SHARE_OPTIONS
  );
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  const toggleInfo = (id: string) => {
    setOpenInfoId((prev) => (prev === id ? null : id));
  };

  const report = useMemo(
    () =>
      computeWeeklySummaryReport({
        weekStartMonday: selectedWeekStart,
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
      selectedWeekStart,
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

  const sharePreviewText = useMemo(
    () => buildWeeklySummaryShareText(report, settings.businessName, shareOptions),
    [report, settings.businessName, shareOptions]
  );

  const canGoNext = selectedWeekStart < currentWeekStart;

  const handlePrevWeek = () => {
    setSelectedWeekStart((prev) => addDaysYmd(prev, -7));
  };

  const handleNextWeek = () => {
    if (!canGoNext) return;
    const next = addDaysYmd(selectedWeekStart, 7);
    setSelectedWeekStart(next > currentWeekStart ? currentWeekStart : next);
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(sharePreviewText);
      setShareFeedback('Summary text copied to clipboard.');
    } catch {
      setShareFeedback('Could not copy automatically — select the preview text to copy.');
    }
    setTimeout(() => setShareFeedback(null), 3500);
  };

  const handleNativeShareText = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${settings.businessName} — Weekly Summary`,
          text: sharePreviewText,
        });
        setShareFeedback('Summary shared.');
        setTimeout(() => setShareFeedback(null), 3500);
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    await handleCopyText();
  };

  const handleDownloadPdf = () => {
    const filename = exportWeeklySummaryPdf(report, settings.businessName, shareOptions);
    setShareFeedback(`Saved PDF on device: ${filename}`);
    setTimeout(() => setShareFeedback(null), 3500);
  };

  const handleSharePdf = async () => {
    try {
      const doc = buildWeeklySummaryPdfDoc(report, settings.businessName, shareOptions);
      const blob = doc.output('blob');
      const file = new File([blob], `weekly-summary-${report.week.weekStart}.pdf`, {
        type: 'application/pdf',
      });
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] }) &&
        typeof navigator.share === 'function'
      ) {
        await navigator.share({
          title: `${settings.businessName} — Weekly Summary`,
          files: [file],
        });
        setShareFeedback('PDF shared.');
        setTimeout(() => setShareFeedback(null), 3500);
        return;
      }
      handleDownloadPdf();
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      handleDownloadPdf();
    }
  };

  const canShareFiles = useMemo(() => {
    if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function') return false;
    try {
      const testFile = new File([''], 'test.pdf', { type: 'application/pdf' });
      return navigator.canShare({ files: [testFile] });
    } catch {
      return false;
    }
  }, []);

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <section className="rounded-2xl bg-[#0B1528] dark:bg-[#111E36] p-5 sm:p-6 text-white border border-slate-800/40">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 hover:text-emerald-300"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Dashboard</span>
              </button>
              <span className="text-slate-500">·</span>
              <span className="text-xs text-slate-300">
                {settings.businessName} · Africa/Nairobi
              </span>
            </div>
            <h1 className="mt-1.5 text-xl sm:text-2xl font-bold tracking-tight">
              Weekly Business Summary
            </h1>
            <p className="mt-1 text-xs text-slate-300">
              {report.week.label}
              {report.week.isCurrentIncompleteWeek && (
                <span className="ml-2 inline-block rounded-md bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                  Incomplete week (so far)
                </span>
              )}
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
              onClick={() => onNavigate('performance')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/15 whitespace-nowrap"
            >
              <LineChart className="h-4 w-4 text-emerald-400" />
              <span>Performance</span>
            </button>

            <button
              type="button"
              onClick={() => setShareModalOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 whitespace-nowrap"
            >
              <Share2 className="h-4 w-4" />
              <span>Share summary</span>
            </button>
          </div>
        </div>
      </section>

      {/* Week Navigation Bar */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrevWeek}
              aria-label="Previous week"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div className="px-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                <Calendar className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  {formatNairobiDate(report.week.weekStart)} –{' '}
                  {formatNairobiDate(report.week.weekEnd)}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Mon 00:00 to Sun 23:59 (Africa/Nairobi)
                {report.week.isCurrentIncompleteWeek && ' · Incomplete week'}
              </div>
            </div>

            <button
              type="button"
              onClick={handleNextWeek}
              disabled={!canGoNext}
              aria-label="Next week"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedWeekStart(lastCompletedWeekStart)}
              className={`min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                selectedWeekStart === lastCompletedWeekStart
                  ? 'bg-[#0B1528] text-white dark:bg-emerald-600'
                  : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              Last completed week
            </button>

            <button
              type="button"
              onClick={() => setSelectedWeekStart(currentWeekStart)}
              className={`min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                selectedWeekStart === currentWeekStart
                  ? 'bg-amber-600 text-white'
                  : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              This week so far (incomplete)
            </button>
          </div>
        </div>

        {report.week.isCurrentIncompleteWeek && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <Hourglass className="h-4 w-4 shrink-0" />
            <span>
              <strong>Incomplete week:</strong> Figures cover Monday through today (
              {formatNairobiDate(report.week.effectiveEndDate)}) and will keep changing until Sunday
              23:59.
            </span>
          </div>
        )}
      </section>

      {/* SECTION 1: HEADLINE */}
      <section
        className={`rounded-2xl border p-5 ${
          report.headlineTone === 'positive'
            ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/25'
            : report.headlineTone === 'negative'
              ? 'border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/25'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36]'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                report.headlineTone === 'positive'
                  ? 'bg-emerald-600 text-white'
                  : report.headlineTone === 'negative'
                    ? 'bg-red-600 text-white'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              {report.headlineTone === 'positive' ? (
                <TrendingUp className="h-5 w-5" />
              ) : report.headlineTone === 'negative' ? (
                <TrendingDown className="h-5 w-5" />
              ) : (
                <Calendar className="h-5 w-5" />
              )}
            </div>
            <div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                1. Weekly Headline
              </div>
              <h2 className="mt-0.5 text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug">
                {report.headline}
              </h2>
              {!report.hasPriorHistory && report.hasActivityInWeek && (
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Not enough data yet for week-over-week comparison — no recorded history before{' '}
                  {formatNairobiDate(report.week.weekStart)}.
                </p>
              )}
            </div>
          </div>

          <MetricInfoButton
            id="ws-headline"
            title="Weekly Headline"
            meaning="A plain-language summary of whether your business made a profit or a loss this week after covering stock costs and expenses."
            formula="Computed from live Net Profit = Sales Revenue − FIFO COGS − Operating Expenses + Other Income − Other Expenses − Stock Write-offs."
            activeId={openInfoId}
            onToggle={toggleInfo}
          />
        </div>
      </section>

      {/* SECTION 2: KEY NUMBERS (WITH CHANGE VS PREVIOUS WEEK) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              2. Key Numbers vs Previous Week
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Compared against {formatNairobiDate(report.previousWeek.weekStart)} –{' '}
              {formatNairobiDate(report.previousWeek.weekEnd)}
            </p>
          </div>
          {!report.hasPriorHistory && (
            <span className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Not enough data yet — no prior week history
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {report.metrics.map((m) => {
            const valueFormatted = m.isCurrency
              ? formatKsh(m.currentValue)
              : m.currentValue.toLocaleString('en-KE');
            const prevFormatted = m.isCurrency
              ? formatKsh(m.previousValue)
              : m.previousValue.toLocaleString('en-KE');
            const deltaAbsFormatted = m.isCurrency
              ? formatKsh(Math.abs(m.deltaAmount))
              : Math.abs(m.deltaAmount).toLocaleString('en-KE');
            const deltaSigned =
              m.deltaAmount > 0
                ? `+${deltaAbsFormatted}`
                : m.deltaAmount < 0
                  ? `−${deltaAbsFormatted}`
                  : m.isCurrency
                    ? 'KSh 0'
                    : '0';

            const trendColor =
              m.trend === 'better'
                ? 'text-emerald-700 dark:text-emerald-400'
                : m.trend === 'worse'
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-slate-500 dark:text-slate-400';

            return (
              <div
                key={m.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {m.label}
                  </span>
                  <MetricInfoButton
                    id={`ws-metric-${m.id}`}
                    title={m.label}
                    meaning={m.infoMeaning}
                    formula={m.infoFormula}
                    activeId={openInfoId}
                    onToggle={toggleInfo}
                  />
                </div>

                <div className="font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-white">
                  {valueFormatted}
                </div>

                {m.notEnoughData ? (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Not enough data yet (no previous week to compare with)
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                    <span className={`font-mono tabular-nums font-semibold ${trendColor}`}>
                      {deltaSigned} ({m.pctChangeLabel})
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      Prev: {prevFormatted}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 3: CASH THIS WEEK */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Banknote className="h-5 w-5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                3. Cash This Week
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                <strong>Profit and cash are different:</strong> Net profit (
                <span className="font-mono tabular-nums">
                  {formatKsh(report.cash.netProfitForComparison)}
                </span>
                ) tracks sales minus stock cost and expenses, while cash tracks real money received
                and paid out.
              </p>
            </div>
          </div>
          <MetricInfoButton
            id="ws-cash-section"
            title="Cash This Week vs Profit"
            meaning="Cash can be higher or lower than profit because credit sales are profit before customers pay, and paying suppliers or buying stock reduces cash without immediately reducing profit."
            formula="Net Cash Movement = Money Received − Money Spent. Cash on Hand at End of Week includes Owner Capital plus cumulative net cash through Sunday 23:59."
            activeId={openInfoId}
            onToggle={toggleInfo}
          />
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B1528] p-3.5 space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Money Received
              </span>
              <MetricInfoButton
                id="ws-cash-in"
                title="Money Received"
                meaning="Actual cash and M-Pesa/bank money collected from customers (new sales and unpaid balances) plus other income."
                formula="Customer Payments Collected + Other Income Received in the week."
                activeId={openInfoId}
                onToggle={toggleInfo}
              />
            </div>
            <div className="font-mono tabular-nums text-base sm:text-lg font-bold text-emerald-700 dark:text-emerald-400">
              {formatKsh(report.cash.moneyReceived)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Sales/Debt {formatKsh(report.cash.customerPaymentsIn)}
              {report.cash.otherIncomeIn > 0
                ? ` · Other +${formatKsh(report.cash.otherIncomeIn)}`
                : ''}
            </div>
          </div>

          <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B1528] p-3.5 space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Money Spent
              </span>
              <MetricInfoButton
                id="ws-cash-out"
                title="Money Spent"
                meaning="All cash paid out during the week for operating expenses, supplier payments, customer cash refunds, and other expenses."
                formula="Operating Expenses + Supplier Payments + Customer Cash Refunds + Other Expenses."
                activeId={openInfoId}
                onToggle={toggleInfo}
              />
            </div>
            <div className="font-mono tabular-nums text-base sm:text-lg font-bold text-red-600 dark:text-red-400">
              {formatKsh(report.cash.moneySpent)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Exp {formatKsh(report.cash.operatingExpensesOut + report.cash.otherExpensesOut)} ·
              Suppliers {formatKsh(report.cash.supplierPaymentsOut)}
            </div>
          </div>

          <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B1528] p-3.5 space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Net Cash Movement
              </span>
              <MetricInfoButton
                id="ws-cash-net"
                title="Net Cash Movement"
                meaning="Whether more operating cash came in than went out during this week."
                formula="Money Received − Money Spent."
                activeId={openInfoId}
                onToggle={toggleInfo}
              />
            </div>
            <div
              className={`font-mono tabular-nums text-base sm:text-lg font-bold ${
                report.cash.netCashMovement >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {report.cash.netCashMovement >= 0 ? '+' : '−'}
              {formatKsh(Math.abs(report.cash.netCashMovement))}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {report.cash.ownerCapitalAddedInWeek > 0
                ? `+ ${formatKsh(report.cash.ownerCapitalAddedInWeek)} owner capital added`
                : 'Operating cash in minus out'}
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-3.5 space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                Cash on Hand (End of Week)
              </span>
              <MetricInfoButton
                id="ws-cash-ending"
                title="Cash on Hand at End of Week"
                meaning="Estimated total cash balance held by the business at Sunday 23:59 (or today for an incomplete week), including owner capital."
                formula="All Owner Capital + Customer Payments + Other Income − Suppliers Paid − Expenses − Cash Refunds up to the end of the selected week."
                activeId={openInfoId}
                onToggle={toggleInfo}
              />
            </div>
            <div className="font-mono tabular-nums text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              {formatKsh(report.cash.cashOnHandAtEndOfWeek)}
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-300">
              As of {formatNairobiDate(report.week.effectiveEndDate)}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 4: BEST & SLOWEST PRODUCT OF THE WEEK */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                4. Best Product of the Week
              </h2>
            </div>
            <MetricInfoButton
              id="ws-best-prod"
              title="Best Product of the Week"
              meaning="The product that generated the highest total gross profit in this week."
              formula="Ranked by (Product Net Revenue − Product FIFO COGS) across active sales in the week."
              activeId={openInfoId}
              onToggle={toggleInfo}
            />
          </div>

          {report.bestProduct ? (
            <div className="space-y-2">
              <div className="text-base font-bold text-slate-900 dark:text-white">
                {report.bestProduct.productName}{' '}
                <span className="font-mono text-xs font-normal text-slate-500">
                  ({report.bestProduct.sku})
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Gross Profit</div>
                  <div className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                    {formatKsh(report.bestProduct.grossProfit)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Units Sold</div>
                  <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                    {report.bestProduct.unitsSold}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Margin</div>
                  <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                    {report.bestProduct.marginPct}%
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No product sales recorded in this week.
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Hourglass className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Slowest Product (In Stock, 0 Sales)
              </h2>
            </div>
            <MetricInfoButton
              id="ws-slowest-prod"
              title="Slowest Product This Week"
              meaning="A product you currently have in stock that had zero sales during this week, prioritized by longest time since its last sale and stock value tied up."
              formula="In-stock products (remaining batch qty > 0) with 0 net units sold in the selected week."
              activeId={openInfoId}
              onToggle={toggleInfo}
            />
          </div>

          {report.slowestProduct ? (
            <div className="space-y-2">
              <div className="text-base font-bold text-slate-900 dark:text-white">
                {report.slowestProduct.productName}{' '}
                <span className="font-mono text-xs font-normal text-slate-500">
                  ({report.slowestProduct.sku})
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">In Stock</div>
                  <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                    {report.slowestProduct.currentStock} units
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Cost Tied Up</div>
                  <div className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-400">
                    {formatKsh(report.slowestProduct.stockCostValue)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Last Sold</div>
                  <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                    {report.slowestProduct.daysSinceLastSale !== null
                      ? `${report.slowestProduct.daysSinceLastSale}d ago`
                      : 'Never'}
                  </div>
                </div>
              </div>
              {report.unsoldInStockCount > 1 && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  +{report.unsoldInStockCount - 1} other in-stock product
                  {report.unsoldInStockCount - 1 === 1 ? '' : 's'} also had no sales this week.
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {products.length === 0
                ? 'No products recorded yet.'
                : 'Every product currently in stock had at least one sale this week.'}
            </p>
          )}
        </div>
      </section>

      {/* SECTION 5: STOCK ATTENTION (FAST SELLERS MARKED FIRST) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                5. Stock Attention (Fast Sellers First)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Products currently at or below minimum stock alert, with fast-selling items ordered
                first.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <MetricInfoButton
              id="ws-stock-attention"
              title="Stock Attention"
              meaning="Highlights products running low or out of stock right now so you prioritize fast-moving earners before losing sales."
              formula="Products where Current Stock <= Min Stock Alert, sorted with Fast Movers (<= 14 days of stock left) first."
              activeId={openInfoId}
              onToggle={toggleInfo}
            />
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
            >
              Open Inventory
            </button>
          </div>
        </div>

        {report.stockAttention.length === 0 ? (
          <div className="rounded-xl border border-emerald-200/70 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/15 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>All products are currently above their minimum stock alert levels.</span>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {report.stockAttention.map((item) => (
              <div
                key={item.productId}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {item.productName}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">({item.sku})</span>
                    {item.isFastSeller && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                        <Flame className="h-3 w-3" />
                        Fast seller
                      </span>
                    )}
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        item.isOutOfStock
                          ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                          : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {item.isOutOfStock ? 'Out of stock' : 'Low stock'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    Left: {item.currentStock} · Min alert: {item.minStockAlert} · Pace:{' '}
                    {item.unitsPerWeek}/wk
                    {item.daysOfStockRemaining !== null && !item.isOutOfStock
                      ? ` (~${item.daysOfStockRemaining}d stock left)`
                      : ''}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onAddStockPurchase(item.productId)}
                  className="min-h-[38px] shrink-0 rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-95 whitespace-nowrap"
                >
                  Restock
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* SECTION 6: MONEY OWED (CUSTOMERS & SUPPLIERS) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-[#0B1528] dark:text-emerald-400 shrink-0" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              6. Money Owed (Receivables &amp; Payables)
            </h2>
          </div>
          <MetricInfoButton
            id="ws-money-owed"
            title="Money Owed"
            meaning="Shows unpaid credit balances customers still owe you (and how many days since the oldest unpaid sale), alongside balances you still owe suppliers."
            formula="Customer Owed = sum of unpaid balances on active sales net of returns. Supplier Owed = sum of unpaid balances across stock purchases."
            activeId={openInfoId}
            onToggle={toggleInfo}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Customers who owe me */}
          <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1528] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  Customers Who Owe You
                </div>
                <div className="font-mono tabular-nums text-base font-bold text-amber-600 dark:text-amber-400">
                  Total: {formatKsh(report.totalCustomerOwed)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('sales')}
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                Receive Payments
              </button>
            </div>

            {report.customersWhoOwe.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No unpaid customer balances right now.
              </p>
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800 max-h-60 overflow-y-auto">
                {report.customersWhoOwe.map((cust) => (
                  <div
                    key={cust.key}
                    className="flex items-center justify-between gap-2 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">
                        {cust.customerName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {cust.daysOutstanding} day{cust.daysOutstanding === 1 ? '' : 's'} owed ·{' '}
                        {cust.saleRefs.join(', ')}
                      </div>
                    </div>
                    <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-400 shrink-0">
                      {formatKsh(cust.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Supplier balances I owe */}
          <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1528] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  Supplier Balances You Owe
                </div>
                <div className="font-mono tabular-nums text-base font-bold text-red-600 dark:text-red-400">
                  Total: {formatKsh(report.totalSupplierOwed)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('expenses')}
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                Pay Suppliers
              </button>
            </div>

            {report.suppliersOwed.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                All stock purchases are settled — KSh 0 owed to suppliers.
              </p>
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800 max-h-60 overflow-y-auto">
                {report.suppliersOwed.map((sup) => (
                  <div
                    key={sup.purchaseId}
                    className="flex items-center justify-between gap-2 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">
                        {sup.supplierName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {sup.supplierReference} · {sup.daysOutstanding}d owed
                      </div>
                    </div>
                    <span className="font-mono tabular-nums font-bold text-red-600 dark:text-red-400 shrink-0">
                      {formatKsh(sup.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 7: SAFE TO REINVEST */}
      <section className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-[#111E36] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <PiggyBank className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              7. Safe to Reinvest Now
            </h2>
            <MetricInfoButton
              id="ws-safe-reinvest"
              title="Safe to Reinvest"
              meaning="How much cash is available right now to spend on new stock without risking supplier bills or your operating expense safety buffer."
              formula="max(0, Current Cash on Hand − Unpaid Supplier Balances − Safety Reserve) — exact same calculation as the Performance screen."
              activeId={openInfoId}
              onToggle={toggleInfo}
            />
          </div>
          <div className="font-mono tabular-nums text-2xl font-bold text-emerald-700 dark:text-emerald-400">
            {formatKsh(report.safeToReinvest)}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Cash {formatKsh(report.currentCashOnHand)} − Suppliers{' '}
            {formatKsh(report.unpaidSupplierBalances)} − Reserve{' '}
            {formatKsh(report.totalReserveRequired)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('performance')}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:opacity-95 whitespace-nowrap"
        >
          <span>View full breakdown</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </section>

      {/* SECTION 8: THIS WEEK'S TO-DO LIST (UP TO 5 SUGGESTED ACTIONS) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ListChecks className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                8. This Week&apos;s Suggested To-Do List
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Suggestions only — rule-based actions computed locally from your records.
              </p>
            </div>
          </div>
          <MetricInfoButton
            id="ws-todos"
            title="Suggested To-Do List"
            meaning="Up to 5 practical next steps generated automatically from unpaid customer balances, low/fast-moving stock, slow items, supplier bills, and weekly profit."
            formula="Deterministic local rules over live stock, unpaid balances, and weekly profit (no external services or AI)."
            activeId={openInfoId}
            onToggle={toggleInfo}
          />
        </div>

        {report.todos.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No urgent follow-ups triggered right now. Keep recording sales and expenses regularly.
          </p>
        ) : (
          <div className="space-y-2">
            {report.todos.map((todo) => (
              <button
                key={todo.id}
                type="button"
                onClick={() => onNavigate(todo.targetTab)}
                className="flex w-full min-h-[48px] items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1528] px-4 py-3 text-left text-xs transition hover:border-emerald-500/60 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-white">{todo.text}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Suggestion · Tap to open {todo.targetTab}
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              </button>
            ))}
          </div>
        )}
      </section>

      {/* SHARE SUMMARY PREVIEW MODAL */}
      {shareModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Share weekly summary preview"
        >
          <div className="w-full sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#111E36] border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Preview &amp; Share Weekly Summary
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Choose exactly what to include before sharing. Customer phone numbers and private
                  notes are never included.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                aria-label="Close share preview"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Section Selection Checkboxes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {[
                { key: 'includeKeyNumbers' as const, label: 'Key numbers & week change' },
                { key: 'includeCashSummary' as const, label: 'Cash received, spent & on hand' },
                { key: 'includeProducts' as const, label: 'Best & slowest products' },
                {
                  key: 'includeStockAndReinvest' as const,
                  label: 'Stock attention & Safe to reinvest',
                },
                { key: 'includeMoneyOwedTotals' as const, label: 'Total money owed (receivables/payables)' },
                { key: 'includeTodos' as const, label: 'Suggested weekly to-do list' },
              ].map((opt) => (
                <label
                  key={opt.key}
                  className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1528] px-3 py-2 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={shareOptions[opt.key]}
                    onChange={(e) =>
                      setShareOptions((prev) => ({
                        ...prev,
                        [opt.key]: e.target.checked,
                        ...(opt.key === 'includeMoneyOwedTotals' && !e.target.checked
                          ? { includePartyNames: false }
                          : {}),
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                  />
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {opt.label}
                  </span>
                </label>
              ))}

              {shareOptions.includeMoneyOwedTotals && (
                <label className="sm:col-span-2 flex items-center gap-2 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 px-3 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={shareOptions.includePartyNames}
                    onChange={(e) =>
                      setShareOptions((prev) => ({
                        ...prev,
                        includePartyNames: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-amber-400 text-amber-600 focus:ring-amber-600"
                  />
                  <span className="font-medium text-amber-900 dark:text-amber-200">
                    Include customer &amp; supplier names in Money Owed (off by default for privacy)
                  </span>
                </label>
              )}
            </div>

            {/* Live Preview */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Preview (exactly what will be shared)
              </div>
              <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1528] p-3.5 font-sans text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                {sharePreviewText}
              </pre>
            </div>

            {shareFeedback && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                <Check className="h-4 w-4 shrink-0" />
                <span>{shareFeedback}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void handleNativeShareText()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <Share2 className="h-4 w-4" />
                <span>Share Text via Phone</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCopyText()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Copy className="h-4 w-4" />
                <span>Copy Text</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadPdf}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0B1528] px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
              >
                <Download className="h-4 w-4" />
                <span>Download PDF (Offline)</span>
              </button>

              {canShareFiles && (
                <button
                  type="button"
                  onClick={() => void handleSharePdf()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-emerald-600/40 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300"
                >
                  <FileText className="h-4 w-4" />
                  <span>Share PDF via Phone</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
