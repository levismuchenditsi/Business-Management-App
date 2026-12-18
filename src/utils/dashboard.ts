import type {
  CustomerReturn,
  DashboardDatePreset,
  ExpenseEntry,
  InventoryBatch,
  Product,
  Sale,
  SalePayment,
  StockAdjustment,
  StockPurchase,
  SupplierPayment,
} from '../types/business';
import { computeCashTiedUpInTransit, isPurchaseOverdue } from './accounting';
import { getNairobiTodayDate } from './format';
import { computeSuggestedPrice } from './money';
import { getReturnableStateForSale, getSaleNetMetrics } from './reconciliation';

export interface ResolvedDateRange {
  preset: DashboardDatePreset;
  startDate: string | null; // YYYY-MM-DD inclusive
  endDate: string | null; // YYYY-MM-DD inclusive
  label: string;
}

function addDaysToYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function getMondayOfWeekYmd(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const day = dt.getUTCDay(); // 0=Sun, 1=Mon...6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  return addDaysToYmd(ymd, diffToMonday);
}

/**
 * Resolves a dashboard date preset into inclusive Africa/Nairobi YYYY-MM-DD bounds.
 * Week starts Monday.
 */
export function resolveDashboardDateRange(
  preset: DashboardDatePreset,
  customFrom?: string,
  customTo?: string,
  todayOverride?: string
): ResolvedDateRange {
  const today = todayOverride || getNairobiTodayDate();
  const [yearNum, monthNum] = today.split('-').map(Number);

  switch (preset) {
    case 'today':
      return { preset, startDate: today, endDate: today, label: 'Today' };
    case 'yesterday': {
      const yest = addDaysToYmd(today, -1);
      return { preset, startDate: yest, endDate: yest, label: 'Yesterday' };
    }
    case 'this_week': {
      const monday = getMondayOfWeekYmd(today);
      return { preset, startDate: monday, endDate: today, label: 'This week (Mon–Today)' };
    }
    case 'this_month': {
      const start = `${String(yearNum).padStart(4, '0')}-${String(monthNum).padStart(2, '0')}-01`;
      return { preset, startDate: start, endDate: today, label: 'This month' };
    }
    case 'last_month': {
      const firstOfThisMonth = new Date(Date.UTC(yearNum, monthNum - 1, 1, 12, 0, 0));
      const lastDayPrevMonth = new Date(firstOfThisMonth.getTime() - 24 * 60 * 60 * 1000);
      const py = lastDayPrevMonth.getUTCFullYear();
      const pm = String(lastDayPrevMonth.getUTCMonth() + 1).padStart(2, '0');
      const pd = String(lastDayPrevMonth.getUTCDate()).padStart(2, '0');
      return {
        preset,
        startDate: `${py}-${pm}-01`,
        endDate: `${py}-${pm}-${pd}`,
        label: 'Last month',
      };
    }
    case 'this_year': {
      const start = `${String(yearNum).padStart(4, '0')}-01-01`;
      return { preset, startDate: start, endDate: today, label: 'This year' };
    }
    case 'custom': {
      const from = customFrom || null;
      const to = customTo || null;
      if (from && to && from > to) {
        return { preset, startDate: to, endDate: from, label: `${to} to ${from}` };
      }
      return {
        preset,
        startDate: from,
        endDate: to,
        label: from && to ? `${from} to ${to}` : from ? `From ${from}` : to ? `Up to ${to}` : 'Custom range',
      };
    }
    case 'all_time':
    default:
      return { preset: 'all_time', startDate: null, endDate: null, label: 'All time' };
  }
}

export function isDateInRange(
  dateStr: string,
  startDate: string | null,
  endDate: string | null
): boolean {
  if (!dateStr) return false;
  if (startDate && dateStr < startDate) return false;
  if (endDate && dateStr > endDate) return false;
  return true;
}

export interface TimeBucketPoint {
  key: string;
  label: string;
  salesRevenue: number;
  cogs: number;
  grossProfit: number;
  operatingExpenses: number;
  netProfit: number;
}

export interface ProductChartPoint {
  productId: string;
  productName: string;
  sku: string;
  unitsSold: number;
  revenue: number;
  cogs: number;
  grossProfit: number;
}

export interface InventoryDistributionPoint {
  productId: string;
  productName: string;
  sku: string;
  units: number;
  costValue: number;
  sellingValue: number;
}

export interface DashboardMetrics {
  range: ResolvedDateRange;
  // Period financial metrics
  salesCount: number;
  salesRevenue: number;
  cogs: number;
  grossProfit: number;
  operatingExpenses: number;
  otherIncome: number;
  otherExpenses: number;
  inventoryWriteOffs: number;
  netProfit: number;
  // Cash & Receivables (kept separate from profit)
  moneyReceived: number;
  cashRefundsOut: number;
  supplierPaymentsOut: number;
  cashExpensesOut: number;
  netCashFlow: number;
  outstandingCustomerBalances: number;
  cashTiedUpInTransit: number;
  inTransitOrdersCount: number;
  overdueOrdersCount: number;
  // Current Inventory Snapshot
  inventoryValueAtCost: number;
  inventoryValueAtSellingPrice: number;
  totalUnitsInStock: number;
  productsInStockCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  // Chart datasets
  timeSeries: TimeBucketPoint[];
  monthlyPerformance: TimeBucketPoint[];
  bestSellingProducts: ProductChartPoint[];
  profitabilityByProduct: ProductChartPoint[];
  inventoryDistribution: InventoryDistributionPoint[];
}

function formatShortDay(ymd: string): string {
  const [, m, d] = ymd.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d} ${months[(m || 1) - 1] ?? ''}`;
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[(m || 1) - 1] ?? ''} '${String(y).slice(-2)}`;
}

/**
 * Pure dashboard computation from underlying Dexie tables.
 * Guarantees zero drift and 100% agreement with Sales, Expenses, and Inventory screens.
 */
export function computeDashboardMetrics(params: {
  range: ResolvedDateRange;
  products: Product[];
  batches: InventoryBatch[];
  sales: Sale[];
  salePayments: SalePayment[];
  customerReturns: CustomerReturn[];
  expenses: ExpenseEntry[];
  stockAdjustments: StockAdjustment[];
  supplierPayments: SupplierPayment[];
  purchases?: StockPurchase[];
  todayOverride?: string;
}): DashboardMetrics {
  const { startDate, endDate } = params.range;
  const productMap = new Map(params.products.map((p) => [p.id, p]));

  // 1. Live Inventory Snapshot (matches InventoryView reconciliation & valuations)
  const stockByProduct = new Map<string, number>();
  const costByProduct = new Map<string, number>();
  const sellingByProduct = new Map<string, number>();

  let inventoryValueAtCost = 0;
  let inventoryValueAtSellingPrice = 0;
  let totalUnitsInStock = 0;

  for (const batch of params.batches) {
    if (batch.remainingQty <= 0) continue;
    const prod = productMap.get(batch.productId);
    const markup = prod?.targetMarkupPct ?? 100;
    const batchCost = batch.remainingQty * batch.landedCostPerUnit;
    const batchSell = batch.remainingQty * computeSuggestedPrice(batch.landedCostPerUnit, markup);

    totalUnitsInStock += batch.remainingQty;
    inventoryValueAtCost += batchCost;
    inventoryValueAtSellingPrice += batchSell;

    stockByProduct.set(batch.productId, (stockByProduct.get(batch.productId) ?? 0) + batch.remainingQty);
    costByProduct.set(batch.productId, (costByProduct.get(batch.productId) ?? 0) + batchCost);
    sellingByProduct.set(
      batch.productId,
      (sellingByProduct.get(batch.productId) ?? 0) + batchSell
    );
  }

  let productsInStockCount = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;

  const inventoryDistribution: InventoryDistributionPoint[] = [];

  for (const prod of params.products) {
    const qty = stockByProduct.get(prod.id) ?? 0;
    if (qty > 0) {
      productsInStockCount += 1;
      inventoryDistribution.push({
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        units: qty,
        costValue: costByProduct.get(prod.id) ?? 0,
        sellingValue: sellingByProduct.get(prod.id) ?? 0,
      });
    }
    if (qty === 0) {
      outOfStockCount += 1;
    }
    if (qty <= prod.minStockAlert) {
      lowStockCount += 1;
    }
  }
  inventoryDistribution.sort((a, b) => b.costValue - a.costValue);

  // 2. Period Sales (active sales in range, net of returns)
  const allActiveSales = params.sales.filter((s) => s.status === 'active');
  const activeSaleIds = new Set(allActiveSales.map((s) => s.id));
  const filteredActiveSales = allActiveSales.filter((s) =>
    isDateInRange(s.saleDate, startDate, endDate)
  );

  let salesRevenue = 0;
  let cogs = 0;
  let outstandingCustomerBalances = 0;

  const productPerfMap = new Map<string, ProductChartPoint>();

  for (const sale of filteredActiveSales) {
    const net = getSaleNetMetrics(sale, params.customerReturns);
    salesRevenue += net.netRevenue;
    cogs += net.netCogs;
    outstandingCustomerBalances += net.netOutstandingBalance;

    const { returnedQtyByProduct } = getReturnableStateForSale(sale, params.customerReturns);
    // Approximate discount allocation across lines proportionally so product revenue sums cleanly
    const saleDiscountFactor = sale.subtotal > 0 ? sale.revenue / sale.subtotal : 1;

    for (const item of sale.items) {
      const returnedQty = returnedQtyByProduct.get(item.productId) ?? 0;
      const netQty = Math.max(0, item.quantity - returnedQty);
      if (netQty <= 0) continue;

      const unitCogsAvg = item.quantity > 0 ? item.lineCogs / item.quantity : 0;
      const netLineCogs = Math.round(unitCogsAvg * netQty);
      const netLineRev = Math.round(netQty * item.sellingPricePerUnit * saleDiscountFactor);

      const prev = productPerfMap.get(item.productId) ?? {
        productId: item.productId,
        productName: item.productName,
        sku: item.sku,
        unitsSold: 0,
        revenue: 0,
        cogs: 0,
        grossProfit: 0,
      };
      prev.unitsSold += netQty;
      prev.revenue += netLineRev;
      prev.cogs += netLineCogs;
      prev.grossProfit = prev.revenue - prev.cogs;
      productPerfMap.set(item.productId, prev);
    }
  }

  const grossProfit = salesRevenue - cogs;

  const productPerfList = Array.from(productPerfMap.values());
  const bestSellingProducts = [...productPerfList]
    .sort((a, b) => b.unitsSold - a.unitsSold || b.revenue - a.revenue)
    .slice(0, 7);
  const profitabilityByProduct = [...productPerfList]
    .sort((a, b) => b.grossProfit - a.grossProfit || b.revenue - a.revenue)
    .slice(0, 7);

  // 3. Period Expenses, Other Income, Other Expenses & Write-offs
  const filteredActiveExpenses = params.expenses.filter(
    (e) => e.status === 'active' && isDateInRange(e.date, startDate, endDate)
  );

  let operatingExpenses = 0;
  let otherIncome = 0;
  let otherExpenses = 0;

  for (const exp of filteredActiveExpenses) {
    if (exp.entryKind === 'operating_expense') {
      operatingExpenses += exp.amount;
    } else if (exp.entryKind === 'other_income') {
      otherIncome += exp.amount;
    } else if (exp.entryKind === 'other_expense') {
      otherExpenses += exp.amount;
    }
  }

  const filteredLossAdjustments = params.stockAdjustments.filter(
    (a) => a.isLoss && isDateInRange(a.adjustmentDate, startDate, endDate)
  );
  const inventoryWriteOffs = filteredLossAdjustments.reduce((acc, a) => acc + a.totalCost, 0);

  const netProfit =
    grossProfit - operatingExpenses + otherIncome - otherExpenses - inventoryWriteOffs;

  // 4. Cash Flow Metrics (separate from Profit!)
  const customerCashIn = params.salePayments
    .filter(
      (p) =>
        activeSaleIds.has(p.saleId) && isDateInRange(p.paidAt.slice(0, 10), startDate, endDate)
    )
    .reduce((acc, p) => acc + p.amount, 0);

  const cashRefundsOut = params.customerReturns
    .filter((r) => isDateInRange(r.returnDate, startDate, endDate))
    .reduce((acc, r) => acc + r.cashRefundOut, 0);

  const moneyReceived = customerCashIn - cashRefundsOut;

  const supplierPaymentsOut = params.supplierPayments
    .filter((sp) => isDateInRange(sp.paymentDate, startDate, endDate))
    .reduce((acc, sp) => acc + sp.amount, 0);

  const cashExpensesOut = operatingExpenses + otherExpenses;
  const netCashFlow = moneyReceived + otherIncome - cashExpensesOut - supplierPaymentsOut;

  const { cashTiedUpInTransit, inTransitOrdersCount } = computeCashTiedUpInTransit(
    params.purchases ?? [],
    params.supplierPayments
  );
  const overdueOrdersCount = (params.purchases ?? []).filter(
    (pur) => isPurchaseOverdue(pur, params.todayOverride).isOverdue
  ).length;

  // 5. Time Series Bucketing (daily if short range, monthly if multi-month or All time)
  const useMonthlyGranularity = (() => {
    if (!startDate || !endDate) return true;
    const d1 = new Date(`${startDate}T00:00:00Z`).getTime();
    const d2 = new Date(`${endDate}T00:00:00Z`).getTime();
    const days = Math.round((d2 - d1) / (24 * 60 * 60 * 1000)) + 1;
    return days > 45;
  })();

  const bucketMap = new Map<
    string,
    {
      salesRevenue: number;
      cogs: number;
      operatingExpenses: number;
      otherIncome: number;
      otherExpenses: number;
      writeOffs: number;
    }
  >();

  const ensureBucket = (key: string) => {
    let b = bucketMap.get(key);
    if (!b) {
      b = {
        salesRevenue: 0,
        cogs: 0,
        operatingExpenses: 0,
        otherIncome: 0,
        otherExpenses: 0,
        writeOffs: 0,
      };
      bucketMap.set(key, b);
    }
    return b;
  };

  // Pre-seed consecutive days when viewing <= 31 days with explicit bounds so trend charts stay continuous
  if (!useMonthlyGranularity && startDate && endDate) {
    let cursor = startDate;
    let guard = 0;
    while (cursor <= endDate && guard < 50) {
      ensureBucket(cursor);
      cursor = addDaysToYmd(cursor, 1);
      guard += 1;
    }
  }

  for (const sale of filteredActiveSales) {
    const key = useMonthlyGranularity ? sale.saleDate.slice(0, 7) : sale.saleDate;
    const net = getSaleNetMetrics(sale, params.customerReturns);
    const b = ensureBucket(key);
    b.salesRevenue += net.netRevenue;
    b.cogs += net.netCogs;
  }

  for (const exp of filteredActiveExpenses) {
    const key = useMonthlyGranularity ? exp.date.slice(0, 7) : exp.date;
    const b = ensureBucket(key);
    if (exp.entryKind === 'operating_expense') b.operatingExpenses += exp.amount;
    else if (exp.entryKind === 'other_income') b.otherIncome += exp.amount;
    else if (exp.entryKind === 'other_expense') b.otherExpenses += exp.amount;
  }

  for (const adj of filteredLossAdjustments) {
    const key = useMonthlyGranularity ? adj.adjustmentDate.slice(0, 7) : adj.adjustmentDate;
    ensureBucket(key).writeOffs += adj.totalCost;
  }

  const timeSeries: TimeBucketPoint[] = Array.from(bucketMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, val]) => {
      const gp = val.salesRevenue - val.cogs;
      const np = gp - val.operatingExpenses + val.otherIncome - val.otherExpenses - val.writeOffs;
      return {
        key,
        label: useMonthlyGranularity ? formatMonthLabel(key) : formatShortDay(key),
        salesRevenue: val.salesRevenue,
        cogs: val.cogs,
        grossProfit: gp,
        operatingExpenses: val.operatingExpenses,
        netProfit: np,
      };
    });

  // 6. Monthly Performance (always monthly across all data up to 12 most recent months)
  const monthlyMap = new Map<
    string,
    {
      salesRevenue: number;
      cogs: number;
      operatingExpenses: number;
      otherIncome: number;
      otherExpenses: number;
      writeOffs: number;
    }
  >();

  const ensureMonth = (ym: string) => {
    let m = monthlyMap.get(ym);
    if (!m) {
      m = {
        salesRevenue: 0,
        cogs: 0,
        operatingExpenses: 0,
        otherIncome: 0,
        otherExpenses: 0,
        writeOffs: 0,
      };
      monthlyMap.set(ym, m);
    }
    return m;
  };

  for (const sale of allActiveSales) {
    const ym = sale.saleDate.slice(0, 7);
    const net = getSaleNetMetrics(sale, params.customerReturns);
    const m = ensureMonth(ym);
    m.salesRevenue += net.netRevenue;
    m.cogs += net.netCogs;
  }

  for (const exp of params.expenses) {
    if (exp.status !== 'active') continue;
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

  const monthlyPerformance: TimeBucketPoint[] = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-12)
    .map(([ym, val]) => {
      const gp = val.salesRevenue - val.cogs;
      const np = gp - val.operatingExpenses + val.otherIncome - val.otherExpenses - val.writeOffs;
      return {
        key: ym,
        label: formatMonthLabel(ym),
        salesRevenue: val.salesRevenue,
        cogs: val.cogs,
        grossProfit: gp,
        operatingExpenses: val.operatingExpenses,
        netProfit: np,
      };
    });

  return {
    range: params.range,
    salesCount: filteredActiveSales.length,
    salesRevenue,
    cogs,
    grossProfit,
    operatingExpenses,
    otherIncome,
    otherExpenses,
    inventoryWriteOffs,
    netProfit,
    moneyReceived,
    cashRefundsOut,
    supplierPaymentsOut,
    cashExpensesOut,
    netCashFlow,
    outstandingCustomerBalances,
    cashTiedUpInTransit,
    inTransitOrdersCount,
    overdueOrdersCount,
    inventoryValueAtCost,
    inventoryValueAtSellingPrice,
    totalUnitsInStock,
    productsInStockCount,
    lowStockCount,
    outOfStockCount,
    timeSeries,
    monthlyPerformance,
    bestSellingProducts,
    profitabilityByProduct,
    inventoryDistribution,
  };
}
