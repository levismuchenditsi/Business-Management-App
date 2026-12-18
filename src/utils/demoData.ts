import type {
  CustomerReturn,
  EntryKind,
  ExpenseCategory,
  ExpenseEntry,
  InventoryBatch,
  OwnerCapitalEntry,
  Product,
  Sale,
  SalePayment,
  SalePaymentMethod,
  StockAdjustment,
  StockPurchase,
  SupplierPayment,
} from '../types/business';
import {
  DEFAULT_OPERATING_CATEGORY_NAMES,
  DEFAULT_OTHER_EXPENSE_CATEGORY_NAMES,
  DEFAULT_OTHER_INCOME_CATEGORY_NAMES,
} from './accounting';
import { computeFifoSalePlan, computeSaleFinancials } from './fifo';
import { getNairobiTodayDate } from './format';
import { allocatePurchaseCosts, computeSuggestedPrice } from './money';
import {
  getReturnableStateForSale,
  getSaleNetMetrics,
  planBatchRestorationForReturnLine,
} from './reconciliation';

export interface DemonstrationDataset {
  products: Product[];
  purchases: StockPurchase[];
  batches: InventoryBatch[];
  sales: Sale[];
  salePayments: SalePayment[];
  customerReturns: CustomerReturn[];
  stockAdjustments: StockAdjustment[];
  expenses: ExpenseEntry[];
  supplierPayments: SupplierPayment[];
  ownerCapital: OwnerCapitalEntry[];
  categoriesToEnsure: ExpenseCategory[];
}

function addDaysYmd(ymd: string, delta: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta, 12, 0, 0));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function getMondayOfWeek(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const day = dt.getUTCDay();
  return addDaysYmd(ymd, day === 0 ? -6 : 1 - day);
}

function getDateInShiftedMonth(baseYmd: string, monthOffset: number, dayOfMonth: number): string {
  const [y, m] = baseYmd.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + monthOffset, 1, 12, 0, 0));
  const ty = target.getUTCFullYear();
  const tm = target.getUTCMonth();
  const maxDay = new Date(Date.UTC(ty, tm + 1, 0, 12, 0, 0)).getUTCDate();
  const clampedDay = Math.min(Math.max(1, dayOfMonth), maxDay);
  return `${ty}-${String(tm + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

function maxNumericSuffix<T>(items: T[], getRef: (item: T) => string, prefix: string): number {
  let maxNum = 0;
  const regex = new RegExp(`^${prefix}-(\\d+)$`, 'i');
  for (const item of items) {
    const m = regex.exec(getRef(item));
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return maxNum;
}

function makeUuid(tag: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `demo-${tag}-${Math.random().toString(36).slice(2, 10)}`;
}

export function buildDemonstrationDataset(params?: {
  existingSales?: Sale[];
  existingReturns?: CustomerReturn[];
  existingAdjustments?: StockAdjustment[];
  existingExpenses?: ExpenseEntry[];
  existingSupplierPayments?: SupplierPayment[];
  existingCategories?: ExpenseCategory[];
  existingOwnerCapital?: OwnerCapitalEntry[];
  todayOverride?: string;
}): DemonstrationDataset {
  const today = params?.todayOverride || getNairobiTodayDate();
  const yesterday = addDaysYmd(today, -1);
  const monday = getMondayOfWeek(today);
  const earlierThisWeek = monday < yesterday ? monday : yesterday;
  const thisMonthPrefix = today.slice(0, 7);
  const dayOfMonth = Number(today.slice(8, 10));
  const earlierThisMonth =
    dayOfMonth > 6
      ? `${thisMonthPrefix}-03`
      : earlierThisWeek;
  const lastMonthEarly = getDateInShiftedMonth(today, -1, 6);
  const lastMonthMid = getDateInShiftedMonth(today, -1, 16);
  const lastMonthLate = getDateInShiftedMonth(today, -1, 24);
  const twoMonthsAgoMid = getDateInShiftedMonth(today, -2, 14);
  const twoMonthsAgoLate = getDateInShiftedMonth(today, -2, 22);

  let nextSaleNum = maxNumericSuffix(params?.existingSales ?? [], (s) => s.saleRef, 'S');
  let nextReturnNum = maxNumericSuffix(params?.existingReturns ?? [], (r) => r.returnRef, 'R');
  let nextAdjNum = maxNumericSuffix(
    params?.existingAdjustments ?? [],
    (a) => a.adjustmentRef,
    'ADJ'
  );
  let nextExpNum = maxNumericSuffix(
    (params?.existingExpenses ?? []).filter((e) => e.entryKind === 'operating_expense'),
    (e) => e.entryRef,
    'EXP'
  );
  let nextOiNum = maxNumericSuffix(
    (params?.existingExpenses ?? []).filter((e) => e.entryKind === 'other_income'),
    (e) => e.entryRef,
    'OI'
  );
  let nextOeNum = maxNumericSuffix(
    (params?.existingExpenses ?? []).filter((e) => e.entryKind === 'other_expense'),
    (e) => e.entryRef,
    'OE'
  );
  let nextSpNum = maxNumericSuffix(
    params?.existingSupplierPayments ?? [],
    (sp) => sp.paymentRef,
    'SP'
  );
  let nextCapNum = maxNumericSuffix(
    params?.existingOwnerCapital ?? [],
    (cap) => cap.entryRef,
    'CAP'
  );

  const fmtRef = (prefix: string, n: number) => `${prefix}-${String(n).padStart(4, '0')}`;

  // Ensure categories map
  const existingCats = params?.existingCategories ?? [];
  const catByKindAndName = new Map<string, ExpenseCategory>();
  for (const c of existingCats) {
    catByKindAndName.set(`${c.entryKind}::${c.name.toLowerCase()}`, c);
  }
  const categoriesToEnsure: ExpenseCategory[] = [];
  const ensureCat = (entryKind: EntryKind, name: string): ExpenseCategory => {
    const key = `${entryKind}::${name.toLowerCase()}`;
    const existing = catByKindAndName.get(key);
    if (existing) return existing;
    const prefix =
      entryKind === 'operating_expense'
        ? 'cat-op'
        : entryKind === 'other_income'
          ? 'cat-oi'
          : 'cat-oe';
    const created: ExpenseCategory = {
      id: `${prefix}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      name,
      entryKind,
      isDefault: true,
      isArchived: false,
      createdAt: `${twoMonthsAgoMid}T08:00:00+03:00`,
      updatedAt: `${twoMonthsAgoMid}T08:00:00+03:00`,
    };
    catByKindAndName.set(key, created);
    categoriesToEnsure.push(created);
    return created;
  };

  for (const name of DEFAULT_OPERATING_CATEGORY_NAMES) ensureCat('operating_expense', name);
  for (const name of DEFAULT_OTHER_INCOME_CATEGORY_NAMES) ensureCat('other_income', name);
  for (const name of DEFAULT_OTHER_EXPENSE_CATEGORY_NAMES) ensureCat('other_expense', name);

  // 1. Products (6 Kenyan retail electronics/accessories items)
  const prodDefs = [
    {
      name: '25W USB-C Fast Charger',
      sku: 'DEMO-CHG-25W',
      category: 'Phone Accessories',
      supplier: 'Luthuli Tech Wholesale',
      description: 'Type-C PD wall adapter with braided cable.',
      minStockAlert: 6,
      targetMarkupPct: 100,
    },
    {
      name: 'Wireless Earbuds Pro',
      sku: 'DEMO-EAR-PRO',
      category: 'Audio',
      supplier: 'River Road Imports',
      description: 'Bluetooth 5.3 earbuds with charging case.',
      minStockAlert: 5,
      targetMarkupPct: 80,
    },
    {
      name: 'Aluminium Laptop Stand',
      sku: 'DEMO-STD-ALU',
      category: 'Workspace',
      supplier: 'Nairobi Desk Co.',
      description: 'Foldable ventilated laptop riser.',
      minStockAlert: 4,
      targetMarkupPct: 75,
    },
    {
      name: '10000mAh Power Bank',
      sku: 'DEMO-PWR-10K',
      category: 'Power & Charging',
      supplier: 'Luthuli Tech Wholesale',
      description: 'Slim dual-output portable power bank.',
      minStockAlert: 8,
      targetMarkupPct: 85,
    },
    {
      name: 'LED Ring Desk Lamp',
      sku: 'DEMO-LMP-LED',
      category: 'Lighting',
      supplier: 'Mombasa Bazaar Distributors',
      description: 'Rechargeable touch-dimmer study lamp.',
      minStockAlert: 4,
      targetMarkupPct: 90,
    },
    {
      name: 'Silent Wireless Mouse',
      sku: 'DEMO-MSE-WLS',
      category: 'Workspace',
      supplier: 'Nairobi Desk Co.',
      description: '2.4GHz ergonomic optical mouse.',
      minStockAlert: 5,
      targetMarkupPct: 100,
    },
  ];

  const products: Product[] = prodDefs.map((d) => ({
    id: makeUuid('prod'),
    name: d.name,
    sku: d.sku,
    category: d.category,
    supplier: d.supplier,
    description: d.description,
    minStockAlert: d.minStockAlert,
    targetMarkupPct: d.targetMarkupPct,
    defaultSourceType: 'local',
    isDemo: true,
    createdAt: `${twoMonthsAgoMid}T08:30:00+03:00`,
    updatedAt: `${twoMonthsAgoMid}T08:30:00+03:00`,
  }));

  const [pCharger, pEarbuds, pStand, pPowerBank, pLamp, pMouse] = products;

  // 2. Stock Purchases & FIFO Batches
  const purchases: StockPurchase[] = [];
  const batches: InventoryBatch[] = [];
  const supplierPayments: SupplierPayment[] = [];

  const addPurchase = (cfg: {
    purchaseDate: string;
    supplierName: string;
    supplierReference: string;
    shippingTotal: number;
    otherCostsTotal: number;
    allocationMethod: 'equal_per_unit' | 'proportional_value';
    paymentMode: 'paid' | 'partial' | 'unpaid';
    initialPaid?: number;
    paymentMethod?: SalePaymentMethod;
    notes: string;
    lines: Array<{ product: Product; quantity: number; unitPurchaseCost: number }>;
  }): StockPurchase => {
    const purchaseId = makeUuid('pur');
    const ts = `${cfg.purchaseDate}T09:15:00+03:00`;
    const allocatedLines = allocatePurchaseCosts(
      cfg.lines.map((l) => ({
        productId: l.product.id,
        productName: l.product.name,
        sku: l.product.sku,
        quantity: l.quantity,
        unitPurchaseCost: l.unitPurchaseCost,
      })),
      cfg.shippingTotal,
      cfg.otherCostsTotal,
      cfg.allocationMethod
    );
    const totalPurchaseCost = allocatedLines.reduce((acc, l) => acc + l.linePurchaseCost, 0);
    const totalLandedCost = allocatedLines.reduce((acc, l) => acc + l.lineLandedCostTotal, 0);

    const amountPaid =
      cfg.paymentMode === 'paid'
        ? totalLandedCost
        : cfg.paymentMode === 'partial'
          ? Math.min(totalLandedCost, cfg.initialPaid ?? 0)
          : 0;
    const outstandingBalance = Math.max(0, totalLandedCost - amountPaid);

    const purchase: StockPurchase = {
      id: purchaseId,
      purchaseDate: cfg.purchaseDate,
      sourceType: 'local',
      orderStatus: 'arrived',
      orderDate: cfg.purchaseDate,
      arrivalDate: cfg.purchaseDate,
      supplierName: cfg.supplierName,
      supplierReference: cfg.supplierReference,
      paymentStatus:
        outstandingBalance === 0 ? 'paid' : amountPaid > 0 ? 'partial' : 'unpaid',
      amountPaid,
      outstandingBalance,
      shippingTotal: cfg.shippingTotal,
      otherCostsTotal: cfg.otherCostsTotal,
      allocationMethod: cfg.allocationMethod,
      notes: cfg.notes,
      items: allocatedLines,
      totalPurchaseCost,
      totalLandedCost,
      isDemo: true,
      createdAt: ts,
    };
    purchases.push(purchase);

    for (const line of allocatedLines) {
      batches.push({
        id: makeUuid('batch'),
        purchaseId,
        productId: line.productId,
        purchaseDate: cfg.purchaseDate,
        supplierReference: cfg.supplierReference,
        initialQty: line.quantity,
        remainingQty: line.quantity,
        unitPurchaseCost: line.unitPurchaseCost,
        allocatedShippingPerUnit: line.allocatedShippingPerUnit,
        allocatedOtherPerUnit: line.allocatedOtherPerUnit,
        allocatedShippingTotal: line.allocatedShippingTotal,
        allocatedOtherTotal: line.allocatedOtherTotal,
        landedCostPerUnit: line.landedCostPerUnit,
        isDemo: true,
        createdAt: ts,
      });
    }

    if (amountPaid > 0) {
      nextSpNum += 1;
      supplierPayments.push({
        id: makeUuid('sp'),
        paymentRef: fmtRef('SP', nextSpNum),
        purchaseId,
        supplierName: cfg.supplierName,
        supplierReference: cfg.supplierReference,
        amount: amountPaid,
        paymentMethod: cfg.paymentMethod ?? 'M-Pesa',
        paymentDate: cfg.purchaseDate,
        paidAt: ts,
        note: 'Initial supplier payment at purchase',
        isInitial: true,
        isDemo: true,
        createdAt: ts,
      });
    }

    return purchase;
  };

  // Batch 1 (2 months ago)
  addPurchase({
    purchaseDate: twoMonthsAgoMid,
    supplierName: 'Luthuli Tech Wholesale',
    supplierReference: 'DEMO-INV-101',
    shippingTotal: 1500,
    otherCostsTotal: 300,
    allocationMethod: 'equal_per_unit',
    paymentMode: 'paid',
    paymentMethod: 'Bank transfer',
    notes: 'Opening demo inventory restock',
    lines: [
      { product: pCharger, quantity: 30, unitPurchaseCost: 600 },
      { product: pPowerBank, quantity: 20, unitPurchaseCost: 1150 },
      { product: pMouse, quantity: 20, unitPurchaseCost: 480 },
    ],
  });

  // Batch 2 (Last month)
  addPurchase({
    purchaseDate: lastMonthEarly,
    supplierName: 'River Road Imports',
    supplierReference: 'DEMO-INV-102',
    shippingTotal: 2400,
    otherCostsTotal: 600,
    allocationMethod: 'proportional_value',
    paymentMode: 'paid',
    paymentMethod: 'M-Pesa',
    notes: 'Audio & workspace shipment',
    lines: [
      { product: pEarbuds, quantity: 24, unitPurchaseCost: 1350 },
      { product: pStand, quantity: 14, unitPurchaseCost: 1500 },
      { product: pLamp, quantity: 16, unitPurchaseCost: 900 },
    ],
  });

  // Batch 3 (This month - different landed cost to showcase FIFO batch splitting & partial supplier payable)
  const pur3 = addPurchase({
    purchaseDate: earlierThisMonth,
    supplierName: 'Luthuli Tech Wholesale',
    supplierReference: 'DEMO-INV-103',
    shippingTotal: 1200,
    otherCostsTotal: 0,
    allocationMethod: 'equal_per_unit',
    paymentMode: 'partial',
    initialPaid: 15000,
    paymentMethod: 'M-Pesa',
    notes: 'Mid-month fast charger & power bank top-up (partial credit)',
    lines: [
      { product: pCharger, quantity: 15, unitPurchaseCost: 680 },
      { product: pPowerBank, quantity: 10, unitPurchaseCost: 1250 },
    ],
  });

  // Subsequent partial supplier settlement on Batch 3
  nextSpNum += 1;
  const settleAmt = 5000;
  pur3.amountPaid = (pur3.amountPaid ?? 0) + settleAmt;
  pur3.outstandingBalance = Math.max(0, pur3.totalLandedCost - pur3.amountPaid);
  pur3.paymentStatus = pur3.outstandingBalance === 0 ? 'paid' : 'partial';
  supplierPayments.push({
    id: makeUuid('sp'),
    paymentRef: fmtRef('SP', nextSpNum),
    purchaseId: pur3.id,
    supplierName: pur3.supplierName,
    supplierReference: pur3.supplierReference,
    amount: settleAmt,
    paymentMethod: 'M-Pesa',
    paymentDate: yesterday,
    paidAt: `${yesterday}T14:20:00+03:00`,
    note: 'Part settlement of DEMO-INV-103',
    isInitial: false,
    isDemo: true,
    createdAt: `${yesterday}T14:20:00+03:00`,
  });

  // Helper to get current suggested price from earliest active batch
  const suggestedFor = (prod: Product): number => {
    const batch = batches.find((b) => b.productId === prod.id && b.remainingQty > 0);
    const landed = batch?.landedCostPerUnit ?? 1000;
    return computeSuggestedPrice(landed, prod.targetMarkupPct);
  };

  // 3. Sales across 2 months ago, last month, earlier this month, this week, yesterday, today
  const sales: Sale[] = [];
  const salePayments: SalePayment[] = [];

  const addSale = (cfg: {
    saleDate: string;
    time: string;
    customerName: string;
    paymentMethod: SalePaymentMethod;
    discount: number;
    amountPaidNow?: number;
    lines: Array<{ product: Product; quantity: number; sellingPricePerUnit?: number }>;
  }): Sale => {
    const saleDateTime = `${cfg.saleDate}T${cfg.time}+03:00`;
    const draftLines = cfg.lines.map((l) => ({
      productId: l.product.id,
      productName: l.product.name,
      sku: l.product.sku,
      quantity: l.quantity,
      sellingPricePerUnit: l.sellingPricePerUnit ?? suggestedFor(l.product),
    }));

    const fifoPlan = computeFifoSalePlan(draftLines, batches);
    const paidInput = cfg.amountPaidNow ?? Math.max(0, fifoPlan.subtotal - cfg.discount);
    const financials = computeSaleFinancials(
      fifoPlan.subtotal,
      cfg.discount,
      fifoPlan.cogs,
      paidInput
    );

    for (const delta of fifoPlan.batchDeltas) {
      const target = batches.find((b) => b.id === delta.batchId);
      if (target) target.remainingQty = delta.newRemainingQty;
    }

    nextSaleNum += 1;
    const saleId = makeUuid('sale');
    const saleRef = fmtRef('S', nextSaleNum);

    const sale: Sale = {
      id: saleId,
      saleRef,
      customerName: cfg.customerName,
      saleDateTime,
      saleDate: cfg.saleDate,
      paymentMethod: cfg.paymentMethod,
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
      isDemo: true,
      createdAt: saleDateTime,
    };
    sales.push(sale);

    if (financials.amountPaid > 0) {
      salePayments.push({
        id: makeUuid('spay'),
        saleId,
        saleRef,
        amount: financials.amountPaid,
        paymentMethod: cfg.paymentMethod,
        paidAt: saleDateTime,
        note: 'Initial payment at sale',
        isInitial: true,
        isDemo: true,
        createdAt: saleDateTime,
      });
    }

    return sale;
  };

  // Two months ago sales
  addSale({
    saleDate: twoMonthsAgoLate,
    time: '11:10',
    customerName: 'Amina Hassan',
    paymentMethod: 'M-Pesa',
    discount: 0,
    lines: [
      { product: pCharger, quantity: 8, sellingPricePerUnit: 1300 },
      { product: pMouse, quantity: 5, sellingPricePerUnit: 1050 },
    ],
  });

  // Last month sales (multiple transactions)
  addSale({
    saleDate: lastMonthEarly,
    time: '15:30',
    customerName: 'Brian Ochieng',
    paymentMethod: 'Cash',
    discount: 200,
    lines: [
      { product: pPowerBank, quantity: 6, sellingPricePerUnit: 2200 },
      { product: pCharger, quantity: 6, sellingPricePerUnit: 1300 },
    ],
  });

  const lastMonthSaleForReturn = addSale({
    saleDate: lastMonthMid,
    time: '10:45',
    customerName: 'Grace Wanjiku',
    paymentMethod: 'M-Pesa',
    discount: 0,
    lines: [
      { product: pEarbuds, quantity: 5, sellingPricePerUnit: 2550 },
      { product: pStand, quantity: 3, sellingPricePerUnit: 2700 },
    ],
  });

  addSale({
    saleDate: lastMonthLate,
    time: '16:15',
    customerName: 'Kamau Hardware Ltd',
    paymentMethod: 'Bank transfer',
    discount: 500,
    lines: [
      { product: pLamp, quantity: 6, sellingPricePerUnit: 1800 },
      { product: pMouse, quantity: 6, sellingPricePerUnit: 1050 },
    ],
  });

  // Earlier this month sales (consumes remaining Charger batch 1 + crosses into batch 2)
  addSale({
    saleDate: earlierThisMonth,
    time: '13:05',
    customerName: 'Mercy Chebet',
    paymentMethod: 'M-Pesa',
    discount: 0,
    lines: [
      { product: pCharger, quantity: 18, sellingPricePerUnit: 1350 },
      { product: pEarbuds, quantity: 5, sellingPricePerUnit: 2550 },
    ],
  });

  // This week sale (partial credit + subsequent partial payment leaving outstanding customer balance)
  const creditSale = addSale({
    saleDate: earlierThisWeek,
    time: '14:40',
    customerName: 'Westlands Studio',
    paymentMethod: 'M-Pesa',
    discount: 300,
    amountPaidNow: 6000,
    lines: [
      { product: pStand, quantity: 4, sellingPricePerUnit: 2750 },
      { product: pLamp, quantity: 3, sellingPricePerUnit: 1800 },
    ],
  });

  // Collect partial balance payment yesterday (must NOT add revenue)
  const balPayAmt = 4000;
  creditSale.amountPaid += balPayAmt;
  creditSale.outstandingBalance = Math.max(0, creditSale.revenue - creditSale.amountPaid);
  creditSale.paymentStatus = creditSale.outstandingBalance === 0 ? 'paid' : 'partial';
  salePayments.push({
    id: makeUuid('spay'),
    saleId: creditSale.id,
    saleRef: creditSale.saleRef,
    amount: balPayAmt,
    paymentMethod: 'Bank transfer',
    paidAt: `${yesterday}T11:30:00+03:00`,
    note: 'Follow-up invoice payment',
    isInitial: false,
    isDemo: true,
    createdAt: `${yesterday}T11:30:00+03:00`,
  });

  // Yesterday sale (drives Power Bank down close to low stock)
  addSale({
    saleDate: yesterday,
    time: '16:25',
    customerName: 'David Mutua',
    paymentMethod: 'Cash',
    discount: 0,
    lines: [
      { product: pPowerBank, quantity: 16, sellingPricePerUnit: 2250 },
      { product: pEarbuds, quantity: 4, sellingPricePerUnit: 2550 },
    ],
  });

  // Today sales (ensures Today preset is rich & populated)
  addSale({
    saleDate: today,
    time: '10:15',
    customerName: 'Faith Njeri',
    paymentMethod: 'M-Pesa',
    discount: 100,
    lines: [
      { product: pCharger, quantity: 4, sellingPricePerUnit: 1350 },
      { product: pMouse, quantity: 3, sellingPricePerUnit: 1050 },
    ],
  });

  addSale({
    saleDate: today,
    time: '12:50',
    customerName: 'Kilimani Office Hub',
    paymentMethod: 'M-Pesa',
    discount: 0,
    amountPaidNow: 3000,
    lines: [
      { product: pStand, quantity: 2, sellingPricePerUnit: 2750 },
      { product: pLamp, quantity: 2, sellingPricePerUnit: 1800 },
    ],
  });

  // 4. Customer Return (1 Earbuds unit returned from Grace Wanjiku's sale)
  const customerReturns: CustomerReturn[] = [];
  {
    const retState = getReturnableStateForSale(lastMonthSaleForReturn, customerReturns);
    const netBefore = getSaleNetMetrics(lastMonthSaleForReturn, customerReturns);
    const saleLine = lastMonthSaleForReturn.items[0]; // Earbuds
    const retQty = 1;
    const { batchesRestored, cogsRestored } = planBatchRestorationForReturnLine(
      saleLine.productId,
      saleLine.batchesConsumed,
      retQty,
      retState.returnedQtyByBatch
    );
    for (const br of batchesRestored) {
      const targetBatch = batches.find((b) => b.id === br.batchId);
      if (targetBatch) targetBatch.remainingQty += br.quantity;
    }
    const refundAmount = saleLine.sellingPricePerUnit * retQty;
    const balanceReduced = Math.min(netBefore.netOutstandingBalance, refundAmount);
    const cashRefundOut = refundAmount - balanceReduced;
    nextReturnNum += 1;
    customerReturns.push({
      id: makeUuid('ret'),
      returnRef: fmtRef('R', nextReturnNum),
      saleId: lastMonthSaleForReturn.id,
      saleRef: lastMonthSaleForReturn.saleRef,
      customerName: lastMonthSaleForReturn.customerName,
      returnDate: lastMonthLate,
      returnDateTime: `${lastMonthLate}T11:00:00+03:00`,
      reason: 'Customer preferred different model',
      items: [
        {
          productId: saleLine.productId,
          productName: saleLine.productName,
          sku: saleLine.sku,
          quantity: retQty,
          unitSellingPrice: saleLine.sellingPricePerUnit,
          lineRefundSuggested: refundAmount,
          cogsRestored,
          batchesRestored,
        },
      ],
      refundAmount,
      cogsReduced: cogsRestored,
      balanceReduced,
      cashRefundOut,
      refundMethod: 'M-Pesa',
      isDemo: true,
      createdAt: `${lastMonthLate}T11:00:00+03:00`,
    });
  }

  // 5. Stock Adjustment (Damaged Power Bank write-off — also keeps Power Bank low-stock <= 8!)
  const stockAdjustments: StockAdjustment[] = [];
  {
    const adjQty = 2;
    const plan = computeFifoSalePlan(
      [
        {
          productId: pPowerBank.id,
          productName: pPowerBank.name,
          sku: pPowerBank.sku,
          quantity: adjQty,
          sellingPricePerUnit: 0,
        },
      ],
      batches
    );
    for (const delta of plan.batchDeltas) {
      const target = batches.find((b) => b.id === delta.batchId);
      if (target) target.remainingQty = delta.newRemainingQty;
    }
    nextAdjNum += 1;
    stockAdjustments.push({
      id: makeUuid('adj'),
      adjustmentRef: fmtRef('ADJ', nextAdjNum),
      productId: pPowerBank.id,
      productName: pPowerBank.name,
      sku: pPowerBank.sku,
      adjustmentType: 'Damaged',
      direction: 'out',
      quantity: adjQty,
      signedQuantity: -adjQty,
      adjustmentDate: earlierThisWeek,
      reason: 'Damaged casing during shelf inspection',
      totalCost: plan.cogs,
      isLoss: true,
      batchesAffected: plan.items[0].batchesConsumed,
      isDemo: true,
      createdAt: `${earlierThisWeek}T17:10:00+03:00`,
    });
  }

  // 6. Operating Expenses, Other Income & Other Expenses across periods
  const expenses: ExpenseEntry[] = [];
  const addExpense = (cfg: {
    entryKind: EntryKind;
    categoryName: string;
    description: string;
    amount: number;
    date: string;
    paymentMethod: SalePaymentMethod;
    recipient: string;
    referenceNumber: string;
    notes?: string;
  }) => {
    const cat = ensureCat(cfg.entryKind, cfg.categoryName);
    let entryRef = '';
    if (cfg.entryKind === 'operating_expense') {
      nextExpNum += 1;
      entryRef = fmtRef('EXP', nextExpNum);
    } else if (cfg.entryKind === 'other_income') {
      nextOiNum += 1;
      entryRef = fmtRef('OI', nextOiNum);
    } else {
      nextOeNum += 1;
      entryRef = fmtRef('OE', nextOeNum);
    }
    expenses.push({
      id: makeUuid('exp'),
      entryRef,
      entryKind: cfg.entryKind,
      description: cfg.description,
      categoryId: cat.id,
      categoryName: cat.name,
      amount: cfg.amount,
      date: cfg.date,
      paymentMethod: cfg.paymentMethod,
      recipient: cfg.recipient,
      referenceNumber: cfg.referenceNumber,
      notes: cfg.notes ?? '',
      status: 'active',
      isDemo: true,
      createdAt: `${cfg.date}T17:45:00+03:00`,
    });
  };

  addExpense({
    entryKind: 'operating_expense',
    categoryName: 'Rent',
    description: 'Shop stall monthly rent',
    amount: 6500,
    date: twoMonthsAgoMid,
    paymentMethod: 'M-Pesa',
    recipient: 'Moi Avenue Arcade Management',
    referenceNumber: 'MP-DEMO-201',
  });
  addExpense({
    entryKind: 'operating_expense',
    categoryName: 'Rent',
    description: 'Shop stall monthly rent',
    amount: 6500,
    date: lastMonthEarly,
    paymentMethod: 'M-Pesa',
    recipient: 'Moi Avenue Arcade Management',
    referenceNumber: 'MP-DEMO-304',
  });
  addExpense({
    entryKind: 'operating_expense',
    categoryName: 'Packaging',
    description: 'Branded kraft carrier bags & bubble wrap',
    amount: 1400,
    date: lastMonthMid,
    paymentMethod: 'Cash',
    recipient: 'Kariokor Packaging Mart',
    referenceNumber: 'RCT-881',
  });
  addExpense({
    entryKind: 'operating_expense',
    categoryName: 'Advertising',
    description: 'Social media product boost',
    amount: 1800,
    date: lastMonthLate,
    paymentMethod: 'M-Pesa',
    recipient: 'Meta Ads KE',
    referenceNumber: 'MP-DEMO-418',
  });
  addExpense({
    entryKind: 'operating_expense',
    categoryName: 'Rent',
    description: 'Shop stall monthly rent',
    amount: 6500,
    date: earlierThisMonth,
    paymentMethod: 'M-Pesa',
    recipient: 'Moi Avenue Arcade Management',
    referenceNumber: 'MP-DEMO-502',
  });
  addExpense({
    entryKind: 'operating_expense',
    categoryName: 'Electricity',
    description: 'KPLC prepaid shop tokens',
    amount: 950,
    date: earlierThisWeek,
    paymentMethod: 'M-Pesa',
    recipient: 'Kenya Power',
    referenceNumber: 'KPLC-99210',
  });
  addExpense({
    entryKind: 'operating_expense',
    categoryName: 'Delivery',
    description: 'Bodaboda rider customer deliveries',
    amount: 650,
    date: yesterday,
    paymentMethod: 'Cash',
    recipient: 'Juma Dispatch',
    referenceNumber: 'DLV-114',
  });
  addExpense({
    entryKind: 'operating_expense',
    categoryName: 'M-Pesa charges',
    description: 'Till withdrawal & supplier transfer fees',
    amount: 320,
    date: today,
    paymentMethod: 'M-Pesa',
    recipient: 'Safaricom',
    referenceNumber: 'MP-FEE-01',
  });
  addExpense({
    entryKind: 'other_income',
    categoryName: 'Commission income',
    description: 'Accessory referral commission',
    amount: 1200,
    date: lastMonthLate,
    paymentMethod: 'M-Pesa',
    recipient: 'Partner Repair Desk',
    referenceNumber: 'COM-19',
  });
  addExpense({
    entryKind: 'other_expense',
    categoryName: 'Other non-operating',
    description: 'Monthly business account maintenance fee',
    amount: 450,
    date: earlierThisWeek,
    paymentMethod: 'Bank transfer',
    recipient: 'Equity Bank',
    referenceNumber: 'BNK-FEE-04',
  });

  // 7. Owner Capital Entry (not revenue or income)
  nextCapNum += 1;
  const ownerCapital: OwnerCapitalEntry[] = [
    {
      id: makeUuid('cap'),
      entryRef: fmtRef('CAP', nextCapNum),
      amount: 95000,
      entryDate: twoMonthsAgoMid,
      note: 'Initial shop startup & stock capital (Demo)',
      isDemo: true,
      createdAt: `${twoMonthsAgoMid}T08:00:00+03:00`,
    },
  ];

  return {
    products,
    purchases,
    batches,
    sales,
    salePayments,
    customerReturns,
    stockAdjustments,
    expenses,
    supplierPayments,
    ownerCapital,
    categoriesToEnsure,
  };
}
