export type AllocationMethod = 'equal_per_unit' | 'proportional_value' | 'manual';

export type PaymentStatus = 'paid' | 'partial' | 'unpaid';

export type SalePaymentMethod = 'Cash' | 'M-Pesa' | 'Bank transfer' | 'Other';

export type AdjustmentType = 'Damaged' | 'Lost' | 'Other';

export type AdjustmentDirection = 'out' | 'in';

export type ThemeMode = 'light' | 'dark';

export type PurchaseSourceType = 'local' | 'import_sea' | 'import_air';

export type PurchaseOrderStatus = 'ordered' | 'shipped' | 'arrived' | 'received' | 'cancelled';

export type NavTab =
  | 'dashboard'
  | 'weekly_summary'
  | 'performance'
  | 'products'
  | 'inventory'
  | 'orders'
  | 'pricing'
  | 'sales'
  | 'expenses'
  | 'ledger'
  | 'reports'
  | 'settings';

export type EntryKind = 'operating_expense' | 'other_income' | 'other_expense';

export interface Product {
  id: string;
  name: string;
  sku: string;
  category: string;
  supplier: string;
  description: string;
  imageDataUrl?: string;
  minStockAlert: number; // integer units
  targetMarkupPct: number; // integer percentage, default 100
  sellingPrice?: number; // integer KSh, product-level selling price (never stored on batches)
  defaultSourceType?: PurchaseSourceType; // editable anytime; never alters historical batches/sales/costs
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PriceChangeReminder {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  finishedBatchId: string;
  finishedBatchCost: number; // integer KSh
  newBatchId: string;
  newLandedCostPerUnit: number; // integer KSh (X)
  currentSellingPrice: number; // integer KSh
  suggestedPrice: number; // integer KSh (Y)
  targetMarkupPct: number;
  saleId: string;
  saleRef: string;
  isDemo?: boolean;
  createdAt?: string;
}

export interface StockPurchaseLine {
  productId: string;
  productName: string;
  sku: string;
  quantity: number; // integer units ordered
  unitPurchaseCost: number; // integer KSh
  linePurchaseCost: number; // integer KSh = quantity * unitPurchaseCost
  allocatedShippingTotal: number; // integer KSh
  allocatedOtherTotal: number; // integer KSh
  allocatedShippingPerUnit: number; // integer KSh
  allocatedOtherPerUnit: number; // integer KSh
  landedCostPerUnit: number; // integer KSh
  lineLandedCostTotal: number; // integer KSh
}

export interface ReceivedOrderLineSummary {
  productId: string;
  productName: string;
  sku: string;
  orderedQty: number;
  receivedQty: number;
  shortfallQty: number;
}

export interface StockPurchase {
  id: string;
  purchaseDate: string; // YYYY-MM-DD (Africa/Nairobi) — order date (or purchase date for local immediate)
  sourceType?: PurchaseSourceType; // defaults to 'local' for legacy purchases
  orderStatus?: PurchaseOrderStatus; // defaults to 'arrived' for legacy purchases
  orderDate?: string; // YYYY-MM-DD
  expectedArrivalDate?: string; // YYYY-MM-DD
  shippedDate?: string; // YYYY-MM-DD
  arrivalDate?: string; // YYYY-MM-DD (date FIFO batches were created)
  arrivedAt?: string; // Africa/Nairobi ISO timestamp when marked arrived
  cancelledDate?: string; // YYYY-MM-DD
  cancelReason?: string;
  receivedItems?: ReceivedOrderLineSummary[];
  shortfallAdjustmentIds?: string[];
  supplierName: string;
  supplierReference: string;
  paymentStatus: PaymentStatus;
  amountPaid?: number; // integer KSh (optional for v1-v3 compatibility)
  outstandingBalance?: number; // integer KSh (optional for v1-v3 compatibility)
  shippingTotal: number; // integer KSh
  otherCostsTotal: number; // integer KSh
  allocationMethod: AllocationMethod;
  notes: string;
  items: StockPurchaseLine[];
  totalPurchaseCost: number; // integer KSh
  totalLandedCost: number; // integer KSh
  isDemo?: boolean;
  createdAt: string;
}

export interface SupplierPayment {
  id: string;
  paymentRef: string; // e.g. SP-0001
  purchaseId: string;
  supplierName: string;
  supplierReference: string;
  amount: number; // integer KSh
  paymentMethod: SalePaymentMethod;
  paymentDate: string; // YYYY-MM-DD (Africa/Nairobi)
  paidAt: string; // Africa/Nairobi ISO
  note: string;
  isInitial: boolean;
  isDemo?: boolean;
  createdAt: string;
}

export interface ExpenseCategory {
  id: string;
  name: string;
  entryKind: EntryKind;
  isDefault: boolean;
  isArchived: boolean;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseEntry {
  id: string;
  entryRef: string; // EXP-0001, OI-0001, OE-0001
  entryKind: EntryKind;
  description: string;
  categoryId: string;
  categoryName: string;
  amount: number; // integer KSh
  date: string; // YYYY-MM-DD (Africa/Nairobi)
  paymentMethod: SalePaymentMethod;
  recipient: string; // recipient/supplier or payer for other income
  referenceNumber: string; // receipt/reference number
  notes: string;
  receiptPhotoDataUrl?: string;
  status: 'active' | 'reversed';
  reversalId?: string;
  reversedAt?: string;
  replacesEntryId?: string;
  replacesEntryRef?: string;
  replacedByEntryId?: string;
  replacedByEntryRef?: string;
  isDemo?: boolean;
  createdAt: string;
}

export interface ExpenseReversal {
  id: string;
  originalEntryId: string;
  originalEntryRef: string;
  entryKind: EntryKind;
  reversalType: 'delete' | 'edit';
  replacementEntryId?: string;
  replacementEntryRef?: string;
  reversedAmount: number; // integer KSh
  reason: string;
  isDemo?: boolean;
  createdAt: string;
}

export interface InventoryBatch {
  id: string;
  purchaseId: string; // Purchase ID, or 'ADJ:<adjustmentId>' for surplus count batches
  productId: string;
  purchaseDate: string; // YYYY-MM-DD (Africa/Nairobi)
  supplierReference: string;
  initialQty: number; // integer units
  remainingQty: number; // integer units
  unitPurchaseCost: number; // integer KSh
  allocatedShippingPerUnit: number; // integer KSh
  allocatedOtherPerUnit: number; // integer KSh
  allocatedShippingTotal: number; // integer KSh
  allocatedOtherTotal: number; // integer KSh
  landedCostPerUnit: number; // integer KSh
  isDemo?: boolean;
  createdAt: string;
}

export interface SaleBatchConsumption {
  batchId: string;
  purchaseId: string;
  purchaseDate: string;
  supplierReference: string;
  quantity: number; // integer units consumed from this batch
  landedCostPerUnit: number; // integer KSh
  totalCost: number; // integer KSh = quantity * landedCostPerUnit
}

export interface SaleLineItem {
  productId: string;
  productName: string;
  sku: string;
  quantity: number; // integer units
  sellingPricePerUnit: number; // integer KSh
  lineRevenue: number; // integer KSh = quantity * sellingPricePerUnit
  lineCogs: number; // integer KSh = sum(batchesConsumed.totalCost)
  batchesConsumed: SaleBatchConsumption[];
}

export interface Sale {
  id: string;
  saleRef: string; // e.g. S-0001
  customerName: string;
  saleDateTime: string; // YYYY-MM-DDTHH:mm+03:00 (Africa/Nairobi)
  saleDate: string; // YYYY-MM-DD (Africa/Nairobi) for fast filtering
  paymentMethod: SalePaymentMethod;
  items: SaleLineItem[];
  subtotal: number; // integer KSh
  discount: number; // integer KSh
  revenue: number; // integer KSh = max(0, subtotal - discount)
  cogs: number; // integer KSh (FIFO)
  grossProfit: number; // integer KSh = revenue - cogs
  marginPct: number; // grossProfit / revenue * 100 (1 decimal)
  amountPaid: number; // integer KSh
  outstandingBalance: number; // integer KSh = max(0, revenue - amountPaid)
  paymentStatus: PaymentStatus;
  status: 'active' | 'reversed';
  reversalId?: string;
  reversedAt?: string;
  replacesSaleId?: string;
  replacesSaleRef?: string;
  replacedBySaleId?: string;
  replacedBySaleRef?: string;
  isDemo?: boolean;
  createdAt: string;
}

export interface SalePayment {
  id: string;
  saleId: string;
  saleRef: string;
  amount: number; // integer KSh
  paymentMethod: SalePaymentMethod;
  paidAt: string; // Africa/Nairobi timestamp
  note: string;
  isInitial: boolean;
  isDemo?: boolean;
  createdAt: string;
}

export interface SaleReversal {
  id: string;
  originalSaleId: string;
  originalSaleRef: string;
  reversalType: 'delete' | 'edit';
  replacementSaleId?: string;
  replacementSaleRef?: string;
  restoredBatches: Array<{
    batchId: string;
    productId: string;
    productName: string;
    quantity: number;
    landedCostPerUnit: number;
  }>;
  reversedRevenue: number; // integer KSh
  reversedCogs: number; // integer KSh
  reason: string;
  isDemo?: boolean;
  createdAt: string;
}

export interface CustomerReturnLine {
  productId: string;
  productName: string;
  sku: string;
  quantity: number; // integer units returned
  unitSellingPrice: number; // integer KSh
  lineRefundSuggested: number; // integer KSh = quantity * unitSellingPrice
  cogsRestored: number; // integer KSh
  batchesRestored: SaleBatchConsumption[];
}

export interface CustomerReturn {
  id: string;
  returnRef: string; // e.g. R-0001
  saleId: string;
  saleRef: string;
  customerName: string;
  returnDate: string; // YYYY-MM-DD (Africa/Nairobi)
  returnDateTime: string; // Africa/Nairobi ISO
  reason: string;
  items: CustomerReturnLine[];
  refundAmount: number; // integer KSh (revenue reduction)
  cogsReduced: number; // integer KSh
  balanceReduced: number; // integer KSh (applied to unpaid balance first)
  cashRefundOut: number; // integer KSh (refunded as cash out after clearing balance)
  refundMethod: SalePaymentMethod;
  isDemo?: boolean;
  createdAt: string;
}

export interface StockAdjustment {
  id: string;
  adjustmentRef: string; // e.g. ADJ-0001
  productId: string;
  productName: string;
  sku: string;
  adjustmentType: AdjustmentType;
  direction: AdjustmentDirection; // 'out' for Damaged/Lost/shortage, 'in' for surplus
  quantity: number; // positive integer units
  signedQuantity: number; // negative for 'out', positive for 'in'
  adjustmentDate: string; // YYYY-MM-DD (Africa/Nairobi)
  reason: string;
  totalCost: number; // integer KSh at FIFO cost (written off or added)
  isLoss: boolean; // true for Damaged & Lost (shown separately from COGS)
  batchesAffected: SaleBatchConsumption[]; // batches consumed on 'out' or batch created on 'in'
  stockCountId?: string;
  purchaseId?: string;
  isOrderShortfall?: boolean;
  isDemo?: boolean;
  createdAt: string;
}

export interface StockCountItem {
  productId: string;
  productName: string;
  sku: string;
  systemQty: number;
  countedQty: number;
  difference: number; // countedQty - systemQty
  adjustmentType?: AdjustmentType;
  reason: string;
  adjustmentId?: string;
}

export interface StockCount {
  id: string;
  countRef: string; // e.g. CNT-0001
  countDate: string; // YYYY-MM-DD (Africa/Nairobi)
  notes: string;
  items: StockCountItem[];
  isDemo?: boolean;
  createdAt: string;
}

export interface StockMovementEntry {
  id: string;
  dateTime: string;
  date: string;
  type:
    | 'Purchase'
    | 'Sale'
    | 'Sale Reversal'
    | 'Customer Return'
    | 'Damaged'
    | 'Lost'
    | 'Other Adjustment';
  reference: string;
  quantityDelta: number; // + or - integer
  runningBalance: number; // integer
  unitCostOrPrice: number; // integer KSh
  note: string;
}

export interface ProductReconciliationRow {
  product: Product;
  openingQty: number;
  purchasedQty: number;
  returnedQty: number;
  grossSoldQty: number;
  netSoldQty: number;
  soldQty: number;
  damagedLostQty: number;
  otherAdjustmentNetQty: number; // + for surplus, - for shortage/other out
  reconciledStock: number;
  batchStock: number;
  isBalanced: boolean;
  stockValueAtCost: number; // sum(batch.remainingQty * batch.landedCostPerUnit)
  estimatedSellingValue: number; // sum(batch.remainingQty * suggestedPrice)
  lossValue: number; // total FIFO cost of Damaged + Lost write-offs
}

export interface OwnerCapitalEntry {
  id: string;
  entryRef: string; // e.g. CAP-0001
  amount: number; // integer KSh
  entryDate: string; // YYYY-MM-DD (Africa/Nairobi)
  note: string;
  isDemo?: boolean;
  createdAt: string;
}

export interface OwnerWithdrawalEntry {
  id: string;
  entryRef: string; // e.g. WDR-0001
  amount: number; // integer KSh
  entryDate: string; // YYYY-MM-DD (Africa/Nairobi)
  note: string;
  isDemo?: boolean;
  createdAt: string;
}

export type LedgerTransactionType =
  | 'purchase'
  | 'sale'
  | 'customer_payment'
  | 'supplier_payment'
  | 'operating_expense'
  | 'other_income'
  | 'other_expense'
  | 'customer_return'
  | 'stock_adjustment'
  | 'owner_capital'
  | 'owner_withdrawal';

export interface LedgerEntry {
  id: string;
  sourceId: string;
  date: string; // YYYY-MM-DD
  dateTime: string; // ISO sort timestamp
  type: LedgerTransactionType;
  typeLabel: string;
  description: string;
  amount: number; // whole KSh
  cashflowSign: 'in' | 'out' | 'neutral';
  category: string;
  reference: string;
  paymentMethod?: string;
  partyName?: string;
  status: 'active' | 'reversed';
  notes?: string;
  receiptPhotoDataUrl?: string;
  auditSummary?: string;
  auditTrail: string[];
  breakdown: Array<{ label: string; value: string }>;
}

export interface ProfitSummary {
  netRevenue: number;
  netCogs: number;
  grossProfit: number;
  operatingExpenses: number;
  otherIncome: number;
  otherExpenses: number;
  inventoryWriteOffs: number;
  netProfit: number;
}

export type DashboardDatePreset =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom'
  | 'all_time';

export type ReportTypeId =
  | 'profit_loss'
  | 'cash_flow'
  | 'sales'
  | 'expenses'
  | 'inventory'
  | 'product_profitability';

export interface AppSettings {
  id: string; // 'default'
  businessName: string;
  theme: ThemeMode;
  defaultMarkupPct: number; // integer, default 100
  pinEnabled?: boolean;
  pinHash?: string;
  pinSalt?: string;
  pinLength?: number;
  inactivityLockMinutes?: number; // 0 = lock on open only, default 5
  biometricEnabled?: boolean;
  biometricCredentialId?: string;
  backupReminderDays?: number; // 0 = off, default 7
  lastBackupAt?: string; // Africa/Nairobi ISO timestamp
  reserveExpenseMonths?: number; // integer months of operating expenses, default 1
  reserveExtraAmount?: number; // integer KSh fixed extra reserve, default 0
  slowMoverDays?: number; // integer days without sale, default 30
  deadStockDays?: number; // integer days without sale, default 60
  performanceSetupPromptDismissed?: boolean;
  excludeDemoData?: boolean; // when true, hides tagged isDemo records across screens
  mondayBannerDismissedForWeek?: string; // YYYY-MM-DD Monday date for which banner was dismissed
  weeklyNotificationEnabled?: boolean; // optional browser notification on Mondays when supported
  weeklyNotificationLastSentWeek?: string; // YYYY-MM-DD Monday date
  importSeaLeadDays?: number; // integer days from order date to expected arrival (default 45)
  importAirLeadDays?: number; // integer days from order date to expected arrival (default 14)
  importSafetyBufferDays?: number; // integer days safety buffer for import reorders (default 14)
  localSafetyBufferDays?: number; // integer days safety buffer for local reorders (default 3)
}

export interface BackupPayload {
  app: 'My Business Manager';
  schemaVersion: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  exportedAt: string;
  currency: 'KSh';
  timezone: 'Africa/Nairobi';
  data: {
    products: Product[];
    purchases: StockPurchase[];
    batches: InventoryBatch[];
    sales?: Sale[];
    salePayments?: SalePayment[];
    saleReversals?: SaleReversal[];
    customerReturns?: CustomerReturn[];
    stockAdjustments?: StockAdjustment[];
    stockCounts?: StockCount[];
    expenseCategories?: ExpenseCategory[];
    expenses?: ExpenseEntry[];
    expenseReversals?: ExpenseReversal[];
    supplierPayments?: SupplierPayment[];
    ownerCapital?: OwnerCapitalEntry[];
    ownerWithdrawals?: OwnerWithdrawalEntry[];
    priceChangeReminders?: PriceChangeReminder[];
    settings: AppSettings[];
  };
}
