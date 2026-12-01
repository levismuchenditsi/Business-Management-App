import React, { useMemo, useState } from 'react';
import { Banknote, Edit3, RotateCcw, Trash2, X } from 'lucide-react';
import type {
  CustomerReturn,
  Sale,
  SalePayment,
  SaleReversal,
} from '../types/business';
import { reverseAndDeleteSale } from '../db/database';
import { getSaleNetMetrics } from '../utils/reconciliation';
import { formatNairobiDate, formatNairobiDateTime } from '../utils/format';
import { formatKsh } from '../utils/money';

interface SaleDetailModalProps {
  sale: Sale | null;
  payments: SalePayment[];
  returnsForSale: CustomerReturn[];
  reversal?: SaleReversal | null;
  onClose: () => void;
  onEdit: (sale: Sale) => void;
  onReceivePayment: (sale: Sale) => void;
  onRecordReturn: (sale: Sale) => void;
}

export const SaleDetailModal: React.FC<SaleDetailModalProps> = ({
  sale,
  payments,
  returnsForSale,
  reversal,
  onClose,
  onEdit,
  onReceivePayment,
  onRecordReturn,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const netMetrics = useMemo(() => {
    if (!sale) return null;
    return getSaleNetMetrics(sale, returnsForSale);
  }, [sale, returnsForSale]);

  if (!sale || !netMetrics) return null;

  const hasReturns = returnsForSale.length > 0;

  const handleConfirmDelete = async () => {
    setDeleting(true);
    setError(null);
    try {
      await reverseAndDeleteSale(sale.id, deleteReason || 'Deleted from sale details');
      setConfirmDelete(false);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reverse sale.');
    } finally {
      setDeleting(false);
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
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {sale.saleRef} · {formatNairobiDateTime(sale.saleDateTime)} · {sale.paymentMethod}
            </div>
            <h2 className="mt-0.5 text-lg font-semibold text-slate-900 dark:text-white">
              {sale.customerName || 'Walk-in Customer'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sale details"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {error && (
            <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {sale.status === 'reversed' && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-1">
              <div className="flex items-center gap-2 font-semibold">
                <RotateCcw className="h-4 w-4 shrink-0" />
                <span>
                  Reversed{' '}
                  {sale.replacedBySaleRef
                    ? `and replaced by ${sale.replacedBySaleRef}`
                    : '(Deleted)'}
                </span>
              </div>
              {reversal && (
                <p className="text-amber-800 dark:text-amber-300">
                  {formatNairobiDateTime(reversal.createdAt)} · {reversal.reason} · Stock restored
                  to original FIFO batches.
                </p>
              )}
            </div>
          )}

          {sale.replacesSaleRef && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300">
              Replacement record for reversed sale{' '}
              <strong className="font-mono">{sale.replacesSaleRef}</strong>
            </div>
          )}

          {/* Items & FIFO Batches Consumed */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Items &amp; FIFO Batches Consumed
            </h3>
            <div className="space-y-2.5">
              {sale.items.map((item, idx) => (
                <div
                  key={`${item.productId}-${idx}`}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1528]/70 p-3.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        {item.productName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {item.sku} · {item.quantity} × {formatKsh(item.sellingPricePerUnit)}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {formatKsh(item.lineRevenue)}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        COGS {formatKsh(item.lineCogs)}
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-slate-200/70 dark:border-slate-800 pt-2 space-y-1">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      FIFO Batch Consumption:
                    </div>
                    {item.batchesConsumed.map((batch) => (
                      <div
                        key={batch.batchId}
                        className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300"
                      >
                        <span>
                          {formatNairobiDate(batch.purchaseDate)}
                          {batch.supplierReference ? ` (${batch.supplierReference})` : ''} ·{' '}
                          {batch.quantity} × {formatKsh(batch.landedCostPerUnit)}
                        </span>
                        <span className="font-semibold">{formatKsh(batch.totalCost)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Financial Summary (shows original + net after returns if any) */}
          <section className="rounded-xl bg-[#0B1528] dark:bg-[#070E1B] p-4 text-white space-y-2 text-xs">
            <div className="flex justify-between text-slate-300">
              <span>Original Sale Revenue</span>
              <span className="font-mono tabular-nums">{formatKsh(sale.revenue)}</span>
            </div>
            {hasReturns && (
              <>
                <div className="flex justify-between text-amber-300">
                  <span>Customer Returns ({netMetrics.returnsCount})</span>
                  <span className="font-mono tabular-nums">
                    - {formatKsh(netMetrics.returnedRevenue)}
                  </span>
                </div>
                <div className="flex justify-between text-emerald-300">
                  <span>FIFO COGS Restored</span>
                  <span className="font-mono tabular-nums">
                    - {formatKsh(netMetrics.returnedCogs)}
                  </span>
                </div>
              </>
            )}
            <div className="flex justify-between font-semibold text-sm border-t border-white/10 pt-2">
              <span>{hasReturns ? 'Net Revenue' : 'Revenue'}</span>
              <span className="font-mono tabular-nums">{formatKsh(netMetrics.netRevenue)}</span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>{hasReturns ? 'Net FIFO COGS' : 'Cost of Goods Sold (FIFO)'}</span>
              <span className="font-mono tabular-nums">{formatKsh(netMetrics.netCogs)}</span>
            </div>
            <div className="flex justify-between font-semibold">
              <span>Gross Profit ({netMetrics.netMarginPct}% margin)</span>
              <span className="font-mono tabular-nums text-emerald-400">
                {formatKsh(netMetrics.netGrossProfit)}
              </span>
            </div>
            <div className="flex justify-between border-t border-white/10 pt-2 text-slate-300">
              <span>Payments Collected</span>
              <span className="font-mono tabular-nums">{formatKsh(sale.amountPaid)}</span>
            </div>
            {netMetrics.cashRefundOut > 0 && (
              <div className="flex justify-between text-amber-300">
                <span>Cash Refunded Out</span>
                <span className="font-mono tabular-nums">
                  - {formatKsh(netMetrics.cashRefundOut)}
                </span>
              </div>
            )}
            <div className="flex justify-between font-semibold">
              <span>Outstanding Balance</span>
              <span
                className={`font-mono tabular-nums ${
                  netMetrics.netOutstandingBalance > 0 ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {formatKsh(netMetrics.netOutstandingBalance)}
              </span>
            </div>
          </section>

          {/* Customer Returns History */}
          {hasReturns && (
            <section className="space-y-2">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Customer Returns ({returnsForSale.length})
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 px-3.5">
                {returnsForSale.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-start justify-between gap-3 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        <span className="font-mono">{r.returnRef}</span> · {r.reason}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400">
                        {formatNairobiDateTime(r.returnDateTime)} ·{' '}
                        {r.items.map((i) => `${i.productName} × ${i.quantity}`).join(', ')}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="font-bold text-amber-700 dark:text-amber-400">
                        - {formatKsh(r.refundAmount)}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Bal {formatKsh(r.balanceReduced)} · Cash {formatKsh(r.cashRefundOut)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Payment History */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Payments Recorded ({payments.length})
            </h3>
            {payments.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No payments recorded on this sale yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 px-3.5">
                {payments.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-3 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {p.paymentMethod} · {p.isInitial ? 'At sale' : 'Balance payment'}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400">
                        {formatNairobiDateTime(p.paidAt)}
                        {p.note ? ` · ${p.note}` : ''}
                      </div>
                    </div>
                    <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                      {formatKsh(p.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Confirm Delete Reversal Prompt */}
          {confirmDelete && sale.status === 'active' && (
            <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-4 space-y-3">
              <div className="text-xs font-semibold text-red-900 dark:text-red-200">
                Confirm Sale Reversal &amp; Deletion
              </div>
              <p className="text-xs text-red-800 dark:text-red-300">
                Deleting {sale.saleRef} creates a permanent reversal record and restores all
                quantities back to their original FIFO batches.
              </p>
              <input
                type="text"
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="Reason for deleting (optional)"
                className="w-full min-h-[40px] rounded-lg border border-red-200 dark:border-red-800 bg-white dark:bg-[#0B1528] px-3 text-xs text-slate-900 dark:text-white focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                  className="min-h-[40px] rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {deleting ? 'Reversing...' : 'Confirm Reverse & Delete'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-[40px] rounded-xl border border-red-200 dark:border-red-800 px-4 py-2 text-xs font-semibold text-red-800 dark:text-red-200"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Action Footer */}
          {sale.status === 'active' && !confirmDelete && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 dark:border-slate-800 pt-4 pb-1">
              <div className="flex flex-wrap items-center gap-2">
                {netMetrics.netOutstandingBalance > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onReceivePayment(sale);
                    }}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition whitespace-nowrap"
                  >
                    <Banknote className="h-4 w-4" />
                    <span>Receive Payment</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onRecordReturn(sale);
                  }}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Return Items</span>
                </button>

                {!hasReturns && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onEdit(sale);
                    }}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
                  >
                    <Edit3 className="h-4 w-4" />
                    <span>Edit (Reverse)</span>
                  </button>
                )}
              </div>

              {!hasReturns && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-red-200 dark:border-red-900/60 px-3.5 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition whitespace-nowrap"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Delete Sale</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
