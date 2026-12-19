import Dexie, { type Table } from 'dexie';
import type {
  AdjustmentDirection,
  AdjustmentType,
  AllocationMethod,
  AppSettings,
  BackupPayload,
  CustomerReturn,
  CustomerReturnLine,
  EntryKind,
  ExpenseCategory,
  ExpenseEntry,
  ExpenseReversal,
  InventoryBatch,
  OwnerCapitalEntry,
  OwnerWithdrawalEntry,
  PaymentStatus,
  PriceChangeReminder,
  Product,
  PurchaseOrderStatus,
  PurchaseSourceType,
  ReceivedOrderLineSummary,
  Sale,
  SaleBatchConsumption,
  SalePayment,
  SalePaymentMethod,
  SaleReversal,
  StockAdjustment,
  StockCount,
  StockCountItem,
  StockPurchase,
  SupplierPayment,
} from '../types/business';
import {
  allocatePurchaseCosts,
  computeMarginPct,
  parseWholeInt,
  parseWholeKsh,
  type PurchaseLineInput,
} from '../utils/money';
import {
  computeFifoSalePlan,
  computeSaleFinancials,
  detectPriceChangeRemindersAfterSale,
  sortBatchesFifo,
  type DraftSaleLineInput,
} from '../utils/fifo';
import {
  getReturnableStateForSale,
  getSaleNetMetrics,
  planBatchRestorationForReturnLine,
} from '../utils/reconciliation';
import {
  DEFAULT_OPERATING_CATEGORY_NAMES,
  DEFAULT_OTHER_EXPENSE_CATEGORY_NAMES,
  DEFAULT_OTHER_INCOME_CATEGORY_NAMES,
  getPurchaseOrderStatus,
  getPurchasePaymentSummary,
  getPurchaseSourceType,
  isPurchaseInTransit,
} from '../utils/accounting';
import { buildDemonstrationDataset } from '../utils/demoData';
import { extractDatePart, getNairobiTimestamp, getNairobiTodayDate } from '../utils/format';

class BusinessManagerDatabase extends Dexie {
  products!: Table<Product, string>;
  purchases!: Table<StockPurchase, string>;
  batches!: Table<InventoryBatch, string>;
  settings!: Table<AppSettings, string>;
  sales!: Table<Sale, string>;
  salePayments!: Table<SalePayment, string>;
  saleReversals!: Table<SaleReversal, string>;
  customerReturns!: Table<CustomerReturn, string>;
  stockAdjustments!: Table<StockAdjustment, string>;
  stockCounts!: Table<StockCount, string>;
  expenseCategories!: Table<ExpenseCategory, string>;
  expenses!: Table<ExpenseEntry, string>;
  expenseReversals!: Table<ExpenseReversal, string>;
  supplierPayments!: Table<SupplierPayment, string>;
  ownerCapital!: Table<OwnerCapitalEntry, string>;
  ownerWithdrawals!: Table<OwnerWithdrawalEntry, string>;
  priceChangeReminders!: Table<PriceChangeReminder, string>;

  constructor() {
    super('MyBusinessManagerDB');
    this.version(1).stores({
      products: 'id, name, sku, category, supplier, createdAt',
      purchases: 'id, purchaseDate, supplierReference, paymentStatus, createdAt',
      batches: 'id, purchaseId, productId, purchaseDate, remainingQty, createdAt',
      settings: 'id',
    });

    this.version(2).stores({
      products: 'id, name, sku, category, supplier, createdAt',
      purchases: 'id, purchaseDate, supplierReference, paymentStatus, createdAt',
      batches: 'id, purchaseId, productId, purchaseDate, remainingQty, createdAt',
      settings: 'id',
      sales: 'id, saleRef, saleDate, saleDateTime, paymentMethod, paymentStatus, status, createdAt',
      salePayments: 'id, saleId, paidAt, paymentMethod, createdAt',
      saleReversals: 'id, originalSaleId, reversalType, createdAt',
    });

    this.version(3).stores({
      products: 'id, name, sku, category, supplier, createdAt',
      purchases: 'id, purchaseDate, supplierReference, paymentStatus, createdAt',
      batches: 'id, purchaseId, productId, purchaseDate, remainingQty, createdAt',
      settings: 'id',
      sales: 'id, saleRef, saleDate, saleDateTime, paymentMethod, paymentStatus, status, createdAt',
      salePayments: 'id, saleId, paidAt, paymentMethod, createdAt',
      saleReversals: 'id, originalSaleId, reversalType, createdAt',
      customerReturns: 'id, returnRef, saleId, saleRef, returnDate, createdAt',
      stockAdjustments: 'id, adjustmentRef, productId, adjustmentType, adjustmentDate, createdAt',
      stockCounts: 'id, countRef, countDate, createdAt',
    });

    this.version(4).stores({
      products: 'id, name, sku, category, supplier, createdAt',
      purchases: 'id, purchaseDate, supplierReference, paymentStatus, createdAt',
      batches: 'id, purchaseId, productId, purchaseDate, remainingQty, createdAt',
      settings: 'id',
      sales: 'id, saleRef, saleDate, saleDateTime, paymentMethod, paymentStatus, status, createdAt',
      salePayments: 'id, saleId, paidAt, paymentMethod, createdAt',
      saleReversals: 'id, originalSaleId, reversalType, createdAt',
      customerReturns: 'id, returnRef, saleId, saleRef, returnDate, createdAt',
      stockAdjustments: 'id, adjustmentRef, productId, adjustmentType, adjustmentDate, createdAt',
      stockCounts: 'id, countRef, countDate, createdAt',
      expenseCategories: 'id, name, entryKind, isDefault, isArchived, createdAt',
      expenses: 'id, entryRef, entryKind, categoryId, date, paymentMethod, status, createdAt',
      expenseReversals: 'id, originalEntryId, reversalType, createdAt',
      supplierPayments: 'id, paymentRef, purchaseId, paymentDate, paymentMethod, createdAt',
    });

    this.version(5).stores({
      products: 'id, name, sku, category, supplier, createdAt',
      purchases: 'id, purchaseDate, supplierReference, paymentStatus, createdAt',
      batches: 'id, purchaseId, productId, purchaseDate, remainingQty, createdAt',
      settings: 'id',
      sales: 'id, saleRef, saleDate, saleDateTime, paymentMethod, paymentStatus, status, createdAt',
      salePayments: 'id, saleId, paidAt, paymentMethod, createdAt',
      saleReversals: 'id, originalSaleId, reversalType, createdAt',
      customerReturns: 'id, returnRef, saleId, saleRef, returnDate, createdAt',
      stockAdjustments: 'id, adjustmentRef, productId, adjustmentType, adjustmentDate, createdAt',
      stockCounts: 'id, countRef, countDate, createdAt',
      expenseCategories: 'id, name, entryKind, isDefault, isArchived, createdAt',
      expenses: 'id, entryRef, entryKind, categoryId, date, paymentMethod, status, createdAt',
      expenseReversals: 'id, originalEntryId, reversalType, createdAt',
      supplierPayments: 'id, paymentRef, purchaseId, paymentDate, paymentMethod, createdAt',
      ownerCapital: 'id, entryDate, isDemo, createdAt',
    });

    this.version(6)
      .stores({
        products: 'id, name, sku, category, supplier, createdAt',
        purchases:
          'id, purchaseDate, sourceType, orderStatus, expectedArrivalDate, supplierReference, paymentStatus, createdAt',
        batches: 'id, purchaseId, productId, purchaseDate, remainingQty, createdAt',
        settings: 'id',
        sales: 'id, saleRef, saleDate, saleDateTime, paymentMethod, paymentStatus, status, createdAt',
        salePayments: 'id, saleId, paidAt, paymentMethod, createdAt',
        saleReversals: 'id, originalSaleId, reversalType, createdAt',
        customerReturns: 'id, returnRef, saleId, saleRef, returnDate, createdAt',
        stockAdjustments: 'id, adjustmentRef, productId, adjustmentType, adjustmentDate, createdAt',
        stockCounts: 'id, countRef, countDate, createdAt',
        expenseCategories: 'id, name, entryKind, isDefault, isArchived, createdAt',
        expenses: 'id, entryRef, entryKind, categoryId, date, paymentMethod, status, createdAt',
        expenseReversals: 'id, originalEntryId, reversalType, createdAt',
        supplierPayments: 'id, paymentRef, purchaseId, paymentDate, paymentMethod, createdAt',
        ownerCapital: 'id, entryDate, isDemo, createdAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('purchases')
          .toCollection()
          .modify((pur: Record<string, unknown>) => {
            if (!pur.sourceType) pur.sourceType = 'local';
            if (!pur.orderStatus) pur.orderStatus = 'arrived';
            if (!pur.orderDate && pur.purchaseDate) pur.orderDate = pur.purchaseDate;
            if (
              !pur.arrivalDate &&
              (pur.orderStatus === 'arrived' || pur.orderStatus === 'received') &&
              pur.purchaseDate
            ) {
              pur.arrivalDate = pur.purchaseDate;
            }
          });
        await tx
          .table('products')
          .toCollection()
          .modify((prod: Record<string, unknown>) => {
            if (!prod.defaultSourceType) prod.defaultSourceType = 'local';
          });
      });

    this.version(7).stores({
      products: 'id, name, sku, category, supplier, createdAt',
      purchases:
        'id, purchaseDate, sourceType, orderStatus, expectedArrivalDate, supplierReference, paymentStatus, createdAt',
      batches: 'id, purchaseId, productId, purchaseDate, remainingQty, createdAt',
      settings: 'id',
      sales: 'id, saleRef, saleDate, saleDateTime, paymentMethod, paymentStatus, status, createdAt',
      salePayments: 'id, saleId, paidAt, paymentMethod, createdAt',
      saleReversals: 'id, originalSaleId, reversalType, createdAt',
      customerReturns: 'id, returnRef, saleId, saleRef, returnDate, createdAt',
      stockAdjustments: 'id, adjustmentRef, productId, adjustmentType, adjustmentDate, createdAt',
      stockCounts: 'id, countRef, countDate, createdAt',
      expenseCategories: 'id, name, entryKind, isDefault, isArchived, createdAt',
      expenses: 'id, entryRef, entryKind, categoryId, date, paymentMethod, status, createdAt',
      expenseReversals: 'id, originalEntryId, reversalType, createdAt',
      supplierPayments: 'id, paymentRef, purchaseId, paymentDate, paymentMethod, createdAt',
      ownerCapital: 'id, entryDate, isDemo, createdAt',
      ownerWithdrawals: 'id, entryDate, isDemo, createdAt',
    });

    this.version(8).stores({
      products: 'id, name, sku, category, supplier, createdAt',
      purchases:
        'id, purchaseDate, sourceType, orderStatus, expectedArrivalDate, supplierReference, paymentStatus, createdAt',
      batches: 'id, purchaseId, productId, purchaseDate, remainingQty, createdAt',
      settings: 'id',
      sales: 'id, saleRef, saleDate, saleDateTime, paymentMethod, paymentStatus, status, createdAt',
      salePayments: 'id, saleId, paidAt, paymentMethod, createdAt',
      saleReversals: 'id, originalSaleId, reversalType, createdAt',
      customerReturns: 'id, returnRef, saleId, saleRef, returnDate, createdAt',
      stockAdjustments: 'id, adjustmentRef, productId, adjustmentType, adjustmentDate, createdAt',
      stockCounts: 'id, countRef, countDate, createdAt',
      expenseCategories: 'id, name, entryKind, isDefault, isArchived, createdAt',
      expenses: 'id, entryRef, entryKind, categoryId, date, paymentMethod, status, createdAt',
      expenseReversals: 'id, originalEntryId, reversalType, createdAt',
      supplierPayments: 'id, paymentRef, purchaseId, paymentDate, paymentMethod, createdAt',
      ownerCapital: 'id, entryDate, isDemo, createdAt',
      ownerWithdrawals: 'id, entryDate, isDemo, createdAt',
      priceChangeReminders: 'id, saleId, productId, finishedBatchId, createdAt',
    });
  }
}

export const db = new BusinessManagerDatabase();

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'default',
  businessName: 'My Business Manager',
  theme: 'light',
  defaultMarkupPct: 100,
  pinEnabled: false,
  inactivityLockMinutes: 5,
  biometricEnabled: false,
  backupReminderDays: 7,
  reserveExpenseMonths: 1,
  reserveExtraAmount: 0,
  slowMoverDays: 30,
  deadStockDays: 60,
  performanceSetupPromptDismissed: false,
  excludeDemoData: false,
  weeklyNotificationEnabled: false,
  importSeaLeadDays: 45,
  importAirLeadDays: 14,
  importSafetyBufferDays: 14,
  localSafetyBufferDays: 3,
};

export async function ensureDefaultSettings(): Promise<AppSettings> {
  const existing = await db.settings.get('default');
  if (existing) return { ...DEFAULT_SETTINGS, ...existing };
  await db.settings.put(DEFAULT_SETTINGS);
  return DEFAULT_SETTINGS;
}

export async function updateAppSettings(patch: Partial<Omit<AppSettings, 'id'>>): Promise<void> {
  const current = await ensureDefaultSettings();
  await db.settings.put({
    ...current,
    ...patch,
    defaultMarkupPct:
      patch.defaultMarkupPct !== undefined
        ? parseWholeInt(patch.defaultMarkupPct, 0)
        : current.defaultMarkupPct,
    reserveExpenseMonths:
      patch.reserveExpenseMonths !== undefined
        ? parseWholeInt(patch.reserveExpenseMonths, 0)
        : (current.reserveExpenseMonths ?? 1),
    reserveExtraAmount:
      patch.reserveExtraAmount !== undefined
        ? parseWholeKsh(patch.reserveExtraAmount)
        : (current.reserveExtraAmount ?? 0),
    slowMoverDays:
      patch.slowMoverDays !== undefined
        ? Math.max(7, parseWholeInt(patch.slowMoverDays, 30))
        : (current.slowMoverDays ?? 30),
    deadStockDays:
      patch.deadStockDays !== undefined
        ? Math.max(14, parseWholeInt(patch.deadStockDays, 60))
        : (current.deadStockDays ?? 60),
    importSeaLeadDays:
      patch.importSeaLeadDays !== undefined
        ? Math.max(1, parseWholeInt(patch.importSeaLeadDays, 45))
        : (current.importSeaLeadDays ?? 45),
    importAirLeadDays:
      patch.importAirLeadDays !== undefined
        ? Math.max(1, parseWholeInt(patch.importAirLeadDays, 14))
        : (current.importAirLeadDays ?? 14),
    importSafetyBufferDays:
      patch.importSafetyBufferDays !== undefined
        ? Math.max(0, parseWholeInt(patch.importSafetyBufferDays, 14))
        : (current.importSafetyBufferDays ?? 14),
    localSafetyBufferDays:
      patch.localSafetyBufferDays !== undefined
        ? Math.max(0, parseWholeInt(patch.localSafetyBufferDays, 3))
        : (current.localSafetyBufferDays ?? 3),
  });
}

export interface ProductInput {
  id?: string;
  name: string;
  sku: string;
  category: string;
  supplier: string;
  description: string;
  imageDataUrl?: string;
  minStockAlert: number;
  targetMarkupPct: number;
  sellingPrice?: number;
  defaultSourceType?: PurchaseSourceType;
}

export async function saveProduct(input: ProductInput): Promise<Product> {
  const now = getNairobiTimestamp();
  const existing = input.id ? await db.products.get(input.id) : undefined;
  const resolvedSellingPrice =
    'sellingPrice' in input
      ? input.sellingPrice !== undefined
        ? parseWholeKsh(input.sellingPrice)
        : undefined
      : existing?.sellingPrice;

  const product: Product = {
    id: existing?.id ?? input.id ?? crypto.randomUUID(),
    name: input.name.trim(),
    sku: input.sku.trim().toUpperCase(),
    category: input.category.trim() || 'General',
    supplier: input.supplier.trim(),
    description: input.description.trim(),
    imageDataUrl: input.imageDataUrl,
    minStockAlert: parseWholeInt(input.minStockAlert, 0),
    targetMarkupPct: parseWholeInt(input.targetMarkupPct, 0),
    sellingPrice: resolvedSellingPrice,
    defaultSourceType:
      input.defaultSourceType ?? existing?.defaultSourceType ?? 'local',
    isDemo: existing?.isDemo,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  await db.products.put(product);
  return product;
}

export async function updateProductSellingPrice(
  productId: string,
  sellingPrice: number
): Promise<Product | undefined> {
  const existing = await db.products.get(productId);
  if (!existing) return undefined;
  const updated: Product = {
    ...existing,
    sellingPrice: parseWholeKsh(sellingPrice),
    updatedAt: getNairobiTimestamp(),
  };
  await db.products.put(updated);
  return updated;
}

export async function dismissPriceChangeReminder(reminderId: string): Promise<void> {
  await db.priceChangeReminders.delete(reminderId);
}

export async function acceptPriceChangeFromReminder(
  reminder: PriceChangeReminder
): Promise<Product | undefined> {
  return db.transaction('rw', [db.products, db.priceChangeReminders], async () => {
    const existing = await db.products.get(reminder.productId);
    let updated: Product | undefined;
    if (existing) {
      updated = {
        ...existing,
        sellingPrice: parseWholeKsh(reminder.suggestedPrice),
        updatedAt: getNairobiTimestamp(),
      };
      await db.products.put(updated);
    }
    await db.priceChangeReminders.delete(reminder.id);
    return updated;
  });
}

export async function keepCurrentPriceFromReminder(
  reminder: PriceChangeReminder
): Promise<Product | undefined> {
  return db.transaction('rw', [db.products, db.priceChangeReminders], async () => {
    const existing = await db.products.get(reminder.productId);
    let updated: Product | undefined;
    if (
      existing &&
      (typeof existing.sellingPrice !== 'number' || existing.sellingPrice <= 0) &&
      reminder.currentSellingPrice > 0
    ) {
      updated = {
        ...existing,
        sellingPrice: parseWholeKsh(reminder.currentSellingPrice),
        updatedAt: getNairobiTimestamp(),
      };
      await db.products.put(updated);
    }
    await db.priceChangeReminders.delete(reminder.id);
    return updated;
  });
}

export async function deleteProduct(productId: string): Promise<{ ok: boolean; reason?: string }> {
  const batchesCount = await db.batches.where('productId').equals(productId).count();
  if (batchesCount > 0) {
    return {
      ok: false,
      reason: 'This product has stock purchase history. Remove or adjust batches before deleting.',
    };
  }
  const allSales = await db.sales.toArray();
  const usedInSales = allSales.some((s) => s.items.some((i) => i.productId === productId));
  if (usedInSales) {
    return {
      ok: false,
      reason: 'This product is referenced by recorded sales.',
    };
  }
  const allPurchases = await db.purchases.toArray();
  const usedInPurchases = allPurchases.some((p) => p.items.some((i) => i.productId === productId));
  if (usedInPurchases) {
    return {
      ok: false,
      reason: 'This product is referenced by recorded purchase orders.',
    };
  }
  const adjCount = await db.stockAdjustments.where('productId').equals(productId).count();
  if (adjCount > 0) {
    return {
      ok: false,
      reason: 'This product has stock adjustment history.',
    };
  }
  await db.products.delete(productId);
  return { ok: true };
}

export interface RecordStockPurchaseInput {
  purchaseDate: string; // Order date (or purchase date for local received)
  sourceType?: PurchaseSourceType;
  orderStatus?: PurchaseOrderStatus;
  expectedArrivalDate?: string;
  arrivalDate?: string;
  supplierName: string;
  supplierReference: string;
  paymentStatus: PaymentStatus;
  amountPaidNow?: number; // integer KSh (optional)
  paymentMethod?: SalePaymentMethod; // optional for initial payment
  shippingTotal: number;
  otherCostsTotal: number;
  allocationMethod: AllocationMethod;
  notes: string;
  lines: PurchaseLineInput[];
}

export async function recordStockPurchase(
  input: RecordStockPurchaseInput
): Promise<StockPurchase> {
  const now = getNairobiTimestamp();
  const purchaseId = crypto.randomUUID();
  const sourceType: PurchaseSourceType = input.sourceType ?? 'local';

  let orderStatus: PurchaseOrderStatus;
  if (sourceType === 'local') {
    orderStatus = input.orderStatus === 'ordered' ? 'ordered' : 'received';
  } else {
    orderStatus =
      input.orderStatus === 'shipped' || input.orderStatus === 'arrived'
        ? input.orderStatus
        : 'ordered';
  }

  const cleanShippingTotal =
    input.allocationMethod === 'manual'
      ? input.lines.reduce((acc, l) => acc + parseWholeKsh(l.manualShippingTotal ?? 0), 0)
      : parseWholeKsh(input.shippingTotal);

  const cleanOtherTotal =
    input.allocationMethod === 'manual'
      ? input.lines.reduce((acc, l) => acc + parseWholeKsh(l.manualOtherTotal ?? 0), 0)
      : parseWholeKsh(input.otherCostsTotal);

  const allocatedLines = allocatePurchaseCosts(
    input.lines,
    cleanShippingTotal,
    cleanOtherTotal,
    input.allocationMethod
  );

  const totalPurchaseCost = allocatedLines.reduce((acc, l) => acc + l.linePurchaseCost, 0);
  const totalLandedCost = allocatedLines.reduce((acc, l) => acc + l.lineLandedCostTotal, 0);

  // Local purchases are ALWAYS paid on the spot (no credit or due-date).
  let amountPaid = 0;
  if (sourceType === 'local') {
    amountPaid = totalLandedCost;
  } else if (input.paymentStatus === 'paid') {
    amountPaid = totalLandedCost;
  } else if (input.paymentStatus === 'partial') {
    amountPaid = Math.min(totalLandedCost, parseWholeKsh(input.amountPaidNow ?? 0));
  }
  const outstandingBalance = Math.max(0, totalLandedCost - amountPaid);
  const resolvedPaymentStatus: PaymentStatus =
    sourceType === 'local'
      ? 'paid'
      : outstandingBalance === 0
        ? 'paid'
        : amountPaid > 0
          ? 'partial'
          : input.paymentStatus === 'partial'
            ? 'partial'
            : 'unpaid';

  const isArrivedNow = orderStatus === 'received' || orderStatus === 'arrived';
  const effectiveArrivalDate = isArrivedNow
    ? input.arrivalDate || input.purchaseDate
    : undefined;
  const effectiveArrivedAt = isArrivedNow ? now : undefined;

  const purchase: StockPurchase = {
    id: purchaseId,
    purchaseDate: input.purchaseDate,
    sourceType,
    orderStatus,
    orderDate: input.purchaseDate,
    expectedArrivalDate:
      orderStatus === 'ordered' || orderStatus === 'shipped' || sourceType !== 'local'
        ? input.expectedArrivalDate?.trim() || undefined
        : undefined,
    shippedDate: orderStatus === 'shipped' ? input.purchaseDate : undefined,
    arrivalDate: effectiveArrivalDate,
    arrivedAt: effectiveArrivedAt,
    supplierName: input.supplierName.trim(),
    supplierReference: input.supplierReference.trim(),
    paymentStatus: resolvedPaymentStatus,
    amountPaid,
    outstandingBalance,
    shippingTotal: cleanShippingTotal,
    otherCostsTotal: cleanOtherTotal,
    allocationMethod: input.allocationMethod,
    notes: input.notes.trim(),
    items: allocatedLines,
    totalPurchaseCost,
    totalLandedCost,
    createdAt: now,
  };

  // Stock and FIFO batches are created ONLY when the order is Received / Arrived.
  const batches: InventoryBatch[] = isArrivedNow
    ? allocatedLines.map((line) => ({
        id: crypto.randomUUID(),
        purchaseId,
        productId: line.productId,
        purchaseDate: effectiveArrivalDate!,
        supplierReference: input.supplierReference.trim(),
        initialQty: line.quantity,
        remainingQty: line.quantity,
        unitPurchaseCost: line.unitPurchaseCost,
        allocatedShippingPerUnit: line.allocatedShippingPerUnit,
        allocatedOtherPerUnit: line.allocatedOtherPerUnit,
        allocatedShippingTotal: line.allocatedShippingTotal,
        allocatedOtherTotal: line.allocatedOtherTotal,
        landedCostPerUnit: line.landedCostPerUnit,
        createdAt: now,
      }))
    : [];

  await db.transaction('rw', db.purchases, db.batches, db.supplierPayments, async () => {
    await db.purchases.add(purchase);
    if (batches.length > 0) {
      await db.batches.bulkAdd(batches);
    }

    if (amountPaid > 0) {
      const existingSP = await db.supplierPayments.toArray();
      const paymentRef = computeNextSequentialRef(existingSP, (p) => p.paymentRef, 'SP');
      await db.supplierPayments.add({
        id: crypto.randomUUID(),
        paymentRef,
        purchaseId,
        supplierName: purchase.supplierName,
        supplierReference: purchase.supplierReference,
        amount: amountPaid,
        paymentMethod: input.paymentMethod ?? 'Cash',
        paymentDate: input.purchaseDate,
        paidAt: `${input.purchaseDate}T09:00:00+03:00`,
        note:
          isArrivedNow
            ? 'Initial supplier payment at purchase'
            : 'Advance supplier payment for order in transit',
        isInitial: true,
        createdAt: now,
      });
    }
  });

  return purchase;
}

export async function markPurchaseOrderShipped(
  purchaseId: string,
  shippedDate?: string
): Promise<StockPurchase> {
  return db.transaction('rw', db.purchases, async () => {
    const pur = await db.purchases.get(purchaseId);
    if (!pur) throw new Error('Purchase order not found.');
    const status = getPurchaseOrderStatus(pur);
    if (status !== 'ordered') {
      throw new Error('Only orders in Ordered status can be marked as shipped.');
    }
    const cleanDate = shippedDate || getNairobiTodayDate();
    const updated: StockPurchase = {
      ...pur,
      orderStatus: 'shipped',
      shippedDate: cleanDate,
    };
    await db.purchases.put(updated);
    return updated;
  });
}

export interface MarkPurchaseOrderArrivedInput {
  purchaseId: string;
  arrivalDate: string;
  lines: Array<{
    lineIndex: number;
    productId: string;
    receivedQty: number;
    shortageReason?: string;
  }>;
}

export async function markPurchaseOrderArrived(
  input: MarkPurchaseOrderArrivedInput
): Promise<{
  purchase: StockPurchase;
  batchesCreated: InventoryBatch[];
  shortfallAdjustments: StockAdjustment[];
}> {
  const arrivalDate = input.arrivalDate || getNairobiTodayDate();
  const today = getNairobiTodayDate();
  const now = getNairobiTimestamp();
  const baseArrivalIso = arrivalDate === today ? now : `${arrivalDate}T08:00:00+03:00`;

  return db.transaction('rw', [db.purchases, db.batches, db.stockAdjustments], async () => {
    const pur = await db.purchases.get(input.purchaseId);
    if (!pur) throw new Error('Purchase order not found.');
    if (!isPurchaseInTransit(pur)) {
      throw new Error('This order is already arrived or cancelled.');
    }

    const lineInputMap = new Map(input.lines.map((l) => [l.lineIndex, l]));
    const batchesToAdd: InventoryBatch[] = [];
    const adjustmentsToAdd: StockAdjustment[] = [];
    const receivedSummary: ReceivedOrderLineSummary[] = [];

    const existingAdj = await db.stockAdjustments.toArray();
    const workingAdj = [...existingAdj];

    for (let idx = 0; idx < pur.items.length; idx++) {
      const item = pur.items[idx];
      const lineInput = lineInputMap.get(idx);
      const orderedQty = item.quantity;
      const receivedQty = lineInput
        ? parseWholeInt(lineInput.receivedQty, orderedQty)
        : orderedQty;

      if (receivedQty < 0 || receivedQty > orderedQty) {
        throw new Error(
          `Received quantity for ${item.productName} must be between 0 and ${orderedQty}.`
        );
      }

      const shortfallQty = orderedQty - receivedQty;
      const cleanShortageReason = lineInput?.shortageReason?.trim() ?? '';
      if (shortfallQty > 0 && !cleanShortageReason) {
        throw new Error(
          `Enter a reason for the ${shortfallQty}-unit shortage on ${item.productName}.`
        );
      }

      receivedSummary.push({
        productId: item.productId,
        productName: item.productName,
        sku: item.sku,
        orderedQty,
        receivedQty,
        shortfallQty,
      });

      if (receivedQty > 0) {
        batchesToAdd.push({
          id: crypto.randomUUID(),
          purchaseId: pur.id,
          productId: item.productId,
          purchaseDate: arrivalDate,
          supplierReference: pur.supplierReference,
          initialQty: receivedQty,
          remainingQty: receivedQty,
          unitPurchaseCost: item.unitPurchaseCost,
          allocatedShippingPerUnit: item.allocatedShippingPerUnit,
          allocatedOtherPerUnit: item.allocatedOtherPerUnit,
          allocatedShippingTotal: receivedQty * item.allocatedShippingPerUnit,
          allocatedOtherTotal: receivedQty * item.allocatedOtherPerUnit,
          landedCostPerUnit: item.landedCostPerUnit,
          isDemo: pur.isDemo,
          createdAt: baseArrivalIso,
        });
      }

      if (shortfallQty > 0) {
        const adjustmentRef = computeNextSequentialRef(
          workingAdj,
          (a) => a.adjustmentRef,
          'ADJ'
        );
        const orderLabel = pur.supplierReference || `PO-${pur.id.slice(0, 6).toUpperCase()}`;
        const adjTs =
          arrivalDate === today
            ? new Date(Date.now() + idx + 1).toISOString()
            : `${arrivalDate}T08:00:${String(idx + 1).padStart(2, '0')}+03:00`;

        const adj: StockAdjustment = {
          id: crypto.randomUUID(),
          adjustmentRef,
          productId: item.productId,
          productName: item.productName,
          sku: item.sku,
          adjustmentType: 'Other',
          direction: 'out',
          quantity: shortfallQty,
          signedQuantity: -shortfallQty,
          adjustmentDate: arrivalDate,
          reason: `Order shortfall (${orderLabel}): ${cleanShortageReason}`,
          totalCost: shortfallQty * item.landedCostPerUnit,
          isLoss: false,
          batchesAffected: [],
          purchaseId: pur.id,
          isOrderShortfall: true,
          isDemo: pur.isDemo,
          createdAt: adjTs,
        };
        workingAdj.push(adj);
        adjustmentsToAdd.push(adj);
      }
    }

    const sourceType = getPurchaseSourceType(pur);
    const updatedPurchase: StockPurchase = {
      ...pur,
      orderStatus: sourceType === 'local' ? 'received' : 'arrived',
      arrivalDate,
      arrivedAt: baseArrivalIso,
      receivedItems: receivedSummary,
      shortfallAdjustmentIds: adjustmentsToAdd.map((a) => a.id),
    };

    if (batchesToAdd.length > 0) {
      await db.batches.bulkAdd(batchesToAdd);
    }
    if (adjustmentsToAdd.length > 0) {
      await db.stockAdjustments.bulkAdd(adjustmentsToAdd);
    }
    await db.purchases.put(updatedPurchase);

    return {
      purchase: updatedPurchase,
      batchesCreated: batchesToAdd,
      shortfallAdjustments: adjustmentsToAdd,
    };
  });
}

export async function cancelPurchaseOrder(
  purchaseId: string,
  reason?: string
): Promise<StockPurchase> {
  return db.transaction('rw', db.purchases, async () => {
    const pur = await db.purchases.get(purchaseId);
    if (!pur) throw new Error('Purchase order not found.');
    if (!isPurchaseInTransit(pur)) {
      throw new Error('Only Ordered or Shipped orders can be cancelled.');
    }
    const updated: StockPurchase = {
      ...pur,
      orderStatus: 'cancelled',
      cancelledDate: getNairobiTodayDate(),
      cancelReason: reason?.trim() || 'Order cancelled',
      outstandingBalance: 0,
    };
    await db.purchases.put(updated);
    return updated;
  });
}

export async function updatePurchasePaymentStatus(
  purchaseId: string,
  paymentStatus: PaymentStatus
): Promise<void> {
  const pur = await db.purchases.get(purchaseId);
  if (!pur) return;
  if (getPurchaseOrderStatus(pur) === 'cancelled') return;
  if (paymentStatus === 'paid') {
    await db.purchases.update(purchaseId, {
      paymentStatus: 'paid',
      amountPaid: pur.totalLandedCost,
      outstandingBalance: 0,
    });
  } else if (paymentStatus === 'unpaid') {
    await db.purchases.update(purchaseId, {
      paymentStatus: 'unpaid',
      amountPaid: 0,
      outstandingBalance: pur.totalLandedCost,
    });
  } else {
    await db.purchases.update(purchaseId, { paymentStatus });
  }
}

export async function purchaseHasConsumedStock(purchaseId: string): Promise<boolean> {
  const pur = await db.purchases.get(purchaseId);
  const batches = await db.batches.where('purchaseId').equals(purchaseId).toArray();
  if (batches.length === 0) return false;
  if (batches.some((b) => b.remainingQty < b.initialQty)) return true;

  const batchIds = new Set(batches.map((b) => b.id));
  const shortfallIds = new Set(pur?.shortfallAdjustmentIds ?? []);

  const [sales, adjustments] = await Promise.all([
    db.sales.toArray(),
    db.stockAdjustments.toArray(),
  ]);

  const usedInSale = sales.some(
    (s) =>
      s.status === 'active' &&
      s.items.some((item) => item.batchesConsumed.some((bc) => batchIds.has(bc.batchId)))
  );
  if (usedInSale) return true;

  const usedInAdjustment = adjustments.some(
    (adj) =>
      !shortfallIds.has(adj.id) &&
      adj.batchesAffected.some((bc) => batchIds.has(bc.batchId))
  );
  return usedInAdjustment;
}

export async function updateStockPurchase(
  purchaseId: string,
  input: RecordStockPurchaseInput
): Promise<StockPurchase> {
  const now = getNairobiTimestamp();

  return db.transaction(
    'rw',
    [db.purchases, db.batches, db.supplierPayments, db.sales, db.stockAdjustments],
    async () => {
      const existing = await db.purchases.get(purchaseId);
      if (!existing) {
        throw new Error('Purchase order not found.');
      }

      const existingStatus = getPurchaseOrderStatus(existing);
      const wasArrived = existingStatus === 'received' || existingStatus === 'arrived';

      const sourceType: PurchaseSourceType = input.sourceType ?? getPurchaseSourceType(existing);

      let orderStatus: PurchaseOrderStatus;
      if (sourceType === 'local') {
        orderStatus = input.orderStatus === 'ordered' ? 'ordered' : 'received';
      } else {
        orderStatus =
          input.orderStatus === 'shipped' || input.orderStatus === 'arrived'
            ? input.orderStatus
            : 'ordered';
      }
      const isArrivedNow = orderStatus === 'received' || orderStatus === 'arrived';

      const cleanShippingTotal =
        input.allocationMethod === 'manual'
          ? input.lines.reduce((acc, l) => acc + parseWholeKsh(l.manualShippingTotal ?? 0), 0)
          : parseWholeKsh(input.shippingTotal);

      const cleanOtherTotal =
        input.allocationMethod === 'manual'
          ? input.lines.reduce((acc, l) => acc + parseWholeKsh(l.manualOtherTotal ?? 0), 0)
          : parseWholeKsh(input.otherCostsTotal);

      const allocatedLines = allocatePurchaseCosts(
        input.lines,
        cleanShippingTotal,
        cleanOtherTotal,
        input.allocationMethod
      );

      const totalPurchaseCost = allocatedLines.reduce((acc, l) => acc + l.linePurchaseCost, 0);
      const totalLandedCost = allocatedLines.reduce((acc, l) => acc + l.lineLandedCostTotal, 0);

      const existingBatches = await db.batches.where('purchaseId').equals(purchaseId).toArray();
      const shortfallIds = new Set(existing.shortfallAdjustmentIds ?? []);
      const batchIds = new Set(existingBatches.map((b) => b.id));

      const [existingSP, sales, adjustments] = await Promise.all([
        db.supplierPayments.where('purchaseId').equals(purchaseId).toArray(),
        db.sales.toArray(),
        db.stockAdjustments.toArray(),
      ]);

      const stockUsed =
        existingBatches.some((b) => b.remainingQty < b.initialQty) ||
        (batchIds.size > 0 &&
          sales.some(
            (s) =>
              s.status === 'active' &&
              s.items.some((item) => item.batchesConsumed.some((bc) => batchIds.has(bc.batchId)))
          )) ||
        (batchIds.size > 0 &&
          adjustments.some(
            (adj) =>
              !shortfallIds.has(adj.id) &&
              adj.batchesAffected.some((bc) => batchIds.has(bc.batchId))
          ));

      const linesChanged =
        allocatedLines.length !== existing.items.length ||
        allocatedLines.some((line, idx) => {
          const prev = existing.items[idx];
          return (
            !prev ||
            prev.productId !== line.productId ||
            prev.quantity !== line.quantity ||
            prev.unitPurchaseCost !== line.unitPurchaseCost ||
            prev.allocatedShippingTotal !== line.allocatedShippingTotal ||
            prev.allocatedOtherTotal !== line.allocatedOtherTotal ||
            prev.landedCostPerUnit !== line.landedCostPerUnit
          );
        });

      const costsChanged =
        cleanShippingTotal !== existing.shippingTotal ||
        cleanOtherTotal !== existing.otherCostsTotal ||
        input.allocationMethod !== existing.allocationMethod;

      if (stockUsed && ((wasArrived && !isArrivedNow) || linesChanged || costsChanged)) {
        throw new Error(
          'Some items from this purchase have already been sold or adjusted. Reverse those sales or adjustments first before changing products, quantities, costs, or moving this order back to transit.'
        );
      }

      const subsequentPayments = existingSP.filter((p) => !p.isInitial);
      const subsequentPaid = subsequentPayments.reduce((acc, p) => acc + p.amount, 0);
      const initialPayment = existingSP.find((p) => p.isInitial);

      if (subsequentPaid > totalLandedCost) {
        throw new Error(
          'Supplier payments already logged for this order exceed the new total cost. Increase the order total or adjust supplier payments first.'
        );
      }

      let amountPaid = 0;
      if (sourceType === 'local') {
        amountPaid = totalLandedCost;
      } else if (input.paymentStatus === 'paid') {
        amountPaid = totalLandedCost;
      } else if (input.paymentStatus === 'partial') {
        const requested = parseWholeKsh(input.amountPaidNow ?? 0);
        amountPaid = Math.min(totalLandedCost, Math.max(subsequentPaid, requested));
      } else {
        if (subsequentPaid > 0) {
          throw new Error(
            'Supplier payments have already been logged for this order. Set payment status to Partial or Paid.'
          );
        }
        amountPaid = 0;
      }

      const outstandingBalance = Math.max(0, totalLandedCost - amountPaid);
      const resolvedPaymentStatus: PaymentStatus =
        sourceType === 'local'
          ? 'paid'
          : outstandingBalance === 0
            ? 'paid'
            : amountPaid > 0
              ? 'partial'
              : input.paymentStatus === 'partial'
                ? 'partial'
                : 'unpaid';

      const effectiveArrivalDate = isArrivedNow
        ? input.arrivalDate || input.purchaseDate
        : undefined;
      const effectiveArrivedAt = isArrivedNow ? existing.arrivedAt || now : undefined;

      const updated: StockPurchase = {
        ...existing,
        purchaseDate: input.purchaseDate,
        sourceType,
        orderStatus,
        orderDate: input.purchaseDate,
        expectedArrivalDate:
          orderStatus === 'ordered' || orderStatus === 'shipped' || sourceType !== 'local'
            ? input.expectedArrivalDate?.trim() || undefined
            : undefined,
        shippedDate:
          orderStatus === 'shipped'
            ? existing.shippedDate || input.purchaseDate
            : orderStatus === 'arrived'
              ? existing.shippedDate
              : undefined,
        arrivalDate: effectiveArrivalDate,
        arrivedAt: effectiveArrivedAt,
        cancelledDate: undefined,
        cancelReason: undefined,
        receivedItems: stockUsed ? existing.receivedItems : undefined,
        shortfallAdjustmentIds: stockUsed ? existing.shortfallAdjustmentIds : undefined,
        supplierName: input.supplierName.trim(),
        supplierReference: input.supplierReference.trim(),
        paymentStatus: resolvedPaymentStatus,
        amountPaid,
        outstandingBalance,
        shippingTotal: stockUsed ? existing.shippingTotal : cleanShippingTotal,
        otherCostsTotal: stockUsed ? existing.otherCostsTotal : cleanOtherTotal,
        allocationMethod: stockUsed ? existing.allocationMethod : input.allocationMethod,
        notes: input.notes.trim(),
        items: stockUsed ? existing.items : allocatedLines,
        totalPurchaseCost: stockUsed ? existing.totalPurchaseCost : totalPurchaseCost,
        totalLandedCost: stockUsed ? existing.totalLandedCost : totalLandedCost,
      };

      await db.purchases.put(updated);

      if (stockUsed) {
        for (const batch of existingBatches) {
          await db.batches.update(batch.id, {
            supplierReference: updated.supplierReference,
            purchaseDate: effectiveArrivalDate || batch.purchaseDate,
          });
        }
      } else {
        await db.batches.where('purchaseId').equals(purchaseId).delete();
        if (shortfallIds.size > 0) {
          await db.stockAdjustments.bulkDelete([...shortfallIds]);
        }
        if (isArrivedNow) {
          const freshBatches: InventoryBatch[] = allocatedLines.map((line) => ({
            id: crypto.randomUUID(),
            purchaseId,
            productId: line.productId,
            purchaseDate: effectiveArrivalDate!,
            supplierReference: updated.supplierReference,
            initialQty: line.quantity,
            remainingQty: line.quantity,
            unitPurchaseCost: line.unitPurchaseCost,
            allocatedShippingPerUnit: line.allocatedShippingPerUnit,
            allocatedOtherPerUnit: line.allocatedOtherPerUnit,
            allocatedShippingTotal: line.allocatedShippingTotal,
            allocatedOtherTotal: line.allocatedOtherTotal,
            landedCostPerUnit: line.landedCostPerUnit,
            isDemo: existing.isDemo,
            createdAt: now,
          }));
          if (freshBatches.length > 0) {
            await db.batches.bulkAdd(freshBatches);
          }
        }
      }

      const targetInitialAmount = Math.max(0, amountPaid - subsequentPaid);
      if (targetInitialAmount > 0) {
        if (initialPayment) {
          await db.supplierPayments.update(initialPayment.id, {
            supplierName: updated.supplierName,
            supplierReference: updated.supplierReference,
            amount: targetInitialAmount,
            paymentMethod: input.paymentMethod ?? initialPayment.paymentMethod,
            paymentDate: input.purchaseDate,
            paidAt: `${input.purchaseDate}T09:00:00+03:00`,
            note: isArrivedNow
              ? 'Initial supplier payment at purchase'
              : 'Advance supplier payment for order in transit',
          });
        } else {
          const allSP = await db.supplierPayments.toArray();
          const paymentRef = computeNextSequentialRef(allSP, (p) => p.paymentRef, 'SP');
          await db.supplierPayments.add({
            id: crypto.randomUUID(),
            paymentRef,
            purchaseId,
            supplierName: updated.supplierName,
            supplierReference: updated.supplierReference,
            amount: targetInitialAmount,
            paymentMethod: input.paymentMethod ?? 'Cash',
            paymentDate: input.purchaseDate,
            paidAt: `${input.purchaseDate}T09:00:00+03:00`,
            note: isArrivedNow
              ? 'Initial supplier payment at purchase'
              : 'Advance supplier payment for order in transit',
            isInitial: true,
            isDemo: existing.isDemo,
            createdAt: now,
          });
        }
      } else if (initialPayment) {
        await db.supplierPayments.delete(initialPayment.id);
      }

      return updated;
    }
  );
}

export async function deleteStockPurchase(
  purchaseId: string
): Promise<{ ok: boolean; reason?: string }> {
  const pur = await db.purchases.get(purchaseId);
  const batches = await db.batches.where('purchaseId').equals(purchaseId).toArray();
  const batchIds = new Set(batches.map((b) => b.id));
  const shortfallIds = pur?.shortfallAdjustmentIds ?? [];
  const shortfallSet = new Set(shortfallIds);

  const [sales, adjustments, sp] = await Promise.all([
    db.sales.toArray(),
    db.stockAdjustments.toArray(),
    db.supplierPayments.where('purchaseId').equals(purchaseId).toArray(),
  ]);

  const hasConsumedStock =
    batches.some((b) => b.remainingQty < b.initialQty) ||
    (batchIds.size > 0 &&
      sales.some(
        (s) =>
          s.status === 'active' &&
          s.items.some((item) => item.batchesConsumed.some((bc) => batchIds.has(bc.batchId)))
      )) ||
    (batchIds.size > 0 &&
      adjustments.some(
        (adj) =>
          !shortfallSet.has(adj.id) &&
          adj.batchesAffected.some((bc) => batchIds.has(bc.batchId))
      ));

  if (hasConsumedStock) {
    return {
      ok: false,
      reason:
        'Units from this purchase have already been sold or adjusted. Reverse related entries before deleting.',
    };
  }

  const hasSubsequentPayment = sp.some((p) => !p.isInitial);
  if (hasSubsequentPayment) {
    return {
      ok: false,
      reason:
        'Supplier settlement payments have already been logged against this purchase.',
    };
  }

  await db.transaction(
    'rw',
    db.purchases,
    db.batches,
    db.supplierPayments,
    db.stockAdjustments,
    async () => {
      await db.batches.where('purchaseId').equals(purchaseId).delete();
      await db.supplierPayments.where('purchaseId').equals(purchaseId).delete();
      if (shortfallIds.length > 0) {
        await db.stockAdjustments.bulkDelete(shortfallIds);
      }
      await db.purchases.delete(purchaseId);
    }
  );
  return { ok: true };
}

// ============================================================================
// PHASE 2: SALES, FIFO CONSUMPTION, PARTIAL PAYMENTS & REVERSALS
// ============================================================================

function computeNextSequentialRef<T>(
  records: T[],
  getRef: (item: T) => string,
  prefix: string
): string {
  let maxNum = 0;
  const regex = new RegExp(`^${prefix}-(\\d+)$`, 'i');
  for (const r of records) {
    const match = regex.exec(getRef(r));
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(4, '0')}`;
}

export async function getNextSaleRef(): Promise<string> {
  const existing = await db.sales.toArray();
  return computeNextSequentialRef(existing, (s) => s.saleRef, 'S');
}

export interface RecordSaleInput {
  customerName: string;
  saleDateTime: string; // Africa/Nairobi ISO string
  paymentMethod: SalePaymentMethod;
  discount: number; // integer KSh
  amountPaidNow: number; // integer KSh
  lines: DraftSaleLineInput[];
}

export async function recordSaleWithReminders(
  input: RecordSaleInput
): Promise<{ sale: Sale; priceChangeReminders: PriceChangeReminder[] }> {
  const now = getNairobiTimestamp();

  return db.transaction(
    'rw',
    [db.products, db.batches, db.sales, db.salePayments, db.priceChangeReminders],
    async () => {
      const [allProducts, allBatches, allSales] = await Promise.all([
        db.products.toArray(),
        db.batches.toArray(),
        db.sales.toArray(),
      ]);

      const fifoPlan = computeFifoSalePlan(input.lines, allBatches);
      const financials = computeSaleFinancials(
        fifoPlan.subtotal,
        input.discount,
        fifoPlan.cogs,
        input.amountPaidNow
      );

      for (const delta of fifoPlan.batchDeltas) {
        await db.batches.update(delta.batchId, {
          remainingQty: delta.newRemainingQty,
        });
      }

      const saleId = crypto.randomUUID();
      const saleRef = computeNextSequentialRef(allSales, (s) => s.saleRef, 'S');

      const sale: Sale = {
        id: saleId,
        saleRef,
        customerName: input.customerName.trim(),
        saleDateTime: input.saleDateTime,
        saleDate: extractDatePart(input.saleDateTime),
        paymentMethod: input.paymentMethod,
        items: fifoPlan.items,
        subtotal: financials.subtotal,
        discount: financials.discount,
        revenue: financials.revenue,
        cogs: financials.cogs,
        grossProfit: financials.grossProfit,
        marginPct: financials.marginPct,
        amountPaid: financials.amountPaid,
        outstandingBalance: financials.outstandingBalance,
        paymentStatus: financials.paymentStatus,
        status: 'active',
        createdAt: now,
      };

      await db.sales.add(sale);

      if (financials.amountPaid > 0) {
        const payment: SalePayment = {
          id: crypto.randomUUID(),
          saleId,
          saleRef,
          amount: financials.amountPaid,
          paymentMethod: input.paymentMethod,
          paidAt: input.saleDateTime,
          note: 'Initial payment at time of sale',
          isInitial: true,
          createdAt: now,
        };
        await db.salePayments.add(payment);
      }

      const priceChangeReminders = detectPriceChangeRemindersAfterSale({
        sale,
        preSaleBatches: allBatches,
        batchDeltas: fifoPlan.batchDeltas,
        products: allProducts,
      }).map((rem) => ({
        ...rem,
        isDemo: sale.isDemo ? true : undefined,
        createdAt: now,
      }));

      for (const rem of priceChangeReminders) {
        await db.priceChangeReminders.where('productId').equals(rem.productId).delete();
        await db.priceChangeReminders.put(rem);
      }

      return { sale, priceChangeReminders };
    }
  );
}

export async function recordSale(input: RecordSaleInput): Promise<Sale> {
  const { sale } = await recordSaleWithReminders(input);
  return sale;
}

export interface ReceivePaymentInput {
  saleId: string;
  amount: number;
  paymentMethod: SalePaymentMethod;
  paidAt: string;
  note: string;
}

export async function receiveSalePayment(input: ReceivePaymentInput): Promise<Sale> {
  const now = getNairobiTimestamp();
  const cleanAmount = parseWholeKsh(input.amount);

  if (cleanAmount <= 0) {
    throw new Error('Payment amount must be greater than KSh 0.');
  }

  return db.transaction(
    'rw',
    [db.sales, db.salePayments, db.customerReturns],
    async () => {
      const sale = await db.sales.get(input.saleId);
      if (!sale) {
        throw new Error('Sale record not found.');
      }
      if (sale.status !== 'active') {
        throw new Error('Cannot receive payment on a reversed sale.');
      }

      const returnsForSale = await db.customerReturns
        .where('saleId')
        .equals(sale.id)
        .toArray();
      const netMetrics = getSaleNetMetrics(sale, returnsForSale);

      if (netMetrics.netOutstandingBalance <= 0) {
        throw new Error('This sale has no remaining balance due.');
      }
      if (cleanAmount > netMetrics.netOutstandingBalance) {
        throw new Error(
          `Payment exceeds remaining balance of KSh ${netMetrics.netOutstandingBalance.toLocaleString('en-KE')}.`
        );
      }

      const newAmountPaid = sale.amountPaid + cleanAmount;
      const newRawBalance = Math.max(0, sale.revenue - newAmountPaid);
      const newNetBalance = Math.max(0, netMetrics.netOutstandingBalance - cleanAmount);
      const newStatus: PaymentStatus =
        newNetBalance === 0 ? 'paid' : newAmountPaid > 0 ? 'partial' : 'unpaid';

      const payment: SalePayment = {
        id: crypto.randomUUID(),
        saleId: sale.id,
        saleRef: sale.saleRef,
        amount: cleanAmount,
        paymentMethod: input.paymentMethod,
        paidAt: input.paidAt || now,
        note: input.note.trim() || 'Balance payment received',
        isInitial: false,
        isDemo: sale.isDemo ? true : undefined,
        createdAt: now,
      };

      await db.salePayments.add(payment);
      await db.sales.update(sale.id, {
        amountPaid: newAmountPaid,
        outstandingBalance: newRawBalance,
        paymentStatus: newStatus,
      });

      return {
        ...sale,
        amountPaid: newAmountPaid,
        outstandingBalance: newRawBalance,
        paymentStatus: newStatus,
      };
    }
  );
}

function collectRestoredBatches(sale: Sale) {
  const restored: SaleReversal['restoredBatches'] = [];
  for (const item of sale.items) {
    for (const c of item.batchesConsumed) {
      restored.push({
        batchId: c.batchId,
        productId: item.productId,
        productName: item.productName,
        quantity: c.quantity,
        landedCostPerUnit: c.landedCostPerUnit,
      });
    }
  }
  return restored;
}

export async function reverseAndDeleteSale(
  saleId: string,
  reason = 'Sale deleted by user'
): Promise<SaleReversal> {
  const now = getNairobiTimestamp();

  return db.transaction(
    'rw',
    [db.batches, db.sales, db.saleReversals, db.customerReturns, db.priceChangeReminders],
    async () => {
      const sale = await db.sales.get(saleId);
      if (!sale) throw new Error('Sale not found.');
      if (sale.status === 'reversed') {
        throw new Error('This sale has already been reversed.');
      }

      const existingReturns = await db.customerReturns
        .where('saleId')
        .equals(sale.id)
        .count();
      if (existingReturns > 0) {
        throw new Error(
          'This sale already has customer returns recorded against it and cannot be reversed.'
        );
      }

      const restoredBatches = collectRestoredBatches(sale);
      for (const entry of restoredBatches) {
        const batch = await db.batches.get(entry.batchId);
        if (batch) {
          await db.batches.update(batch.id, {
            remainingQty: batch.remainingQty + entry.quantity,
          });
        }
      }

      const reversalId = crypto.randomUUID();
      const reversal: SaleReversal = {
        id: reversalId,
        originalSaleId: sale.id,
        originalSaleRef: sale.saleRef,
        reversalType: 'delete',
        restoredBatches,
        reversedRevenue: sale.revenue,
        reversedCogs: sale.cogs,
        reason: reason.trim() || 'Sale deleted',
        isDemo: sale.isDemo ? true : undefined,
        createdAt: now,
      };

      await db.saleReversals.add(reversal);
      await db.sales.update(sale.id, {
        status: 'reversed',
        reversalId,
        reversedAt: now,
      });
      await db.priceChangeReminders.where('saleId').equals(sale.id).delete();

      return reversal;
    }
  );
}

export async function reverseAndEditSale(
  originalSaleId: string,
  newInput: RecordSaleInput,
  reason = 'Sale edited'
): Promise<{
  replacementSale: Sale;
  reversal: SaleReversal;
  priceChangeReminders: PriceChangeReminder[];
}> {
  const now = getNairobiTimestamp();

  return db.transaction(
    'rw',
    [
      db.products,
      db.batches,
      db.sales,
      db.salePayments,
      db.saleReversals,
      db.customerReturns,
      db.priceChangeReminders,
    ],
    async () => {
      const originalSale = await db.sales.get(originalSaleId);
      if (!originalSale) throw new Error('Original sale not found.');
      if (originalSale.status === 'reversed') {
        throw new Error('Cannot edit an already reversed sale.');
      }

      const existingReturns = await db.customerReturns
        .where('saleId')
        .equals(originalSale.id)
        .count();
      if (existingReturns > 0) {
        throw new Error(
          'This sale has customer returns recorded against it. Record a new entry instead of editing.'
        );
      }

      const restoredBatches = collectRestoredBatches(originalSale);
      const [allProducts, allBatches] = await Promise.all([
        db.products.toArray(),
        db.batches.toArray(),
      ]);
      const batchMap = new Map(allBatches.map((b) => [b.id, { ...b }]));

      for (const entry of restoredBatches) {
        const b = batchMap.get(entry.batchId);
        if (b) {
          b.remainingQty += entry.quantity;
        }
      }

      const restoredBatchList = Array.from(batchMap.values()).map((b) => ({ ...b }));
      const fifoPlan = computeFifoSalePlan(newInput.lines, restoredBatchList);
      const financials = computeSaleFinancials(
        fifoPlan.subtotal,
        newInput.discount,
        fifoPlan.cogs,
        newInput.amountPaidNow
      );

      for (const delta of fifoPlan.batchDeltas) {
        const b = batchMap.get(delta.batchId);
        if (b) b.remainingQty = delta.newRemainingQty;
      }
      for (const b of batchMap.values()) {
        await db.batches.update(b.id, { remainingQty: b.remainingQty });
      }

      const allSales = await db.sales.toArray();
      const replacementSaleId = crypto.randomUUID();
      const replacementSaleRef = computeNextSequentialRef(allSales, (s) => s.saleRef, 'S');
      const reversalId = crypto.randomUUID();

      const replacementSale: Sale = {
        id: replacementSaleId,
        saleRef: replacementSaleRef,
        customerName: newInput.customerName.trim(),
        saleDateTime: newInput.saleDateTime,
        saleDate: extractDatePart(newInput.saleDateTime),
        paymentMethod: newInput.paymentMethod,
        items: fifoPlan.items,
        subtotal: financials.subtotal,
        discount: financials.discount,
        revenue: financials.revenue,
        cogs: financials.cogs,
        grossProfit: financials.grossProfit,
        marginPct: financials.marginPct,
        amountPaid: financials.amountPaid,
        outstandingBalance: financials.outstandingBalance,
        paymentStatus: financials.paymentStatus,
        status: 'active',
        replacesSaleId: originalSale.id,
        replacesSaleRef: originalSale.saleRef,
        isDemo: originalSale.isDemo ? true : undefined,
        createdAt: now,
      };

      await db.sales.add(replacementSale);

      if (financials.amountPaid > 0) {
        await db.salePayments.add({
          id: crypto.randomUUID(),
          saleId: replacementSaleId,
          saleRef: replacementSaleRef,
          amount: financials.amountPaid,
          paymentMethod: newInput.paymentMethod,
          paidAt: newInput.saleDateTime,
          note: `Initial payment (replaces ${originalSale.saleRef})`,
          isInitial: true,
          isDemo: originalSale.isDemo ? true : undefined,
          createdAt: now,
        });
      }

      const reversal: SaleReversal = {
        id: reversalId,
        originalSaleId: originalSale.id,
        originalSaleRef: originalSale.saleRef,
        reversalType: 'edit',
        replacementSaleId,
        replacementSaleRef,
        restoredBatches,
        reversedRevenue: originalSale.revenue,
        reversedCogs: originalSale.cogs,
        reason: reason.trim() || `Edited and replaced by ${replacementSaleRef}`,
        isDemo: originalSale.isDemo ? true : undefined,
        createdAt: now,
      };

      await db.saleReversals.add(reversal);
      await db.sales.update(originalSale.id, {
        status: 'reversed',
        reversalId,
        reversedAt: now,
        replacedBySaleId: replacementSaleId,
        replacedBySaleRef: replacementSaleRef,
      });

      await db.priceChangeReminders.where('saleId').equals(originalSale.id).delete();

      const priceChangeReminders = detectPriceChangeRemindersAfterSale({
        sale: replacementSale,
        preSaleBatches: restoredBatchList,
        batchDeltas: fifoPlan.batchDeltas,
        products: allProducts,
      }).map((rem) => ({
        ...rem,
        isDemo: replacementSale.isDemo ? true : undefined,
        createdAt: now,
      }));

      for (const rem of priceChangeReminders) {
        await db.priceChangeReminders.where('productId').equals(rem.productId).delete();
        await db.priceChangeReminders.put(rem);
      }

      return { replacementSale, reversal, priceChangeReminders };
    }
  );
}

// ============================================================================
// PHASE 3: CUSTOMER RETURNS, STOCK ADJUSTMENTS & PHYSICAL STOCK COUNTS
// ============================================================================

export interface RecordCustomerReturnInput {
  saleId: string;
  returnDateTime: string; // Africa/Nairobi ISO
  reason: string;
  refundAmount: number; // whole KSh
  refundMethod: SalePaymentMethod;
  lines: Array<{
    productId: string;
    quantity: number;
  }>;
}

export async function recordCustomerReturn(
  input: RecordCustomerReturnInput
): Promise<CustomerReturn> {
  const now = getNairobiTimestamp();
  const reasonClean = input.reason.trim();
  if (!reasonClean) {
    throw new Error('A return reason is required.');
  }

  const returnLinesReq = input.lines.filter((l) => parseWholeInt(l.quantity, 0) > 0);
  if (returnLinesReq.length === 0) {
    throw new Error('Select at least 1 unit to return.');
  }

  return db.transaction(
    'rw',
    [db.batches, db.sales, db.customerReturns],
    async () => {
      const sale = await db.sales.get(input.saleId);
      if (!sale) throw new Error('Selected sale not found.');
      if (sale.status !== 'active') {
        throw new Error('Cannot record a return against a reversed sale.');
      }

      const existingReturns = await db.customerReturns
        .where('saleId')
        .equals(sale.id)
        .toArray();
      const allReturns = await db.customerReturns.toArray();
      const returnState = getReturnableStateForSale(sale, existingReturns);
      const netMetrics = getSaleNetMetrics(sale, existingReturns);

      const cleanRefund = parseWholeKsh(input.refundAmount);
      if (cleanRefund > netMetrics.netRevenue) {
        throw new Error(
          `Refund amount cannot exceed remaining sale revenue of KSh ${netMetrics.netRevenue.toLocaleString('en-KE')}.`
        );
      }

      const returnItems: CustomerReturnLine[] = [];
      const batchQtyToAdd = new Map<string, number>();

      for (const reqLine of returnLinesReq) {
        const qty = parseWholeInt(reqLine.quantity, 0);
        const saleLine = sale.items.find((i) => i.productId === reqLine.productId);
        if (!saleLine) {
          throw new Error('Returned product is not part of the selected sale.');
        }

        const alreadyReturned = returnState.returnedQtyByProduct.get(saleLine.productId) ?? 0;
        const maxReturnable = Math.max(0, saleLine.quantity - alreadyReturned);
        if (qty > maxReturnable) {
          throw new Error(
            `Cannot return ${qty} units of ${saleLine.productName}; only ${maxReturnable} remaining returnable.`
          );
        }

        const { batchesRestored, cogsRestored } = planBatchRestorationForReturnLine(
          saleLine.productId,
          saleLine.batchesConsumed,
          qty,
          returnState.returnedQtyByBatch
        );

        for (const b of batchesRestored) {
          batchQtyToAdd.set(b.batchId, (batchQtyToAdd.get(b.batchId) ?? 0) + b.quantity);
        }

        returnItems.push({
          productId: saleLine.productId,
          productName: saleLine.productName,
          sku: saleLine.sku,
          quantity: qty,
          unitSellingPrice: saleLine.sellingPricePerUnit,
          lineRefundSuggested: qty * saleLine.sellingPricePerUnit,
          cogsRestored,
          batchesRestored,
        });
      }

      // Restore returned units into the exact FIFO batches they came from
      for (const [batchId, addQty] of batchQtyToAdd.entries()) {
        const batch = await db.batches.get(batchId);
        if (batch) {
          await db.batches.update(batchId, {
            remainingQty: batch.remainingQty + addQty,
          });
        }
      }

      const cogsReduced = returnItems.reduce((acc, i) => acc + i.cogsRestored, 0);
      const balanceReduced = Math.min(netMetrics.netOutstandingBalance, cleanRefund);
      const cashRefundOut = cleanRefund - balanceReduced;
      const returnRef = computeNextSequentialRef(allReturns, (r) => r.returnRef, 'R');

      const customerReturn: CustomerReturn = {
        id: crypto.randomUUID(),
        returnRef,
        saleId: sale.id,
        saleRef: sale.saleRef,
        customerName: sale.customerName,
        returnDate: extractDatePart(input.returnDateTime),
        returnDateTime: input.returnDateTime,
        reason: reasonClean,
        items: returnItems,
        refundAmount: cleanRefund,
        cogsReduced,
        balanceReduced,
        cashRefundOut,
        refundMethod: input.refundMethod,
        isDemo: sale.isDemo ? true : undefined,
        createdAt: now,
      };

      await db.customerReturns.add(customerReturn);
      return customerReturn;
    }
  );
}

export interface RecordStockAdjustmentInput {
  productId: string;
  adjustmentType: AdjustmentType;
  direction: AdjustmentDirection;
  quantity: number;
  adjustmentDate: string;
  reason: string;
  surplusUnitCost?: number; // optional integer KSh for 'in' surplus
  stockCountId?: string;
}

async function applyAdjustmentInTransaction(
  input: RecordStockAdjustmentInput,
  allBatches: InventoryBatch[],
  existingAdjustments: StockAdjustment[],
  productsMap: Map<string, Product>,
  now: string
): Promise<{ adjustment: StockAdjustment; updatedBatches: InventoryBatch[] }> {
  const product = productsMap.get(input.productId);
  if (!product) throw new Error('Product not found.');

  const qty = parseWholeInt(input.quantity, 0);
  if (qty <= 0) throw new Error('Adjustment quantity must be at least 1 unit.');

  const cleanReason = input.reason.trim();
  if (!cleanReason) {
    throw new Error('A reason is required for stock adjustments.');
  }

  const direction: AdjustmentDirection =
    input.adjustmentType === 'Damaged' || input.adjustmentType === 'Lost'
      ? 'out'
      : input.direction;

  const adjustmentId = crypto.randomUUID();
  const adjustmentRef = computeNextSequentialRef(
    existingAdjustments,
    (a) => a.adjustmentRef,
    'ADJ'
  );

  let updatedBatches = [...allBatches];
  let totalCost = 0;
  let batchesAffected: SaleBatchConsumption[] = [];

  if (direction === 'out') {
    const plan = computeFifoSalePlan(
      [
        {
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          quantity: qty,
          sellingPricePerUnit: 0,
        },
      ],
      updatedBatches
    );

    batchesAffected = plan.items[0].batchesConsumed;
    totalCost = plan.cogs;

    const deltaMap = new Map(plan.batchDeltas.map((d) => [d.batchId, d.newRemainingQty]));
    updatedBatches = updatedBatches.map((b) =>
      deltaMap.has(b.id) ? { ...b, remainingQty: deltaMap.get(b.id)! } : b
    );

    for (const delta of plan.batchDeltas) {
      await db.batches.update(delta.batchId, { remainingQty: delta.newRemainingQty });
    }
  } else {
    // Positive 'Other' surplus: create an adjustment batch so batch totals & reconciliation stay balanced
    const productBatches = sortBatchesFifo(
      updatedBatches.filter((b) => b.productId === product.id)
    );
    const fallbackCost =
      productBatches[productBatches.length - 1]?.landedCostPerUnit ?? 0;
    const unitCost =
      input.surplusUnitCost !== undefined
        ? parseWholeKsh(input.surplusUnitCost)
        : fallbackCost;

    const newBatchId = crypto.randomUUID();
    const newBatch: InventoryBatch = {
      id: newBatchId,
      purchaseId: `ADJ:${adjustmentId}`,
      productId: product.id,
      purchaseDate: input.adjustmentDate,
      supplierReference: adjustmentRef,
      initialQty: qty,
      remainingQty: qty,
      unitPurchaseCost: unitCost,
      allocatedShippingPerUnit: 0,
      allocatedOtherPerUnit: 0,
      allocatedShippingTotal: 0,
      allocatedOtherTotal: 0,
      landedCostPerUnit: unitCost,
      createdAt: now,
    };

    await db.batches.add(newBatch);
    updatedBatches.push(newBatch);

    totalCost = qty * unitCost;
    batchesAffected = [
      {
        batchId: newBatchId,
        purchaseId: newBatch.purchaseId,
        purchaseDate: input.adjustmentDate,
        supplierReference: adjustmentRef,
        quantity: qty,
        landedCostPerUnit: unitCost,
        totalCost,
      },
    ];
  }

  const isLoss =
    input.adjustmentType === 'Damaged' || input.adjustmentType === 'Lost';

  const adjustment: StockAdjustment = {
    id: adjustmentId,
    adjustmentRef,
    productId: product.id,
    productName: product.name,
    sku: product.sku,
    adjustmentType: input.adjustmentType,
    direction,
    quantity: qty,
    signedQuantity: direction === 'out' ? -qty : qty,
    adjustmentDate: input.adjustmentDate,
    reason: cleanReason,
    totalCost,
    isLoss,
    batchesAffected,
    stockCountId: input.stockCountId,
    createdAt: now,
  };

  await db.stockAdjustments.add(adjustment);

  return { adjustment, updatedBatches };
}

export async function recordStockAdjustment(
  input: RecordStockAdjustmentInput
): Promise<StockAdjustment> {
  const now = getNairobiTimestamp();

  return db.transaction(
    'rw',
    [db.products, db.batches, db.stockAdjustments],
    async () => {
      const products = await db.products.toArray();
      const productsMap = new Map(products.map((p) => [p.id, p]));
      const allBatches = await db.batches.toArray();
      const existingAdjustments = await db.stockAdjustments.toArray();

      const res = await applyAdjustmentInTransaction(
        input,
        allBatches,
        existingAdjustments,
        productsMap,
        now
      );
      return res.adjustment;
    }
  );
}

export interface PhysicalStockCountInput {
  countDate: string;
  notes: string;
  entries: Array<{
    productId: string;
    countedQty: number;
    adjustmentType: AdjustmentType;
    reason: string;
  }>;
}

export async function recordPhysicalStockCount(
  input: PhysicalStockCountInput
): Promise<{ stockCount: StockCount; createdAdjustments: StockAdjustment[] }> {
  const now = getNairobiTimestamp();
  if (input.entries.length === 0) {
    throw new Error('Select at least one product to count.');
  }

  return db.transaction(
    'rw',
    [db.products, db.batches, db.stockAdjustments, db.stockCounts],
    async () => {
      const products = await db.products.toArray();
      const productsMap = new Map(products.map((p) => [p.id, p]));
      let workingBatches = await db.batches.toArray();
      const workingAdjustments = await db.stockAdjustments.toArray();
      const existingCounts = await db.stockCounts.toArray();

      const stockCountId = crypto.randomUUID();
      const countRef = computeNextSequentialRef(existingCounts, (c) => c.countRef, 'CNT');

      const countItems: StockCountItem[] = [];
      const createdAdjustments: StockAdjustment[] = [];

      for (const entry of input.entries) {
        const product = productsMap.get(entry.productId);
        if (!product) throw new Error('Product not found.');

        const countedQty = parseWholeInt(entry.countedQty, 0);
        const systemQty = workingBatches
          .filter((b) => b.productId === product.id && b.remainingQty > 0)
          .reduce((acc, b) => acc + b.remainingQty, 0);
        const difference = countedQty - systemQty;

        let adjustmentId: string | undefined;
        if (difference !== 0) {
          const reason = entry.reason.trim();
          if (!reason) {
            throw new Error(
              `Please provide an explanation for the stock difference on ${product.name}.`
            );
          }

          const direction: AdjustmentDirection = difference < 0 ? 'out' : 'in';
          const adjType: AdjustmentType =
            direction === 'in' ? 'Other' : entry.adjustmentType;

          const res = await applyAdjustmentInTransaction(
            {
              productId: product.id,
              adjustmentType: adjType,
              direction,
              quantity: Math.abs(difference),
              adjustmentDate: input.countDate,
              reason: `${countRef}: ${reason}`,
              stockCountId,
            },
            workingBatches,
            workingAdjustments,
            productsMap,
            now
          );

          workingBatches = res.updatedBatches;
          workingAdjustments.push(res.adjustment);
          createdAdjustments.push(res.adjustment);
          adjustmentId = res.adjustment.id;
        }

        countItems.push({
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          systemQty,
          countedQty,
          difference,
          adjustmentType: difference !== 0 ? (difference > 0 ? 'Other' : entry.adjustmentType) : undefined,
          reason: entry.reason.trim(),
          adjustmentId,
        });
      }

      const stockCount: StockCount = {
        id: stockCountId,
        countRef,
        countDate: input.countDate,
        notes: input.notes.trim(),
        items: countItems,
        createdAt: now,
      };

      await db.stockCounts.add(stockCount);
      return { stockCount, createdAdjustments };
    }
  );
}

// ============================================================================
// PHASE 4: EXPENSES, CATEGORIES, NON-OPERATING ITEMS & SUPPLIER PAYMENTS
// ============================================================================

export async function ensureDefaultExpenseCategories(): Promise<void> {
  const existing = await db.expenseCategories.toArray();
  const existingKeys = new Set(existing.map((c) => `${c.entryKind}::${c.name.toLowerCase()}`));
  const now = getNairobiTimestamp();

  const toAdd: ExpenseCategory[] = [];

  for (const name of DEFAULT_OPERATING_CATEGORY_NAMES) {
    if (!existingKeys.has(`operating_expense::${name.toLowerCase()}`)) {
      toAdd.push({
        id: `cat-op-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        name,
        entryKind: 'operating_expense',
        isDefault: true,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  for (const name of DEFAULT_OTHER_INCOME_CATEGORY_NAMES) {
    if (!existingKeys.has(`other_income::${name.toLowerCase()}`)) {
      toAdd.push({
        id: `cat-oi-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        name,
        entryKind: 'other_income',
        isDefault: true,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  for (const name of DEFAULT_OTHER_EXPENSE_CATEGORY_NAMES) {
    if (!existingKeys.has(`other_expense::${name.toLowerCase()}`)) {
      toAdd.push({
        id: `cat-oe-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        name,
        entryKind: 'other_expense',
        isDefault: true,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  if (toAdd.length > 0) {
    await db.expenseCategories.bulkPut(toAdd);
  }
}

export async function addCustomExpenseCategory(
  name: string,
  entryKind: EntryKind
): Promise<ExpenseCategory> {
  const cleanName = name.trim();
  if (!cleanName) throw new Error('Category name is required.');

  const existing = await db.expenseCategories.toArray();
  const duplicate = existing.some(
    (c) => c.entryKind === entryKind && c.name.toLowerCase() === cleanName.toLowerCase()
  );
  if (duplicate) {
    throw new Error(`Category "${cleanName}" already exists.`);
  }

  const now = getNairobiTimestamp();
  const category: ExpenseCategory = {
    id: crypto.randomUUID(),
    name: cleanName,
    entryKind,
    isDefault: false,
    isArchived: false,
    createdAt: now,
    updatedAt: now,
  };
  await db.expenseCategories.add(category);
  return category;
}

export async function renameCustomExpenseCategory(
  categoryId: string,
  newName: string
): Promise<void> {
  const cleanName = newName.trim();
  if (!cleanName) throw new Error('Category name cannot be empty.');

  const cat = await db.expenseCategories.get(categoryId);
  if (!cat) throw new Error('Category not found.');
  if (cat.isDefault) {
    throw new Error('Default categories cannot be renamed.');
  }

  const all = await db.expenseCategories.toArray();
  const duplicate = all.some(
    (c) =>
      c.id !== categoryId &&
      c.entryKind === cat.entryKind &&
      c.name.toLowerCase() === cleanName.toLowerCase()
  );
  if (duplicate) {
    throw new Error(`Another category named "${cleanName}" already exists.`);
  }

  await db.expenseCategories.update(categoryId, {
    name: cleanName,
    updatedAt: getNairobiTimestamp(),
  });
}

export async function toggleArchiveExpenseCategory(
  categoryId: string,
  isArchived: boolean
): Promise<void> {
  const cat = await db.expenseCategories.get(categoryId);
  if (!cat) throw new Error('Category not found.');
  if (cat.isDefault) {
    throw new Error('Default categories cannot be archived.');
  }
  await db.expenseCategories.update(categoryId, {
    isArchived,
    updatedAt: getNairobiTimestamp(),
  });
}

export interface RecordExpenseInput {
  entryKind: EntryKind;
  description: string;
  categoryId: string;
  amount: number; // integer KSh
  date: string; // YYYY-MM-DD
  paymentMethod: SalePaymentMethod;
  recipient: string;
  referenceNumber: string;
  notes: string;
  receiptPhotoDataUrl?: string;
}

function entryRefPrefixForKind(kind: EntryKind): string {
  if (kind === 'other_income') return 'OI';
  if (kind === 'other_expense') return 'OE';
  return 'EXP';
}

export async function recordExpense(input: RecordExpenseInput): Promise<ExpenseEntry> {
  const now = getNairobiTimestamp();
  const description = input.description.trim();
  if (!description) throw new Error('Description is required.');

  const amount = parseWholeKsh(input.amount);
  if (amount <= 0) throw new Error('Amount must be greater than KSh 0.');

  return db.transaction(
    'rw',
    [db.expenses, db.expenseCategories],
    async () => {
      const category = await db.expenseCategories.get(input.categoryId);
      if (!category) throw new Error('Select a valid category.');

      const prefix = entryRefPrefixForKind(input.entryKind);
      const existingOfKind = await db.expenses
        .where('entryKind')
        .equals(input.entryKind)
        .toArray();
      const entryRef = computeNextSequentialRef(existingOfKind, (e) => e.entryRef, prefix);

      const entry: ExpenseEntry = {
        id: crypto.randomUUID(),
        entryRef,
        entryKind: input.entryKind,
        description,
        categoryId: category.id,
        categoryName: category.name,
        amount,
        date: input.date || getNairobiTodayDate(),
        paymentMethod: input.paymentMethod,
        recipient: input.recipient.trim(),
        referenceNumber: input.referenceNumber.trim(),
        notes: input.notes.trim(),
        receiptPhotoDataUrl: input.receiptPhotoDataUrl,
        status: 'active',
        createdAt: now,
      };

      await db.expenses.add(entry);
      return entry;
    }
  );
}

export async function reverseAndDeleteExpense(
  entryId: string,
  reason = 'Expense deleted by user'
): Promise<ExpenseReversal> {
  const now = getNairobiTimestamp();

  return db.transaction('rw', [db.expenses, db.expenseReversals], async () => {
    const entry = await db.expenses.get(entryId);
    if (!entry) throw new Error('Expense record not found.');
    if (entry.status === 'reversed') {
      throw new Error('This record has already been reversed.');
    }

    const reversalId = crypto.randomUUID();
    const reversal: ExpenseReversal = {
      id: reversalId,
      originalEntryId: entry.id,
      originalEntryRef: entry.entryRef,
      entryKind: entry.entryKind,
      reversalType: 'delete',
      reversedAmount: entry.amount,
      reason: reason.trim() || 'Entry deleted',
      isDemo: entry.isDemo ? true : undefined,
      createdAt: now,
    };

    await db.expenseReversals.add(reversal);
    await db.expenses.update(entry.id, {
      status: 'reversed',
      reversalId,
      reversedAt: now,
    });

    return reversal;
  });
}

export async function reverseAndEditExpense(
  originalEntryId: string,
  newInput: RecordExpenseInput,
  reason = 'Entry edited'
): Promise<{ replacementEntry: ExpenseEntry; reversal: ExpenseReversal }> {
  const now = getNairobiTimestamp();
  const description = newInput.description.trim();
  if (!description) throw new Error('Description is required.');

  const amount = parseWholeKsh(newInput.amount);
  if (amount <= 0) throw new Error('Amount must be greater than KSh 0.');

  return db.transaction(
    'rw',
    [db.expenses, db.expenseReversals, db.expenseCategories],
    async () => {
      const original = await db.expenses.get(originalEntryId);
      if (!original) throw new Error('Original entry not found.');
      if (original.status === 'reversed') {
        throw new Error('Cannot edit an already reversed entry.');
      }

      const category = await db.expenseCategories.get(newInput.categoryId);
      if (!category) throw new Error('Select a valid category.');

      const prefix = entryRefPrefixForKind(newInput.entryKind);
      const existingOfKind = await db.expenses
        .where('entryKind')
        .equals(newInput.entryKind)
        .toArray();
      const replacementRef = computeNextSequentialRef(
        existingOfKind,
        (e) => e.entryRef,
        prefix
      );

      const replacementId = crypto.randomUUID();
      const reversalId = crypto.randomUUID();

      const replacementEntry: ExpenseEntry = {
        id: replacementId,
        entryRef: replacementRef,
        entryKind: newInput.entryKind,
        description,
        categoryId: category.id,
        categoryName: category.name,
        amount,
        date: newInput.date || getNairobiTodayDate(),
        paymentMethod: newInput.paymentMethod,
        recipient: newInput.recipient.trim(),
        referenceNumber: newInput.referenceNumber.trim(),
        notes: newInput.notes.trim(),
        receiptPhotoDataUrl: newInput.receiptPhotoDataUrl,
        status: 'active',
        replacesEntryId: original.id,
        replacesEntryRef: original.entryRef,
        isDemo: original.isDemo ? true : undefined,
        createdAt: now,
      };

      const reversal: ExpenseReversal = {
        id: reversalId,
        originalEntryId: original.id,
        originalEntryRef: original.entryRef,
        entryKind: original.entryKind,
        reversalType: 'edit',
        replacementEntryId: replacementId,
        replacementEntryRef: replacementRef,
        reversedAmount: original.amount,
        reason: reason.trim() || `Edited and replaced by ${replacementRef}`,
        isDemo: original.isDemo ? true : undefined,
        createdAt: now,
      };

      await db.expenses.add(replacementEntry);
      await db.expenseReversals.add(reversal);
      await db.expenses.update(original.id, {
        status: 'reversed',
        reversalId,
        reversedAt: now,
        replacedByEntryId: replacementId,
        replacedByEntryRef: replacementRef,
      });

      return { replacementEntry, reversal };
    }
  );
}

export interface RecordSupplierPaymentInput {
  purchaseId: string;
  amount: number; // integer KSh
  paymentMethod: SalePaymentMethod;
  paymentDate: string; // YYYY-MM-DD
  note: string;
}

export async function recordSupplierPayment(
  input: RecordSupplierPaymentInput
): Promise<SupplierPayment> {
  const now = getNairobiTimestamp();
  const cleanAmount = parseWholeKsh(input.amount);
  if (cleanAmount <= 0) {
    throw new Error('Payment amount must be greater than KSh 0.');
  }

  return db.transaction('rw', [db.purchases, db.supplierPayments], async () => {
    const purchase = await db.purchases.get(input.purchaseId);
    if (!purchase) throw new Error('Stock purchase not found.');
    if (getPurchaseOrderStatus(purchase) === 'cancelled') {
      throw new Error('Cannot record supplier payment for a cancelled order.');
    }

    const existingForPurchase = await db.supplierPayments
      .where('purchaseId')
      .equals(purchase.id)
      .toArray();
    const summary = getPurchasePaymentSummary(purchase, existingForPurchase);

    if (summary.outstandingBalance <= 0) {
      throw new Error('This stock purchase is already settled.');
    }
    if (cleanAmount > summary.outstandingBalance) {
      throw new Error(
        `Payment exceeds remaining supplier balance of KSh ${summary.outstandingBalance.toLocaleString('en-KE')}.`
      );
    }

    const allSupplierPayments = await db.supplierPayments.toArray();
    const paymentRef = computeNextSequentialRef(allSupplierPayments, (p) => p.paymentRef, 'SP');

    const newAmountPaid = summary.amountPaid + cleanAmount;
    const newOutstanding = Math.max(0, summary.totalAmount - newAmountPaid);
    const newStatus: PaymentStatus = newOutstanding === 0 ? 'paid' : 'partial';

    const paymentDate = input.paymentDate || getNairobiTodayDate();
    const payment: SupplierPayment = {
      id: crypto.randomUUID(),
      paymentRef,
      purchaseId: purchase.id,
      supplierName: purchase.supplierName,
      supplierReference: purchase.supplierReference,
      amount: cleanAmount,
      paymentMethod: input.paymentMethod,
      paymentDate,
      paidAt: now,
      note: input.note.trim() || 'Supplier balance payment',
      isInitial: false,
      isDemo: purchase.isDemo ? true : undefined,
      createdAt: now,
    };

    await db.supplierPayments.add(payment);
    await db.purchases.update(purchase.id, {
      amountPaid: newAmountPaid,
      outstandingBalance: newOutstanding,
      paymentStatus: newStatus,
    });

    return payment;
  });
}

// ============================================================================
// PHASE 7: OWNER CAPITAL ENTRIES (NOT REVENUE OR INCOME)
// ============================================================================

export interface RecordOwnerCapitalInput {
  amount: number; // integer KSh
  entryDate: string; // YYYY-MM-DD (Africa/Nairobi)
  note: string;
}

export async function addOwnerCapitalEntry(
  input: RecordOwnerCapitalInput
): Promise<OwnerCapitalEntry> {
  const cleanAmount = parseWholeKsh(input.amount);
  if (cleanAmount <= 0) {
    throw new Error('Capital amount must be greater than KSh 0.');
  }
  const entryDate = input.entryDate || getNairobiTodayDate();
  const now = getNairobiTimestamp();

  return db.transaction('rw', db.ownerCapital, async () => {
    const existing = await db.ownerCapital.toArray();
    const entryRef = computeNextSequentialRef(existing, (e) => e.entryRef, 'CAP');
    const entry: OwnerCapitalEntry = {
      id: crypto.randomUUID(),
      entryRef,
      amount: cleanAmount,
      entryDate,
      note: input.note.trim() || 'Owner capital investment',
      createdAt: now,
    };
    await db.ownerCapital.add(entry);
    return entry;
  });
}

export async function deleteOwnerCapitalEntry(id: string): Promise<void> {
  await db.ownerCapital.delete(id);
}

// ============================================================================
// OWNER WITHDRAWAL ENTRIES (REDUCES CASH ON HAND ONLY, NEVER EXPENSE OR PROFIT)
// ============================================================================

export interface RecordOwnerWithdrawalInput {
  amount: number; // integer KSh
  entryDate: string; // YYYY-MM-DD (Africa/Nairobi)
  note: string;
}

export async function addOwnerWithdrawalEntry(
  input: RecordOwnerWithdrawalInput
): Promise<OwnerWithdrawalEntry> {
  const cleanAmount = parseWholeKsh(input.amount);
  if (cleanAmount <= 0) {
    throw new Error('Withdrawal amount must be greater than KSh 0.');
  }
  const entryDate = input.entryDate || getNairobiTodayDate();
  const now = getNairobiTimestamp();

  return db.transaction('rw', db.ownerWithdrawals, async () => {
    const existing = await db.ownerWithdrawals.toArray();
    const entryRef = computeNextSequentialRef(existing, (e) => e.entryRef, 'WDR');
    const entry: OwnerWithdrawalEntry = {
      id: crypto.randomUUID(),
      entryRef,
      amount: cleanAmount,
      entryDate,
      note: input.note.trim() || 'Owner withdrawal',
      createdAt: now,
    };
    await db.ownerWithdrawals.add(entry);
    return entry;
  });
}

export async function deleteOwnerWithdrawalEntry(id: string): Promise<void> {
  await db.ownerWithdrawals.delete(id);
}

// ============================================================================
// JSON BACKUP EXPORT & RESTORE (SUPPORTS v1 THROUGH v8)
// ============================================================================

function isSafeImageDataUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  return /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(trimmed);
}

export async function exportBackupPayload(): Promise<BackupPayload> {
  const exportedAt = getNairobiTimestamp();
  await updateAppSettings({ lastBackupAt: exportedAt });

  const [
    products,
    purchases,
    batches,
    sales,
    salePayments,
    saleReversals,
    customerReturns,
    stockAdjustments,
    stockCounts,
    expenseCategories,
    expenses,
    expenseReversals,
    supplierPayments,
    ownerCapital,
    ownerWithdrawals,
    priceChangeReminders,
    settings,
  ] = await Promise.all([
    db.products.toArray(),
    db.purchases.toArray(),
    db.batches.toArray(),
    db.sales.toArray(),
    db.salePayments.toArray(),
    db.saleReversals.toArray(),
    db.customerReturns.toArray(),
    db.stockAdjustments.toArray(),
    db.stockCounts.toArray(),
    db.expenseCategories.toArray(),
    db.expenses.toArray(),
    db.expenseReversals.toArray(),
    db.supplierPayments.toArray(),
    db.ownerCapital.toArray(),
    db.ownerWithdrawals.toArray(),
    db.priceChangeReminders.toArray(),
    db.settings.toArray(),
  ]);

  return {
    app: 'My Business Manager',
    schemaVersion: 8,
    exportedAt,
    currency: 'KSh',
    timezone: 'Africa/Nairobi',
    data: {
      products,
      purchases,
      batches,
      sales,
      salePayments,
      saleReversals,
      customerReturns,
      stockAdjustments,
      stockCounts,
      expenseCategories,
      expenses,
      expenseReversals,
      supplierPayments,
      ownerCapital,
      ownerWithdrawals,
      priceChangeReminders,
      settings: settings.length > 0 ? settings : [{ ...DEFAULT_SETTINGS, lastBackupAt: exportedAt }],
    },
  };
}

export interface BackupPreviewSummary {
  schemaVersion: number;
  exportedAt: string;
  productsCount: number;
  purchasesCount: number;
  batchesCount: number;
  salesCount: number;
  returnsCount: number;
  adjustmentsCount: number;
  expensesCount: number;
  supplierPaymentsCount: number;
  ownerCapitalCount: number;
  ownerWithdrawalsCount: number;
  productImagesCount: number;
  receiptPhotosCount: number;
  excludedMediaCount: number;
  payload: BackupPayload;
}

export function validateBackupJson(rawText: string): BackupPreviewSummary {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid backup structure.');
  }

  const candidate = parsed as Partial<BackupPayload>;
  if (
    candidate.app !== 'My Business Manager' ||
    (candidate.schemaVersion !== 1 &&
      candidate.schemaVersion !== 2 &&
      candidate.schemaVersion !== 3 &&
      candidate.schemaVersion !== 4 &&
      candidate.schemaVersion !== 5 &&
      candidate.schemaVersion !== 6 &&
      candidate.schemaVersion !== 7 &&
      candidate.schemaVersion !== 8) ||
    !candidate.data
  ) {
    throw new Error('Unrecognized backup format or unsupported schema version.');
  }

  const {
    products,
    purchases,
    batches,
    sales,
    salePayments,
    saleReversals,
    customerReturns,
    stockAdjustments,
    stockCounts,
    expenseCategories,
    expenses,
    expenseReversals,
    supplierPayments,
    ownerCapital,
    ownerWithdrawals,
    priceChangeReminders,
    settings,
  } = candidate.data;
  if (!Array.isArray(products) || !Array.isArray(purchases) || !Array.isArray(batches)) {
    throw new Error('Backup data is missing required product, purchase, or batch collections.');
  }

  let productImagesCount = 0;
  let receiptPhotosCount = 0;
  let excludedMediaCount = 0;

  const sanitizedProducts: Product[] = products.map((p) => {
    const hasRawImg = typeof p.imageDataUrl === 'string' && p.imageDataUrl.trim().length > 0;
    const validImg = isSafeImageDataUrl(p.imageDataUrl) ? p.imageDataUrl.trim() : undefined;
    if (validImg) productImagesCount += 1;
    else if (hasRawImg) excludedMediaCount += 1;

    return {
      ...p,
      id: String(p.id),
      name: String(p.name ?? ''),
      sku: String(p.sku ?? ''),
      category: String(p.category ?? 'General'),
      supplier: String(p.supplier ?? ''),
      description: String(p.description ?? ''),
      imageDataUrl: validImg,
      minStockAlert: parseWholeInt(p.minStockAlert, 0),
      targetMarkupPct: parseWholeInt(p.targetMarkupPct, 0),
      sellingPrice:
        typeof p.sellingPrice === 'number' && Number.isFinite(p.sellingPrice)
          ? parseWholeKsh(p.sellingPrice)
          : undefined,
      defaultSourceType:
        p.defaultSourceType === 'import_sea' || p.defaultSourceType === 'import_air'
          ? p.defaultSourceType
          : 'local',
      createdAt: String(p.createdAt ?? getNairobiTimestamp()),
      updatedAt: String(p.updatedAt ?? getNairobiTimestamp()),
    };
  });

  const sanitizedPurchases: StockPurchase[] = purchases.map((pur) => {
    const sourceType: PurchaseSourceType =
      pur.sourceType === 'import_sea' || pur.sourceType === 'import_air'
        ? pur.sourceType
        : 'local';
    const orderStatus: PurchaseOrderStatus =
      pur.orderStatus === 'ordered' ||
      pur.orderStatus === 'shipped' ||
      pur.orderStatus === 'arrived' ||
      pur.orderStatus === 'received' ||
      pur.orderStatus === 'cancelled'
        ? pur.orderStatus
        : 'arrived';

    return {
      ...pur,
      id: String(pur.id),
      sourceType,
      orderStatus,
      orderDate: pur.orderDate ? String(pur.orderDate) : String(pur.purchaseDate),
      arrivalDate:
        pur.arrivalDate
          ? String(pur.arrivalDate)
          : orderStatus === 'arrived' || orderStatus === 'received'
            ? String(pur.purchaseDate)
            : undefined,
      amountPaid:
        typeof pur.amountPaid === 'number' ? parseWholeKsh(pur.amountPaid) : undefined,
      outstandingBalance:
        orderStatus === 'cancelled'
          ? 0
          : typeof pur.outstandingBalance === 'number'
            ? parseWholeKsh(pur.outstandingBalance)
            : undefined,
      shippingTotal: parseWholeKsh(pur.shippingTotal),
      otherCostsTotal: parseWholeKsh(pur.otherCostsTotal),
      totalPurchaseCost: parseWholeKsh(pur.totalPurchaseCost),
      totalLandedCost: parseWholeKsh(pur.totalLandedCost),
      items: Array.isArray(pur.items)
        ? pur.items.map((item) => ({
            ...item,
            quantity: parseWholeInt(item.quantity, 1),
            unitPurchaseCost: parseWholeKsh(item.unitPurchaseCost),
            linePurchaseCost: parseWholeKsh(item.linePurchaseCost),
            allocatedShippingTotal: parseWholeKsh(item.allocatedShippingTotal),
            allocatedOtherTotal: parseWholeKsh(item.allocatedOtherTotal),
            allocatedShippingPerUnit: parseWholeKsh(item.allocatedShippingPerUnit),
            allocatedOtherPerUnit: parseWholeKsh(item.allocatedOtherPerUnit),
            landedCostPerUnit: parseWholeKsh(item.landedCostPerUnit),
            lineLandedCostTotal: parseWholeKsh(item.lineLandedCostTotal),
          }))
        : [],
    };
  });

  const sanitizedBatches: InventoryBatch[] = batches.map((b) => ({
    ...b,
    id: String(b.id),
    purchaseId: String(b.purchaseId),
    productId: String(b.productId),
    initialQty: parseWholeInt(b.initialQty, 0),
    remainingQty: parseWholeInt(b.remainingQty, 0),
    unitPurchaseCost: parseWholeKsh(b.unitPurchaseCost),
    allocatedShippingPerUnit: parseWholeKsh(b.allocatedShippingPerUnit),
    allocatedOtherPerUnit: parseWholeKsh(b.allocatedOtherPerUnit),
    allocatedShippingTotal: parseWholeKsh(b.allocatedShippingTotal),
    allocatedOtherTotal: parseWholeKsh(b.allocatedOtherTotal),
    landedCostPerUnit: parseWholeKsh(b.landedCostPerUnit),
  }));

  const sanitizedSales: Sale[] = Array.isArray(sales)
    ? sales.map((s) => {
        const revenue = parseWholeKsh(s.revenue);
        const cogs = parseWholeKsh(s.cogs);
        const grossProfit = revenue - cogs;
        const amountPaid = parseWholeKsh(s.amountPaid);
        const outstandingBalance = Math.max(0, revenue - amountPaid);
        return {
          ...s,
          id: String(s.id),
          saleRef: String(s.saleRef ?? 'S-0001'),
          customerName: String(s.customerName ?? ''),
          saleDateTime: String(s.saleDateTime ?? getNairobiTimestamp()),
          saleDate: String(s.saleDate ?? extractDatePart(String(s.saleDateTime ?? ''))),
          subtotal: parseWholeKsh(s.subtotal),
          discount: parseWholeKsh(s.discount),
          revenue,
          cogs,
          grossProfit,
          marginPct: computeMarginPct(revenue, cogs),
          amountPaid,
          outstandingBalance,
          paymentStatus:
            outstandingBalance === 0 ? 'paid' : amountPaid > 0 ? 'partial' : 'unpaid',
          status: s.status === 'reversed' ? 'reversed' : 'active',
          items: Array.isArray(s.items)
            ? s.items.map((item) => ({
                ...item,
                quantity: parseWholeInt(item.quantity, 1),
                sellingPricePerUnit: parseWholeKsh(item.sellingPricePerUnit),
                lineRevenue: parseWholeKsh(item.lineRevenue),
                lineCogs: parseWholeKsh(item.lineCogs),
                batchesConsumed: Array.isArray(item.batchesConsumed)
                  ? item.batchesConsumed.map((bc) => ({
                      ...bc,
                      quantity: parseWholeInt(bc.quantity, 0),
                      landedCostPerUnit: parseWholeKsh(bc.landedCostPerUnit),
                      totalCost: parseWholeKsh(bc.totalCost),
                    }))
                  : [],
              }))
            : [],
        };
      })
    : [];

  const sanitizedPayments: SalePayment[] = Array.isArray(salePayments)
    ? salePayments.map((p) => ({
        ...p,
        id: String(p.id),
        saleId: String(p.saleId),
        saleRef: String(p.saleRef ?? ''),
        amount: parseWholeKsh(p.amount),
      }))
    : [];

  const sanitizedReversals: SaleReversal[] = Array.isArray(saleReversals)
    ? saleReversals.map((r) => ({
        ...r,
        id: String(r.id),
        originalSaleId: String(r.originalSaleId),
        reversedRevenue: parseWholeKsh(r.reversedRevenue),
        reversedCogs: parseWholeKsh(r.reversedCogs),
      }))
    : [];

  const sanitizedReturns: CustomerReturn[] = Array.isArray(customerReturns)
    ? customerReturns.map((r) => ({
        ...r,
        id: String(r.id),
        returnRef: String(r.returnRef ?? 'R-0001'),
        saleId: String(r.saleId),
        saleRef: String(r.saleRef ?? ''),
        refundAmount: parseWholeKsh(r.refundAmount),
        cogsReduced: parseWholeKsh(r.cogsReduced),
        balanceReduced: parseWholeKsh(r.balanceReduced),
        cashRefundOut: parseWholeKsh(r.cashRefundOut),
      }))
    : [];

  const sanitizedAdjustments: StockAdjustment[] = Array.isArray(stockAdjustments)
    ? stockAdjustments.map((a) => ({
        ...a,
        id: String(a.id),
        adjustmentRef: String(a.adjustmentRef ?? 'ADJ-0001'),
        productId: String(a.productId),
        quantity: parseWholeInt(a.quantity, 0),
        totalCost: parseWholeKsh(a.totalCost),
      }))
    : [];

  const sanitizedCounts: StockCount[] = Array.isArray(stockCounts)
    ? stockCounts.map((c) => ({
        ...c,
        id: String(c.id),
        countRef: String(c.countRef ?? 'CNT-0001'),
      }))
    : [];

  const sanitizedCategories: ExpenseCategory[] = Array.isArray(expenseCategories)
    ? expenseCategories.map((c) => ({
        ...c,
        id: String(c.id),
        name: String(c.name ?? 'Other'),
        entryKind:
          c.entryKind === 'other_income' || c.entryKind === 'other_expense'
            ? c.entryKind
            : 'operating_expense',
        isDefault: Boolean(c.isDefault),
        isArchived: Boolean(c.isArchived),
      }))
    : [];

  const sanitizedExpenses: ExpenseEntry[] = Array.isArray(expenses)
    ? expenses.map((e) => {
        const hasRawReceipt =
          typeof e.receiptPhotoDataUrl === 'string' && e.receiptPhotoDataUrl.trim().length > 0;
        const validReceipt = isSafeImageDataUrl(e.receiptPhotoDataUrl)
          ? e.receiptPhotoDataUrl.trim()
          : undefined;
        if (validReceipt) receiptPhotosCount += 1;
        else if (hasRawReceipt) excludedMediaCount += 1;

        return {
          ...e,
          id: String(e.id),
          entryRef: String(e.entryRef ?? 'EXP-0001'),
          entryKind:
            e.entryKind === 'other_income' || e.entryKind === 'other_expense'
              ? e.entryKind
              : 'operating_expense',
          description: String(e.description ?? ''),
          categoryId: String(e.categoryId ?? ''),
          categoryName: String(e.categoryName ?? 'Other'),
          amount: parseWholeKsh(e.amount),
          date: String(e.date ?? getNairobiTodayDate()),
          recipient: String(e.recipient ?? ''),
          referenceNumber: String(e.referenceNumber ?? ''),
          notes: String(e.notes ?? ''),
          receiptPhotoDataUrl: validReceipt,
          status: e.status === 'reversed' ? 'reversed' : 'active',
        };
      })
    : [];

  const sanitizedExpenseReversals: ExpenseReversal[] = Array.isArray(expenseReversals)
    ? expenseReversals.map((r) => ({
        ...r,
        id: String(r.id),
        originalEntryId: String(r.originalEntryId),
        reversedAmount: parseWholeKsh(r.reversedAmount),
      }))
    : [];

  const sanitizedSupplierPayments: SupplierPayment[] = Array.isArray(supplierPayments)
    ? supplierPayments.map((sp) => ({
        ...sp,
        id: String(sp.id),
        paymentRef: String(sp.paymentRef ?? 'SP-0001'),
        purchaseId: String(sp.purchaseId),
        amount: parseWholeKsh(sp.amount),
      }))
    : [];

  const sanitizedOwnerCapital: OwnerCapitalEntry[] = Array.isArray(ownerCapital)
    ? ownerCapital.map((cap, idx) => ({
        ...cap,
        id: String(cap.id),
        entryRef: String(cap.entryRef ?? `CAP-${String(idx + 1).padStart(4, '0')}`),
        amount: parseWholeKsh(cap.amount),
        entryDate: String(cap.entryDate ?? getNairobiTodayDate()),
        note: String(cap.note ?? 'Owner capital investment'),
        createdAt: String(cap.createdAt ?? getNairobiTimestamp()),
      }))
    : [];

  const sanitizedOwnerWithdrawals: OwnerWithdrawalEntry[] = Array.isArray(ownerWithdrawals)
    ? ownerWithdrawals.map((w, idx) => ({
        ...w,
        id: String(w.id),
        entryRef: String(w.entryRef ?? `WDR-${String(idx + 1).padStart(4, '0')}`),
        amount: parseWholeKsh(w.amount),
        entryDate: String(w.entryDate ?? getNairobiTodayDate()),
        note: String(w.note ?? 'Owner withdrawal'),
        createdAt: String(w.createdAt ?? getNairobiTimestamp()),
      }))
    : [];

  const sanitizedPriceChangeReminders: PriceChangeReminder[] = Array.isArray(priceChangeReminders)
    ? priceChangeReminders.map((r) => ({
        ...r,
        id: String(r.id),
        productId: String(r.productId),
        productName: String(r.productName ?? ''),
        sku: String(r.sku ?? ''),
        finishedBatchId: String(r.finishedBatchId ?? ''),
        finishedBatchCost: parseWholeKsh(r.finishedBatchCost),
        newBatchId: String(r.newBatchId ?? ''),
        newLandedCostPerUnit: parseWholeKsh(r.newLandedCostPerUnit),
        currentSellingPrice: parseWholeKsh(r.currentSellingPrice),
        suggestedPrice: parseWholeKsh(r.suggestedPrice),
        targetMarkupPct: parseWholeInt(r.targetMarkupPct, 0),
        saleId: String(r.saleId ?? ''),
        saleRef: String(r.saleRef ?? ''),
      }))
    : [];

  const sanitizedSettings: AppSettings[] =
    Array.isArray(settings) && settings.length > 0
      ? settings.map((s) => {
          const pinEnabled = Boolean(
            s.pinEnabled &&
              typeof s.pinHash === 'string' &&
              s.pinHash &&
              typeof s.pinSalt === 'string' &&
              s.pinSalt
          );
          return {
            id: 'default',
            businessName: String(s.businessName ?? 'My Business Manager'),
            theme: s.theme === 'dark' ? 'dark' : 'light',
            defaultMarkupPct: parseWholeInt(s.defaultMarkupPct ?? 100, 0),
            pinEnabled,
            pinHash: pinEnabled ? String(s.pinHash) : undefined,
            pinSalt: pinEnabled ? String(s.pinSalt) : undefined,
            pinLength:
              typeof s.pinLength === 'number' && s.pinLength >= 4 && s.pinLength <= 6
                ? Math.floor(s.pinLength)
                : 4,
            inactivityLockMinutes:
              typeof s.inactivityLockMinutes === 'number' && s.inactivityLockMinutes >= 0
                ? Math.floor(s.inactivityLockMinutes)
                : 5,
            biometricEnabled: Boolean(pinEnabled && s.biometricEnabled && s.biometricCredentialId),
            biometricCredentialId:
              pinEnabled && typeof s.biometricCredentialId === 'string'
                ? s.biometricCredentialId
                : undefined,
            backupReminderDays:
              typeof s.backupReminderDays === 'number' && s.backupReminderDays >= 0
                ? Math.floor(s.backupReminderDays)
                : 7,
            lastBackupAt: typeof s.lastBackupAt === 'string' ? s.lastBackupAt : undefined,
            reserveExpenseMonths:
              typeof s.reserveExpenseMonths === 'number' && s.reserveExpenseMonths >= 0
                ? Math.floor(s.reserveExpenseMonths)
                : 1,
            reserveExtraAmount:
              typeof s.reserveExtraAmount === 'number' ? parseWholeKsh(s.reserveExtraAmount) : 0,
            slowMoverDays:
              typeof s.slowMoverDays === 'number' && s.slowMoverDays >= 7
                ? Math.floor(s.slowMoverDays)
                : 30,
            deadStockDays:
              typeof s.deadStockDays === 'number' && s.deadStockDays >= 14
                ? Math.floor(s.deadStockDays)
                : 60,
            performanceSetupPromptDismissed: Boolean(s.performanceSetupPromptDismissed),
            excludeDemoData: Boolean(s.excludeDemoData),
            mondayBannerDismissedForWeek:
              typeof s.mondayBannerDismissedForWeek === 'string'
                ? s.mondayBannerDismissedForWeek
                : undefined,
            weeklyNotificationEnabled: Boolean(s.weeklyNotificationEnabled),
            weeklyNotificationLastSentWeek:
              typeof s.weeklyNotificationLastSentWeek === 'string'
                ? s.weeklyNotificationLastSentWeek
                : undefined,
            importSeaLeadDays:
              typeof s.importSeaLeadDays === 'number' && s.importSeaLeadDays >= 1
                ? Math.floor(s.importSeaLeadDays)
                : 45,
            importAirLeadDays:
              typeof s.importAirLeadDays === 'number' && s.importAirLeadDays >= 1
                ? Math.floor(s.importAirLeadDays)
                : 14,
            importSafetyBufferDays:
              typeof s.importSafetyBufferDays === 'number' && s.importSafetyBufferDays >= 0
                ? Math.floor(s.importSafetyBufferDays)
                : 14,
            localSafetyBufferDays:
              typeof s.localSafetyBufferDays === 'number' && s.localSafetyBufferDays >= 0
                ? Math.floor(s.localSafetyBufferDays)
                : 3,
          };
        })
      : [DEFAULT_SETTINGS];

  const normalizedPayload: BackupPayload = {
    app: 'My Business Manager',
    schemaVersion: 8,
    exportedAt: String(candidate.exportedAt ?? getNairobiTimestamp()),
    currency: 'KSh',
    timezone: 'Africa/Nairobi',
    data: {
      products: sanitizedProducts,
      purchases: sanitizedPurchases,
      batches: sanitizedBatches,
      sales: sanitizedSales,
      salePayments: sanitizedPayments,
      saleReversals: sanitizedReversals,
      customerReturns: sanitizedReturns,
      stockAdjustments: sanitizedAdjustments,
      stockCounts: sanitizedCounts,
      expenseCategories: sanitizedCategories,
      expenses: sanitizedExpenses,
      expenseReversals: sanitizedExpenseReversals,
      supplierPayments: sanitizedSupplierPayments,
      ownerCapital: sanitizedOwnerCapital,
      ownerWithdrawals: sanitizedOwnerWithdrawals,
      priceChangeReminders: sanitizedPriceChangeReminders,
      settings: sanitizedSettings,
    },
  };

  return {
    schemaVersion: candidate.schemaVersion,
    exportedAt: normalizedPayload.exportedAt,
    productsCount: sanitizedProducts.length,
    purchasesCount: sanitizedPurchases.length,
    batchesCount: sanitizedBatches.length,
    salesCount: sanitizedSales.length,
    returnsCount: sanitizedReturns.length,
    adjustmentsCount: sanitizedAdjustments.length,
    expensesCount: sanitizedExpenses.length,
    supplierPaymentsCount: sanitizedSupplierPayments.length,
    ownerCapitalCount: sanitizedOwnerCapital.length,
    ownerWithdrawalsCount: sanitizedOwnerWithdrawals.length,
    productImagesCount,
    receiptPhotosCount,
    excludedMediaCount,
    payload: normalizedPayload,
  };
}

export async function restoreBackupPayload(payload: BackupPayload): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.products,
      db.purchases,
      db.batches,
      db.sales,
      db.salePayments,
      db.saleReversals,
      db.customerReturns,
      db.stockAdjustments,
      db.stockCounts,
      db.expenseCategories,
      db.expenses,
      db.expenseReversals,
      db.supplierPayments,
      db.ownerCapital,
      db.ownerWithdrawals,
      db.priceChangeReminders,
      db.settings,
    ],
    async () => {
      await Promise.all([
        db.products.clear(),
        db.purchases.clear(),
        db.batches.clear(),
        db.sales.clear(),
        db.salePayments.clear(),
        db.saleReversals.clear(),
        db.customerReturns.clear(),
        db.stockAdjustments.clear(),
        db.stockCounts.clear(),
        db.expenseCategories.clear(),
        db.expenses.clear(),
        db.expenseReversals.clear(),
        db.supplierPayments.clear(),
        db.ownerCapital.clear(),
        db.ownerWithdrawals.clear(),
        db.priceChangeReminders.clear(),
        db.settings.clear(),
      ]);

      if (payload.data.products.length > 0) {
        await db.products.bulkPut(payload.data.products);
      }
      if (payload.data.purchases.length > 0) {
        await db.purchases.bulkPut(payload.data.purchases);
      }
      if (payload.data.batches.length > 0) {
        await db.batches.bulkPut(payload.data.batches);
      }
      if (payload.data.sales && payload.data.sales.length > 0) {
        await db.sales.bulkPut(payload.data.sales);
      }
      if (payload.data.salePayments && payload.data.salePayments.length > 0) {
        await db.salePayments.bulkPut(payload.data.salePayments);
      }
      if (payload.data.saleReversals && payload.data.saleReversals.length > 0) {
        await db.saleReversals.bulkPut(payload.data.saleReversals);
      }
      if (payload.data.customerReturns && payload.data.customerReturns.length > 0) {
        await db.customerReturns.bulkPut(payload.data.customerReturns);
      }
      if (payload.data.stockAdjustments && payload.data.stockAdjustments.length > 0) {
        await db.stockAdjustments.bulkPut(payload.data.stockAdjustments);
      }
      if (payload.data.stockCounts && payload.data.stockCounts.length > 0) {
        await db.stockCounts.bulkPut(payload.data.stockCounts);
      }
      if (payload.data.expenseCategories && payload.data.expenseCategories.length > 0) {
        await db.expenseCategories.bulkPut(payload.data.expenseCategories);
      }
      if (payload.data.expenses && payload.data.expenses.length > 0) {
        await db.expenses.bulkPut(payload.data.expenses);
      }
      if (payload.data.expenseReversals && payload.data.expenseReversals.length > 0) {
        await db.expenseReversals.bulkPut(payload.data.expenseReversals);
      }
      if (payload.data.supplierPayments && payload.data.supplierPayments.length > 0) {
        await db.supplierPayments.bulkPut(payload.data.supplierPayments);
      }
      if (payload.data.ownerCapital && payload.data.ownerCapital.length > 0) {
        await db.ownerCapital.bulkPut(payload.data.ownerCapital);
      }
      if (payload.data.ownerWithdrawals && payload.data.ownerWithdrawals.length > 0) {
        await db.ownerWithdrawals.bulkPut(payload.data.ownerWithdrawals);
      }
      if (payload.data.priceChangeReminders && payload.data.priceChangeReminders.length > 0) {
        await db.priceChangeReminders.bulkPut(payload.data.priceChangeReminders);
      }
      if (payload.data.settings.length > 0) {
        await db.settings.bulkPut(payload.data.settings);
      } else {
        await db.settings.put(DEFAULT_SETTINGS);
      }
    }
  );
  await ensureDefaultExpenseCategories();
}

export async function clearAllBusinessData(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.products,
      db.purchases,
      db.batches,
      db.sales,
      db.salePayments,
      db.saleReversals,
      db.customerReturns,
      db.stockAdjustments,
      db.stockCounts,
      db.expenses,
      db.expenseReversals,
      db.supplierPayments,
      db.ownerCapital,
      db.ownerWithdrawals,
      db.priceChangeReminders,
    ],
    async () => {
      await Promise.all([
        db.products.clear(),
        db.purchases.clear(),
        db.batches.clear(),
        db.sales.clear(),
        db.salePayments.clear(),
        db.saleReversals.clear(),
        db.customerReturns.clear(),
        db.stockAdjustments.clear(),
        db.stockCounts.clear(),
        db.expenses.clear(),
        db.expenseReversals.clear(),
        db.supplierPayments.clear(),
        db.ownerCapital.clear(),
        db.ownerWithdrawals.clear(),
        db.priceChangeReminders.clear(),
      ]);
    }
  );
}

// ============================================================================
// PHASE 5: DEMONSTRATION DATA LOAD & ISOLATED REMOVAL
// ============================================================================

async function removeDemoRecordsInTransaction(): Promise<number> {
  const [
    products,
    purchases,
    batches,
    sales,
    salePayments,
    saleReversals,
    customerReturns,
    stockAdjustments,
    stockCounts,
    expenseCategories,
    expenses,
    expenseReversals,
    supplierPayments,
    ownerCapital,
    ownerWithdrawals,
    priceChangeReminders,
  ] = await Promise.all([
    db.products.toArray(),
    db.purchases.toArray(),
    db.batches.toArray(),
    db.sales.toArray(),
    db.salePayments.toArray(),
    db.saleReversals.toArray(),
    db.customerReturns.toArray(),
    db.stockAdjustments.toArray(),
    db.stockCounts.toArray(),
    db.expenseCategories.toArray(),
    db.expenses.toArray(),
    db.expenseReversals.toArray(),
    db.supplierPayments.toArray(),
    db.ownerCapital.toArray(),
    db.ownerWithdrawals.toArray(),
    db.priceChangeReminders.toArray(),
  ]);

  const demoProductIds = new Set(products.filter((r) => r.isDemo === true).map((r) => r.id));
  const demoPurchaseIds = new Set(purchases.filter((r) => r.isDemo === true).map((r) => r.id));
  const demoSaleIds = new Set(sales.filter((r) => r.isDemo === true).map((r) => r.id));
  const demoExpenseIds = new Set(expenses.filter((r) => r.isDemo === true).map((r) => r.id));

  const batchIdsToDelete = batches
    .filter((b) => b.isDemo === true || demoPurchaseIds.has(b.purchaseId))
    .map((b) => b.id);
  const salePaymentIdsToDelete = salePayments
    .filter((p) => p.isDemo === true || demoSaleIds.has(p.saleId))
    .map((p) => p.id);
  const saleReversalIdsToDelete = saleReversals
    .filter((r) => r.isDemo === true || demoSaleIds.has(r.originalSaleId))
    .map((r) => r.id);
  const returnIdsToDelete = customerReturns
    .filter((r) => r.isDemo === true || demoSaleIds.has(r.saleId))
    .map((r) => r.id);
  const adjIdsToDelete = stockAdjustments
    .filter((a) => a.isDemo === true)
    .map((a) => a.id);
  const countIdsToDelete = stockCounts.filter((c) => c.isDemo === true).map((c) => c.id);
  const catIdsToDelete = expenseCategories.filter((c) => c.isDemo === true).map((c) => c.id);
  const expReversalIdsToDelete = expenseReversals
    .filter((r) => r.isDemo === true || demoExpenseIds.has(r.originalEntryId))
    .map((r) => r.id);
  const spIdsToDelete = supplierPayments
    .filter((sp) => sp.isDemo === true || demoPurchaseIds.has(sp.purchaseId))
    .map((sp) => sp.id);
  const capIdsToDelete = ownerCapital.filter((c) => c.isDemo === true).map((c) => c.id);
  const wdrIdsToDelete = ownerWithdrawals.filter((w) => w.isDemo === true).map((w) => w.id);
  const remIdsToDelete = priceChangeReminders
    .filter(
      (r) => r.isDemo === true || demoSaleIds.has(r.saleId) || demoProductIds.has(r.productId)
    )
    .map((r) => r.id);

  await Promise.all([
    db.products.bulkDelete(Array.from(demoProductIds)),
    db.purchases.bulkDelete(Array.from(demoPurchaseIds)),
    db.batches.bulkDelete(batchIdsToDelete),
    db.sales.bulkDelete(Array.from(demoSaleIds)),
    db.salePayments.bulkDelete(salePaymentIdsToDelete),
    db.saleReversals.bulkDelete(saleReversalIdsToDelete),
    db.customerReturns.bulkDelete(returnIdsToDelete),
    db.stockAdjustments.bulkDelete(adjIdsToDelete),
    db.stockCounts.bulkDelete(countIdsToDelete),
    db.expenseCategories.bulkDelete(catIdsToDelete),
    db.expenses.bulkDelete(Array.from(demoExpenseIds)),
    db.expenseReversals.bulkDelete(expReversalIdsToDelete),
    db.supplierPayments.bulkDelete(spIdsToDelete),
    db.ownerCapital.bulkDelete(capIdsToDelete),
    db.ownerWithdrawals.bulkDelete(wdrIdsToDelete),
    db.priceChangeReminders.bulkDelete(remIdsToDelete),
  ]);

  return (
    demoProductIds.size +
    demoPurchaseIds.size +
    batchIdsToDelete.length +
    demoSaleIds.size +
    salePaymentIdsToDelete.length +
    saleReversalIdsToDelete.length +
    returnIdsToDelete.length +
    adjIdsToDelete.length +
    countIdsToDelete.length +
    catIdsToDelete.length +
    demoExpenseIds.size +
    expReversalIdsToDelete.length +
    spIdsToDelete.length +
    capIdsToDelete.length +
    wdrIdsToDelete.length +
    remIdsToDelete.length
  );
}

export async function removeDemonstrationData(): Promise<{ removedCount: number }> {
  const removedCount = await db.transaction(
    'rw',
    [
      db.products,
      db.purchases,
      db.batches,
      db.sales,
      db.salePayments,
      db.saleReversals,
      db.customerReturns,
      db.stockAdjustments,
      db.stockCounts,
      db.expenseCategories,
      db.expenses,
      db.expenseReversals,
      db.supplierPayments,
      db.ownerCapital,
      db.ownerWithdrawals,
      db.priceChangeReminders,
    ],
    () => removeDemoRecordsInTransaction()
  );
  return { removedCount };
}

export async function loadDemonstrationData(): Promise<{
  productsCount: number;
  purchasesCount: number;
  salesCount: number;
  expensesCount: number;
}> {
  await ensureDefaultExpenseCategories();

  return db.transaction(
    'rw',
    [
      db.products,
      db.purchases,
      db.batches,
      db.sales,
      db.salePayments,
      db.saleReversals,
      db.customerReturns,
      db.stockAdjustments,
      db.stockCounts,
      db.expenseCategories,
      db.expenses,
      db.expenseReversals,
      db.supplierPayments,
      db.ownerCapital,
      db.ownerWithdrawals,
      db.priceChangeReminders,
    ],
    async () => {
      // Clear any previous demo data first without touching real data
      await removeDemoRecordsInTransaction();

      const [
        existingSales,
        existingReturns,
        existingAdjustments,
        existingExpenses,
        existingSupplierPayments,
        existingCategories,
        existingOwnerCapital,
      ] = await Promise.all([
        db.sales.toArray(),
        db.customerReturns.toArray(),
        db.stockAdjustments.toArray(),
        db.expenses.toArray(),
        db.supplierPayments.toArray(),
        db.expenseCategories.toArray(),
        db.ownerCapital.toArray(),
      ]);

      const dataset = buildDemonstrationDataset({
        existingSales,
        existingReturns,
        existingAdjustments,
        existingExpenses,
        existingSupplierPayments,
        existingCategories,
        existingOwnerCapital,
      });

      if (dataset.categoriesToEnsure.length > 0) {
        await db.expenseCategories.bulkPut(dataset.categoriesToEnsure);
      }
      await db.products.bulkPut(dataset.products);
      await db.purchases.bulkPut(dataset.purchases);
      await db.batches.bulkPut(dataset.batches);
      await db.sales.bulkPut(dataset.sales);
      await db.salePayments.bulkPut(dataset.salePayments);
      await db.customerReturns.bulkPut(dataset.customerReturns);
      await db.stockAdjustments.bulkPut(dataset.stockAdjustments);
      await db.expenses.bulkPut(dataset.expenses);
      await db.supplierPayments.bulkPut(dataset.supplierPayments);
      if (dataset.ownerCapital.length > 0) {
        await db.ownerCapital.bulkPut(dataset.ownerCapital);
      }

      return {
        productsCount: dataset.products.length,
        purchasesCount: dataset.purchases.length,
        salesCount: dataset.sales.length,
        expensesCount: dataset.expenses.length,
      };
    }
  );
}

