import type {
  CustomerReturn,
  InventoryBatch,
  Product,
  ProductReconciliationRow,
  Sale,
  SaleBatchConsumption,
  SaleReversal,
  StockAdjustment,
  StockMovementEntry,
  StockPurchase,
} from '../types/business';
import { getPurchaseEffectiveStockDate, isPurchaseStockArrived } from './accounting';
import { computeMarginPct, computeSuggestedPrice } from './money';

/**
 * Computes net financials for a Sale after applying all CustomerReturns on that sale,
 * without ever mutating the historical Sale record.
 */
export function getSaleNetMetrics(sale: Sale, allReturns: CustomerReturn[]) {
  const returnsForSale = allReturns.filter((r) => r.saleId === sale.id);
  const returnedRevenue = returnsForSale.reduce((acc, r) => acc + r.refundAmount, 0);
  const returnedCogs = returnsForSale.reduce((acc, r) => acc + r.cogsReduced, 0);
  const balanceReduced = returnsForSale.reduce((acc, r) => acc + r.balanceReduced, 0);
  const cashRefundOut = returnsForSale.reduce((acc, r) => acc + r.cashRefundOut, 0);

  const netRevenue = Math.max(0, sale.revenue - returnedRevenue);
  const netCogs = Math.max(0, sale.cogs - returnedCogs);
  const netGrossProfit = netRevenue - netCogs;
  const netMarginPct = computeMarginPct(netRevenue, netCogs);

  // Original outstanding balance minus balance reduced by returns
  const netOutstandingBalance = Math.max(0, sale.outstandingBalance - balanceReduced);
  const netPaymentStatus =
    netOutstandingBalance === 0
      ? ('paid' as const)
      : sale.amountPaid > cashRefundOut
        ? ('partial' as const)
        : ('unpaid' as const);

  return {
    returnsCount: returnsForSale.length,
    returnedRevenue,
    returnedCogs,
    balanceReduced,
    cashRefundOut,
    netRevenue,
    netCogs,
    netGrossProfit,
    netMarginPct,
    netOutstandingBalance,
    netPaymentStatus,
  };
}

/**
 * Computes how many units of each product on a sale have already been returned,
 * and how many units of each batch consumption entry remain returnable.
 */
export function getReturnableStateForSale(sale: Sale, allReturns: CustomerReturn[]) {
  const returnsForSale = allReturns.filter((r) => r.saleId === sale.id);
  const returnedQtyByProduct = new Map<string, number>();
  const returnedQtyByBatch = new Map<string, number>();

  for (const ret of returnsForSale) {
    for (const item of ret.items) {
      returnedQtyByProduct.set(
        item.productId,
        (returnedQtyByProduct.get(item.productId) ?? 0) + item.quantity
      );
      for (const b of item.batchesRestored) {
        const key = `${item.productId}::${b.batchId}`;
        returnedQtyByBatch.set(key, (returnedQtyByBatch.get(key) ?? 0) + b.quantity);
      }
    }
  }

  return { returnedQtyByProduct, returnedQtyByBatch };
}

/**
 * Plans which FIFO batches a customer return restores back into,
 * restoring in reverse order of consumption (LIFO of consumed batches) so
 * marginal batch costs are restored accurately.
 */
export function planBatchRestorationForReturnLine(
  productId: string,
  batchesConsumed: SaleBatchConsumption[],
  returnQty: number,
  alreadyReturnedByBatch: Map<string, number>
): { batchesRestored: SaleBatchConsumption[]; cogsRestored: number } {
  let remainingToRestore = returnQty;
  const batchesRestored: SaleBatchConsumption[] = [];

  // Reverse iterate consumed batches so most recent cost layer restores first
  for (let i = batchesConsumed.length - 1; i >= 0 && remainingToRestore > 0; i--) {
    const consumed = batchesConsumed[i];
    const key = `${productId}::${consumed.batchId}`;
    const prevReturned = alreadyReturnedByBatch.get(key) ?? 0;
    const stillReturnableFromBatch = Math.max(0, consumed.quantity - prevReturned);
    if (stillReturnableFromBatch <= 0) continue;

    const take = Math.min(remainingToRestore, stillReturnableFromBatch);
    alreadyReturnedByBatch.set(key, prevReturned + take);
    remainingToRestore -= take;

    batchesRestored.push({
      batchId: consumed.batchId,
      purchaseId: consumed.purchaseId,
      purchaseDate: consumed.purchaseDate,
      supplierReference: consumed.supplierReference,
      quantity: take,
      landedCostPerUnit: consumed.landedCostPerUnit,
      totalCost: take * consumed.landedCostPerUnit,
    });
  }

  if (remainingToRestore > 0) {
    throw new Error('Return quantity exceeds available returnable batch quantities on this sale.');
  }

  const cogsRestored = batchesRestored.reduce((acc, b) => acc + b.totalCost, 0);
  return { batchesRestored, cogsRestored };
}

/**
 * Builds the full reconciliation row per product:
 * Opening + Purchased - Net Sold - Damaged/Lost + OtherAdj = Current Stock
 * (Returned is informational only, already deducted from Net Sold.)
 */
export function buildProductReconciliation(
  products: Product[],
  purchases: StockPurchase[],
  batches: InventoryBatch[],
  sales: Sale[],
  customerReturns: CustomerReturn[],
  stockAdjustments: StockAdjustment[]
): ProductReconciliationRow[] {
  // Reversed sales restored their stock via reversal, so active sales reflect non-reversed sales.
  const activeSales = sales.filter((s) => s.status === 'active');

  return products.map((product) => {
    let purchasedQty = 0;
    for (const pur of purchases) {
      if (!isPurchaseStockArrived(pur)) continue;
      for (const item of pur.items) {
        if (item.productId === product.id) purchasedQty += item.quantity;
      }
    }

    let returnedQty = 0;
    for (const ret of customerReturns) {
      for (const item of ret.items) {
        if (item.productId === product.id) returnedQty += item.quantity;
      }
    }

    let grossSoldQty = 0;
    for (const sale of activeSales) {
      for (const item of sale.items) {
        if (item.productId === product.id) grossSoldQty += item.quantity;
      }
    }

    const netSoldQty = Math.max(0, grossSoldQty - returnedQty);

    let damagedLostQty = 0;
    let otherAdjustmentNetQty = 0;
    let lossValue = 0;

    for (const adj of stockAdjustments) {
      if (adj.productId !== product.id) continue;
      if (adj.adjustmentType === 'Damaged' || adj.adjustmentType === 'Lost') {
        damagedLostQty += adj.quantity;
        lossValue += adj.totalCost;
      } else {
        otherAdjustmentNetQty += adj.signedQuantity;
      }
    }

    const openingQty = 0;
    const reconciledStock =
      openingQty +
      purchasedQty -
      netSoldQty -
      damagedLostQty +
      otherAdjustmentNetQty;

    const productBatches = batches.filter((b) => b.productId === product.id && b.remainingQty > 0);
    const batchStock = productBatches.reduce((acc, b) => acc + b.remainingQty, 0);
    const stockValueAtCost = productBatches.reduce(
      (acc, b) => acc + b.remainingQty * b.landedCostPerUnit,
      0
    );
    const estimatedSellingValue = productBatches.reduce(
      (acc, b) =>
        acc + b.remainingQty * computeSuggestedPrice(b.landedCostPerUnit, product.targetMarkupPct),
      0
    );

    return {
      product,
      openingQty,
      purchasedQty,
      returnedQty,
      grossSoldQty,
      netSoldQty,
      soldQty: netSoldQty,
      damagedLostQty,
      otherAdjustmentNetQty,
      reconciledStock,
      batchStock,
      isBalanced: reconciledStock === batchStock,
      stockValueAtCost,
      estimatedSellingValue,
      lossValue,
    };
  });
}

/**
 * Builds an immutable chronological stock movement ledger for one product
 * with running balance after every event.
 */
export function buildProductMovementHistory(
  productId: string,
  purchases: StockPurchase[],
  sales: Sale[],
  saleReversals: SaleReversal[],
  customerReturns: CustomerReturn[],
  stockAdjustments: StockAdjustment[]
): StockMovementEntry[] {
  const events: Array<Omit<StockMovementEntry, 'runningBalance'>> = [];

  for (const pur of purchases) {
    if (!isPurchaseStockArrived(pur)) continue;
    const stockDate = getPurchaseEffectiveStockDate(pur);
    const stockDateTime = pur.arrivedAt || pur.createdAt;
    for (const item of pur.items) {
      if (item.productId !== productId) continue;
      events.push({
        id: `pur-${pur.id}-${item.productId}`,
        dateTime: stockDateTime,
        date: stockDate,
        type: 'Purchase',
        reference: pur.supplierReference || pur.supplierName || 'Purchase',
        quantityDelta: item.quantity,
        unitCostOrPrice: item.landedCostPerUnit,
        note: `${pur.supplierName || 'Supplier'} · Landed ${item.landedCostPerUnit} KSh/unit`,
      });
    }
  }

  // Show ALL sales (even later reversed ones) AND their reversals so historical entries are never erased!
  for (const sale of sales) {
    for (const item of sale.items) {
      if (item.productId !== productId) continue;
      events.push({
        id: `sale-${sale.id}-${item.productId}`,
        dateTime: sale.saleDateTime || sale.createdAt,
        date: sale.saleDate,
        type: 'Sale',
        reference: sale.saleRef,
        quantityDelta: -item.quantity,
        unitCostOrPrice: item.sellingPricePerUnit,
        note: sale.customerName || 'Walk-in Customer',
      });
    }
  }

  for (const rev of saleReversals) {
    const qtyForProduct = rev.restoredBatches
      .filter((b) => b.productId === productId)
      .reduce((acc, b) => acc + b.quantity, 0);
    if (qtyForProduct <= 0) continue;
    events.push({
      id: `rev-${rev.id}-${productId}`,
      dateTime: rev.createdAt,
      date: rev.createdAt.slice(0, 10),
      type: 'Sale Reversal',
      reference: rev.replacementSaleRef
        ? `${rev.originalSaleRef} → ${rev.replacementSaleRef}`
        : rev.originalSaleRef,
      quantityDelta: qtyForProduct,
      unitCostOrPrice: 0,
      note: rev.reason,
    });
  }

  for (const ret of customerReturns) {
    for (const item of ret.items) {
      if (item.productId !== productId) continue;
      events.push({
        id: `ret-${ret.id}-${item.productId}`,
        dateTime: ret.returnDateTime || ret.createdAt,
        date: ret.returnDate,
        type: 'Customer Return',
        reference: `${ret.returnRef} (${ret.saleRef})`,
        quantityDelta: item.quantity,
        unitCostOrPrice: item.unitSellingPrice,
        note: ret.reason,
      });
    }
  }

  for (const adj of stockAdjustments) {
    if (adj.productId !== productId) continue;
    const typeLabel =
      adj.adjustmentType === 'Damaged'
        ? 'Damaged'
        : adj.adjustmentType === 'Lost'
          ? 'Lost'
          : 'Other Adjustment';
    events.push({
      id: `adj-${adj.id}`,
      dateTime: adj.createdAt,
      date: adj.adjustmentDate,
      type: typeLabel,
      reference: adj.adjustmentRef,
      quantityDelta: adj.signedQuantity,
      unitCostOrPrice:
        adj.quantity > 0 ? Math.round(adj.totalCost / adj.quantity) : 0,
      note: adj.reason,
    });
  }

  // Sort oldest -> newest to calculate running balance accurately
  events.sort((a, b) => a.dateTime.localeCompare(b.dateTime));

  let balance = 0;
  const withBalance: StockMovementEntry[] = events.map((ev) => {
    balance += ev.quantityDelta;
    return {
      ...ev,
      runningBalance: balance,
    };
  });

  // Return newest first for reading convenience while preserving calculated running balance
  return withBalance.reverse();
}
