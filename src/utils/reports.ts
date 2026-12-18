import type {
  CustomerReturn,
  EntryKind,
  ExpenseCategory,
  ExpenseEntry,
  InventoryBatch,
  Product,
  Sale,
  SalePayment,
  SalePaymentMethod,
  StockAdjustment,
  StockPurchase,
  SupplierPayment,
} from '../types/business';
import { getPurchaseEffectiveStockDate, isPurchaseStockArrived } from './accounting';
import { isDateInRange, type ResolvedDateRange } from './dashboard';
import { getNairobiTodayDate } from './format';
import { computeMarginPct, computeSuggestedPrice } from './money';
import { buildProductReconciliation, getReturnableStateForSale, getSaleNetMetrics } from './reconciliation';

function addDaysYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function getMondayOfWeekYmd(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const day = dt.getUTCDay();
  return addDaysYmd(ymd, day === 0 ? -6 : 1 - day);
}

// ============================================================================
// A. PROFIT AND LOSS REPORT
// ============================================================================

export interface ProfitAndLossReport {
  range: ResolvedDateRange;
  salesRevenue: number;
  cogs: number;
  grossProfit: number;
  grossMarginPct: number;
  operatingExpensesByCategory: Array<{ categoryName: string; count: number; amount: number }>;
  operatingExpensesTotal: number;
  netOperatingProfit: number;
  otherIncomeByCategory: Array<{ categoryName: string; count: number; amount: number }>;
  otherIncomeTotal: number;
  otherExpensesByCategory: Array<{ categoryName: string; count: number; amount: number }>;
  otherExpensesTotal: number;
  inventoryWriteOffs: number;
  netProfit: number;
}

export function computeProfitAndLossReport(params: {
  range: ResolvedDateRange;
  sales: Sale[];
  customerReturns: CustomerReturn[];
  expenses: ExpenseEntry[];
  expenseCategories: ExpenseCategory[];
  stockAdjustments: StockAdjustment[];
}): ProfitAndLossReport {
  const { startDate, endDate } = params.range;
  const catNameById = new Map(params.expenseCategories.map((c) => [c.id, c.name]));

  let salesRevenue = 0;
  let cogs = 0;
  for (const s of params.sales) {
    if (s.status !== 'active') continue;
    if (!isDateInRange(s.saleDate, startDate, endDate)) continue;
    const net = getSaleNetMetrics(s, params.customerReturns);
    salesRevenue += net.netRevenue;
    cogs += net.netCogs;
  }
  const grossProfit = salesRevenue - cogs;
  const grossMarginPct = computeMarginPct(salesRevenue, cogs);

  const opMap = new Map<string, { count: number; amount: number }>();
  const oiMap = new Map<string, { count: number; amount: number }>();
  const oeMap = new Map<string, { count: number; amount: number }>();

  let operatingExpensesTotal = 0;
  let otherIncomeTotal = 0;
  let otherExpensesTotal = 0;

  for (const exp of params.expenses) {
    if (exp.status !== 'active') continue;
    if (!isDateInRange(exp.date, startDate, endDate)) continue;
    const catName = catNameById.get(exp.categoryId) ?? exp.categoryName;
    if (exp.entryKind === 'operating_expense') {
      operatingExpensesTotal += exp.amount;
      const cur = opMap.get(catName) ?? { count: 0, amount: 0 };
      cur.count += 1;
      cur.amount += exp.amount;
      opMap.set(catName, cur);
    } else if (exp.entryKind === 'other_income') {
      otherIncomeTotal += exp.amount;
      const cur = oiMap.get(catName) ?? { count: 0, amount: 0 };
      cur.count += 1;
      cur.amount += exp.amount;
      oiMap.set(catName, cur);
    } else if (exp.entryKind === 'other_expense') {
      otherExpensesTotal += exp.amount;
      const cur = oeMap.get(catName) ?? { count: 0, amount: 0 };
      cur.count += 1;
      cur.amount += exp.amount;
      oeMap.set(catName, cur);
    }
  }

  const inventoryWriteOffs = params.stockAdjustments
    .filter((a) => a.isLoss && isDateInRange(a.adjustmentDate, startDate, endDate))
    .reduce((acc, a) => acc + a.totalCost, 0);

  const netOperatingProfit = grossProfit - operatingExpensesTotal;
  const netProfit =
    netOperatingProfit + otherIncomeTotal - otherExpensesTotal - inventoryWriteOffs;

  const sortCat = (m: Map<string, { count: number; amount: number }>) =>
    Array.from(m.entries())
      .map(([categoryName, v]) => ({ categoryName, count: v.count, amount: v.amount }))
      .sort((a, b) => b.amount - a.amount);

  return {
    range: params.range,
    salesRevenue,
    cogs,
    grossProfit,
    grossMarginPct,
    operatingExpensesByCategory: sortCat(opMap),
    operatingExpensesTotal,
    netOperatingProfit,
    otherIncomeByCategory: sortCat(oiMap),
    otherIncomeTotal,
    otherExpensesByCategory: sortCat(oeMap),
    otherExpensesTotal,
    inventoryWriteOffs,
    netProfit,
  };
}

// ============================================================================
// B. CASH FLOW REPORT
// ============================================================================

export interface CashFlowEvent {
  date: string;
  reference: string;
  type: string;
  description: string;
  method: string;
  direction: 'in' | 'out';
  amount: number;
}

export interface CashFlowReport {
  range: ResolvedDateRange;
  openingCashBalance: number;
  customerPaymentsReceived: number;
  otherIncomeReceived: number;
  moneyReceived: number;
  operatingExpensesSpent: number;
  otherExpensesSpent: number;
  supplierPaymentsSpent: number;
  customerCashRefundsOut: number;
  moneySpent: number;
  netCashFlow: number;
  closingCashBalance: number;
  byMethod: Array<{ method: string; moneyIn: number; moneyOut: number; net: number }>;
  events: CashFlowEvent[];
}

export function computeCashFlowReport(params: {
  range: ResolvedDateRange;
  sales: Sale[];
  salePayments: SalePayment[];
  customerReturns: CustomerReturn[];
  expenses: ExpenseEntry[];
  supplierPayments: SupplierPayment[];
}): CashFlowReport {
  const { startDate, endDate } = params.range;
  const activeSaleIds = new Set(params.sales.filter((s) => s.status === 'active').map((s) => s.id));

  let openingCashBalance = 0;
  let customerPaymentsReceived = 0;
  let otherIncomeReceived = 0;
  let operatingExpensesSpent = 0;
  let otherExpensesSpent = 0;
  let supplierPaymentsSpent = 0;
  let customerCashRefundsOut = 0;

  const methodMap = new Map<string, { moneyIn: number; moneyOut: number }>();
  const addMethod = (method: string, dir: 'in' | 'out', amount: number) => {
    const cur = methodMap.get(method) ?? { moneyIn: 0, moneyOut: 0 };
    if (dir === 'in') cur.moneyIn += amount;
    else cur.moneyOut += amount;
    methodMap.set(method, cur);
  };

  const events: CashFlowEvent[] = [];

  for (const p of params.salePayments) {
    if (!activeSaleIds.has(p.saleId)) continue;
    const d = p.paidAt.slice(0, 10);
    if (startDate && d < startDate) {
      openingCashBalance += p.amount;
      continue;
    }
    if (!isDateInRange(d, startDate, endDate)) continue;
    customerPaymentsReceived += p.amount;
    addMethod(p.paymentMethod, 'in', p.amount);
    events.push({
      date: d,
      reference: p.saleRef,
      type: p.isInitial ? 'Sale Payment' : 'Balance Collection',
      description: p.note || `Customer payment (${p.saleRef})`,
      method: p.paymentMethod,
      direction: 'in',
      amount: p.amount,
    });
  }

  for (const r of params.customerReturns) {
    if (r.cashRefundOut <= 0) continue;
    if (startDate && r.returnDate < startDate) {
      openingCashBalance -= r.cashRefundOut;
      continue;
    }
    if (!isDateInRange(r.returnDate, startDate, endDate)) continue;
    customerCashRefundsOut += r.cashRefundOut;
    addMethod(r.refundMethod, 'out', r.cashRefundOut);
    events.push({
      date: r.returnDate,
      reference: r.returnRef,
      type: 'Customer Refund',
      description: `Cash refund on ${r.saleRef}`,
      method: r.refundMethod,
      direction: 'out',
      amount: r.cashRefundOut,
    });
  }

  for (const exp of params.expenses) {
    if (exp.status !== 'active') continue;
    if (startDate && exp.date < startDate) {
      openingCashBalance += exp.entryKind === 'other_income' ? exp.amount : -exp.amount;
      continue;
    }
    if (!isDateInRange(exp.date, startDate, endDate)) continue;
    if (exp.entryKind === 'other_income') {
      otherIncomeReceived += exp.amount;
      addMethod(exp.paymentMethod, 'in', exp.amount);
      events.push({
        date: exp.date,
        reference: exp.entryRef,
        type: 'Other Income',
        description: exp.description,
        method: exp.paymentMethod,
        direction: 'in',
        amount: exp.amount,
      });
    } else if (exp.entryKind === 'operating_expense') {
      operatingExpensesSpent += exp.amount;
      addMethod(exp.paymentMethod, 'out', exp.amount);
      events.push({
        date: exp.date,
        reference: exp.entryRef,
        type: 'Operating Expense',
        description: exp.description,
        method: exp.paymentMethod,
        direction: 'out',
        amount: exp.amount,
      });
    } else {
      otherExpensesSpent += exp.amount;
      addMethod(exp.paymentMethod, 'out', exp.amount);
      events.push({
        date: exp.date,
        reference: exp.entryRef,
        type: 'Other Expense',
        description: exp.description,
        method: exp.paymentMethod,
        direction: 'out',
        amount: exp.amount,
      });
    }
  }

  for (const sp of params.supplierPayments) {
    if (startDate && sp.paymentDate < startDate) {
      openingCashBalance -= sp.amount;
      continue;
    }
    if (!isDateInRange(sp.paymentDate, startDate, endDate)) continue;
    supplierPaymentsSpent += sp.amount;
    addMethod(sp.paymentMethod, 'out', sp.amount);
    events.push({
      date: sp.paymentDate,
      reference: sp.paymentRef,
      type: 'Supplier Payment',
      description: `Paid ${sp.supplierName || 'Supplier'}${sp.supplierReference ? ` (${sp.supplierReference})` : ''}`,
      method: sp.paymentMethod,
      direction: 'out',
      amount: sp.amount,
    });
  }

  const moneyReceived = customerPaymentsReceived + otherIncomeReceived;
  const moneySpent =
    operatingExpensesSpent +
    otherExpensesSpent +
    supplierPaymentsSpent +
    customerCashRefundsOut;
  const netCashFlow = moneyReceived - moneySpent;
  const closingCashBalance = openingCashBalance + netCashFlow;

  events.sort((a, b) => b.date.localeCompare(a.date));

  const byMethod = Array.from(methodMap.entries())
    .map(([method, v]) => ({
      method,
      moneyIn: v.moneyIn,
      moneyOut: v.moneyOut,
      net: v.moneyIn - v.moneyOut,
    }))
    .sort((a, b) => b.moneyIn + b.moneyOut - (a.moneyIn + a.moneyOut));

  return {
    range: params.range,
    openingCashBalance,
    customerPaymentsReceived,
    otherIncomeReceived,
    moneyReceived,
    operatingExpensesSpent,
    otherExpensesSpent,
    supplierPaymentsSpent,
    customerCashRefundsOut,
    moneySpent,
    netCashFlow,
    closingCashBalance,
    byMethod,
    events,
  };
}

// ============================================================================
// C. SALES REPORT
// ============================================================================

export interface SalesTimeRow {
  period: string;
  salesCount: number;
  units: number;
  revenue: number;
  cogs: number;
  grossProfit: number;
}

export interface SalesReport {
  range: ResolvedDateRange;
  salesCount: number;
  totalUnitsSold: number;
  netRevenue: number;
  netCogs: number;
  grossProfit: number;
  marginPct: number;
  outstandingBalances: number;
  daily: SalesTimeRow[];
  weekly: SalesTimeRow[];
  monthly: SalesTimeRow[];
  byProduct: Array<{
    productId: string;
    sku: string;
    productName: string;
    unitsSold: number;
    revenue: number;
    cogs: number;
    grossProfit: number;
    marginPct: number;
  }>;
  byPaymentMethod: Array<{
    method: SalePaymentMethod;
    salesCount: number;
    revenue: number;
    grossProfit: number;
    outstanding: number;
  }>;
}

export function computeSalesReport(params: {
  range: ResolvedDateRange;
  sales: Sale[];
  customerReturns: CustomerReturn[];
}): SalesReport {
  const { startDate, endDate } = params.range;
  const activeSales = params.sales.filter(
    (s) => s.status === 'active' && isDateInRange(s.saleDate, startDate, endDate)
  );

  let totalUnitsSold = 0;
  let netRevenue = 0;
  let netCogs = 0;
  let outstandingBalances = 0;

  const dailyMap = new Map<string, SalesTimeRow>();
  const weeklyMap = new Map<string, SalesTimeRow>();
  const monthlyMap = new Map<string, SalesTimeRow>();
  const productMap = new Map<
    string,
    {
      productId: string;
      sku: string;
      productName: string;
      unitsSold: number;
      revenue: number;
      cogs: number;
    }
  >();
  const methodMap = new Map<
    SalePaymentMethod,
    { salesCount: number; revenue: number; grossProfit: number; outstanding: number }
  >();

  const bumpTime = (
    map: Map<string, SalesTimeRow>,
    key: string,
    units: number,
    rev: number,
    cogs: number
  ) => {
    const cur = map.get(key) ?? {
      period: key,
      salesCount: 0,
      units: 0,
      revenue: 0,
      cogs: 0,
      grossProfit: 0,
    };
    cur.salesCount += 1;
    cur.units += units;
    cur.revenue += rev;
    cur.cogs += cogs;
    cur.grossProfit = cur.revenue - cur.cogs;
    map.set(key, cur);
  };

  for (const sale of activeSales) {
    const net = getSaleNetMetrics(sale, params.customerReturns);
    const { returnedQtyByProduct } = getReturnableStateForSale(sale, params.customerReturns);
    const discountFactor = sale.subtotal > 0 ? sale.revenue / sale.subtotal : 1;

    let saleNetUnits = 0;
    for (const item of sale.items) {
      const retQty = returnedQtyByProduct.get(item.productId) ?? 0;
      const qty = Math.max(0, item.quantity - retQty);
      if (qty <= 0) continue;
      saleNetUnits += qty;

      const avgUnitCogs = item.quantity > 0 ? item.lineCogs / item.quantity : 0;
      const lineNetCogs = Math.round(avgUnitCogs * qty);
      const lineNetRev = Math.round(qty * item.sellingPricePerUnit * discountFactor);

      const p = productMap.get(item.productId) ?? {
        productId: item.productId,
        sku: item.sku,
        productName: item.productName,
        unitsSold: 0,
        revenue: 0,
        cogs: 0,
      };
      p.unitsSold += qty;
      p.revenue += lineNetRev;
      p.cogs += lineNetCogs;
      productMap.set(item.productId, p);
    }

    totalUnitsSold += saleNetUnits;
    netRevenue += net.netRevenue;
    netCogs += net.netCogs;
    outstandingBalances += net.netOutstandingBalance;

    bumpTime(dailyMap, sale.saleDate, saleNetUnits, net.netRevenue, net.netCogs);
    bumpTime(
      weeklyMap,
      `Wk ${getMondayOfWeekYmd(sale.saleDate)}`,
      saleNetUnits,
      net.netRevenue,
      net.netCogs
    );
    bumpTime(monthlyMap, sale.saleDate.slice(0, 7), saleNetUnits, net.netRevenue, net.netCogs);

    const m = methodMap.get(sale.paymentMethod) ?? {
      salesCount: 0,
      revenue: 0,
      grossProfit: 0,
      outstanding: 0,
    };
    m.salesCount += 1;
    m.revenue += net.netRevenue;
    m.grossProfit += net.netGrossProfit;
    m.outstanding += net.netOutstandingBalance;
    methodMap.set(sale.paymentMethod, m);
  }

  const grossProfit = netRevenue - netCogs;

  return {
    range: params.range,
    salesCount: activeSales.length,
    totalUnitsSold,
    netRevenue,
    netCogs,
    grossProfit,
    marginPct: computeMarginPct(netRevenue, netCogs),
    outstandingBalances,
    daily: Array.from(dailyMap.values()).sort((a, b) => b.period.localeCompare(a.period)),
    weekly: Array.from(weeklyMap.values()).sort((a, b) => b.period.localeCompare(a.period)),
    monthly: Array.from(monthlyMap.values()).sort((a, b) => b.period.localeCompare(a.period)),
    byProduct: Array.from(productMap.values())
      .map((p) => ({
        ...p,
        grossProfit: p.revenue - p.cogs,
        marginPct: computeMarginPct(p.revenue, p.cogs),
      }))
      .sort((a, b) => b.revenue - a.revenue),
    byPaymentMethod: Array.from(methodMap.entries())
      .map(([method, v]) => ({ method, ...v }))
      .sort((a, b) => b.revenue - a.revenue),
  };
}

// ============================================================================
// D. EXPENSES REPORT
// ============================================================================

export interface ExpensesReport {
  range: ResolvedDateRange;
  operatingExpensesTotal: number;
  otherExpensesTotal: number;
  otherIncomeTotal: number;
  totalCashOut: number;
  activeCount: number;
  byCategory: Array<{
    categoryName: string;
    entryKind: EntryKind;
    count: number;
    amount: number;
    sharePct: number;
  }>;
  byMonth: Array<{
    month: string;
    operatingExpenses: number;
    otherExpenses: number;
    otherIncome: number;
  }>;
  largestExpenses: Array<{
    entryRef: string;
    date: string;
    description: string;
    categoryName: string;
    entryKind: EntryKind;
    paymentMethod: SalePaymentMethod;
    recipient: string;
    amount: number;
  }>;
}

export function computeExpensesReport(params: {
  range: ResolvedDateRange;
  expenses: ExpenseEntry[];
  expenseCategories: ExpenseCategory[];
}): ExpensesReport {
  const { startDate, endDate } = params.range;
  const catMap = new Map(params.expenseCategories.map((c) => [c.id, c.name]));

  const activeInRange = params.expenses.filter(
    (e) => e.status === 'active' && isDateInRange(e.date, startDate, endDate)
  );

  let operatingExpensesTotal = 0;
  let otherExpensesTotal = 0;
  let otherIncomeTotal = 0;

  const categoryTotals = new Map<
    string,
    { categoryName: string; entryKind: EntryKind; count: number; amount: number }
  >();
  const monthTotals = new Map<
    string,
    { month: string; operatingExpenses: number; otherExpenses: number; otherIncome: number }
  >();

  for (const exp of activeInRange) {
    const catName = catMap.get(exp.categoryId) ?? exp.categoryName;
    if (exp.entryKind === 'operating_expense') operatingExpensesTotal += exp.amount;
    else if (exp.entryKind === 'other_expense') otherExpensesTotal += exp.amount;
    else otherIncomeTotal += exp.amount;

    const catKey = `${exp.entryKind}::${catName}`;
    const c = categoryTotals.get(catKey) ?? {
      categoryName: catName,
      entryKind: exp.entryKind,
      count: 0,
      amount: 0,
    };
    c.count += 1;
    c.amount += exp.amount;
    categoryTotals.set(catKey, c);

    const ym = exp.date.slice(0, 7);
    const m = monthTotals.get(ym) ?? {
      month: ym,
      operatingExpenses: 0,
      otherExpenses: 0,
      otherIncome: 0,
    };
    if (exp.entryKind === 'operating_expense') m.operatingExpenses += exp.amount;
    else if (exp.entryKind === 'other_expense') m.otherExpenses += exp.amount;
    else m.otherIncome += exp.amount;
    monthTotals.set(ym, m);
  }

  const totalCashOut = operatingExpensesTotal + otherExpensesTotal;

  const byCategory = Array.from(categoryTotals.values())
    .map((c) => ({
      ...c,
      sharePct:
        c.entryKind !== 'other_income' && totalCashOut > 0
          ? Math.round((c.amount / totalCashOut) * 1000) / 10
          : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const byMonth = Array.from(monthTotals.values()).sort((a, b) =>
    b.month.localeCompare(a.month)
  );

  const largestExpenses = activeInRange
    .filter((e) => e.entryKind !== 'other_income')
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 20)
    .map((e) => ({
      entryRef: e.entryRef,
      date: e.date,
      description: e.description,
      categoryName: catMap.get(e.categoryId) ?? e.categoryName,
      entryKind: e.entryKind,
      paymentMethod: e.paymentMethod,
      recipient: e.recipient,
      amount: e.amount,
    }));

  return {
    range: params.range,
    operatingExpensesTotal,
    otherExpensesTotal,
    otherIncomeTotal,
    totalCashOut,
    activeCount: activeInRange.length,
    byCategory,
    byMonth,
    largestExpenses,
  };
}

// ============================================================================
// E. INVENTORY REPORT
// ============================================================================

export interface InventoryReport {
  range: ResolvedDateRange;
  totalProducts: number;
  totalUnits: number;
  totalCostValue: number;
  totalSellingValue: number;
  lowStockCount: number;
  outOfStockCount: number;
  slowMovingCount: number;
  items: Array<{
    productId: string;
    sku: string;
    productName: string;
    category: string;
    supplier: string;
    openingQty: number;
    purchasedQty: number;
    returnedQty: number;
    netSoldQty: number;
    soldQty: number;
    damagedLostQty: number;
    otherAdjustmentNetQty: number;
    currentStock: number;
    minStockAlert: number;
    status: 'In stock' | 'Low stock' | 'Out of stock';
    costValue: number;
    sellingValue: number;
  }>;
  periodMovements: Array<{
    productId: string;
    sku: string;
    productName: string;
    purchasedIn: number;
    returnedIn: number;
    soldOut: number;
    damagedLostOut: number;
    otherNet: number;
    netChange: number;
  }>;
  slowMoving: Array<{
    productId: string;
    sku: string;
    productName: string;
    currentStock: number;
    costValue: number;
    unitsSoldInPeriod: number;
    lastSoldDate: string | null;
  }>;
  outOfStock: Array<{
    productId: string;
    sku: string;
    productName: string;
    supplier: string;
    minStockAlert: number;
    lastPurchaseDate: string | null;
  }>;
}

export function computeInventoryReport(params: {
  range: ResolvedDateRange;
  products: Product[];
  purchases: StockPurchase[];
  batches: InventoryBatch[];
  sales: Sale[];
  customerReturns: CustomerReturn[];
  stockAdjustments: StockAdjustment[];
  todayOverride?: string;
}): InventoryReport {
  const { startDate, endDate } = params.range;
  const recs = buildProductReconciliation(
    params.products,
    params.purchases,
    params.batches,
    params.sales,
    params.customerReturns,
    params.stockAdjustments
  );

  const activeSales = params.sales.filter((s) => s.status === 'active');

  // Track last purchase date & last sale date per product (arrived/received purchases only)
  const lastPurchaseByProd = new Map<string, string>();
  for (const pur of params.purchases) {
    if (!isPurchaseStockArrived(pur)) continue;
    const stockDate = getPurchaseEffectiveStockDate(pur);
    for (const item of pur.items) {
      const prev = lastPurchaseByProd.get(item.productId);
      if (!prev || stockDate > prev) lastPurchaseByProd.set(item.productId, stockDate);
    }
  }

  const lastSaleByProd = new Map<string, string>();
  for (const sale of activeSales) {
    for (const item of sale.items) {
      const prev = lastSaleByProd.get(item.productId);
      if (!prev || sale.saleDate > prev) lastSaleByProd.set(item.productId, sale.saleDate);
    }
  }

  // Movement in selected period
  const movMap = new Map<
    string,
    {
      purchasedIn: number;
      returnedIn: number;
      soldOut: number;
      damagedLostOut: number;
      otherNet: number;
    }
  >();
  const ensureMov = (productId: string) => {
    let m = movMap.get(productId);
    if (!m) {
      m = { purchasedIn: 0, returnedIn: 0, soldOut: 0, damagedLostOut: 0, otherNet: 0 };
      movMap.set(productId, m);
    }
    return m;
  };

  for (const pur of params.purchases) {
    if (!isPurchaseStockArrived(pur)) continue;
    const stockDate = getPurchaseEffectiveStockDate(pur);
    if (!isDateInRange(stockDate, startDate, endDate)) continue;
    for (const item of pur.items) {
      ensureMov(item.productId).purchasedIn += item.quantity;
    }
  }
  for (const ret of params.customerReturns) {
    if (!isDateInRange(ret.returnDate, startDate, endDate)) continue;
    for (const item of ret.items) {
      ensureMov(item.productId).returnedIn += item.quantity;
    }
  }
  for (const sale of activeSales) {
    if (!isDateInRange(sale.saleDate, startDate, endDate)) continue;
    for (const item of sale.items) {
      ensureMov(item.productId).soldOut += item.quantity;
    }
  }
  for (const adj of params.stockAdjustments) {
    if (!isDateInRange(adj.adjustmentDate, startDate, endDate)) continue;
    const m = ensureMov(adj.productId);
    if (adj.adjustmentType === 'Damaged' || adj.adjustmentType === 'Lost') {
      m.damagedLostOut += adj.quantity;
    } else {
      m.otherNet += adj.signedQuantity;
    }
  }

  // Slow-moving check window: use selected range, or if all_time check last 30 days too
  const today = params.todayOverride || getNairobiTodayDate();
  const thirtyDaysAgo = addDaysYmd(today, -30);

  let totalUnits = 0;
  let totalCostValue = 0;
  let totalSellingValue = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;

  const items: InventoryReport['items'] = [];
  const periodMovements: InventoryReport['periodMovements'] = [];
  const slowMoving: InventoryReport['slowMoving'] = [];
  const outOfStock: InventoryReport['outOfStock'] = [];

  for (const row of recs) {
    const status: InventoryReport['items'][number]['status'] =
      row.batchStock === 0
        ? 'Out of stock'
        : row.batchStock <= row.product.minStockAlert
          ? 'Low stock'
          : 'In stock';

    totalUnits += row.batchStock;
    totalCostValue += row.stockValueAtCost;
    totalSellingValue += row.estimatedSellingValue;
    if (status === 'Out of stock') outOfStockCount += 1;
    else if (status === 'Low stock') lowStockCount += 1;

    items.push({
      productId: row.product.id,
      sku: row.product.sku,
      productName: row.product.name,
      category: row.product.category,
      supplier: row.product.supplier,
      openingQty: row.openingQty,
      purchasedQty: row.purchasedQty,
      returnedQty: row.returnedQty,
      netSoldQty: row.netSoldQty,
      soldQty: row.netSoldQty,
      damagedLostQty: row.damagedLostQty,
      otherAdjustmentNetQty: row.otherAdjustmentNetQty,
      currentStock: row.batchStock,
      minStockAlert: row.product.minStockAlert,
      status,
      costValue: row.stockValueAtCost,
      sellingValue: row.estimatedSellingValue,
    });

    const mov = ensureMov(row.product.id);
    periodMovements.push({
      productId: row.product.id,
      sku: row.product.sku,
      productName: row.product.name,
      purchasedIn: mov.purchasedIn,
      returnedIn: mov.returnedIn,
      soldOut: mov.soldOut,
      damagedLostOut: mov.damagedLostOut,
      otherNet: mov.otherNet,
      netChange:
        mov.purchasedIn + mov.returnedIn - mov.soldOut - mov.damagedLostOut + mov.otherNet,
    });

    if (row.batchStock === 0) {
      outOfStock.push({
        productId: row.product.id,
        sku: row.product.sku,
        productName: row.product.name,
        supplier: row.product.supplier,
        minStockAlert: row.product.minStockAlert,
        lastPurchaseDate: lastPurchaseByProd.get(row.product.id) ?? null,
      });
    } else {
      const lastSold = lastSaleByProd.get(row.product.id) ?? null;
      const netSoldInPeriod = Math.max(0, mov.soldOut - mov.returnedIn);
      const isSlow =
        startDate || endDate
          ? netSoldInPeriod === 0
          : lastSold === null || lastSold < thirtyDaysAgo;

      if (isSlow) {
        slowMoving.push({
          productId: row.product.id,
          sku: row.product.sku,
          productName: row.product.name,
          currentStock: row.batchStock,
          costValue: row.stockValueAtCost,
          unitsSoldInPeriod: netSoldInPeriod,
          lastSoldDate: lastSold,
        });
      }
    }
  }

  items.sort((a, b) => a.productName.localeCompare(b.productName));
  periodMovements.sort((a, b) => a.productName.localeCompare(b.productName));
  slowMoving.sort((a, b) => b.costValue - a.costValue);
  outOfStock.sort((a, b) => a.productName.localeCompare(b.productName));

  return {
    range: params.range,
    totalProducts: params.products.length,
    totalUnits,
    totalCostValue,
    totalSellingValue,
    lowStockCount,
    outOfStockCount,
    slowMovingCount: slowMoving.length,
    items,
    periodMovements,
    slowMoving,
    outOfStock,
  };
}

// ============================================================================
// F. PRODUCT PROFITABILITY REPORT
// ============================================================================

export interface ProductProfitabilityRow {
  productId: string;
  sku: string;
  productName: string;
  category: string;
  purchaseCostPerUnit: number;
  landedCostPerUnit: number;
  sellingPricePerUnit: number;
  unitsSold: number;
  revenue: number;
  cogs: number;
  grossProfit: number;
  marginPct: number;
}

export interface ProductProfitabilityReport {
  range: ResolvedDateRange;
  totalUnitsSold: number;
  totalRevenue: number;
  totalCogs: number;
  totalGrossProfit: number;
  overallMarginPct: number;
  rows: ProductProfitabilityRow[];
}

export function computeProductProfitabilityReport(params: {
  range: ResolvedDateRange;
  products: Product[];
  batches: InventoryBatch[];
  sales: Sale[];
  customerReturns: CustomerReturn[];
}): ProductProfitabilityReport {
  const { startDate, endDate } = params.range;
  const activeSales = params.sales.filter(
    (s) => s.status === 'active' && isDateInRange(s.saleDate, startDate, endDate)
  );

  // Batch cost reference per product (prefer active remaining batches, fallback to all batches)
  const batchCostStats = new Map<
    string,
    { purchaseSum: number; landedSum: number; qty: number }
  >();

  for (const b of params.batches) {
    if (b.remainingQty <= 0) continue;
    const cur = batchCostStats.get(b.productId) ?? { purchaseSum: 0, landedSum: 0, qty: 0 };
    cur.purchaseSum += b.remainingQty * b.unitPurchaseCost;
    cur.landedSum += b.remainingQty * b.landedCostPerUnit;
    cur.qty += b.remainingQty;
    batchCostStats.set(b.productId, cur);
  }
  for (const b of params.batches) {
    if (batchCostStats.has(b.productId) || b.initialQty <= 0) continue;
    const cur = batchCostStats.get(b.productId) ?? { purchaseSum: 0, landedSum: 0, qty: 0 };
    cur.purchaseSum += b.initialQty * b.unitPurchaseCost;
    cur.landedSum += b.initialQty * b.landedCostPerUnit;
    cur.qty += b.initialQty;
    batchCostStats.set(b.productId, cur);
  }

  const perfMap = new Map<string, { unitsSold: number; revenue: number; cogs: number }>();
  for (const sale of activeSales) {
    const { returnedQtyByProduct } = getReturnableStateForSale(sale, params.customerReturns);
    const discountFactor = sale.subtotal > 0 ? sale.revenue / sale.subtotal : 1;

    for (const item of sale.items) {
      const retQty = returnedQtyByProduct.get(item.productId) ?? 0;
      const qty = Math.max(0, item.quantity - retQty);
      if (qty <= 0) continue;

      const avgUnitCogs = item.quantity > 0 ? item.lineCogs / item.quantity : 0;
      const lineNetCogs = Math.round(avgUnitCogs * qty);
      const lineNetRev = Math.round(qty * item.sellingPricePerUnit * discountFactor);

      const cur = perfMap.get(item.productId) ?? { unitsSold: 0, revenue: 0, cogs: 0 };
      cur.unitsSold += qty;
      cur.revenue += lineNetRev;
      cur.cogs += lineNetCogs;
      perfMap.set(item.productId, cur);
    }
  }

  let totalUnitsSold = 0;
  let totalRevenue = 0;
  let totalCogs = 0;

  const rows: ProductProfitabilityRow[] = params.products.map((prod) => {
    const costStat = batchCostStats.get(prod.id);
    const purchaseCostPerUnit =
      costStat && costStat.qty > 0 ? Math.round(costStat.purchaseSum / costStat.qty) : 0;
    const landedCostPerUnit =
      costStat && costStat.qty > 0 ? Math.round(costStat.landedSum / costStat.qty) : 0;

    const perf = perfMap.get(prod.id) ?? { unitsSold: 0, revenue: 0, cogs: 0 };
    const sellingPricePerUnit =
      perf.unitsSold > 0
        ? Math.round(perf.revenue / perf.unitsSold)
        : landedCostPerUnit > 0
          ? computeSuggestedPrice(landedCostPerUnit, prod.targetMarkupPct)
          : 0;

    const grossProfit = perf.revenue - perf.cogs;
    const marginPct = computeMarginPct(perf.revenue, perf.cogs);

    totalUnitsSold += perf.unitsSold;
    totalRevenue += perf.revenue;
    totalCogs += perf.cogs;

    return {
      productId: prod.id,
      sku: prod.sku,
      productName: prod.name,
      category: prod.category,
      purchaseCostPerUnit,
      landedCostPerUnit,
      sellingPricePerUnit,
      unitsSold: perf.unitsSold,
      revenue: perf.revenue,
      cogs: perf.cogs,
      grossProfit,
      marginPct,
    };
  });

  rows.sort((a, b) => b.grossProfit - a.grossProfit || b.revenue - a.revenue);

  return {
    range: params.range,
    totalUnitsSold,
    totalRevenue,
    totalCogs,
    totalGrossProfit: totalRevenue - totalCogs,
    overallMarginPct: computeMarginPct(totalRevenue, totalCogs),
    rows,
  };
}
