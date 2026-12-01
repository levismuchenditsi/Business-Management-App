import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import type {
  AdjustmentDirection,
  AdjustmentType,
  InventoryBatch,
  Product,
} from '../types/business';
import { recordStockAdjustment } from '../db/database';
import { computeFifoSalePlan, getAvailableStockMap, sortBatchesFifo } from '../utils/fifo';
import { getNairobiTodayDate } from '../utils/format';
import { formatKsh, parseWholeInt, parseWholeKsh } from '../utils/money';

interface StockAdjustmentModalProps {
  open: boolean;
  products: Product[];
  batches: InventoryBatch[];
  preselectedProductId?: string | null;
  onClose: () => void;
  onSaved?: () => void;
}

const ADJUSTMENT_TYPES: AdjustmentType[] = ['Damaged', 'Lost', 'Other'];

export const StockAdjustmentModal: React.FC<StockAdjustmentModalProps> = ({
  open,
  products,
  batches,
  preselectedProductId,
  onClose,
  onSaved,
}) => {
  const [productId, setProductId] = useState('');
  const [adjustmentType, setAdjustmentType] = useState<AdjustmentType>('Damaged');
  const [direction, setDirection] = useState<AdjustmentDirection>('out');
  const [quantity, setQuantity] = useState('1');
  const [adjustmentDate, setAdjustmentDate] = useState(getNairobiTodayDate());
  const [reason, setReason] = useState('');
  const [surplusUnitCost, setSurplusUnitCost] = useState('0');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stockMap = useMemo(() => getAvailableStockMap(batches), [batches]);
  const selectedProduct = useMemo(
    () => products.find((p) => p.id === productId) ?? null,
    [products, productId]
  );

  useEffect(() => {
    if (!open) return;
    setError(null);
    const defaultProd =
      products.find((p) => p.id === preselectedProductId) ?? products[0] ?? null;
    setProductId(defaultProd?.id ?? '');
    setAdjustmentType('Damaged');
    setDirection('out');
    setQuantity('1');
    setAdjustmentDate(getNairobiTodayDate());
    setReason('');
  }, [open, preselectedProductId, products]);

  // Keep surplus default unit cost synced to product's latest batch landed cost
  useEffect(() => {
    if (!selectedProduct) return;
    const prodBatches = sortBatchesFifo(
      batches.filter((b) => b.productId === selectedProduct.id)
    );
    const latestCost = prodBatches[prodBatches.length - 1]?.landedCostPerUnit ?? 0;
    setSurplusUnitCost(String(latestCost));
  }, [selectedProduct, batches]);

  const effectiveDirection: AdjustmentDirection =
    adjustmentType === 'Damaged' || adjustmentType === 'Lost' ? 'out' : direction;

  const fifoWriteOffPreview = useMemo(() => {
    if (!selectedProduct || effectiveDirection !== 'out') return null;
    const qty = parseWholeInt(quantity, 0);
    if (qty <= 0) return { ok: false as const, error: 'Enter at least 1 unit.', cost: 0 };
    try {
      const plan = computeFifoSalePlan(
        [
          {
            productId: selectedProduct.id,
            productName: selectedProduct.name,
            sku: selectedProduct.sku,
            quantity: qty,
            sellingPricePerUnit: 0,
          },
        ],
        batches
      );
      return { ok: true as const, error: null, cost: plan.cogs };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : 'Insufficient stock.',
        cost: 0,
      };
    }
  }, [selectedProduct, effectiveDirection, quantity, batches]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!selectedProduct) {
      setError('Select a product.');
      return;
    }
    const qty = parseWholeInt(quantity, 0);
    if (qty <= 0) {
      setError('Quantity must be at least 1 unit.');
      return;
    }
    if (!reason.trim()) {
      setError('Reason is required for stock adjustments.');
      return;
    }
    if (effectiveDirection === 'out' && fifoWriteOffPreview && !fifoWriteOffPreview.ok) {
      setError(fifoWriteOffPreview.error);
      return;
    }

    setSaving(true);
    try {
      await recordStockAdjustment({
        productId: selectedProduct.id,
        adjustmentType,
        direction: effectiveDirection,
        quantity: qty,
        adjustmentDate,
        reason,
        surplusUnitCost:
          effectiveDirection === 'in' ? parseWholeKsh(surplusUnitCost) : undefined,
      });
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save adjustment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full sm:max-w-lg flex-col rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-3 h-1.5 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden" />

        <div className="flex items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Stock Adjustment
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Damaged &amp; Lost write-offs use FIFO cost and are tracked as losses
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close adjustment modal"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {products.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">
            Add products before recording stock adjustments.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            {(error || (effectiveDirection === 'out' && fifoWriteOffPreview?.error)) && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error ?? fifoWriteOffPreview?.error}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Product
              </label>
              <select
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.sku}) — {stockMap.get(p.id) ?? 0} in stock
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Adjustment Type
              </label>
              <div className="grid grid-cols-3 gap-2">
                {ADJUSTMENT_TYPES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setAdjustmentType(t)}
                    className={`min-h-[42px] rounded-xl border px-3 text-xs font-semibold transition ${
                      adjustmentType === t
                        ? 'border-[#0B1528] bg-[#0B1528] text-white dark:border-emerald-500 dark:bg-emerald-600'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {adjustmentType === 'Other' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Direction
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDirection('out')}
                    className={`min-h-[40px] rounded-xl border text-xs font-semibold transition ${
                      direction === 'out'
                        ? 'border-[#0B1528] bg-[#0B1528] text-white dark:border-emerald-500 dark:bg-emerald-600'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    Reduce Stock (-)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDirection('in')}
                    className={`min-h-[40px] rounded-xl border text-xs font-semibold transition ${
                      direction === 'in'
                        ? 'border-[#0B1528] bg-[#0B1528] text-white dark:border-emerald-500 dark:bg-emerald-600'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    Add Surplus (+)
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Quantity (Units)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  step={1}
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value.replace(/[^0-9]/g, ''))}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Date (EAT)
                </label>
                <input
                  type="date"
                  required
                  value={adjustmentDate}
                  onChange={(e) => setAdjustmentDate(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            {effectiveDirection === 'in' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Unit Cost for Added Stock (KSh)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={surplusUnitCost}
                  onChange={(e) => setSurplusUnitCost(e.target.value.replace(/[^0-9]/g, ''))}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Reason *
              </label>
              <input
                type="text"
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Explain why this stock adjustment is being recorded"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div className="rounded-xl bg-[#0B1528] dark:bg-[#070E1B] p-4 text-white text-xs space-y-1.5">
              <div className="flex justify-between text-slate-300">
                <span>
                  {adjustmentType === 'Damaged' || adjustmentType === 'Lost'
                    ? 'FIFO Stock Loss (Separate from COGS)'
                    : effectiveDirection === 'out'
                      ? 'FIFO Cost Removed'
                      : 'Stock Cost Added'}
                </span>
                <span className="font-mono tabular-nums font-bold text-amber-400">
                  {effectiveDirection === 'out'
                    ? formatKsh(fifoWriteOffPreview?.cost ?? 0)
                    : formatKsh(parseWholeInt(quantity, 0) * parseWholeKsh(surplusUnitCost))}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 pb-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 min-h-[46px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  saving || (effectiveDirection === 'out' && !fifoWriteOffPreview?.ok)
                }
                className="flex-1 min-h-[46px] rounded-xl bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Adjustment'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
