import React from 'react';
import { History, X } from 'lucide-react';
import type { LedgerEntry } from '../types/business';
import { formatNairobiDate, formatNairobiDateTime } from '../utils/format';
import { formatKsh } from '../utils/money';

interface LedgerDetailModalProps {
  entry: LedgerEntry | null;
  onClose: () => void;
}

export const LedgerDetailModal: React.FC<LedgerDetailModalProps> = ({ entry, onClose }) => {
  if (!entry) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full sm:max-w-lg flex-col rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-3 h-1.5 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden" />

        <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
          <div className="min-w-0">
            <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {entry.reference} · {entry.typeLabel}
              {entry.status === 'reversed' ? ' · REVERSED' : ''}
            </div>
            <h2 className="mt-0.5 text-base font-semibold text-slate-900 dark:text-white truncate">
              {entry.description}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {formatNairobiDate(entry.date)} · {formatNairobiDateTime(entry.dateTime)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close transaction detail"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1528] p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Category</div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                {entry.category}
              </div>
              {entry.paymentMethod && (
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Method: {entry.paymentMethod}
                </div>
              )}
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-500 dark:text-slate-400">Amount</div>
              <div
                className={`font-mono tabular-nums text-xl font-bold ${
                  entry.status === 'reversed'
                    ? 'line-through text-slate-400'
                    : entry.cashflowSign === 'in'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : entry.cashflowSign === 'out'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-slate-900 dark:text-white'
                }`}
              >
                {formatKsh(entry.amount)}
              </div>
            </div>
          </div>

          {/* Breakdown */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {entry.breakdown.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
              >
                <span className="text-slate-500 dark:text-slate-400">{row.label}</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white text-right">
                  {row.value}
                </span>
              </div>
            ))}
          </div>

          {entry.notes && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs">
              <div className="font-semibold text-slate-700 dark:text-slate-300 mb-0.5">Notes</div>
              <p className="text-slate-600 dark:text-slate-300">{entry.notes}</p>
            </div>
          )}

          {entry.receiptPhotoDataUrl && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Receipt Photo
              </div>
              <img
                src={entry.receiptPhotoDataUrl}
                alt="Transaction receipt"
                className="w-full max-h-64 object-contain rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1528]"
              />
            </div>
          )}

          {/* Audit Trail */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <History className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>Audit Trail &amp; Accounting Impact</span>
            </div>
            {entry.auditTrail.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Standard active entry. No reversals or edits recorded.
              </p>
            ) : (
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                {entry.auditTrail.map((line, i) => (
                  <li key={i} className="leading-relaxed">
                    • {line}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
