import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Boxes,
  Calendar,
  Download,
  FileSpreadsheet,
  FileText,
  ReceiptText,
  ShoppingBag,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type {
  CustomerReturn,
  DashboardDatePreset,
  ExpenseCategory,
  ExpenseEntry,
  InventoryBatch,
  Product,
  ReportTypeId,
  Sale,
  SalePayment,
  StockAdjustment,
  StockPurchase,
  SupplierPayment,
} from '../types/business';
import { resolveDashboardDateRange } from '../utils/dashboard';
import { exportReportCsv, exportReportPdf, type AnyReportData } from '../utils/exporters';
import { getNairobiTodayDate } from '../utils/format';
import { formatKsh } from '../utils/money';
import {
  computeCashFlowReport,
  computeExpensesReport,
  computeInventoryReport,
  computeProductProfitabilityReport,
  computeProfitAndLossReport,
  computeSalesReport,
} from '../utils/reports';

interface ReportsViewProps {
  businessName: string;
  products: Product[];
  purchases: StockPurchase[];
  batches: InventoryBatch[];
  sales: Sale[];
  salePayments: SalePayment[];
  customerReturns: CustomerReturn[];
  stockAdjustments: StockAdjustment[];
  expenses: ExpenseEntry[];
  expenseCategories: ExpenseCategory[];
  supplierPayments: SupplierPayment[];
}

const DATE_PRESETS: Array<{ id: DashboardDatePreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'this_week', label: 'This week' },
  { id: 'this_month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
  { id: 'this_year', label: 'This year' },
  { id: 'custom', label: 'Custom' },
  { id: 'all_time', label: 'All time' },
];

const REPORT_TABS: Array<{
  id: ReportTypeId;
  code: string;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'profit_loss', code: 'A', label: 'Profit & Loss', icon: TrendingUp },
  { id: 'cash_flow', code: 'B', label: 'Cash Flow', icon: Wallet },
  { id: 'sales', code: 'C', label: 'Sales', icon: ShoppingBag },
  { id: 'expenses', code: 'D', label: 'Expenses', icon: ReceiptText },
  { id: 'inventory', code: 'E', label: 'Inventory', icon: Boxes },
  { id: 'product_profitability', code: 'F', label: 'Product Profitability', icon: BarChart3 },
];

export const ReportsView: React.FC<ReportsViewProps> = ({
  businessName,
  products,
  purchases,
  batches,
  sales,
  salePayments,
  customerReturns,
  stockAdjustments,
  expenses,
  expenseCategories,
  supplierPayments,
}) => {
  const [activeReport, setActiveReport] = useState<ReportTypeId>('profit_loss');
  const [preset, setPreset] = useState<DashboardDatePreset>('this_month');
  const [customFrom, setCustomFrom] = useState(() => getNairobiTodayDate().slice(0, 8) + '01');
  const [customTo, setCustomTo] = useState(() => getNairobiTodayDate());
  const [salesSubTab, setSalesSubTab] = useState<
    'daily' | 'weekly' | 'monthly' | 'byProduct' | 'byMethod'
  >('byProduct');
  const [expensesSubTab, setExpensesSubTab] = useState<'byCategory' | 'byMonth' | 'largest'>(
    'byCategory'
  );
  const [inventorySubTab, setInventorySubTab] = useState<
    'valuation' | 'movement' | 'slowMoving' | 'outOfStock'
  >('valuation');
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const range = useMemo(
    () => resolveDashboardDateRange(preset, customFrom, customTo),
    [preset, customFrom, customTo]
  );

  const profitLoss = useMemo(
    () =>
      computeProfitAndLossReport({
        range,
        sales,
        customerReturns,
        expenses,
        expenseCategories,
        stockAdjustments,
      }),
    [range, sales, customerReturns, expenses, expenseCategories, stockAdjustments]
  );

  const cashFlow = useMemo(
    () =>
      computeCashFlowReport({
        range,
        sales,
        salePayments,
        customerReturns,
        expenses,
        supplierPayments,
      }),
    [range, sales, salePayments, customerReturns, expenses, supplierPayments]
  );

  const salesReport = useMemo(
    () =>
      computeSalesReport({
        range,
        sales,
        customerReturns,
      }),
    [range, sales, customerReturns]
  );

  const expensesReport = useMemo(
    () =>
      computeExpensesReport({
        range,
        expenses,
        expenseCategories,
      }),
    [range, expenses, expenseCategories]
  );

  const inventoryReport = useMemo(
    () =>
      computeInventoryReport({
        range,
        products,
        purchases,
        batches,
        sales,
        customerReturns,
        stockAdjustments,
      }),
    [range, products, purchases, batches, sales, customerReturns, stockAdjustments]
  );

  const profitabilityReport = useMemo(
    () =>
      computeProductProfitabilityReport({
        range,
        products,
        batches,
        sales,
        customerReturns,
      }),
    [range, products, batches, sales, customerReturns]
  );

  const currentExportPayload = useMemo<AnyReportData>(() => {
    switch (activeReport) {
      case 'profit_loss':
        return { type: 'profit_loss', report: profitLoss };
      case 'cash_flow':
        return { type: 'cash_flow', report: cashFlow };
      case 'sales':
        return { type: 'sales', report: salesReport };
      case 'expenses':
        return { type: 'expenses', report: expensesReport };
      case 'inventory':
        return { type: 'inventory', report: inventoryReport };
      case 'product_profitability':
        return { type: 'product_profitability', report: profitabilityReport };
    }
  }, [
    activeReport,
    profitLoss,
    cashFlow,
    salesReport,
    expensesReport,
    inventoryReport,
    profitabilityReport,
  ]);

  const handleExportCsv = () => {
    const filename = exportReportCsv(currentExportPayload, businessName);
    setExportNotice(`Saved ${filename} on your device.`);
    setTimeout(() => setExportNotice(null), 4000);
  };

  const handleExportPdf = () => {
    const filename = exportReportPdf(currentExportPayload, businessName);
    setExportNotice(`Generated ${filename} offline on your device.`);
    setTimeout(() => setExportNotice(null), 4000);
  };

  return (
    <div className="space-y-5">
      {/* Header & Export Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Reports</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            On-device financial &amp; stock statements · {range.label}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95 transition whitespace-nowrap"
          >
            <FileText className="h-4 w-4" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {exportNotice && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
          <span className="flex items-center gap-2">
            <Download className="h-4 w-4 shrink-0" />
            {exportNotice}
          </span>
          <button
            type="button"
            onClick={() => setExportNotice(null)}
            className="font-semibold underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Date Filter Bar */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <Calendar className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <span>Report Date Range (Africa/Nairobi)</span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {DATE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPreset(p.id)}
              className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                preset === p.id
                  ? 'bg-[#0B1528] text-white dark:bg-emerald-600'
                  : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {preset === 'custom' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                From Date
              </label>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                To Date
              </label>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>
        )}
      </section>

      {/* Report Selector Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        {REPORT_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeReport === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveReport(tab.id)}
              className={`flex min-h-[52px] items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition ${
                active
                  ? 'border-[#0B1528] bg-[#0B1528] text-white dark:border-emerald-500 dark:bg-emerald-600'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  active ? 'text-emerald-300 dark:text-white' : 'text-emerald-600 dark:text-emerald-400'
                }`}
              />
              <div className="min-w-0">
                <div
                  className={`text-[10px] font-mono font-semibold ${
                    active ? 'text-slate-300 dark:text-emerald-100' : 'text-slate-400'
                  }`}
                >
                  Report {tab.code}
                </div>
                <div className="text-xs font-semibold truncate">{tab.label}</div>
              </div>
            </button>
          );
        })}
      </div>

      {/* ================================================================== */}
      {/* REPORT A: PROFIT AND LOSS                                          */}
      {/* ================================================================== */}
      {activeReport === 'profit_loss' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <SummaryCard label="Sales Revenue" value={formatKsh(profitLoss.salesRevenue)} />
            <SummaryCard
              label="Gross Profit"
              value={formatKsh(profitLoss.grossProfit)}
              sub={`${profitLoss.grossMarginPct}% gross margin`}
              accent={profitLoss.grossProfit >= 0 ? 'emerald' : 'red'}
            />
            <SummaryCard
              label="Operating Profit"
              value={formatKsh(profitLoss.netOperatingProfit)}
              sub={`OpEx ${formatKsh(profitLoss.operatingExpensesTotal)}`}
            />
            <SummaryCard
              label="Net Profit"
              value={formatKsh(profitLoss.netProfit)}
              sub="After non-op & write-offs"
              accent={profitLoss.netProfit >= 0 ? 'emerald' : 'red'}
            />
          </div>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] overflow-hidden">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Income Statement ({range.label})
              </h2>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              <StatementRow
                label="Sales Revenue (net of discounts & customer returns)"
                amount={profitLoss.salesRevenue}
              />
              <StatementRow
                label="Less: Cost of Goods Sold (FIFO COGS, net of returns)"
                amount={-profitLoss.cogs}
                muted
              />
              <StatementRow
                label={`Gross Profit (${profitLoss.grossMarginPct}% margin)`}
                amount={profitLoss.grossProfit}
                bold
              />
              <StatementRow
                label="Less: Operating Expenses"
                amount={-profitLoss.operatingExpensesTotal}
                muted
              />
              <StatementRow
                label="Net Operating Profit"
                amount={profitLoss.netOperatingProfit}
                bold
              />
              <StatementRow label="Plus: Other Income (non-operating)" amount={profitLoss.otherIncomeTotal} />
              <StatementRow
                label="Less: Other Expenses (non-operating)"
                amount={-profitLoss.otherExpensesTotal}
                muted
              />
              <StatementRow
                label="Less: Inventory Write-Offs (Damaged & Lost at FIFO cost)"
                amount={-profitLoss.inventoryWriteOffs}
                muted
              />
              <StatementRow label="Net Profit" amount={profitLoss.netProfit} bold highlight />
            </div>
          </section>

          {profitLoss.operatingExpensesByCategory.length > 0 && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] overflow-hidden">
              <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-3.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Operating Expenses by Category
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-[#0B1528] text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-semibold">Category</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Entries</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {profitLoss.operatingExpensesByCategory.map((c) => (
                      <tr key={c.categoryName}>
                        <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">
                          {c.categoryName}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">
                          {c.count}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                          {formatKsh(c.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* ================================================================== */}
      {/* REPORT B: CASH FLOW                                                */}
      {/* ================================================================== */}
      {activeReport === 'cash_flow' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <SummaryCard
              label="Money Received"
              value={formatKsh(cashFlow.moneyReceived)}
              sub={`Cust ${formatKsh(cashFlow.customerPaymentsReceived)}`}
              accent="emerald"
            />
            <SummaryCard
              label="Money Spent"
              value={formatKsh(cashFlow.moneySpent)}
              sub={`Suppliers ${formatKsh(cashFlow.supplierPaymentsSpent)}`}
            />
            <SummaryCard
              label="Net Cash Flow"
              value={formatKsh(cashFlow.netCashFlow)}
              sub="Period inflow - outflow"
              accent={cashFlow.netCashFlow >= 0 ? 'emerald' : 'red'}
            />
            <SummaryCard
              label="Closing Cash Balance"
              value={formatKsh(cashFlow.closingCashBalance)}
              sub={`Opening ${formatKsh(cashFlow.openingCashBalance)}`}
              accent={cashFlow.closingCashBalance >= 0 ? 'emerald' : 'red'}
            />
          </div>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] overflow-hidden">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Cash Flow Breakdown ({range.label})
              </h2>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              <StatementRow label="Opening Cash Balance (prior to period)" amount={cashFlow.openingCashBalance} muted />
              <StatementRow label="Customer Payments Received (Sales & Balance Collections)" amount={cashFlow.customerPaymentsReceived} />
              <StatementRow label="Other Income Received" amount={cashFlow.otherIncomeReceived} />
              <StatementRow label="Total Money Received" amount={cashFlow.moneyReceived} bold />
              <StatementRow label="Less: Supplier Payments (Stock Purchases)" amount={-cashFlow.supplierPaymentsSpent} muted />
              <StatementRow label="Less: Operating Expenses Paid" amount={-cashFlow.operatingExpensesSpent} muted />
              <StatementRow label="Less: Other Expenses Paid" amount={-cashFlow.otherExpensesSpent} muted />
              <StatementRow label="Less: Customer Cash Refunds Out" amount={-cashFlow.customerCashRefundsOut} muted />
              <StatementRow label="Total Money Spent" amount={-cashFlow.moneySpent} bold />
              <StatementRow label="Closing Cash Balance" amount={cashFlow.closingCashBalance} bold highlight />
            </div>
          </section>

          {cashFlow.byMethod.length > 0 && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] overflow-hidden">
              <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-3.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Cash Flow by Payment Method
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-[#0B1528] text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-semibold">Method</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Money In</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Money Out</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Net</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {cashFlow.byMethod.map((m) => (
                      <tr key={m.method}>
                        <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">
                          {m.method}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatKsh(m.moneyIn)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {formatKsh(m.moneyOut)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                          {formatKsh(m.net)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* ================================================================== */}
      {/* REPORT C: SALES                                                    */}
      {/* ================================================================== */}
      {activeReport === 'sales' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <SummaryCard
              label="Net Revenue"
              value={formatKsh(salesReport.netRevenue)}
              sub={`${salesReport.salesCount} active sales`}
            />
            <SummaryCard
              label="Units Sold"
              value={String(salesReport.totalUnitsSold)}
              sub={`COGS ${formatKsh(salesReport.netCogs)}`}
            />
            <SummaryCard
              label="Gross Profit"
              value={formatKsh(salesReport.grossProfit)}
              sub={`${salesReport.marginPct}% margin`}
              accent={salesReport.grossProfit >= 0 ? 'emerald' : 'red'}
            />
            <SummaryCard
              label="Customer Balances"
              value={formatKsh(salesReport.outstandingBalances)}
              sub="Unpaid on period sales"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {(
              [
                { id: 'byProduct', label: 'By Product' },
                { id: 'byMethod', label: 'By Payment Method' },
                { id: 'daily', label: 'Daily' },
                { id: 'weekly', label: 'Weekly' },
                { id: 'monthly', label: 'Monthly' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSalesSubTab(t.id)}
                className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  salesSubTab === t.id
                    ? 'bg-[#0B1528] text-white dark:bg-emerald-600'
                    : 'bg-white dark:bg-[#111E36] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] overflow-hidden">
            {salesSubTab === 'byProduct' && (
              <DataTable
                headers={['Product', 'SKU', 'Units', 'Revenue', 'COGS', 'Gross Profit', 'Margin']}
                numericCols={[2, 3, 4, 5, 6]}
                emptyText="No active sales recorded in this period."
                rows={salesReport.byProduct.map((p) => [
                  p.productName,
                  p.sku,
                  p.unitsSold,
                  formatKsh(p.revenue),
                  formatKsh(p.cogs),
                  formatKsh(p.grossProfit),
                  `${p.marginPct}%`,
                ])}
              />
            )}

            {salesSubTab === 'byMethod' && (
              <DataTable
                headers={['Payment Method', 'Sales', 'Revenue', 'Gross Profit', 'Outstanding']}
                numericCols={[1, 2, 3, 4]}
                emptyText="No sales recorded in this period."
                rows={salesReport.byPaymentMethod.map((pm) => [
                  pm.method,
                  pm.salesCount,
                  formatKsh(pm.revenue),
                  formatKsh(pm.grossProfit),
                  formatKsh(pm.outstanding),
                ])}
              />
            )}

            {(salesSubTab === 'daily' || salesSubTab === 'weekly' || salesSubTab === 'monthly') && (
              <DataTable
                headers={[
                  salesSubTab === 'daily'
                    ? 'Date'
                    : salesSubTab === 'weekly'
                      ? 'Week (Mon Start)'
                      : 'Month',
                  'Sales',
                  'Units',
                  'Revenue',
                  'COGS',
                  'Gross Profit',
                ]}
                numericCols={[1, 2, 3, 4, 5]}
                emptyText="No sales recorded in this period."
                rows={(salesSubTab === 'daily'
                  ? salesReport.daily
                  : salesSubTab === 'weekly'
                    ? salesReport.weekly
                    : salesReport.monthly
                ).map((row) => [
                  row.period,
                  row.salesCount,
                  row.units,
                  formatKsh(row.revenue),
                  formatKsh(row.cogs),
                  formatKsh(row.grossProfit),
                ])}
              />
            )}
          </section>
        </div>
      )}

      {/* ================================================================== */}
      {/* REPORT D: EXPENSES                                                 */}
      {/* ================================================================== */}
      {activeReport === 'expenses' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <SummaryCard
              label="Operating Expenses"
              value={formatKsh(expensesReport.operatingExpensesTotal)}
            />
            <SummaryCard
              label="Other Expenses"
              value={formatKsh(expensesReport.otherExpensesTotal)}
            />
            <SummaryCard
              label="Total Expense Outflow"
              value={formatKsh(expensesReport.totalCashOut)}
              sub={`${expensesReport.activeCount} active entries`}
            />
            <SummaryCard
              label="Other Income"
              value={formatKsh(expensesReport.otherIncomeTotal)}
              accent="emerald"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {(
              [
                { id: 'byCategory', label: 'By Category' },
                { id: 'byMonth', label: 'By Month' },
                { id: 'largest', label: 'Largest Expenses' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setExpensesSubTab(t.id)}
                className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  expensesSubTab === t.id
                    ? 'bg-[#0B1528] text-white dark:bg-emerald-600'
                    : 'bg-white dark:bg-[#111E36] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] overflow-hidden">
            {expensesSubTab === 'byCategory' && (
              <DataTable
                headers={['Category', 'Kind', 'Entries', 'Amount', 'Share']}
                numericCols={[2, 3, 4]}
                emptyText="No expense or other-income entries in this period."
                rows={expensesReport.byCategory.map((c) => [
                  c.categoryName,
                  c.entryKind === 'operating_expense'
                    ? 'Operating Expense'
                    : c.entryKind === 'other_expense'
                      ? 'Other Expense'
                      : 'Other Income',
                  c.count,
                  formatKsh(c.amount),
                  c.entryKind === 'other_income' ? '—' : `${c.sharePct}%`,
                ])}
              />
            )}

            {expensesSubTab === 'byMonth' && (
              <DataTable
                headers={['Month', 'Operating Expenses', 'Other Expenses', 'Other Income']}
                numericCols={[1, 2, 3]}
                emptyText="No monthly expense entries in this period."
                rows={expensesReport.byMonth.map((m) => [
                  m.month,
                  formatKsh(m.operatingExpenses),
                  formatKsh(m.otherExpenses),
                  formatKsh(m.otherIncome),
                ])}
              />
            )}

            {expensesSubTab === 'largest' && (
              <DataTable
                headers={['Ref', 'Date', 'Category', 'Description', 'Method', 'Amount']}
                numericCols={[5]}
                emptyText="No expenses recorded in this period."
                rows={expensesReport.largestExpenses.map((e) => [
                  e.entryRef,
                  e.date,
                  e.categoryName,
                  e.description,
                  e.paymentMethod,
                  formatKsh(e.amount),
                ])}
              />
            )}
          </section>
        </div>
      )}

      {/* ================================================================== */}
      {/* REPORT E: INVENTORY                                                */}
      {/* ================================================================== */}
      {activeReport === 'inventory' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <SummaryCard
              label="Total Stock Units"
              value={String(inventoryReport.totalUnits)}
              sub={`${inventoryReport.totalProducts} products`}
            />
            <SummaryCard
              label="Value at FIFO Cost"
              value={formatKsh(inventoryReport.totalCostValue)}
              sub={`Sell value ${formatKsh(inventoryReport.totalSellingValue)}`}
              accent="emerald"
            />
            <SummaryCard
              label="Low / Out of Stock"
              value={`${inventoryReport.lowStockCount} / ${inventoryReport.outOfStockCount}`}
              sub="Low stock / Out of stock"
              accent={inventoryReport.outOfStockCount > 0 ? 'red' : 'default'}
            />
            <SummaryCard
              label="Slow-Moving Stock"
              value={String(inventoryReport.slowMovingCount)}
              sub="No sales in window"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {(
              [
                { id: 'valuation', label: 'Quantities & Valuation' },
                { id: 'movement', label: 'Period Movement' },
                { id: 'slowMoving', label: `Slow-Moving (${inventoryReport.slowMovingCount})` },
                { id: 'outOfStock', label: `Out of Stock (${inventoryReport.outOfStockCount})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setInventorySubTab(t.id)}
                className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  inventorySubTab === t.id
                    ? 'bg-[#0B1528] text-white dark:bg-emerald-600'
                    : 'bg-white dark:bg-[#111E36] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] overflow-hidden">
            {inventorySubTab === 'valuation' && (
              <div>
                <div className="border-b border-slate-100 dark:border-slate-800 px-4 py-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <strong>Returned (info)</strong> is already deducted from <strong>Net Sold</strong>.
                  Stock formula: Opening + Purchased − Net Sold − Damaged/Lost ± Other Adj = On Hand.
                </div>
                <DataTable
                  headers={[
                    'Product',
                    'SKU',
                    'Purchased',
                    'Returned (info)',
                    'Net Sold',
                    'Dmg/Lost',
                    'Other Adj',
                    'On Hand',
                    'Status',
                    'Cost Value',
                    'Sell Value',
                  ]}
                  numericCols={[2, 3, 4, 5, 6, 7, 9, 10]}
                  emptyText="No products added yet."
                  rows={inventoryReport.items.map((i) => [
                    i.productName,
                    i.sku,
                    i.purchasedQty,
                    i.returnedQty,
                    i.netSoldQty,
                    i.damagedLostQty,
                    i.otherAdjustmentNetQty,
                    i.currentStock,
                    i.status,
                    formatKsh(i.costValue),
                    formatKsh(i.sellingValue),
                  ])}
                />
              </div>
            )}

            {inventorySubTab === 'movement' && (
              <DataTable
                headers={[
                  'Product',
                  'SKU',
                  'Purchased In',
                  'Returned In',
                  'Sold Out',
                  'Dmg/Lost Out',
                  'Other Net',
                  'Net Change',
                ]}
                numericCols={[2, 3, 4, 5, 6, 7]}
                emptyText="No products added yet."
                rows={inventoryReport.periodMovements.map((m) => [
                  m.productName,
                  m.sku,
                  m.purchasedIn,
                  m.returnedIn,
                  m.soldOut,
                  m.damagedLostOut,
                  m.otherNet,
                  m.netChange > 0 ? `+${m.netChange}` : m.netChange,
                ])}
              />
            )}

            {inventorySubTab === 'slowMoving' && (
              <DataTable
                headers={['Product', 'SKU', 'On Hand', 'Cost Value', 'Sold in Period', 'Last Sold']}
                numericCols={[2, 3, 4]}
                emptyText="No slow-moving products detected for this window."
                rows={inventoryReport.slowMoving.map((s) => [
                  s.productName,
                  s.sku,
                  s.currentStock,
                  formatKsh(s.costValue),
                  s.unitsSoldInPeriod,
                  s.lastSoldDate ?? 'Never',
                ])}
              />
            )}

            {inventorySubTab === 'outOfStock' && (
              <DataTable
                headers={['Product', 'SKU', 'Supplier', 'Min Alert', 'Last Purchase']}
                numericCols={[3]}
                emptyText="No products are currently out of stock."
                rows={inventoryReport.outOfStock.map((o) => [
                  o.productName,
                  o.sku,
                  o.supplier || '—',
                  o.minStockAlert,
                  o.lastPurchaseDate ?? 'Never',
                ])}
              />
            )}
          </section>
        </div>
      )}

      {/* ================================================================== */}
      {/* REPORT F: PRODUCT PROFITABILITY                                    */}
      {/* ================================================================== */}
      {activeReport === 'product_profitability' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <SummaryCard
              label="Units Sold"
              value={String(profitabilityReport.totalUnitsSold)}
            />
            <SummaryCard
              label="Net Revenue"
              value={formatKsh(profitabilityReport.totalRevenue)}
            />
            <SummaryCard
              label="Net FIFO COGS"
              value={formatKsh(profitabilityReport.totalCogs)}
            />
            <SummaryCard
              label="Gross Profit"
              value={formatKsh(profitabilityReport.totalGrossProfit)}
              sub={`${profitabilityReport.overallMarginPct}% overall margin`}
              accent={profitabilityReport.totalGrossProfit >= 0 ? 'emerald' : 'red'}
            />
          </div>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] overflow-hidden">
            <DataTable
              headers={[
                'Product',
                'SKU',
                'Purchase/u',
                'Landed/u',
                'Sell Price/u',
                'Units Sold',
                'Revenue',
                'COGS',
                'Gross Profit',
                'Margin',
              ]}
              numericCols={[2, 3, 4, 5, 6, 7, 8, 9]}
              emptyText="No products added yet."
              rows={profitabilityReport.rows.map((row) => [
                row.productName,
                row.sku,
                formatKsh(row.purchaseCostPerUnit),
                formatKsh(row.landedCostPerUnit),
                formatKsh(row.sellingPricePerUnit),
                row.unitsSold,
                formatKsh(row.revenue),
                formatKsh(row.cogs),
                formatKsh(row.grossProfit),
                `${row.marginPct}%`,
              ])}
            />
          </section>
        </div>
      )}
    </div>
  );
};

const SummaryCard: React.FC<{
  label: string;
  value: string;
  sub?: string;
  accent?: 'default' | 'emerald' | 'red';
}> = ({ label, value, sub, accent = 'default' }) => {
  const valueTone =
    accent === 'emerald'
      ? 'text-emerald-700 dark:text-emerald-400'
      : accent === 'red'
        ? 'text-red-600 dark:text-red-400'
        : 'text-slate-900 dark:text-white';

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4 space-y-1">
      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</div>
      <div className={`font-mono tabular-nums text-base font-bold ${valueTone}`}>{value}</div>
      {sub && <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{sub}</div>}
    </div>
  );
};

const StatementRow: React.FC<{
  label: string;
  amount: number;
  bold?: boolean;
  muted?: boolean;
  highlight?: boolean;
}> = ({ label, amount, bold, muted, highlight }) => (
  <div
    className={`flex items-center justify-between gap-4 px-5 py-3 ${
      highlight ? 'bg-slate-50 dark:bg-[#0B1528]' : ''
    }`}
  >
    <span
      className={
        bold
          ? 'font-semibold text-slate-900 dark:text-white'
          : muted
            ? 'text-slate-500 dark:text-slate-400'
            : 'text-slate-700 dark:text-slate-200'
      }
    >
      {label}
    </span>
    <span
      className={`font-mono tabular-nums shrink-0 ${
        bold ? 'font-bold' : 'font-medium'
      } ${
        highlight
          ? amount >= 0
            ? 'text-emerald-700 dark:text-emerald-400'
            : 'text-red-600 dark:text-red-400'
          : muted
            ? 'text-slate-600 dark:text-slate-300'
            : 'text-slate-900 dark:text-white'
      }`}
    >
      {amount < 0 ? `-${formatKsh(Math.abs(amount))}` : formatKsh(amount)}
    </span>
  </div>
);

const DataTable: React.FC<{
  headers: string[];
  rows: Array<Array<string | number>>;
  numericCols?: number[];
  emptyText: string;
}> = ({ headers, rows, numericCols = [], emptyText }) => {
  if (rows.length === 0) {
    return (
      <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">{emptyText}</div>
    );
  }
  const numSet = new Set(numericCols);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead className="bg-slate-50 dark:bg-[#0B1528] text-slate-500 dark:text-slate-400">
          <tr>
            {headers.map((h, i) => (
              <th
                key={h}
                className={`px-3.5 py-2.5 font-semibold whitespace-nowrap ${
                  numSet.has(i) ? 'text-right' : 'text-left'
                }`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((row, rowIdx) => (
            <tr key={rowIdx} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
              {row.map((cell, colIdx) => (
                <td
                  key={colIdx}
                  className={`px-3.5 py-2.5 whitespace-nowrap ${
                    numSet.has(colIdx)
                      ? 'text-right font-mono tabular-nums text-slate-800 dark:text-slate-200'
                      : colIdx === 0
                        ? 'font-medium text-slate-900 dark:text-white'
                        : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
