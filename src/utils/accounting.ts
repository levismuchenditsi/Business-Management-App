import type {
  CustomerReturn,
  ExpenseCategory,
  ExpenseEntry,
  ExpenseReversal,
  LedgerEntry,
  OwnerCapitalEntry,
  OwnerWithdrawalEntry,
  PaymentStatus,
  ProfitSummary,
  PurchaseOrderStatus,
  PurchaseSourceType,
  Sale,
  SalePayment,
  SaleReversal,
  StockAdjustment,
  StockPurchase,
  SupplierPayment,
} from '../types/business';
import { getNairobiTodayDate } from './format';
import { formatKsh } from './money';
import { getSaleNetMetrics } from './reconciliation';

export const DEFAULT_OPERATING_CATEGORY_NAMES = [
  'Transport',
  'Packaging',
  'Advertising',
  'Rent',
  'Electricity',
  'Internet',
  'Salaries',
  'Bank charges',
  'M-Pesa charges',
  'Delivery',
  'Office supplies',
  'Repairs',
  'Licences and permits',
  'Other',
] as const;

export const DEFAULT_OTHER_INCOME_CATEGORY_NAMES = [
  'Interest earned',
  'Commission income',
  'Asset disposal',
  'Other income',
] as const;

export const DEFAULT_OTHER_EXPENSE_CATEGORY_NAMES = [
  'Loan interest',
  'Fines and penalties',
  'Donations',
  'Other non-operating',
] as const;

export function getPurchaseSourceType(purchase: StockPurchase): PurchaseSourceType {
  if (
    purchase.sourceType === 'local' ||
    purchase.sourceType === 'import_sea' ||
    purchase.sourceType === 'import_air'
  ) {
    return purchase.sourceType;
  }
  return 'local';
}

export function getPurchaseSourceLabel(sourceType: PurchaseSourceType): string {
  switch (sourceType) {
    case 'import_sea':
      return 'Import — Sea';
    case 'import_air':
      return 'Import — Air';
    case 'local':
    default:
      return 'Local (KSh)';
  }
}

export function getPurchaseOrderStatus(purchase: StockPurchase): PurchaseOrderStatus {
  if (
    purchase.orderStatus === 'ordered' ||
    purchase.orderStatus === 'shipped' ||
    purchase.orderStatus === 'arrived' ||
    purchase.orderStatus === 'received' ||
    purchase.orderStatus === 'cancelled'
  ) {
    return purchase.orderStatus;
  }
  // Legacy purchases without orderStatus are already arrived in stock
  return 'arrived';
}

export function getPurchaseOrderStatusLabel(purchase: StockPurchase): string {
  const status = getPurchaseOrderStatus(purchase);
  switch (status) {
    case 'ordered':
      return 'Ordered';
    case 'shipped':
      return 'Shipped';
    case 'received':
      return 'Received';
    case 'arrived':
      return 'Arrived';
    case 'cancelled':
      return 'Cancelled';
  }
}

export function isPurchaseStockArrived(purchase: StockPurchase): boolean {
  const status = getPurchaseOrderStatus(purchase);
  return status === 'arrived' || status === 'received';
}

export function isPurchaseInTransit(purchase: StockPurchase): boolean {
  const status = getPurchaseOrderStatus(purchase);
  return status === 'ordered' || status === 'shipped';
}

export function getPurchaseEffectiveStockDate(purchase: StockPurchase): string {
  return purchase.arrivalDate || purchase.purchaseDate;
}

function diffYmdDays(fromYmd: string, toYmd: string): number {
  const [y1, m1, d1] = fromYmd.split('-').map(Number);
  const [y2, m2, d2] = toYmd.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1, 12, 0, 0);
  const t2 = Date.UTC(y2, m2 - 1, d2, 12, 0, 0);
  return Math.round((t2 - t1) / (24 * 60 * 60 * 1000));
}

export function isPurchaseOverdue(
  purchase: StockPurchase,
  todayOverride?: string
): { isOverdue: boolean; daysPastExpected: number } {
  if (!isPurchaseInTransit(purchase) || !purchase.expectedArrivalDate) {
    return { isOverdue: false, daysPastExpected: 0 };
  }
  const today = todayOverride || getNairobiTodayDate();
  const daysPastExpected = diffYmdDays(purchase.expectedArrivalDate, today);
  return {
    isOverdue: daysPastExpected >= 7,
    daysPastExpected,
  };
}

export function computeCashTiedUpInTransit(
  purchases: StockPurchase[],
  supplierPayments: SupplierPayment[]
): { cashTiedUpInTransit: number; inTransitOrdersCount: number; paidInTransitCount: number } {
  let cashTiedUpInTransit = 0;
  let inTransitOrdersCount = 0;
  let paidInTransitCount = 0;

  for (const pur of purchases) {
    if (!isPurchaseInTransit(pur)) continue;
    inTransitOrdersCount += 1;
    const summary = getPurchasePaymentSummary(pur, supplierPayments);
    if (summary.amountPaid > 0) {
      cashTiedUpInTransit += summary.amountPaid;
      paidInTransitCount += 1;
    }
  }

  return { cashTiedUpInTransit, inTransitOrdersCount, paidInTransitCount };
}

export function getPurchasePaymentSummary(
  purchase: StockPurchase,
  supplierPayments: SupplierPayment[]
): {
  totalAmount: number;
  amountPaid: number;
  outstandingBalance: number;
  paymentStatus: PaymentStatus;
  paymentsForPurchase: SupplierPayment[];
} {
  const totalAmount = purchase.totalLandedCost;
  const paymentsForPurchase = supplierPayments
    .filter((p) => p.purchaseId === purchase.id)
    .sort((a, b) => a.paidAt.localeCompare(b.paidAt));

  const loggedPaid = paymentsForPurchase.reduce((acc, p) => acc + p.amount, 0);

  let amountPaid = 0;
  if (typeof purchase.amountPaid === 'number') {
    amountPaid = Math.min(totalAmount, Math.max(0, purchase.amountPaid));
  } else if (purchase.paymentStatus === 'paid') {
    amountPaid = totalAmount;
  } else {
    amountPaid = Math.min(totalAmount, loggedPaid);
  }

  const orderStatus = getPurchaseOrderStatus(purchase);
  const outstandingBalance =
    orderStatus === 'cancelled' ? 0 : Math.max(0, totalAmount - amountPaid);
  const paymentStatus: PaymentStatus =
    orderStatus === 'cancelled'
      ? amountPaid > 0
        ? 'partial'
        : 'unpaid'
      : outstandingBalance === 0
        ? 'paid'
        : amountPaid > 0
          ? 'partial'
          : purchase.paymentStatus === 'partial'
            ? 'partial'
            : 'unpaid';

  return {
    totalAmount,
    amountPaid,
    outstandingBalance,
    paymentStatus,
    paymentsForPurchase,
  };
}

/**
 * Pure Net Profit computation adhering strictly to accounting rules:
 * - Inventory shipping & acquisition costs hit profit ONLY as COGS when stock is sold (never operating expenses).
 * - Operating expenses reduce net profit only.
 * - Net profit = gross profit - operating expenses + other income - other expenses - inventory write-offs.
 */
export function computeProfitSummary(params: {
  sales: Sale[];
  customerReturns: CustomerReturn[];
  expenses: ExpenseEntry[];
  stockAdjustments: StockAdjustment[];
}): ProfitSummary {
  const activeSales = params.sales.filter((s) => s.status === 'active');

  let netRevenue = 0;
  let netCogs = 0;

  for (const sale of activeSales) {
    const net = getSaleNetMetrics(sale, params.customerReturns);
    netRevenue += net.netRevenue;
    netCogs += net.netCogs;
  }

  const grossProfit = netRevenue - netCogs;

  let operatingExpenses = 0;
  let otherIncome = 0;
  let otherExpenses = 0;

  for (const exp of params.expenses) {
    if (exp.status !== 'active') continue;
    if (exp.entryKind === 'operating_expense') {
      operatingExpenses += exp.amount;
    } else if (exp.entryKind === 'other_income') {
      otherIncome += exp.amount;
    } else if (exp.entryKind === 'other_expense') {
      otherExpenses += exp.amount;
    }
  }

  const inventoryWriteOffs = params.stockAdjustments
    .filter((a) => a.isLoss)
    .reduce((acc, a) => acc + a.totalCost, 0);

  const netProfit =
    grossProfit - operatingExpenses + otherIncome - otherExpenses - inventoryWriteOffs;

  return {
    netRevenue,
    netCogs,
    grossProfit,
    operatingExpenses,
    otherIncome,
    otherExpenses,
    inventoryWriteOffs,
    netProfit,
  };
}

export function buildUnifiedLedger(params: {
  purchases: StockPurchase[];
  sales: Sale[];
  salePayments: SalePayment[];
  saleReversals: SaleReversal[];
  customerReturns: CustomerReturn[];
  stockAdjustments: StockAdjustment[];
  expenses: ExpenseEntry[];
  expenseReversals: ExpenseReversal[];
  expenseCategories: ExpenseCategory[];
  supplierPayments: SupplierPayment[];
  ownerCapital?: OwnerCapitalEntry[];
  ownerWithdrawals?: OwnerWithdrawalEntry[];
}): LedgerEntry[] {
  const categoryMap = new Map(params.expenseCategories.map((c) => [c.id, c.name]));
  const saleReversalByOriginalId = new Map(
    params.saleReversals.map((r) => [r.originalSaleId, r])
  );
  const saleReversalByReplacementId = new Map(
    params.saleReversals
      .filter((r) => Boolean(r.replacementSaleId))
      .map((r) => [r.replacementSaleId!, r])
  );
  const expenseReversalByOriginalId = new Map(
    params.expenseReversals.map((r) => [r.originalEntryId, r])
  );
  const expenseReversalByReplacementId = new Map(
    params.expenseReversals
      .filter((r) => Boolean(r.replacementEntryId))
      .map((r) => [r.replacementEntryId!, r])
  );

  const entries: LedgerEntry[] = [];

  // 1. Stock Purchases & Orders
  for (const pur of params.purchases) {
    const units = pur.items.reduce((acc, i) => acc + i.quantity, 0);
    const paySummary = getPurchasePaymentSummary(pur, params.supplierPayments);
    const sourceLabel = getPurchaseSourceLabel(getPurchaseSourceType(pur));
    const orderStatus = getPurchaseOrderStatus(pur);
    const orderStatusLabel = getPurchaseOrderStatusLabel(pur);
    const arrived = isPurchaseStockArrived(pur);
    const inTransit = isPurchaseInTransit(pur);

    entries.push({
      id: `ledger-pur-${pur.id}`,
      sourceId: pur.id,
      date: pur.purchaseDate,
      dateTime: `${pur.purchaseDate}T00:00:00+03:00` > pur.createdAt ? `${pur.purchaseDate}T00:00:00+03:00` : pur.createdAt,
      type: 'purchase',
      typeLabel:
        orderStatus === 'cancelled'
          ? 'Cancelled Purchase Order'
          : inTransit
            ? `Purchase Order (${orderStatusLabel})`
            : 'Stock Purchase',
      description: `${pur.supplierName || 'Supplier purchase'} (${units} unit${units === 1 ? '' : 's'})`,
      amount: pur.totalLandedCost,
      cashflowSign: 'neutral',
      category: inTransit ? 'Order In Transit' : 'Inventory Acquisition',
      reference: pur.supplierReference || `PUR-${pur.id.slice(0, 6).toUpperCase()}`,
      paymentMethod: `${sourceLabel} · ${paySummary.paymentStatus}`,
      partyName: pur.supplierName || 'Direct Supplier',
      status: orderStatus === 'cancelled' ? 'reversed' : 'active',
      notes: pur.notes,
      auditSummary: inTransit
        ? `In transit (${orderStatusLabel})${pur.expectedArrivalDate ? ` · Expected ${pur.expectedArrivalDate}` : ''}`
        : orderStatus === 'cancelled'
          ? 'Cancelled before arrival'
          : pur.arrivalDate && pur.arrivalDate !== pur.purchaseDate
            ? `Arrived ${pur.arrivalDate}`
            : undefined,
      auditTrail: [
        inTransit
          ? `Order in ${orderStatusLabel} status (${sourceLabel}). Stock and FIFO batches are created only when marked arrived. Any money paid upfront (${formatKsh(paySummary.amountPaid)}) counts as Cash tied up in transit.`
          : orderStatus === 'cancelled'
            ? `Order cancelled on ${pur.cancelledDate || pur.purchaseDate}. No stock batches created.`
            : `Goods cost ${formatKsh(pur.totalPurchaseCost)} + Shipping ${formatKsh(pur.shippingTotal)} + Other ${formatKsh(pur.otherCostsTotal)} capitalized into inventory batches (not operating expense).`,
      ],
      breakdown: [
        { label: 'Source & Status', value: `${sourceLabel} (${orderStatusLabel})` },
        { label: 'Order Date', value: pur.orderDate || pur.purchaseDate },
        ...(pur.expectedArrivalDate ? [{ label: 'Expected Arrival', value: pur.expectedArrivalDate }] : []),
        ...(arrived && pur.arrivalDate ? [{ label: 'Arrival Date', value: pur.arrivalDate }] : []),
        { label: 'Goods Cost', value: formatKsh(pur.totalPurchaseCost) },
        { label: 'Allocated Shipping', value: formatKsh(pur.shippingTotal) },
        { label: 'Allocated Other Costs', value: formatKsh(pur.otherCostsTotal) },
        { label: 'Total Landed Value', value: formatKsh(pur.totalLandedCost) },
        { label: 'Paid to Supplier', value: formatKsh(paySummary.amountPaid) },
        { label: 'Supplier Balance', value: formatKsh(paySummary.outstandingBalance) },
      ],
    });
  }

  // 2. Supplier Payments
  for (const sp of params.supplierPayments) {
    entries.push({
      id: `ledger-sp-${sp.id}`,
      sourceId: sp.id,
      date: sp.paymentDate,
      dateTime: sp.paidAt || sp.createdAt,
      type: 'supplier_payment',
      typeLabel: 'Supplier Payment',
      description: `Payment to ${sp.supplierName || 'Supplier'}${sp.isInitial ? ' (at purchase)' : ' (settlement)'}`,
      amount: sp.amount,
      cashflowSign: 'out',
      category: 'Supplier Settlement',
      reference: sp.paymentRef,
      paymentMethod: sp.paymentMethod,
      partyName: sp.supplierName,
      status: 'active',
      notes: sp.note,
      auditTrail: [
        `Settles supplier balance on purchase ${sp.supplierReference || sp.purchaseId.slice(0, 8)}. Does not add to operating expenses or COGS.`,
      ],
      breakdown: [
        { label: 'Payment Ref', value: sp.paymentRef },
        { label: 'Supplier', value: sp.supplierName || 'Supplier' },
        { label: 'Purchase Ref', value: sp.supplierReference || '—' },
        { label: 'Method', value: sp.paymentMethod },
        { label: 'Amount Paid', value: formatKsh(sp.amount) },
      ],
    });
  }

  // 3. Sales (active & reversed)
  for (const sale of params.sales) {
    const revOut = saleReversalByOriginalId.get(sale.id);
    const revIn = saleReversalByReplacementId.get(sale.id);
    const auditTrail: string[] = [];
    let auditSummary: string | undefined;

    if (revIn) {
      auditSummary = `Replaces ${revIn.originalSaleRef}`;
      auditTrail.push(`Created via edit reversal of ${revIn.originalSaleRef}: ${revIn.reason}`);
    }
    if (revOut) {
      auditSummary =
        revOut.reversalType === 'edit' && revOut.replacementSaleRef
          ? `Reversed → ${revOut.replacementSaleRef}`
          : 'Reversed (Deleted)';
      auditTrail.push(
        `Reversed on ${revOut.createdAt.slice(0, 10)}: ${revOut.reason}. Restored stock to FIFO batches.`
      );
    }

    const totalUnits = sale.items.reduce((acc, i) => acc + i.quantity, 0);
    entries.push({
      id: `ledger-sale-${sale.id}`,
      sourceId: sale.id,
      date: sale.saleDate,
      dateTime: sale.saleDateTime || sale.createdAt,
      type: 'sale',
      typeLabel: 'Sale',
      description: `${sale.customerName || 'Walk-in Customer'} (${totalUnits} unit${totalUnits === 1 ? '' : 's'})`,
      amount: sale.revenue,
      cashflowSign: sale.status === 'active' ? 'in' : 'neutral',
      category: 'Sales Revenue',
      reference: sale.saleRef,
      paymentMethod: sale.paymentMethod,
      partyName: sale.customerName || 'Walk-in Customer',
      status: sale.status,
      auditSummary,
      auditTrail,
      breakdown: [
        { label: 'Subtotal', value: formatKsh(sale.subtotal) },
        { label: 'Discount', value: formatKsh(sale.discount) },
        { label: 'Revenue', value: formatKsh(sale.revenue) },
        { label: 'FIFO COGS', value: formatKsh(sale.cogs) },
        { label: 'Gross Profit', value: formatKsh(sale.grossProfit) },
        { label: 'Paid / Balance', value: `${formatKsh(sale.amountPaid)} / ${formatKsh(sale.outstandingBalance)}` },
      ],
    });
  }

  // 4. Customer Payments
  for (const pay of params.salePayments) {
    entries.push({
      id: `ledger-cpay-${pay.id}`,
      sourceId: pay.id,
      date: pay.paidAt.slice(0, 10),
      dateTime: pay.paidAt || pay.createdAt,
      type: 'customer_payment',
      typeLabel: 'Customer Payment',
      description: `${pay.isInitial ? 'Initial sale payment' : 'Balance payment'} (${pay.saleRef})`,
      amount: pay.amount,
      cashflowSign: 'in',
      category: pay.isInitial ? 'Sale Receipt' : 'Receivable Collection',
      reference: pay.saleRef,
      paymentMethod: pay.paymentMethod,
      status: 'active',
      notes: pay.note,
      auditTrail: [
        pay.isInitial
          ? 'Collected at checkout.'
          : 'Balance collection — reduces customer balance without counting as new revenue.',
      ],
      breakdown: [
        { label: 'Sale Reference', value: pay.saleRef },
        { label: 'Payment Method', value: pay.paymentMethod },
        { label: 'Amount Collected', value: formatKsh(pay.amount) },
        { label: 'Type', value: pay.isInitial ? 'At sale' : 'Balance payment' },
      ],
    });
  }

  // 5. Customer Returns
  for (const ret of params.customerReturns) {
    const units = ret.items.reduce((acc, i) => acc + i.quantity, 0);
    entries.push({
      id: `ledger-ret-${ret.id}`,
      sourceId: ret.id,
      date: ret.returnDate,
      dateTime: ret.returnDateTime || ret.createdAt,
      type: 'customer_return',
      typeLabel: 'Customer Return',
      description: `Return on ${ret.saleRef} (${units} unit${units === 1 ? '' : 's'})`,
      amount: ret.refundAmount,
      cashflowSign: ret.cashRefundOut > 0 ? 'out' : 'neutral',
      category: 'Sales Return',
      reference: ret.returnRef,
      paymentMethod: ret.refundMethod,
      partyName: ret.customerName || 'Walk-in Customer',
      status: 'active',
      notes: ret.reason,
      auditTrail: [
        `Restored ${units} unit(s) to original FIFO batches (COGS -${formatKsh(ret.cogsReduced)}). Balance reduced ${formatKsh(ret.balanceReduced)}, cash out ${formatKsh(ret.cashRefundOut)}.`,
      ],
      breakdown: [
        { label: 'Original Sale', value: ret.saleRef },
        { label: 'Revenue Reduction', value: formatKsh(ret.refundAmount) },
        { label: 'COGS Restored', value: formatKsh(ret.cogsReduced) },
        { label: 'Unpaid Balance Reduced', value: formatKsh(ret.balanceReduced) },
        { label: 'Cash Refund Out', value: formatKsh(ret.cashRefundOut) },
      ],
    });
  }

  // 6. Expenses, Other Income & Other Expenses
  for (const exp of params.expenses) {
    const categoryLabel = categoryMap.get(exp.categoryId) ?? exp.categoryName;
    const revOut = expenseReversalByOriginalId.get(exp.id);
    const revIn = expenseReversalByReplacementId.get(exp.id);
    const auditTrail: string[] = [];
    let auditSummary: string | undefined;

    if (revIn) {
      auditSummary = `Replaces ${revIn.originalEntryRef}`;
      auditTrail.push(`Created via edit reversal of ${revIn.originalEntryRef}: ${revIn.reason}`);
    }
    if (revOut) {
      auditSummary =
        revOut.reversalType === 'edit' && revOut.replacementEntryRef
          ? `Reversed → ${revOut.replacementEntryRef}`
          : 'Reversed (Deleted)';
      auditTrail.push(`Reversed on ${revOut.createdAt.slice(0, 10)}: ${revOut.reason}`);
    }

    const typeLabel =
      exp.entryKind === 'operating_expense'
        ? 'Operating Expense'
        : exp.entryKind === 'other_income'
          ? 'Other Income'
          : 'Other Expense';

    entries.push({
      id: `ledger-exp-${exp.id}`,
      sourceId: exp.id,
      date: exp.date,
      dateTime: `${exp.date}T12:00:00+03:00` > exp.createdAt ? exp.createdAt : exp.createdAt,
      type: exp.entryKind,
      typeLabel,
      description: exp.description,
      amount: exp.amount,
      cashflowSign:
        exp.status !== 'active'
          ? 'neutral'
          : exp.entryKind === 'other_income'
            ? 'in'
            : 'out',
      category: categoryLabel,
      reference: exp.referenceNumber ? `${exp.entryRef} (${exp.referenceNumber})` : exp.entryRef,
      paymentMethod: exp.paymentMethod,
      partyName: exp.recipient,
      status: exp.status,
      notes: exp.notes,
      receiptPhotoDataUrl: exp.receiptPhotoDataUrl,
      auditSummary,
      auditTrail,
      breakdown: [
        { label: 'Entry Ref', value: exp.entryRef },
        { label: 'Type', value: typeLabel },
        { label: 'Category', value: categoryLabel },
        { label: 'Amount', value: formatKsh(exp.amount) },
        { label: 'Payment Method', value: exp.paymentMethod },
        { label: 'Recipient / Payer', value: exp.recipient || '—' },
        { label: 'Receipt / Ref No.', value: exp.referenceNumber || '—' },
      ],
    });
  }

  // 7. Stock Adjustments
  for (const adj of params.stockAdjustments) {
    entries.push({
      id: `ledger-adj-${adj.id}`,
      sourceId: adj.id,
      date: adj.adjustmentDate,
      dateTime: adj.createdAt,
      type: 'stock_adjustment',
      typeLabel: adj.isLoss ? `Stock Write-off (${adj.adjustmentType})` : 'Stock Adjustment',
      description: `${adj.productName} (${adj.signedQuantity > 0 ? `+${adj.signedQuantity}` : adj.signedQuantity} units)`,
      amount: adj.totalCost,
      cashflowSign: 'neutral',
      category: `${adj.adjustmentType} (${adj.direction === 'out' ? 'Out' : 'In'})`,
      reference: adj.adjustmentRef,
      status: 'active',
      notes: adj.reason,
      auditTrail: [
        adj.isLoss
          ? `FIFO write-off loss of ${formatKsh(adj.totalCost)} tracked separately from COGS.`
          : `Inventory quantity ${adj.direction === 'in' ? 'added' : 'removed'} at ${formatKsh(adj.totalCost)} cost.`,
      ],
      breakdown: [
        { label: 'Adjustment Ref', value: adj.adjustmentRef },
        { label: 'Product', value: `${adj.productName} (${adj.sku})` },
        { label: 'Type', value: adj.adjustmentType },
        {
          label: 'Quantity Change',
          value: `${adj.signedQuantity > 0 ? '+' : ''}${adj.signedQuantity} units`,
        },
        { label: 'FIFO Cost Value', value: formatKsh(adj.totalCost) },
      ],
    });
  }

  // 8. Owner Capital Investments (cash in, NEVER revenue)
  for (const cap of params.ownerCapital ?? []) {
    entries.push({
      id: `ledger-cap-${cap.id}`,
      sourceId: cap.id,
      date: cap.entryDate,
      dateTime: cap.createdAt || `${cap.entryDate}T08:00:00+03:00`,
      type: 'owner_capital',
      typeLabel: 'Owner Capital',
      description: cap.note || 'Owner capital investment',
      amount: cap.amount,
      cashflowSign: 'in',
      category: 'Owner Capital (Not Revenue)',
      reference: cap.entryRef,
      status: 'active',
      notes: cap.note,
      auditTrail: [
        `Owner put ${formatKsh(cap.amount)} into the business. Increases cash and invested capital, never counted as sales revenue or profit.`,
      ],
      breakdown: [
        { label: 'Reference', value: cap.entryRef },
        { label: 'Date', value: cap.entryDate },
        { label: 'Amount Put In', value: formatKsh(cap.amount) },
        { label: 'Accounting Effect', value: 'Increases cash & owner capital (not profit)' },
      ],
    });
  }

  // 9. Owner Withdrawals (cash out, NEVER an expense or profit deduction)
  for (const w of params.ownerWithdrawals ?? []) {
    entries.push({
      id: `ledger-wdr-${w.id}`,
      sourceId: w.id,
      date: w.entryDate,
      dateTime: w.createdAt || `${w.entryDate}T08:00:00+03:00`,
      type: 'owner_withdrawal',
      typeLabel: 'Owner Withdrawal',
      description: w.note || 'Owner withdrawal',
      amount: w.amount,
      cashflowSign: 'out',
      category: 'Owner Drawing (Not Expense)',
      reference: w.entryRef,
      status: 'active',
      notes: w.note,
      auditTrail: [
        `Owner withdrew ${formatKsh(w.amount)} from business cash. Reduces cash on hand only — never counted as an expense or profit deduction.`,
      ],
      breakdown: [
        { label: 'Reference', value: w.entryRef },
        { label: 'Date', value: w.entryDate },
        { label: 'Amount Withdrawn', value: formatKsh(w.amount) },
        { label: 'Accounting Effect', value: 'Reduces cash on hand only (not an expense)' },
      ],
    });
  }

  // Sort newest first by date, then dateTime
  entries.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return b.dateTime.localeCompare(a.dateTime);
  });

  return entries;
}
