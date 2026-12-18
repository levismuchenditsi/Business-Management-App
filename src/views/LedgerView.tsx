import React, { useMemo, useState } from 'react';
import { History, Search } from 'lucide-react';
import type {
  CustomerReturn,
  ExpenseCategory,
  ExpenseEntry,
  ExpenseReversal,
  LedgerEntry,
  LedgerTransactionType,
  OwnerCapitalEntry,
  OwnerWithdrawalEntry,
  Sale,
  SalePayment,
  SaleReversal,
  StockAdjustment,
  StockPurchase,
  SupplierPayment,
} from '../types/business';
import { buildUnifiedLedger } from '../utils/accounting';
import { formatNairobiDate } from '../utils/format';
import { formatKsh } from '../utils/money';
import { LedgerDetailModal } from '../components/LedgerDetailModal';

interface LedgerViewProps {
  purchases: StockPurchase[];
  sales: Sale[];
  salePayments: SalePayment[];
  saleReversals: SaleReversal[];
  customerReturns: CustomerReturn[];
  stockAdjustments: StockAdjustment[];
  expenses: ExpenseEntry[];
  expenseReversals: ExpenseReversal[];
  expenseCategories: ExpenseCategory[];
  supplierPayments: SupplierPayment[];
  ownerCapital?: OwnerCapitalEntry[];
  ownerWithdrawals?: OwnerWithdrawalEntry[];
}

const TYPE_FILTERS: Array<{ id: 'all' | LedgerTransactionType; label: string }> = [
  { id: 'all', label: 'All Types' },
  { id: 'sale', label: 'Sales' },
  { id: 'customer_payment', label: 'Customer Payments' },
  { id: 'purchase', label: 'Purchases' },
  { id: 'supplier_payment', label: 'Supplier Payments' },
  { id: 'operating_expense', label: 'Operating Expenses' },
  { id: 'other_income', label: 'Other Income' },
  { id: 'other_expense', label: 'Other Expenses' },
  { id: 'customer_return', label: 'Returns' },
  { id: 'stock_adjustment', label: 'Stock Adjustments' },
  { id: 'owner_capital', label: 'Owner Capital' },
  { id: 'owner_withdrawal', label: 'Owner Withdrawals' },
];

export const LedgerView: React.FC<LedgerViewProps> = ({
  purchases,
  sales,
  salePayments,
  saleReversals,
  customerReturns,
  stockAdjustments,
  expenses,
  expenseReversals,
  expenseCategories,
  supplierPayments,
  ownerCapital = [],
  ownerWithdrawals = [],
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | LedgerTransactionType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'reversed'>('all');
  const [selectedEntry, setSelectedEntry] = useState<LedgerEntry | null>(null);

  const allEntries = useMemo(
    () =>
      buildUnifiedLedger({
        purchases,
        sales,
        salePayments,
        saleReversals,
        customerReturns,
        stockAdjustments,
        expenses,
        expenseReversals,
        expenseCategories,
        supplierPayments,
        ownerCapital,
        ownerWithdrawals,
      }),
    [
      purchases,
      sales,
      salePayments,
      saleReversals,
      customerReturns,
      stockAdjustments,
      expenses,
      expenseReversals,
      expenseCategories,
      supplierPayments,
      ownerCapital,
      ownerWithdrawals,
    ]
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allEntries.filter((entry) => {
      if (typeFilter !== 'all' && entry.type !== typeFilter) return false;
      if (statusFilter !== 'all' && entry.status !== statusFilter) return false;
      if (dateFrom && entry.date < dateFrom) return false;
      if (dateTo && entry.date > dateTo) return false;
      if (!q) return true;
      return (
        entry.description.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q) ||
        entry.reference.toLowerCase().includes(q) ||
        entry.typeLabel.toLowerCase().includes(q) ||
        (entry.partyName ?? '').toLowerCase().includes(q) ||
        (entry.notes ?? '').toLowerCase().includes(q)
      );
    });
  }, [allEntries, typeFilter, statusFilter, dateFrom, dateTo, searchQuery]);

  const totalReversals = saleReversals.length + expenseReversals.length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Transaction Ledger
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Chronological log of all business transactions and reversal audit trails
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          <span>{allEntries.length} records</span>
          <span>·</span>
          <span>{totalReversals} reversals/edits</span>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search description, category, ref..."
            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] pl-10 pr-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <select
          value={typeFilter}
          aria-label="Filter by transaction type"
          onChange={(e) => setTypeFilter(e.target.value as 'all' | LedgerTransactionType)}
          className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 focus:outline-none"
        >
          {TYPE_FILTERS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1.5">
          <input
            type="date"
            aria-label="From date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-2.5 py-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none"
          />
          <input
            type="date"
            aria-label="To date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-2.5 py-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none"
          />
        </div>

        <select
          value={statusFilter}
          aria-label="Filter by entry status"
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'reversed')}
          className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111E36] px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 focus:outline-none"
        >
          <option value="all">Active &amp; Reversed</option>
          <option value="active">Active Only</option>
          <option value="reversed">Reversed Only</option>
        </select>
      </div>

      {/* Unified Chronological List */}
      {filteredEntries.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          {allEntries.length === 0
            ? 'No transactions recorded yet.'
            : 'No ledger entries match your current filters.'}
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Type &amp; Reference</th>
                  <th className="px-4 py-3 font-semibold">Description</th>
                  <th className="px-4 py-3 font-semibold">Category</th>
                  <th className="px-4 py-3 font-semibold text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredEntries.map((entry) => (
                  <tr
                    key={entry.id}
                    onClick={() => setSelectedEntry(entry)}
                    className={`cursor-pointer transition hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                      entry.status === 'reversed' ? 'opacity-60' : ''
                    }`}
                  >
                    <td className="px-4 py-3 whitespace-nowrap font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {formatNairobiDate(entry.date)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {entry.typeLabel}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {entry.reference}
                        {entry.auditSummary ? ` · ${entry.auditSummary}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div
                        className={`font-medium ${
                          entry.status === 'reversed'
                            ? 'line-through text-slate-500'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {entry.description}
                      </div>
                      {entry.paymentMethod && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {entry.paymentMethod}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {entry.category}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap font-mono tabular-nums font-bold">
                      <span
                        className={
                          entry.status === 'reversed'
                            ? 'line-through text-slate-400'
                            : entry.cashflowSign === 'in'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : entry.cashflowSign === 'out'
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-slate-900 dark:text-white'
                        }
                      >
                        {entry.cashflowSign === 'in' ? '+ ' : entry.cashflowSign === 'out' ? '- ' : ''}
                        {formatKsh(entry.amount)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-2.5">
            {filteredEntries.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => setSelectedEntry(entry)}
                className={`w-full text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111E36] p-4 space-y-1.5 transition active:scale-[0.99] ${
                  entry.status === 'reversed' ? 'opacity-65' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {formatNairobiDate(entry.date)} · {entry.reference} · {entry.typeLabel}
                    </div>
                    <div
                      className={`mt-0.5 text-sm font-semibold ${
                        entry.status === 'reversed'
                          ? 'line-through text-slate-500'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {entry.description}
                    </div>
                  </div>
                  <div
                    className={`font-mono tabular-nums text-sm font-bold shrink-0 ${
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
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{entry.category}</span>
                  {entry.auditSummary && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400">
                      <History className="h-3 w-3" />
                      {entry.auditSummary}
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>
        </>
      )}

      <LedgerDetailModal entry={selectedEntry} onClose={() => setSelectedEntry(null)} />
    </div>
  );
};
