import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Calculator,
  Calendar,
  ClipboardList,
  LineChart,
  PackagePlus,
  Settings,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Truck,
} from 'lucide-react';
import type {
  CustomerReturn,
  DashboardDatePreset,
  ExpenseEntry,
  InventoryBatch,
  NavTab,
  Product,
  Sale,
  SalePayment,
  StockAdjustment,
  StockPurchase,
  SupplierPayment,
} from '../types/business';
import { OfflineChart } from '../components/OfflineChart';
import { computeDashboardMetrics, resolveDashboardDateRange } from '../utils/dashboard';
import { formatNairobiDate, getNairobiTodayDate } from '../utils/format';
import { computeMarginPct, formatKsh } from '../utils/money';

interface DashboardViewProps {
  businessName: string;
  isDark: boolean;
  products: Product[];
  batches: InventoryBatch[];
  purchases: StockPurchase[];
  sales: Sale[];
  salePayments: SalePayment[];
  customerReturns: CustomerReturn[];
  expenses: ExpenseEntry[];
  stockAdjustments: StockAdjustment[];
  supplierPayments: SupplierPayment[];
  onNavigate: (tab: NavTab) => void;
  onAddProduct: () => void;
  onAddStockPurchase: (productId?: string) => void;
  onAddSale: () => void;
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

export const DashboardView: React.FC<DashboardViewProps> = ({
  businessName,
  isDark,
  products,
  batches,
  purchases,
  sales,
  salePayments,
  customerReturns,
  expenses,
  stockAdjustments,
  supplierPayments,
  onNavigate,
  onAddProduct,
  onAddStockPurchase,
  onAddSale,
}) => {
  const today = useMemo(() => getNairobiTodayDate(), []);
  const [preset, setPreset] = useState<DashboardDatePreset>('this_month');
  const [customFrom, setCustomFrom] = useState<string>(() => `${today.slice(0, 7)}-01`);
  const [customTo, setCustomTo] = useState<string>(today);

  const resolvedRange = useMemo(
    () => resolveDashboardDateRange(preset, customFrom, customTo, today),
    [preset, customFrom, customTo, today]
  );

  const metrics = useMemo(
    () =>
      computeDashboardMetrics({
        range: resolvedRange,
        products,
        batches,
        sales,
        salePayments,
        customerReturns,
        expenses,
        stockAdjustments,
        supplierPayments,
        purchases,
        todayOverride: today,
      }),
    [
      resolvedRange,
      products,
      batches,
      sales,
      salePayments,
      customerReturns,
      expenses,
      stockAdjustments,
      supplierPayments,
      purchases,
      today,
    ]
  );

  const hasAnyBusinessData =
    products.length > 0 ||
    purchases.length > 0 ||
    sales.length > 0 ||
    expenses.length > 0 ||
    stockAdjustments.length > 0;

  const lowStockProducts = useMemo(() => {
    const stockByProd = new Map<string, number>();
    for (const b of batches) {
      if (b.remainingQty > 0) {
        stockByProd.set(b.productId, (stockByProd.get(b.productId) ?? 0) + b.remainingQty);
      }
    }
    return products
      .map((p) => ({ product: p, stock: stockByProd.get(p.id) ?? 0 }))
      .filter(({ product, stock }) => stock <= product.minStockAlert)
      .sort((a, b) => a.stock - b.stock);
  }, [products, batches]);

  const inventoryDoughnut = useMemo(() => {
    const top = metrics.inventoryDistribution.slice(0, 6);
    const tail = metrics.inventoryDistribution.slice(6);
    const labels = top.map((d) => d.productName);
    const values = top.map((d) => d.costValue);
    if (tail.length > 0) {
      labels.push(`Other (${tail.length})`);
      values.push(tail.reduce((acc, d) => acc + d.costValue, 0));
    }
    return { labels, values };
  }, [metrics.inventoryDistribution]);

  const grossMarginPct = useMemo(
    () => computeMarginPct(metrics.salesRevenue, metrics.cogs),
    [metrics.salesRevenue, metrics.cogs]
  );

  const rangeSubtitle = useMemo(() => {
    if (!resolvedRange.startDate && !resolvedRange.endDate) {
      return 'All recorded dates (Africa/Nairobi)';
    }
    if (resolvedRange.startDate === resolvedRange.endDate && resolvedRange.startDate) {
      return formatNairobiDate(resolvedRange.startDate);
    }
    const startLabel = resolvedRange.startDate
      ? formatNairobiDate(resolvedRange.startDate)
      : 'Start';
    const endLabel = resolvedRange.endDate ? formatNairobiDate(resolvedRange.endDate) : 'Present';
    return `${startLabel} – ${endLabel}`;
  }, [resolvedRange]);

  const timeLabels = useMemo(() => metrics.timeSeries.map((p) => p.label), [metrics.timeSeries]);
  const monthlyLabels = useMemo(
    () => metrics.monthlyPerformance.map((p) => p.label),
    [metrics.monthlyPerformance]
  );

  return (
    <div className="space-y-5">
      {/* Header Banner & Quick Actions */}
      <section className="rounded-2xl bg-[#0B1528] dark:bg-[#111E36] p-5 sm:p-6 text-white border border-slate-800/40">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-300">
              {businessName} · Africa/Nairobi (KSh)
            </p>
            <h1 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight">
              Business Overview
            </h1>
            <p className="mt-1 text-xs text-slate-300">
              Showing <span className="font-semibold text-white">{resolvedRange.label}</span> ·{' '}
              {rangeSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onAddSale}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="h-4 w-4" />
              <span>New Sale</span>
            </button>
            <button
              type="button"
              onClick={() => onAddStockPurchase()}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/15 whitespace-nowrap shrink-0"
            >
              <Truck className="h-4 w-4" />
              <span>Purchase Stock</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('pricing')}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/15 whitespace-nowrap shrink-0"
            >
              <Calculator className="h-4 w-4" />
              <span>Pricing</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('performance')}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/15 whitespace-nowrap shrink-0"
            >
              <LineChart className="h-4 w-4 text-emerald-400" />
              <span>Performance</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('weekly_summary')}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/15 whitespace-nowrap shrink-0"
            >
              <Calendar className="h-4 w-4 text-emerald-400" />
              <span>Weekly Summary</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/15 whitespace-nowrap shrink-0"
            >
              <ClipboardList className="h-4 w-4 text-emerald-400" />
              <span>Orders</span>
            </button>
          </div>
        </div>
      </section>

      {metrics.overdueOrdersCount > 0 && (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-amber-300 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/35 px-4 py-3 text-xs"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-400 mt-0.5 shrink-0" />
            <div>
              <div className="font-bold text-amber-950 dark:text-amber-200">
                {metrics.overdueOrdersCount} purchase order
                {metrics.overdueOrdersCount === 1 ? '' : 's'} overdue by 7+ days
              </div>
              <div className="text-amber-900 dark:text-amber-300">
                Expected arrival passed more than 7 days ago. Open Orders to mark arrived or follow
                up.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0B1528] dark:bg-amber-600 px-3.5 text-xs font-semibold text-white whitespace-nowrap"
          >
            <span>Open Orders</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Prominent Weekly Summary & Performance Monitor Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-[#111E36] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
              <Calendar className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Weekly Business Summary
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                Key numbers vs last week, cash summary, best &amp; slowest items, money owed, and
                this week&apos;s suggested to-do list.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('weekly_summary')}
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 whitespace-nowrap"
          >
            <span>Open Weekly Summary</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </section>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B1528]/8 dark:bg-emerald-500/10 text-[#0B1528] dark:text-emerald-400">
              <LineChart className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Business Performance Monitor
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                See top earners, slow or dead stock, investment recovery, monthly profit/loss, and
                how much cash is safe to reinvest.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('performance')}
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:opacity-95 whitespace-nowrap"
          >
            <span>Open Performance</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </section>
      </div>

      {/* Date Filter Bar */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-3.5 sm:p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
          <Calendar className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>Date Filter</span>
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
                aria-label="Dashboard custom start date"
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
                aria-label="Dashboard custom end date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>
        )}
      </section>

      {/* Friendly Empty State when no data exists */}
      {!hasAnyBusinessData ? (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-7 sm:p-10 text-center space-y-5">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0B1528]/5 dark:bg-emerald-500/10 text-[#0B1528] dark:text-emerald-400">
            <PackagePlus className="h-7 w-7" />
          </div>
          <div className="max-w-lg mx-auto space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Welcome to Your Offline Business Dashboard
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Start by adding your first product and stock purchase, or load demonstration data in
              Settings to explore sales, FIFO costs, expenses, and live charts immediately.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onAddProduct}
              className="min-h-[44px] rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-95"
            >
              Add First Product
            </button>
            <button
              type="button"
              onClick={() => onAddStockPurchase()}
              className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 px-5 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              Record Stock Purchase
            </button>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-600/40 bg-emerald-50 dark:bg-emerald-950/30 px-5 py-2.5 text-sm font-semibold text-emerald-700 dark:text-emerald-300 hover:opacity-95 transition"
            >
              <Sparkles className="h-4 w-4" />
              <span>Load Demo Data in Settings</span>
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Section 1: Profit Summary Cards */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Profit &amp; Margin ({resolvedRange.label})
                </h2>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => onNavigate('sales')}
                  className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  Sales Screen
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('expenses')}
                  className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  Expenses Screen
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">Sales Revenue</div>
                <div className="mt-1 font-mono tabular-nums text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                  {formatKsh(metrics.salesRevenue)}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {metrics.salesCount} active sale{metrics.salesCount === 1 ? '' : 's'} (net)
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">COGS (FIFO)</div>
                <div className="mt-1 font-mono tabular-nums text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                  {formatKsh(metrics.cogs)}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Includes landed shipping on sold units
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">Gross Profit</div>
                <div className="mt-1 font-mono tabular-nums text-lg sm:text-xl font-bold text-emerald-700 dark:text-emerald-400">
                  {formatKsh(metrics.grossProfit)}
                </div>
                <div className="mt-1 font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                  Margin {grossMarginPct}%
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Operating Expenses
                </div>
                <div className="mt-1 font-mono tabular-nums text-lg sm:text-xl font-bold text-red-600 dark:text-red-400">
                  {formatKsh(metrics.operatingExpenses)}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Excludes inventory purchases
                </div>
              </div>

              <div className="col-span-2 sm:col-span-1 rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 p-4">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Net Profit
                </div>
                <div
                  className={`mt-1 font-mono tabular-nums text-lg sm:text-xl font-bold ${
                    metrics.netProfit >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {formatKsh(metrics.netProfit)}
                </div>
                <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                  Other +{formatKsh(metrics.otherIncome)} / -{formatKsh(metrics.otherExpenses)} ·
                  Loss -{formatKsh(metrics.inventoryWriteOffs)}
                </div>
              </div>
            </div>
          </section>

          {/* Section 2: Cash Balance & Receivables (Explicitly Separate from Profit) */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Banknote className="h-4 w-4 text-[#0B1528] dark:text-emerald-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Cash Flow &amp; Customer Balances ({resolvedRange.label})
                </h2>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Tracked separately from Net Profit
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">Money Received</div>
                <div className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-white">
                  {formatKsh(metrics.moneyReceived)}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Customer payments collected less cash refunds ({formatKsh(metrics.cashRefundsOut)})
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Outstanding Customer Balances
                </div>
                <div
                  className={`mt-1 font-mono tabular-nums text-xl font-bold ${
                    metrics.outstandingCustomerBalances > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {formatKsh(metrics.outstandingCustomerBalances)}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Unpaid balances on sales in this period
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Period Cash Balance (In − Out)
                </div>
                <div
                  className={`mt-1 font-mono tabular-nums text-xl font-bold ${
                    metrics.netCashFlow >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {formatKsh(metrics.netCashFlow)}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  Suppliers paid {formatKsh(metrics.supplierPaymentsOut)} · Expenses{' '}
                  {formatKsh(metrics.cashExpensesOut)}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Cash Tied Up in Transit
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('orders')}
                    className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap"
                  >
                    Orders ({metrics.inTransitOrdersCount})
                  </button>
                </div>
                <div className="mt-1 font-mono tabular-nums text-xl font-bold text-sky-700 dark:text-sky-400">
                  {formatKsh(metrics.cashTiedUpInTransit)}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Paid on unarrived orders (not stock value or expense)
                </div>
              </div>
            </div>
          </section>

          {/* Section 3: Current Inventory Snapshot */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Current Inventory Snapshot
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                <span>Open Inventory &amp; Reconciliation</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Inventory Value (Cost)
                </div>
                <div className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white">
                  {formatKsh(metrics.inventoryValueAtCost)}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  FIFO landed value
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Inventory Value (Selling)
                </div>
                <div className="mt-1 font-mono tabular-nums text-lg font-bold text-emerald-700 dark:text-emerald-400">
                  {formatKsh(metrics.inventoryValueAtSellingPrice)}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Est. retail potential
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Total Units in Stock
                </div>
                <div className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white">
                  {metrics.totalUnitsInStock.toLocaleString('en-KE')}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Across all batches
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Products in Stock
                </div>
                <div className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white">
                  {metrics.productsInStockCount}{' '}
                  <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                    / {products.length}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {metrics.outOfStockCount} out of stock
                </div>
              </div>

              <div className="col-span-2 sm:col-span-1 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">Low-Stock Count</div>
                <div
                  className={`mt-1 font-mono tabular-nums text-lg font-bold ${
                    metrics.lowStockCount > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {metrics.lowStockCount}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {metrics.lowStockCount > 0 ? 'At or below min stock' : 'Healthy stock levels'}
                </div>
              </div>
            </div>
          </section>

          {/* Section 4: Offline Analytics Charts (8 Charts) */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Performance &amp; Inventory Charts
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Computed live offline from local ledger records
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* 1. Sales over time */}
              <OfflineChart
                title="Sales Over Time"
                subtitle={`Net sales revenue (${resolvedRange.label})`}
                type="line"
                labels={timeLabels}
                isDark={isDark}
                datasets={[
                  {
                    label: 'Sales Revenue',
                    data: metrics.timeSeries.map((p) => p.salesRevenue),
                    color: '#059669',
                    borderColor: '#059669',
                    backgroundColor: 'rgba(5, 150, 105, 0.16)',
                    fill: true,
                  },
                ]}
                emptyMessage="No sales recorded in this date range."
              />

              {/* 2. Expenses over time */}
              <OfflineChart
                title="Expenses Over Time"
                subtitle={`Operating expenses (${resolvedRange.label})`}
                type="line"
                labels={timeLabels}
                isDark={isDark}
                datasets={[
                  {
                    label: 'Operating Expenses',
                    data: metrics.timeSeries.map((p) => p.operatingExpenses),
                    color: '#DC2626',
                    borderColor: '#DC2626',
                    backgroundColor: 'rgba(220, 38, 38, 0.14)',
                    fill: true,
                  },
                ]}
                emptyMessage="No operating expenses recorded in this date range."
              />

              {/* 3. Gross vs Net profit */}
              <OfflineChart
                title="Gross vs Net Profit"
                subtitle={`Profitability comparison (${resolvedRange.label})`}
                type="bar"
                labels={timeLabels}
                isDark={isDark}
                datasets={[
                  {
                    label: 'Gross Profit',
                    data: metrics.timeSeries.map((p) => p.grossProfit),
                    backgroundColor: isDark ? '#38BDF8' : '#0B1528',
                  },
                  {
                    label: 'Net Profit',
                    data: metrics.timeSeries.map((p) => p.netProfit),
                    backgroundColor: '#059669',
                  },
                ]}
                emptyMessage="No profit activity recorded in this date range."
              />

              {/* 4. Revenue vs Expenses */}
              <OfflineChart
                title="Revenue vs Expenses"
                subtitle={`Sales revenue compared with operating expenses (${resolvedRange.label})`}
                type="bar"
                labels={timeLabels}
                isDark={isDark}
                datasets={[
                  {
                    label: 'Sales Revenue',
                    data: metrics.timeSeries.map((p) => p.salesRevenue),
                    backgroundColor: '#059669',
                  },
                  {
                    label: 'Operating Expenses',
                    data: metrics.timeSeries.map((p) => p.operatingExpenses),
                    backgroundColor: '#EF4444',
                  },
                ]}
                emptyMessage="No revenue or expense activity in this date range."
              />

              {/* 5. Best-selling products */}
              <OfflineChart
                title="Best-Selling Products"
                subtitle={`Top products by net units sold (${resolvedRange.label})`}
                type="bar"
                horizontal
                valueFormat="units"
                labels={metrics.bestSellingProducts.map((p) => p.productName)}
                isDark={isDark}
                datasets={[
                  {
                    label: 'Units Sold',
                    data: metrics.bestSellingProducts.map((p) => p.unitsSold),
                    backgroundColor: isDark ? '#10B981' : '#0B1528',
                  },
                ]}
                emptyMessage="No product sales in this date range."
              />

              {/* 6. Profitability by product */}
              <OfflineChart
                title="Profitability by Product"
                subtitle={`Gross profit generated per product (${resolvedRange.label})`}
                type="bar"
                horizontal
                valueFormat="ksh"
                labels={metrics.profitabilityByProduct.map((p) => p.productName)}
                isDark={isDark}
                datasets={[
                  {
                    label: 'Gross Profit',
                    data: metrics.profitabilityByProduct.map((p) => p.grossProfit),
                    backgroundColor: '#059669',
                  },
                ]}
                emptyMessage="No product gross profit data in this date range."
              />

              {/* 7. Inventory distribution by product */}
              <OfflineChart
                title="Inventory Distribution by Product"
                subtitle="Current stock value at FIFO landed cost"
                type="doughnut"
                labels={inventoryDoughnut.labels}
                isDark={isDark}
                datasets={[
                  {
                    label: 'Cost Value',
                    data: inventoryDoughnut.values,
                  },
                ]}
                emptyMessage="No inventory currently in stock."
              />

              {/* 8. Monthly performance */}
              <OfflineChart
                title="Monthly Performance"
                subtitle="Revenue, operating expenses, and net profit by month (up to 12 months)"
                type="bar"
                labels={monthlyLabels}
                isDark={isDark}
                datasets={[
                  {
                    type: 'bar',
                    label: 'Revenue',
                    data: metrics.monthlyPerformance.map((p) => p.salesRevenue),
                    backgroundColor: isDark ? '#38BDF8' : '#0B1528',
                  },
                  {
                    type: 'bar',
                    label: 'Operating Expenses',
                    data: metrics.monthlyPerformance.map((p) => p.operatingExpenses),
                    backgroundColor: '#EF4444',
                  },
                  {
                    type: 'line',
                    label: 'Net Profit',
                    data: metrics.monthlyPerformance.map((p) => p.netProfit),
                    color: '#059669',
                    borderColor: '#059669',
                    backgroundColor: '#059669',
                  },
                ]}
                emptyMessage="No monthly performance history yet."
              />
            </div>
          </section>

          {/* Section 5: Low-Stock Watchlist & Quick Settings Link */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Low Stock Watchlist
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('inventory')}
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  Inventory table
                </button>
              </div>

              {lowStockProducts.length === 0 ? (
                <p className="py-5 text-xs text-slate-500 dark:text-slate-400 text-center">
                  Every product is above its minimum stock alert threshold.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {lowStockProducts.slice(0, 6).map(({ product, stock }) => (
                    <div
                      key={product.id}
                      className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <AlertTriangle
                            className={`h-4 w-4 shrink-0 ${
                              stock === 0
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          />
                          <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {product.name}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          {product.sku} · Stock: {stock} · Min: {product.minStockAlert}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onAddStockPurchase(product.id)}
                        className="min-h-[36px] shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
                      >
                        Restock
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Audit &amp; Offline Backup
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Every summary figure and chart above is computed live from your local IndexedDB
                  records in <span className="font-mono">KSh</span> and{' '}
                  <span className="font-mono">Africa/Nairobi</span> time. Export regular JSON
                  backups or manage demonstration data in Settings.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('ledger')}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span>Transaction Ledger</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95"
                >
                  <Settings className="h-3.5 w-3.5" />
                  <span>Backup &amp; Demo Data</span>
                </button>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
};
