import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import type {
  SalePaymentMethod,
  StockPurchase,
  SupplierPayment,
} from '../types/business';
import { recordSupplierPayment } from '../db/database';
import { getPurchasePaymentSummary } from '../utils/accounting';
import { formatNairobiDate, getNairobiTodayDate } from '../utils/format';
import { formatKsh, parseWholeKsh } from '../utils/money';

interface SupplierPaymentModalProps {
  purchase: StockPurchase | null;
  supplierPayments: SupplierPayment[];
  onClose: () => void;
  onPaid?: () => void;
}

const PAYMENT_METHODS: SalePaymentMethod[] = ['Cash', 'M-Pesa', 'Bank transfer', 'Other'];

export const SupplierPaymentModal: React.FC<SupplierPaymentModalProps> = ({
  purchase,
  supplierPayments,
  onClose,
  onPaid,
}) => {
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<SalePaymentMethod>('M-Pesa');
  const [paymentDate, setPaymentDate] = useState(getNairobiTodayDate());
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const summary = useMemo(() => {
    if (!purchase) return null;
    return getPurchasePaymentSummary(purchase, supplierPayments);
  }, [purchase, supplierPayments]);

  useEffect(() => {
    if (!purchase || !summary) return;
    setError(null);
    setAmount(String(summary.outstandingBalance));
    setPaymentMethod('M-Pesa');
    setPaymentDate(getNairobiTodayDate());
    setNote('');
  }, [purchase, summary]);

  if (!purchase || !summary) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanAmount = parseWholeKsh(amount);
    if (cleanAmount <= 0) {
      setError('Enter a payment amount greater than KSh 0.');
      return;
    }
    if (cleanAmount > summary.outstandingBalance) {
      setError(
        `Amount cannot exceed supplier balance of ${formatKsh(summary.outstandingBalance)}.`
      );
      return;
    }

    setSaving(true);
    try {
      await recordSupplierPayment({
        purchaseId: purchase.id,
        amount: cleanAmount,
        paymentMethod,
        paymentDate,
        note,
      });
      onPaid?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record supplier payment.');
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
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 pb-7 sm:pb-5 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Pay Supplier Balance
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {purchase.supplierName || 'Direct Supplier'} ·{' '}
              {formatNairobiDate(purchase.purchaseDate)}
              {purchase.supplierReference ? ` · ${purchase.supplierReference}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close supplier payment modal"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1528] p-3 text-xs">
          <div>
            <div className="text-slate-500 dark:text-slate-400">Total Bill</div>
            <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
              {formatKsh(summary.totalAmount)}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Paid So Far</div>
            <div className="mt-0.5 font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
              {formatKsh(summary.amountPaid)}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Balance Due</div>
            <div className="mt-0.5 font-mono tabular-nums font-bold text-amber-600 dark:text-amber-400">
              {formatKsh(summary.outstandingBalance)}
            </div>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Payment Amount (whole KSh)
              </label>
              <button
                type="button"
                onClick={() => setAmount(String(summary.outstandingBalance))}
                className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                Settle full balance
              </button>
            </div>
            <input
              type="number"
              inputMode="numeric"
              required
              min={1}
              max={summary.outstandingBalance}
              step={1}
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ''))}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Method
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as SalePaymentMethod)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Date (EAT)
              </label>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Payment Reference / Note
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. M-Pesa confirmation or cash receipt"
              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Supplier payments settle your payable balance and do not double-count in operating
            expenses or COGS.
          </p>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] rounded-xl bg-[#0B1528] dark:bg-emerald-600 px-5 py-2 text-sm font-semibold text-white transition hover:opacity-95 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Record Payment'}
            </button>
          </div>
        </form>

        {summary.paymentsForPurchase.length > 0 && (
          <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-2">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Payment History
            </div>
            <div className="space-y-1.5">
              {summary.paymentsForPurchase.map((sp) => (
                <div
                  key={sp.id}
                  className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300"
                >
                  <div className="min-w-0 truncate">
                    <span className="font-mono font-semibold">{sp.paymentRef}</span> ·{' '}
                    {formatNairobiDate(sp.paymentDate)} · {sp.paymentMethod}
                  </div>
                  <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white shrink-0">
                    {formatKsh(sp.amount)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
