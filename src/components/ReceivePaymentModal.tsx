import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { CustomerReturn, Sale, SalePaymentMethod } from '../types/business';
import { receiveSalePayment } from '../db/database';
import { getSaleNetMetrics } from '../utils/reconciliation';
import { getNairobiDateTimeLocal, toNairobiIsoFromLocal } from '../utils/format';
import { formatKsh, parseWholeKsh } from '../utils/money';

interface ReceivePaymentModalProps {
  sale: Sale | null;
  customerReturns: CustomerReturn[];
  onClose: () => void;
  onPaid?: (updatedSale: Sale) => void;
}

const PAYMENT_METHODS: SalePaymentMethod[] = ['Cash', 'M-Pesa', 'Bank transfer', 'Other'];

export const ReceivePaymentModal: React.FC<ReceivePaymentModalProps> = ({
  sale,
  customerReturns,
  onClose,
  onPaid,
}) => {
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<SalePaymentMethod>('M-Pesa');
  const [paidAtLocal, setPaidAtLocal] = useState(getNairobiDateTimeLocal());
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const netMetrics = useMemo(() => {
    if (!sale) return null;
    return getSaleNetMetrics(sale, customerReturns);
  }, [sale, customerReturns]);

  const balanceDue = netMetrics?.netOutstandingBalance ?? sale?.outstandingBalance ?? 0;

  useEffect(() => {
    if (!sale) return;
    setAmount(String(balanceDue));
    setPaymentMethod(sale.paymentMethod);
    setPaidAtLocal(getNairobiDateTimeLocal());
    setNote('');
    setError(null);
  }, [sale, balanceDue]);

  if (!sale || !netMetrics) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountInt = parseWholeKsh(amount);
    if (amountInt <= 0) {
      setError('Enter a payment amount greater than KSh 0.');
      return;
    }
    if (amountInt > balanceDue) {
      setError(`Amount cannot exceed balance of ${formatKsh(balanceDue)}.`);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const updated = await receiveSalePayment({
        saleId: sale.id,
        amount: amountInt,
        paymentMethod,
        paidAt: toNairobiIsoFromLocal(paidAtLocal),
        note,
      });
      onPaid?.(updated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record payment.');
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
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-5 pb-8 sm:pb-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden" />

        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Receive Payment ({sale.saleRef})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {sale.customerName || 'Walk-in customer'} · Reduces balance without adding new revenue
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment modal"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="rounded-xl bg-slate-50 dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-3.5 grid grid-cols-3 gap-2 text-xs">
          <div>
            <div className="text-slate-500 dark:text-slate-400">Net Revenue</div>
            <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
              {formatKsh(netMetrics.netRevenue)}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Already Paid</div>
            <div className="mt-0.5 font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
              {formatKsh(sale.amountPaid)}
            </div>
          </div>
          <div className="text-right">
            <div className="text-slate-500 dark:text-slate-400">Balance Due</div>
            <div className="mt-0.5 font-mono tabular-nums font-bold text-amber-600 dark:text-amber-400">
              {formatKsh(balanceDue)}
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Payment Amount (Whole KSh)
            </label>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={balanceDue}
              step={1}
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ''))}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Payment Method
            </label>
            <div className="grid grid-cols-2 gap-2">
              {PAYMENT_METHODS.map((method) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => setPaymentMethod(method)}
                  className={`min-h-[40px] rounded-xl border px-3 text-xs font-semibold transition ${
                    paymentMethod === method
                      ? 'border-[#0B1528] bg-[#0B1528] text-white dark:border-emerald-500 dark:bg-emerald-600'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1528] text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {method}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Payment Date &amp; Time (EAT)
            </label>
            <input
              type="datetime-local"
              required
              value={paidAtLocal}
              onChange={(e) => setPaidAtLocal(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Reference / Note (Optional)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. M-Pesa confirmation code"
              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[46px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[46px] rounded-xl bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? 'Recording...' : 'Record Payment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
