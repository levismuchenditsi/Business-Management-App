import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, Plus, Trash2, X } from 'lucide-react';
import type {
  InventoryBatch,
  PriceChangeReminder,
  Product,
  Sale,
  SalePaymentMethod,
} from '../types/business';
import { getNextSaleRef, recordSaleWithReminders, reverseAndEditSale } from '../db/database';
import {
  computeFifoSalePlan,
  computeSaleFinancials,
  evaluateSaleLinePriceWarning,
  getAvailableStockMap,
  getDefaultSellingPriceForProduct,
  sortBatchesFifo,
} from '../utils/fifo';
import {
  extractDateTimeLocalPart,
  getNairobiDateTimeLocal,
  toNairobiIsoFromLocal,
} from '../utils/format';
import { formatKsh, computeSuggestedPrice, parseWholeInt, parseWholeKsh } from '../utils/money';

function formatBatchCostList(costs: number[]): string {
  const formatted = costs.map((c) => Math.round(c).toLocaleString('en-KE'));
  if (formatted.length === 0) return '';
  if (formatted.length === 1) return `KSh ${formatted[0]}`;
  if (formatted.length === 2) return `KSh ${formatted[0]} and ${formatted[1]}`;
  return `KSh ${formatted.slice(0, -1).join(', ')} and ${formatted[formatted.length - 1]}`;
}

interface SaleFormModalProps {
  open: boolean;
  products: Product[];
  batches: InventoryBatch[];
  saleToEdit?: Sale | null;
  onClose: () => void;
  onSaved?: (sale: Sale, priceChangeReminders: PriceChangeReminder[]) => void;
}

interface DraftLine {
  key: string;
  productId: string;
  quantity: string;
  sellingPricePerUnit: string;
}

const PAYMENT_METHODS: SalePaymentMethod[] = ['Cash', 'M-Pesa', 'Bank transfer', 'Other'];

export const SaleFormModal: React.FC<SaleFormModalProps> = ({
  open,
  products,
  batches,
  saleToEdit,
  onClose,
  onSaved,
}) => {
  const [nextSaleRef, setNextSaleRef] = useState('S-0001');
  const [customerName, setCustomerName] = useState('');
  const [saleDateTimeLocal, setSaleDateTimeLocal] = useState(getNairobiDateTimeLocal());
  const [paymentMethod, setPaymentMethod] = useState<SalePaymentMethod>('Cash');
  const [discount, setDiscount] = useState('0');
  const [amountPaidNow, setAmountPaidNow] = useState('0');
  const [paidEditedManually, setPaidEditedManually] = useState(false);
  const [totalAtLastPaidEdit, setTotalAtLastPaidEdit] = useState<number | null>(null);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [editReason, setEditReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // If editing an existing sale, compute effective batches with original sale's consumed quantities restored
  const effectiveBatches = useMemo(() => {
    if (!saleToEdit) return batches;
    const restoredAdd = new Map<string, number>();
    for (const item of saleToEdit.items) {
      for (const c of item.batchesConsumed) {
        restoredAdd.set(c.batchId, (restoredAdd.get(c.batchId) ?? 0) + c.quantity);
      }
    }
    return batches.map((b) => ({
      ...b,
      remainingQty: b.remainingQty + (restoredAdd.get(b.id) ?? 0),
    }));
  }, [batches, saleToEdit]);

  const stockMap = useMemo(() => getAvailableStockMap(effectiveBatches), [effectiveBatches]);
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const fallbackBatchByProduct = useMemo(() => {
    const map = new Map<string, InventoryBatch>();
    const sorted = sortBatchesFifo(effectiveBatches);
    for (const b of sorted) {
      if (b.remainingQty > 0 && !map.has(b.productId)) {
        map.set(b.productId, b);
      }
    }
    for (let i = sorted.length - 1; i >= 0; i--) {
      const b = sorted[i];
      if (!map.has(b.productId)) {
        map.set(b.productId, b);
      }
    }
    return map;
  }, [effectiveBatches]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    void getNextSaleRef().then(setNextSaleRef);

    if (saleToEdit) {
      setCustomerName(saleToEdit.customerName);
      setSaleDateTimeLocal(extractDateTimeLocalPart(saleToEdit.saleDateTime));
      setPaymentMethod(saleToEdit.paymentMethod);
      setDiscount(String(saleToEdit.discount));
      setAmountPaidNow(String(saleToEdit.amountPaid));
      setPaidEditedManually(true);
      setTotalAtLastPaidEdit(saleToEdit.revenue);
      setEditReason('');
      setLines(
        saleToEdit.items.map((item) => ({
          key: crypto.randomUUID(),
          productId: item.productId,
          quantity: String(item.quantity),
          sellingPricePerUnit: String(item.sellingPricePerUnit),
        }))
      );
    } else {
      setCustomerName('');
      setSaleDateTimeLocal(getNairobiDateTimeLocal());
      setPaymentMethod('Cash');
      setDiscount('0');
      setPaidEditedManually(false);
      setTotalAtLastPaidEdit(null);
      setEditReason('');

      const firstInStock =
        products.find((p) => (stockMap.get(p.id) ?? 0) > 0) ?? products[0] ?? null;

      if (firstInStock) {
        const defaultPrice = getDefaultSellingPriceForProduct(firstInStock, effectiveBatches);
        setLines([
          {
            key: crypto.randomUUID(),
            productId: firstInStock.id,
            quantity: '1',
            sellingPricePerUnit: String(defaultPrice),
          },
        ]);
      } else {
        setLines([]);
      }
    }
  }, [open, saleToEdit]);

  const fifoPreview = useMemo(() => {
    if (lines.length === 0) {
      return { ok: false as const, error: 'Add at least one product line.', plan: null };
    }
    try {
      const prepared = lines.map((l) => {
        const prod = productMap.get(l.productId);
        if (!prod) throw new Error('Select a valid product.');
        return {
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          quantity: parseWholeInt(l.quantity, 0),
          sellingPricePerUnit: parseWholeKsh(l.sellingPricePerUnit),
        };
      });
      const plan = computeFifoSalePlan(prepared, effectiveBatches);
      return { ok: true as const, error: null, plan };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : 'Invalid sale lines.',
        plan: null,
      };
    }
  }, [lines, productMap, effectiveBatches]);

  const rawSubtotal = useMemo(() => {
    return lines.reduce((acc, l) => {
      const qty = parseWholeInt(l.quantity, 0);
      const price = parseWholeKsh(l.sellingPricePerUnit);
      return acc + qty * price;
    }, 0);
  }, [lines]);

  const discountInt = parseWholeKsh(discount);
  const netRevenuePreview = Math.max(0, rawSubtotal - discountInt);
  const paidInt = parseWholeKsh(amountPaidNow);
  const isOverpaid = paidInt > netRevenuePreview;
  const remainingBalanceAfterPaid = Math.max(0, netRevenuePreview - paidInt);
  const showTotalChangedNotice =
    paidEditedManually &&
    totalAtLastPaidEdit !== null &&
    netRevenuePreview !== totalAtLastPaidEdit &&
    !isOverpaid &&
    paidInt < netRevenuePreview;

  const allocatedBeforeByIndex = useMemo(() => {
    const running = new Map<string, number>();
    return lines.map((l) => {
      const before = running.get(l.productId) ?? 0;
      running.set(l.productId, before + parseWholeInt(l.quantity, 0));
      return before;
    });
  }, [lines]);

  // Auto-sync amountPaidNow to full revenue until user edits it manually
  useEffect(() => {
    if (!paidEditedManually && open) {
      setAmountPaidNow(String(netRevenuePreview));
    }
  }, [netRevenuePreview, paidEditedManually, open]);

  const financialsPreview = useMemo(() => {
    if (!fifoPreview.ok || !fifoPreview.plan) return null;
    try {
      return computeSaleFinancials(
        fifoPreview.plan.subtotal,
        discountInt,
        fifoPreview.plan.cogs,
        paidInt
      );
    } catch {
      return null;
    }
  }, [fifoPreview, discountInt, paidInt]);

  if (!open) return null;

  const addLine = () => {
    const prod =
      products.find((p) => (stockMap.get(p.id) ?? 0) > 0) ?? products[0] ?? null;
    if (!prod) return;
    const defaultPrice = getDefaultSellingPriceForProduct(prod, effectiveBatches);
    setLines((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        productId: prod.id,
        quantity: '1',
        sellingPricePerUnit: String(defaultPrice),
      },
    ]);
  };

  const removeLine = (key: string) => {
    setLines((prev) => prev.filter((l) => l.key !== key));
  };

  const handleProductChange = (key: string, newProductId: string) => {
    const prod = productMap.get(newProductId);
    const defaultPrice = prod
      ? getDefaultSellingPriceForProduct(prod, effectiveBatches)
      : 0;
    setLines((prev) =>
      prev.map((l) =>
        l.key === key
          ? {
              ...l,
              productId: newProductId,
              sellingPricePerUnit: String(defaultPrice),
            }
          : l
      )
    );
  };

  const splitLineByBatch = (
    lineKey: string,
    batchesConsumed: NonNullable<typeof fifoPreview.plan>['items'][number]['batchesConsumed'],
    targetMarkupPct: number
  ) => {
    setLines((prev) => {
      const index = prev.findIndex((l) => l.key === lineKey);
      if (index === -1 || batchesConsumed.length <= 1) return prev;
      const replacement: DraftLine[] = batchesConsumed.map((batch) => ({
        key: crypto.randomUUID(),
        productId: prev[index].productId,
        quantity: String(batch.quantity),
        sellingPricePerUnit: String(
          computeSuggestedPrice(batch.landedCostPerUnit, targetMarkupPct)
        ),
      }));
      return [...prev.slice(0, index), ...replacement, ...prev.slice(index + 1)];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!fifoPreview.ok || !fifoPreview.plan) {
      setError(fifoPreview.error ?? 'Check product quantities and stock levels.');
      return;
    }

    if (discountInt > rawSubtotal) {
      setError('Discount cannot exceed the sale subtotal.');
      return;
    }

    const paidInt = parseWholeKsh(amountPaidNow);
    if (paidInt > netRevenuePreview) {
      setError('Amount paid now cannot exceed the net sale total.');
      return;
    }

    setSaving(true);
    try {
      const preparedLines = lines.map((l) => {
        const prod = productMap.get(l.productId)!;
        return {
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          quantity: parseWholeInt(l.quantity, 1),
          sellingPricePerUnit: parseWholeKsh(l.sellingPricePerUnit),
        };
      });

      const payload = {
        customerName,
        saleDateTime: toNairobiIsoFromLocal(saleDateTimeLocal),
        paymentMethod,
        discount: discountInt,
        amountPaidNow: paidInt,
        lines: preparedLines,
      };

      let savedSale: Sale;
      let reminders: PriceChangeReminder[] = [];
      if (saleToEdit) {
        const res = await reverseAndEditSale(
          saleToEdit.id,
          payload,
          editReason || `Edited ${saleToEdit.saleRef}`
        );
        savedSale = res.replacementSale;
        reminders = res.priceChangeReminders;
      } else {
        const res = await recordSaleWithReminders(payload);
        savedSale = res.sale;
        reminders = res.priceChangeReminders;
      }

      onSaved?.(savedSale, reminders);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record sale.');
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
        className="flex max-h-[94vh] w-full sm:max-w-2xl flex-col rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-3 h-1.5 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden" />

        <div className="flex items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              {saleToEdit ? `Edit Sale (${saleToEdit.saleRef})` : `New Sale (${nextSaleRef})`}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {saleToEdit
                ? `Creates a reversal for ${saleToEdit.saleRef} and saves replacement ${nextSaleRef}`
                : 'Deducts stock in FIFO order (oldest batches first)'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sale modal"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {products.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">
            Add products and record a stock purchase before recording sales.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
            {(error || (!fifoPreview.ok && fifoPreview.error)) && (
              <div className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error ?? fifoPreview.error}</span>
              </div>
            )}

            {/* Header Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Customer Name (Optional)
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Walk-in customer"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Date &amp; Time (Africa/Nairobi)
                </label>
                <input
                  type="datetime-local"
                  required
                  value={saleDateTimeLocal}
                  onChange={(e) => setSaleDateTimeLocal(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            {/* Payment Method */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Payment Method
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {PAYMENT_METHODS.map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setPaymentMethod(method)}
                    className={`min-h-[42px] rounded-xl border px-3 text-xs font-semibold transition whitespace-nowrap ${
                      paymentMethod === method
                        ? 'border-[#0B1528] bg-[#0B1528] text-white dark:border-emerald-500 dark:bg-emerald-600'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {method}
                  </button>
                ))}
              </div>
            </div>

            {/* Sale Line Items */}
            <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Items ({lines.length})
                </span>
                <button
                  type="button"
                  onClick={addLine}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Product</span>
                </button>
              </div>

              <div className="space-y-3">
                {lines.map((line, idx) => {
                  const totalAvailable = stockMap.get(line.productId) ?? 0;
                  const available = Math.max(
                    0,
                    totalAvailable - (allocatedBeforeByIndex[idx] ?? 0)
                  );
                  const qtyInt = parseWholeInt(line.quantity, 0);
                  const priceInt = parseWholeKsh(line.sellingPricePerUnit);
                  const lineTotal = qtyInt * priceInt;
                  const exceedsStock = qtyInt > available;
                  const fifoItem = fifoPreview.ok ? fifoPreview.plan?.items[idx] : undefined;
                  const prod = productMap.get(line.productId);
                  const fallbackBatch = fallbackBatchByProduct.get(line.productId) ?? null;
                  const priceWarning = prod
                    ? evaluateSaleLinePriceWarning({
                        product: prod,
                        sellingPricePerUnit: priceInt,
                        quantity: qtyInt,
                        batchesConsumed: fifoItem?.batchesConsumed,
                        fallbackBatch,
                      })
                    : null;

                  return (
                    <div
                      key={line.key}
                      className={`rounded-xl border p-3.5 space-y-3 ${
                        exceedsStock
                          ? 'border-red-300 dark:border-red-800 bg-red-50/50 dark:bg-red-950/20'
                          : 'border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-[#0B1528]/70'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <select
                          value={line.productId}
                          onChange={(e) => handleProductChange(line.key, e.target.value)}
                          className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 py-2 text-sm font-medium text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                        >
                          {products.map((p) => {
                            const stk = stockMap.get(p.id) ?? 0;
                            return (
                              <option key={p.id} value={p.id}>
                                {p.name} ({p.sku}) — {stk} in stock
                              </option>
                            );
                          })}
                        </select>
                        {lines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeLine(line.key)}
                            aria-label="Remove sale line"
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 items-end">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                              Quantity
                            </label>
                            <span
                              className={`text-[11px] font-mono tabular-nums ${
                                exceedsStock
                                  ? 'text-red-600 dark:text-red-400 font-semibold'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {available} avail
                            </span>
                          </div>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            step={1}
                            required
                            value={line.quantity}
                            onChange={(e) => {
                              const val = e.target.value.replace(/[^0-9]/g, '');
                              setLines((prev) =>
                                prev.map((item) =>
                                  item.key === line.key ? { ...item, quantity: val } : item
                                )
                              );
                            }}
                            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                            Selling Price / Unit (KSh)
                          </label>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            step={1}
                            required
                            value={line.sellingPricePerUnit}
                            onChange={(e) => {
                              const val = e.target.value.replace(/[^0-9]/g, '');
                              setLines((prev) =>
                                prev.map((item) =>
                                  item.key === line.key
                                    ? { ...item, sellingPricePerUnit: val }
                                    : item
                                )
                              );
                            }}
                            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                          />
                        </div>

                        <div className="col-span-2 sm:col-span-1 flex sm:flex-col items-center sm:items-end justify-between py-1">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            Line Total
                          </span>
                          <span className="font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                            {formatKsh(lineTotal)}
                          </span>
                        </div>
                      </div>

                      {fifoItem && fifoItem.batchesConsumed.length > 1 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50 dark:bg-sky-950/35 px-3 py-2 text-[11px] font-medium text-sky-900 dark:text-sky-200">
                          <span className="min-w-0 flex-1">
                            This uses stock from {fifoItem.batchesConsumed.length} batches costing{' '}
                            {formatBatchCostList(
                              fifoItem.batchesConsumed.map((b) => b.landedCostPerUnit)
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              splitLineByBatch(
                                line.key,
                                fifoItem.batchesConsumed,
                                prod?.targetMarkupPct ?? 100
                              )
                            }
                            className="shrink-0 rounded-md bg-white dark:bg-[#111E36] border border-sky-300 dark:border-sky-700 px-2.5 py-1 text-[11px] font-semibold text-sky-800 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-900/50 transition"
                          >
                            Split by batch
                          </button>
                        </div>
                      )}

                      {priceWarning && (
                        <div
                          role="alert"
                          className={`flex flex-wrap items-start justify-between gap-2 rounded-lg border px-3 py-2 text-[11px] font-medium ${
                            priceWarning.belowCost
                              ? 'border-red-300 dark:border-red-800/80 bg-red-50 dark:bg-red-950/35 text-red-800 dark:text-red-300'
                              : 'border-amber-300 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/35 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          <div className="flex items-start gap-2 min-w-0 flex-1">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                            <span>
                              {priceWarning.belowCost ? (
                                <>
                                  <strong>Below landed cost:</strong> Selling price (
                                  {formatKsh(priceInt)}) is below the consumed batch cost of{' '}
                                  {formatKsh(priceWarning.highestConsumedCost)}/unit.
                                </>
                              ) : (
                                <>
                                  <strong>Below target margin:</strong> Margin is{' '}
                                  {priceWarning.actualMarginPct}% vs {priceWarning.targetMarginPct}%
                                  target ({prod?.targetMarkupPct ?? 0}% markup · suggested{' '}
                                  {formatKsh(priceWarning.suggestedUnitPrice)}/unit).
                                </>
                              )}
                            </span>
                          </div>
                          {priceWarning.suggestedUnitPrice > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setLines((prev) =>
                                  prev.map((item) =>
                                    item.key === line.key
                                      ? {
                                          ...item,
                                          sellingPricePerUnit: String(
                                            priceWarning.suggestedUnitPrice
                                          ),
                                        }
                                      : item
                                  )
                                )
                              }
                              className="shrink-0 rounded-md bg-white/90 dark:bg-[#111E36] border border-current/25 px-2 py-1 text-[11px] font-semibold hover:opacity-90"
                            >
                              Use {formatKsh(priceWarning.suggestedUnitPrice)}
                            </button>
                          )}
                        </div>
                      )}

                      {fifoItem && (
                        <div className="border-t border-slate-200/70 dark:border-slate-800 pt-2 text-[11px] text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                          FIFO COGS:{' '}
                          {fifoItem.batchesConsumed
                            .map((b) => `${b.quantity} × ${formatKsh(b.landedCostPerUnit)}`)
                            .join(' + ')}{' '}
                          = <strong className="text-slate-900 dark:text-white">{formatKsh(fifoItem.lineCogs)}</strong>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Discount & Payment Now */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 border-t border-slate-100 dark:border-slate-800 pt-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Discount (Whole KSh)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value.replace(/[^0-9]/g, ''))}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Amount Paid Now (KSh)
                  </label>
                  <div className="flex items-center gap-2 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => {
                        setPaidEditedManually(true);
                        setTotalAtLastPaidEdit(netRevenuePreview);
                        setAmountPaidNow(String(netRevenuePreview));
                      }}
                      className="text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      Full
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPaidEditedManually(true);
                        setTotalAtLastPaidEdit(netRevenuePreview);
                        setAmountPaidNow('0');
                      }}
                      className="text-slate-500 dark:text-slate-400 hover:underline"
                    >
                      Credit (0)
                    </button>
                  </div>
                </div>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={amountPaidNow}
                  onChange={(e) => {
                    setPaidEditedManually(true);
                    setTotalAtLastPaidEdit(netRevenuePreview);
                    setAmountPaidNow(e.target.value.replace(/[^0-9]/g, ''));
                  }}
                  aria-invalid={isOverpaid}
                  className={`w-full min-h-[44px] rounded-xl border bg-white dark:bg-[#0B1528] px-3.5 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:outline-none ${
                    isOverpaid
                      ? 'border-red-400 dark:border-red-700 focus:border-red-500'
                      : 'border-slate-200 dark:border-slate-700 focus:border-emerald-600'
                  }`}
                />

                {isOverpaid && (
                  <div
                    role="alert"
                    className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-300 dark:border-red-800/80 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-[11px] font-medium text-red-700 dark:text-red-300"
                  >
                    <span className="min-w-0 flex-1">
                      Amount paid ({formatKsh(paidInt)}) is higher than the sale total (
                      {formatKsh(netRevenuePreview)}).
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPaidEditedManually(true);
                        setTotalAtLastPaidEdit(netRevenuePreview);
                        setAmountPaidNow(String(netRevenuePreview));
                      }}
                      className="shrink-0 rounded-md bg-white/90 dark:bg-[#111E36] border border-red-300 dark:border-red-700 px-2 py-1 text-[11px] font-semibold text-red-700 dark:text-red-200 hover:opacity-90"
                    >
                      Set paid to full total
                    </button>
                  </div>
                )}

                {showTotalChangedNotice && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/35 px-3 py-2 text-[11px] font-medium text-amber-900 dark:text-amber-200">
                    <span className="min-w-0 flex-1">
                      Sale total changed to {formatKsh(netRevenuePreview)}. Amount paid is{' '}
                      {formatKsh(paidInt)}, so the balance is{' '}
                      {formatKsh(remainingBalanceAfterPaid)}.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPaidEditedManually(true);
                        setTotalAtLastPaidEdit(netRevenuePreview);
                        setAmountPaidNow(String(netRevenuePreview));
                      }}
                      className="shrink-0 rounded-md bg-white/90 dark:bg-[#111E36] border border-amber-300 dark:border-amber-700 px-2 py-1 text-[11px] font-semibold text-amber-900 dark:text-amber-200 hover:opacity-90"
                    >
                      Set paid to full total
                    </button>
                  </div>
                )}
              </div>
            </div>

            {saleToEdit && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Edit Reason (Recorded in Reversal Log)
                </label>
                <input
                  type="text"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="e.g. Updated quantity or selling price"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                />
              </div>
            )}

            {/* Live Financial Breakdown */}
            <div className="rounded-xl bg-[#0B1528] dark:bg-[#070E1B] p-4 text-white space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-300">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatKsh(rawSubtotal)}</span>
              </div>
              {discountInt > 0 && (
                <div className="flex items-center justify-between text-slate-300">
                  <span>Discount</span>
                  <span className="font-mono tabular-nums">- {formatKsh(discountInt)}</span>
                </div>
              )}
              <div className="flex items-center justify-between font-semibold text-sm border-t border-white/10 pt-2">
                <span>Net Revenue</span>
                <span className="font-mono tabular-nums">{formatKsh(netRevenuePreview)}</span>
              </div>
              <div className="flex items-center justify-between text-slate-300">
                <span>FIFO Cost of Goods Sold (COGS)</span>
                <span className="font-mono tabular-nums">
                  {financialsPreview ? formatKsh(financialsPreview.cogs) : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-300">
                  Gross Profit ({financialsPreview ? `${financialsPreview.marginPct}% margin` : '—'})
                </span>
                <span className="font-mono tabular-nums font-bold text-emerald-400">
                  {financialsPreview ? formatKsh(financialsPreview.grossProfit) : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-white/10 pt-2 text-slate-300">
                <span>Outstanding Balance</span>
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    (financialsPreview?.outstandingBalance ?? 0) > 0
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {financialsPreview
                    ? formatKsh(financialsPreview.outstandingBalance)
                    : formatKsh(Math.max(0, netRevenuePreview - parseWholeKsh(amountPaidNow)))}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 pb-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 min-h-[46px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !fifoPreview.ok || !financialsPreview}
                className="flex-1 min-h-[46px] rounded-xl bg-emerald-600 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
              >
                {saving
                  ? 'Saving...'
                  : saleToEdit
                    ? 'Reverse & Save Edit'
                    : 'Complete Sale'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
