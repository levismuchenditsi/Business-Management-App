import type {
  AppSettings,
  CustomerReturn,
  ExpenseEntry,
  ExpenseReversal,
  InventoryBatch,
  NavTab,
  OwnerCapitalEntry,
  OwnerWithdrawalEntry,
  Product,
  PurchaseSourceType,
  Sale,
  SalePayment,
  SaleReversal,
  StockAdjustment,
  StockCount,
  StockPurchase,
  SupplierPayment,
} from '../types/business';
import {
  computeCashTiedUpInTransit,
  computeProfitSummary,
  getPurchaseEffectiveStockDate,
  getPurchaseOrderStatus,
  getPurchasePaymentSummary,
  getPurchaseSourceLabel,
  getPurchaseSourceType,
  isPurchaseInTransit,
  isPurchaseOverdue,
  isPurchaseStockArrived,
} from './accounting';
import { isDateInRange, type ResolvedDateRange } from './dashboard';
import { formatNairobiDate, getNairobiTodayDate } from './format';
import { computeMarginPct, computeSuggestedPrice } from './money';
import { getReturnableStateForSale, getSaleNetMetrics } from './reconciliation';

// ============================================================================
// DATE HELPERS (AFRICA/NAIROBI YYYY-MM-DD)
// ============================================================================

export function addDaysYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function diffDaysYmd(fromYmd: string, toYmd: string): number {
  const [y1, m1, d1] = fromYmd.split('-').map(Number);
  const [y2, m2, d2] = toYmd.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1, 12, 0, 0);
  const t2 = Date.UTC(y2, m2 - 1, d2, 12, 0, 0);
  return Math.round((t2 - t1) / (24 * 60 * 60 * 1000));
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[(m || 1) - 1] ?? ''} '${String(y).slice(-2)}`;
}

// ============================================================================
// DEMO ISOLATION HELPER
// ============================================================================

export interface BusinessDataset {
  products: Product[];
  purchases: StockPurchase[];
  batches: InventoryBatch[];
  sales: Sale[];
  salePayments: SalePayment[];
  saleReversals: SaleReversal[];
  customerReturns: CustomerReturn[];
  stockAdjustments: StockAdjustment[];
  stockCounts: StockCount[];
  expenses: ExpenseEntry[];
  expenseReversals: ExpenseReversal[];
  supplierPayments: SupplierPayment[];
  ownerCapital: OwnerCapitalEntry[];
  ownerWithdrawals?: OwnerWithdrawalEntry[];
}

export function filterBusinessDataForDemoMode(
  data: BusinessDataset,
  excludeDemoData: boolean
): BusinessDataset {
  if (!excludeDemoData) return data;

  const products = data.products.filter((r) => !r.isDemo);
  const purchases = data.purchases.filter((r) => !r.isDemo);
  const purchaseIds = new Set(purchases.map((p) => p.id));
  const sales = data.sales.filter((r) => !r.isDemo);
  const saleIds = new Set(sales.map((s) => s.id));
  const expenses = data.expenses.filter((r) => !r.isDemo);
  const expenseIds = new Set(expenses.map((e) => e.id));

  return {
    products,
    purchases,
    batches: data.batches.filter((b) => !b.isDemo && (!b.purchaseId.startsWith('ADJ:') ? purchaseIds.has(b.purchaseId) || b.purchaseId === '' : true)),
    sales,
    salePayments: data.salePayments.filter((sp) => !sp.isDemo && saleIds.has(sp.saleId)),
    saleReversals: data.saleReversals.filter((sr) => !sr.isDemo && saleIds.has(sr.originalSaleId)),
    customerReturns: data.customerReturns.filter((cr) => !cr.isDemo && saleIds.has(cr.saleId)),
    stockAdjustments: data.stockAdjustments.filter((sa) => !sa.isDemo),
    stockCounts: data.stockCounts.filter((sc) => !sc.isDemo),
    expenses,
    expenseReversals: data.expenseReversals.filter(
      (er) => !er.isDemo && expenseIds.has(er.originalEntryId)
    ),
    supplierPayments: data.supplierPayments.filter(
      (sp) => !sp.isDemo && purchaseIds.has(sp.purchaseId)
    ),
    ownerCapital: data.ownerCapital.filter((cap) => !cap.isDemo),
    ownerWithdrawals: (data.ownerWithdrawals ?? []).filter((w) => !w.isDemo),
  };
}

// ============================================================================
// REPORT TYPES
// ============================================================================

export type TopEarnerRankTier = 'top3' | 'bottom3' | 'middle';

export interface TopEarnerRow {
  productId: string;
  productName: string;
  sku: string;
  unitsSold: number;
  revenue: number; // integer KSh
  cogs: number; // integer KSh
  grossProfit: number; // integer KSh
  marginPct: number;
  grossProfitPerUnit: number; // integer KSh
  returnOnStockPct: number; // grossProfit / cogs * 100
  rank: number;
  rankTier: TopEarnerRankTier;
}

export type StockPaceStatus =
  | 'fast_mover'
  | 'normal'
  | 'slow_mover'
  | 'dead_stock'
  | 'not_enough_data';

export interface StockVelocityRow {
  productId: string;
  productName: string;
  sku: string;
  currentStock: number;
  minStockAlert: number;
  stockCostValue: number; // integer KSh
  historyDays: number;
  recentUnitsSold: number;
  unitsPerWeek: number; // 1 decimal
  avgDailySales: number;
  daysOfStockRemaining: number | null;
  lastSaleDate: string | null;
  daysSinceLastSale: number | null;
  status: StockPaceStatus;
  latestLandedCost: number; // integer KSh
  suggestedPrice: number; // integer KSh
  unitsInTransit: number;
  salesHistoryDays: number;
  hasEnoughSalesHistory: boolean;
  daysOfStockLeftWithTransit: number | null;
}

export interface SourceLeadTimeInfo {
  sourceType: PurchaseSourceType;
  label: string;
  leadTimeDays: number;
  safetyBufferDays: number;
  sampleCount: number;
  sampleDays: number[];
  isDefault: boolean;
}

export interface ProductSourceReorderOption {
  sourceType: PurchaseSourceType;
  sourceLabel: string;
  leadTimeDays: number;
  safetyBufferDays: number;
  leadTimeIsDefault: boolean;
  lastBatchDate: string | null;
  lastLandedCostPerUnit: number;
  reorderDate: string | null;
  isReorderOverdue: boolean;
  isReorderDueSoon: boolean;
  rawSuggestedQty: number;
  suggestedQty: number;
  wasCappedBySafeToReinvest: boolean;
  estimatedCost: number;
}

export interface ProductSourceCostComparison {
  cheapestSourceType: PurchaseSourceType;
  cheapestSourceLabel: string;
  cheapestLandedCost: number;
  mostExpensiveSourceType: PurchaseSourceType;
  mostExpensiveSourceLabel: string;
  mostExpensiveLandedCost: number;
  costDifferencePerUnit: number;
  summaryLabel: string;
}

export interface ProductReorderSuggestion {
  productId: string;
  productName: string;
  sku: string;
  currentStock: number;
  unitsInTransit: number;
  effectiveStock: number;
  salesHistoryDays: number;
  hasEnoughSalesHistory: boolean;
  recent30dUnitsSold: number;
  avgDailySales30d: number;
  daysOfStockLeft: number | null;
  stockOutDays: number;
  isCurrentlyOutOfStock: boolean;
  stockOutAlertText: string | null;
  primarySourceType: PurchaseSourceType;
  primaryReorderAlertText: string | null;
  sourceOptions: ProductSourceReorderOption[];
  multiSourceComparison: ProductSourceCostComparison | null;
}

export interface BatchCostTrendPoint {
  batchId: string;
  purchaseDate: string;
  sourceType: PurchaseSourceType;
  sourceLabel: string;
  initialQty: number;
  landedCostPerUnit: number;
  pctChangeFromPrev: number | null;
  diffFromPrev: number | null;
}

export type CostTrendDirection = 'rising' | 'falling' | 'steady' | 'single' | 'none';

export interface ProductCostTrendRow {
  productId: string;
  productName: string;
  sku: string;
  batches: BatchCostTrendPoint[];
  latestLandedCost: number;
  latestPctChangeFromPrev: number | null;
  overallPctChangeAcrossWindow: number | null;
  direction: CostTrendDirection;
}

export interface CapitalTiedUpSummary {
  totalInventoryCost: number;
  fastMoverCost: number;
  normalCost: number;
  slowMoverCost: number;
  deadStockCost: number;
  newStockCost: number;
  slowAndDeadCost: number;
  slowAndDeadPct: number;
  affectedProducts: Array<{
    productId: string;
    productName: string;
    sku: string;
    units: number;
    stockCostValue: number;
    daysSinceLastSale: number | null;
    status: 'slow_mover' | 'dead_stock';
  }>;
}

export interface InvestmentRecoverySummary {
  totalInvestedCapital: number; // integer KSh
  totalOwnerWithdrawals: number; // integer KSh (reduces cash on hand only, not an expense)
  moneyIHave: number; // integer KSh (= cashOnHand, real money only)
  cumulativeNetProfit: number; // integer KSh
  recoveredAmount: number; // integer KSh
  amountStillToRecover: number; // integer KSh
  cashAboveCapital: number; // integer KSh (moneyIHave - totalInvestedCapital)
  isCapitalRecovered: boolean;
  recoveryPct: number; // 0..100
  customersStillOwe: number; // integer KSh (NOT in hand yet)
  stockOnShelvesCost: number; // integer KSh (NOT in hand yet)
  cashTiedUpInTransit: number; // integer KSh (NOT in hand yet)
  youStillOweSuppliers: number; // integer KSh (NOT in hand yet)
  referenceWindowLabel: string;
  referenceNetMarginPct: number;
  salesNeededToRecover: number | null; // null if cannot estimate
  canEstimateRecovery: boolean;
  recoveryStatusMessage: string;
  recoveryExplanation: string;
  estimatedRecoveryDate: string | null;
  estimatedMonthsRemaining: number | null;
  isEstimate: boolean;
}

export interface MonthlyProfitLossPoint {
  monthKey: string; // YYYY-MM
  label: string;
  revenue: number;
  cogs: number;
  grossProfit: number;
  operatingExpenses: number;
  otherIncome: number;
  otherExpenses: number;
  writeOffs: number;
  netProfit: number;
  isProfit: boolean;
  changeFromPrevMonth: number | null;
  isIncomplete: boolean;
}

export interface MonthlyProfitLossSummary {
  months: MonthlyProfitLossPoint[];
  currentMonthKey: string;
  currentMonthHeadline: string;
  currentMonthNetProfit: number;
  hasData: boolean;
}

export interface SuggestedRestockItem {
  productId: string;
  productName: string;
  sku: string;
  currentStock: number;
  suggestedQty: number;
  unitLandedCost: number;
  estimatedTotalCost: number;
  returnOnStockPct: number;
  unitsPerWeek: number;
  reason: string;
}

export interface SafeToReinvestSummary {
  ownerCapitalIn: number;
  customerPaymentsReceived: number;
  otherIncomeReceived: number;
  totalCashIn: number;
  supplierPaymentsMade: number;
  operatingExpensesPaid: number;
  customerRefundsOut: number;
  otherExpensesPaid: number;
  ownerWithdrawalsOut: number;
  totalCashOut: number;
  cashOnHand: number;
  cashTiedUpInTransit: number;
  inTransitOrdersCount: number;
  unpaidSupplierBalances: number;
  avgMonthlyOperatingExpenses: number;
  monthsWithOperatingExpenses: number;
  reserveExpenseMonths: number;
  expenseBufferAmount: number;
  reserveExtraAmount: number;
  totalReserveRequired: number;
  safeToReinvest: number;
  totalBusinessNetProfitAllTime: number;
  suggestedRestockItems: SuggestedRestockItem[];
  suggestedRestockTotalCost: number;
}

export type PerformanceAlertSeverity = 'critical' | 'warning' | 'info';

export interface PerformanceAlert {
  id: string;
  severity: PerformanceAlertSeverity;
  title: string;
  message: string;
  actionLabel: string;
  targetTab: NavTab;
  productId?: string;
}

export interface BusinessPerformanceReport {
  range: ResolvedDateRange;
  today: string;
  slowMoverDays: number;
  deadStockDays: number;
  importSafetyBufferDays: number;
  localSafetyBufferDays: number;
  topEarners: TopEarnerRow[];
  topEarnersInsight: string;
  stockVelocity: StockVelocityRow[];
  capitalTiedUp: CapitalTiedUpSummary;
  investmentRecovery: InvestmentRecoverySummary;
  monthlyProfitLoss: MonthlyProfitLossSummary;
  safeToReinvest: SafeToReinvestSummary;
  leadTimesBySource: Record<PurchaseSourceType, SourceLeadTimeInfo>;
  reorderSuggestions: ProductReorderSuggestion[];
  costTrends: ProductCostTrendRow[];
  alerts: PerformanceAlert[];
}

// ============================================================================
// MAIN PERFORMANCE ENGINE (PURE, INTEGER KSh, ZERO EXTERNAL CALLS)
// ============================================================================

export function computeBusinessPerformanceReport(params: {
  range: ResolvedDateRange;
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
}): BusinessPerformanceReport {
  const today = params.todayOverride || getNairobiTodayDate();
  const slowMoverDays = Math.max(7, params.settings.slowMoverDays ?? 30);
  const deadStockDays = Math.max(slowMoverDays + 1, params.settings.deadStockDays ?? 60);
  const reserveExpenseMonths = Math.max(0, params.settings.reserveExpenseMonths ?? 1);
  const reserveExtraAmount = Math.max(0, params.settings.reserveExtraAmount ?? 0);
  const importSafetyBufferDays = Math.max(0, params.settings.importSafetyBufferDays ?? 14);
  const localSafetyBufferDays = Math.max(0, params.settings.localSafetyBufferDays ?? 3);

  const activeSales = params.sales.filter((s) => s.status === 'active');
  const activeSaleIds = new Set(activeSales.map((s) => s.id));
  const activeExpenses = params.expenses.filter((e) => e.status === 'active');

  // --------------------------------------------------------------------------
  // 1. TOP EARNERS (Filtered by selected DateRange)
  // --------------------------------------------------------------------------
  const periodSales = activeSales.filter((s) =>
    isDateInRange(s.saleDate, params.range.startDate, params.range.endDate)
  );

  const earnerMap = new Map<
    string,
    {
      productId: string;
      productName: string;
      sku: string;
      unitsSold: number;
      revenue: number;
      cogs: number;
    }
  >();

  // Track all-time product revenue/cogs too for restock Return-on-Stock ranking
  const allTimeEarnerMap = new Map<string, { revenue: number; cogs: number }>();

  const accumulateSaleIntoMap = (
    sale: Sale,
    targetMap: Map<
      string,
      {
        productId: string;
        productName: string;
        sku: string;
        unitsSold: number;
        revenue: number;
        cogs: number;
      }
    >
  ) => {
    const returnsForSale = params.customerReturns.filter((r) => r.saleId === sale.id);
    const { returnedQtyByProduct } = getReturnableStateForSale(sale, params.customerReturns);
    const netSale = getSaleNetMetrics(sale, params.customerReturns);

    // Build exact returned COGS per product on this sale
    const returnedCogsByProd = new Map<string, number>();
    for (const ret of returnsForSale) {
      for (const item of ret.items) {
        returnedCogsByProd.set(
          item.productId,
          (returnedCogsByProd.get(item.productId) ?? 0) + item.cogsRestored
        );
      }
    }

    const activeLines = sale.items
      .map((item) => {
        const retQty = returnedQtyByProduct.get(item.productId) ?? 0;
        const netQty = Math.max(0, item.quantity - retQty);
        const grossLineRev = netQty * item.sellingPricePerUnit;
        const netLineCogs = Math.max(0, item.lineCogs - (returnedCogsByProd.get(item.productId) ?? 0));
        return { item, netQty, grossLineRev, netLineCogs };
      })
      .filter((l) => l.netQty > 0);

    const totalGrossRev = activeLines.reduce((acc, l) => acc + l.grossLineRev, 0);
    let allocatedRevSum = 0;

    activeLines.forEach((line, idx) => {
      const isLast = idx === activeLines.length - 1;
      const lineRevenue =
        totalGrossRev <= 0
          ? 0
          : isLast
            ? Math.max(0, netSale.netRevenue - allocatedRevSum)
            : Math.round((netSale.netRevenue * line.grossLineRev) / totalGrossRev);
      allocatedRevSum += lineRevenue;

      const cur = targetMap.get(line.item.productId) ?? {
        productId: line.item.productId,
        productName: line.item.productName,
        sku: line.item.sku,
        unitsSold: 0,
        revenue: 0,
        cogs: 0,
      };
      cur.unitsSold += line.netQty;
      cur.revenue += lineRevenue;
      cur.cogs += line.netLineCogs;
      targetMap.set(line.item.productId, cur);
    });
  };

  for (const sale of periodSales) {
    accumulateSaleIntoMap(sale, earnerMap);
  }
  const allTimeProdFullMap = new Map<
    string,
    {
      productId: string;
      productName: string;
      sku: string;
      unitsSold: number;
      revenue: number;
      cogs: number;
    }
  >();
  for (const sale of activeSales) {
    accumulateSaleIntoMap(sale, allTimeProdFullMap);
  }
  for (const [pid, val] of allTimeProdFullMap.entries()) {
    allTimeEarnerMap.set(pid, { revenue: val.revenue, cogs: val.cogs });
  }

  const rawTopEarners = Array.from(earnerMap.values())
    .map((row) => {
      const grossProfit = row.revenue - row.cogs;
      return {
        ...row,
        grossProfit,
        marginPct: computeMarginPct(row.revenue, row.cogs),
        grossProfitPerUnit: row.unitsSold > 0 ? Math.round(grossProfit / row.unitsSold) : 0,
        returnOnStockPct:
          row.cogs > 0 ? Math.round((grossProfit / row.cogs) * 1000) / 10 : 0,
      };
    })
    .sort((a, b) => b.grossProfit - a.grossProfit || b.revenue - a.revenue);

  const totalEarnedCount = rawTopEarners.length;
  const topEarners: TopEarnerRow[] = rawTopEarners.map((row, idx) => {
    let rankTier: TopEarnerRankTier = 'middle';
    if (idx < 3) {
      rankTier = 'top3';
    } else if (totalEarnedCount > 3 && idx >= totalEarnedCount - 3) {
      rankTier = 'bottom3';
    }
    return {
      ...row,
      rank: idx + 1,
      rankTier,
    };
  });

  const totalPeriodGrossProfit = topEarners.reduce((acc, r) => acc + r.grossProfit, 0);
  let topEarnersInsight = 'Not enough data yet — record sales in this period to rank your top earners.';
  if (topEarners.length > 0) {
    const leader = topEarners[0];
    if (totalPeriodGrossProfit > 0 && leader.grossProfit > 0) {
      const sharePct = Math.round((leader.grossProfit / totalPeriodGrossProfit) * 100);
      topEarnersInsight = `${leader.productName} made ${sharePct}% of your gross profit in this period.`;
    } else if (leader.grossProfit < 0) {
      topEarnersInsight = `Your products lost money overall in this period — check selling prices against landed costs.`;
    } else {
      topEarnersInsight = `${leader.productName} led with ${leader.unitsSold} unit${leader.unitsSold === 1 ? '' : 's'} sold.`;
    }
  }

  // --------------------------------------------------------------------------
  // 2. FASTEST SELLERS & STOCK VELOCITY
  // --------------------------------------------------------------------------
  const stockByProd = new Map<string, number>();
  const stockCostByProd = new Map<string, number>();
  const latestLandedByProd = new Map<string, { date: string; cost: number }>();

  for (const batch of params.batches) {
    const prevLatest = latestLandedByProd.get(batch.productId);
    if (!prevLatest || batch.purchaseDate >= prevLatest.date) {
      latestLandedByProd.set(batch.productId, {
        date: batch.purchaseDate,
        cost: batch.landedCostPerUnit,
      });
    }
    if (batch.remainingQty <= 0) continue;
    stockByProd.set(batch.productId, (stockByProd.get(batch.productId) ?? 0) + batch.remainingQty);
    stockCostByProd.set(
      batch.productId,
      (stockCostByProd.get(batch.productId) ?? 0) + batch.remainingQty * batch.landedCostPerUnit
    );
  }

  // Earliest date & last sale date per product
  const earliestDateByProd = new Map<string, string>();
  const markEarliest = (productId: string, ymd: string) => {
    if (!ymd) return;
    const prev = earliestDateByProd.get(productId);
    if (!prev || ymd < prev) earliestDateByProd.set(productId, ymd);
  };

  for (const p of params.products) {
    markEarliest(p.id, p.createdAt.slice(0, 10));
  }
  for (const b of params.batches) {
    markEarliest(b.productId, b.purchaseDate);
  }
  for (const s of activeSales) {
    for (const item of s.items) {
      markEarliest(item.productId, s.saleDate);
    }
  }

  // Units in transit per product (Ordered or Shipped purchases)
  const unitsInTransitByProd = new Map<string, number>();
  const purchaseById = new Map<string, StockPurchase>();
  for (const pur of params.purchases) {
    purchaseById.set(pur.id, pur);
    if (!isPurchaseInTransit(pur)) continue;
    for (const item of pur.items) {
      unitsInTransitByProd.set(
        item.productId,
        (unitsInTransitByProd.get(item.productId) ?? 0) + item.quantity
      );
    }
  }

  // Net units sold per product by date & earliest sale date
  const lastSaleDateByProd = new Map<string, string>();
  const firstSaleDateByProd = new Map<string, string>();
  const netUnitsSoldEntries: Array<{ productId: string; date: string; qty: number }> = [];

  for (const sale of activeSales) {
    if (sale.saleDate > today) continue;
    const { returnedQtyByProduct } = getReturnableStateForSale(sale, params.customerReturns);
    for (const item of sale.items) {
      const retQty = returnedQtyByProduct.get(item.productId) ?? 0;
      const netQty = Math.max(0, item.quantity - retQty);
      if (netQty <= 0) continue;
      netUnitsSoldEntries.push({
        productId: item.productId,
        date: sale.saleDate,
        qty: netQty,
      });
      const prevFirst = firstSaleDateByProd.get(item.productId);
      if (!prevFirst || sale.saleDate < prevFirst) {
        firstSaleDateByProd.set(item.productId, sale.saleDate);
      }
      const prevLast = lastSaleDateByProd.get(item.productId);
      if (!prevLast || sale.saleDate > prevLast) {
        lastSaleDateByProd.set(item.productId, sale.saleDate);
      }
    }
  }

  const stockVelocity: StockVelocityRow[] = params.products
    .map((product) => {
      const currentStock = stockByProd.get(product.id) ?? 0;
      const unitsInTransit = unitsInTransitByProd.get(product.id) ?? 0;
      const stockCostValue = stockCostByProd.get(product.id) ?? 0;
      const earliestDate = earliestDateByProd.get(product.id) || today;
      const historyDays = Math.max(0, diffDaysYmd(earliestDate, today)) + 1;
      const paceWindowDays = Math.min(historyDays, 30);
      const paceStart = addDaysYmd(today, -(paceWindowDays - 1));

      const recentUnitsSold = netUnitsSoldEntries
        .filter((e) => e.productId === product.id && e.date >= paceStart && e.date <= today)
        .reduce((acc, e) => acc + e.qty, 0);

      const avgDailySales = paceWindowDays > 0 ? recentUnitsSold / paceWindowDays : 0;
      const unitsPerWeek = Math.round(avgDailySales * 7 * 10) / 10;
      const daysOfStockRemaining =
        currentStock === 0
          ? 0
          : avgDailySales > 0
            ? Math.round(currentStock / avgDailySales)
            : null;

      const firstSaleDate = firstSaleDateByProd.get(product.id);
      const salesHistoryDays = firstSaleDate
        ? Math.max(0, diffDaysYmd(firstSaleDate, today)) + 1
        : 0;
      const hasEnoughSalesHistory = salesHistoryDays >= 14;
      const window30Days = Math.min(Math.max(1, salesHistoryDays), 30);
      const window30Start = addDaysYmd(today, -(window30Days - 1));
      const sold30 = hasEnoughSalesHistory
        ? netUnitsSoldEntries
            .filter((e) => e.productId === product.id && e.date >= window30Start && e.date <= today)
            .reduce((acc, e) => acc + e.qty, 0)
        : 0;
      const avgDailySales30 = hasEnoughSalesHistory && window30Days > 0 ? sold30 / window30Days : 0;
      const daysOfStockLeftWithTransit =
        hasEnoughSalesHistory && avgDailySales30 > 0
          ? Math.round((currentStock + unitsInTransit) / avgDailySales30)
          : null;

      const lastSaleDate = lastSaleDateByProd.get(product.id) ?? null;
      const daysSinceLastSale = lastSaleDate
        ? Math.max(0, diffDaysYmd(lastSaleDate, today))
        : null;
      const effectiveDaysWithoutSale =
        daysSinceLastSale !== null ? daysSinceLastSale : Math.max(0, diffDaysYmd(earliestDate, today));

      let status: StockPaceStatus = 'normal';
      if (historyDays < 7) {
        status = 'not_enough_data';
      } else if (currentStock > 0 && effectiveDaysWithoutSale >= deadStockDays) {
        status = 'dead_stock';
      } else if (currentStock > 0 && effectiveDaysWithoutSale >= slowMoverDays) {
        status = 'slow_mover';
      } else if (daysOfStockRemaining !== null && daysOfStockRemaining <= 14 && avgDailySales > 0) {
        status = 'fast_mover';
      }

      const latestLandedCost = latestLandedByProd.get(product.id)?.cost ?? 0;
      const suggestedPrice =
        latestLandedCost > 0
          ? computeSuggestedPrice(latestLandedCost, product.targetMarkupPct)
          : 0;

      return {
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        currentStock,
        minStockAlert: product.minStockAlert,
        stockCostValue,
        historyDays,
        recentUnitsSold,
        unitsPerWeek,
        avgDailySales,
        daysOfStockRemaining,
        lastSaleDate,
        daysSinceLastSale,
        status,
        latestLandedCost,
        suggestedPrice,
        unitsInTransit,
        salesHistoryDays,
        hasEnoughSalesHistory,
        daysOfStockLeftWithTransit,
      };
    })
    .sort((a, b) => b.unitsPerWeek - a.unitsPerWeek || b.stockCostValue - a.stockCostValue);

  // --------------------------------------------------------------------------
  // 3. MONEY TIED UP IN STOCK
  // --------------------------------------------------------------------------
  let fastMoverCost = 0;
  let normalCost = 0;
  let slowMoverCost = 0;
  let deadStockCost = 0;
  let newStockCost = 0;
  const affectedProducts: CapitalTiedUpSummary['affectedProducts'] = [];

  for (const row of stockVelocity) {
    if (row.stockCostValue <= 0) continue;
    if (row.status === 'fast_mover') fastMoverCost += row.stockCostValue;
    else if (row.status === 'normal') normalCost += row.stockCostValue;
    else if (row.status === 'slow_mover') {
      slowMoverCost += row.stockCostValue;
      affectedProducts.push({
        productId: row.productId,
        productName: row.productName,
        sku: row.sku,
        units: row.currentStock,
        stockCostValue: row.stockCostValue,
        daysSinceLastSale: row.daysSinceLastSale,
        status: 'slow_mover',
      });
    } else if (row.status === 'dead_stock') {
      deadStockCost += row.stockCostValue;
      affectedProducts.push({
        productId: row.productId,
        productName: row.productName,
        sku: row.sku,
        units: row.currentStock,
        stockCostValue: row.stockCostValue,
        daysSinceLastSale: row.daysSinceLastSale,
        status: 'dead_stock',
      });
    } else {
      newStockCost += row.stockCostValue;
    }
  }

  affectedProducts.sort((a, b) => b.stockCostValue - a.stockCostValue);

  const totalInventoryCost =
    fastMoverCost + normalCost + slowMoverCost + deadStockCost + newStockCost;
  const slowAndDeadCost = slowMoverCost + deadStockCost;
  const slowAndDeadPct =
    totalInventoryCost > 0
      ? Math.round((slowAndDeadCost / totalInventoryCost) * 1000) / 10
      : 0;

  const capitalTiedUp: CapitalTiedUpSummary = {
    totalInventoryCost,
    fastMoverCost,
    normalCost,
    slowMoverCost,
    deadStockCost,
    newStockCost,
    slowAndDeadCost,
    slowAndDeadPct,
    affectedProducts,
  };

  // --------------------------------------------------------------------------
  // 5. MONTHLY PROFIT OR LOSS (Needed for Recovery Estimate too)
  // --------------------------------------------------------------------------
  const monthMap = new Map<
    string,
    {
      revenue: number;
      cogs: number;
      operatingExpenses: number;
      otherIncome: number;
      otherExpenses: number;
      writeOffs: number;
    }
  >();

  const ensureMonth = (ym: string) => {
    let m = monthMap.get(ym);
    if (!m) {
      m = {
        revenue: 0,
        cogs: 0,
        operatingExpenses: 0,
        otherIncome: 0,
        otherExpenses: 0,
        writeOffs: 0,
      };
      monthMap.set(ym, m);
    }
    return m;
  };

  for (const sale of activeSales) {
    const ym = sale.saleDate.slice(0, 7);
    const net = getSaleNetMetrics(sale, params.customerReturns);
    const m = ensureMonth(ym);
    m.revenue += net.netRevenue;
    m.cogs += net.netCogs;
  }

  for (const exp of activeExpenses) {
    const ym = exp.date.slice(0, 7);
    const m = ensureMonth(ym);
    if (exp.entryKind === 'operating_expense') m.operatingExpenses += exp.amount;
    else if (exp.entryKind === 'other_income') m.otherIncome += exp.amount;
    else if (exp.entryKind === 'other_expense') m.otherExpenses += exp.amount;
  }

  for (const adj of params.stockAdjustments) {
    if (!adj.isLoss) continue;
    const ym = adj.adjustmentDate.slice(0, 7);
    ensureMonth(ym).writeOffs += adj.totalCost;
  }

  const currentMonthKey = today.slice(0, 7);
  const sortedMonthKeys = Array.from(monthMap.keys()).sort((a, b) => a.localeCompare(b));
  const monthlyPoints: MonthlyProfitLossPoint[] = [];

  for (let i = 0; i < sortedMonthKeys.length; i++) {
    const ym = sortedMonthKeys[i];
    const val = monthMap.get(ym)!;
    const grossProfit = val.revenue - val.cogs;
    const netProfit =
      grossProfit -
      val.operatingExpenses +
      val.otherIncome -
      val.otherExpenses -
      val.writeOffs;
    const prevNet = i > 0 ? monthlyPoints[i - 1].netProfit : null;
    monthlyPoints.push({
      monthKey: ym,
      label: formatMonthLabel(ym),
      revenue: val.revenue,
      cogs: val.cogs,
      grossProfit,
      operatingExpenses: val.operatingExpenses,
      otherIncome: val.otherIncome,
      otherExpenses: val.otherExpenses,
      writeOffs: val.writeOffs,
      netProfit,
      isProfit: netProfit >= 0,
      changeFromPrevMonth: prevNet !== null ? netProfit - prevNet : null,
      isIncomplete: ym === currentMonthKey,
    });
  }

  const hasMonthlyData = monthlyPoints.length > 0;
  const currentMonthEntry = monthlyPoints.find((m) => m.monthKey === currentMonthKey);
  const currentMonthNetProfit = currentMonthEntry?.netProfit ?? 0;

  let currentMonthHeadline = 'Not enough data yet';
  if (hasMonthlyData || activeSales.length > 0 || activeExpenses.length > 0) {
    if (currentMonthNetProfit > 0) {
      currentMonthHeadline = `You are making KSh ${currentMonthNetProfit.toLocaleString('en-KE')} profit this month`;
    } else if (currentMonthNetProfit < 0) {
      currentMonthHeadline = `You are losing KSh ${Math.abs(currentMonthNetProfit).toLocaleString('en-KE')} this month`;
    } else {
      currentMonthHeadline = 'You are breaking even (KSh 0) this month';
    }
  }

  const monthlyProfitLoss: MonthlyProfitLossSummary = {
    months: monthlyPoints,
    currentMonthKey,
    currentMonthHeadline,
    currentMonthNetProfit,
    hasData: hasMonthlyData,
  };

  // --------------------------------------------------------------------------
  // 4 & 6 PRE-CALCULATION: REAL CASH ON HAND & BALANCES (NO PROFIT CHANGES)
  // --------------------------------------------------------------------------
  const totalInvestedCapital = params.ownerCapital.reduce((acc, c) => acc + c.amount, 0);
  const allTimeProfit = computeProfitSummary({
    sales: params.sales,
    customerReturns: params.customerReturns,
    expenses: params.expenses,
    stockAdjustments: params.stockAdjustments,
  });
  const cumulativeNetProfit = allTimeProfit.netProfit;

  const ownerCapitalIn = totalInvestedCapital;
  const customerPaymentsReceived = params.salePayments
    .filter((sp) => activeSaleIds.has(sp.saleId))
    .reduce((acc, sp) => acc + sp.amount, 0);
  const otherIncomeReceived = activeExpenses
    .filter((e) => e.entryKind === 'other_income')
    .reduce((acc, e) => acc + e.amount, 0);
  const supplierPaymentsMade = params.supplierPayments.reduce((acc, sp) => acc + sp.amount, 0);
  const operatingExpensesPaid = activeExpenses
    .filter((e) => e.entryKind === 'operating_expense')
    .reduce((acc, e) => acc + e.amount, 0);
  const customerRefundsOut = params.customerReturns.reduce(
    (acc, r) => acc + r.cashRefundOut,
    0
  );
  const otherExpensesPaid = activeExpenses
    .filter((e) => e.entryKind === 'other_expense')
    .reduce((acc, e) => acc + e.amount, 0);
  const totalOwnerWithdrawals = (params.ownerWithdrawals ?? []).reduce(
    (acc, w) => acc + w.amount,
    0
  );
  const ownerWithdrawalsOut = totalOwnerWithdrawals;

  const totalCashIn = ownerCapitalIn + customerPaymentsReceived + otherIncomeReceived;
  const totalCashOut =
    supplierPaymentsMade +
    operatingExpensesPaid +
    customerRefundsOut +
    otherExpensesPaid +
    ownerWithdrawalsOut;
  const cashOnHand = totalCashIn - totalCashOut;

  const unpaidSupplierBalances = params.purchases.reduce((acc, pur) => {
    const summary = getPurchasePaymentSummary(pur, params.supplierPayments);
    return acc + summary.outstandingBalance;
  }, 0);

  const { cashTiedUpInTransit, inTransitOrdersCount } = computeCashTiedUpInTransit(
    params.purchases,
    params.supplierPayments
  );

  const customersStillOwe = activeSales.reduce((acc, sale) => {
    const net = getSaleNetMetrics(sale, params.customerReturns);
    return acc + net.netOutstandingBalance;
  }, 0);
  const stockOnShelvesCost = capitalTiedUp.totalInventoryCost;
  const youStillOweSuppliers = unpaidSupplierBalances;

  // --------------------------------------------------------------------------
  // 4. INVESTMENT RECOVERY (REAL MONEY ONLY: MONEY I HAVE = CASH ON HAND)
  // --------------------------------------------------------------------------
  const moneyIHave = cashOnHand;
  const amountStillToRecover = Math.max(0, totalInvestedCapital - moneyIHave);
  const recoveredAmount = Math.min(totalInvestedCapital, Math.max(0, moneyIHave));
  const cashAboveCapital = moneyIHave - totalInvestedCapital;
  const isCapitalRecovered = totalInvestedCapital > 0 && moneyIHave >= totalInvestedCapital;
  const recoveryPct =
    totalInvestedCapital > 0
      ? Math.min(100, Math.max(0, Math.round((moneyIHave / totalInvestedCapital) * 1000) / 10))
      : 0;

  // Last 3 months (rolling 90 days) profit margin for recovery estimate, falling back to all data
  const threeMonthsAgoDate = addDaysYmd(today, -89);
  const last3MSales = activeSales.filter((s) => s.saleDate >= threeMonthsAgoDate && s.saleDate <= today);
  const last3MExpenses = activeExpenses.filter((e) => e.date >= threeMonthsAgoDate && e.date <= today);
  const last3MAdj = params.stockAdjustments.filter(
    (a) => a.adjustmentDate >= threeMonthsAgoDate && a.adjustmentDate <= today
  );

  const last3MProfit = computeProfitSummary({
    sales: last3MSales,
    customerReturns: params.customerReturns,
    expenses: last3MExpenses,
    stockAdjustments: last3MAdj,
  });

  const useLast3M = last3MProfit.netRevenue > 0;
  const refRevenue = useLast3M ? last3MProfit.netRevenue : allTimeProfit.netRevenue;
  const refNetProfit = useLast3M ? last3MProfit.netProfit : allTimeProfit.netProfit;
  const referenceWindowLabel = useLast3M ? 'Last 3 months' : 'All recorded data';
  const referenceNetMarginPct =
    refRevenue > 0 ? Math.round((refNetProfit / refRevenue) * 1000) / 10 : 0;

  let salesNeededToRecover: number | null = null;
  let canEstimateRecovery = false;
  let recoveryStatusMessage = '';
  let recoveryExplanation = '';
  let estimatedRecoveryDate: string | null = null;
  let estimatedMonthsRemaining: number | null = null;

  if (totalInvestedCapital === 0) {
    recoveryStatusMessage = 'Not enough data yet — record how much money you put into the business.';
    recoveryExplanation =
      'Add your starting money and any top-ups under Owner Capital to compare real cash on hand against what you invested.';
  } else if (isCapitalRecovered) {
    salesNeededToRecover = 0;
    canEstimateRecovery = true;
    recoveryStatusMessage = 'Capital recovered';
    recoveryExplanation =
      cashAboveCapital > 0
        ? `You have KSh ${moneyIHave.toLocaleString('en-KE')} in cash on hand against KSh ${totalInvestedCapital.toLocaleString('en-KE')} put in (KSh ${cashAboveCapital.toLocaleString('en-KE')} above your capital).`
        : `You have KSh ${moneyIHave.toLocaleString('en-KE')} in cash on hand, covering all KSh ${totalInvestedCapital.toLocaleString('en-KE')} you put in.`;
  } else if (refRevenue <= 0 || refNetProfit <= 0) {
    salesNeededToRecover = null;
    canEstimateRecovery = false;
    recoveryStatusMessage = `Still to recover: KSh ${amountStillToRecover.toLocaleString('en-KE')}. Sales needed cannot be estimated yet.`;
    recoveryExplanation =
      stockOnShelvesCost > 0
        ? 'Recent net profit is zero or negative, so sales needed cannot be estimated yet. Cash used to buy stock is not lost — it is sitting on your shelves until sold.'
        : 'Because net profit over your recent period is zero or negative, sales needed cannot be estimated yet.';
  } else {
    const netMarginRatio = refNetProfit / refRevenue;
    salesNeededToRecover = Math.round(amountStillToRecover / netMarginRatio);
    canEstimateRecovery = true;
    recoveryStatusMessage = `Estimated KSh ${salesNeededToRecover.toLocaleString('en-KE')} in sales needed to recover KSh ${amountStillToRecover.toLocaleString('en-KE')}.`;
    recoveryExplanation = `Estimate only, based on your ${referenceWindowLabel.toLowerCase()} net margin (${referenceNetMarginPct}%). Unpaid customer bills and unsold stock are not counted in money in hand yet.`;

    // Positive monthly net profit pace (last up to 3 months)
    const recentMonths = monthlyPoints.slice(-3);
    const avgMonthlyProfit =
      recentMonths.length > 0
        ? recentMonths.reduce((acc, m) => acc + m.netProfit, 0) / recentMonths.length
        : 0;
    if (avgMonthlyProfit > 0) {
      const monthsNeeded = amountStillToRecover / avgMonthlyProfit;
      estimatedMonthsRemaining = Math.round(monthsNeeded * 10) / 10;
      const estimatedDays = Math.max(1, Math.ceil(monthsNeeded * 30));
      estimatedRecoveryDate = addDaysYmd(today, estimatedDays);
    }
  }

  const investmentRecovery: InvestmentRecoverySummary = {
    totalInvestedCapital,
    totalOwnerWithdrawals,
    moneyIHave,
    cumulativeNetProfit,
    recoveredAmount,
    amountStillToRecover,
    cashAboveCapital,
    isCapitalRecovered,
    recoveryPct,
    customersStillOwe,
    stockOnShelvesCost,
    cashTiedUpInTransit,
    youStillOweSuppliers,
    referenceWindowLabel,
    referenceNetMarginPct,
    salesNeededToRecover,
    canEstimateRecovery,
    recoveryStatusMessage,
    recoveryExplanation,
    estimatedRecoveryDate,
    estimatedMonthsRemaining,
    isEstimate: true,
  };

  // --------------------------------------------------------------------------
  // 6. SAFE TO REINVEST & SUGGESTED RESTOCK LIST
  // --------------------------------------------------------------------------

  const expenseMonthsSet = new Set(
    activeExpenses
      .filter((e) => e.entryKind === 'operating_expense')
      .map((e) => e.date.slice(0, 7))
  );
  const monthsWithOperatingExpenses = Math.max(1, expenseMonthsSet.size);
  const avgMonthlyOperatingExpenses =
    operatingExpensesPaid > 0
      ? Math.round(operatingExpensesPaid / monthsWithOperatingExpenses)
      : 0;

  const expenseBufferAmount = reserveExpenseMonths * avgMonthlyOperatingExpenses;
  const totalReserveRequired = expenseBufferAmount + reserveExtraAmount;
  const safeToReinvest = Math.max(0, cashOnHand - unpaidSupplierBalances - totalReserveRequired);

  // Suggested Restock List (capped <= safeToReinvest)
  const suggestedRestockItems: SuggestedRestockItem[] = [];
  if (safeToReinvest > 0) {
    const candidates = stockVelocity
      .map((v) => {
        const isFast = v.status === 'fast_mover';
        const isLowStock = v.currentStock <= v.minStockAlert;
        if (!isFast && !isLowStock) return null;
        if (v.latestLandedCost <= 0) return null;

        const perf = allTimeEarnerMap.get(v.productId);
        const gp = perf ? perf.revenue - perf.cogs : 0;
        const ros = perf && perf.cogs > 0 ? Math.round((gp / perf.cogs) * 1000) / 10 : 0;

        // Aim for ~30 days stock cover or at least reaching minStockAlert + buffer
        const targetFor30Days = Math.ceil(v.avgDailySales * 30);
        const minTarget = Math.max(v.minStockAlert * 2, v.minStockAlert + 2);
        const desiredTotalStock = Math.max(targetFor30Days, minTarget);
        const targetRestockQty = Math.max(0, desiredTotalStock - v.currentStock);
        if (targetRestockQty <= 0) return null;

        return {
          velocity: v,
          returnOnStockPct: ros,
          targetRestockQty,
          reason: isFast
            ? isLowStock
              ? 'Fast seller and at or below minimum stock'
              : `Fast seller (~${v.daysOfStockRemaining ?? 0} days stock left)`
            : 'At or below minimum stock level',
        };
      })
      .filter((c): c is NonNullable<typeof c> => c !== null)
      .sort(
        (a, b) =>
          b.returnOnStockPct - a.returnOnStockPct ||
          b.velocity.unitsPerWeek - a.velocity.unitsPerWeek
      );

    let budgetLeft = safeToReinvest;
    for (const c of candidates) {
      if (budgetLeft < c.velocity.latestLandedCost) continue;
      const maxUnits = Math.floor(budgetLeft / c.velocity.latestLandedCost);
      const qty = Math.min(c.targetRestockQty, maxUnits);
      if (qty <= 0) continue;
      const estTotal = qty * c.velocity.latestLandedCost;
      budgetLeft -= estTotal;
      suggestedRestockItems.push({
        productId: c.velocity.productId,
        productName: c.velocity.productName,
        sku: c.velocity.sku,
        currentStock: c.velocity.currentStock,
        suggestedQty: qty,
        unitLandedCost: c.velocity.latestLandedCost,
        estimatedTotalCost: estTotal,
        returnOnStockPct: c.returnOnStockPct,
        unitsPerWeek: c.velocity.unitsPerWeek,
        reason: c.reason,
      });
    }
  }

  const suggestedRestockTotalCost = suggestedRestockItems.reduce(
    (acc, i) => acc + i.estimatedTotalCost,
    0
  );

  const safeToReinvestSummary: SafeToReinvestSummary = {
    ownerCapitalIn,
    customerPaymentsReceived,
    otherIncomeReceived,
    totalCashIn,
    supplierPaymentsMade,
    operatingExpensesPaid,
    customerRefundsOut,
    otherExpensesPaid,
    ownerWithdrawalsOut,
    totalCashOut,
    cashOnHand,
    cashTiedUpInTransit,
    inTransitOrdersCount,
    unpaidSupplierBalances,
    avgMonthlyOperatingExpenses,
    monthsWithOperatingExpenses,
    reserveExpenseMonths,
    expenseBufferAmount,
    reserveExtraAmount,
    totalReserveRequired,
    safeToReinvest,
    totalBusinessNetProfitAllTime: cumulativeNetProfit,
    suggestedRestockItems,
    suggestedRestockTotalCost,
  };

  // --------------------------------------------------------------------------
  // 7. LEAD TIMES PER SOURCE, REORDER SUGGESTIONS, STOCK-OUTS & COST TRENDS
  // --------------------------------------------------------------------------
  const computeSourceLeadTime = (sourceType: PurchaseSourceType): SourceLeadTimeInfo => {
    const defaultLead =
      sourceType === 'local'
        ? 2
        : sourceType === 'import_sea'
          ? Math.max(1, params.settings.importSeaLeadDays ?? 45)
          : Math.max(1, params.settings.importAirLeadDays ?? 14);
    const safetyBufferDays =
      sourceType === 'local' ? localSafetyBufferDays : importSafetyBufferDays;

    const matchingArrivals = params.purchases
      .filter((pur) => {
        if (!isPurchaseStockArrived(pur)) return false;
        if (getPurchaseSourceType(pur) !== sourceType) return false;
        const orderDate = pur.orderDate || pur.purchaseDate;
        const arrivalDate = pur.arrivalDate;
        if (!orderDate || !arrivalDate || arrivalDate < orderDate) return false;
        // Count orders with >0 days lead time, or orders that went through the Ordered -> Arrived flow
        const status = getPurchaseOrderStatus(pur);
        const wentThroughOrderFlow =
          status === 'arrived' && Boolean(pur.arrivedAt) && Boolean(pur.expectedArrivalDate);
        return arrivalDate > orderDate || wentThroughOrderFlow;
      })
      .sort((a, b) => {
        const aArr = a.arrivalDate || a.purchaseDate;
        const bArr = b.arrivalDate || b.purchaseDate;
        if (aArr !== bArr) return bArr.localeCompare(aArr);
        return b.createdAt.localeCompare(a.createdAt);
      })
      .slice(0, 3);

    const sampleDays = matchingArrivals.map((pur) =>
      Math.max(0, diffDaysYmd(pur.orderDate || pur.purchaseDate, pur.arrivalDate!))
    );
    const leadTimeDays =
      sampleDays.length > 0
        ? Math.round(sampleDays.reduce((acc, d) => acc + d, 0) / sampleDays.length)
        : defaultLead;

    return {
      sourceType,
      label: getPurchaseSourceLabel(sourceType),
      leadTimeDays,
      safetyBufferDays,
      sampleCount: sampleDays.length,
      sampleDays,
      isDefault: sampleDays.length === 0,
    };
  };

  const leadTimesBySource: Record<PurchaseSourceType, SourceLeadTimeInfo> = {
    local: computeSourceLeadTime('local'),
    import_sea: computeSourceLeadTime('import_sea'),
    import_air: computeSourceLeadTime('import_air'),
  };

  // Helper: compute chronological stock-out days per product
  const computeProductStockOutInfo = (
    productId: string,
    currentStock: number
  ): { stockOutDays: number; isCurrentlyOutOfStock: boolean } => {
    const deltaByDate = new Map<string, number>();
    const addDelta = (date: string, delta: number) => {
      if (!date || delta === 0) return;
      deltaByDate.set(date, (deltaByDate.get(date) ?? 0) + delta);
    };

    for (const pur of params.purchases) {
      if (!isPurchaseStockArrived(pur)) continue;
      const stockDate = getPurchaseEffectiveStockDate(pur);
      for (const item of pur.items) {
        if (item.productId === productId) addDelta(stockDate, item.quantity);
      }
    }
    for (const sale of activeSales) {
      for (const item of sale.items) {
        if (item.productId === productId) addDelta(sale.saleDate, -item.quantity);
      }
    }
    for (const ret of params.customerReturns) {
      for (const item of ret.items) {
        if (item.productId === productId) addDelta(ret.returnDate, item.quantity);
      }
    }
    for (const adj of params.stockAdjustments) {
      if (adj.productId === productId) addDelta(adj.adjustmentDate, adj.signedQuantity);
    }

    const dates = Array.from(deltaByDate.keys())
      .filter((d) => d <= today)
      .sort((a, b) => a.localeCompare(b));

    if (dates.length === 0) {
      return { stockOutDays: 0, isCurrentlyOutOfStock: false };
    }

    let running = 0;
    let hasEverHadStock = false;
    let emptyStartDate: string | null = null;
    let lastCompletedStreakDays = 0;
    let lastCompletedStreakEnd: string | null = null;

    for (const d of dates) {
      const prevRunning = running;
      running += deltaByDate.get(d) ?? 0;
      if (running > 0) {
        hasEverHadStock = true;
        if (emptyStartDate !== null) {
          const streak = Math.max(0, diffDaysYmd(emptyStartDate, d));
          if (streak >= 1) {
            lastCompletedStreakDays = streak;
            lastCompletedStreakEnd = d;
          }
          emptyStartDate = null;
        }
      } else if (hasEverHadStock && prevRunning > 0 && running <= 0) {
        emptyStartDate = d;
      }
    }

    if (currentStock <= 0 && hasEverHadStock) {
      const streak = emptyStartDate ? Math.max(0, diffDaysYmd(emptyStartDate, today)) : 0;
      return { stockOutDays: streak, isCurrentlyOutOfStock: true };
    }

    const ninetyDaysAgo = addDaysYmd(today, -89);
    if (
      lastCompletedStreakDays >= 1 &&
      lastCompletedStreakEnd &&
      lastCompletedStreakEnd >= ninetyDaysAgo
    ) {
      return { stockOutDays: lastCompletedStreakDays, isCurrentlyOutOfStock: false };
    }

    return { stockOutDays: 0, isCurrentlyOutOfStock: false };
  };

  // Group real purchase batches per product (chronological oldest -> newest)
  const batchesByProdChrono = new Map<string, InventoryBatch[]>();
  for (const b of params.batches) {
    if (b.purchaseId.startsWith('ADJ:')) continue;
    const list = batchesByProdChrono.get(b.productId) ?? [];
    list.push(b);
    batchesByProdChrono.set(b.productId, list);
  }
  for (const list of batchesByProdChrono.values()) {
    list.sort((a, b) =>
      a.purchaseDate !== b.purchaseDate
        ? a.purchaseDate.localeCompare(b.purchaseDate)
        : a.createdAt.localeCompare(b.createdAt)
    );
  }

  const reorderSuggestions: ProductReorderSuggestion[] = [];
  const costTrends: ProductCostTrendRow[] = [];

  for (const product of params.products) {
    const prodBatches = batchesByProdChrono.get(product.id) ?? [];
    const currentStock = stockByProd.get(product.id) ?? 0;
    const unitsInTransit = unitsInTransitByProd.get(product.id) ?? 0;
    const effectiveStock = currentStock + unitsInTransit;

    const firstSaleDate = firstSaleDateByProd.get(product.id);
    const salesHistoryDays = firstSaleDate
      ? Math.max(0, diffDaysYmd(firstSaleDate, today)) + 1
      : 0;
    const hasEnoughSalesHistory = salesHistoryDays >= 14;
    const windowDays = Math.min(Math.max(1, salesHistoryDays), 30);
    const windowStart = addDaysYmd(today, -(windowDays - 1));
    const recent30dUnitsSold = hasEnoughSalesHistory
      ? netUnitsSoldEntries
          .filter((e) => e.productId === product.id && e.date >= windowStart && e.date <= today)
          .reduce((acc, e) => acc + e.qty, 0)
      : 0;
    const avgDailySales30d =
      hasEnoughSalesHistory && windowDays > 0 ? recent30dUnitsSold / windowDays : 0;
    const daysOfStockLeft =
      hasEnoughSalesHistory && avgDailySales30d > 0
        ? Math.round(effectiveStock / avgDailySales30d)
        : null;

    // Distinct sources in batch history (fallback to product.defaultSourceType)
    const lastBatchBySource = new Map<PurchaseSourceType, InventoryBatch>();
    for (const b of prodBatches) {
      const parentPur = purchaseById.get(b.purchaseId);
      const src: PurchaseSourceType = parentPur
        ? getPurchaseSourceType(parentPur)
        : (product.defaultSourceType ?? 'local');
      lastBatchBySource.set(src, b); // prodBatches is oldest->newest, so last overwrite is newest batch for that source
    }

    const sourcesForProduct: PurchaseSourceType[] =
      lastBatchBySource.size > 0
        ? Array.from(lastBatchBySource.keys())
        : [product.defaultSourceType ?? 'local'];

    const dueSoonCutoff = addDaysYmd(today, 7);
    const sourceOptions: ProductSourceReorderOption[] = sourcesForProduct.map((src) => {
      const ltInfo = leadTimesBySource[src];
      const srcBatch = lastBatchBySource.get(src);
      const lastLandedCostPerUnit = srcBatch?.landedCostPerUnit ?? 0;

      let reorderDate: string | null = null;
      let isReorderOverdue = false;
      let isReorderDueSoon = false;
      let rawSuggestedQty = 0;
      let suggestedQty = 0;
      let wasCappedBySafeToReinvest = false;

      if (hasEnoughSalesHistory && avgDailySales30d > 0 && daysOfStockLeft !== null) {
        const deltaDays = daysOfStockLeft - ltInfo.leadTimeDays - ltInfo.safetyBufferDays;
        reorderDate = addDaysYmd(today, deltaDays);
        isReorderOverdue = reorderDate <= today;
        isReorderDueSoon = reorderDate <= dueSoonCutoff;

        rawSuggestedQty = Math.max(
          0,
          Math.round(
            avgDailySales30d * (ltInfo.leadTimeDays + 30) - currentStock - unitsInTransit
          )
        );
        if (rawSuggestedQty > 0 && lastLandedCostPerUnit > 0) {
          const maxAffordable = Math.floor(Math.max(0, safeToReinvest) / lastLandedCostPerUnit);
          suggestedQty = Math.min(rawSuggestedQty, maxAffordable);
          wasCappedBySafeToReinvest = suggestedQty < rawSuggestedQty;
        } else {
          suggestedQty = rawSuggestedQty;
        }
      }

      return {
        sourceType: src,
        sourceLabel: ltInfo.label,
        leadTimeDays: ltInfo.leadTimeDays,
        safetyBufferDays: ltInfo.safetyBufferDays,
        leadTimeIsDefault: ltInfo.isDefault,
        lastBatchDate: srcBatch?.purchaseDate ?? null,
        lastLandedCostPerUnit,
        reorderDate,
        isReorderOverdue,
        isReorderDueSoon,
        rawSuggestedQty,
        suggestedQty,
        wasCappedBySafeToReinvest,
        estimatedCost: suggestedQty * lastLandedCostPerUnit,
      };
    });

    // Order source options putting product.defaultSourceType first if present
    const preferredSrc = product.defaultSourceType ?? 'local';
    sourceOptions.sort((a, b) => {
      if (a.sourceType === preferredSrc && b.sourceType !== preferredSrc) return -1;
      if (b.sourceType === preferredSrc && a.sourceType !== preferredSrc) return 1;
      return a.lastLandedCostPerUnit - b.lastLandedCostPerUnit;
    });

    let multiSourceComparison: ProductSourceCostComparison | null = null;
    if (sourceOptions.length >= 2) {
      const sortedByCost = [...sourceOptions].sort(
        (a, b) => a.lastLandedCostPerUnit - b.lastLandedCostPerUnit
      );
      const cheapest = sortedByCost[0];
      const mostExpensive = sortedByCost[sortedByCost.length - 1];
      const diff = mostExpensive.lastLandedCostPerUnit - cheapest.lastLandedCostPerUnit;
      multiSourceComparison = {
        cheapestSourceType: cheapest.sourceType,
        cheapestSourceLabel: cheapest.sourceLabel,
        cheapestLandedCost: cheapest.lastLandedCostPerUnit,
        mostExpensiveSourceType: mostExpensive.sourceType,
        mostExpensiveSourceLabel: mostExpensive.sourceLabel,
        mostExpensiveLandedCost: mostExpensive.lastLandedCostPerUnit,
        costDifferencePerUnit: diff,
        summaryLabel:
          diff > 0
            ? `Estimate: ${cheapest.sourceLabel} is KSh ${diff.toLocaleString('en-KE')}/unit lower landed cost than ${mostExpensive.sourceLabel} (last batch from each)`
            : `Estimate: Both sources had the same last-batch landed cost (KSh ${cheapest.lastLandedCostPerUnit.toLocaleString('en-KE')}/unit)`,
      };
    }

    const { stockOutDays, isCurrentlyOutOfStock } = computeProductStockOutInfo(
      product.id,
      currentStock
    );
    const stockOutAlertText =
      stockOutDays >= 1
        ? `Stock-out: ${product.name} was empty for ${stockOutDays} ${stockOutDays === 1 ? 'day' : 'days'}`
        : null;

    const primaryOption =
      sourceOptions.find((o) => o.sourceType === preferredSrc) ?? sourceOptions[0];
    const primaryReorderAlertText =
      primaryOption && primaryOption.reorderDate && primaryOption.isReorderDueSoon
        ? `Order ${product.name} by ${formatNairobiDate(primaryOption.reorderDate)} or you may run out before the next shipment arrives`
        : null;

    reorderSuggestions.push({
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      currentStock,
      unitsInTransit,
      effectiveStock,
      salesHistoryDays,
      hasEnoughSalesHistory,
      recent30dUnitsSold,
      avgDailySales30d,
      daysOfStockLeft,
      stockOutDays,
      isCurrentlyOutOfStock,
      stockOutAlertText,
      primarySourceType: primaryOption?.sourceType ?? preferredSrc,
      primaryReorderAlertText,
      sourceOptions,
      multiSourceComparison,
    });

    // Cost Trend (last 5 batches chronologically)
    if (prodBatches.length > 0) {
      const startIndex = Math.max(0, prodBatches.length - 5);
      const last5 = prodBatches.slice(startIndex);
      const points: BatchCostTrendPoint[] = last5.map((batch, idx) => {
        const globalIdx = startIndex + idx;
        const prevBatch = globalIdx > 0 ? prodBatches[globalIdx - 1] : null;
        const diffFromPrev = prevBatch
          ? batch.landedCostPerUnit - prevBatch.landedCostPerUnit
          : null;
        const pctChangeFromPrev =
          prevBatch && prevBatch.landedCostPerUnit > 0
            ? Math.round(
                ((batch.landedCostPerUnit - prevBatch.landedCostPerUnit) /
                  prevBatch.landedCostPerUnit) *
                  1000
              ) / 10
            : null;
        const parentPur = purchaseById.get(batch.purchaseId);
        const src: PurchaseSourceType = parentPur
          ? getPurchaseSourceType(parentPur)
          : (product.defaultSourceType ?? 'local');

        return {
          batchId: batch.id,
          purchaseDate: batch.purchaseDate,
          sourceType: src,
          sourceLabel: getPurchaseSourceLabel(src),
          initialQty: batch.initialQty,
          landedCostPerUnit: batch.landedCostPerUnit,
          pctChangeFromPrev,
          diffFromPrev,
        };
      });

      const firstInWindow = points[0];
      const latestPoint = points[points.length - 1];
      const overallPctChangeAcrossWindow =
        points.length >= 2 && firstInWindow.landedCostPerUnit > 0
          ? Math.round(
              ((latestPoint.landedCostPerUnit - firstInWindow.landedCostPerUnit) /
                firstInWindow.landedCostPerUnit) *
                1000
            ) / 10
          : null;

      let direction: CostTrendDirection = 'single';
      if (points.length >= 2) {
        if ((latestPoint.diffFromPrev ?? 0) > 0) direction = 'rising';
        else if ((latestPoint.diffFromPrev ?? 0) < 0) direction = 'falling';
        else direction = 'steady';
      }

      costTrends.push({
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        batches: points,
        latestLandedCost: latestPoint.landedCostPerUnit,
        latestPctChangeFromPrev: latestPoint.pctChangeFromPrev,
        overallPctChangeAcrossWindow,
        direction,
      });
    }
  }

  reorderSuggestions.sort((a, b) => {
    const aDue = a.primaryReorderAlertText ? 1 : 0;
    const bDue = b.primaryReorderAlertText ? 1 : 0;
    if (aDue !== bDue) return bDue - aDue;
    const aOut = a.isCurrentlyOutOfStock ? 1 : 0;
    const bOut = b.isCurrentlyOutOfStock ? 1 : 0;
    if (aOut !== bOut) return bOut - aOut;
    if (a.daysOfStockLeft !== null && b.daysOfStockLeft !== null) {
      return a.daysOfStockLeft - b.daysOfStockLeft;
    }
    if (a.daysOfStockLeft !== null) return -1;
    if (b.daysOfStockLeft !== null) return 1;
    return b.recent30dUnitsSold - a.recent30dUnitsSold;
  });

  costTrends.sort((a, b) => {
    const aHasChange = Math.abs(a.latestPctChangeFromPrev ?? 0);
    const bHasChange = Math.abs(b.latestPctChangeFromPrev ?? 0);
    return bHasChange - aHasChange || b.batches.length - a.batches.length;
  });

  // --------------------------------------------------------------------------
  // 8. RULE-BASED INSIGHTS PANEL (PLAIN-LANGUAGE ALERTS)
  // --------------------------------------------------------------------------
  const candidateAlerts: Array<PerformanceAlert & { priority: number }> = [];

  // Rule A: Cash below unpaid supplier balances
  if (unpaidSupplierBalances > 0 && cashOnHand < unpaidSupplierBalances) {
    candidateAlerts.push({
      id: 'alert-cash-shortfall',
      severity: 'critical',
      priority: 100,
      title: 'Cash on hand is below unpaid supplier bills',
      message: `You have KSh ${Math.max(0, cashOnHand).toLocaleString('en-KE')} in cash, while unpaid supplier balances total KSh ${unpaidSupplierBalances.toLocaleString('en-KE')}. Focus on collecting customer balances before buying new stock.`,
      actionLabel: 'Review supplier bills',
      targetTab: 'expenses',
    });
  }

  // Rule B: Current month losing money
  if (monthlyProfitLoss.hasData && currentMonthNetProfit < 0) {
    candidateAlerts.push({
      id: 'alert-month-loss',
      severity: 'critical',
      priority: 90,
      title: 'Business is making a loss this month',
      message: `So far this month, expenses and stock costs exceed gross profit by KSh ${Math.abs(currentMonthNetProfit).toLocaleString('en-KE')}. Check operating expenses and product margins.`,
      actionLabel: 'Open P&L report',
      targetTab: 'reports',
    });
  }

  // Rule B2: Overdue purchase orders (7+ days past expected arrival)
  const overdueOrders = params.purchases.filter((pur) => isPurchaseOverdue(pur, today).isOverdue);
  if (overdueOrders.length > 0) {
    candidateAlerts.push({
      id: 'alert-overdue-orders',
      severity: 'warning',
      priority: 87,
      title: `${overdueOrders.length} purchase order${overdueOrders.length === 1 ? '' : 's'} overdue by 7+ days`,
      message:
        'Check expected arrival dates and either mark arrived orders into stock or update/cancel delayed orders.',
      actionLabel: 'Review orders',
      targetTab: 'orders',
    });
  }

  // Rule R1: Reorder date alert ("Order [product] by [date] or you may run out before the next shipment arrives")
  for (const sug of reorderSuggestions) {
    if (!sug.primaryReorderAlertText) continue;
    const primaryOpt =
      sug.sourceOptions.find((o) => o.sourceType === sug.primarySourceType) ??
      sug.sourceOptions[0];
    candidateAlerts.push({
      id: `alert-reorder-${sug.productId}`,
      severity: primaryOpt?.isReorderOverdue ? 'critical' : 'warning',
      priority: primaryOpt?.isReorderOverdue ? 89 : 84,
      title: sug.primaryReorderAlertText,
      message: `Suggestion: ~${sug.daysOfStockLeft ?? 0} days of stock left (${sug.currentStock} on hand + ${sug.unitsInTransit} in transit) against a ${primaryOpt?.leadTimeDays ?? 2}-day lead time + ${primaryOpt?.safetyBufferDays ?? 3}-day buffer.`,
      actionLabel: 'Buy stock',
      targetTab: 'orders',
      productId: sug.productId,
    });
  }

  // Rule R2: Stock-out duration alert ("Stock-out: [product] was empty for X days")
  for (const sug of reorderSuggestions) {
    if (!sug.stockOutAlertText) continue;
    candidateAlerts.push({
      id: `alert-stockout-${sug.productId}`,
      severity: sug.isCurrentlyOutOfStock ? 'critical' : 'info',
      priority: sug.isCurrentlyOutOfStock ? 86 : 72,
      title: sug.stockOutAlertText,
      message: sug.isCurrentlyOutOfStock
        ? `${sug.productName} currently has 0 units on hand. Restock to avoid losing sales.`
        : `${sug.productName} ran out recently before new stock arrived.`,
      actionLabel: 'Check inventory',
      targetTab: 'inventory',
    });
  }

  // Rule C: Low stock on fast seller (if not already covered by a reorder alert)
  const urgentFastSeller = stockVelocity.find(
    (v) =>
      v.status === 'fast_mover' &&
      !candidateAlerts.some((a) => a.id === `alert-reorder-${v.productId}`) &&
      (v.currentStock <= v.minStockAlert ||
        (v.daysOfStockRemaining !== null && v.daysOfStockRemaining <= 7))
  );
  if (urgentFastSeller) {
    candidateAlerts.push({
      id: 'alert-fast-low-stock',
      severity: 'warning',
      priority: 82,
      title: `${urgentFastSeller.productName} is selling fast and running low`,
      message: `Only ${urgentFastSeller.currentStock} unit${urgentFastSeller.currentStock === 1 ? '' : 's'} left at ${urgentFastSeller.unitsPerWeek} units/week${
        urgentFastSeller.daysOfStockRemaining !== null
          ? ` (~${urgentFastSeller.daysOfStockRemaining} day${urgentFastSeller.daysOfStockRemaining === 1 ? '' : 's'} of stock)`
          : ''
      }.`,
      actionLabel: 'Check inventory',
      targetTab: 'inventory',
    });
  }

  // Rule D: Product sold below landed cost or sharply below target margin
  const underpriced = topEarners.find((r) => r.grossProfit < 0);
  if (underpriced) {
    candidateAlerts.push({
      id: 'alert-below-cost',
      severity: 'critical',
      priority: 88,
      title: `${underpriced.productName} lost money on sales`,
      message: `Sales of ${underpriced.productName} brought in KSh ${underpriced.revenue.toLocaleString('en-KE')} against KSh ${underpriced.cogs.toLocaleString('en-KE')} stock cost (loss of KSh ${Math.abs(underpriced.grossProfit).toLocaleString('en-KE')}).`,
      actionLabel: 'Check pricing',
      targetTab: 'pricing',
    });
  } else {
    const belowTargetMarginProd = params.products.find((prod) => {
      const perf = topEarners.find((e) => e.productId === prod.id);
      if (!perf || perf.unitsSold === 0) return false;
      const targetMargin = computeMarginPct(100 + prod.targetMarkupPct, 100);
      return perf.marginPct < targetMargin - 10;
    });
    if (belowTargetMarginProd) {
      const perf = topEarners.find((e) => e.productId === belowTargetMarginProd.id)!;
      const targetMargin = computeMarginPct(100 + belowTargetMarginProd.targetMarkupPct, 100);
      candidateAlerts.push({
        id: 'alert-below-target-margin',
        severity: 'warning',
        priority: 70,
        title: `${belowTargetMarginProd.name} margin is below target`,
        message: `Actual gross margin is ${perf.marginPct}% vs your ${targetMargin}% target (${belowTargetMarginProd.targetMarkupPct}% markup). Discounts or higher shipping costs may be squeezing profit.`,
        actionLabel: 'Open pricing calculator',
        targetTab: 'pricing',
      });
    }
  }

  // Rule E: High share of capital tied up in dead or slow stock
  if (capitalTiedUp.slowAndDeadCost > 0 && capitalTiedUp.slowAndDeadPct >= 20) {
    candidateAlerts.push({
      id: 'alert-slow-dead-stock',
      severity: 'warning',
      priority: 75,
      title: `${capitalTiedUp.slowAndDeadPct}% of stock money is sitting in slow or dead items`,
      message: `KSh ${capitalTiedUp.slowAndDeadCost.toLocaleString('en-KE')} is tied up in stock that has not sold for ${slowMoverDays}+ days. Consider discounting to free cash.`,
      actionLabel: 'View inventory',
      targetTab: 'inventory',
    });
  }

  // Rule F: Owner capital setup prompt if missing while activity exists
  if (totalInvestedCapital === 0 && (params.purchases.length > 0 || params.sales.length > 0)) {
    candidateAlerts.push({
      id: 'alert-missing-capital',
      severity: 'info',
      priority: 60,
      title: 'Add how much capital you invested',
      message:
        'Record the cash you put into starting or topping up the business so Cash on Hand, Safe to Reinvest, and Recovery tracking are accurate.',
      actionLabel: 'Open Settings',
      targetTab: 'settings',
    });
  }

  const alerts: PerformanceAlert[] = candidateAlerts
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 8)
    .map(({ priority: _p, ...rest }) => rest);

  return {
    range: params.range,
    today,
    slowMoverDays,
    deadStockDays,
    importSafetyBufferDays,
    localSafetyBufferDays,
    topEarners,
    topEarnersInsight,
    stockVelocity,
    capitalTiedUp,
    investmentRecovery,
    monthlyProfitLoss,
    safeToReinvest: safeToReinvestSummary,
    leadTimesBySource,
    reorderSuggestions,
    costTrends,
    alerts,
  };
}
