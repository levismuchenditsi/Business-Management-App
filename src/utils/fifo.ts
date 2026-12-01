import type {
  InventoryBatch,
  PriceChangeReminder,
  Product,
  Sale,
  SaleBatchConsumption,
  SaleLineItem,
} from '../types/business';
import { computeMarginPct, computeSuggestedPrice, parseWholeInt, parseWholeKsh } from './money';

/**
 * Sorts inventory batches in strict FIFO order:
 * oldest purchaseDate first, then earliest createdAt, then id.
 */
export function sortBatchesFifo(batches: InventoryBatch[]): InventoryBatch[] {
  return [...batches].sort((a, b) => {
    if (a.purchaseDate !== b.purchaseDate) {
      return a.purchaseDate.localeCompare(b.purchaseDate);
    }
    if (a.createdAt !== b.createdAt) {
      return a.createdAt.localeCompare(b.createdAt);
    }
    return a.id.localeCompare(b.id);
  });
}

/**
 * Computes total available stock per productId across all batches.
 */
export function getAvailableStockMap(batches: InventoryBatch[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const b of batches) {
    if (b.remainingQty > 0) {
      map.set(b.productId, (map.get(b.productId) ?? 0) + b.remainingQty);
    }
  }
  return map;
}

/**
 * Returns the default integer selling price for a product.
 * Prefers the selling price stored on the product; otherwise falls back to
 * the oldest active FIFO batch (or latest batch if out of stock) + target markup %.
 */
export function getDefaultSellingPriceForProduct(
  product: Product,
  batches: InventoryBatch[]
): number {
  if (typeof product.sellingPrice === 'number' && product.sellingPrice > 0) {
    return parseWholeKsh(product.sellingPrice);
  }
  const productBatches = sortBatchesFifo(batches.filter((b) => b.productId === product.id));
  const activeBatch = productBatches.find((b) => b.remainingQty > 0);
  const referenceBatch = activeBatch ?? productBatches[productBatches.length - 1];
  if (!referenceBatch) return 0;
  return computeSuggestedPrice(referenceBatch.landedCostPerUnit, product.targetMarkupPct);
}

export interface DraftSaleLineInput {
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  sellingPricePerUnit: number;
}

export interface FifoPlanResult {
  items: SaleLineItem[];
  batchDeltas: Array<{ batchId: string; newRemainingQty: number }>;
  subtotal: number;
  cogs: number;
}

export interface SaleLinePriceWarning {
  belowCost: boolean;
  belowTargetMargin: boolean;
  highestConsumedCost: number;
  lowestConsumedCost: number;
  actualMarginPct: number;
  targetMarginPct: number;
  suggestedUnitPrice: number;
}

/**
 * Evaluates whether a sale line's unit selling price is below the landed cost
 * of any batch it consumes, or below the product's target margin.
 */
export function evaluateSaleLinePriceWarning(params: {
  product: Product;
  sellingPricePerUnit: number;
  quantity: number;
  batchesConsumed?: SaleBatchConsumption[];
  fallbackBatch?: InventoryBatch | null;
}): SaleLinePriceWarning | null {
  const { product, sellingPricePerUnit, quantity, batchesConsumed, fallbackBatch } = params;
  const cleanPrice = parseWholeKsh(sellingPricePerUnit);

  let totalUnits = 0;
  let totalCost = 0;
  let highestConsumedCost = 0;
  let lowestConsumedCost = 0;
  let suggestedLineTotal = 0;
  let suggestedUnitPrice = 0;

  if (batchesConsumed && batchesConsumed.length > 0) {
    totalUnits = batchesConsumed.reduce((acc, b) => acc + b.quantity, 0);
    totalCost = batchesConsumed.reduce((acc, b) => acc + b.totalCost, 0);
    highestConsumedCost = Math.max(...batchesConsumed.map((b) => b.landedCostPerUnit));
    lowestConsumedCost = Math.min(...batchesConsumed.map((b) => b.landedCostPerUnit));
    suggestedLineTotal = batchesConsumed.reduce(
      (acc, b) =>
        acc + b.quantity * computeSuggestedPrice(b.landedCostPerUnit, product.targetMarkupPct),
      0
    );
    suggestedUnitPrice =
      totalUnits > 0
        ? Math.floor((suggestedLineTotal + Math.floor(totalUnits / 2)) / totalUnits)
        : 0;
  } else if (fallbackBatch) {
    totalUnits = Math.max(1, parseWholeInt(quantity, 1));
    totalCost = totalUnits * fallbackBatch.landedCostPerUnit;
    highestConsumedCost = fallbackBatch.landedCostPerUnit;
    lowestConsumedCost = fallbackBatch.landedCostPerUnit;
    suggestedUnitPrice = computeSuggestedPrice(
      fallbackBatch.landedCostPerUnit,
      product.targetMarkupPct
    );
    suggestedLineTotal = totalUnits * suggestedUnitPrice;
  } else {
    return null;
  }

  if (totalUnits <= 0) return null;

  const totalRevenue = totalUnits * cleanPrice;
  const belowCost = cleanPrice < highestConsumedCost;
  const targetMarginPct = computeMarginPct(100 + product.targetMarkupPct, 100);
  const actualMarginPct = computeMarginPct(totalRevenue, totalCost);
  const belowTargetMargin =
    product.targetMarkupPct > 0 &&
    totalCost > 0 &&
    totalRevenue < suggestedLineTotal &&
    totalRevenue * 100 < totalCost * (100 + product.targetMarkupPct);

  if (!belowCost && !belowTargetMargin) {
    return null;
  }

  return {
    belowCost,
    belowTargetMargin,
    highestConsumedCost,
    lowestConsumedCost,
    actualMarginPct,
    targetMarginPct,
    suggestedUnitPrice,
  };
}

/**
 * Detects products where a sale used up the last unit of a purchase batch
 * and a newer purchase batch with a higher landed cost exists with remaining stock.
 */
export function detectPriceChangeRemindersAfterSale(params: {
  sale: Sale;
  preSaleBatches: InventoryBatch[];
  batchDeltas: Array<{ batchId: string; newRemainingQty: number }>;
  products: Product[];
}): PriceChangeReminder[] {
  const { sale, preSaleBatches, batchDeltas, products } = params;
  const productMap = new Map(products.map((p) => [p.id, p]));

  const preQtyMap = new Map<string, number>();
  const postQtyMap = new Map<string, number>();
  for (const b of preSaleBatches) {
    preQtyMap.set(b.id, b.remainingQty);
    postQtyMap.set(b.id, b.remainingQty);
  }
  for (const delta of batchDeltas) {
    postQtyMap.set(delta.batchId, delta.newRemainingQty);
  }

  const consumedBatchIdsByProduct = new Map<string, Set<string>>();
  for (const item of sale.items) {
    let set = consumedBatchIdsByProduct.get(item.productId);
    if (!set) {
      set = new Set<string>();
      consumedBatchIdsByProduct.set(item.productId, set);
    }
    for (const bc of item.batchesConsumed) {
      set.add(bc.batchId);
    }
  }

  const reminders: PriceChangeReminder[] = [];

  for (const [productId, consumedBatchIds] of consumedBatchIdsByProduct.entries()) {
    const product = productMap.get(productId);
    if (!product) continue;

    const purchaseBatches = sortBatchesFifo(
      preSaleBatches.filter(
        (b) => b.productId === productId && !b.purchaseId.startsWith('ADJ:')
      )
    );
    if (purchaseBatches.length < 2) continue;

    let lastFinishedIdx = -1;
    for (let i = 0; i < purchaseBatches.length; i++) {
      const b = purchaseBatches[i];
      if (!consumedBatchIds.has(b.id)) continue;
      const preQty = preQtyMap.get(b.id) ?? 0;
      const postQty = postQtyMap.get(b.id) ?? 0;
      if (preQty > 0 && postQty === 0) {
        lastFinishedIdx = i;
      }
    }

    if (lastFinishedIdx === -1) continue;
    const finishedBatch = purchaseBatches[lastFinishedIdx];

    // Find the next active newer purchase batch in FIFO order
    const nextActiveBatch = purchaseBatches
      .slice(lastFinishedIdx + 1)
      .find((b) => (postQtyMap.get(b.id) ?? 0) > 0);

    if (!nextActiveBatch) continue;
    if (nextActiveBatch.landedCostPerUnit <= finishedBatch.landedCostPerUnit) continue;

    const suggestedPrice = computeSuggestedPrice(
      nextActiveBatch.landedCostPerUnit,
      product.targetMarkupPct
    );
    const currentSellingPrice =
      typeof product.sellingPrice === 'number' && product.sellingPrice > 0
        ? parseWholeKsh(product.sellingPrice)
        : computeSuggestedPrice(finishedBatch.landedCostPerUnit, product.targetMarkupPct);

    // If product selling price is already set to the exact suggested price, no reminder needed
    if (
      typeof product.sellingPrice === 'number' &&
      product.sellingPrice > 0 &&
      product.sellingPrice === suggestedPrice
    ) {
      continue;
    }

    reminders.push({
      id: `${sale.id}:${product.id}:${finishedBatch.id}:${nextActiveBatch.id}`,
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      finishedBatchId: finishedBatch.id,
      finishedBatchCost: finishedBatch.landedCostPerUnit,
      newBatchId: nextActiveBatch.id,
      newLandedCostPerUnit: nextActiveBatch.landedCostPerUnit,
      currentSellingPrice,
      suggestedPrice,
      targetMarkupPct: product.targetMarkupPct,
      saleId: sale.id,
      saleRef: sale.saleRef,
    });
  }

  return reminders;
}

/**
 * Pure FIFO consumption calculator. Throws an Error with a user-friendly
 * message if any requested line (or combined lines for the same product)
 * exceeds available stock.
 */
export function computeFifoSalePlan(
  lines: DraftSaleLineInput[],
  batches: InventoryBatch[]
): FifoPlanResult {
  if (lines.length === 0) {
    throw new Error('Add at least one product to the sale.');
  }

  const sortedBatches = sortBatchesFifo(batches);
  const workingQty = new Map<string, number>();
  for (const b of sortedBatches) {
    workingQty.set(b.id, b.remainingQty);
  }

  const items: SaleLineItem[] = [];
  const changedBatchIds = new Set<string>();

  for (const rawLine of lines) {
    const qty = parseWholeInt(rawLine.quantity, 0);
    if (qty <= 0) {
      throw new Error(`Quantity for ${rawLine.productName} must be at least 1 unit.`);
    }
    const sellingPrice = parseWholeKsh(rawLine.sellingPricePerUnit);

    const productBatches = sortedBatches.filter(
      (b) => b.productId === rawLine.productId && (workingQty.get(b.id) ?? 0) > 0
    );
    const available = productBatches.reduce(
      (acc, b) => acc + (workingQty.get(b.id) ?? 0),
      0
    );

    if (qty > available) {
      throw new Error(
        `Insufficient stock for ${rawLine.productName} (${rawLine.sku}): requested ${qty} unit${
          qty === 1 ? '' : 's'
        }, only ${available} available.`
      );
    }

    let remainingToAllocate = qty;
    const batchesConsumed: SaleBatchConsumption[] = [];

    for (const batch of productBatches) {
      if (remainingToAllocate <= 0) break;
      const batchAvailable = workingQty.get(batch.id) ?? 0;
      if (batchAvailable <= 0) continue;

      const take = Math.min(remainingToAllocate, batchAvailable);
      workingQty.set(batch.id, batchAvailable - take);
      changedBatchIds.add(batch.id);
      remainingToAllocate -= take;

      batchesConsumed.push({
        batchId: batch.id,
        purchaseId: batch.purchaseId,
        purchaseDate: batch.purchaseDate,
        supplierReference: batch.supplierReference,
        quantity: take,
        landedCostPerUnit: batch.landedCostPerUnit,
        totalCost: take * batch.landedCostPerUnit,
      });
    }

    const lineRevenue = qty * sellingPrice;
    const lineCogs = batchesConsumed.reduce((acc, c) => acc + c.totalCost, 0);

    items.push({
      productId: rawLine.productId,
      productName: rawLine.productName,
      sku: rawLine.sku,
      quantity: qty,
      sellingPricePerUnit: sellingPrice,
      lineRevenue,
      lineCogs,
      batchesConsumed,
    });
  }

  const batchDeltas = Array.from(changedBatchIds).map((batchId) => ({
    batchId,
    newRemainingQty: workingQty.get(batchId) ?? 0,
  }));

  const subtotal = items.reduce((acc, i) => acc + i.lineRevenue, 0);
  const cogs = items.reduce((acc, i) => acc + i.lineCogs, 0);

  return {
    items,
    batchDeltas,
    subtotal,
    cogs,
  };
}

/**
 * Computes integer summary totals for a sale.
 */
export function computeSaleFinancials(
  subtotal: number,
  discount: number,
  cogs: number,
  amountPaidNow: number
) {
  const cleanSubtotal = parseWholeKsh(subtotal);
  const cleanDiscount = parseWholeKsh(discount);
  if (cleanDiscount > cleanSubtotal) {
    throw new Error('Discount cannot exceed the sale subtotal.');
  }
  const revenue = cleanSubtotal - cleanDiscount;
  const cleanCogs = parseWholeKsh(cogs);
  const grossProfit = revenue - cleanCogs;
  const marginPct = computeMarginPct(revenue, cleanCogs);
  const cleanPaid = parseWholeKsh(amountPaidNow);
  if (cleanPaid > revenue) {
    throw new Error('Amount paid now cannot exceed the sale total.');
  }
  const outstandingBalance = revenue - cleanPaid;
  const paymentStatus =
    outstandingBalance === 0 ? 'paid' : cleanPaid > 0 ? 'partial' : 'unpaid';

  return {
    subtotal: cleanSubtotal,
    discount: cleanDiscount,
    revenue,
    cogs: cleanCogs,
    grossProfit,
    marginPct,
    amountPaid: cleanPaid,
    outstandingBalance,
    paymentStatus: paymentStatus as 'paid' | 'partial' | 'unpaid',
  };
}
