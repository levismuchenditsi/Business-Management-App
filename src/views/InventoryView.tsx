import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ClipboardCheck,
  History,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type {
  CustomerReturn,
  InventoryBatch,
  PaymentStatus,
  Product,
  ProductReconciliationRow,
  Sale,
  SaleReversal,
  StockAdjustment,
  StockCount,
  StockPurchase,
  SupplierPayment,
} from '../types/business';
import { deleteStockPurchase, updatePurchasePaymentStatus } from '../db/database';
import {
  getPurchaseOrderStatus,
  getPurchaseOrderStatusLabel,
  getPurchasePaymentSummary,
  getPurchaseSourceLabel,
  getPurchaseSourceType,
  isPurchaseInTransit,
} from '../utils/accounting';
import { buildProductReconciliation } from '../utils/reconciliation';
import { formatNairobiDate, formatNairobiDateTime } from '../utils/format';
import { computeSuggestedPrice, formatKsh } from '../utils/money';
import { ProductMovementModal } from '../components/ProductMovementModal';

interface InventoryViewProps {
  products: Product[];
  batches: InventoryBatch[];
  purchases: StockPurchase[];
  sales: Sale[];
  saleReversals: SaleReversal[];
  customerReturns: CustomerReturn[];
  stockAdjustments: StockAdjustment[];
  stockCounts: StockCount[];
  supplierPayments: SupplierPayment[];
  onAddStockPurchase: (productId?: string) => void;
  onEditPurchase?: (purchase: StockPurchase) => void;
  onOpenStockAdjustment: (productId?: string) => void;
  onOpenPhysicalCount: () => void;
  onOpenCustomerReturn: () => void;
  onPaySupplier: (purchase: StockPurchase) => void;
  onOpenOrders?: () => void;
}

type InventorySubTab = 'reconciliation' | 'batches' | 'purchases' | 'adjustments' | 'returns';
type StockHealthFilter = 'all' | 'in_stock' | 'low_stock' | 'out_of_stock';

export const InventoryView: React.FC<InventoryViewProps> = ({
  products,
  batches,
  purchases,
  sales,
  saleReversals,
  customerReturns,
  stockAdjustments,
  stockCounts,
  supplierPayments,
  onAddStockPurchase,
  onEditPurchase,
  onOpenStockAdjustment,
  onOpenPhysicalCount,
  onOpenCustomerReturn,
  onPaySupplier,
  onOpenOrders,
}) => {
  const [subTab, setSubTab] = useState<InventorySubTab>('reconciliation');
  const [searchQuery, setSearchQuery] = useState('');
  const [stockFilter, setStockFilter] = useState<StockHealthFilter>('all');
  const [productFilter, setProductFilter] = useState<string>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [movementProductId, setMovementProductId] = useState<string | null>(null);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const reconciliationRows = useMemo(
    () =>
      buildProductReconciliation(
        products,
        purchases,
        batches,
        sales,
        customerReturns,
        stockAdjustments
      ).sort((a, b) => a.product.name.localeCompare(b.product.name)),
    [products, purchases, batches, sales, customerReturns, stockAdjustments]
  );

  const filteredReconciliation = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reconciliationRows.filter((row) => {
      if (stockFilter === 'out_of_stock' && row.batchStock !== 0) return false;
      if (
        stockFilter === 'low_stock' &&
        (row.batchStock === 0 || row.batchStock > row.product.minStockAlert)
      ) {
        return false;
      }
      if (stockFilter === 'in_stock' && row.batchStock <= row.product.minStockAlert) {
        return false;
      }
      if (!q) return true;
      return (
        row.product.name.toLowerCase().includes(q) ||
        row.product.sku.toLowerCase().includes(q) ||
        row.product.category.toLowerCase().includes(q) ||
        row.product.supplier.toLowerCase().includes(q)
      );
    });
  }, [reconciliationRows, searchQuery, stockFilter]);

  const inventorySummary = useMemo(() => {
    let totalUnits = 0;
    let totalCostValue = 0;
    let totalSellingValue = 0;
    let totalLosses = 0;
    let lowCount = 0;
    let outCount = 0;

    for (const row of reconciliationRows) {
      totalUnits += row.batchStock;
      totalCostValue += row.stockValueAtCost;
      totalSellingValue += row.estimatedSellingValue;
      totalLosses += row.lossValue;
      if (row.batchStock === 0) outCount += 1;
      else if (row.batchStock <= row.product.minStockAlert) lowCount += 1;
    }

    return {
      totalUnits,
      totalCostValue,
      totalSellingValue,
      totalLosses,
      lowCount,
      outCount,
    };
  }, [reconciliationRows]);

  const movementRow: ProductReconciliationRow | null = useMemo(
    () => reconciliationRows.find((r) => r.product.id === movementProductId) ?? null,
    [reconciliationRows, movementProductId]
  );

  const fifoBatches = useMemo(() => {
    return [...batches]
      .filter((b) => (productFilter === 'all' ? true : b.productId === productFilter))
      .sort((a, b) =>
        a.purchaseDate !== b.purchaseDate
          ? a.purchaseDate.localeCompare(b.purchaseDate)
          : a.createdAt.localeCompare(b.createdAt)
      );
  }, [batches, productFilter]);

  const sortedPurchases = useMemo(
    () =>
      [...purchases].sort(
        (a, b) =>
          b.purchaseDate.localeCompare(a.purchaseDate) ||
          b.createdAt.localeCompare(a.createdAt)
      ),
    [purchases]
  );

  const sortedAdjustments = useMemo(
    () =>
      [...stockAdjustments].sort(
        (a, b) =>
          b.adjustmentDate.localeCompare(a.adjustmentDate) ||
          b.createdAt.localeCompare(a.createdAt)
      ),
    [stockAdjustments]
  );

  const sortedCounts = useMemo(
    () =>
      [...stockCounts].sort(
        (a, b) =>
          b.countDate.localeCompare(a.countDate) || b.createdAt.localeCompare(a.createdAt)
      ),
    [stockCounts]
  );

  const sortedReturns = useMemo(
    () =>
      [...customerReturns].sort(
        (a, b) =>
          b.returnDateTime.localeCompare(a.returnDateTime) ||
          b.createdAt.localeCompare(a.createdAt)
      ),
    [customerReturns]
  );

  const allocationLabel = (method: StockPurchase['allocationMethod']) => {
    if (method === 'equal_per_unit') return 'Equal per unit';
    if (method === 'proportional_value') return 'Proportional to value';
    return 'Manual';
  };

  return (
    <div className="space-y-4">
      {/* Header & Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Inventory &amp; Reconciliation
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {inventorySummary.totalUnits.toLocaleString('en-KE')} units ·{' '}
            {formatKsh(inventorySummary.totalCostValue)} cost value
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenPhysicalCount}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
          >
            <ClipboardCheck className="h-4 w-4" />
            <span>Stock Count</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenStockAdjustment()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>Adjust</span>
          </button>

          <button
            type="button"
            onClick={() => onAddStockPurchase()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:opacity-95 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Buy Stock</span>
          </button>
        </div>
      </div>

      {/* Valuation & Loss Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Stock Value (Cost)</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white">
            {formatKsh(inventorySummary.totalCostValue)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Est. Selling Value</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-emerald-700 dark:text-emerald-400">
            {formatKsh(inventorySummary.totalSellingValue)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Damaged / Lost Losses
          </div>
          <div
            className={`mt-1 font-mono tabular-nums text-lg font-bold ${
              inventorySummary.totalLosses > 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {formatKsh(inventorySummary.totalLosses)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Alerts</div>
          <div className="mt-1 font-mono tabular-nums text-sm font-semibold">
            <span className="text-amber-600 dark:text-amber-400">
              {inventorySummary.lowCount} low
            </span>{' '}
            ·{' '}
            <span className="text-red-600 dark:text-red-400">
              {inventorySummary.outCount} out
            </span>
          </div>
        </div>
      </section>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {[
          { id: 'reconciliation' as const, label: `Reconciliation (${products.length})` },
          { id: 'batches' as const, label: `FIFO Batches (${batches.length})` },
          { id: 'purchases' as const, label: `Purchases (${purchases.length})` },
          { id: 'returns' as const, label: `Returns (${customerReturns.length})` },
          { id: 'adjustments' as const, label: `Adjustments (${stockAdjustments.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
              subTab === tab.id
                ? 'bg-[#0B1528] text-white dark:bg-emerald-600'
                : 'bg-white dark:bg-[#111E36] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {feedback && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs font-medium text-amber-800 dark:text-amber-300">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-semibold underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: RECONCILIATION */}
      {subTab === 'reconciliation' && (
        <div className="space-y-3">
          {products.length > 0 && (
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search product, SKU, category..."
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] pl-10 pr-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {[
                  { id: 'all' as const, label: 'All' },
                  { id: 'in_stock' as const, label: 'Healthy' },
                  { id: 'low_stock' as const, label: 'Low Stock' },
                  { id: 'out_of_stock' as const, label: 'Out of Stock' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStockFilter(f.id)}
                    className={`min-h-[40px] rounded-xl px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                      stockFilter === f.id
                        ? 'bg-[#0B1528] text-white dark:bg-emerald-600'
                        : 'bg-white dark:bg-[#111E36] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {filteredReconciliation.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {products.length === 0
                ? 'Add products to view inventory reconciliation.'
                : 'No products match your search or stock filter.'}
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden lg:block overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B1528]/60 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Product</th>
                      <th className="px-3 py-3 font-semibold text-right">Open</th>
                      <th className="px-3 py-3 font-semibold text-right">+ Purch</th>
                      <th className="px-3 py-3 font-semibold text-right">
                        <div>Returned</div>
                        <div className="text-[10px] font-normal text-slate-400">
                          already deducted from Net Sold
                        </div>
                      </th>
                      <th className="px-3 py-3 font-semibold text-right">- Net Sold</th>
                      <th className="px-3 py-3 font-semibold text-right">- Dmg/Lost</th>
                      <th className="px-3 py-3 font-semibold text-right">Other Adj</th>
                      <th className="px-3 py-3 font-semibold text-right">= Stock</th>
                      <th className="px-3 py-3 font-semibold text-right">Cost Value</th>
                      <th className="px-3 py-3 font-semibold text-right">Est. Retail</th>
                      <th className="px-4 py-3 font-semibold text-right">History</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredReconciliation.map((row) => {
                      const isOut = row.batchStock === 0;
                      const isLow =
                        !isOut && row.batchStock <= row.product.minStockAlert;

                      return (
                        <tr
                          key={row.product.id}
                          className={
                            isOut
                              ? 'bg-red-50/60 dark:bg-red-950/20'
                              : isLow
                                ? 'bg-amber-50/60 dark:bg-amber-950/20'
                                : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                          }
                        >
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {row.product.name}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="font-mono">{row.product.sku}</span> · Min{' '}
                              {row.product.minStockAlert}
                              {isOut && (
                                <span className="ml-1.5 font-semibold text-red-600 dark:text-red-400">
                                  · Out of stock
                                </span>
                              )}
                              {isLow && (
                                <span className="ml-1.5 font-semibold text-amber-700 dark:text-amber-400">
                                  · Low stock
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums">
                            {row.openingQty}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                            {row.purchasedQty}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {row.returnedQty}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums">
                            {row.netSoldQty}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums text-red-600 dark:text-red-400">
                            {row.damagedLostQty}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums">
                            {row.otherAdjustmentNetQty > 0
                              ? `+${row.otherAdjustmentNetQty}`
                              : row.otherAdjustmentNetQty}
                          </td>
                          <td
                            className={`px-3 py-3 text-right font-mono tabular-nums font-bold ${
                              isOut
                                ? 'text-red-600 dark:text-red-400'
                                : isLow
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {row.reconciledStock}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold">
                            {formatKsh(row.stockValueAtCost)}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                            {formatKsh(row.estimatedSellingValue)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => setMovementProductId(row.product.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                            >
                              <History className="h-3.5 w-3.5" />
                              <span>Ledger</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Reconciliation Cards */}
              <div className="space-y-3 lg:hidden">
                {filteredReconciliation.map((row) => {
                  const isOut = row.batchStock === 0;
                  const isLow = !isOut && row.batchStock <= row.product.minStockAlert;

                  return (
                    <div
                      key={row.product.id}
                      className={`rounded-2xl border p-4 space-y-3 ${
                        isOut
                          ? 'border-red-300 dark:border-red-900/70 bg-red-50/50 dark:bg-red-950/20'
                          : isLow
                            ? 'border-amber-300 dark:border-amber-900/70 bg-amber-50/50 dark:bg-amber-950/20'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {(isOut || isLow) && (
                              <AlertTriangle
                                className={`h-4 w-4 shrink-0 ${
                                  isOut
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-amber-600 dark:text-amber-400'
                                }`}
                              />
                            )}
                            <h2 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                              {row.product.name}
                            </h2>
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-mono">{row.product.sku}</span> · Min{' '}
                            {row.product.minStockAlert}
                            {isOut && (
                              <span className="ml-1 font-semibold text-red-600 dark:text-red-400">
                                · Out of stock
                              </span>
                            )}
                            {isLow && (
                              <span className="ml-1 font-semibold text-amber-700 dark:text-amber-400">
                                · Low stock
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div
                            className={`font-mono tabular-nums text-lg font-bold ${
                              isOut
                                ? 'text-red-600 dark:text-red-400'
                                : isLow
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {row.reconciledStock}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            in stock
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 border-t border-slate-200/70 dark:border-slate-800 pt-2.5 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        <div>Open: {row.openingQty}</div>
                        <div>+Purch: {row.purchasedQty}</div>
                        <div>-Net Sold: {row.netSoldQty}</div>
                        <div>-Dmg/Lost: {row.damagedLostQty}</div>
                        <div>
                          Other:{' '}
                          {row.otherAdjustmentNetQty > 0
                            ? `+${row.otherAdjustmentNetQty}`
                            : row.otherAdjustmentNetQty}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          Returned: {row.returnedQty}
                        </div>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Returned ({row.returnedQty}): info only, already deducted from Net Sold
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-slate-200/70 dark:border-slate-800 pt-2.5 text-xs">
                        <div className="font-mono tabular-nums">
                          <span className="text-slate-500 dark:text-slate-400">Cost </span>
                          <strong className="text-slate-900 dark:text-white">
                            {formatKsh(row.stockValueAtCost)}
                          </strong>
                          <span className="text-slate-400"> · </span>
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                            Sell {formatKsh(row.estimatedSellingValue)}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => setMovementProductId(row.product.id)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200"
                        >
                          <History className="h-3.5 w-3.5" />
                          <span>Movements</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: FIFO BATCHES */}
      {subTab === 'batches' && (
        <div className="space-y-3">
          {products.length > 0 && (
            <select
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value)}
              aria-label="Filter FIFO batches by product"
              className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 focus:border-emerald-600 focus:outline-none"
            >
              <option value="all">All Products</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku})
                </option>
              ))}
            </select>
          )}

          {fifoBatches.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-8 text-center space-y-3">
              <Layers className="mx-auto h-8 w-8 text-slate-400" />
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                No FIFO inventory batches yet
              </div>
            </div>
          ) : (
            fifoBatches.map((batch, index) => {
              const prod = productMap.get(batch.productId);
              const markup = prod?.targetMarkupPct ?? 100;
              const suggestedPrice = computeSuggestedPrice(batch.landedCostPerUnit, markup);

              return (
                <div
                  key={batch.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        FIFO #{index + 1} · {formatNairobiDate(batch.purchaseDate)}
                        {batch.supplierReference ? ` · Ref ${batch.supplierReference}` : ''}
                      </div>
                      <h3 className="mt-0.5 text-base font-semibold text-slate-900 dark:text-white truncate">
                        {prod?.name ?? 'Unknown Product'}
                      </h3>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono tabular-nums text-base font-bold text-slate-900 dark:text-white">
                        {batch.remainingQty} / {batch.initialQty}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        units left
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 border-t border-slate-100 dark:border-slate-800 pt-3 text-xs">
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Unit Price
                      </div>
                      <div className="mt-0.5 font-mono tabular-nums font-medium">
                        {formatKsh(batch.unitPurchaseCost)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Shipping / unit
                      </div>
                      <div className="mt-0.5 font-mono tabular-nums font-medium">
                        {formatKsh(batch.allocatedShippingPerUnit)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Other / unit
                      </div>
                      <div className="mt-0.5 font-mono tabular-nums font-medium">
                        {formatKsh(batch.allocatedOtherPerUnit)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Landed / unit
                      </div>
                      <div className="mt-0.5 font-mono tabular-nums font-bold">
                        {formatKsh(batch.landedCostPerUnit)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Suggested ({markup}%)
                      </div>
                      <div className="mt-0.5 font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                        {formatKsh(suggestedPrice)}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: PURCHASES */}
      {subTab === 'purchases' && (
        <div className="space-y-3">
          {sortedPurchases.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No stock purchases recorded yet.
            </div>
          ) : (
            sortedPurchases.map((pur) => {
              const paySummary = getPurchasePaymentSummary(pur, supplierPayments);
              const sourceType = getPurchaseSourceType(pur);
              const sourceLabel = getPurchaseSourceLabel(sourceType);
              const orderStatus = getPurchaseOrderStatus(pur);
              const orderStatusLabel = getPurchaseOrderStatusLabel(pur);
              const inTransit = isPurchaseInTransit(pur);
              const isCancelled = orderStatus === 'cancelled';

              return (
              <div
                key={pur.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {formatNairobiDate(pur.purchaseDate)} · {sourceLabel} ·{' '}
                      <span
                        className={`font-semibold ${
                          isCancelled
                            ? 'text-slate-500 dark:text-slate-400'
                            : inTransit
                              ? 'text-sky-700 dark:text-sky-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {orderStatusLabel}
                      </span>{' '}
                      · {allocationLabel(pur.allocationMethod)}
                      {pur.supplierReference ? ` · ${pur.supplierReference}` : ''}
                    </div>
                    <h3 className="mt-0.5 text-base font-semibold text-slate-900 dark:text-white">
                      {pur.supplierName || 'Direct Supplier Purchase'}
                    </h3>
                    {inTransit && (
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-sky-700 dark:text-sky-400">
                        <span>
                          In transit — FIFO batches are created when marked Arrived
                          {pur.expectedArrivalDate
                            ? ` (expected ${formatNairobiDate(pur.expectedArrivalDate)})`
                            : ''}
                          .
                        </span>
                        {onOpenOrders && (
                          <button
                            type="button"
                            onClick={onOpenOrders}
                            className="font-semibold underline"
                          >
                            Manage in Orders
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {!isCancelled && paySummary.outstandingBalance > 0 && (
                      <button
                        type="button"
                        onClick={() => onPaySupplier(pur)}
                        className="min-h-[36px] rounded-lg bg-[#0B1528] dark:bg-emerald-600 px-3 text-xs font-semibold text-white whitespace-nowrap"
                      >
                        Pay ({formatKsh(paySummary.outstandingBalance)})
                      </button>
                    )}

                    {isCancelled ? (
                      <span className="min-h-[36px] inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Cancelled
                      </span>
                    ) : sourceType === 'local' && paySummary.outstandingBalance === 0 ? (
                      <span className="min-h-[36px] inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        Paid
                      </span>
                    ) : (
                      <select
                        value={paySummary.paymentStatus}
                        aria-label="Update payment status"
                        onChange={(e) =>
                          void updatePurchasePaymentStatus(pur.id, e.target.value as PaymentStatus)
                        }
                        className="min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] px-2.5 py-1 text-xs font-semibold capitalize text-slate-800 dark:text-slate-200 focus:outline-none"
                      >
                        <option value="paid">Paid</option>
                        <option value="partial">Partial</option>
                        <option value="unpaid">Unpaid</option>
                      </select>
                    )}

                    {onEditPurchase && (
                      <button
                        type="button"
                        onClick={() => onEditPurchase(pur)}
                        aria-label="Edit purchase"
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    )}

                    {confirmDeleteId === pur.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            void deleteStockPurchase(pur.id).then((res) => {
                              if (!res.ok && res.reason) {
                                setFeedback(res.reason);
                              } else {
                                setFeedback(null);
                              }
                              setConfirmDeleteId(null);
                            });
                          }}
                          className="min-h-[36px] rounded-lg bg-red-600 px-2.5 text-xs font-semibold text-white"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(pur.id)}
                        aria-label="Delete purchase"
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
                  {pur.items.map((item, idx) => (
                    <div
                      key={`${pur.id}-${idx}`}
                      className="flex items-center justify-between gap-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {item.productName}{' '}
                          <span className="font-mono text-slate-400">({item.sku})</span>
                        </div>
                        <div className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {item.quantity} × {formatKsh(item.landedCostPerUnit)} landed/unit
                        </div>
                      </div>
                      <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white shrink-0">
                        {formatKsh(item.lineLandedCostTotal)}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2.5 text-xs">
                  <div className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Stock {formatKsh(pur.totalPurchaseCost)} · Ship {formatKsh(pur.shippingTotal)}{' '}
                    · Other {formatKsh(pur.otherCostsTotal)} · Paid {formatKsh(paySummary.amountPaid)}
                  </div>
                  <div className="font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                    Total {formatKsh(pur.totalLandedCost)}
                  </div>
                </div>
              </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 4: CUSTOMER RETURNS */}
      {subTab === 'returns' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onOpenCustomerReturn}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Record Customer Return</span>
            </button>
          </div>

          {sortedReturns.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No customer returns recorded yet.
            </div>
          ) : (
            sortedReturns.map((ret) => (
              <div
                key={ret.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4 space-y-2.5 text-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                        {ret.returnRef}
                      </span>{' '}
                      · Sale <span className="font-mono">{ret.saleRef}</span> ·{' '}
                      {formatNairobiDateTime(ret.returnDateTime)}
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
                      {ret.customerName || 'Walk-in Customer'}
                    </div>
                    <div className="mt-0.5 text-slate-600 dark:text-slate-300">
                      Reason: {ret.reason}
                    </div>
                  </div>

                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      - {formatKsh(ret.refundAmount)} rev
                    </div>
                    <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                      - {formatKsh(ret.cogsReduced)} COGS
                    </div>
                  </div>
                </div>

                <div className="border-t border-slate-100 dark:border-slate-800 pt-2 flex flex-wrap justify-between gap-2 text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  <span>
                    {ret.items.map((i) => `${i.productName} × ${i.quantity}`).join(', ')}
                  </span>
                  <span>
                    Bal reduced {formatKsh(ret.balanceReduced)} · Cash out{' '}
                    {formatKsh(ret.cashRefundOut)} ({ret.refundMethod})
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 5: STOCK ADJUSTMENTS & PHYSICAL COUNTS */}
      {subTab === 'adjustments' && (
        <div className="space-y-4">
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={onOpenPhysicalCount}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              <span>Physical Stock Count</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenStockAdjustment()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>New Adjustment</span>
            </button>
          </div>

          {sortedAdjustments.length === 0 && sortedCounts.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No stock adjustments or physical stock counts recorded yet.
            </div>
          ) : (
            <div className="space-y-3">
              {sortedAdjustments.map((adj) => (
                <div
                  key={adj.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                        {adj.adjustmentRef}
                      </span>{' '}
                      · {formatNairobiDate(adj.adjustmentDate)} · {adj.adjustmentType}
                      {adj.isLoss ? ' (Stock Loss)' : ''}
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {adj.productName}{' '}
                      <span className="font-mono text-xs font-normal text-slate-400">
                        ({adj.sku})
                      </span>
                    </div>
                    <div className="mt-0.5 text-slate-600 dark:text-slate-300">
                      Reason: {adj.reason}
                    </div>
                  </div>

                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div
                      className={`text-sm font-bold ${
                        adj.signedQuantity < 0
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {adj.signedQuantity > 0 ? `+${adj.signedQuantity}` : adj.signedQuantity} units
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {adj.isLoss ? 'Loss ' : 'Cost '}
                      {formatKsh(adj.totalCost)}
                    </div>
                  </div>
                </div>
              ))}

              {sortedCounts.length > 0 && (
                <div className="pt-2 space-y-2.5">
                  <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Physical Stock Counts ({sortedCounts.length})
                  </h2>
                  {sortedCounts.map((cnt) => (
                    <div
                      key={cnt.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">
                          {cnt.countRef} · {formatNairobiDate(cnt.countDate)}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {cnt.items.length} products counted
                        </span>
                      </div>
                      {cnt.notes && (
                        <div className="text-slate-500 dark:text-slate-400">{cnt.notes}</div>
                      )}
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
                        {cnt.items.map((item) => (
                          <div
                            key={item.productId}
                            className="py-1.5 flex items-center justify-between gap-2 font-mono tabular-nums"
                          >
                            <span className="font-sans text-slate-800 dark:text-slate-200 truncate">
                              {item.productName}
                            </span>
                            <span className="shrink-0 text-slate-600 dark:text-slate-300">
                              Sys {item.systemQty} → Counted {item.countedQty} (
                              {item.difference > 0 ? `+${item.difference}` : item.difference})
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <ProductMovementModal
        row={movementRow}
        purchases={purchases}
        sales={sales}
        saleReversals={saleReversals}
        customerReturns={customerReturns}
        stockAdjustments={stockAdjustments}
        onClose={() => setMovementProductId(null)}
      />
    </div>
  );
};
