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
import { getPurchasePaymentSummary, isPurchaseOverdue } from './accounting';
import { computeDashboardMetrics, isDateInRange, type ResolvedDateRange } from './dashboard';
import { formatNairobiDate, getNairobiTodayDate } from './format';
import { formatKsh } from './money';
import {
  addDaysYmd,
  computeBusinessPerformanceReport,
  diffDaysYmd,
  type StockPaceStatus,
  type TopEarnerRow,
} from './performance';
import { getSaleNetMetrics } from './reconciliation';
import { computeCashFlowReport } from './reports';

// ============================================================================
// AFRICA/NAIROBI WEEK HELPERS (MONDAY 00:00 TO SUNDAY 23:59)
// ============================================================================

export function getWeekStartMonday(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const day = dt.getUTCDay(); // 0=Sun, 1=Mon..6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  return addDaysYmd(ymd, diffToMonday);
}

export function getWeekEndSunday(weekStartMonday: string): string {
  return addDaysYmd(weekStartMonday, 6);
}

export function getCurrentWeekStart(todayOverride?: string): string {
  const today = todayOverride || getNairobiTodayDate();
  return getWeekStartMonday(today);
}

export function getLastCompletedWeekStart(todayOverride?: string): string {
  return addDaysYmd(getCurrentWeekStart(todayOverride), -7);
}

export function isNairobiMonday(todayOverride?: string): boolean {
  const today = todayOverride || getNairobiTodayDate();
  const [y, m, d] = today.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return dt.getUTCDay() === 1;
}

export interface WeekPeriodInfo {
  weekStart: string; // Monday YYYY-MM-DD
  weekEnd: string; // Sunday YYYY-MM-DD
  effectiveEndDate: string; // today if current incomplete week, else Sunday YYYY-MM-DD
  isCurrentIncompleteWeek: boolean;
  label: string;
}

export function resolveWeekPeriod(
  weekStartMonday: string,
  todayOverride?: string
): WeekPeriodInfo {
  const today = todayOverride || getNairobiTodayDate();
  const currentMonday = getCurrentWeekStart(today);
  const weekEnd = getWeekEndSunday(weekStartMonday);
  const isCurrentIncompleteWeek = weekStartMonday === currentMonday;
  const effectiveEndDate = isCurrentIncompleteWeek && today < weekEnd ? today : weekEnd;

  const label = isCurrentIncompleteWeek
    ? `This week so far (${formatNairobiDate(weekStartMonday)} – ${formatNairobiDate(effectiveEndDate)})`
    : `${formatNairobiDate(weekStartMonday)} – ${formatNairobiDate(weekEnd)}`;

  return {
    weekStart: weekStartMonday,
    weekEnd,
    effectiveEndDate,
    isCurrentIncompleteWeek,
    label,
  };
}

// ============================================================================
// REPORT INTERFACES
// ============================================================================

export type MetricTrendDirection = 'better' | 'worse' | 'neutral';

export interface WeeklyMetricComparison {
  id: 'salesRevenue' | 'grossProfit' | 'operatingExpenses' | 'netProfit' | 'salesCount' | 'unitsSold';
  label: string;
  isCurrency: boolean;
  currentValue: number;
  previousValue: number;
  deltaAmount: number;
  pctChangeLabel: string; // e.g. "+50%", "-12%", "New", "n/a"
  trend: MetricTrendDirection;
  notEnoughData: boolean;
  infoMeaning: string;
  infoFormula: string;
}

export interface WeeklySlowestProductInfo {
  productId: string;
  productName: string;
  sku: string;
  currentStock: number;
  stockCostValue: number;
  daysSinceLastSale: number | null;
  status: StockPaceStatus;
}

export interface WeeklyStockAttentionItem {
  productId: string;
  productName: string;
  sku: string;
  currentStock: number;
  minStockAlert: number;
  isOutOfStock: boolean;
  isFastSeller: boolean;
  unitsPerWeek: number;
  daysOfStockRemaining: number | null;
  status: StockPaceStatus;
}

export interface CustomerOwedRow {
  key: string;
  customerName: string;
  amount: number;
  daysOutstanding: number;
  oldestSaleDate: string;
  saleRefs: string[];
}

export interface SupplierOwedRow {
  purchaseId: string;
  supplierName: string;
  supplierReference: string;
  purchaseDate: string;
  daysOutstanding: number;
  amount: number;
}

export interface WeeklyTodoSuggestion {
  id: string;
  text: string;
  targetTab: NavTab;
  priority: number;
  category: 'customer' | 'restock' | 'slow_stock' | 'supplier' | 'profit' | 'orders';
}

export interface WeeklySummaryReport {
  week: WeekPeriodInfo;
  previousWeek: WeekPeriodInfo;
  today: string;
  hasActivityInWeek: boolean;
  hasPriorHistory: boolean;
  // Section 1: Headline
  headline: string;
  headlineTone: 'positive' | 'negative' | 'neutral';
  // Section 2: Key Numbers & Comparison
  metrics: WeeklyMetricComparison[];
  // Section 3: Cash This Week
  cash: {
    moneyReceived: number;
    customerPaymentsIn: number;
    otherIncomeIn: number;
    moneySpent: number;
    operatingExpensesOut: number;
    otherExpensesOut: number;
    supplierPaymentsOut: number;
    customerRefundsOut: number;
    netCashMovement: number;
    ownerCapitalAddedInWeek: number;
    cashOnHandAtEndOfWeek: number;
    netProfitForComparison: number;
  };
  // Section 4: Best & Slowest Product
  bestProduct: TopEarnerRow | null;
  slowestProduct: WeeklySlowestProductInfo | null;
  unsoldInStockCount: number;
  // Section 5: Stock Attention (fast sellers first)
  stockAttention: WeeklyStockAttentionItem[];
  // Section 6: Money Owed
  customersWhoOwe: CustomerOwedRow[];
  totalCustomerOwed: number;
  suppliersOwed: SupplierOwedRow[];
  totalSupplierOwed: number;
  // Section 7: Safe to Reinvest (from Performance engine)
  safeToReinvest: number;
  currentCashOnHand: number;
  unpaidSupplierBalances: number;
  totalReserveRequired: number;
  // Section 8: Suggested To-Do List (max 5)
  todos: WeeklyTodoSuggestion[];
}

// ============================================================================
// COMPARISON HELPER (INTEGER SAFE, NEVER DIVIDES BY ZERO)
// ============================================================================

function compareWeeklyMetric(params: {
  id: WeeklyMetricComparison['id'];
  label: string;
  isCurrency: boolean;
  currentValue: number;
  previousValue: number;
  higherIsBetter: boolean;
  hasPriorHistory: boolean;
  infoMeaning: string;
  infoFormula: string;
}): WeeklyMetricComparison {
  const {
    id,
    label,
    isCurrency,
    currentValue,
    previousValue,
    higherIsBetter,
    hasPriorHistory,
    infoMeaning,
    infoFormula,
  } = params;

  const deltaAmount = currentValue - previousValue;

  if (!hasPriorHistory) {
    return {
      id,
      label,
      isCurrency,
      currentValue,
      previousValue,
      deltaAmount: 0,
      pctChangeLabel: 'Not enough data yet',
      trend: 'neutral',
      notEnoughData: true,
      infoMeaning,
      infoFormula,
    };
  }

  let pctChangeLabel = 'n/a';
  if (previousValue === 0) {
    if (currentValue > 0) {
      pctChangeLabel = 'New';
    } else if (currentValue === 0) {
      pctChangeLabel = 'n/a';
    } else {
      pctChangeLabel = 'n/a';
    }
  } else if (previousValue < 0) {
    // Negative base denominator % is misleading; show clear n/a while preserving KSh delta
    pctChangeLabel = 'n/a';
  } else {
    const rawPct = ((currentValue - previousValue) / previousValue) * 100;
    const rounded = Math.round(rawPct * 10) / 10;
    pctChangeLabel = rounded > 0 ? `+${rounded}%` : `${rounded}%`;
  }

  let trend: MetricTrendDirection = 'neutral';
  if (deltaAmount > 0) {
    trend = higherIsBetter ? 'better' : 'worse';
  } else if (deltaAmount < 0) {
    trend = higherIsBetter ? 'worse' : 'better';
  }

  return {
    id,
    label,
    isCurrency,
    currentValue,
    previousValue,
    deltaAmount,
    pctChangeLabel,
    trend,
    notEnoughData: false,
    infoMeaning,
    infoFormula,
  };
}

// ============================================================================
// MAIN WEEKLY SUMMARY COMPUTATION (REUSES DASHBOARD & PERFORMANCE ENGINES)
// ============================================================================

export function computeWeeklySummaryReport(params: {
  weekStartMonday: string;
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
  settings: AppSettings;
  todayOverride?: string;
}): WeeklySummaryReport {
  const today = params.todayOverride || getNairobiTodayDate();
  const week = resolveWeekPeriod(params.weekStartMonday, today);
  const prevStart = addDaysYmd(week.weekStart, -7);
  const previousWeek = resolveWeekPeriod(prevStart, today);

  const weekRange: ResolvedDateRange = {
    preset: 'custom',
    startDate: week.weekStart,
    endDate: week.effectiveEndDate,
    label: week.label,
  };

  const prevWeekRange: ResolvedDateRange = {
    preset: 'custom',
    startDate: previousWeek.weekStart,
    endDate: previousWeek.weekEnd,
    label: previousWeek.label,
  };

  // Reuse Dashboard metrics engine for selected week & previous week (zero duplicate profit/revenue math)
  const currDash = computeDashboardMetrics({
    range: weekRange,
    products: params.products,
    batches: params.batches,
    sales: params.sales,
    salePayments: params.salePayments,
    customerReturns: params.customerReturns,
    expenses: params.expenses,
    stockAdjustments: params.stockAdjustments,
    supplierPayments: params.supplierPayments,
    purchases: params.purchases,
    todayOverride: today,
  });

  const prevDash = computeDashboardMetrics({
    range: prevWeekRange,
    products: params.products,
    batches: params.batches,
    sales: params.sales,
    salePayments: params.salePayments,
    customerReturns: params.customerReturns,
    expenses: params.expenses,
    stockAdjustments: params.stockAdjustments,
    supplierPayments: params.supplierPayments,
    purchases: params.purchases,
    todayOverride: today,
  });

  // Reuse Cash Flow report engine for exact Money Received / Money Spent / Net Cash Movement
  const currCashFlow = computeCashFlowReport({
    range: weekRange,
    sales: params.sales,
    salePayments: params.salePayments,
    customerReturns: params.customerReturns,
    expenses: params.expenses,
    supplierPayments: params.supplierPayments,
  });

  // Reuse Performance engine for:
  // 1) Selected week product breakdown (all products, net of returns)
  // 2) Previous week product units sold
  // 3) Live current state (Safe to Reinvest, stock velocity, stock attention)
  // 4) Cash on hand as of effectiveEndDate of the selected week
  const perfWeek = computeBusinessPerformanceReport({
    range: weekRange,
    products: params.products,
    purchases: params.purchases,
    batches: params.batches,
    sales: params.sales,
    salePayments: params.salePayments,
    customerReturns: params.customerReturns,
    expenses: params.expenses,
    stockAdjustments: params.stockAdjustments,
    supplierPayments: params.supplierPayments,
    ownerCapital: params.ownerCapital,
    ownerWithdrawals: params.ownerWithdrawals,
    settings: params.settings,
    todayOverride: week.effectiveEndDate,
  });

  const perfPrevWeek = computeBusinessPerformanceReport({
    range: prevWeekRange,
    products: params.products,
    purchases: params.purchases,
    batches: params.batches,
    sales: params.sales,
    salePayments: params.salePayments,
    customerReturns: params.customerReturns,
    expenses: params.expenses,
    stockAdjustments: params.stockAdjustments,
    supplierPayments: params.supplierPayments,
    ownerCapital: params.ownerCapital,
    ownerWithdrawals: params.ownerWithdrawals,
    settings: params.settings,
    todayOverride: previousWeek.weekEnd,
  });

  const perfCurrent = computeBusinessPerformanceReport({
    range: { preset: 'all_time', startDate: null, endDate: null, label: 'All time' },
    products: params.products,
    purchases: params.purchases,
    batches: params.batches,
    sales: params.sales,
    salePayments: params.salePayments,
    customerReturns: params.customerReturns,
    expenses: params.expenses,
    stockAdjustments: params.stockAdjustments,
    supplierPayments: params.supplierPayments,
    ownerCapital: params.ownerCapital,
    ownerWithdrawals: params.ownerWithdrawals,
    settings: params.settings,
    todayOverride: today,
  });

  // Cash on hand at end of selected week via Performance engine filtered <= week.effectiveEndDate
  const activeSaleIds = new Set(
    params.sales.filter((s) => s.status === 'active').map((s) => s.id)
  );
  const endCutoff = week.effectiveEndDate;
  const perfAsOfWeekEnd = computeBusinessPerformanceReport({
    range: weekRange,
    products: params.products,
    purchases: params.purchases.filter((p) => p.purchaseDate <= endCutoff),
    batches: params.batches.filter((b) => b.purchaseDate <= endCutoff),
    sales: params.sales.filter((s) => s.saleDate <= endCutoff),
    salePayments: params.salePayments.filter((p) => p.paidAt.slice(0, 10) <= endCutoff),
    customerReturns: params.customerReturns.filter((r) => r.returnDate <= endCutoff),
    expenses: params.expenses.filter((e) => e.date <= endCutoff),
    stockAdjustments: params.stockAdjustments.filter((a) => a.adjustmentDate <= endCutoff),
    supplierPayments: params.supplierPayments.filter((sp) => sp.paymentDate <= endCutoff),
    ownerCapital: params.ownerCapital.filter((c) => c.entryDate <= endCutoff),
    ownerWithdrawals: (params.ownerWithdrawals ?? []).filter((w) => w.entryDate <= endCutoff),
    settings: params.settings,
    todayOverride: endCutoff,
  });

  const currUnitsSold = perfWeek.topEarners.reduce((sum, r) => sum + r.unitsSold, 0);
  const prevUnitsSold = perfPrevWeek.topEarners.reduce((sum, r) => sum + r.unitsSold, 0);

  const ownerCapitalAddedInWeek = params.ownerCapital
    .filter((c) => isDateInRange(c.entryDate, week.weekStart, week.effectiveEndDate))
    .reduce((sum, c) => sum + c.amount, 0);

  const hasPurchasesInWeek = params.purchases.some(
    (p) =>
      p.orderStatus !== 'cancelled' &&
      isDateInRange(p.purchaseDate, week.weekStart, week.effectiveEndDate)
  );
  const hasExpensesInWeek = params.expenses.some(
    (e) => e.status === 'active' && isDateInRange(e.date, week.weekStart, week.effectiveEndDate)
  );
  const hasAdjustmentsInWeek = params.stockAdjustments.some((a) =>
    isDateInRange(a.adjustmentDate, week.weekStart, week.effectiveEndDate)
  );
  const hasReturnsInWeek = params.customerReturns.some((r) =>
    isDateInRange(r.returnDate, week.weekStart, week.effectiveEndDate)
  );
  const hasSupplierPmtsInWeek = params.supplierPayments.some((sp) =>
    isDateInRange(sp.paymentDate, week.weekStart, week.effectiveEndDate)
  );
  const hasSalePmtsInWeek = params.salePayments.some(
    (p) => activeSaleIds.has(p.saleId) && isDateInRange(p.paidAt.slice(0, 10), week.weekStart, week.effectiveEndDate)
  );

  const hasActivityInWeek =
    currDash.salesCount > 0 ||
    hasPurchasesInWeek ||
    hasExpensesInWeek ||
    hasAdjustmentsInWeek ||
    hasReturnsInWeek ||
    hasSupplierPmtsInWeek ||
    hasSalePmtsInWeek ||
    ownerCapitalAddedInWeek > 0;

  // Check if any business records exist on or before the previous week Sunday
  const prevCutoff = previousWeek.weekEnd;
  const hasPriorHistory =
    params.sales.some((s) => s.status === 'active' && s.saleDate <= prevCutoff) ||
    params.expenses.some((e) => e.status === 'active' && e.date <= prevCutoff) ||
    params.purchases.some((p) => p.purchaseDate <= prevCutoff) ||
    params.salePayments.some((p) => activeSaleIds.has(p.saleId) && p.paidAt.slice(0, 10) <= prevCutoff) ||
    params.supplierPayments.some((sp) => sp.paymentDate <= prevCutoff) ||
    params.customerReturns.some((r) => r.returnDate <= prevCutoff) ||
    params.stockAdjustments.some((a) => a.adjustmentDate <= prevCutoff) ||
    params.ownerCapital.some((c) => c.entryDate <= prevCutoff);

  // --------------------------------------------------------------------------
  // SECTION 1: HEADLINE
  // --------------------------------------------------------------------------
  let headline = 'No activity recorded this week.';
  let headlineTone: WeeklySummaryReport['headlineTone'] = 'neutral';

  if (hasActivityInWeek) {
    if (currDash.netProfit > 0) {
      headlineTone = 'positive';
      if (hasPriorHistory && prevDash.netProfit > 0) {
        const pctDiff = Math.round(
          ((currDash.netProfit - prevDash.netProfit) / prevDash.netProfit) * 100
        );
        if (pctDiff > 0) {
          headline = `Good week: you made ${formatKsh(currDash.netProfit)} net profit, up ${pctDiff}% from last week.`;
        } else if (pctDiff < 0) {
          headline = `Positive week: you made ${formatKsh(currDash.netProfit)} net profit, down ${Math.abs(pctDiff)}% from last week.`;
        } else {
          headline = `Steady week: you made ${formatKsh(currDash.netProfit)} net profit, matching last week.`;
        }
      } else if (hasPriorHistory && prevDash.netProfit < 0) {
        headline = `Good week: you made ${formatKsh(currDash.netProfit)} net profit, turning around last week's loss.`;
      } else {
        headline = `Good week: you made ${formatKsh(currDash.netProfit)} net profit.`;
      }
    } else if (currDash.netProfit < 0) {
      headlineTone = 'negative';
      headline = `Tough week: expenses were higher than your gross profit by ${formatKsh(Math.abs(currDash.netProfit))}.`;
    } else {
      headlineTone = 'neutral';
      headline = 'Break-even week: your gross profit exactly covered your expenses (KSh 0 net profit).';
    }
  }

  // --------------------------------------------------------------------------
  // SECTION 2: KEY NUMBERS WITH WEEK-OVER-WEEK COMPARISON
  // --------------------------------------------------------------------------
  const metrics: WeeklyMetricComparison[] = [
    compareWeeklyMetric({
      id: 'salesRevenue',
      label: 'Sales Revenue',
      isCurrency: true,
      currentValue: currDash.salesRevenue,
      previousValue: prevDash.salesRevenue,
      higherIsBetter: true,
      hasPriorHistory,
      infoMeaning:
        'Total value of active sales in this week after subtracting discounts and customer returns.',
      infoFormula:
        'Sum of net sale revenue for active sales dated Monday 00:00 to Sunday 23:59 (Africa/Nairobi).',
    }),
    compareWeeklyMetric({
      id: 'grossProfit',
      label: 'Gross Profit',
      isCurrency: true,
      currentValue: currDash.grossProfit,
      previousValue: prevDash.grossProfit,
      higherIsBetter: true,
      hasPriorHistory,
      infoMeaning:
        'What remained from sales after subtracting the landed FIFO cost of the stock you sold.',
      infoFormula: 'Sales Revenue − FIFO Cost of Goods Sold (COGS).',
    }),
    compareWeeklyMetric({
      id: 'operatingExpenses',
      label: 'Operating Expenses',
      isCurrency: true,
      currentValue: currDash.operatingExpenses,
      previousValue: prevDash.operatingExpenses,
      higherIsBetter: false,
      hasPriorHistory,
      infoMeaning:
        'Day-to-day running costs like rent, transport, salaries, internet, and packaging. Lower is better.',
      infoFormula:
        'Sum of active operating expenses in the week (excludes stock purchases, which enter COGS when sold).',
    }),
    compareWeeklyMetric({
      id: 'netProfit',
      label: 'Net Profit',
      isCurrency: true,
      currentValue: currDash.netProfit,
      previousValue: prevDash.netProfit,
      higherIsBetter: true,
      hasPriorHistory,
      infoMeaning:
        'Your true business profit for the week after stock cost, operating expenses, other items, and write-offs.',
      infoFormula:
        'Gross Profit − Operating Expenses + Other Income − Other Expenses − Damaged/Lost Stock Write-Offs.',
    }),
    compareWeeklyMetric({
      id: 'salesCount',
      label: 'Number of Sales',
      isCurrency: false,
      currentValue: currDash.salesCount,
      previousValue: prevDash.salesCount,
      higherIsBetter: true,
      hasPriorHistory,
      infoMeaning: 'How many active sales transactions were recorded during the week.',
      infoFormula: 'Count of active (non-reversed) sales dated within the week.',
    }),
    compareWeeklyMetric({
      id: 'unitsSold',
      label: 'Units Sold',
      isCurrency: false,
      currentValue: currUnitsSold,
      previousValue: prevUnitsSold,
      higherIsBetter: true,
      hasPriorHistory,
      infoMeaning: 'Total quantity of product units sold to customers this week after returns.',
      infoFormula: 'Sum of net units sold across all products in active sales for the week.',
    }),
  ];

  // --------------------------------------------------------------------------
  // SECTION 4: BEST PRODUCT & SLOWEST PRODUCT (IN STOCK, NO SALES THIS WEEK)
  // --------------------------------------------------------------------------
  const bestProduct = perfWeek.topEarners[0] ?? null;
  const soldThisWeekIds = new Set(perfWeek.topEarners.map((t) => t.productId));

  const unsoldInStockCandidates = perfCurrent.stockVelocity
    .filter((v) => v.currentStock > 0 && !soldThisWeekIds.has(v.productId))
    .sort((a, b) => {
      // Never-sold or longest days since last sale first, then highest stock cost value
      const aDays = a.daysSinceLastSale ?? 99999;
      const bDays = b.daysSinceLastSale ?? 99999;
      if (bDays !== aDays) return bDays - aDays;
      return b.stockCostValue - a.stockCostValue;
    });

  const slowestCandidate = unsoldInStockCandidates[0] ?? null;
  const slowestProduct: WeeklySlowestProductInfo | null = slowestCandidate
    ? {
        productId: slowestCandidate.productId,
        productName: slowestCandidate.productName,
        sku: slowestCandidate.sku,
        currentStock: slowestCandidate.currentStock,
        stockCostValue: slowestCandidate.stockCostValue,
        daysSinceLastSale: slowestCandidate.daysSinceLastSale,
        status: slowestCandidate.status,
      }
    : null;

  // --------------------------------------------------------------------------
  // SECTION 5: STOCK ATTENTION (LOW OR OUT OF STOCK, FAST SELLERS FIRST)
  // --------------------------------------------------------------------------
  const stockAttention: WeeklyStockAttentionItem[] = perfCurrent.stockVelocity
    .filter((v) => v.currentStock === 0 || v.currentStock <= v.minStockAlert)
    .map((v) => ({
      productId: v.productId,
      productName: v.productName,
      sku: v.sku,
      currentStock: v.currentStock,
      minStockAlert: v.minStockAlert,
      isOutOfStock: v.currentStock === 0,
      isFastSeller: v.status === 'fast_mover',
      unitsPerWeek: v.unitsPerWeek,
      daysOfStockRemaining: v.daysOfStockRemaining,
      status: v.status,
    }))
    .sort((a, b) => {
      if (a.isFastSeller !== b.isFastSeller) return a.isFastSeller ? -1 : 1;
      if (a.isOutOfStock !== b.isOutOfStock) return a.isOutOfStock ? -1 : 1;
      return b.unitsPerWeek - a.unitsPerWeek || a.currentStock - b.currentStock;
    });

  // --------------------------------------------------------------------------
  // SECTION 6: MONEY OWED (CUSTOMERS & SUPPLIERS)
  // --------------------------------------------------------------------------
  const customerMap = new Map<string, CustomerOwedRow>();
  for (const sale of params.sales) {
    if (sale.status !== 'active') continue;
    const net = getSaleNetMetrics(sale, params.customerReturns);
    if (net.netOutstandingBalance <= 0) continue;

    const cleanName = sale.customerName.trim();
    const key = cleanName ? `name:${cleanName.toLowerCase()}` : `walkin:${sale.id}`;
    const displayName = cleanName || `Walk-in (${sale.saleRef})`;
    const days = Math.max(0, diffDaysYmd(sale.saleDate, today));

    const existing = customerMap.get(key);
    if (!existing) {
      customerMap.set(key, {
        key,
        customerName: displayName,
        amount: net.netOutstandingBalance,
        daysOutstanding: days,
        oldestSaleDate: sale.saleDate,
        saleRefs: [sale.saleRef],
      });
    } else {
      existing.amount += net.netOutstandingBalance;
      existing.daysOutstanding = Math.max(existing.daysOutstanding, days);
      if (sale.saleDate < existing.oldestSaleDate) {
        existing.oldestSaleDate = sale.saleDate;
      }
      existing.saleRefs.push(sale.saleRef);
    }
  }

  const customersWhoOwe = Array.from(customerMap.values()).sort(
    (a, b) => b.amount - a.amount || b.daysOutstanding - a.daysOutstanding
  );
  const totalCustomerOwed = customersWhoOwe.reduce((sum, c) => sum + c.amount, 0);

  const suppliersOwed: SupplierOwedRow[] = [];
  for (const pur of params.purchases) {
    const paySummary = getPurchasePaymentSummary(pur, params.supplierPayments);
    if (paySummary.outstandingBalance <= 0) continue;
    suppliersOwed.push({
      purchaseId: pur.id,
      supplierName: pur.supplierName || 'Supplier',
      supplierReference: pur.supplierReference || `PUR-${pur.id.slice(0, 6).toUpperCase()}`,
      purchaseDate: pur.purchaseDate,
      daysOutstanding: Math.max(0, diffDaysYmd(pur.purchaseDate, today)),
      amount: paySummary.outstandingBalance,
    });
  }
  suppliersOwed.sort((a, b) => b.amount - a.amount || b.daysOutstanding - a.daysOutstanding);
  const totalSupplierOwed = suppliersOwed.reduce((sum, s) => sum + s.amount, 0);

  // --------------------------------------------------------------------------
  // SECTION 8: SUGGESTED WEEKLY TO-DO LIST (MAX 5 RULE-BASED ACTIONS)
  // --------------------------------------------------------------------------
  const todoCandidates: WeeklyTodoSuggestion[] = [];

  // 1. Customer balance follow-up (highest/oldest balance)
  for (const cust of customersWhoOwe.slice(0, 2)) {
    todoCandidates.push({
      id: `todo-cust-${cust.key}`,
      text: `Follow up ${formatKsh(cust.amount)} owed by ${cust.customerName} (${cust.daysOutstanding} day${cust.daysOutstanding === 1 ? '' : 's'})`,
      targetTab: 'sales',
      priority: cust.daysOutstanding >= 7 ? 100 : 82,
      category: 'customer',
    });
  }

  // 2. Urgent fast-seller restock or out-of-stock alert
  for (const item of stockAttention.slice(0, 2)) {
    let text = `Restock ${item.productName}: only ${item.currentStock} left (min ${item.minStockAlert})`;
    if (item.isOutOfStock) {
      text = `Restock ${item.productName}: out of stock${item.isFastSeller ? ' (fast seller)' : ''}`;
    } else if (item.daysOfStockRemaining !== null) {
      text = `Restock ${item.productName}: about ${item.daysOfStockRemaining} day${item.daysOfStockRemaining === 1 ? '' : 's'} of stock left`;
    }
    todoCandidates.push({
      id: `todo-restock-${item.productId}`,
      text,
      targetTab: 'inventory',
      priority: item.isFastSeller ? 96 : item.isOutOfStock ? 88 : 74,
      category: 'restock',
    });
  }

  // 3. Slow/dead stock review
  const slowOrDead = perfCurrent.stockVelocity
    .filter((v) => v.status === 'dead_stock' || v.status === 'slow_mover')
    .sort((a, b) => b.stockCostValue - a.stockCostValue);
  if (slowOrDead.length > 0) {
    const s = slowOrDead[0];
    const noSaleLabel =
      s.daysSinceLastSale !== null
        ? `no sales in ${s.daysSinceLastSale} days`
        : 'no recorded sales yet';
    todoCandidates.push({
      id: `todo-slow-${s.productId}`,
      text: `Review ${s.productName}: ${noSaleLabel}`,
      targetTab: 'inventory',
      priority: s.status === 'dead_stock' ? 84 : 72,
      category: 'slow_stock',
    });
  }

  // 4. Unpaid supplier balance reminder
  if (suppliersOwed.length > 0) {
    const topSup = suppliersOwed[0];
    todoCandidates.push({
      id: `todo-sup-${topSup.purchaseId}`,
      text: `Settle ${formatKsh(topSup.amount)} owed to ${topSup.supplierName} (${topSup.daysOutstanding} day${topSup.daysOutstanding === 1 ? '' : 's'})`,
      targetTab: 'expenses',
      priority: 76,
      category: 'supplier',
    });
  }

  // 5. Tough week / negative profit margin check
  if (hasActivityInWeek && currDash.netProfit < 0) {
    todoCandidates.push({
      id: 'todo-profit-review',
      text: 'Review product pricing and weekly expenses to bring net profit back into green',
      targetTab: 'pricing',
      priority: 86,
      category: 'profit',
    });
  }

  // 6. Overdue orders check
  const overdueOrders = params.purchases.filter((p) => isPurchaseOverdue(p, today).isOverdue);
  if (overdueOrders.length > 0) {
    todoCandidates.push({
      id: 'todo-overdue-orders',
      text: `Follow up ${overdueOrders.length} overdue purchase order${overdueOrders.length === 1 ? '' : 's'} (7+ days past expected arrival)`,
      targetTab: 'orders',
      priority: 92,
      category: 'orders',
    });
  }

  const todos = todoCandidates
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 5);

  return {
    week,
    previousWeek,
    today,
    hasActivityInWeek,
    hasPriorHistory,
    headline,
    headlineTone,
    metrics,
    cash: {
      moneyReceived: currCashFlow.moneyReceived,
      customerPaymentsIn: currCashFlow.customerPaymentsReceived,
      otherIncomeIn: currCashFlow.otherIncomeReceived,
      moneySpent: currCashFlow.moneySpent,
      operatingExpensesOut: currCashFlow.operatingExpensesSpent,
      otherExpensesOut: currCashFlow.otherExpensesSpent,
      supplierPaymentsOut: currCashFlow.supplierPaymentsSpent,
      customerRefundsOut: currCashFlow.customerCashRefundsOut,
      netCashMovement: currCashFlow.netCashFlow,
      ownerCapitalAddedInWeek,
      cashOnHandAtEndOfWeek: perfAsOfWeekEnd.safeToReinvest.cashOnHand,
      netProfitForComparison: currDash.netProfit,
    },
    bestProduct,
    slowestProduct,
    unsoldInStockCount: unsoldInStockCandidates.length,
    stockAttention,
    customersWhoOwe,
    totalCustomerOwed,
    suppliersOwed,
    totalSupplierOwed,
    safeToReinvest: perfCurrent.safeToReinvest.safeToReinvest,
    currentCashOnHand: perfCurrent.safeToReinvest.cashOnHand,
    unpaidSupplierBalances: perfCurrent.safeToReinvest.unpaidSupplierBalances,
    totalReserveRequired: perfCurrent.safeToReinvest.totalReserveRequired,
    todos,
  };
}

// ============================================================================
// CLEAN SHAREABLE TEXT GENERATOR (RESPECTS USER PRIVACY SELECTIONS)
// ============================================================================

export interface WeeklySummaryShareOptions {
  includeKeyNumbers: boolean;
  includeCashSummary: boolean;
  includeProducts: boolean;
  includeStockAndReinvest: boolean;
  includeMoneyOwedTotals: boolean;
  includePartyNames: boolean; // opt-in only; never includes phone numbers
  includeTodos: boolean;
}

export const DEFAULT_WEEKLY_SHARE_OPTIONS: WeeklySummaryShareOptions = {
  includeKeyNumbers: true,
  includeCashSummary: true,
  includeProducts: true,
  includeStockAndReinvest: true,
  includeMoneyOwedTotals: false,
  includePartyNames: false,
  includeTodos: false,
};

export function buildWeeklySummaryShareText(
  report: WeeklySummaryReport,
  businessName: string,
  options: WeeklySummaryShareOptions
): string {
  const lines: string[] = [];
  lines.push(`${businessName} — Weekly Business Summary`);
  lines.push(`Week: ${report.week.label} (Africa/Nairobi)`);
  if (report.week.isCurrentIncompleteWeek) {
    lines.push('Status: Incomplete week (this week so far)');
  }
  lines.push('');
  lines.push(report.headline);

  if (options.includeKeyNumbers) {
    lines.push('');
    lines.push('Key Numbers:');
    for (const m of report.metrics) {
      const valText = m.isCurrency
        ? formatKsh(m.currentValue)
        : m.currentValue.toLocaleString('en-KE');
      if (m.notEnoughData) {
        lines.push(`- ${m.label}: ${valText}`);
      } else {
        const deltaText = m.isCurrency
          ? `${m.deltaAmount >= 0 ? '+' : '-'}${formatKsh(Math.abs(m.deltaAmount))}`
          : `${m.deltaAmount >= 0 ? '+' : ''}${m.deltaAmount}`;
        lines.push(`- ${m.label}: ${valText} (${deltaText}, ${m.pctChangeLabel})`);
      }
    }
  }

  if (options.includeCashSummary) {
    lines.push('');
    lines.push('Cash Summary (separate from profit):');
    lines.push(`- Money received: ${formatKsh(report.cash.moneyReceived)}`);
    lines.push(`- Money spent: ${formatKsh(report.cash.moneySpent)}`);
    lines.push(
      `- Net cash movement: ${report.cash.netCashMovement >= 0 ? '+' : '-'}${formatKsh(Math.abs(report.cash.netCashMovement))}`
    );
    lines.push(`- Cash on hand at end of week: ${formatKsh(report.cash.cashOnHandAtEndOfWeek)}`);
  }

  if (options.includeProducts) {
    lines.push('');
    lines.push('Products:');
    if (report.bestProduct) {
      lines.push(
        `- Best product: ${report.bestProduct.productName} (${formatKsh(report.bestProduct.grossProfit)} gross profit, ${report.bestProduct.unitsSold} sold)`
      );
    } else {
      lines.push('- Best product: No sales recorded this week');
    }
    if (report.slowestProduct) {
      lines.push(
        `- Slowest in-stock product: ${report.slowestProduct.productName} (${report.slowestProduct.currentStock} in stock, 0 sold this week)`
      );
    }
  }

  if (options.includeStockAndReinvest) {
    lines.push('');
    lines.push('Stock & Reinvestment:');
    lines.push(`- Low or out-of-stock products: ${report.stockAttention.length}`);
    lines.push(`- Safe to reinvest now: ${formatKsh(report.safeToReinvest)}`);
  }

  if (options.includeMoneyOwedTotals) {
    lines.push('');
    lines.push('Money Owed:');
    lines.push(`- Total owed by customers: ${formatKsh(report.totalCustomerOwed)}`);
    if (options.includePartyNames && report.customersWhoOwe.length > 0) {
      for (const c of report.customersWhoOwe.slice(0, 5)) {
        lines.push(`  • ${c.customerName}: ${formatKsh(c.amount)} (${c.daysOutstanding}d)`);
      }
    }
    lines.push(`- Total owed to suppliers: ${formatKsh(report.totalSupplierOwed)}`);
    if (options.includePartyNames && report.suppliersOwed.length > 0) {
      for (const s of report.suppliersOwed.slice(0, 5)) {
        lines.push(`  • ${s.supplierName}: ${formatKsh(s.amount)} (${s.daysOutstanding}d)`);
      }
    }
  }

  if (options.includeTodos && report.todos.length > 0) {
    lines.push('');
    lines.push('Suggested Actions:');
    report.todos.forEach((t, idx) => {
      lines.push(`${idx + 1}. ${t.text}`);
    });
  }

  return lines.join('\n');
}
