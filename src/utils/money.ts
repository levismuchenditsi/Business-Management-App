import type { AllocationMethod, StockPurchaseLine } from '../types/business';

export const MARKUP_PRESETS = [50, 75, 100, 150, 200] as const;

/**
 * Parse a user-entered string or number into a non-negative whole KSh integer.
 * Never returns floats or NaN.
 */
export function parseWholeKsh(value: string | number): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 0;
    return Math.max(0, Math.round(value));
  }
  const cleaned = value.replace(/[^0-9]/g, '');
  if (!cleaned) return 0;
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

/**
 * Parse a positive integer quantity or markup percentage.
 */
export function parseWholeInt(value: string | number, min = 0): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return min;
    return Math.max(min, Math.round(value));
  }
  const cleaned = value.replace(/[^0-9]/g, '');
  if (!cleaned) return min;
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isFinite(parsed) ? Math.max(min, parsed) : min;
}

/**
 * Format integer KSh amount cleanly (e.g., "KSh 1,300").
 */
export function formatKsh(amount: number): string {
  const whole = Math.round(Number.isFinite(amount) ? amount : 0);
  return `KSh ${whole.toLocaleString('en-KE')}`;
}

/**
 * Integer landed cost per unit:
 * landed cost = purchase + allocated shipping + other allocated costs
 */
export function computeLandedCostPerUnit(
  unitPurchaseCost: number,
  allocatedShippingPerUnit: number,
  allocatedOtherPerUnit: number
): number {
  return (
    Math.round(unitPurchaseCost) +
    Math.round(allocatedShippingPerUnit) +
    Math.round(allocatedOtherPerUnit)
  );
}

/**
 * Integer suggested price using pure integer ratio arithmetic:
 * suggested price = landed cost * (1 + markup / 100)
 * Uses integer half-up rounding: floor((landedCost * (100 + markupPct) + 50) / 100)
 */
export function computeSuggestedPrice(landedCost: number, markupPct: number): number {
  const cost = Math.max(0, Math.round(landedCost));
  const markup = Math.max(0, Math.round(markupPct));
  return Math.floor((cost * (100 + markup) + 50) / 100);
}

/**
 * Integer profit per unit:
 * profit = selling price - landed cost
 */
export function computeProfitPerUnit(sellingPrice: number, landedCost: number): number {
  return Math.round(sellingPrice) - Math.round(landedCost);
}

/**
 * Margin % = (Profit / Selling Price) * 100
 * Displayed to 1 decimal when non-whole (e.g., 50% or 33.3%).
 */
export function computeMarginPct(sellingPrice: number, landedCost: number): number {
  const price = Math.round(sellingPrice);
  const cost = Math.round(landedCost);
  if (price <= 0) return 0;
  return Math.round(((price - cost) / price) * 1000) / 10;
}

/**
 * Markup % = (Profit / Landed Cost) * 100
 */
export function computeActualMarkupPct(sellingPrice: number, landedCost: number): number {
  const price = Math.round(sellingPrice);
  const cost = Math.round(landedCost);
  if (cost <= 0) return 0;
  return Math.round(((price - cost) / cost) * 1000) / 10;
}

/**
 * Distributes an integer total across weighted integer buckets using
 * Hamilton's largest-remainder method so the integer sum matches total exactly.
 */
function distributeIntegerByWeights(total: number, weights: number[]): number[] {
  const safeTotal = Math.max(0, Math.round(total));
  const n = weights.length;
  if (n === 0) return [];
  const weightSum = weights.reduce((acc, w) => acc + Math.max(0, Math.round(w)), 0);

  if (safeTotal === 0 || weightSum === 0) {
    // Fallback to equal distribution across lines if all weights are zero
    if (safeTotal === 0) return new Array(n).fill(0);
    const base = Math.floor(safeTotal / n);
    let rem = safeTotal - base * n;
    return weights.map(() => {
      if (rem > 0) {
        rem -= 1;
        return base + 1;
      }
      return base;
    });
  }

  const shares = weights.map((w, idx) => {
    const cleanW = Math.max(0, Math.round(w));
    const exactNumerator = safeTotal * cleanW;
    const floorVal = Math.floor(exactNumerator / weightSum);
    const remainder = exactNumerator % weightSum;
    return { idx, floorVal, remainder };
  });

  const allocatedSum = shares.reduce((acc, s) => acc + s.floorVal, 0);
  let remaining = safeTotal - allocatedSum;

  const sortedByRem = [...shares].sort((a, b) => b.remainder - a.remainder);
  for (let i = 0; i < sortedByRem.length && remaining > 0; i++) {
    shares[sortedByRem[i].idx].floorVal += 1;
    remaining -= 1;
  }

  return shares.map((s) => s.floorVal);
}

function roundDivide(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.floor((numerator + Math.floor(denominator / 2)) / denominator);
}

export interface PurchaseLineInput {
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPurchaseCost: number;
  manualShippingTotal?: number;
  manualOtherTotal?: number;
}

/**
 * Allocates shipping and other costs across purchase lines using pure integer math.
 */
export function allocatePurchaseCosts(
  lines: PurchaseLineInput[],
  shippingTotal: number,
  otherCostsTotal: number,
  method: AllocationMethod
): StockPurchaseLine[] {
  if (lines.length === 0) return [];

  const cleanLines = lines.map((line) => ({
    ...line,
    quantity: Math.max(1, Math.round(line.quantity)),
    unitPurchaseCost: Math.max(0, Math.round(line.unitPurchaseCost)),
    manualShippingTotal: Math.max(0, Math.round(line.manualShippingTotal ?? 0)),
    manualOtherTotal: Math.max(0, Math.round(line.manualOtherTotal ?? 0)),
  }));

  let shippingAllocations: number[];
  let otherAllocations: number[];

  if (method === 'manual') {
    shippingAllocations = cleanLines.map((l) => l.manualShippingTotal);
    otherAllocations = cleanLines.map((l) => l.manualOtherTotal);
  } else if (method === 'proportional_value') {
    const valueWeights = cleanLines.map((l) => l.quantity * l.unitPurchaseCost);
    shippingAllocations = distributeIntegerByWeights(shippingTotal, valueWeights);
    otherAllocations = distributeIntegerByWeights(otherCostsTotal, valueWeights);
  } else {
    // equal_per_unit
    const unitWeights = cleanLines.map((l) => l.quantity);
    shippingAllocations = distributeIntegerByWeights(shippingTotal, unitWeights);
    otherAllocations = distributeIntegerByWeights(otherCostsTotal, unitWeights);
  }

  return cleanLines.map((line, index) => {
    const linePurchaseCost = line.quantity * line.unitPurchaseCost;
    const allocatedShippingTotal = shippingAllocations[index] ?? 0;
    const allocatedOtherTotal = otherAllocations[index] ?? 0;
    const allocatedShippingPerUnit = roundDivide(allocatedShippingTotal, line.quantity);
    const allocatedOtherPerUnit = roundDivide(allocatedOtherTotal, line.quantity);
    const landedCostPerUnit = computeLandedCostPerUnit(
      line.unitPurchaseCost,
      allocatedShippingPerUnit,
      allocatedOtherPerUnit
    );
    const lineLandedCostTotal =
      linePurchaseCost + allocatedShippingTotal + allocatedOtherTotal;

    return {
      productId: line.productId,
      productName: line.productName,
      sku: line.sku,
      quantity: line.quantity,
      unitPurchaseCost: line.unitPurchaseCost,
      linePurchaseCost,
      allocatedShippingTotal,
      allocatedOtherTotal,
      allocatedShippingPerUnit,
      allocatedOtherPerUnit,
      landedCostPerUnit,
      lineLandedCostTotal,
    };
  });
}
