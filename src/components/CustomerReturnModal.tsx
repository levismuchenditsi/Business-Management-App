import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import type { CustomerReturn, Sale, SalePaymentMethod } from '../types/business';
import { recordCustomerReturn } from '../db/database';
import {
  getReturnableStateForSale,
  getSaleNetMetrics,
  planBatchRestorationForReturnLine,
} from '../utils/reconciliation';
import { getNairobiDateTimeLocal, toNairobiIsoFromLocal } from '../utils/format';
import { formatKsh, parseWholeInt, parseWholeKsh } from '../utils/money';

interface CustomerReturnModalProps {
  open: boolean;
  sales: Sale[];
  customerReturns: CustomerReturn[];
  initialSaleId?: string | null;
  onClose: () => void;
  onSaved?: () => void;
}

const REFUND_METHODS: SalePaymentMethod[] = ['Cash', 'M-Pesa', 'Bank transfer', 'Other'];

export const CustomerReturnModal: React.FC<CustomerReturnModalProps> = ({
  open,
  sales,
  customerReturns,
  initialSaleId,
  onClose,
  onSaved,
}) => {
  const activeSales = useMemo(
    () =>
      sales
        .filter((s) => s.status === 'active')
        .sort((a, b) => b.saleDateTime.localeCompare(a.saleDateTime)),
    [sales]
  );

  const [selectedSaleId, setSelectedSaleId] = useState('');
  const [returnDateTimeLocal, setReturnDateTimeLocal] = useState(getNairobiDateTimeLocal());
  const [reason, setReason] = useState('');
  const [refundMethod, setRefundMethod] = useState<SalePaymentMethod>('Cash');
  const [refundAmount, setRefundAmount] = useState('0');
  const [refundEditedManually, setRefundEditedManually] = useState(false);
  const [qtyByProduct, setQtyByProduct] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedSale = useMemo(
    () => activeSales.find((s) => s.id === selectedSaleId) ?? null,
    [activeSales, selectedSaleId]
  );

  const returnState = useMemo(() => {
    if (!selectedSale) return null;
    return getReturnableStateForSale(selectedSale, customerReturns);
  }, [selectedSale, customerReturns]);

  const netSaleMetrics = useMemo(() => {
    if (!selectedSale) return null;
    return getSaleNetMetrics(selectedSale, customerReturns);
  }, [selectedSale, customerReturns]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setReturnDateTimeLocal(getNairobiDateTimeLocal());
    setReason('');
    setRefundEditedManually(false);
    const defaultSale =
      activeSales.find((s) => s.id === initialSaleId) ?? activeSales[0] ?? null;
    setSelectedSaleId(defaultSale?.id ?? '');
    setRefundMethod(defaultSale?.paymentMethod ?? 'Cash');
  }, [open, initialSaleId, activeSales]);

  useEffect(() => {
    if (!selectedSale) {
      setQtyByProduct({});
      return;
    }
    const init: Record<string, string> = {};
    for (const item of selectedSale.items) {
      init[item.productId] = '0';
    }
    setQtyByProduct(init);
    setRefundMethod(selectedSale.paymentMethod);
    setRefundEditedManually(false);
    setError(null);
  }, [selectedSale]);

  const preview = useMemo(() => {
    if (!selectedSale || !returnState || !netSaleMetrics) return null;
    const clonedBatchReturned = new Map(returnState.returnedQtyByBatch);

    let suggestedRefund = 0;
    let totalCogsReduced = 0;
    let totalUnitsReturned = 0;
    let validationError: string | null = null;

    for (const item of selectedSale.items) {
      const qty = parseWholeInt(qtyByProduct[item.productId] ?? '0', 0);
      if (qty <= 0) continue;

      const alreadyReturned = returnState.returnedQtyByProduct.get(item.productId) ?? 0;
      const maxReturnable = Math.max(0, item.quantity - alreadyReturned);
      if (qty > maxReturnable) {
        validationError = `Cannot return ${qty} units of ${item.productName}; only ${maxReturnable} remaining.`;
        break;
      }

      totalUnitsReturned += qty;
      suggestedRefund += qty * item.sellingPricePerUnit;
      try {
        const plan = planBatchRestorationForReturnLine(
          item.productId,
          item.batchesConsumed,
          qty,
          clonedBatchReturned
        );
        totalCogsReduced += plan.cogsRestored;
      } catch (err) {
        validationError = err instanceof Error ? err.message : 'Invalid return quantity.';
        break;
      }
    }

    return {
      suggestedRefund: Math.min(suggestedRefund, netSaleMetrics.netRevenue),
      totalCogsReduced,
      totalUnitsReturned,
      validationError,
    };
  }, [selectedSale, returnState, netSaleMetrics, qtyByProduct]);

  useEffect(() => {
    if (!refundEditedManually && preview) {
      setRefundAmount(String(preview.suggestedRefund));
    }
  }, [preview, refundEditedManually]);

  if (!open) return null;

  const refundInt = parseWholeKsh(refundAmount);
  const balanceReduced = netSaleMetrics
    ? Math.min(netSaleMetrics.netOutstandingBalance, refundInt)
    : 0;
  const cashRefundOut = Math.max(0, refundInt - balanceReduced);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!selectedSale) {
      setError('Select a sale first.');
      return;
    }
    if (preview?.validationError) {
      setError(preview.validationError);
      return;
    }
    if (!preview || preview.totalUnitsReturned <= 0) {
      setError('Enter at least 1 unit to return.');
      return;
    }
    if (!reason.trim()) {
      setError('Please enter a return reason.');
      return;
    }

    setSaving(true);
    try {
      await recordCustomerReturn({
        saleId: selectedSale.id,
        returnDateTime: toNairobiIsoFromLocal(returnDateTimeLocal),
        reason,
        refundAmount: refundInt,
        refundMethod,
        lines: selectedSale.items.map((item) => ({
          productId: item.productId,
          quantity: parseWholeInt(qtyByProduct[item.productId] ?? '0', 0),
        })),
      });
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record return.');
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
              Customer Return
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Restores returned units back into their original FIFO batches
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close return modal"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {activeSales.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">
            No active sales available to process returns against.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            {(error || preview?.validationError) && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error ?? preview?.validationError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Select Sale
                </label>
                <select
                  value={selectedSaleId}
                  onChange={(e) => setSelectedSaleId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                >
                  {activeSales.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.saleRef} — {s.customerName || 'Walk-in'} ({formatKsh(s.revenue)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Return Date &amp; Time (EAT)
                </label>
                <input
                  type="datetime-local"
                  required
                  value={returnDateTimeLocal}
                  onChange={(e) => setReturnDateTimeLocal(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            {selectedSale && returnState && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Items from {selectedSale.saleRef}
                  </span>
                  {netSaleMetrics && (
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      Net Rev {formatKsh(netSaleMetrics.netRevenue)} · Unpaid Bal{' '}
                      {formatKsh(netSaleMetrics.netOutstandingBalance)}
                    </span>
                  )}
                </div>

                {selectedSale.items.map((item) => {
                  const alreadyReturned =
                    returnState.returnedQtyByProduct.get(item.productId) ?? 0;
                  const maxReturnable = Math.max(0, item.quantity - alreadyReturned);

                  return (
                    <div
                      key={item.productId}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1528]/70 p-3.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {item.productName}
                        </div>
                        <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          Sold {item.quantity} @ {formatKsh(item.sellingPricePerUnit)} ·{' '}
                          {maxReturnable} returnable
                        </div>
                      </div>

                      <div className="w-28">
                        <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                          Return Qty
                        </label>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={maxReturnable}
                          step={1}
                          disabled={maxReturnable === 0}
                          value={qtyByProduct[item.productId] ?? '0'}
                          onChange={(e) =>
                            setQtyByProduct((prev) => ({
                              ...prev,
                              [item.productId]: e.target.value.replace(/[^0-9]/g, ''),
                            }))
                          }
                          className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 py-1.5 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none disabled:opacity-50"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Refund Amount (Whole KSh)
                  </label>
                  {preview && (
                    <button
                      type="button"
                      onClick={() => {
                        setRefundEditedManually(false);
                        setRefundAmount(String(preview.suggestedRefund));
                      }}
                      className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      Auto ({formatKsh(preview.suggestedRefund)})
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={refundAmount}
                  onChange={(e) => {
                    setRefundEditedManually(true);
                    setRefundAmount(e.target.value.replace(/[^0-9]/g, ''));
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Cash Refund Method
                </label>
                <select
                  value={refundMethod}
                  onChange={(e) => setRefundMethod(e.target.value as SalePaymentMethod)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                >
                  {REFUND_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Return Reason *
              </label>
              <input
                type="text"
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Wrong size, customer changed mind, defective packaging"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            {/* Financial Impact Preview */}
            <div className="rounded-xl bg-[#0B1528] dark:bg-[#070E1B] p-4 text-white space-y-2 text-xs">
              <div className="flex justify-between text-slate-300">
                <span>Revenue Reduction</span>
                <span className="font-mono tabular-nums font-semibold text-white">
                  - {formatKsh(refundInt)}
                </span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>FIFO COGS Restored to Batches</span>
                <span className="font-mono tabular-nums font-semibold text-white">
                  - {formatKsh(preview?.totalCogsReduced ?? 0)}
                </span>
              </div>
              <div className="flex justify-between border-t border-white/10 pt-2 text-slate-300">
                <span>Applied to Unpaid Balance First</span>
                <span className="font-mono tabular-nums text-emerald-400 font-semibold">
                  {formatKsh(balanceReduced)}
                </span>
              </div>
              <div className="flex justify-between font-semibold text-sm">
                <span>Cash Refund Out</span>
                <span className="font-mono tabular-nums text-amber-400">
                  {formatKsh(cashRefundOut)}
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
                disabled={saving || !!preview?.validationError || (preview?.totalUnitsReturned ?? 0) === 0}
                className="flex-1 min-h-[46px] rounded-xl bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {saving ? 'Recording...' : 'Confirm Return'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
